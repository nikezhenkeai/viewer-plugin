/**
 * @changelog
 * | 版本   | 变更说明                                                                                          | 关联                                                                |
 * | v1.0.0 | 初始实现：从 ViewerSDK 内部 region-replace 模块列表反推真实场景 X/Z 平面 AABB；遍历 RegionModule[]，按 transform.position + bounds × scale 求并集 | REQ: 20260428-bounds 自动回填（场景边界从 SDK 实际加载场景计算） |
 * | v1.1.0 | 新增 SingleScene 兜底：region-modules 路径在 SingleSceneStrategy 下必然为空，改为遍历 THREE.Scene 找 SplatMesh 取世界 AABB；返回值改为带 source/reason 的 BoundsComputeResult，调用方据 reason 输出诊断日志 | REQ: 20260428-bounds 自动回填 |
 * | v1.2.0 | 适配项目实际使用的 @mkkellogg/gaussian-splats-3d（GS3D，非 spark2.0）：SplatMesh 通过鸭子类型识别（scenes 数组 + getSplatCount + getSplatCenter 三件套），用等距步长抽样最多 SAMPLE_LIMIT 个 splat 中心点求 AABB；保留 spark variant（getBoundingBox 路径）做兼容 | REQ: 20260428-bounds 自动回填 |
 * | v1.3.0 | 加载状态感知 + 分位数裁剪：①WeakMap 记录每个 SplatMesh 的上次 getSplatCount，console 提示「点云仍在加载」让用户知道再等等；②GS3D 路径改用 p2/p98 分位数裁剪（PERCENTILE_CLIP=0.02）替代 min/max，自动剔除 floater outlier（实测把 ±100m 量级压到 ±25m，贴近视觉密集主体）；③spark 路径保持 min/max（getBoundingBox 已是 SDK 聚合的中心 AABB） | REQ: 20260428-bounds 自动回填 |
 * | v1.4.0 | Y 维度采集：GS3D 路径同时收集 ys 数组并用 p2/p98 分位数裁剪；spark 路径同时收集 worldBox.min/max.y；BoundsConfig 新增可选 minY/maxY 字段；返回结果按需携带 Y 维度（供正交相机 Front/Side 视角使用，解决侧视视角场景极扁问题） | REQ: 正交视角切换（Y 维度补全） |
 * /@changelog
 *
 * @author v_djlzhou
 *
 * 设计要点：
 * 1. 双策略覆盖：
 *    a) RegionReplaceStrategy → 用 getModules() 拿原始 transform（未经 worldOffset 偏移）
 *    b) SingleSceneStrategy   → 遍历 sceneManager.getScene() 找 SplatMesh，抽样求世界 AABB
 * 2. 为什么不用 getModuleBoundsData()：返回的 center 是被 worldOffset 偏移过的渲染坐标
 *    （enableWorldRebase 时是动态值），写到 scene-config 应该是真实世界坐标。
 * 3. SDK 侧零改动，调用链全是公开方法。
 * 4. RegionModule 类型显式收口在本文件，未来 SDK 改 schema 只改这一处。
 * 5. 不考虑 transform.rotation：scene-config 的 bounds 是轴对齐 X/Z 范围，
 *    模块旋转后真实包围盒会变大但当前 PRD 不支持斜向边界，已知妥协。
 * 6. SingleScene 路径核心算法：
 *    - 鸭子类型识别 GS3D SplatMesh（scenes/getSplatCount/getSplatCenter）
 *    - 等距步长抽样 splat 中心 → applyMatrix4(matrixWorld) → 收集 X/Z 数组
 *    - 排序取 p2/p98 分位数作为 min/max（剔除 floater，见 LL-009）
 *    - 兼容保留 spark variant（getBoundingBox(true) → min/max）
 */

import * as THREE from 'three'
import type { ViewerSDK } from '@tencent/viewer-sdk'
import type { BoundsConfig } from '../types/scene-config'
import { round2 } from '../types/scene-config'

/**
 * SDK 内部 RegionModule 的最小契约（仅依赖本工具需要的字段）。
 * 显式重声明而不 import 自 SDK，是为了：
 *  - 避免 H5 端对 SDK 内部 type 的硬依赖
 *  - 让本工具在 SDK 字段重命名时只需改这里一处即可适配
 */
