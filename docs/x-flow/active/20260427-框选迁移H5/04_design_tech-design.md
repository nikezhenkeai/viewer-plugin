# 技术设计 — 框选业务逻辑从 viewer-sdk 迁移到 H5

> **REQ**: 20260427-框选迁移H5（active 工作流『20260427-创建驱动标注』v2 迭代）
> **优先级**: P1 | **涉及端**: viewer-sdk（删减/补加 getter）+ H5 splat-studio（承接框选三件套并 Composable 封装）
> **设计者**: 03-design-agent
> **设计日期**: 2026-04-27

---

## 1. 需求摘要

将 viewer-sdk 中三个业务文件（`selection-manager.ts` / `selection-overlay.ts` / `bounds-highlight-renderer.ts`）整体迁移到 H5 splat-studio，包装为 Vue Composable `useSelection()` 对外暴露。SDK 侧保留"加载场景 + 创造模式（FlyCamera）"两大核心，新增 4 个低层访问器（`getCamera/getScene/getRenderer/getDomElement`）供 H5 自行组装框选逻辑。

**用户可见行为零变化**：v1 已建立的"创建驱动"标注 UX 全部保留（PRD §F-6/§8）。

---

## 2. 现有代码分析（DESIGN_EXPLORE 探索结果）

### 2.1 SDK 侧

#### 2.1.1 SceneManager 现有访问器（实测确认）

| 公开方法 | 返回类型 | 备注 |
|---------|---------|------|
| `SceneManager.getCamera()` | `THREE.PerspectiveCamera`（非空） | line 382-384，**直接复用** |
| `SceneManager.getRenderer()` | `THREE.WebGLRenderer`（非空） | line 390-392，**直接复用** |
| `SceneManager.getScene()` | `THREE.Scene`（非空） | line 394-396，**直接复用** |
| `SceneManager.getCreativeModeManager()` | `CreativeModeManager \| null` | line 404-406，保留（SDK 内部仍需要） |
| `SceneManager.getSelectionManager()` | `SelectionManager \| null` | line 409-411，**本次需删除**（不再有 SelectionManager 类） |
| `SceneManager.onSceneReady(callback)` | `void` | line 690+，保留 |

**结论**：CLARIFY-Q1（OQ-1）已闭环 — `SceneManager` 已有 3 个 getter，**无需修改 SceneManager**；只需在 `ViewerSDK` 顶层加 4 个转发 getter，其中 `getDomElement()` 通过 `getRenderer().domElement` 派生。

#### 2.1.2 SDK 创造模式现状（待删减）

| 文件 | 当前职责 | v2 处置 |
|------|---------|--------|
| `creative-mode-manager.ts` | FlyCamera + SelectionManager 双工具编排 | 删减为单一职责（仅 FlyCamera） |
| `fly-camera-controller.ts` | 自由飞行相机 | **完全保留** |
| `selection-manager.ts` | 框选状态机 + 投影 + AABB | **整体迁移到 H5** |
| `selection-overlay.ts` | 2D DOM 拖拽矩形 | **整体迁移到 H5** |
| `bounds-highlight-renderer.ts` | 3D AABB 高亮（unlabeled/floor/prop 三色） | **整体迁移到 H5** |
| `creative/index.ts` | 桶导出 | 删减 SelectionManager 等导出 |

#### 2.1.3 ViewerSDK 顶层（现状）

- 无 `getCamera/getScene/getRenderer/getDomElement` 公开 getter
- 已有 `getSceneManager()` 返回 `SceneManager | null`
- H5 当前通过 `sdk.getSceneManager().getCreativeModeManager()` 链式访问框选 API

### 2.2 H5 侧

#### 2.2.1 sceneStore 现有契约（v4.0.0，v1 工作流刚建立，**全部保留**）

| 字段/Action | 用途 | v2 改动 |
|------------|------|---------|
| `pendingSelection: SelectionAABB \| null` | 待标注选区 | ✅ 不动 |
| `pendingCreateKind: 'floor' \| 'prop' \| null` | 创建意图（v1 引入） | ✅ 不动 |
| `cancelSelectionTick: number` | 取消信号 | ✅ 不动 |
| `isSelectionDragging: boolean` | dragging 镜像 | ✅ 不动 |
| `setPendingSelection(aabb)` | 由 useSelection 的 onCommitted 调用 | ✅ 不动 |
| `commitPendingAsFloor/Prop()` | Viewport watch 自动调用 | ✅ 不动 |
| `discardPendingSelection()` | 丢弃待标注 | ✅ 不动 |
| `requestCancelSelection()` | ESC/Dialog/工具切换 | ✅ 不动 |
| `setSelectionDragging(b)` | 由 useSelection 的 onStateChange 调用 | ✅ 不动 |
| `startCreateFloor/Prop()` | HierarchyPanel 入口 | ✅ 不动 |
| `clearPendingCreateKind()` | Viewport teardown 兜底 | ✅ 不动 |
| `SelectionAABB` interface（line 40） | H5 本地定义（已经独立！） | ✅ 不动 — v1 已经规避反向依赖 |

> ⚠️ **关键发现**：`sceneStore.ts` line 40 注释写明「与 SDK SelectionAABB 同构，H5 侧独立定义避免反向依赖 viewer-sdk」。**v1 早已为本次迁移做了类型解耦准备**。本次迁移把这个伏笔正式落地。

