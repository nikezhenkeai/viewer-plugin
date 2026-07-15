/**
 * obb-line-segment-builder — 12 段 OBB 线框构造工具（纯函数模块）
 *
 * 职责：
 *   把"12 段 OBB 几何 + vertexColor + LineMaterial + dispose"的完整范式
 *   提炼为可复用的纯函数集合，供 BoundsHighlightRenderer（选中态）和
 *   PersistentHighlightRenderer（持久态）共享，避免几何/视觉规格在两处各自漂移。
 *
 * 设计约定：
 *   · 本模块不持有任何 Three.js 场景引用，不产生副作用
 *   · createOBBSegments 是唯一"构造并挂载"的入口，调用方持有返回的 OBBSegmentResult
 *     并负责 scene.add(result.group) / disposeOBBSegments(result, scene)
 *   · 12 段顺序契约（buildEdgePositions / buildEdgeColors 严格对齐）：
 *       底 4 (index 0~3) + 顶 4 (index 4~7) + 竖 4 (index 8~11)
 *
 * @changelog
 * | 版本   | 变更说明                                                           | 关联                  |
 * | v1.0.0 | 初始实现：从 BoundsHighlightRenderer v1.5.0 抽出几何/颜色/材质/dispose 工具集 | REQ: 大场景标注辅助（架构优化）|
 * | v1.1.0 | 修复持久态线框穿透 bug：去掉 HighlightStyle.opacity 字段和 transparent pass 分支；createLineMaterial 统一 transparent:false+depthWrite:true（opaque pass）；PERSISTENT_STYLES 改用暗色+细线区分视觉权重，不依赖 opacity | REQ: 大场景标注辅助（穿透修复）|
 * /@changelog
 *
 * @author v_djlzhou
 */
import * as THREE from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { SelectionAABB } from '../../stores/scene'

/* ============================================================
 * 公共类型
 * ============================================================ */

export type HighlightLabel = 'unlabeled' | 'floor' | 'prop'

export interface HighlightStyle {
  color: number
  linewidth: number
  dashed: boolean
  dashSize: number
  gapSize: number
  /**
   * 正面 4 段独立颜色（仅选中态 prop 使用，缺省 → 所有段同色）。
   * "正面 4 段"固定为 face 0（本地 +Z），段 index {2, 6, 10, 11}。
   */
  frontColor?: number
}

/* ============================================================
 * 样式表（统一定义，两个 Renderer 均从此读取）
 * ============================================================ */

/**
 * 选中态样式（BoundsHighlightRenderer 用）。
 *
 * ⚠️ unlabeled/floor/prop 的颜色、线宽含义由历史多个版本迭代确定，
 *   修改前请确认 BoundsHighlightRenderer 的 v1.x 变更记录中无相关约束。
 */
export const SELECTION_STYLES: Readonly<Record<HighlightLabel, HighlightStyle>> = {
  unlabeled: {
    color: 0xffcc00,
    linewidth: 5,
    dashed: true,
    dashSize: 0.3,
    gapSize: 0.15,
  },
  floor: {
    color: 0xa78bfa,
    linewidth: 5,
    dashed: false,
    dashSize: 0.3,
    gapSize: 0.15,
  },
  prop: {
    color: 0x00cc66,
    frontColor: 0x4184d2,
    linewidth: 5,
    dashed: false,
    dashSize: 0.3,
    gapSize: 0.15,
  },
}

/**
 * 持久态样式（PersistentHighlightRenderer 用）。
 *
 * 设计原则：
 *   · 不使用 opacity < 1（会导致 transparent pass 问题，splat 无深度写入，线框穿透场景）
 *   · 用更暗的颜色 + 更细的线宽（1.5px vs 选中态 5px）区分视觉权重
 *   · 故意省略 frontColor —— 持久态传递 binary "已标/未标"信息，不需要正面方向细节
 */
export const PERSISTENT_STYLES: Readonly<Record<'floor' | 'prop', HighlightStyle>> = {
  floor: {
    color: 0x5a3db5,   // #a78bfa 选中态紫 降亮约 40%
    linewidth: 1.5,
    dashed: false,
    dashSize: 0.3,
    gapSize: 0.15,
  },
  prop: {
    color: 0x1a7a42,   // #00cc66 选中态绿 降亮约 40%
    linewidth: 1.5,
    dashed: false,
    dashSize: 0.3,
    gapSize: 0.15,
  },
}