interface RegionModuleLike {
  id?: string
  transform?: {
    position?: [number, number, number]
    scale?: [number, number, number]
  }
  bounds?: { x: number; y: number; z: number }
}

/** 计算结果来源（用于诊断日志） */
export type BoundsComputeSource = 'region-modules' | 'single-scene-aabb'

/** 计算失败原因（穷举所有静默 null 路径，便于排查） */
export type BoundsComputeReason =
  | 'no-sdk'
  | 'no-scene-manager'
  | 'no-gs-manager'
  | 'no-strategy-manager'
  | 'no-modules-and-no-mesh' // 既不是 region-replace 又找不到 SplatMesh
  | 'modules-empty-fields' // region 模块都缺 transform/bounds
  | 'single-aabb-empty' // SplatMesh 包围盒退化（未加载完成？）

export interface BoundsComputeResult {
  bounds: BoundsConfig | null
  source: BoundsComputeSource | null
  reason: BoundsComputeReason | null
  /** 命中模块/网格数（诊断用） */
  hitCount: number
}

/**
 * 从已加载的 ViewerSDK 实例计算所有 region 模块在 X/Z 平面上的 AABB 并集。
 *
 * 优先策略：
 *  1) RegionReplaceStrategy → 拿原始 RegionModule.transform 算 X/Z 并集（精确，不受 worldOffset 影响）
 *  2) SingleSceneStrategy   → 遍历 THREE.Scene 找 SplatMesh / 大型 Mesh，取世界 AABB
 *
 * @returns BoundsComputeResult：bounds 为 null 时 reason 必有值
 */
export function computeBoundsResult(sdk: ViewerSDK | null): BoundsComputeResult {
  if (!sdk) return fail('no-sdk')

  const sceneManager = sdk.getSceneManager?.()
  if (!sceneManager) return fail('no-scene-manager')

  const gsManager = sceneManager.getGaussianSplattingManager?.()
  if (!gsManager) return fail('no-gs-manager')

  const strategyManager = gsManager.getStrategyManager?.()
  if (!strategyManager) return fail('no-strategy-manager')

  // ---- 路径 1：RegionReplaceStrategy ----
  const modules = (strategyManager.getModules?.() ?? []) as RegionModuleLike[]
  if (modules.length > 0) {
    const r = computeFromRegionModules(modules)
    if (r) return { bounds: r.bounds, source: 'region-modules', reason: null, hitCount: r.hitCount }
    // 模块存在但字段缺失 → 落到 single 兜底
  }

  // ---- 路径 2：SingleSceneStrategy（或 region 模块字段缺失的兜底） ----
  const threeScene = sceneManager.getScene?.()
  if (threeScene) {
    const r = computeFromThreeScene(threeScene)
    if (r.bounds) return { bounds: r.bounds, source: 'single-scene-aabb', reason: null, hitCount: r.hitCount }
    // SplatMesh 找到但全部 AABB 退化 → 报更精确的原因，便于排查
    if (r.foundSplatMesh) return fail('single-aabb-empty')
  }

  // 都失败：根据 modules 是否非空给出更精确的原因
  if (modules.length > 0) return fail('modules-empty-fields')
  return fail('no-modules-and-no-mesh')
}

/** 兼容旧调用方：仅返回 bounds。新代码请用 computeBoundsResult 拿诊断信息。 */
export function computeSceneBoundsFromSdk(
  sdk: ViewerSDK | null,
): BoundsConfig | null {
  return computeBoundsResult(sdk).bounds
}

function fail(reason: BoundsComputeReason): BoundsComputeResult {
  return { bounds: null, source: null, reason, hitCount: 0 }
}

/**
 * 路径 1：RegionReplace —— 模块原始 transform 求 X/Z AABB 并集。
 * @returns null 表示模块都缺 transform/bounds 字段
 */