#### 2.2.2 Viewport.vue 现有 SDK 框选 API 调用点（共 9 处）

| 行号 | 当前调用 | 新调用 |
|------|---------|--------|
| 104 | `sdk.getSceneManager()` | useSelection 内部 |
| 121-124 | `sdk.getSceneManager().getCreativeModeManager()` | useSelection 内部 |
| 127-129 | `creativeManager.onSelectionChange(...)` | `useSelection({ onCommitted })` |
| 133-135 | `creativeManager.onSelectionStateChange(...)` | `useSelection({ onStateChange })` |
| 147 / 150 | `creativeManager.setTool('region-select'/'fly')` | useSelection 内部响应式 enabled watch 驱动 |
| 231-232 | `sdk.getSceneManager().getSelectionManager().cancelSelection()` | `selection.cancelSelection()` |
| 264-265 | 同上（cancelSelectionTick watch） | `selection.cancelSelection()` |
| 273-300 | `creativeManager.highlightAABB(aabb, label) / clearHighlight()` | `selection.highlightAABB(...) / clearHighlight()` |

#### 2.2.3 现有模式识别

- **Pinia setup-store** (LL-004): scene.ts 是单文件 setup-store，return 一次写完
- **Vue3 watch + nextTick + 双引擎**: Viewport.vue 已沉淀 EV-002 三组清理 + LL-006 canvas 所有权 + LL-005 async watch 时序
- **CSS 十字光标**（v2.5.0）: `.viewport-region-select :deep(canvas) { cursor: crosshair !important; }` — 这是 Viewport 层职责，**与本次迁移无关，保留不动**

---

## 3. 技术方案

### 3.1 整体方案

```
┌────────────────────────────────────────────────────────────────┐
│  H5 splat-studio（消费方）                                       │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │ Viewport.vue                                              │  │
│  │  const selection = useSelection({                         │  │
│  │    sdk,                                                   │  │
│  │    enabled: computed(() => editor.activeTool ===          │  │
│  │              'region-select'),                            │  │
│  │    onCommitted: (aabb) => sceneStore                      │  │
│  │              .setPendingSelection(aabb),                  │  │
│  │    onStateChange: (s) => sceneStore                       │  │
│  │              .setSelectionDragging(s === 'dragging')      │  │
│  │  })                                                       │  │
│  │                                                           │  │
│  │  watch(cancelSelectionTick) → selection.cancelSelection() │  │
│  │  watch(selectedConfigKey)   → selection.highlightAABB()   │  │
│  └────────────────────┬─────────────────────────────────────┘  │
│                       │ 组合                                     │
│  ┌────────────────────▼─────────────────────────────────────┐  │
│  │ composables/useSelection/                                 │  │
│  │  ├ useSelection.ts ← Vue Composable 入口（对外）           │  │
│  │  ├ selection-manager.ts ← 底层 TS 类（内部，不导出）        │  │
│  │  ├ selection-overlay.ts ← 底层 TS 类（内部，不导出）        │  │
│  │  ├ bounds-highlight-renderer.ts ← 底层 TS 类（内部）       │  │
│  │  └ index.ts ← 桶导出 useSelection + 类型                  │  │
│  └────────────────────┬─────────────────────────────────────┘  │
│                       │ 调用 4 个 getter                         │
└───────────────────────┼────────────────────────────────────────┘
                        ▼
┌────────────────────────────────────────────────────────────────┐
│  viewer-sdk（提供方）                                            │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │ ViewerSDK                                                 │  │
│  │  getCamera()      → SceneManager.getCamera()              │  │
│  │  getScene()       → SceneManager.getScene()               │  │
│  │  getRenderer()    → SceneManager.getRenderer()            │  │
│  │  getDomElement()  → renderer.domElement                   │  │
│  │  getSceneManager() ← 已有，保留                            │  │
│  │  ...                                                      │  │
│  └────────────────────┬─────────────────────────────────────┘  │
│  ┌────────────────────▼─────────────────────────────────────┐  │
│  │ SceneManager（已有 3 个 getter，无需改动）                 │  │
│  └────────────────────┬─────────────────────────────────────┘  │
│  ┌────────────────────▼─────────────────────────────────────┐  │
│  │ creative/                                                 │  │
│  │  ├ creative-mode-manager.ts ← 删减为仅 FlyCamera 编排     │  │
│  │  ├ fly-camera-controller.ts ← 完全保留                    │  │
│  │  ├ index.ts ← 删减导出                                    │  │
│  │  ✗ selection-manager.ts ← 已删除                          │  │
│  │  ✗ selection-overlay.ts ← 已删除                          │  │
│  │  ✗ bounds-highlight-renderer.ts ← 已删除                  │  │
│  └──────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

### 3.2 数据库设计

不涉及数据库变更。

### 3.3 接口设计

#### 3.3.1 SDK 新增 4 个低层访问器（ViewerSDK 顶层）

```typescript
// packages/viewer-sdk/src/sdk/index.ts

/**
 * 获取 Three.js 相机实例。
 *
 * 设计契约：
 *   - 仅用于读取相机参数或挂载 raycaster；H5 不应改写 camera.position/quaternion 等核心属性
 *   - 场景未就绪时（sceneManager 未初始化）返回 null
 *   - 由 SDK 内部维护生命周期，H5 不应持有跨场景切换的引用
 *
 * @returns PerspectiveCamera 实例 | null
 */
