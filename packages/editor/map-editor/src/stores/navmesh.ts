/**
 * Navmesh 实验页 pinia store。
 *
 * 设计要点：
 * - NavMesh / NavMeshQuery / polygons 数组都用 markRaw 包装，避免 Vue 响应式 proxy 把 wasm
 *   对象内部 raw 指针搞坏（这是 recast-navigation-js 的硬性要求）。
 * - bakeToken 用于异步烘焙的"丢弃旧结果"判定：每次 startBake 自增，旧任务回来后若 token
 *   不匹配则直接丢弃（不更新状态、不渲染）。
 * - 与 useModulesStore / useTerrainStore 完全独立，不共享任何字段；切到 NavmeshView 时
 *   靠这里的 state 驱动所有 UI / 渲染层。
 */
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef, triggerRef } from 'vue'
import type { NavMesh, NavMeshQuery } from 'recast-navigation'

export interface NavmeshBakeParams {
  /** XZ 平面体素大小，控制 navmesh 细度，越小越精细但越慢 */
  cs: number
  /** Y 方向体素高度 */
  ch: number
  /** 可走坡度（度） */
  walkableSlopeAngle: number
  /** agent 高度（cell 数量）— 实际 = walkableHeight * ch */
  walkableHeight: number
  /** agent 半径（cell 数量）— 实际 = walkableRadius * cs */
  walkableRadius: number
  /** 能跨多高的台阶（cell 数量） */
  walkableClimb: number
  /** 小于此面积的 region 丢弃 */
  minRegionArea: number
  /** 合并 region 阈值 */
  mergeRegionArea: number
}

export const DEFAULT_BAKE_PARAMS: NavmeshBakeParams = {
  cs: 0.3,
  ch: 0.2,
  walkableSlopeAngle: 45,
  walkableHeight: 10, // = 10 * ch = 2.0m
  walkableRadius: 2, // = 2  * cs = 0.6m
  walkableClimb: 2, // = 2  * ch = 0.4m
  minRegionArea: 8,
  mergeRegionArea: 20
}

/** 烘焙得到的每个 polygon 的轻量化记录（用于 flood fill / 渲染 / 映射） */
export interface PolyRecord {
  /** Detour 内部 polyRef（用于 NavMeshQuery API） */
  ref: number
  /** XZ + Y 几何中心 */
  centroid: { x: number; y: number; z: number }
  /** AABB（XZ 平面，Y 仅供高度参考），用于 polygon→module 映射的快速剪枝 */
  bmin: { x: number; y: number; z: number }
  bmax: { x: number; y: number; z: number }
  /** 此 poly 的所有顶点（世界坐标，逆时针），用于自渲染。3 个一组 = 三角扇 */
  vertices: Float32Array
}

/** 选点模式：起点 / 终点 / 关闭 */
export type PickMode = 'start' | 'end' | 'off'