/* ============================================================
 * face 段索引集合（v1.5.0 契约，buildEdgePositions 段顺序对齐）
 *
 * buildEdgePositions 段顺序：
 *   底 4 段（0~3）→ zMin边/+X边/+Z边/-X边
 *   顶 4 段（4~7）→ zMin边/+X边/+Z边/-X边
 *   竖 4 段（8~11）→ (xMin,zMin)/(xMax,zMin)/(xMax,zMax)/(xMin,zMax)
 *
 * face 0 (+Z 前)：底+Z(2) 顶+Z(6) 竖(xMax,zMax)(10) 竖(xMin,zMax)(11)
 * face 1 (+X 右)：底+X(1) 顶+X(5) 竖(xMax,zMin)(9)  竖(xMax,zMax)(10)
 * face 2 (-Z 后)：底zMin(0) 顶zMin(4) 竖(xMin,zMin)(8) 竖(xMax,zMin)(9)
 * face 3 (-X 左)：底-X(3) 顶-X(7)   竖(xMin,zMin)(8) 竖(xMin,zMax)(11)
 * ============================================================ */
export const FACE_SEGMENT_SETS: Readonly<Record<0 | 1 | 2 | 3, ReadonlySet<number>>> = {
  0: new Set([2, 6, 10, 11]),
  1: new Set([1, 5, 9, 10]),
  2: new Set([0, 4, 8, 9]),
  3: new Set([3, 7, 8, 11]),
}

/* ============================================================
 * 12 段 OBB 几何
 * ============================================================ */

/**
 * 构造 12 段 OBB 的本地坐标 positions（XZ 以盒子中心为原点，Y 用世界 yBase/yTop）。
 *
 * 本地坐标系约定：
 *   · X / Z 以盒子中心为原点（[-halfW, +halfW] × [-halfD, +halfD]）
 *   · Y 仍用世界 yBase / yTop（不平移到中心），group.position.y = 0
 *     靠 Y 顶点本身落到正确高度，避免 group.position.y 再算补偿
 *
 * 段顺序（与 buildEdgeColors / FACE_SEGMENT_SETS 严格对齐，不可乱改）：
 *   底 4 (0~3): (xMin,zMin)→(xMax,zMin) / (xMax,zMin)→(xMax,zMax) /
 *               (xMax,zMax)→(xMin,zMax) / (xMin,zMax)→(xMin,zMin)
 *   顶 4 (4~7): 同上，y = yTop
 *   竖 4 (8~11): 四角竖线 (xMin,zMin) / (xMax,zMin) / (xMax,zMax) / (xMin,zMax)
 */
export function buildEdgePositions(
  halfW: number,
  halfD: number,
  yBase: number,
  yHeight: number,
): number[] {
  const yTop = yBase + yHeight
  const xMin = -halfW
  const xMax = +halfW
  const zMin = -halfD
  const zMax = +halfD

  const corners = (y: number) =>
    [
      [xMin, y, zMin, xMax, y, zMin],
      [xMax, y, zMin, xMax, y, zMax],
      [xMax, y, zMax, xMin, y, zMax],
      [xMin, y, zMax, xMin, y, zMin],
    ].flat()

  const verticals: Array<[number, number]> = [
    [xMin, zMin],
    [xMax, zMin],
    [xMax, zMax],
    [xMin, zMax],
  ]
  const verticalSegments = verticals.map(([x, z]) => [x, yBase, z, x, yTop, z]).flat()

  return [...corners(yBase), ...corners(yTop), ...verticalSegments]
}

/**
 * 构造 12 段的 instanceColor 数组（与 buildEdgePositions 段顺序严格对齐）。
 *
 * LineSegmentsGeometry.setColors 格式：每段 2 顶点 × 3(RGB) = 6 个值。
 *
 * 分配规则：
 *   · style.frontColor 缺省（floor / unlabeled / 持久态）→ 全部 style.color
 *   · 否则：FACE_SEGMENT_SETS[frontFaceIndex] 内的 4 段 → frontColor，其余 8 段 → color
 */