public getCamera(): THREE.PerspectiveCamera | null {
  return this.sceneManager?.getCamera() ?? null;
}

/**
 * 获取 Three.js 场景实例。
 *
 * 设计契约：
 *   - H5 可调 scene.add(group) 添加自己的 3D 对象（如 BoundsHighlightRenderer 的高亮线框）
 *   - H5 必须自行 dispose 自己 add 的对象（SDK dispose 时不负责清理外部对象）
 *   - 场景未就绪时返回 null
 *
 * @returns Scene 实例 | null
 */
public getScene(): THREE.Scene | null {
  return this.sceneManager?.getScene() ?? null;
}

/**
 * 获取 Three.js 渲染器实例。
 *
 * 设计契约：
 *   - 仅用于读取，不应改写 renderer.setSize/setPixelRatio 等
 *   - 场景未就绪时返回 null
 *
 * @returns WebGLRenderer 实例 | null
 */
public getRenderer(): THREE.WebGLRenderer | null {
  return this.sceneManager?.getRenderer() ?? null;
}

/**
 * 获取渲染 canvas 元素（即 renderer.domElement）。
 *
 * 设计契约：
 *   - H5 可在此 canvas 上挂 pointerdown/move/up 事件监听器（用于框选等交互）
 *   - H5 必须在自己组件 unmount 时主动 removeEventListener，避免泄漏
 *   - 场景未就绪时返回 null
 *
 * @returns 渲染 canvas | null
 */
public getDomElement(): HTMLCanvasElement | null {
  const renderer = this.getRenderer();
  return renderer?.domElement ?? null;
}
```

#### 3.3.2 H5 useSelection Composable 接口

```typescript
// packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/useSelection.ts

import { onMounted, onBeforeUnmount, watch, ref, computed, type Ref, type ComputedRef } from 'vue'
import type { ViewerSDK } from '@tencent/viewer-sdk'
import { SelectionManager } from './selection-manager'
import { BoundsHighlightRenderer } from './bounds-highlight-renderer'
import type { SelectionAABB, SelectionState } from './selection-manager'
import type { HighlightLabel } from './bounds-highlight-renderer'

/** 调用方传入的选项 */
export interface UseSelectionOptions {
  /**
   * SDK 实例引用（响应式或裸值均可）。
   * 必须在 SDK init 完成后再调用框选能力（Composable 内部用 watch 等待 sdk 就绪）。
   */
  sdk: Ref<ViewerSDK | null> | (() => ViewerSDK | null)

  /**
   * 是否启用框选模式（响应式输入）。
   * 内部 watch 此值驱动底层 SelectionManager.setEnabled。
   * 建议传入 computed(() => editorStore.activeTool === 'region-select')
   */
  enabled?: Ref<boolean>

  /** 选区 committed 时回调（同 SDK v1 的 onSelectionChange 语义） */
  onCommitted?: (aabb: SelectionAABB) => void

  /** 选区状态机变化回调（idle/dragging/committed） */
  onStateChange?: (state: SelectionState) => void
}

/** Composable 返回的命令式 + 响应式 API */
export interface UseSelectionReturn {
  /** 命令式 setEnabled fallback（不传 enabled ref 时使用） */
  setEnabled: (enabled: boolean) => void
  /** 命令式取消选区（清状态 + 隐藏 overlay/highlight） */
  cancelSelection: () => void
  /** 命令式确认选区（用于外部标注后清除 unlabeled 高亮） */
  commitSelection: () => void
  /** 显示已有 floor/prop 的 AABB 高亮（绿色/蓝色实线） */
  highlightAABB: (aabb: SelectionAABB, label: HighlightLabel) => void
  /** 清除高亮 */
  clearHighlight: () => void
  /** 当前选区 AABB（响应式只读） */
  currentAABB: ComputedRef<SelectionAABB | null>
  /** 当前选区状态机状态（响应式只读） */
  state: ComputedRef<SelectionState>
  /** SelectionManager 是否已就绪（sdk init 完成后为 true） */
  isReady: ComputedRef<boolean>
}

export function useSelection(options: UseSelectionOptions): UseSelectionReturn { /* ... */ }

// 重新导出底层类型供调用方使用
export type { SelectionAABB, SelectionState } from './selection-manager'
export type { HighlightLabel } from './bounds-highlight-renderer'
```

#### 3.3.3 SDK CreativeModeManager 删减后的接口（v3.0.0 Breaking）

```typescript
// 保留的 API（最小集）
class CreativeModeManager {
  constructor(options: CreativeModeManagerOptions)  // GaussianSplattingManager 仍需要
  init(): void
  dispose(): void
  update(delta: number): void
  getCameraMode(): CameraMode  // 仅 'fly' 单值
  getFlyCameraController(): FlyCameraController | null
}
```

**删除的 API**（v1 H5 调用过的全部框选相关）：
- `setTool(tool) / getActiveTool() / getSelectionManager() / onSelectionChange() / onSelectionStateChange() / highlightAABB() / clearHighlight()`
- `CreativeTool` 类型枚举

**保留 `CreativeModeManagerOptions`** 但删除其中已不再使用的字段（如 onSelectionCommitted/onStateChange 闭包绑定）。

### 3.4 核心逻辑

#### 3.4.1 useSelection Composable 实现要点

**Step 1: 等待 SDK 就绪 + 实例化底层类**

```typescript
const selectionManager = ref<SelectionManager | null>(null)
const highlightRenderer = ref<BoundsHighlightRenderer | null>(null)
const isReady = computed(() => selectionManager.value !== null)

