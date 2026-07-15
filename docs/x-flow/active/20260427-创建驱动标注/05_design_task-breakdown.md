# 任务拆分清单 — 20260427-创建驱动标注

> 基于 `04_design_tech-design.md` 拆分。所有任务仅涉及 H5 端。
> **架构任务**: Phase 09 完成，作为检查点。
> **业务任务**: Phase 10 实施。

---

## Phase 09 — 架构骨架任务（IMPL_ARCHITECT_BACKEND）

### T-A1 · `sceneStore` 扩展：新增 pendingCreateKind 骨架

**文件**: `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts`

**改动**:
1. 新增 type 导出: `export type PendingCreateKind = 'floor' | 'prop' | null`
2. `useSceneStore` setup 函数内新增:
    ```typescript
    const pendingCreateKind = ref<PendingCreateKind>(null)
    ```
3. 新增骨架 action（body 为空，仅签名）:
    ```typescript
    function startCreateFloor(): void { /* T-B1 实现 */ }
    function startCreateProp(): void { /* T-B1 实现 */ }
    ```
4. `requestCancelSelection()` **暂不改**（保持原样）
5. return 对象追加导出: `pendingCreateKind, startCreateFloor, startCreateProp`
6. `@changelog` 追加 v4.0.0 条目

**验收**: TypeScript 编译通过 + 其它组件访问 `sceneStore.pendingCreateKind` 不报错

---

### T-A2 · `PanelId` 类型收敛 + `panels.ts` 字段删除

**文件 1**: `packages/scene-operator-template/h5/src/pages/splat-studio/types/editor.ts`
- 修改 `PanelId`: 去除 `'toolbar'`
- `@changelog` 追加 v0.3.0

**文件 2**: `packages/scene-operator-template/h5/src/pages/splat-studio/stores/panels.ts`
- `visibility` / `collapsed` 删除 `toolbar: ...` 字段
- `@changelog` 追加 v0.2.0

**验收**: 编译通过；`SplatStudio.vue` 中若还存在 `panelsStore.visibility.toolbar` 引用会报 TS 错误（正好触发 T-B6 清理）

---

## Phase 10 — 业务实施任务（IMPL_CODE）

### T-B1 · `sceneStore` 业务逻辑实现

**文件**: `stores/scene.ts`

**依赖**: T-A1

**改动**:
```typescript
function startCreateFloor(): void {
  if (!sdkSceneUrl.value) return
  discardPendingSelection()  // RISK-DS006 mitigation
  pendingCreateKind.value = 'floor'
  useEditorStore().setTool('region-select')
}

function startCreateProp(): void {
  if (!sdkSceneUrl.value) return
  discardPendingSelection()  // RISK-DS006 mitigation
  pendingCreateKind.value = 'prop'
  useEditorStore().setTool('region-select')
}

// 扩展 requestCancelSelection
function requestCancelSelection(): void {
  pendingSelection.value = null
  cancelSelectionTick.value++
  pendingCreateKind.value = null  // ★ 新增，RISK-DS002
}
```

**文件顶部新增 import**:
```typescript
import { useEditorStore } from './editor'
```

**验收**:
- 单元验证: 调用 `startCreateFloor()` 后 `pendingCreateKind === 'floor'` 且 `editorStore.activeTool === 'region-select'`
- 场景未加载时 `startCreateFloor()` 是 no-op
- `requestCancelSelection()` 后三个字段 (`pendingSelection` / `cancelSelectionTick` / `pendingCreateKind`) 都按预期变化

---

### T-B2 · `Viewport.vue` watch 扩展：自动提交分支

**文件**: `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue`

**依赖**: T-B1

**改动 1**: 修改现有 `watch(() => sceneStore.pendingSelection, ...)`：

```typescript
watch(
  () => sceneStore.pendingSelection,
  (val) => {
    if (val === null) {
      // 已有逻辑：通知 SDK 清除高亮
      const selectionManager = sdk?.getSceneManager()?.getSelectionManager()
      selectionManager?.cancelSelection()
      return
    }

    // ★ v2.4.0 新增：val 有值时按 pendingCreateKind 自动提交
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
      console.warn('[Viewport] pendingSelection committed but pendingCreateKind is null — discarding')
      sceneStore.discardPendingSelection()
    }
  },
)
```

**改动 2**: `teardownViewerSDK()` 内补一行（RISK-DS005）：

