---
req_id: 20260422-splat-studio-scene-config-editor
title: SplatStudio 场景配置编辑器 — 技术设计
author: v_djlzhou
created_at: 2026-04-23T09:15:00+08:00
related_prd: 03_clarify_prd-refined.md
---

# 技术设计 — SplatStudio 场景配置编辑器

## 1. 需求摘要

把 SplatStudio 从"只读 meta.json 浏览器"升级为"scene-config.json 配置编辑器"，提供：
- 独立数据模型 `SceneExportConfig`（sceneId/name/description/bounds + floor[] + prop[]）
- 场景面板（HierarchyPanel）Tab 切换 + 编辑分组 + 新建/删除
- 属性面板（InspectorPanel）三种表单分支（meta/floor/prop config）+ blur 提交
- 菜单栏「导出配置」+ 禁用条件 + 校验失败 Dialog
- 校验器 + 数值规范化（round2 + rotation 归一化）

**关键约束**:
- 本期**纯手动录入**，无 3D 交互（Gizmo/框选留给下期）
- **零改动 viewer-sdk / creative-viewer**
- 延续现有 Tailwind 深色主题，不新增颜色
- 严格遵守 LL-001~LL-007 已沉淀踩坑经验

---

## 2. 现有代码分析

### 2.1 相关文件清单（已读取）

| 文件 | 角色 | 与本需求关系 |
|------|------|------------|
| `types/scene.ts` | 类型定义（FloorObject/PropObject/MetaNodeObject + SceneObject union + SceneMeta） | ⚠️ 已存在 `SceneConfig` 同名类型（L86-93）— **冲突**，需规避 |
| `stores/scene.ts` | Pinia setup-store（场景加载 + 选中 + 现有 object CRUD） | 改造：新增 sceneConfig state + CRUD + 互斥选中 |
| `components/panels/HierarchyPanel.vue` | 层级面板（场景管理卡片 + 对象列表） | 改造：Tab 切换 + 编辑分组 + 新建/删除按钮 |
| `components/panels/InspectorPanel.vue` | 属性面板（已有 meta/floor/prop 分支） | 改造：新增 sceneConfig 三分支（保留存量分支不动） |
| `components/layout/MenuBar.vue` | 顶部菜单（已预留"导出 scene-interaction.json"菜单项） | 改造：action 接线 + 禁用条件 |
| `SplatStudio.vue` | 根组件（Dialog 挂载） | 改造：挂载 ExportErrorDialog + 事件桥接 |
| `components/inspector/NumberInput.vue` / `Vector3Input.vue` / `PropertyGroup.vue` | 现有表单组件 | **复用**，不改造 |
| `components/dialogs/OpenSceneUrlDialog.vue` | 现有 Dialog 实现范式 | **参考**，新建 ExportErrorDialog 沿用相同模式 |

### 2.2 现有模式识别

1. **Pinia setup-style store**: `defineStore('scene', () => { ref/computed/actions → return })`，LL-004 要求 return 对象一次性写完（Phase 09/10 合并实现）
2. **组件 → store action → 响应式 state → re-render**: INIT-006 已沉淀的数据流约定
3. **表单组件**: 已有 `NumberInput`（支持 step/label）+ `Vector3Input`（x/y/z 三轴）+ `PropertyGroup`（分组容器）
4. **Dialog 范式**: `v-model:visible` + 受控组件 + 加载态 + 错误文案（见 OpenSceneUrlDialog）
5. **菜单 disabled 机制**: MenuBar 已用 `isSceneActive computed` 驱动 `关闭场景` 禁用，模式可直接复用
6. **Tailwind 颜色语义令牌**: `bg-panel` / `bg-surface` / `text-primary` / `text-muted` / `text-subtle` / `border-border` / `border-border-strong` / `accent` / `type-floor` / `type-prop` / `danger` / `warning`
7. **Scoped 样式全局重置**: `SplatStudio.vue` 的非 scoped `<style>` 块已全局禁用 `outline`（LL-002 已规避）

### 2.3 ⚠️ 重大冲突 & 决策

**冲突 C1: `types/scene.ts` 已有 `SceneConfig` 类型（v0.2.0）**:
- 现有结构：`{ version, sceneId, name, description, bounds, objects: SceneObject[] }`
- 本期需要：`{ sceneId, name, description, bounds, floor[], prop[] }`
- 结构不同，**命名冲突**

**决策**: 本期新类型**不使用 `SceneConfig` 名称**，采用 **`SceneExportConfig`**，独立放 `types/scene-config.ts`。现有 `SceneConfig` 保持不动（避免破坏存量）。见 ADR-001。

**冲突 C2: 现有 store 有 `sceneId / name / description / bounds` 顶层 refs**（L98-101）:
- 现状：v0.1.0 初期遗留，未被使用方引用
- 本期需要把这 4 个字段作为 `sceneConfig.sceneId/name/description/bounds`

**决策**: 新增 `sceneConfig` ref 独立管理 scene-export 元数据，**保留现有 4 个顶层 refs 不动**（避免破坏存量且无消费方；未来可清理）。见 ADR-002。