// LL-005 + LL-006 防御：sdk 可能在 mount 后才就绪（场景加载是异步的）
function trySetup() {
  const sdkInstance = typeof options.sdk === 'function' ? options.sdk() : options.sdk.value
  if (!sdkInstance) return false

  const camera = sdkInstance.getCamera()
  const scene = sdkInstance.getScene()
  const renderer = sdkInstance.getRenderer()
  const domElement = sdkInstance.getDomElement()
  if (!camera || !scene || !renderer || !domElement) return false

  // 实例化底层类
  selectionManager.value = new SelectionManager({
    camera, renderer, scene, domElement,
    onSelectionCommitted: (aabb) => {
      currentAABB.value = aabb
      options.onCommitted?.(aabb)
    },
    onStateChange: (s) => {
      state.value = s
      options.onStateChange?.(s)
    },
  })
  // 独立 BoundsHighlightRenderer（与 SelectionManager 内部的渲染器互不干扰）
  highlightRenderer.value = new BoundsHighlightRenderer({ scene, camera })

  // 初始 enabled
  if (options.enabled?.value) selectionManager.value.setEnabled(true)

  return true
}

onMounted(() => {
  // 即时尝试一次
  if (!trySetup()) {
    // sdk 未就绪 → watch 等待
    if (typeof options.sdk !== 'function') {
      const stop = watch(options.sdk, () => {
        if (trySetup()) stop()
      }, { immediate: false })
    }
  }
})

// 响应式 enabled 同步
if (options.enabled) {
  watch(options.enabled, (val) => {
    selectionManager.value?.setEnabled(val)
  })
}

onBeforeUnmount(() => {
  selectionManager.value?.dispose()
  highlightRenderer.value?.dispose()
  selectionManager.value = null
  highlightRenderer.value = null
})
```

**Step 2: 命令式 API 转发**

```typescript
return {
  setEnabled: (b) => selectionManager.value?.setEnabled(b),
  cancelSelection: () => selectionManager.value?.cancelSelection(),
  commitSelection: () => selectionManager.value?.commitSelection(),
  highlightAABB: (aabb, label) => highlightRenderer.value?.show(aabb, label),
  clearHighlight: () => highlightRenderer.value?.hide(),
  currentAABB: computed(() => currentAABB.value),
  state: computed(() => state.value),
  isReady,
}
```

#### 3.4.2 底层三件套类的迁移要点

**核心约束**：从 SDK 整文件平移，**逻辑零修改**，仅做以下三处机械改动：

1. **import 路径调整**：`import * as THREE from 'three'`（H5 已装 three）+ `from './selection-overlay'` / `from './bounds-highlight-renderer'`（同目录）
2. **`@changelog` 头部追加 v1.0.0 条目**：标注「从 viewer-sdk 平移，REQ: 20260427-框选迁移H5」
3. **类型 export**：`export type { SelectionAABB, SelectionState }`（保持原导出，供 useSelection.ts 引用）

**SelectionOverlay 容器层级验证**（针对 PRD §10 R-MIG-001）：
- SDK 中：`container = domElement.parentElement` 是 SDK 自己 append canvas 的 wrapper
- H5 中：domElement 仍是 SDK 内部的 canvas，parentElement 是 Viewport.vue 的 `containerRef` div
- ✅ **验证结论**：parentElement 都是同一种"包含 canvas 的容器 div"，坐标基准相同（都用 `getBoundingClientRect()` 减法）；逻辑等价，无需修改

**BoundsHighlightRenderer 的 scene 引用一致性验证**（针对 PRD §10 R-MIG-002）：
- H5 通过 `sdk.getScene()` → `sceneManager.getScene()` → `this.scene`，是 SDK 内部 SceneManager 持有的同一引用
- BoundsHighlightRenderer 在该 scene 上 `add(group)`，渲染循环（`sdk.animate()` → `sceneManager.animate()`）会自动渲染
- ✅ **验证结论**：scene 引用一致，无引用断裂

#### 3.4.3 Viewport.vue 改造要点

```typescript
// 改造前（v2.5.0）
async function setupViewerSDK(url: string) {
  // ... sdk.init / sdk.animate ...
  const sceneManager = sdk.getSceneManager()
  if (sceneManager) {
    sceneManager.onSceneReady(() => {
      setupSelectionBridge()     // ← 删除
      syncToolToSDK(editorStore.activeTool)  // ← 删除
    })
  }
}

function setupSelectionBridge() { /* 删除整段 */ }
function syncToolToSDK(tool: string) { /* 删除整段 */ }

watch(() => editorStore.activeTool, syncToolToSDK)  // ← 删除（替换为 useSelection 内部 watch enabled）
```

```typescript
// 改造后（v3.0.0）
import { useSelection } from '../../composables/useSelection'