```diff
  function teardownViewerSDK() {
    sdk?.dispose()
    sdk = null
    sceneStore.discardPendingSelection()
    sceneStore.setSelectionDragging(false)
+   sceneStore.pendingCreateKind = null
    ...
  }
```

**改动 3**: `@changelog` 追加 v2.4.0

**验收**: 从 HierarchyPanel 点"+新增地面" → 框选 → 自动创建 Floor 且选中

---

### T-B3 · `HierarchyPanel.vue` 按钮改造

**文件**: `components/panels/HierarchyPanel.vue`

**依赖**: T-B1

**改动 1**: 新增 computed:
```typescript
const isCreatingFloor = computed(() => sceneStore.pendingCreateKind === 'floor')
const isCreatingProp = computed(() => sceneStore.pendingCreateKind === 'prop')
const canCreate = computed(() => sceneStore.sdkSceneUrl !== null)
```

**改动 2**: 新增 handlers:
```typescript
function handleAddFloorClick() {
  if (!canCreate.value) return
  if (isCreatingFloor.value) {
    sceneStore.requestCancelSelection()
  } else {
    sceneStore.startCreateFloor()
  }
}
function handleAddPropClick() {
  if (!canCreate.value) return
  if (isCreatingProp.value) {
    sceneStore.requestCancelSelection()
  } else {
    sceneStore.startCreateProp()
  }
}
```

**改动 3**: 替换原 `addFloor()` / `addProp()` 调用点（4 处）:
- Floor 标题 `@click.stop="addFloor"` → `@click.stop="handleAddFloorClick"`
- Floor 空态 CTA `@click="addFloor"` → `@click="handleAddFloorClick"`
- Prop 标题 `@click.stop="addProp"` → `@click.stop="handleAddPropClick"`
- Prop 空态 CTA `@click="addProp"` → `@click="handleAddPropClick"`

**改动 4**: 4 处按钮添加 `:disabled` + `:title` + 激活态样式（参见 tech-design §3.4.2 / §3.4.3）。

**改动 5**: 删除不再使用的 `addFloor` / `addProp` import（如有局部绑定）和 `floorExpanded.value = true`（展开逻辑移到 startCreateFloor 内部或保持不动，因为新流程下"创建"和"展开"解耦 — **保守方案: 保持展开逻辑，将其挪到 handleAddFloorClick/handleAddPropClick 非取消分支里**）。

**改动 6**: `@changelog` 追加 v3.0.0

**验收**:
- 场景未加载时 4 处按钮为禁用态，hover 显示 tooltip
- 场景加载后点按钮 → 按钮变激活态（"框选中…(ESC)"+ pulse 点）
- 再次点按钮 → 恢复未激活态
- 框选完成 → 自动创建并选中

---

### T-B4 · `InspectorPanel.vue` 移除 AnnotationBar

**文件**: `components/panels/InspectorPanel.vue`

**改动**:
1. 删除 `import AnnotationBar from '../inspector/AnnotationBar.vue'`
2. template 中删除 `<AnnotationBar />` 标签
3. 删除 `<template v-if="!sceneStore.hasPendingSelection">` 和匹配的结束 `</template>` + 注释
4. `@changelog` 追加 v4.0.0: "移除 AnnotationBar（标注交互改由创建驱动流程自动处理）"

**验收**: 选中 Floor/Prop 能正常显示编辑表单；pendingSelection 在新流程下生命周期极短，不再需要 guard

---

### T-B5 · 删除 AnnotationBar.vue 和 Toolbar.vue

**改动**:
1. 删除文件: `components/inspector/AnnotationBar.vue`
2. 删除文件: `components/panels/Toolbar.vue`

**前置检查**（RISK-DS004）: 执行 `search_content` 确认仅被 InspectorPanel / SplatStudio 引用。

**验收**: 编译通过，无 dangling import

---

### T-B6 · `SplatStudio.vue` 大改造

**文件**: `SplatStudio.vue`

**依赖**: T-A2, T-B5

**改动 1**: 删除 Toolbar 相关:
```diff
- import Toolbar from './components/panels/Toolbar.vue'
- const TOOL_SHORTCUTS: Record<string, ToolType> = { KeyB: 'region-select' }
```