**冲突 C3: 现有 `objects` 数组已混装 floor/prop/meta**:
- 现状：`objects` 由 meta parser 填充（只读 MetaNodeObject）或 Mock 数据
- 本期需要：区分「只读 meta 节点」（放在 `objects`）和「可编辑 floor/prop config」（放在 `sceneConfig.floor/prop`）

**决策**: 两套数据源**完全隔离**：
- **`objects`**（保留）：来自 meta parser，只读，在 HierarchyPanel「元数据」Tab 展示
- **`sceneConfig.floor/prop`**（新增）：用户编辑的独立导出数据，在 HierarchyPanel「编辑」Tab 展示

见 ADR-003。

---

## 3. 技术方案

### 3.1 整体方案

```
┌───────────────────────────────────────────────────────────┐
│                    SplatStudio.vue                        │
│  ┌─────────┐   ┌──────────────────┐   ┌───────────────┐   │
│  │ MenuBar │   │    Viewport      │   │   Dialogs     │   │
│  │  导出 ▶ │   │  (前期双引擎)     │   │ OpenSceneUrl  │   │
│  └────┬────┘   └──────────────────┘   │ ExportError ★ │   │
│       │                               └───────────────┘   │
│       │        ┌──────────────┐                           │
│       │        │HierarchyPanel│  ┌─────────────────────┐  │
│       │        │ ┌──────────┐ │  │   InspectorPanel    │  │
│       │        │ │ Tab: 编辑│ │  │                     │  │
│       │        │ │  Meta    │ │  │ • null (empty)      │  │
│       │        │ │  Floor[] │ │  │ • configKey.meta    │  │
│       │        │ │  Prop[]  │ │  │ • configKey.floor   │  │
│       │        │ ├──────────┤ │  │ • configKey.prop    │  │
│       │        │ │ Tab:元数据│ │  │ • selectedId.meta-R │  │
│       │        │ │  objects │ │  │ • selectedId.floor-R│  │
│       │        │ │  (只读)  │ │  │ • selectedId.prop-R │  │
│       │        │ └──────────┘ │  └─────────────────────┘  │
│       │        └──────┬───────┘           ▲               │
│       │               │                   │               │
│       ▼               ▼                   │               │
│  ┌─────────────────────────────────────────────────────┐  │
│  │         Pinia Store: useSceneStore                  │  │
│  │                                                     │  │
│  │  [现有] objects / selectedObjectId / sdkSceneUrl   │  │
│  │                                                     │  │
│  │  [新增] sceneConfig: SceneExportConfig              │  │
│  │  [新增] selectedConfigKey: {kind,id?} | null        │  │
│  │                                                     │  │
│  │  [新增] Actions: selectConfig / selectMetaNode      │  │
│  │                   / clearSelection                   │  │
│  │                   / updateSceneMeta                  │  │
│  │                   / addFloor / updateFloor / rmFloor │  │
│  │                   / addProp / updateProp / rmProp    │  │
│  │                                                     │  │
│  │  [新增] Getters: canExportConfig                    │  │
│  │                   / configValidationErrors           │  │
│  └─────────────────────────────────────────────────────┘  │
│                         ▲                                 │
│                         │                                 │
│  ┌─────────────────────────────────────────────────────┐  │
│  │  Pure Modules (new)                                 │  │
│  │  • types/scene-config.ts                            │  │
│  │    - SceneExportConfig / FloorConfigItem / ...      │  │
│  │    - PropCategory + PROP_CATEGORY_LABELS            │  │
│  │    - createDefaultSceneConfig / createDefaultFloor  │  │
│  │      / createDefaultProp / generateUniqueId         │  │
│  │    - round2 / normalizeRotationY                    │  │
│  │                                                     │  │
│  │  • utils/sceneConfigValidator.ts                    │  │
│  │    - validateSceneConfig(config) → Errors[]         │  │
│  │    - ID_REGEX / ConfigValidationError               │  │
│  │                                                     │  │
│  │  • utils/sceneConfigExporter.ts                     │  │
│  │    - exportSceneConfigAsFile(config) → Blob + DL    │  │
│  │    - safeFilename(sceneId)                          │  │
│  └─────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────┘
```

### 3.2 数据库设计

N/A（纯前端需求，无数据库）。

### 3.3 接口设计

N/A（纯前端需求，无 HTTP 接口）。

### 3.4 核心逻辑

#### 3.4.1 数据模型（`types/scene-config.ts`）