function computeFromRegionModules(
  modules: RegionModuleLike[],
): { bounds: BoundsConfig; hitCount: number } | null {
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minZ = Number.POSITIVE_INFINITY
  let maxZ = Number.NEGATIVE_INFINITY
  let hit = 0

  for (const mod of modules) {
    const pos = mod?.transform?.position
    const bounds = mod?.bounds
    if (!pos || !bounds) continue

    const cx = pos[0]
    const cz = pos[2]
    const scaleX = mod.transform?.scale?.[0] ?? 1
    const scaleZ = mod.transform?.scale?.[2] ?? 1

    // bounds.x 是模块沿 X 轴的总长度（gs.ts §RegionModule.bounds 注释），缩放后取半
    const halfW = (bounds.x * scaleX) / 2
    const halfD = (bounds.z * scaleZ) / 2

    if (Number.isFinite(cx) && Number.isFinite(halfW) && Number.isFinite(cz) && Number.isFinite(halfD)) {
      if (cx - halfW < minX) minX = cx - halfW
      if (cx + halfW > maxX) maxX = cx + halfW
      if (cz - halfD < minZ) minZ = cz - halfD
      if (cz + halfD > maxZ) maxZ = cz + halfD
      hit++
    }
  }

  if (hit === 0 || !Number.isFinite(minX)) return null
  return {
    bounds: { minX: round2(minX), maxX: round2(maxX), minZ: round2(minZ), maxZ: round2(maxZ) },
    hitCount: hit,
  }
}

/**
 * 鸭子类型识别 SplatMesh（不 instanceof 是为了避免 H5 端硬依赖第三方包，且要兼容多 SDK）。
 *
 * - GS3D（@mkkellogg/gaussian-splats-3d，项目主用）：scenes 数组 + getSplatCount + getSplatCenter 三件套
 * - spark（@sparkjsdev/spark / @tencent/spark，兼容）：getBoundingBox 函数（Three.js 公共类没这个实例方法）
 *
 * 不认 spark2 的 splats/numSplats 字段：GS3D 某些内部 mesh 也可能挂带 splat 字眼字段，误判风险。
 */
type SplatVariant = 'gs3d' | 'spark'

interface Gs3dSplatMeshLike extends THREE.Object3D {
  scenes: unknown[]
  getSplatCount: () => number
  getSplatCenter: (
    globalSplatIndex: number,
    outCenter: THREE.Vector3,
    applySceneTransform?: boolean,
  ) => void
}

interface SparkSplatMeshLike extends THREE.Object3D {
  getBoundingBox: (centersOnly?: boolean) => THREE.Box3
}

function classifySplatMesh(obj: THREE.Object3D): SplatVariant | null {
  const a = obj as unknown as Record<string, unknown>
  if (
    Array.isArray(a.scenes) &&
    typeof a.getSplatCount === 'function' &&
    typeof a.getSplatCenter === 'function'
  ) {
    return 'gs3d'
  }
  if (typeof a.getBoundingBox === 'function') return 'spark'
  return null
}

/**
 * 调试辅助：把 traverse 路径上每个对象的关键字段打印出来。
 * 给 Viewport 在 bounds 计算失败时调用，便于定位 SplatMesh 真实挂载位置和字段构造。
 */
function dumpSceneTree(scene: THREE.Scene): void {
  const lines: string[] = []
  const visit = (obj: THREE.Object3D, d: number) => {
    const a = obj as unknown as Record<string, unknown>
    const tags: string[] = []
    if (typeof a.getBoundingBox === 'function') tags.push('hasGetBoundingBox')
    if (Array.isArray(a.scenes)) tags.push(`scenes=${(a.scenes as unknown[]).length}`)
    if (typeof a.getSplatCount === 'function') tags.push('hasGetSplatCount')
    if (typeof a.getSplatCenter === 'function') tags.push('hasGetSplatCenter')
    if ('geometry' in a && a.geometry) tags.push('hasGeometry')
    if ('material' in a && a.material) tags.push('hasMaterial')
    lines.push(
      `${'  '.repeat(d)}- ${obj.type}/${obj.constructor?.name ?? '?'}` +
        ` name="${obj.name || ''}"` +
        ` children=${obj.children?.length ?? 0}` +
        (tags.length ? ` [${tags.join(',')}]` : ''),
    )
    obj.children?.forEach((c) => visit(c, d + 1))
  }
  visit(scene, 0)
  // eslint-disable-next-line no-console
  console.warn('[bounds-recompute] THREE.Scene 结构 dump：\n' + lines.join('\n'))
}

export { dumpSceneTree }