const sdkRef = ref<ViewerSDK | null>(null)  // 把现有 let sdk 改为 ref，让 useSelection 能 watch

const selection = useSelection({
  sdk: sdkRef,
  enabled: computed(() => editorStore.activeTool === 'region-select'),
  onCommitted: (aabb) => sceneStore.setPendingSelection(aabb),
  onStateChange: (s) => sceneStore.setSelectionDragging(s === 'dragging'),
})

// 改造 watch(pendingSelection)：cancelSelection 改走 selection
watch(() => sceneStore.pendingSelection, (val) => {
  if (val === null) {
    selection.cancelSelection()  // ← 替换 sdk.getSceneManager().getSelectionManager().cancelSelection()
    return
  }
  // 自动提交分支保持不变
  const kind = sceneStore.pendingCreateKind
  if (kind === 'floor') { sceneStore.commitPendingAsFloor(); sceneStore.clearPendingCreateKind(); editorStore.setTool('select') }
  else if (kind === 'prop') { sceneStore.commitPendingAsProp(); sceneStore.clearPendingCreateKind(); editorStore.setTool('select') }
  else { console.warn('[Viewport] orphan pendingSelection'); sceneStore.discardPendingSelection() }
})

// 改造 watch(cancelSelectionTick)：cancelSelection 改走 selection
watch(() => sceneStore.cancelSelectionTick, () => {
  selection.cancelSelection()
})

// 改造 watch(selectedConfigKey)：highlightAABB/clearHighlight 改走 selection
watch(() => sceneStore.selectedConfigKey, (key) => {
  if (sceneStore.hasPendingSelection) { selection.clearHighlight(); return }
  if (key?.kind === 'floor') {
    const floor = sceneStore.sceneConfig.floor.find((f) => f.id === key.id)
    if (floor) selection.highlightAABB(floorToAABB(floor), 'floor')
  } else if (key?.kind === 'prop') {
    const prop = sceneStore.sceneConfig.prop.find((p) => p.id === key.id)
    if (prop) selection.highlightAABB(propToAABB(prop), 'prop')
  } else {
    selection.clearHighlight()
  }
})

// 改造 watch(hasPendingSelection)：clearHighlight 改走 selection
watch(() => sceneStore.hasPendingSelection, (pending) => {
  if (pending) selection.clearHighlight()
})

// teardownViewerSDK：useSelection onBeforeUnmount 自动 dispose，无需手动调
function teardownViewerSDK() {
  sdk?.dispose()
  sdk = null
  sdkRef.value = null  // ★ 触发 useSelection watch 内部清理
  // ... 其他兜底逻辑保持 ...
}