```typescript
// ===== 基础几何类型（复用 types/scene.ts 的 Vec3/Bounds，或独立定义避免循环引用）=====
export interface Vec3Config { x: number; y: number; z: number }
export interface BoundsConfig { minX: number; maxX: number; minZ: number; maxZ: number }

// ===== 枚举 =====
export type PropCategory =
  | 'landmark' | 'furniture' | 'residence' | 'nature'
  | 'decoration' | 'vehicle' | 'building' | 'character'

export const PROP_CATEGORY_LABELS: Record<PropCategory, string> = {
  landmark: '地标', furniture: '家具', residence: '住宅', nature: '自然',
  decoration: '装饰', vehicle: '交通工具', building: '建材', character: '角色',
}

export const PROP_CATEGORIES: PropCategory[] = Object.keys(PROP_CATEGORY_LABELS) as PropCategory[]

// ===== 核心实体 =====
export interface FloorConfigItem {
  id: string
  name: string
  description: string
  type: 'floor'
  position: Vec3Config
  dimensions: { width: number; depth: number }
}

export interface PropConfigItem {
  id: string
  name: string
  description: string
  category: PropCategory
  type: 'prop'
  position: Vec3Config
  dimensions: Vec3Config
  rotation: { y: number }
}

export interface SceneExportConfig {
  sceneId: string
  name: string
  description: string
  bounds: BoundsConfig
  floor: FloorConfigItem[]
  prop: PropConfigItem[]
}

// ===== 工具函数 =====
export const ID_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*$/

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function normalizeRotationY(y: number): number {
  const m = ((y % 360) + 360) % 360
  return round2(m)
}

/**
 * 从 existingIds 中找出最大编号，返回 {prefix}_{n+1}
 * 如 generateUniqueId('floor', ['floor_1','floor_3']) → 'floor_4'
 */
export function generateUniqueId(prefix: 'floor' | 'prop', existingIds: string[]): string {
  const re = new RegExp(`^${prefix}_(\\d+)$`)
  let maxN = 0
  for (const id of existingIds) {
    const m = re.exec(id)
    if (m) maxN = Math.max(maxN, parseInt(m[1], 10))
  }
  return `${prefix}_${maxN + 1}`
}

// ===== 默认值工厂 =====
export function createDefaultSceneConfig(): SceneExportConfig {
  return {
    sceneId: '',
    name: '',
    description: '',
    bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
    floor: [],
    prop: [],
  }
}

export function createDefaultFloor(existingIds: string[]): FloorConfigItem {
  return {
    id: generateUniqueId('floor', existingIds),
    name: '',
    description: '',
    type: 'floor',
    position: { x: 0, y: 0.01, z: 0 }, // [澄清 Q5] y=0.01
    dimensions: { width: 10, depth: 10 },
  }
}

export function createDefaultProp(existingIds: string[]): PropConfigItem {
  return {
    id: generateUniqueId('prop', existingIds),
    name: '',
    description: '',
    category: 'decoration',       // [澄清 Q5] default decoration
    type: 'prop',
    position: { x: 0, y: 0, z: 0 },
    dimensions: { x: 1, y: 1, z: 1 },
    rotation: { y: 0 },
  }
}
```

#### 3.4.2 Store 扩展（`stores/scene.ts`）

⚠️ **LL-004 约束**: Pinia setup-store 的 return 对象必须一次性写完，Phase 09/10 合并实现。

**新增 state**（在现有 store 内追加）:
```ts
import type { SceneExportConfig, FloorConfigItem, PropConfigItem } from '../types/scene-config'
import { createDefaultSceneConfig, createDefaultFloor, createDefaultProp,
         round2, normalizeRotationY } from '../types/scene-config'
import { validateSceneConfig } from '../utils/sceneConfigValidator'

const sceneConfig = ref<SceneExportConfig>(createDefaultSceneConfig())

type SelectedConfigKey =
  | { kind: 'meta' }
  | { kind: 'floor'; id: string }
  | { kind: 'prop'; id: string }
  | null
const selectedConfigKey = ref<SelectedConfigKey>(null)
```