export function buildEdgeColors(
  style: HighlightStyle,
  frontFaceIndex: 0 | 1 | 2 | 3 = 0,
): number[] {
  const base = new THREE.Color(style.color)
  const front = style.frontColor !== undefined ? new THREE.Color(style.frontColor) : base
  const frontSet = FACE_SEGMENT_SETS[frontFaceIndex]
  const colors: number[] = []
  for (let segIdx = 0; segIdx < 12; segIdx++) {
    const c = frontSet.has(segIdx) ? front : base
    colors.push(c.r, c.g, c.b, c.r, c.g, c.b)
  }
  return colors
}

/* ============================================================
 * LineMaterial 构造
 * ============================================================ */

/**
 * 创建 LineMaterial。
 *
 * 所有线框统一走 opaque pass（transparent:false + depthWrite:true）：
 *   · splat 点云本身 depthWrite:false（半透明粒子标准做法），渲染后 z-buffer 无 splat 深度
 *   · 若线框走 transparent pass（transparent:true），depthTest 测到的是空壳 z-buffer，
 *     全部通过 → 线框穿透场景（bug 根因）
 *   · 统一 opaque 后，线框在 splat 之前渲染并写入 z-buffer，splat 再以半透明叠加，
 *     视觉上线框正确被场景遮挡
 *
 * 视觉权重区分：不用 opacity，改用颜色亮度 + 线宽（见 SELECTION_STYLES / PERSISTENT_STYLES）。
 *
 * ⚠️ material.color 固定为白（0xffffff）：
 *   vertexColors:true 时，最终颜色 = vertexColor × material.color / 255，
 *   material.color 非白会对 vertexColor 产生"通道门"乘法效果（v1.4.1 历史 bug）。
 *
 * ⚠️ resolution 首帧 fallback：
 *   默认 (1,1) 会让 linewidth 被解释成 NDC，直接覆盖整屏（v1.1.1 紫屏 bug 根因）。
 *   LineSegments2.onBeforeRender 每帧自动同步，此处仅提供首帧安全值。
 *
 * ⚠️ 不要覆盖 segments.onBeforeRender：
 *   LineSegments2 内置该回调同步 resolution，覆盖会导致紫屏 bug 复发（v1.1.2）。
 */
export function createLineMaterial(style: HighlightStyle): LineMaterial {
  const material = new LineMaterial({
    color: 0xffffff,
    linewidth: style.linewidth,
    dashed: style.dashed,
    dashSize: style.dashSize,
    gapSize: style.gapSize,
    worldUnits: false,
    vertexColors: true,
    transparent: false,
    depthTest: true,
    depthWrite: true,
  })
  material.resolution.set(
    typeof window !== 'undefined' ? window.innerWidth : 1920,
    typeof window !== 'undefined' ? window.innerHeight : 1080,
  )
  return material
}

/* ============================================================
 * OBBSegmentResult — 一组完整 OBB 线框资源的持有结构
 * ============================================================ */

export interface OBBSegmentResult {
  /** Three.js Group，负责 position（XZ 中心）+ rotation.y（OBB 朝向） */
  group: THREE.Group
  /** LineSegments2，渲染 12 段胖线 */
  segments: LineSegments2
  /** LineSegmentsGeometry，live 更新时直接操作 positions/colors */
  segGeometry: LineSegmentsGeometry
  /** LineMaterial，live 更新时不重建 */
  material: LineMaterial
}

/* ============================================================
 * createOBBSegments — 一次性构造完整 OBB 线框
 * ============================================================ */

/**
 * 构造一组完整 OBB 线框（group + segments + geometry + material）。
 *
 * 调用方负责：
 *   · `scene.add(result.group)`（本函数不 add，保持无副作用）
 *   · `disposeOBBSegments(result, scene)`（清理 WebGL 资源 + 从场景移除）
 *
 * @param aabb          目标 AABB（含可选 rotationY 弧度）
 * @param style         视觉样式（颜色/线宽/透明度等）
 * @param frontFaceIndex 正面朝向段索引（v5.0.0 起 BoundsHighlightRenderer 固定传 0）
 * @param renderOrder   Three.js renderOrder，选中态 1002，持久态 1001
 */