/**
 * 路径 2：SingleScene 兜底 —— 计算 SplatMesh 在 X/Z 平面的真实 AABB（GS3D 用分位数裁剪，spark 用 min/max）。
 *
 * GS3D 路径（@mkkellogg/gaussian-splats-3d，项目主用）：
 *   1. 等距步长抽样最多 SAMPLE_LIMIT 个 splat（步长 ⌈total/SAMPLE_LIMIT⌉，确定性可复现）
 *   2. getSplatCenter(i, out, true) 拿 sceneTransform 后的中心 → applyMatrix4(matrixWorld) 转世界
 *   3. 收集到 xs/zs 数组，最后排序取 p2/p98 分位数（剔除 floater outlier，见 LL-009）
 *
 * Spark 路径（@sparkjsdev/spark，兼容保留）：
 *   - splatMesh.getBoundingBox(true) 已是 SDK 内部聚合的中心 AABB，没 floater 概念，直接 min/max
 *
 * 多个 SplatMesh 时取并集；过程同时检测 getSplatCount 变化提示「点云仍在加载」。
 *
 * @returns bounds 为 null 表示场景里没找到任何 SplatMesh 或所有 SplatMesh 都未就绪
 */
const SAMPLE_LIMIT = 5000

/**
 * 分位数裁剪阈值：剔除两端各 PERCENTILE_CLIP 的 outlier。
 * GS3D 重建的点云通常含大量 floater（远处天空/相机前浮点/重建噪声），
 * 直接 min/max 会被极少数远点撑爆（实测 floater 能把 AABB 拉到 ±100m，
 * 而视觉密集主体只在 ±25m 内）。
 * 用 p2/p98 自动剔除 2% outlier，反映"视觉密集区"边界。
 * 阈值经验值：1%~5% 都合理，2% 是平衡点（保留绝大多数有效点 + 干掉极端噪声）。
 */
const PERCENTILE_CLIP = 0.02

/**
 * 在已排序数组中按比例取分位数（线性插值）。
 * @param sortedAsc 升序数组
 * @param p 0~1 的比例，例如 0.02 = 第 2 百分位
 */
function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return Number.NaN
  if (sortedAsc.length === 1) return sortedAsc[0]
  const clamped = Math.min(1, Math.max(0, p))
  const pos = clamped * (sortedAsc.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  if (lo === hi) return sortedAsc[lo]
  const frac = pos - lo
  return sortedAsc[lo] * (1 - frac) + sortedAsc[hi] * frac
}

/**
 * 记录每个 SplatMesh 上一次 getSplatCount 的快照，用来判断"点云是否还在加载"。
 * GS3D 的 addSplatScene 是流式的：splatBuffer 按 chunk 解码进来，getSplatCount 会一直涨。
 * 在数据没稳定前算 AABB，每次结果都会变（不是抽样不稳定，是真实点云在变）。
 * key = splatMesh.uuid，value = 上次 total
 */
const lastSplatCountByMesh = new WeakMap<THREE.Object3D, number>()

