# 技术设计文档 — 20260427-创建驱动标注

> **需求**: splat-studio 标注交互改版 — 从「选后标注」到「创建驱动」
> **优先级**: P1 | **涉及端**: 仅 H5 (packages/scene-operator-template/h5)
> **设计者**: 03-design-agent
> **设计日期**: 2026-04-27

---

## 1. 设计目标与原则

### 1.1 核心目标

将 splat-studio 的"先框选再选分类 (两步)"改造为"先声明意图再框选 (一步)"。**所有改动限定在 H5 层**，viewer-sdk 完全不动。

### 1.2 设计原则

- **最小侵入**：复用现有 `pendingSelection` / `commitPendingAsFloor/Prop` / `requestCancelSelection` 全套基础设施
- **状态单源**：引入 `pendingCreateKind` 作为"创建意图"唯一真相源，所有清理/监听围绕它
- **LL-007 主役/删减**：不新增 UI 层级，仅改变已有按钮行为 + 就近撤销
- **EV-002 分流三组**：工具切换、Dialog 打开、组件销毁三条分支都要清理 `pendingCreateKind`

---

## 2. 现状分析（基于 DESIGN_EXPLORE）

### 2.1 已具备的基础设施（无需改动）

| 文件 | 能力 | 状态 |
|------|------|------|
| `stores/scene.ts` | `pendingSelection` / `setPendingSelection` | ✅ 可直接复用 |
| `stores/scene.ts` | `commitPendingAsFloor()` / `commitPendingAsProp()` | ✅ 可直接复用 |
| `stores/scene.ts` | `requestCancelSelection()` + `cancelSelectionTick` | ✅ 可直接扩展 |
| `stores/scene.ts` | `isSelectionDragging` 镜像 | ✅ 可直接复用 |
| `components/viewport/Viewport.vue` | SelectionBridge (SDK→Store) | ✅ 不改 |
| `components/viewport/Viewport.vue` | `watch(pendingSelection)` 现有清理逻辑 | ✅ 扩展新增 watch |
| `SplatStudio.vue` | ESC 双档语义 | ✅ 复用，接入新清理 |
| `viewer-sdk/.../creative/*` | SelectionManager + FlyCamera | ✅ 完全不动 |

### 2.2 需要改造的组件/模块

| 文件 | 改动类型 | 职责 |
|------|---------|------|
| `stores/scene.ts` | 新增 state + 新增 action | `pendingCreateKind` + `startCreateFloor/Prop` |
| `components/panels/HierarchyPanel.vue` | 改 click 行为 + 禁用态 + 激活态 + 就近撤销 | 4 处入口改造 |
| `components/viewport/Viewport.vue` | 扩展 `watch(pendingSelection)` 新增自动提交分支 | 新建意图 → 自动 commit |
| `SplatStudio.vue` | 移除 KeyB 快捷键 + 移除 Toolbar 挂载 + Dialog 清理 helper | 入口唯一化 |
| `components/panels/InspectorPanel.vue` | 删除 AnnotationBar 引用 + 相关 guard | 移除旧标注 UI |
| `components/inspector/AnnotationBar.vue` | **整个文件删除** | 旧标注组件不再需要 |
| `components/panels/Toolbar.vue` | **整个文件删除** | 工具栏整体移除 |
| `stores/panels.ts` | 移除 `visibility.toolbar` / `collapsed.toolbar` | PanelId 收敛 |
| `types/editor.ts` | `PanelId` 删除 `'toolbar'` | 类型收敛 |
| `components/layout/StatusBar.vue` | 左侧文字槽 - 有创建意图时覆盖显示 | 轻量状态提示 |

---

## 3. 架构设计

### 3.1 状态流转时序图

