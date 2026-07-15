import type { Box3, Group } from 'three'

/** ---- 原始 JSON ---- */
export interface ModuleSpec {
  name: string
  transform: {
    position: [number, number, number]
    /** Hamilton 顺序 [w, x, y, z]；Three.js 中需 quat.set(arr[1], arr[2], arr[3], arr[0]) */
    rotation: [number, number, number, number]
    scale: [number, number, number]
  }
  bounds: { x: number; y: number; z: number }
  collision_name: string[]
  ply_name: string[]
}

export interface ModulesManifest {
  baseUrl: string
  morton: boolean
  fileType: string
  modules: ModuleSpec[]
}

/** ---- 运行时数据 ---- */
export interface ModuleRuntime extends ModuleSpec {
  /** 在 modules 数组中的下标，moduleIdMap 中存的值 = index + 1（0 保留为"空"） */
  index: number
  /** collision GLB 应用 transform 后的世界 AABB；未加载完成时为 empty Box3 */
  worldBox: Box3
  /** collision GLB 集合根 Group（已附加到 collisionScene）；加载失败为 null */
  group: Group | null
  loaded: boolean
  loadError?: string
}

/** ---- 栅格 walkable map ---- */
export interface WalkableMap {
  width: number
  height: number
  /** 世界坐标原点（mergedCollisionBox.min.{x,z}） */
  originX: number
  originZ: number
  /** 每格世界单位 = mergedCollisionBox.size.x / width，假设 X/Z 网格采用同 cellSize */
  cellSize: number
  /** 0=blocked, 1=walkable */
  walkable: Uint8Array
  /** 0=空（无地面），>0 表示 module index + 1 */
  moduleIdMap: Uint16Array
  /**
   * 每 cell 采纳的"地面"y 高度（世界坐标）。
   *
   * - walkable=1 的 cell：等于栅格化时被采纳为可走面的那次命中的 hit.point.y
   *   （即"法线朝上、坡度合格的最浅命中"）。
   * - walkable=0 的 cell：值为 NaN，不应被读取。
   *
   * 用途：A* / BFS 在做 4 邻接扩展时，需要比较两格地面 y 的高差；若高差
   * > maxStepHeight（默认 1.5m），则视为悬崖/深沟，不可直接跨越。
   *
   * 这是为了修复"栅格化把'沟顶平台'与'沟底平台'都打成 walkable=1，导致 A*
   * 一路穿沟底把不相邻的 module 错连"的缺陷。
   */
  heightMap: Float32Array

  /**
   * 4 邻接边"段落悬崖检测"结果（可选；由 useSegmentWalkable 预计算后写回）。
   *
   * passRight[idx]：cell idx 与其右邻 (idx+1) 之间是否可走（0=不可走 / 1=可走）。
   * passDown[idx] ：cell idx 与其下邻 (idx+width) 之间是否可走（0=不可走 / 1=可走）。
   *
   * 与 `heightMap` 的区别：
   *   - `heightMap` 只看两端 cell 各自被栅格化采纳的"地面点"y 差；
   *     若两端各自地面合法但中间是深沟（沟正下方栅格化吸到了沟底平台），
   *     |yA-yB| 仍可能 ≤ 1.5m，无法识别"中间没地面"。
   *   - `passRight/passDown` 在两端之间做 viewer-sdk 风格的"向下射线 + 中段
   *     采样"检测：射线起点抬高 0.5m，沿 A→B 在 0.25/0.5/0.75 处向下射线；
   *     若任一中段命中地面 y 既不接近 yA 也不接近 yB（容差 = maxStepHeight），
   *     或完全没命中（深渊），即视为不可走。这一步把"高墙、深沟、上下楼夹层"
   *     等几何意义上的不可达全部拦下，比仅看 |Δy| 严格得多。
   *
   * 若未预计算（字段为 undefined），A* / BFS 退回到 `heightMap` + 阈值判断。
   * 预计算入口：`prepareEdgePassability(map, terrainMeshes, options?)`。
   */
  passRight?: Uint8Array
  passDown?: Uint8Array
}

/** 跨格高差阈值（米）：相邻 cell 的地面 y 差超过此值视为不可直接跨越。
 *  1.5m ≈ 一个人能跨上去的最高台阶/小坡；超过即是楼上下/悬崖/深沟。
 */
export const MAX_STEP_HEIGHT = 1.5

/** ---- 可达连通分量（一个 module 内的一个连通子区域） ---- */
export interface ReachComponent {
  /** 全局唯一 component id（从 1 开始；0 保留为 unreached） */
  id: number
  /** 所属 module name */
  moduleName: string
  /** 该 component 包含的可达格数 */
  cellCount: number
  /** 该 component 在世界坐标下的"代表点"（用于绘制连线/标签）：取格集合的几何质心 */
  centerWorld: { x: number; z: number }
}

/** ---- 可达性树节点（每个节点对应一个 component） ---- */
export interface ReachTreeNode {
  /** 对应 component id */
  componentId: number
  /** 对应 module name（同 component.moduleName） */
  moduleName: string
  /** 从根 component 出发的层数（根=0） */
  depth: number
  /** 父节点 component id；根为 null */
  parentComponentId: number | null
  children: ReachTreeNode[]
}

/** ---- 可达性结果 ---- */
export interface ReachabilityResult {
  startWorld: { x: number; z: number }
  startCell: { i: number; j: number }
  /** 与 walkableMap 同尺寸，1=reachable */
  reachableCells: Uint8Array
  /** 可达模块 name 集合 */
  reachableModuleIds: Set<string>
  /** 每模块可达格数 */
  moduleCellCount: Record<string, number>
  /** 仅可达模块之间的邻接边（去重，已按字典序） */
  topology: Array<[string, string]>
  /** 起点是否被吸附；以及吸附偏移（米） */
  snapped: boolean
  snapDistance: number

  /** ---- Component 级精细信息（基于 cell-BFS 的真实可达连通块） ---- */
  /** 与 walkableMap 同尺寸：每个 reachable 格子的 component id（不可达=0） */
  componentIdMap: Int32Array
  /** 所有可达 component（id 升序） */
  components: ReachComponent[]
  /** 起点 component id（必然存在） */
  rootComponentId: number
  /** 从起点 component 出发的层次树（component 级 BFS） */
  reachTree: ReachTreeNode | null
  /** Component 级邻接边（无向、去重）—— 每条边都是"实际可走的接缝" */
  componentTopology: Array<[number, number]>
}

/** ---- 小地图视图状态（供 overlay 同步使用） ---- */
export interface MinimapViewState {
  baseCenterX: number
  baseCenterZ: number
  userOffsetX: number
  userOffsetZ: number
  userZoom: number
  /** 当前视锥半宽/半高（已含 zoom） */
  halfW: number
  halfH: number
  /** canvas DOM 区域，用于像素 ↔ 世界换算 */
  canvasRect: { left: number; top: number; width: number; height: number } | null
}

/** ---- 显示模式 ---- */
export type OverlayMode = 'reach' | 'topology' | 'tree' | 'off'

/** ---- 栅格分辨率 ---- */
export type GridResolution = 512 | 1024 | 2048