export const useNavmeshStore = defineStore('navmesh', () => {
  /* ---------- 烘焙参数 ---------- */
  const bakeParams = ref<NavmeshBakeParams>({ ...DEFAULT_BAKE_PARAMS })

  /* ---------- 烘焙产物（markRaw 防止 Vue reactive 干扰 wasm 对象）---------- */
  const navMeshRef = shallowRef<NavMesh | null>(null)
  const navQueryRef = shallowRef<NavMeshQuery | null>(null)
  const polygons = shallowRef<PolyRecord[]>([])

  /* ---------- Flood fill / 寻路 / module 高亮结果 ---------- */
  /** 起点 worldPos */
  const startPoint = ref<{ x: number; y: number; z: number } | null>(null)
  /** 终点 worldPos */
  const endPoint = ref<{ x: number; y: number; z: number } | null>(null)
  /** 起点拾取到的 polyRef（findNearestPoly 结果） */
  const startPolyRef = ref<number>(0)
  /** 终点拾取到的 polyRef */
  const endPolyRef = ref<number>(0)
  /** 可达 polyRef 集合（flood fill 结果） */
  const reachablePolyRefs = shallowRef<Set<number>>(new Set())
  /** 可达 module 集合（按 ModuleRuntime.name 索引） */
  const reachableModuleIds = shallowRef<Set<string>>(new Set())
  /** 不可达但被 navmesh 覆盖到的 module（绿/红对比用） */
  const unreachableModuleIds = shallowRef<Set<string>>(new Set())
  /** 跨 module 边界的 polygon 数量（仅作 UI 提示） */
  const crossModulePolyCount = ref<number>(0)
  /** 路径点（funnel 直线路径，世界坐标） */
  const pathPoints = shallowRef<Float32Array>(new Float32Array(0))

  /* ---------- 选点模式 ---------- */
  const pickMode = ref<PickMode>('start')

  /* ---------- 二维小地图选中的 module（用于联动 3D 聚焦/高亮） ---------- */
  const selectedModuleId = ref<string | null>(null)

  /* ---------- 异步 / 状态 ---------- */
  const loading = ref(false)
  const loadingText = ref('')
  const error = ref<string | null>(null)
  const lastBakeMs = ref(0)
  const bakeToken = ref(0)

  /* ---------- computed ---------- */
  const polyCount = computed(() => polygons.value.length)
  const hasNavmesh = computed(() => navMeshRef.value !== null && polygons.value.length > 0)
  const hasFloodFill = computed(() => reachablePolyRefs.value.size > 0)
  const hasPath = computed(() => pathPoints.value.length >= 6)

  /* ---------- actions ---------- */
  function setParams(patch: Partial<NavmeshBakeParams>) {
    bakeParams.value = { ...bakeParams.value, ...patch }
  }
  function resetParams() {
    bakeParams.value = { ...DEFAULT_BAKE_PARAMS }
  }

  function setLoading(v: boolean, text = '') {
    loading.value = v
    loadingText.value = v ? text : ''
  }
  function setError(msg: string | null) {
    error.value = msg
  }
  function bumpBakeToken(): number {
    bakeToken.value += 1
    return bakeToken.value
  }
  function isTokenAlive(token: number): boolean {
    return token === bakeToken.value
  }

  /**
   * 设置烘焙产物。NavMesh / NavMeshQuery 在调用前必须已经被 markRaw（这里再保险一次）。
   * 同时清空起点/终点/可达集合 —— 拓扑变了，旧的 polyRef 全部失效。
   */
  function setBakeResult(
    nm: NavMesh,
    nq: NavMeshQuery,
    polys: PolyRecord[],
    elapsedMs: number
  ) {
    navMeshRef.value = markRaw(nm)
    navQueryRef.value = markRaw(nq)
    polygons.value = markRaw(polys)
    triggerRef(polygons)
    lastBakeMs.value = elapsedMs
    // 拓扑变了 → 清空所有依赖 polyRef 的状态
    clearFloodAndPath()
  }

  function clearBakeResult() {
    if (navQueryRef.value) navQueryRef.value.destroy()
    if (navMeshRef.value) navMeshRef.value.destroy()
    navMeshRef.value = null
    navQueryRef.value = null
    polygons.value = []
    triggerRef(polygons)
    lastBakeMs.value = 0
    clearFloodAndPath()
  }

  function setStart(point: { x: number; y: number; z: number } | null, polyRef = 0) {
    startPoint.value = point
    startPolyRef.value = polyRef
    // 起点变 → 路径作废，flood fill 结果需要重新算
    pathPoints.value = new Float32Array(0)
    reachablePolyRefs.value = new Set()
    reachableModuleIds.value = new Set()
    unreachableModuleIds.value = new Set()
    crossModulePolyCount.value = 0
  }

  function setEnd(point: { x: number; y: number; z: number } | null, polyRef = 0) {
    endPoint.value = point
    endPolyRef.value = polyRef
    pathPoints.value = new Float32Array(0)
  }

  function setReachable(
    polyRefs: Set<number>,
    moduleIds: Set<string>,
    unreachableIds: Set<string>,
    crossCount: number
  ) {
    reachablePolyRefs.value = polyRefs
    reachableModuleIds.value = moduleIds
    unreachableModuleIds.value = unreachableIds
    crossModulePolyCount.value = crossCount
  }

  function setPath(points: Float32Array) {
    pathPoints.value = points
  }

  function clearFloodAndPath() {
    startPoint.value = null
    endPoint.value = null
    startPolyRef.value = 0
    endPolyRef.value = 0
    reachablePolyRefs.value = new Set()
    reachableModuleIds.value = new Set()
    unreachableModuleIds.value = new Set()
    crossModulePolyCount.value = 0
    pathPoints.value = new Float32Array(0)
  }

  function setPickMode(m: PickMode) {
    pickMode.value = m
  }

  function setSelectedModule(name: string | null) {
    selectedModuleId.value = name
  }

  return {
    // state
    bakeParams,
    navMeshRef,
    navQueryRef,
    polygons,
    startPoint,
    endPoint,
    startPolyRef,
    endPolyRef,
    reachablePolyRefs,
    reachableModuleIds,
    unreachableModuleIds,
    crossModulePolyCount,
    pathPoints,
    pickMode,
    selectedModuleId,
    loading,
    loadingText,
    error,
    lastBakeMs,
    bakeToken,
    // computed
    polyCount,
    hasNavmesh,
    hasFloodFill,
    hasPath,
    // actions
    setParams,
    resetParams,
    setLoading,
    setError,
    bumpBakeToken,
    isTokenAlive,
    setBakeResult,
    clearBakeResult,
    setStart,
    setEnd,
    setReachable,
    setPath,
    clearFloodAndPath,
    setPickMode,
    setSelectedModule
  }
})