```
用户点"+新增地面"      store.startCreateFloor()
       │                     │
       │                     ├─→ 守护: if !sdkSceneUrl return
       ▼                     │
sceneStore            pendingCreateKind = 'floor'
  .startCreateFloor() ─┤     │
       │               └─→ editorStore.setTool('region-select')
       │                     │
       ▼                     │
 HierarchyPanel                    Viewport.vue
   按钮激活态渲染                    watch(editorStore.activeTool)
    (响应式)                         └─→ syncToolToSDK('region-select')
                                          │
                                          ▼
                                    CreativeModeManager.setTool('region-select')
                                    SelectionManager 开始接收鼠标事件
       │
       ▼
  用户在 Viewport 框选 ───────────→ SelectionManager committed
                                          │
                                          ▼
                                    onSelectionChange(aabb)
                                          │
                                          ▼
                                    sceneStore.setPendingSelection(aabb)
                                          │
       ┌──────────────────────────────────┘
       ▼
 Viewport.vue watch(pendingSelection)
   └─→ 新增分支: if pendingCreateKind === 'floor'
                     commitPendingAsFloor()
                     pendingCreateKind = null
                     editorStore.setTool('select')
                │
                ▼
          sceneStore.sceneConfig.floor 新增一条 + selectConfig({ kind: 'floor', id })
                │
                ▼
          InspectorPanel 响应 selectedConfigKey 变化 → 展示 Floor 编辑表单
```

### 3.2 Store 设计

#### 3.2.1 新增 State

```typescript
// stores/scene.ts
export type PendingCreateKind = 'floor' | 'prop' | null

// 在 useSceneStore 内部：
const pendingCreateKind = ref<PendingCreateKind>(null)
```

#### 3.2.2 新增 Actions

```typescript
/**
 * 开始创建地面：记录意图 + 激活框选工具。
 * 守护：场景未加载时直接 return（防御性编程，UI 层也已禁用按钮）
 */
function startCreateFloor(): void {
  if (!sdkSceneUrl.value) return
  // 覆盖覆盖任何已有意图（允许 Floor→Prop / Prop→Floor 切换）
  pendingCreateKind.value = 'floor'
  useEditorStore().setTool('region-select')
}

function startCreateProp(): void {
  if (!sdkSceneUrl.value) return
  pendingCreateKind.value = 'prop'
  useEditorStore().setTool('region-select')
}
```

> ⚠️ **循环依赖风险**：`scene.ts` 现已 `import { usePanelsStore } from './panels'`（现有代码），再引入 `editor.ts` 保持同一模式。两个 store 都是 Pinia setup-store，在 action 内部调用 `useEditorStore()` 是安全的（Pinia 延迟绑定，非模块顶层 import）。**已验证现有 setPendingSelection 也用了类似模式**。

#### 3.2.3 扩展现有 Action

```typescript
/** 
 * 扩展: requestCancelSelection 新增意图清理
 * 理由: ESC 取消/工具切换/Dialog 打开都会路由到这里
 */
function requestCancelSelection(): void {
  pendingSelection.value = null
  cancelSelectionTick.value++
  pendingCreateKind.value = null  // ★ 新增
}
```

**edge-case 检查**:
- `commitPendingAsFloor/Prop` 内部提交完成后，`pendingSelection` 置 null → 触发 `watch(pendingSelection)` → 现有逻辑会调 `selectionManager.cancelSelection()`。这 OK，因为 SDK 已提交后再 cancel 是幂等的。
- 但我们**不**在 commit 内部置 pendingCreateKind=null，而是在 Viewport 的 watch 分支里做 → 见 3.3.2。这样单向数据流更清晰（Viewport 感知 pendingSelection 变化后决定 commit 并清理 kind）。

### 3.3 Viewport.vue watch 扩展

#### 3.3.1 现有 watch(pendingSelection) 逻辑

```typescript
// 当前代码（保留）
watch(() => sceneStore.pendingSelection, (val) => {
  if (val === null) {
    const selectionManager = sdk?.getSceneManager()?.getSelectionManager()
    selectionManager?.cancelSelection()
  }
})
```

#### 3.3.2 改造后