**新增 actions**（CLARIFY Q1-Q4 约束）:
```ts
// ---- 互斥选中（CLARIFY Q1）----
function selectConfig(key: Exclude<SelectedConfigKey, null>): void {
  selectedConfigKey.value = key
  selectedObjectId.value = null  // 互斥：清空存量 selectedObjectId
}

function selectMetaNode(id: string): void {
  selectedObjectId.value = id
  selectedConfigKey.value = null  // 互斥
}

function clearSelection(): void {
  selectedConfigKey.value = null
  selectedObjectId.value = null
}

// ---- Meta 更新（数值 round2）----
function updateSceneMeta(patch: Partial<Pick<SceneExportConfig,
  'sceneId'|'name'|'description'|'bounds'>>): void {
  if (patch.bounds) {
    patch = { ...patch, bounds: {
      minX: round2(patch.bounds.minX), maxX: round2(patch.bounds.maxX),
      minZ: round2(patch.bounds.minZ), maxZ: round2(patch.bounds.maxZ),
    } }
  }
  sceneConfig.value = { ...sceneConfig.value, ...patch }
}

// ---- Floor CRUD ----
function addFloor(): FloorConfigItem {
  const existingIds = [
    ...sceneConfig.value.floor.map(f => f.id),
    ...sceneConfig.value.prop.map(p => p.id),
  ]
  const f = createDefaultFloor(existingIds)
  sceneConfig.value.floor.push(f)
  selectConfig({ kind: 'floor', id: f.id })
  return f
}

function updateFloor(id: string, patch: Partial<FloorConfigItem>): void {
  const idx = sceneConfig.value.floor.findIndex(f => f.id === id)
  if (idx === -1) return
  // [澄清 Q4] 数值 round2
  const normalized: Partial<FloorConfigItem> = { ...patch }
  if (patch.position) {
    normalized.position = {
      x: round2(patch.position.x), y: round2(patch.position.y), z: round2(patch.position.z),
    }
  }
  if (patch.dimensions) {
    normalized.dimensions = {
      width: round2(patch.dimensions.width), depth: round2(patch.dimensions.depth),
    }
  }
  sceneConfig.value.floor[idx] = { ...sceneConfig.value.floor[idx], ...normalized }
}

function removeFloor(id: string): void {
  sceneConfig.value.floor = sceneConfig.value.floor.filter(f => f.id !== id)
  // [澄清 Q1 推论] 悬空引用清理
  if (selectedConfigKey.value?.kind === 'floor' && selectedConfigKey.value.id === id) {
    clearSelection()
  }
}

// ---- Prop CRUD（同 Floor，额外处理 rotation 归一化）----
function addProp(): PropConfigItem {
  const existingIds = [
    ...sceneConfig.value.floor.map(f => f.id),
    ...sceneConfig.value.prop.map(p => p.id),
  ]
  const p = createDefaultProp(existingIds)
  sceneConfig.value.prop.push(p)
  selectConfig({ kind: 'prop', id: p.id })
  return p
}

function updateProp(id: string, patch: Partial<PropConfigItem>): void {
  const idx = sceneConfig.value.prop.findIndex(p => p.id === id)
  if (idx === -1) return
  const normalized: Partial<PropConfigItem> = { ...patch }
  if (patch.position) {
    normalized.position = {
      x: round2(patch.position.x), y: round2(patch.position.y), z: round2(patch.position.z),
    }
  }
  if (patch.dimensions) {
    normalized.dimensions = {
      x: round2(patch.dimensions.x), y: round2(patch.dimensions.y), z: round2(patch.dimensions.z),
    }
  }
  if (patch.rotation) {
    normalized.rotation = { y: normalizeRotationY(patch.rotation.y) }
  }
  sceneConfig.value.prop[idx] = { ...sceneConfig.value.prop[idx], ...normalized }
}

function removeProp(id: string): void {
  sceneConfig.value.prop = sceneConfig.value.prop.filter(p => p.id !== id)
  if (selectedConfigKey.value?.kind === 'prop' && selectedConfigKey.value.id === id) {
    clearSelection()
  }
}
```

**新增 getters**（CLARIFY Q2）:
```ts
const canExportConfig = computed<boolean>(() =>
  sceneConfig.value.sceneId !== ''
  || sceneConfig.value.floor.length > 0
  || sceneConfig.value.prop.length > 0
)

const configValidationErrors = computed(() => validateSceneConfig(sceneConfig.value))
```

**也需要改造现有 `selectObject`**（互斥要求）:
```ts
function selectObject(id: string | null): void {
  selectedObjectId.value = id
  if (id !== null) selectedConfigKey.value = null  // 互斥
}
```

#### 3.4.3 校验器（`utils/sceneConfigValidator.ts`）

```typescript
import type { SceneExportConfig } from '../types/scene-config'
import { ID_REGEX } from '../types/scene-config'

export type ConfigValidationErrorKind =
  | 'required' | 'duplicate-id' | 'invalid-id-format'
  | 'bounds-invalid' | 'dimensions-invalid'

export interface ConfigValidationError {
  path: string       // e.g. 'sceneId' / 'floor[0].id' / 'prop[2].dimensions.x'
  kind: ConfigValidationErrorKind
  message: string
}

export function validateSceneConfig(config: SceneExportConfig): ConfigValidationError[] {
  const errs: ConfigValidationError[] = []

  // ---- sceneId ----
  if (!config.sceneId) {
    errs.push({ path: 'sceneId', kind: 'required', message: 'sceneId 为必填项' })
  } else if (!ID_REGEX.test(config.sceneId)) {
    errs.push({ path: 'sceneId', kind: 'invalid-id-format',
      message: 'sceneId 仅支持英文、数字、下划线，且必须以字母开头' })
  }

  // ---- name ----
  if (!config.name) errs.push({ path: 'name', kind: 'required', message: 'name 为必填项' })

  // ---- bounds ----
  if (config.bounds.minX >= config.bounds.maxX || config.bounds.minZ >= config.bounds.maxZ) {
    errs.push({ path: 'bounds', kind: 'bounds-invalid',
      message: 'bounds 不合法：要求 minX < maxX 且 minZ < maxZ' })
  }

  // ---- 全局 id 唯一性（floor + prop 统一命名空间）----
  const allIds = new Map<string, string[]>()  // id → paths
  for (let i = 0; i < config.floor.length; i++) {
    const id = config.floor[i].id
    if (!allIds.has(id)) allIds.set(id, [])
    allIds.get(id)!.push(`floor[${i}].id`)
  }
  for (let i = 0; i < config.prop.length; i++) {
    const id = config.prop[i].id
    if (!allIds.has(id)) allIds.set(id, [])
    allIds.get(id)!.push(`prop[${i}].id`)
  }
  for (const [id, paths] of allIds) {
    if (paths.length >= 2) {
      for (const p of paths) {
        errs.push({ path: p, kind: 'duplicate-id', message: `id "${id}" 已存在` })
      }
    }
  }

  // ---- floor[i] 字段 ----
  config.floor.forEach((f, i) => {
    if (!f.id) errs.push({ path: `floor[${i}].id`, kind: 'required', message: 'id 为必填项' })
    else if (!ID_REGEX.test(f.id))
      errs.push({ path: `floor[${i}].id`, kind: 'invalid-id-format',
        message: 'id 仅支持英文、数字、下划线，且必须以字母开头' })
    if (!f.name) errs.push({ path: `floor[${i}].name`, kind: 'required', message: 'name 为必填项' })
    if (f.dimensions.width < 0.01 || f.dimensions.depth < 0.01) {
      errs.push({ path: `floor[${i}].dimensions`, kind: 'dimensions-invalid',
        message: 'dimensions.width 与 depth 必须 ≥ 0.01' })
    }
  })

  // ---- prop[i] 字段 ----
  config.prop.forEach((p, i) => {
    if (!p.id) errs.push({ path: `prop[${i}].id`, kind: 'required', message: 'id 为必填项' })
    else if (!ID_REGEX.test(p.id))
      errs.push({ path: `prop[${i}].id`, kind: 'invalid-id-format',
        message: 'id 仅支持英文、数字、下划线，且必须以字母开头' })
    if (!p.name) errs.push({ path: `prop[${i}].name`, kind: 'required', message: 'name 为必填项' })
    const d = p.dimensions
    if (d.x < 0.01 || d.y < 0.01 || d.z < 0.01) {
      errs.push({ path: `prop[${i}].dimensions`, kind: 'dimensions-invalid',
        message: 'dimensions.x/y/z 必须 ≥ 0.01' })
    }
  })

  return errs
}
```