export function createOBBSegments(
  aabb: SelectionAABB,
  style: HighlightStyle,
  frontFaceIndex: 0 | 1 | 2 | 3 = 0,
  renderOrder = 1002,
): OBBSegmentResult {
  const yBase = aabb.minY ?? 0.02
  const yTop = aabb.maxY ?? yBase + 1
  const yHeight = Math.max(yTop - yBase, 0.001)
  const halfW = (aabb.maxX - aabb.minX) / 2
  const halfD = (aabb.maxZ - aabb.minZ) / 2
  const centerX = (aabb.minX + aabb.maxX) / 2
  const centerZ = (aabb.minZ + aabb.maxZ) / 2

  const group = new THREE.Group()
  group.renderOrder = renderOrder
  group.position.set(centerX, 0, centerZ)
  group.rotation.y = aabb.rotationY ?? 0

  const positions = buildEdgePositions(halfW, halfD, yBase, yHeight)
  const colors = buildEdgeColors(style, frontFaceIndex)

  const segGeometry = new LineSegmentsGeometry()
  segGeometry.setPositions(positions)
  segGeometry.setColors(colors)

  const material = createLineMaterial(style)

  const segments = new LineSegments2(segGeometry, material)
  segments.renderOrder = renderOrder

  if (style.dashed) {
    segments.computeLineDistances()
  }

  group.add(segments)

  return { group, segments, segGeometry, material }
}

/* ============================================================
 * liveUpdateOBB — 零销毁增量更新（v1.3.0 live 路径）
 * ============================================================ */

/**
 * 对已有 OBBSegmentResult 做增量更新：仅更新几何 positions/colors 和 group transform，
 * 零 WebGL 对象销毁/重建。
 *
 * 触发条件：style 和 label 不变，仅 AABB 数据变化（translate/scale/rotate 拖拽 live 路径）。
 *
 * 注意：若 style 本身改变（如选中态切换 label），必须重走 createOBBSegments，
 *       本函数只保证"同 style 的几何数据增量更新"。
 */
export function liveUpdateOBB(
  result: OBBSegmentResult,
  aabb: SelectionAABB,
  style: HighlightStyle,
  frontFaceIndex: 0 | 1 | 2 | 3 = 0,
): void {
  const yBase = aabb.minY ?? 0.02
  const yTop = aabb.maxY ?? yBase + 1
  const yHeight = Math.max(yTop - yBase, 0.001)
  const halfW = (aabb.maxX - aabb.minX) / 2
  const halfD = (aabb.maxZ - aabb.minZ) / 2
  const centerX = (aabb.minX + aabb.maxX) / 2
  const centerZ = (aabb.minZ + aabb.maxZ) / 2

  const positions = buildEdgePositions(halfW, halfD, yBase, yHeight)
  result.segGeometry.setPositions(positions)

  const colors = buildEdgeColors(style, frontFaceIndex)
  result.segGeometry.setColors(colors)

  // 防御性标记，确保 GPU buffer 下帧上传
  const attrs = result.segGeometry.attributes as Record<string, THREE.BufferAttribute | undefined>
  if (attrs['instanceStart']) attrs['instanceStart'].needsUpdate = true
  if (attrs['instanceEnd']) attrs['instanceEnd'].needsUpdate = true
  if (attrs['instanceColorStart']) attrs['instanceColorStart'].needsUpdate = true
  if (attrs['instanceColorEnd']) attrs['instanceColorEnd'].needsUpdate = true

  if (style.dashed) {
    result.segments.computeLineDistances()
  }

  result.group.position.set(centerX, 0, centerZ)
  result.group.rotation.y = aabb.rotationY ?? 0
}

/* ============================================================
 * disposeOBBSegments — 统一 WebGL 资源释放
 * ============================================================ */

/**
 * 释放一组 OBB 线框的所有 Three.js 资源并从 scene 移除。
 *
 * 单点定义 dispose 逻辑：未来 Three.js 升级需要 dispose 新 attribute 时只改此处，
 * 不会遗漏 BoundsHighlightRenderer / PersistentHighlightRenderer 其中一处。
 *
 * ⚠️ Group 本身无 dispose 方法（Three.js 设计），仅做 scene.remove。
 */
export function disposeOBBSegments(result: OBBSegmentResult, scene: THREE.Scene): void {
  result.segGeometry.dispose()
  result.material.dispose()
  scene.remove(result.group)
}
