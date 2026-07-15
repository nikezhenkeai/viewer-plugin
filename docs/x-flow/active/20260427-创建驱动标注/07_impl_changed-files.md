# 变更文件清单 — 20260427-创建驱动标注

## 文件变更表

| 操作 | 文件路径 | 说明 | 阶段 |
|------|---------|------|------|
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/types/editor.ts` | `PanelId` 删除 `'toolbar'` 类型成员（ADR-005） | Phase 09 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/stores/panels.ts` | visibility/collapsed 删除 `toolbar` 字段 | Phase 09 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts` | 新增 `PendingCreateKind` 类型 + `pendingCreateKind` state + `startCreateFloor/Prop` + `clearPendingCreateKind` 4 个新 action；扩展 `requestCancelSelection` 补意图清理；新增 `useEditorStore` 延迟 import（ADR-001） | Phase 09+10 合并实现（LL-004 决策偏差） |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue` | `watch(pendingSelection)` 新增"自动提交"分支（按 pendingCreateKind 调 commitPendingAsFloor/Prop）；`teardownViewerSDK` 补 `clearPendingCreateKind` 兜底（RISK-DS005） | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/HierarchyPanel.vue` | 4 处"+新增"按钮改造：禁用态（`:disabled + :title`）+ 激活态（bg-accent/20 + "框选中…(ESC)" + pulse 点）+ 就近撤销（再次点击=requestCancelSelection）+ click 改调 `handleAddFloorClick/handleAddPropClick`（新增 2 个 handler + 3 个 computed）；保留 `addFloor/addProp` 旧函数（ADR-004） | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/InspectorPanel.vue` | 移除 `AnnotationBar` import + template 中的 `<AnnotationBar />` + `v-if="!hasPendingSelection"` guard | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/SplatStudio.vue` | 删除 Toolbar import/渲染 + 删除 `TOOL_SHORTCUTS` (KeyB) + 新增 `cleanupBeforeDialog()` helper + `openSceneUrlDialog()` wrapper；两处 `@open-scene-url` 绑定改走新 handler；`handleExportConfig` 打开 Dialog 前也清理意图 | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/layout/StatusBar.vue` | 左侧槽位新增最高优先级分支 `v-if="pendingCreateKind !== null"` → 显示"正在新增地面/对象 · ESC 取消"+ pulse 点 | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/FloatingPanel.vue` | 新增高度上限 `maxHeight: calc(100vh - 96px)`；Content 区域改为 `flex-1 min-h-0 overflow-hidden`，让 slot 内的滚动容器生效（HierarchyPanel 列表超长滚动需求） | Phase 11 UX 修订 |
| DELETE | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/Toolbar.vue` | 工具栏整体下线（创建入口唯一收敛到 HierarchyPanel） | Phase 10 |
| DELETE | `packages/scene-operator-template/h5/src/pages/splat-studio/components/inspector/AnnotationBar.vue` | 旧"标注为 Floor/Prop"操作条下线（新流程自动提交） | Phase 10 |

## 统计

- **修改**: 8 个
- **删除**: 2 个
- **新增**: 0 个
- **总计**: 10 个变更文件

## 按模块分组

**类型定义 (1)**:
- `types/editor.ts`

**Store 层 (2)**:
- `stores/panels.ts`
- `stores/scene.ts`

**组件层 (6)**:
- `SplatStudio.vue`
- `components/viewport/Viewport.vue`
- `components/panels/HierarchyPanel.vue`
- `components/panels/InspectorPanel.vue`
- `components/layout/StatusBar.vue`
- `components/panels/Toolbar.vue` **(DELETE)**
- `components/inspector/AnnotationBar.vue` **(DELETE)**

## @changelog 版本号汇总

| 文件 | 新版本 | 说明 |
|------|-------|------|
| `types/editor.ts` | v0.3.0 | PanelId 移除 'toolbar' |
| `stores/panels.ts` | v0.2.0 | 移除 toolbar 可见性状态 |
| `stores/scene.ts` | v4.0.0 | 创建驱动流程 |
| `components/viewport/Viewport.vue` | v2.4.0 | watch 自动提交分支 |
| `components/panels/HierarchyPanel.vue` | v3.0.0 → v3.1.0 | 4 处按钮重构 + UX 修订（移除标题小按钮，列表下方大 CTA 常驻） |
| `components/panels/InspectorPanel.vue` | v4.0.0 | 移除 AnnotationBar |
| `SplatStudio.vue` | v3.0.0 | 下线 Toolbar + Dialog 清理 |
| `components/layout/StatusBar.vue` | v1.0.0 | 首次 @changelog + 创建意图槽 |

## ⚠️ 需回归测试的关联功能

基于 EV-002 模式分流三组问题，需在 TEST 阶段回归：

1. **加载阶段分流**
   - 场景未加载状态 → 4 处按钮禁用
   - 已加载 → 按钮恢复

2. **每帧循环分流**（本次未改动，但需确认不受影响）
   - pendingSelection 为 null 时 SelectionManager.cancelSelection 仍被调用

3. **全局监听分流**
   - 按 B 键不再激活 region-select（已删除 KeyB）
   - ESC 双档语义（第一档取消选区，第二档退出工具）保持
   - Dialog 打开时创建意图被清零
   - 场景 teardown 时创建意图被兜底清零