#### 3.4.4 导出器（`utils/sceneConfigExporter.ts`）

```typescript
import type { SceneExportConfig } from '../types/scene-config'
import { ID_REGEX } from '../types/scene-config'

export function safeFilename(sceneId: string): string {
  // sceneId 已经通过校验器保证 ASCII，这里作为防御性 fallback
  return (sceneId && ID_REGEX.test(sceneId)) ? sceneId : 'scene-config'
}

export function exportSceneConfigAsFile(config: SceneExportConfig): void {
  const json = JSON.stringify(config, null, 2)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = `${safeFilename(config.sceneId)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}
```

#### 3.4.5 HierarchyPanel 改造（Tab 切换）

采用**紧凑双段 Tab**（Blender 风），放在「场景管理」卡片下方、「Scene Root 树」上方：

```
┌──────────────────────────────┐
│  场景管理卡片 (保留 v1.1.0)  │
├──────────────────────────────┤
│  [编辑] [元数据]             │ ← Tab Bar（文本按钮，激活态加底边）
├──────────────────────────────┤
│  (活跃 Tab 的内容区)          │
└──────────────────────────────┘
```

**「编辑」Tab 内容**:
```
▸ 场景  (Globe icon)   ← Meta 行：点击 selectConfig({kind:'meta'})
  [中式庭院]

▾ 地面 (2)       [+ 新增]
  ▫ 中心广场           ×
  ▫ 市集小路           ×

▾ 对象 (1)       [+ 新增]
  ▫ 主宫殿 · 住宅       ×
```

**「元数据」Tab 内容**: 复用现有 `objects` 列表渲染逻辑（仅展示 type==='meta' 的节点），点击调 `selectMetaNode(id)`。

### 3.4.6 InspectorPanel 改造（优先级分支）

```
IF selectedConfigKey === null AND selectedObjectId === null:
    → 现有空态
IF selectedConfigKey?.kind === 'meta':
    → [新增] Meta 表单（sceneId/name/description/bounds×4）
IF selectedConfigKey?.kind === 'floor':
    → [新增] Floor 表单（id/name/description/position/dimensions）
IF selectedConfigKey?.kind === 'prop':
    → [新增] Prop 表单（id/name/description/category/position/dimensions/rotation.y）
IF selectedObjectId !== null:
    → [保留] 现有 floor/prop/meta (MetaNodeObject) 分支（不改动）
```

**优先级保证**: 因 CLARIFY Q1 的互斥，`selectedConfigKey` 和 `selectedObjectId` 不会同时非空，分支互不干扰。

**输入组件策略**:
- 所有 text input / textarea / number input / select 使用 `@blur` 提交到 store（CLARIFY Q4）
- 现有 `NumberInput` 组件的 `@update:modelValue` 触发时机需确认（若为 input 事件 → 需要在 Inspector 层包一层 local ref + blur 提交）
- 现有 `Vector3Input` 同理

**Rotation.y 归一化时机**: 输入时保留原始值在 local ref；blur 时调 `updateProp({ rotation: { y: localY.value } })`，store 内部做归一化后写回 `sceneConfig.prop[i].rotation.y`，UI 通过 `:modelValue` 绑定 store 值实现回显新值。

### 3.4.7 MenuBar 改造

复用现有"导出 scene-interaction.json"菜单项文本（改为"导出场景配置"），或在其后新增一项。采用**新增独立菜单项** + **保留原"导出 scene-interaction.json"占位**策略，避免改动原占位含义。

```ts
// MenuBar.vue 菜单配置追加:
{ type: 'separator' },
{ label: '导出场景配置', shortcut: 'Ctrl+S', action: 'export-config',
  disabled: !sceneStore.canExportConfig }