function computeFromThreeScene(
  scene: THREE.Scene,
): { bounds: BoundsConfig | null; hitCount: number; foundSplatMesh: boolean } {
  // GS3D 路径：收集所有 sampled splat 的 X/Y/Z 到数组，最后用分位数算 min/max（剔除 outlier）
  // spark 路径：直接用 getBoundingBox 给的 min/max（SDK 内部已聚合，没 floater 概念）
  const xs: number[] = []
  const ys: number[] = []
  const zs: number[] = []
  let sparkMinX = Number.POSITIVE_INFINITY
  let sparkMaxX = Number.NEGATIVE_INFINITY
  let sparkMinY = Number.POSITIVE_INFINITY
  let sparkMaxY = Number.NEGATIVE_INFINITY
  let sparkMinZ = Number.POSITIVE_INFINITY
  let sparkMaxZ = Number.NEGATIVE_INFINITY
  let sparkHit = 0
  let hit = 0
  let foundSplatMesh = false

  // 确保所有对象的 worldMatrix 是最新的（场景刚加载时可能还没 render → 没 update）
  scene.updateMatrixWorld(true)

  // 复用临时变量，避免 5000 次循环里 new Vector3
  const tmpCenter = new THREE.Vector3()
  const tmpWorld = new THREE.Vector3()

  scene.traverse((obj) => {
    if (!obj.visible) return
    const variant = classifySplatMesh(obj)
    if (!variant) return
    foundSplatMesh = true

    if (variant === 'gs3d') {
      const mesh = obj as unknown as Gs3dSplatMeshLike
      let total = 0
      try {
        total = mesh.getSplatCount() | 0
      } catch {
        return
      }
      if (total <= 0) return

      // 均匀步长抽样：保证大场景也能在固定开销内算完
      const step = Math.max(1, Math.ceil(total / SAMPLE_LIMIT))
      let localHit = 0
      for (let i = 0; i < total; i += step) {
        try {
          mesh.getSplatCenter(i, tmpCenter, true) // applySceneTransform=true
        } catch {
          continue
        }
        if (
          !Number.isFinite(tmpCenter.x) ||
          !Number.isFinite(tmpCenter.y) ||
          !Number.isFinite(tmpCenter.z)
        ) {
          continue
        }
        // mesh-local → world
        tmpWorld.copy(tmpCenter).applyMatrix4(obj.matrixWorld)
        xs.push(tmpWorld.x)
        ys.push(tmpWorld.y)
        zs.push(tmpWorld.z)
        localHit++
      }
      if (localHit > 0) hit++
      // 与上次 total 对比，提示点云是否还在加载
      const prevTotal = lastSplatCountByMesh.get(obj)
      lastSplatCountByMesh.set(obj, total)
      let loadingHint = ''
      if (typeof prevTotal === 'number' && prevTotal !== total) {
        const delta = total - prevTotal
        const deltaRate = Math.abs(delta) / Math.max(1, prevTotal)
        loadingHint =
          ` ⚠️ 点云仍在加载（上次 total=${prevTotal}，本次 ${delta > 0 ? '+' : ''}${delta}，` +
          `变化 ${(deltaRate * 100).toFixed(1)}%），等加载完再点重算结果会更稳定`
      }
      // eslint-disable-next-line no-console
      console.log(
        `[bounds-recompute] gs3d-sample: total=${total} step=${step} sampled=${localHit}${loadingHint}`,
      )
      return
    }

    // spark variant
    const sparkMesh = obj as unknown as SparkSplatMeshLike
    let localBox: THREE.Box3 | null = null
    try {
      localBox = sparkMesh.getBoundingBox(true)
    } catch {
      return
    }
    if (!localBox || localBox.isEmpty()) return
    if (
      !Number.isFinite(localBox.min.x) ||
      !Number.isFinite(localBox.max.x) ||
      !Number.isFinite(localBox.min.y) ||
      !Number.isFinite(localBox.max.y) ||
      !Number.isFinite(localBox.min.z) ||
      !Number.isFinite(localBox.max.z)
    ) {
      return
    }
    const worldBox = localBox.clone().applyMatrix4(obj.matrixWorld)
    if (worldBox.min.x < sparkMinX) sparkMinX = worldBox.min.x
    if (worldBox.max.x > sparkMaxX) sparkMaxX = worldBox.max.x
    if (worldBox.min.y < sparkMinY) sparkMinY = worldBox.min.y
    if (worldBox.max.y > sparkMaxY) sparkMaxY = worldBox.max.y
    if (worldBox.min.z < sparkMinZ) sparkMinZ = worldBox.min.z
    if (worldBox.max.z > sparkMaxZ) sparkMaxZ = worldBox.max.z
    sparkHit++
    hit++
  })

  if (hit === 0) {
    return { bounds: null, hitCount: 0, foundSplatMesh }
  }

  // 聚合最终 X/Y/Z min/max：GS3D 用分位数裁剪，spark 用原始 min/max，再取并集
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  let minZ = Number.POSITIVE_INFINITY
  let maxZ = Number.NEGATIVE_INFINITY

  if (xs.length > 0) {
    // 排序后取 p2/p98（剔除两端各 2% outlier，去掉远处 floater 噪声）
    xs.sort((a, b) => a - b)
    ys.sort((a, b) => a - b)
    zs.sort((a, b) => a - b)
    const xLo = percentile(xs, PERCENTILE_CLIP)
    const xHi = percentile(xs, 1 - PERCENTILE_CLIP)
    const yLo = percentile(ys, PERCENTILE_CLIP)
    const yHi = percentile(ys, 1 - PERCENTILE_CLIP)
    const zLo = percentile(zs, PERCENTILE_CLIP)
    const zHi = percentile(zs, 1 - PERCENTILE_CLIP)
    if (xLo < minX) minX = xLo
    if (xHi > maxX) maxX = xHi
    if (yLo < minY) minY = yLo
    if (yHi > maxY) maxY = yHi
    if (zLo < minZ) minZ = zLo
    if (zHi > maxZ) maxZ = zHi
    // 给开发者看「裁剪前 vs 裁剪后」差距，验证 outlier 影响
    const rawMinX = xs[0]
    const rawMaxX = xs[xs.length - 1]
    const rawMinY = ys[0]
    const rawMaxY = ys[ys.length - 1]
    const rawMinZ = zs[0]
    const rawMaxZ = zs[zs.length - 1]
    // eslint-disable-next-line no-console
    console.log(
      `[bounds-recompute] gs3d-percentile-clip(p${PERCENTILE_CLIP * 100}/p${(1 - PERCENTILE_CLIP) * 100}) | ` +
        `samples=${xs.length} | ` +
        `raw X=[${rawMinX.toFixed(2)}, ${rawMaxX.toFixed(2)}] Y=[${rawMinY.toFixed(2)}, ${rawMaxY.toFixed(2)}] Z=[${rawMinZ.toFixed(2)}, ${rawMaxZ.toFixed(2)}] → ` +
        `clipped X=[${xLo.toFixed(2)}, ${xHi.toFixed(2)}] Y=[${yLo.toFixed(2)}, ${yHi.toFixed(2)}] Z=[${zLo.toFixed(2)}, ${zHi.toFixed(2)}]`,
    )
  }

  if (sparkHit > 0) {
    if (sparkMinX < minX) minX = sparkMinX
    if (sparkMaxX > maxX) maxX = sparkMaxX
    if (sparkMinY < minY) minY = sparkMinY
    if (sparkMaxY > maxY) maxY = sparkMaxY
    if (sparkMinZ < minZ) minZ = sparkMinZ
    if (sparkMaxZ > maxZ) maxZ = sparkMaxZ
  }

  if (!Number.isFinite(minX)) {
    return { bounds: null, hitCount: 0, foundSplatMesh }
  }

  const bounds: BoundsConfig = {
    minX: round2(minX),
    maxX: round2(maxX),
    minZ: round2(minZ),
    maxZ: round2(maxZ),
  }
  // Y 维度只在有有效数据时添加（避免 NaN/Infinity 污染已有逻辑）
  if (Number.isFinite(minY) && Number.isFinite(maxY)) {
    bounds.minY = round2(minY)
    bounds.maxY = round2(maxY)
  }
  return {
    bounds,
    hitCount: hit,
    foundSplatMesh,
  }
}