// setupViewerSDK 末尾：sdkRef.value = sdk（让 useSelection 感知就绪）
async function setupViewerSDK(url: string) {
  // ... 原有 sdk.init / sdk.animate ...
  sdkRef.value = sdk  // ★ 新增：触发 useSelection 内部 trySetup
  // 原 setupSelectionBridge / syncToolToSDK 删除
}
```

> ⚠️ **关键时序**：`sdkRef.value = sdk` 必须在 `sdk.animate()` 之后赋值，确保 useSelection 的 `trySetup()` 能拿到非空的 camera/scene/renderer/domElement。

### 3.5 多端架构设计

**本需求虽然涉及 SDK + H5 两个 packages，但属于同一 monorepo 单一构建链路**，不属于"多端"语义（如后端+前端、Web+小程序）。

跳过 §3.5 多端架构章节。

---

## 4. 影响评估

### 4.1 SDK 包

| 维度 | 影响 |
|------|------|
| 公开 API | **Breaking**: 删除 7 个导出（SelectionManager / SelectionAABB / SelectionState / SelectionManagerOptions / BoundsHighlightRenderer / HighlightLabel / SelectionOverlay），删除 CreativeModeManager 上 7 个方法（setTool/getActiveTool/getSelectionManager/onSelectionChange/onSelectionStateChange/highlightAABB/clearHighlight）。**新增** 4 个：getCamera/getScene/getRenderer/getDomElement |
| 包体积 | 减少 ≈ 15KB（gzip 前） |
| 测试覆盖 | 仅集成测试，无单元测试受影响 |
| 消费方 | **CLARIFY-Q3 已确认仅 splat-studio**，无需通知其他下游 |

### 4.2 H5 splat-studio

| 维度 | 影响 |
|------|------|
| 新增目录 | `composables/useSelection/`（5 个文件） |
| 修改文件 | `Viewport.vue`（约 60 行重构）+ 极少量微调 |
| store 契约 | **零改动**（v1 已为本次迁移做了 SelectionAABB 解耦） |
| 用户可见行为 | **零变化**（PRD §F-6 + §8 端到端 11 步全保留） |
| 包体积 | 增加 ≈ 18KB（gzip 前） |

### 4.3 风险面

参见 §6 风险评估，已识别 8 个风险，**无 high 级别**，无需用户决策（除可选的设计澄清）。

---

## 5. 技术决策记录 (ADR)

### ADR-001: SDK 4 个 getter 直接转发已有 SceneManager API

**决策**：`ViewerSDK.getCamera/getScene/getRenderer` 直接转发 `SceneManager.getCamera/getScene/getRenderer`；`ViewerSDK.getDomElement` 派生自 `getRenderer().domElement`。**SceneManager 不需修改任何代码**。

**理由**：
- DESIGN_EXPLORE 实测确认 SceneManager 已有 3 个 getter（line 382/390/394），返回值非空类型与 PRD 锁定的强类型签名兼容
- ViewerSDK 顶层包一层 `?? null`，把 SceneManager 未初始化场景下的 `sceneManager: null` 状态向上传播
- 4 个 getter 实现极简（每个 1-2 行），代码新增量 ≈ 30 行（含 JSDoc）

**备选方案**（被否决）：
- B1. 在 SceneManager 上新增 `getDomElement()` 方法 — 不必要，`renderer.domElement` 是 Three.js 标准 API，派生即可
- B2. 让 H5 通过 `sdk.getSceneManager().getCamera()` 链式访问，不在 ViewerSDK 顶层加 getter — 否决，**违反 PRD §F-2 设计目标**（SDK 应给 H5 一等公民 API，不应让 H5 二级访问）

### ADR-002: 框选三件套以 Vue Composable 形式封装，底层类不对外导出

**决策**：H5 侧 `composables/useSelection/index.ts` 仅导出 `useSelection` 函数 + 必要类型，不导出底层 `SelectionManager / SelectionOverlay / BoundsHighlightRenderer` 类。

**理由**：
- CLARIFY-Q4 已用户确认形态
- 单一入口（useSelection）让生命周期管理收敛在 Composable 内（`onMounted/onBeforeUnmount` 自动），调用方零负担
- 防止 H5 其他位置直接 `new SelectionManager()` 绕过 Composable 形成多实例
- 符合 Vue3 应用的惯用法（INIT-005 + Vue 官方推荐）

**备选方案**（被否决）：
- B1. 同时导出 useSelection + 底层类 — 否决，会让"什么时候用哪个"成为新的设计模糊点
- B2. 仅导出底层类，由 Viewport 自己组合 — 否决，不符合 CLARIFY-Q4 决议

### ADR-003: useSelection 同时支持响应式 enabled 与命令式 setEnabled

**决策**：`UseSelectionOptions.enabled` 是可选的 `Ref<boolean>`；返回值还有命令式 `setEnabled(b)` 作为 fallback。

**理由**：
- Viewport 当前已有 `editorStore.activeTool` 这个响应式状态，传响应式 enabled 是惯用模式
- 但其他场景（如未来某个临时启用框选的 dialog）可能更适合命令式调用
- 两者并存成本极低（一个内部 watch + 一个直接转发），但灵活性大增

**备选方案**：
- B1. 只支持响应式 enabled — 否决，未来扩展性差
- B2. 只支持命令式 setEnabled — 否决，Viewport 当前调用模式会变得啰嗦

### ADR-004: useSelection 等待 sdk 就绪采用 trySetup + watch 双保险

**决策**：`useSelection` 在 `onMounted` 时先尝试 `trySetup()`（同步获取 camera/scene/renderer/domElement），失败则 `watch(sdk)` 等待响应式 sdk 变化后重试。

**理由**：
- LL-006 + LL-005 沉淀的踩坑：sdk 实例可能在 mount 时还是 null（场景加载是异步的），但 sdk init 完成后又是同步可访问
- 双保险机制：能立即就绪就立即就绪（同步路径），不能就 watch 等待（异步路径）
- 避免 useSelection 内部硬编码 setTimeout/nextTick 等具体时序假设

**备选方案**：
- B1. 仅同步 trySetup — 否决，sdk 未就绪时会 silently 失效（PRD §10 R-MIG-003 直接踩到）
- B2. 在 useSelection 内部 setInterval 轮询 — 否决，性能差且语义脏
- B3. 要求 Viewport 在 sdk 就绪后才调 useSelection — 否决，违反 Composable "在 setup 阶段调用一次" 的约定

### ADR-005: Viewport.vue 的 sdk 改用 ref 暴露给 useSelection

**决策**：原 `let sdk: ViewerSDK | null = null` 保持不变（命令式访问），**新增** `const sdkRef = ref<ViewerSDK | null>(null)` 作为响应式镜像，传给 useSelection。

**理由**：
- 不破坏 Viewport 现有的命令式 sdk 访问（teardownViewerSDK 等大量函数都用 sdk.dispose() 模式）
- useSelection 需要响应式 sdk 才能 watch 触发 trySetup（ADR-004 要求）
- 双引用模式开销可忽略（一个赋值 + 一个 watch）

**备选方案**：
- B1. 把 sdk 改为 reactive ref，所有访问点改为 `.value` — 否决，影响面巨大
- B2. 用 `shallowRef(sdk)` — 等价方案，但语义模糊

### ADR-006: SDK CreativeModeManager 不再持有 onSelectionCommitted 等回调字段

**决策**：删除 `selectionChangeCallback` / `selectionStateChangeCallback` 字段以及 `onSelectionChange/onSelectionStateChange` 注册方法；`init()` 内部不再 `new SelectionManager()`。

**理由**：
- SelectionManager 已不存在于 SDK 中
- CreativeModeManager 回归"FlyCamera 编排器"单一职责
- v1 工作流的 v2.0.0~v2.3.0 @changelog 全部记录与 SelectionManager 相关的演进，本次 v3.0.0 将其整体清理

---

## 6. 风险评估

### 6.1 八维度风险扫描

| # | 维度 | 检查 | 发现的风险 |
|---|------|------|-----------|
| 1 | 技术可行性 | useSelection 能否在 Vue3 setup 阶段正确处理 sdk 异步就绪 | RISK-DA001 ✅ 已 ADR-004 缓解 |
| 2 | 性能与资源 | 双 BoundsHighlightRenderer（Composable + Viewport 现有 watch）是否会导致重复渲染 | 低，本次只有一个 BoundsHighlightRenderer 实例 |
| 3 | 外部依赖 | 是否依赖未验证的 Three.js / Vue3 版本 | 无新增依赖 |
| 4 | 数据一致性 | sceneStore 契约是否完整保留 | ✅ 完全保留（§2.2.1 验证） |
| 5 | 安全合规 | 无敏感数据 | 无风险 |
| 6 | 集成风险 | SDK Breaking Change 影响范围 | RISK-DA002 ✅ Q3 已确认仅 splat-studio |
| 7 | 需求模糊 | 是否还有未澄清点 | OQ-4 enabled 参数风格 — 已 ADR-003 决策 |
| 8 | 架构决策 | useSelection 形态是否合理 | ✅ ADR-002 已论证 |

### 6.2 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | technical | medium | possible | useSelection 在 onMounted 时 sdk 可能未就绪（场景加载是异步的），裸调 `sdk.getCamera()` 返回 null 导致 SelectionManager 无法实例化 | mitigate | ADR-004：trySetup + watch(sdk) 双保险 | mitigated |
| RISK-DA002 | integration | medium | unlikely | SDK 包是 monorepo workspace 引用，删除导出后 mp / mini-plugin / 其他子项目可能编译失败 | mitigate | CLARIFY-Q3 已确认仅 splat-studio 使用；IMPL_CODE 阶段提交前全工程 `npm run build` 验证 | mitigated |
| RISK-DA003 | design | medium | possible | SelectionOverlay 在 H5 容器层级下 `domElement.parentElement` 取到的 DOM 与 SDK 中不一致，导致 2D 拖拽矩形坐标错乱（PRD §10 R-MIG-001） | mitigate | §3.4.2 已验证逻辑等价；TEST 阶段 E2E 实拖拽确认 | mitigated |
| RISK-DA004 | design | medium | possible | BoundsHighlightRenderer 在 H5 中拿到的 scene 引用与 SDK 渲染循环使用的 scene 不一致（PRD §10 R-MIG-002） | mitigate | §3.4.2 已验证 sdk.getScene() → sceneManager.getScene() 是同一引用；TEST 阶段 highlightAABB 后实测高亮可见 | mitigated |
| RISK-DA005 | technical | low | possible | Viewport.vue teardownViewerSDK 时序：先 sdkRef.value=null 再 sdk.dispose 还是反过来 | mitigate | §3.4.3 明确顺序：先 sdk.dispose() 再 sdkRef.value=null（保证 dispose 内部访问 sdk 仍有效，再触发 useSelection 清理） | mitigated |
| RISK-DA006 | design | low | unlikely | CreativeModeManager.deactivateCurrentTool 内 `flyCameraController.setLookButton('left')` 等左右键分配逻辑被删除后，FlyCamera 始终用左键旋转，与 H5 框选抢键（PRD §10 R-MIG-004） | mitigate | §3.3.3 删减时连同删除 setTool 整段逻辑；FlyCamera 默认就是左键旋转，H5 框选时 useSelection 内部 SelectionManager 会 e.preventDefault 拦截左键，FlyCamera 收不到事件 — 实测验证 | mitigated |
| RISK-DA007 | requirement | low | unlikely | OQ-4：enabled 同时支持响应式 + 命令式是否会让调用方混淆 | accept | ADR-003 已声明优先级（响应式优先），JSDoc 明确说明 | accepted |
| RISK-DA008 | integration | low | possible | SDK creative/index.ts 的导出删减可能漏到顶层 src/index.ts re-export 链路，导致 H5 import 时还能拿到旧导出（"鬼影"） | mitigate | IMPL 阶段 grep `from './creative'` 全链路追踪 + 编译期 TS 报错验证 | mitigated |

### 6.3 风险矩阵

```
              概率
           likely | possible | unlikely