// 并 emit 新事件:
(e: 'export-config'): void
```

**disabled + tooltip**: 使用原生 `title="请先录入场景信息或新增至少一个对象/地面"`（现有 disabled 分支无 tooltip，本期新增）。

### 3.4.8 SplatStudio.vue 桥接

```ts
// 新增:
import ExportErrorDialog from './components/dialogs/ExportErrorDialog.vue'
import { exportSceneConfigAsFile } from './utils/sceneConfigExporter'

const showExportErrorDialog = ref(false)

function handleExportConfig(): void {
  if (sceneStore.configValidationErrors.length > 0) {
    showExportErrorDialog.value = true
  } else {
    exportSceneConfigAsFile(sceneStore.sceneConfig)
  }
}
```

MenuBar 事件接线: `<MenuBar @export-config="handleExportConfig" />`。

### 3.4.9 ExportErrorDialog.vue（新建）

参照 `OpenSceneUrlDialog.vue` 的结构（`v-model:visible` + 根据 store.configValidationErrors 渲染列表）。

```vue
<template>
  <Dialog :visible="visible" @update:visible="$emit('update:visible', $event)">
    <h3>导出校验未通过</h3>
    <ul>
      <li v-for="(err, i) in errors" :key="i">
        <code>{{ err.path }}</code> — {{ err.message }}
      </li>
    </ul>
    <button @click="$emit('update:visible', false)">关闭</button>
  </Dialog>