/**
 * 把 BoundsComputeReason 翻成给开发者看的中文描述（供 console 诊断）。
 */
export function describeBoundsReason(reason: BoundsComputeReason): string {
  switch (reason) {
    case 'no-sdk':
      return 'SDK 实例不存在（场景未加载？）'
    case 'no-scene-manager':
      return 'SceneManager 未就绪（onSceneReady 之前？）'
    case 'no-gs-manager':
      return 'GaussianSplattingManager 未初始化（场景配置缺高斯参数？）'
    case 'no-strategy-manager':
      return 'StrategyManager 未初始化'
    case 'no-modules-and-no-mesh':
      return 'SingleScene 模式且 THREE.Scene 中找不到 SplatMesh / 几何体（资源未加载完成？）'
    case 'modules-empty-fields':
      return 'RegionReplace 模块存在但全部缺 transform/bounds 字段'
    case 'single-aabb-empty':
      return 'SplatMesh 包围盒退化为空'
    default:
      return reason
  }
}

/**
 * 判断当前 bounds 是否是默认值（用于"仅默认值才自动回填"策略）。
 *
 * 严格按照 createDefaultSceneConfig() 的初值 (-50/50/-50/50) 比较；
 * 如果场景真实尺寸正好是 100×100 且对称居中，会被误判为默认值并被覆盖
 * —— 这是已知盲区，但概率极低且后果可逆（用户随时可手动改 + 兜底重算按钮存在）。
 */
export function isDefaultBounds(bounds: BoundsConfig): boolean {
  return (
    bounds.minX === -50 &&
    bounds.maxX === 50 &&
    bounds.minZ === -50 &&
    bounds.maxZ === 50
  )
}
