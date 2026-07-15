/**
 * @changelog
 * | 版本   | 变更说明              | 关联                                                             |
 * | v0.1.0 | 初始实现：场景类型定义 | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design §3.3 |
 * | v0.2.0 | 新增 SceneMeta 接口（meta.json 结构定义） | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design §3.3 |
 * | v1.0.0 | 扩展 SceneObject 支持 'meta' 只读节点；SceneMeta 宽松化以适配 ViewerSDK 的 ProjectConfig 顶层字段 | REQ: 20260422-splat-studio-meta加载 TECH: 04_design_tech-design.md §3.3 |
 * /@changelog
 *
 * @author v_djlzhou
 */

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Rotation {
  y: number
}

export interface Dimensions {
  width: number
  depth: number
}

export interface Bounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/**
 * 场景对象基类（通用字段）。
 * position/visible/locked 等变换字段下沉到具体子类（FloorObject/PropObject），
 * 因为 MetaNodeObject 是只读节点，没有变换概念。
 */
export interface SceneObjectBase {
  id: string
  name: string
  type: 'floor' | 'prop' | 'meta'
  comment?: string
}

export interface FloorObject extends SceneObjectBase {
  type: 'floor'
  position: Vec3
  dimensions: Dimensions
  visible: boolean
  locked: boolean
}

export interface PropObject extends SceneObjectBase {
  type: 'prop'
  position: Vec3
  propId: string
  rotation: Rotation
  visible: boolean
  locked: boolean
}

/**
 * 来自 meta.json 顶层节点的只读对象。
 * 由 utils/metaParser.ts 生成，Inspector 面板以纯只读方式展示 raw JSON。
 */
export type MetaNodeKey =
  | 'gaussianSplatting'
  | 'collision'
  | 'terrain'
  | 'lighting'
  | 'camera'

export interface MetaNodeObject extends SceneObjectBase {
  type: 'meta'
  /** meta.json 顶层字段名 */
  nodeKey: MetaNodeKey
  /** 基于节点内容生成的简短摘要（如 "3 个模型"、"已启用"） */
  summary: string
  /** meta.json 对应顶层字段的原始 JSON 片段（只读展示用） */
  raw: unknown
}

export type SceneObject = FloorObject | PropObject | MetaNodeObject

export interface SceneConfig {
  version: string
  sceneId: string
  name: string
  description: string
  bounds: Bounds
  objects: SceneObject[]
}

export interface AssetItem {
  id: string
  name: string
  type: 'floor' | 'prop'
  thumbnail?: string
  propId?: string
}

/**
 * meta.json 场景描述文件结构。
 *
 * v1.0.0 起宽松化：
 * - 保留前序 Mock 字段（sceneName/sceneId/splatFile/thumbnail 等）向后兼容
 * - 追加 ViewerSDK ProjectConfig 的 5 个顶层字段（any 兜底，避免强耦合 viewer-sdk 私有类型）
 * - 允许 [key: string]: any 以容纳未识别字段
 */
export interface SceneMeta {
  // ── 兼容既有 Mock 数据的字段（保留）──
  sceneName?: string
  sceneId?: string
  splatFile?: string
  thumbnail?: string
  description?: string
  createdAt?: string
  updatedAt?: string

  // ── ViewerSDK ProjectConfig 顶层字段（v1.0.0 新增，any 兜底）──
  gaussianSplatting?: any
  collision?: any
  terrain?: any
  camera?: any
  lighting?: any

  // ── 未识别字段兜底 ──
  [key: string]: any
}