</template>
```

### 3.5 多端架构设计

N/A — 本需求为**单端前端需求**（仅 h5 项目），无后端/小程序端参与。

---

## 4. 影响评估

| 维度 | 影响 |
|------|------|
| 文件变更 | 3 新增 + 5 修改（共 8 个文件，严格在 `splat-studio/` 目录内） |
| 类型系统 | 新增独立 `types/scene-config.ts`，**不改动** `types/scene.ts` |
| Store 契约 | 新增 state/actions/getters，**改动 1 个现有 action**（`selectObject` 加互斥清理）|
| 现有组件 | HierarchyPanel/InspectorPanel/MenuBar/SplatStudio **增量改动**，保留所有存量行为 |
| 样式体系 | 严格复用现有 Tailwind 令牌，**零新增颜色** |
| viewer-sdk | **零改动** |
| 下游依赖 | **无新增 npm 依赖**（Blob/URL 用原生 API） |
| 兼容性 | 旧 `SceneObject`/`objects`/`selectedObjectId` 全部保留，`selectObject` 扩展互斥行为对存量无破坏 |

---

## 5. 技术决策记录 (ADR)

### ADR-001: 新数据模型命名为 `SceneExportConfig` 而非 `SceneConfig`

**背景**: `types/scene.ts` 已存在 `SceneConfig` 类型（v0.2.0）。

**决策**: 本期新类型命名为 `SceneExportConfig`，放在独立文件 `types/scene-config.ts`。

**理由**: 避免同名冲突 + 类型边界清晰（「导出配置」是独立概念，区别于存量 "SceneConfig = 场景完整数据"）。

**备选**: 改名存量 `SceneConfig` → `SceneRuntimeConfig`。**拒绝**：存量虽无消费方但改名有破坏风险，遵循 PRD § 5.3 "存量遗留不处理"。

### ADR-002: 新增 `sceneConfig` ref 独立管理，不复用存量顶层 refs

**背景**: store 有 v0.1.0 遗留的 `sceneId/name/description/bounds` 4 个顶层 refs（无消费方）。

**决策**: 新增独立 `sceneConfig: SceneExportConfig` ref，保留存量 4 个 refs 不动。

**理由**: 
1. 存量 refs 是独立 reactive 原子，而 sceneConfig 是复合结构，混用会破坏结构化编辑语义
2. 未来清理存量 refs 时不会误伤 sceneConfig

### ADR-003: 两套数据源完全隔离（`objects` 只读 meta / `sceneConfig.floor/prop` 可编辑）

**背景**: 现有 `objects` 数组由 `parseMetaToObjects(meta)` 填充只读 MetaNodeObject；本期新增的 floor/prop 是用户编辑的独立数据。

**决策**: 两套数据完全隔离，HierarchyPanel 用 Tab 分展示，Inspector 用选中态互斥保证不冲突。

**理由**:
1. 两套数据的生命周期不同（meta 随 sdkSceneUrl 变化；sceneConfig 用户操作驱动）
2. 只读和可编辑语义分离，避免交叉污染
3. 导出逻辑简单纯粹（仅序列化 sceneConfig，不涉及 objects）

### ADR-004: 选中态互斥而非并存（CLARIFY Q1）

**背景**: PRD 留给设计阶段决策；CLARIFY Q1 已确认。

**决策**: `selectedConfigKey` 和 `selectedObjectId` 任一时刻仅一个非空。

**理由**: UX 清晰（属性面板同一时刻展示一种内容）+ 实现简单（不用处理"同时选中"的优先级问题）。

### ADR-005: 表单提交策略 = `@blur`（CLARIFY Q4）

**决策**: 所有 text/number 输入使用 @blur 提交到 store。

**理由**:
1. 避免高频 re-render（风险盲区 1）
2. Rotation.y 归一化在 blur 时触发（用户录入体验自然）
3. 失焦时才写 store，校验器仅在提交后计算错误（canExportConfig 和 configValidationErrors 都是 computed，自动跟随 blur 触发的 state 变更）

### ADR-006: 导出文件名默认策略

**决策**: `safeFilename(sceneId) = ID_REGEX 通过 ? sceneId : 'scene-config'`

**理由**: CLARIFY Q3 已保证 sceneId 校验通过后必为合法 ASCII，此处做 fallback 防御（虽然校验通过后 fallback 不会触发，但运行期鲁棒）。

### ADR-007: 不使用 localStorage 持久化 sceneConfig

**背景**: PRD § 1.3 非目标已排除自动保存。

**决策**: 本期不做任何持久化，刷新即丢失。

**理由**: 避免"半编辑中"状态残留 + 与 `recentUrls` 语义边界清晰；localStorage 在隐私模式会抛错（LL-006 有先例）。

---

## 6. 风险评估

### 6.1 风险清单（八维度扫描）

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | integration | medium | unlikely | 现有 `SceneConfig` 类型命名冲突 | avoid | 新类型命名为 `SceneExportConfig`，独立文件 | resolved |
| RISK-DA002 | integration | low | possible | `selectObject` 改造互斥可能影响现有 HierarchyPanel 的选中逻辑 | mitigate | 只增加互斥清理逻辑，不改变原有行为；Phase 11 preview_url 验证现有点选行为 | open |
| RISK-DA003 | performance | low | unlikely | 100 条 floor + 100 条 prop 规模下 validator 性能 | accept | 纯函数 O(n)，目标 <5ms 可轻松达成 | accepted |
| RISK-DA004 | technical | medium | possible | 现有 `NumberInput`/`Vector3Input` 的 `@update:modelValue` 可能在每次按键触发，影响 blur 提交策略 | mitigate | Phase 11 验证触发时机；若是 input 级，在 Inspector 层用 local ref + `@blur` 中转 | pending_decision |
| RISK-DA005 | requirement | low | unlikely | rotation.y 归一化时机导致 UI 显示跳变（录入 370 → blur 后显示 10） | accept | 属于预期行为，用户能理解；Phase 11 preview_url 时观察是否违和 | accepted |
| RISK-DA006 | design | medium | possible | HierarchyPanel Tab UI 形式（Tab vs Accordion）交给 ui-ux-pro-max skill 决定，存在风格发散风险 | mitigate | Phase 10 IMPL_CODE 时调用 ui-ux-pro-max skill 并提供 §3.4.5 的 Blender 风 ASCII 线框作为基线，要求延续现有 Tailwind 令牌 | open |
| RISK-DA007 | technical | low | unlikely | 浏览器下载文件名含特殊字符时被过滤 | avoid | safeFilename fallback + sceneId 强制 ASCII 双保险 | resolved |
| RISK-DA008 | integration | medium | possible | 存量 `stores/scene.ts` 代码量较大（258 行），LL-004 要求 setup-store return 一次性写完，改造需小心 | mitigate | Phase 09/10 合并实现；严格保留原 return 结构顺序，仅在末尾追加新字段 | open |
| RISK-DA009 | integration | low | possible | 存量 `InspectorPanel.vue` 有 TS 错误（selected.category），本期新增分支不能触发新的 TS 错误 | mitigate | 新分支用 `as PropConfigItem` 明确类型；存量分支保持 `template v-else` 不动 | open |
| RISK-DA010 | requirement | low | unlikely | MenuBar 已有"导出 scene-interaction.json"占位，新增"导出场景配置"可能语义混淆 | accept | 菜单项命名明确区分（"场景配置" vs "场景交互"）；占位项不改动 | accepted |

### 6.2 风险矩阵

```
              probability
              likely  | possible | unlikely
high       |    —    |    —    |    —
medium     |    —    | DA004,  | DA001
           |         | DA006,  |
           |         | DA008   |
low        |    —    | DA002,  | DA003,
           |         | DA009,  | DA005,
           |         | DA010   | DA007