```typescript
watch(() => sceneStore.pendingSelection, (val) => {
  if (val === null) {
    // 已有逻辑：通知 SDK 清除高亮
    sdk?.getSceneManager()?.getSelectionManager()?.cancelSelection()
    return
  }

  // ★ v2.4.0 新增：val 有值时 → 按 pendingCreateKind 自动提交
  const kind = sceneStore.pendingCreateKind
  if (kind === 'floor') {
    sceneStore.commitPendingAsFloor()
    sceneStore.pendingCreateKind = null
    editorStore.setTool('select')
  } else if (kind === 'prop') {
    sceneStore.commitPendingAsProp()
    sceneStore.pendingCreateKind = null
    editorStore.setTool('select')
  } else {
    // 防御性编程: 入口已唯一化，kind 不应为 null
    // 唯一可能路径: region-select 工具被意外激活（理论不应发生）
    console.warn('[Viewport] pendingSelection committed but pendingCreateKind is null — discarding')
    sceneStore.discardPendingSelection()
  }
})
```

> ⚠️ **时序安全**（参考 LL-005）:
> - `commitPendingAsFloor()` 内部会同步 `pendingSelection = null` + `selectConfig({ kind: 'floor', id })`
> - 之后我们立刻 `pendingCreateKind = null` + `setTool('select')`
> - 所有操作在同一个同步 microtask 内完成，无 async 边界，不触发 LL-05 的双 tick 问题。

#### 3.3.3 写接口暴露

`pendingCreateKind` 在 `useSceneStore` setup 函数的 return 中必须**同时**暴露 state（响应式）和一个 **setter**。但考虑到 Pinia setup-store 允许直接外部写 `store.pendingCreateKind = null`（因为是 ref），我们不引入专门 setter，保持最小接口。

### 3.4 HierarchyPanel.vue 改造

#### 3.4.1 按钮 click 行为映射

| 按钮 | 原 @click | 新 @click |
|------|----------|----------|
| Floor 标题"+ 新增" | `addFloor()` | `sceneStore.pendingCreateKind === 'floor' ? sceneStore.requestCancelSelection() : sceneStore.startCreateFloor()` |
| Floor 空态 CTA | `addFloor()` | 同上 |
| Prop 标题"+ 新增" | `addProp()` | `sceneStore.pendingCreateKind === 'prop' ? sceneStore.requestCancelSelection() : sceneStore.startCreateProp()` |
| Prop 空态 CTA | `addProp()` | 同上 |

**抽取为 4 个 helper 函数**：`handleAddFloorClick` / `handleAddPropClick` / 空态两个可以共用（逻辑完全相同）。

#### 3.4.2 禁用态

```html
<!-- Floor 标题按钮 -->
<button
  :disabled="!sceneStore.sdkSceneUrl"
  :title="sceneStore.sdkSceneUrl ? '新增地面' : '请先加载场景'"
  :class="[
    'ml-auto text-[10px] py-0.5 px-1.5 rounded transition-colors cursor-pointer',
    !sceneStore.sdkSceneUrl
      ? 'text-text-subtle/40 cursor-not-allowed hover:bg-transparent'
      : isCreatingFloor
      ? 'bg-accent/20 text-accent animate-none'
      : 'text-text-subtle hover:text-accent hover:bg-accent/10',
  ]"
  @click.stop="handleAddFloorClick"
>
  <template v-if="isCreatingFloor">
    <span class="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse mr-1"></span>
    框选中… (ESC)
  </template>
  <template v-else>
    + 新增
  </template>
</button>
```

#### 3.4.3 computed

```typescript
const isCreatingFloor = computed(() => sceneStore.pendingCreateKind === 'floor')
const isCreatingProp = computed(() => sceneStore.pendingCreateKind === 'prop')
```

### 3.5 SplatStudio.vue 改造

#### 3.5.1 删除工具栏相关

```diff
- import Toolbar from './components/panels/Toolbar.vue'
  import HierarchyPanel from './components/panels/HierarchyPanel.vue'

- const TOOL_SHORTCUTS: Record<string, ToolType> = {
-   KeyB: 'region-select',
- }

  function handleGlobalKeyDown(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT' || ...) return
    if (e.ctrlKey || e.metaKey) return

    if (e.code === 'Escape') {
      // ESC 双档语义保持不变
      ...
    }
-   const tool = TOOL_SHORTCUTS[e.code]
-   if (tool) {
-     e.preventDefault()
-     if (editorStore.activeTool === tool) editorStore.setTool('select')
-     else editorStore.setTool(tool)
-   }
  }

  <!-- template -->
- <Toolbar v-if="panelsStore.visibility.toolbar" />
```