**改动 2**: `handleGlobalKeyDown` 删除 TOOL_SHORTCUTS 分发块（保留 ESC 处理）:
```diff
- const tool = TOOL_SHORTCUTS[e.code]
- if (tool) {
-   e.preventDefault()
-   if (editorStore.activeTool === tool) editorStore.setTool('select')
-   else editorStore.setTool(tool)
- }
```

**改动 3**: template 删除 `<Toolbar v-if="panelsStore.visibility.toolbar" />`

**改动 4**: 新增 Dialog 冲突清理 helper:
```typescript
function cleanupBeforeDialog() {
  if (sceneStore.pendingCreateKind !== null) {
    sceneStore.requestCancelSelection()
    editorStore.setTool('select')
  }
}
function openSceneUrlDialog() {
  cleanupBeforeDialog()
  showOpenDialog.value = true
}
```

**改动 5**: `handleExportConfig` 内部在显示 ExportErrorDialog 前调 `cleanupBeforeDialog()`

**改动 6**: template 的事件绑定改写:
```diff
- <MenuBar @open-scene-url="showOpenDialog = true" ... />
+ <MenuBar @open-scene-url="openSceneUrlDialog" ... />
- <HierarchyPanel ... @open-scene-url="showOpenDialog = true" />
+ <HierarchyPanel ... @open-scene-url="openSceneUrlDialog" />
```

**改动 7**: `@changelog` 追加 v3.0.0

**验收**: 
- 按 B 键无反应
- 点"打开场景 URL"按钮时若正在创建意图，Dialog 打开前先清零（观察 HierarchyPanel 按钮回到未激活态）
- 无 Toolbar.vue 残留

---

### T-B7 · `StatusBar.vue` 创建意图提示（可选增强）

**文件**: `components/layout/StatusBar.vue`

**改动**: 左侧 `<div class="flex-1 ...">` 内新增最高优先级分支（`pendingCreateKind !== null`）：

```html
<template v-if="sceneStore.pendingCreateKind !== null">
  <span class="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
  <span class="text-accent font-medium">
    正在新增{{ sceneStore.pendingCreateKind === 'floor' ? '地面' : '对象' }}
  </span>
  <span class="text-text-subtle">· ESC 取消</span>
</template>
<template v-else-if="sceneStore.selectedObject">
  <!-- 原有 -->
</template>
<span v-else class="text-text-subtle">未选中对象</span>
```

**`@changelog`** 追加 v1.0.0 (首次 changelog)

**验收**: 点"+新增地面" → StatusBar 左侧显示"正在新增地面 · ESC 取消"

---

## Phase 11 — 自检任务

### T-SC1 · 编译与类型检查
- 执行 TypeScript 编译
- 确认无 `any` 新增、无残留 Toolbar/AnnotationBar 引用

### T-SC2 · 运行验证（v4.3.2 强制）
- 启动 dev server
- 使用 preview_url 打开页面
- 验收 prd-refined §8 的 14 步端到端流程

### T-SC3 · 代码索引更新
- 确认所有修改文件的 `@changelog` 都已更新
- 确认所有新增文件（无）或删除文件（Toolbar.vue / AnnotationBar.vue）在 `07_impl_changed-files.md` 中有记录

---

## 任务依赖图

```
T-A1 ──┬─→ T-B1 ──┬─→ T-B2 ─┐
       │          ├─→ T-B3 ─┤
       │          └─→ T-B7 ─┤
       │                    ├─→ T-SC1 → T-SC2 → T-SC3
T-A2 ──┤                    │
       └─→ T-B6 ──────────→ │
                            │
T-B4 ─────────→ T-B5 ───────┘
```

---

## 变更文件汇总

| 文件 | 改动类型 | 关联任务 |
|------|---------|---------|
| `stores/scene.ts` | 修改 | T-A1, T-B1 |
| `stores/panels.ts` | 修改 | T-A2 |
| `types/editor.ts` | 修改 | T-A2 |
| `SplatStudio.vue` | 修改 | T-B6 |
| `components/viewport/Viewport.vue` | 修改 | T-B2 |
| `components/panels/HierarchyPanel.vue` | 修改 | T-B3 |
| `components/panels/InspectorPanel.vue` | 修改 | T-B4 |
| `components/panels/Toolbar.vue` | **删除** | T-B5 |
| `components/inspector/AnnotationBar.vue` | **删除** | T-B5 |
| `components/layout/StatusBar.vue` | 修改 | T-B7 |

**总计**: 7 修改 + 2 删除 = 9 个变更