```

🔴 **无 high 级别风险** — 本需求整体风险可控
🟡 **5 个 medium/low + possible 风险** — 全部有明确缓解措施
🟢 **4 个 low + unlikely 风险** — 记录接受

### 6.3 需要用户决策的风险

**无** — 所有风险均已有明确的应对措施，不需要用户在 DESIGN 阶段做额外决策。

### 6.4 已缓解的风险

- **RISK-DA001 / DA007**: 通过 ADR-001 和 safeFilename 策略**已规避**
- **RISK-DA003 / DA005 / DA010**: 接受，监控 Phase 11 验证结果

### 6.5 遗留待 IMPLEMENT 阶段关注的风险

- **RISK-DA002**: Phase 11 preview_url 时观察 HierarchyPanel 元数据 Tab 下的点选是否仍正常
- **RISK-DA004**: IMPL_CODE 阶段先读现有 `NumberInput`/`Vector3Input` 实现，决定是否需要 local ref 包装
- **RISK-DA006**: IMPL_CODE 阶段调用 ui-ux-pro-max skill 时，输入本文档 §3.4.5 的 ASCII 线框 + 风格基线约束
- **RISK-DA008**: Phase 09 骨架 = 空的 return 追加字段；Phase 10 合并填充业务逻辑
- **RISK-DA009**: Phase 10 写新分支时启用严格类型，避免新增 TS 错误

---

## 7. 经验记忆参考（强制自主三层检索结果）

### 7.1 Layer 1 — 飞轮内部记忆（命中）

| ID | 关联章节 | 应用方式 |
|----|---------|---------|
| INIT-005 | §2.1 | 项目技术栈：Vue3+Vite+Pinia+Tailwind，本设计严格对齐 |
| INIT-006 | §3.1 | 数据流约定：组件→action→state→re-render，本设计架构完全遵循 |
| LL-001 | ADR 无新颜色 | **零新增 Tailwind 颜色**，所有样式复用现有令牌 |
| LL-002 | §3.4.6 | scoped 样式的全局 focus 重置走 SplatStudio.vue 的非 scoped block（已就位，本需求不改动）|
| LL-003 | §3.4.5 | HierarchyPanel 列表用 `overflow-y: auto`（现有已是），禁止 overlay |
| LL-004 | §3.4.2 + ADR | **Phase 09/10 合并实现 store**，return 对象一次性写完，impl-log 标注决策偏差 |
| LL-005 | N/A | 本需求无 async watch；如新建 Dialog 涉及 await 时序，遵循 nextTick + setTimeout(0) |
| LL-006 | N/A | 本需求不触碰 Viewport/canvas |
| LL-007 | §3.4.5 + §3.4.6 | **核心设计原则** — 主役/删减/抑制三原则：<br>• 空态 Floor/Prop 单 CTA<br>• 无假按钮（删除原预留占位）<br>• 删除图标 ghost + hover 显示 |
| CONV-001 | N/A | Node ≥ 22（现有 .nvmrc 已就位） |

### 7.2 Layer 2 — 进化经验（低相关性）

- **EV-001~EV-007** 均与 viewer-sdk / creative-mode / FlyCamera 相关，本需求零触碰，低相关性
- 保留意识：`sdk.animate()`（EV-001）、FlyCamera 相机朝向（EV-003）由前序需求保障，本期不引入新风险

### 7.3 Layer 3 — 归档需求经验（强相关）

**REQ-20260422-splat-studio-meta加载**（直接前序）的关键决策可直接继承：
- **ADR-001 双引擎互斥切换** → 本需求延续（ViewerSDK 由 Viewport 管理，不触碰）
- **ADR-002 "成功后一次性提交"** → 本需求的导出也应该保证校验失败不污染状态；`exportSceneConfigAsFile` 是纯副作用（下载），不改 store 状态，天然符合
- **UI 重做三原则**（§ 6 "踩坑 4"）→ 本期场景/属性面板重做必须遵循 LL-007

### 7.4 Layer 4 — 迭代上下文

N/A — `iteratesFrom = null`

---

## 8. 附录：UI 线框（交给 ui-ux-pro-max 阶段作为基线）

### 8.1 HierarchyPanel「编辑」Tab 线框

```
┌──────── 场景 (Scene) ──────── ──┐
│                                 │
│  ○ 中式庭院                     │  ← 场景管理卡片（v1.1.0 保留）
│  /path/to/meta.json    关闭     │
├─────────────────────────────────┤
│  [编辑]·  [元数据]               │  ← Tab Bar
├─────────────────────────────────┤
│                                 │
│  🌐 中式庭院                    │  ← Meta 行（点击选中）
│                                 │
│  ▾ 地面 (2)          [+ 新增]   │
│    ▫ 中心广场                × │
│    ▫ 市集小路                × │
│                                 │
│  ▾ 对象 (1)          [+ 新增]   │
│    🔶 主宫殿    住宅        × │
│                                 │
│  （空态示例:）                    │
│  ▾ 地面 (0)                     │
│    [  + 新增第一个地面  ]  ← 主CTA │
│                                 │
└─────────────────────────────────┘
```

### 8.2 InspectorPanel Prop 表单线框

```
┌──────── 属性 (Inspector) ──────┐
│                                │
│  ▾ 基本属性                    │
│    Type      [prop]            │
│    ID        [center_palace ]  │
│    Name      [主宫殿         ] │
│    分类      [住宅          ▾] │  ← select (PROP_CATEGORY_LABELS)
│    描述      [有花园的宫殿   ] │
│                                │
│  ▾ 位置 (Position)             │
│    [X: -28  ] [Y: 0    ] [Z: -18]│
│                                │
│  ▾ 尺寸 (Dimensions)           │
│    [X: 12 ] [Y: 20] [Z: 15]    │
│                                │
│  ▾ 旋转 (Rotation)             │
│    [Y: 30° ]  (blur 后归一化)   │
│                                │
└────────────────────────────────┘
```

---

<!-- @changelog -->
| 版本   | 变更说明                                                       | 关联                                           |
| v1.0.0 | 初始技术设计 + 风险评估（10 risks, 0 high, 5 medium, 5 low） | REQ: 20260422-splat-studio-scene-config-editor / Phase 07 |
<!-- /@changelog -->

@author v_djlzhou