#### 3.5.2 Dialog 冲突清理 helper

```typescript
/**
 * 打开 Dialog 前的清理：取消进行中的创建意图 + 回到 select 工具
 * CLARIFY-Q2 决议
 */
function cleanupBeforeDialog() {
  if (sceneStore.pendingCreateKind !== null) {
    sceneStore.requestCancelSelection()  // 内部会清 pendingCreateKind
    editorStore.setTool('select')
  }
}

// MenuBar 事件：
function openSceneUrlDialog() {
  cleanupBeforeDialog()
  showOpenDialog.value = true
}

function handleExportConfig() {
  if (sceneStore.configValidationErrors.length > 0) {
    cleanupBeforeDialog()
    showExportErrorDialog.value = true
  } else {
    exportSceneConfigAsFile(sceneStore.sceneConfig)
  }
}
```

> ⚠️ **现有 template 事件调用方式需改写**:
> - 当前 `<MenuBar @open-scene-url="showOpenDialog = true" />`
> - 新: `<MenuBar @open-scene-url="openSceneUrlDialog" />`
> - `<HierarchyPanel @open-scene-url="openSceneUrlDialog" />` 同理

### 3.6 InspectorPanel.vue 改造

```diff
  <FloatingPanel ...>
-   <AnnotationBar />
-
-   <!-- 待标注选区时隐藏属性内容，仅展示 AnnotationBar -->
-   <template v-if="!sceneStore.hasPendingSelection">
    <!-- ... 原有 floor/prop/meta 分支 ... -->
-   </template>
  </FloatingPanel>
```

```diff
- import AnnotationBar from '../inspector/AnnotationBar.vue'
```

> **无需保留 hasPendingSelection guard**：新流程中 pendingSelection 的生命周期非常短暂（committed 后立即被 Viewport watch 消费），InspectorPanel 不会观察到它。

### 3.7 StatusBar.vue 改造（可选增强）

复用现有左侧 `flex-1` 的"选中对象"槽位 — 当 `pendingCreateKind !== null` 时**覆盖**显示：

```html
<div class="flex-1 flex items-center gap-2 text-2xs text-text-muted truncate">
  <!-- 新增优先级分支: 创建意图中 -->
  <template v-if="sceneStore.pendingCreateKind !== null">
    <span class="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
    <span class="text-accent font-medium">
      正在新增{{ sceneStore.pendingCreateKind === 'floor' ? '地面' : '对象' }}
    </span>
    <span class="text-text-subtle">· ESC 取消</span>
  </template>
  <!-- 原有: 已选中对象 -->
  <template v-else-if="sceneStore.selectedObject">
    <span :class="[/* 原样式 */]">{{ sceneStore.selectedObject.type }}</span>
    <span class="text-text-secondary">{{ sceneStore.selectedObject.name }}</span>
  </template>
  <span v-else class="text-text-subtle">未选中对象</span>
</div>
```

### 3.8 panels.ts / types/editor.ts 改造

```diff
  // stores/panels.ts
  const visibility = ref<Record<PanelId, boolean>>({
    hierarchy: true,
    assets: true,
    inspector: true,
-   toolbar: true,
  })
  const collapsed = ref<Record<PanelId, boolean>>({
    hierarchy: false,
    assets: false,
    inspector: false,
-   toolbar: false,
  })
```

```diff
  // types/editor.ts
- export type PanelId = 'hierarchy' | 'assets' | 'inspector' | 'toolbar'
+ export type PanelId = 'hierarchy' | 'assets' | 'inspector'
```

---

## 4. ADR 技术决策记录

### ADR-001: `pendingCreateKind` 置于 scene store 而非 editor store

**决策**: 新状态放在 `sceneStore`。

**理由**:
- 该状态直接关联 `pendingSelection` / `sceneConfig` 变更（scene 领域）
- `editor` store 职责是"工具/相机/栅格显示"，不应承载业务流程状态
- 保持"一个业务流程的状态聚合在一个 store"（符合现有 `pendingSelection` / `sceneConfig` 的划分）

**备选方案**: 放 editor store（被否决，污染 editor 职责）。