high    |    -    |    -     |    -
medium  |    -    |   🟡×4   |   🟡×0
low     |    -    |   🟢×3   |   🟢×1
```

🔴 = 0 个 / 🟡 = 4 个 / 🟢 = 4 个 — **无 high 风险，无需用户决策**

### 6.4 需要用户决策的风险

**无**。所有风险均已 mitigate 或 accept，应对措施已落到设计中。

---

## 7. 经验记忆参考（DESIGN 阶段三层检索结果）

### 7.1 飞轮内部记忆（命中并应用）

| ID | 经验 | 在本设计中的应用 |
|----|------|----------------|
| **INIT-002** | viewer-sdk 管理器模式（SceneManager 为核心协调者） | ADR-001 直接复用 SceneManager 已有 getter，避免重复造轮子 |
| **INIT-005** | H5 是 Vue3 + Pinia + Vite 应用 | ADR-002 选择 Composable 形态符合 Vue3 惯用法 |
| **INIT-006** | SDK→H5 单向依赖（H5 是消费方） | ADR-001 强化此原则，4 个 getter 是 SDK→H5 单向数据流 |
| **LL-004** | Pinia setup-store return 一次写完 | sceneStore 本次零改动，LL-004 风险不触发 |
| **LL-005** | Vue3 async watch 时序需 nextTick + setTimeout(0) | ADR-004 的 trySetup + watch 双保险设计避开此问题 |
| **LL-006** | ViewerSDK.init 自管 canvas，container 之外的 canvas 需防御性清理 | useSelection 内部不直接持有 canvas，由 sdk.getDomElement() 派生，与 LL-006 兼容 |

### 7.2 进化经验（命中并应用）

| ID | 经验 | 在本设计中的应用 |
|----|------|----------------|
| **EV-002** | 模式分流必须覆盖加载/每帧/全局监听三组 | useSelection 的 onBeforeUnmount 内 dispose() 覆盖三组（事件 listener + state + DOM overlay） |
| **EV-007** | OrbitControlManager.handleMouseDown 会 activate() 重新启用 | 本次不动 OrbitControl 链路；creative 模式下 OrbitControlManager 已被 SDK 内部 activate(true) 锁定，H5 监听 pointer 不受影响（详见 scene-manager.ts L427） |
| **EV-005** | 自由相机区域检测用 XZ 平面 | SelectionManager 已实现 XZ 投影，平移时不动该决策 |
| **EV-006** | 键盘用 e.code 而非 e.key | 本次不涉及键盘 |

### 7.3 归档需求经验（命中并应用）

| 归档需求 | 经验 | 在本设计中的应用 |
|---------|------|----------------|
| **20260422-splat-studio-meta加载** | 双引擎 canvas 切换需 hide/show + querySelectorAll 兜底 | Viewport 现有 v1.0.0 架构保留不动（与本次迁移正交） |
| **20260422-创造模式** | viewer-sdk 创造模式架构基础 | 本次基础上做减法 |
| **20260422-splat-studio-scene-config-editor** | HierarchyPanel/InspectorPanel 不动 | 本次确认不影响 UI 层 |

### 7.4 v1 工作流经验（迭代上下文）— **highest 优先级**

| 来源 | 经验 | 应用 |
|------|------|------|
| v1 04_design_tech-design.md ADR-001/002 | pendingCreateKind 在 sceneStore + Viewport.vue watch 自动提交 | ✅ v2 完整保留这套数据流，仅替换 SDK 调用对象 |
| v1 07_impl_changed-files.md "v4.0.0【架构骨架】" | LL-004 决策偏差：scene.ts 的 PendingCreateKind state + actions 在 Phase 09 合并实现 | v2 不重蹈：sceneStore 零改动 |
| v1 RISK-DS005 mitigation | teardownViewerSDK 兜底 clearPendingCreateKind | v2 保留该兜底逻辑 |
| v1 RISK-DS006 mitigation | startCreateFloor/Prop 内先 discardPendingSelection | v2 保留 |
| v1 v2.5.0 视觉补丁 | Viewport 加 cursor:crosshair CSS | v2 保留，不与本次迁移冲突 |

---

## 8. 端到端验收对齐

设计产物全面对应 prd-refined §8 的 11 步端到端验收（前 10 步与 v1 §8 等价 + 第 11 步架构验收）：

| 步骤 | 用户操作 | 关联设计章节 |
|-----|---------|------------|
| 1 | 启动 → 加载场景 | §3.4.3 setupViewerSDK + ADR-004/005 |
| 2 | 无 Toolbar / KeyB 无反应 | v1 已删除（不影响 v2） |
| 3-4 | 点 HierarchyPanel → 光标变十字 + 激活态 + StatusBar 提示 | v1 sceneStore.startCreateFloor 触发 editorStore.setTool('region-select') → useSelection 响应式 enabled watch → setEnabled(true) |
| 5 | 拖拽矩形 | useSelection 内部 SelectionManager 处理（与 SDK 中实现完全一致） |
| 6 | 松开 → 自动创建 + 选中 + Inspector 展开 + 高亮变绿 | onCommitted → setPendingSelection → Viewport watch 自动提交 + selectedConfigKey watch → selection.highlightAABB('floor') |
| 7 | Inspector 编辑 → 高亮跟随 | watch(selectedConfigKey) 已覆盖（不变） |
| 8 | Prop 分支 | 同 6，highlightAABB('prop') |
| 9 | ESC 取消 | requestCancelSelection → cancelSelectionTick++ → Viewport watch → selection.cancelSelection() |
| 10 | 意图覆盖（Floor → Prop） | sceneStore.startCreateProp 内部 discardPendingSelection + 覆盖 kind |
| 11 | 架构验收（grep 命中数 = 0） | F-3/F-5 + IMPL_SELF_CHECK Phase 自动检查 |

---

## 9. 待 IMPLEMENT 阶段细化的开放点

- [ ] OQ-4：useSelection.ts 中 `onCommitted` 是否需要支持 onCancel 等额外事件？ — IMPL 时若发现 Viewport 有需求可补；当前不必要
- [ ] CreativeModeManager 删除 setTool 后，构造参数 `CreativeModeManagerOptions` 是否还需要 `gaussianSplattingManager` 字段？— IMPL 时确认（FlyCameraController 不需要 GaussianSplattingManager，可简化）