### ADR-002: 自动提交放在 Viewport.vue 的 watch 中，而非 store action 内

**决策**: `commitPendingAsFloor/Prop` 由 **Viewport.vue** 监听 `pendingSelection` 变化后调用。

**理由**:
- Store 不感知 SDK 生命周期，Viewport 才是 SDK<->Store 桥接层
- 保持 `setPendingSelection` 作为纯数据写入，不混入业务流程决策
- 与现有的 `watch(pendingSelection)` 清理逻辑自然合并

**备选方案**:
- A. 放 `setPendingSelection` 内部自动提交（被否决，职责混乱，且同步写入会触发 Vue 响应式陷阱）
- B. 让 HierarchyPanel 注册一次性监听（被否决，组件销毁时状态漂移难处理）

### ADR-003: Dialog 冲突采用"安全优先"而非"保留意图"

**决策**: 打开 Dialog 前调 `requestCancelSelection()` 清空意图。

**理由**:
- 用户注意力已转移，保留意图会在关闭 Dialog 后造成"我刚才在干嘛？"的困惑
- 避免 Dialog 期间 pendingCreateKind 与 activeTool 状态不同步造成的复杂 edge case
- 符合 EV-002 模式分流三组问题的治理思路

**成本**: 用户从 Dialog 回来后需重新点入口（可接受，低频操作）

### ADR-004: 保留 `addFloor/addProp` 旧 action 不删除

**决策**: `addFloor/addProp` 保留，UI 入口改走新 action，但旧 action 签名/行为不变。

**理由**:
- 可能被内部或未来的程序化创建路径使用
- 删除会破坏 store 公共接口稳定性
- 保留的成本仅是几行代码，风险极低

### ADR-005: `PanelId` 删除 `'toolbar'` 而非保留做 legacy

**决策**: 硬删除 `'toolbar'` 类型 + panels store 中的对应字段。

**理由**:
- 本次需求语义就是"彻底移除工具栏"
- 保留 legacy 会让 panelsStore 暴露一个"永远用不到"的字段，违反最小接口
- Git 历史已保存，回退时可查

---

## 5. 风险评估

### 5.1 风险列表

| ID | 分类 | 严重度 | 概率 | 描述 | 应对措施 |
|----|------|-------|------|------|---------|
| RISK-DS001 | 时序冲突 | 🟡 medium | 中 | `commitPendingAsFloor` 内部会写 `selectedConfigKey`，InspectorPanel 立刻响应；但如果此时 `pendingSelection` watch 还未跑完清理 `pendingCreateKind`，UI 会短暂显示"已选中新建项"+"按钮激活态"的混合状态 | 在 Viewport watch 分支里使用同步顺序：`commitPending* → pendingCreateKind = null → setTool('select')`，三步在同一 microtask，Vue 响应式会合并 |
| RISK-DS002 | 既有系统干扰 | 🟡 medium | 低 | ESC 双档语义现在需要三态兼容：idle (`!pendingCreateKind && !dragging`) / 一档 (有 pendingCreateKind 或 dragging) / 二档（都无但工具仍为 region-select） | SplatStudio.vue 的 ESC handler 不动，因为 `requestCancelSelection` 内部会清 `pendingCreateKind`；ESC 第二档 `setTool('select')` 也会触发 watch 但此时意图已清，安全 |
| RISK-DS003 | 循环依赖 | 🟢 low | 低 | `sceneStore.startCreateFloor` 调 `useEditorStore().setTool()` — scene 和 editor 互相引用 | 已验证: `scene.ts` 现有代码已在 action 内 `import { usePanelsStore } from './panels'`，Pinia 延迟绑定模式安全 |
| RISK-DS004 | UI 残留 | 🟢 low | 低 | 删除 Toolbar.vue 和 AnnotationBar.vue 后，如果其他未知位置仍 import 这两个文件会编译失败 | 实施前用 `search_content` 全局搜索两文件的引用，确认只有 SplatStudio 和 InspectorPanel 引用 |
| RISK-DS005 | 状态腐化 | 🟢 low | 低 | 场景 unload 时（sdkSceneUrl → null），如果 pendingCreateKind 还有值 → 下次加载场景后按钮会显示旧激活态 | Viewport.vue 的 `teardownViewerSDK` 中补一行 `sceneStore.pendingCreateKind = null`（防御性清理，与现有 discardPendingSelection/setSelectionDragging(false) 同组） |
| RISK-DS006 | 意图覆盖视觉残留 | 🟢 low | 低 | Floor → Prop 切换时，如果只是赋值 `pendingCreateKind = 'prop'`，现有的已有 pendingSelection（若有）不会重置 | 在 `startCreateFloor/Prop` 内部先调 `discardPendingSelection()` 清空可能残留的选区，再设置新 kind |
| RISK-DS007 | E2E 断链 | 🟢 low | 低 | HierarchyPanel 的"+新增"在测试历史中是"直接创建一条空记录"的入口；自动化测试或 dev tool 可能依赖 | 当前无自动化测试使用该路径；Git 历史保留 addFloor/addProp 可回退 |

### 5.2 风险与 CLARIFY 决议的对齐

| CLARIFY 决议 | 对应风险 | 一致性 |
|-------------|---------|--------|
| Q1 禁用态 | — | 预防性措施，降低 RISK-DS005 概率 |
| Q2 Dialog 清理 | RISK-DS002 | 一致（都是清理 pendingCreateKind） |
| Q3 再次点击撤销 | — | 就近撤销入口，不新增风险 |
| Q4 StatusBar 仅覆盖 | — | 不新增风险，仅是增强 |

### 5.3 需用户决策的风险
无。所有风险的应对措施均已内置到设计中，不需用户决策。

---

## 6. 经验记忆参考（DESIGN 阶段三层检索结果）

### 6.1 飞轮内部记忆（命中）
- **LL-004** (Pinia setup-store): 本次 scene.ts 改动属于增量新增 ref + action，return 对象需同步更新；风险低
- **LL-005** (Vue3 async watch 时序): Viewport watch 分支全部同步执行，不涉及 async/await，规避
- **LL-007** (编辑器主役原则): 就近撤销、不新增取消链接、删除空 Toolbar 均符合

### 6.2 进化经验（命中）
- **EV-002** (模式分流三组问题): 本设计在 Dialog 打开、ESC、工具切换、场景 unload 四条路径都清理 pendingCreateKind，覆盖"全局监听"维度
- **EV-006** (键盘 e.code): ESC 处理继续用 `e.code === 'Escape'`，已满足
- **EV-007** (全局事件管理器重激活): 删除 Toolbar 后仅 HierarchyPanel 能激活 region-select，不存在其他路径意外重激活

### 6.3 归档需求经验（命中）
- **20260422-splat-studio-scene-config-editor**: HierarchyPanel 的 Floor/Prop 分组架构完整保留；本设计只改按钮行为

---

## 7. 端到端验收对齐

设计产物全面对应 prd-refined §8 的 14 步端到端验收：

| 步骤 | 关联设计章节 |
|-----|------------|
| 1 (未加载禁用) | §3.4.2 |
| 2 (加载后激活) | §3.4.2（disabled 解绑） |
| 3 (无 Toolbar/无 KeyB) | §3.5.1 |
| 4-5 (点"+新增"→激活态) | §3.4.3 + §3.4.1 |
| 6-7 (框选→自动提交→Inspector) | §3.3.2 + §3.6 |
| 8 (Inspector 编辑) | 不变 |
| 9 (Prop 分支) | 同 Floor |
| 10 (ESC 取消) | §3.2.3 requestCancelSelection 扩展 |
| 11 (再次点击撤销) | §3.4.1 handleAddFloor/PropClick 分支 |
| 12 (意图覆盖) | §3.2.2 startCreateFloor/Prop 直接覆盖 |
| 13 (Dialog 清理) | §3.5.2 cleanupBeforeDialog |
| 14 (StatusBar 提示) | §3.7 |

---

## 8. 多端设计说明

**本需求仅涉及 H5 端**（packages/scene-operator-template/h5），不涉及：
- viewer-sdk（保持不动）
- 小程序端 mp
- 插件端 mini-plugin

无需多端协同章节。
