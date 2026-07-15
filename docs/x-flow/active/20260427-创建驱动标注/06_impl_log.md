# 实现日志 — 20260427-创建驱动标注

## 经验记忆参考（IMPLEMENT 阶段自主检索）

命中的记忆条目：
- **LL-004** (Pinia setup-store): 已遵循——将 T-A1 骨架和 T-B1 业务逻辑合并实现，return 对象一次写完，避免中间态破碎（已在 state.json IMPL_ARCHITECT_BACKEND.note 记录决策偏差）
- **LL-005** (Vue3 async watch 时序): Viewport watch 分支全部同步执行（commit → clearKind → setTool），单 microtask，避免双 tick 问题
- **LL-007** (主役/删减原则): 复用 HierarchyPanel 已有 4 处按钮 + 就近撤销（再次点击）+ 删除 Toolbar/AnnotationBar
- **EV-002** (模式分流三组问题): Dialog 打开、ESC、工具切换、场景 teardown 四条路径都清理 pendingCreateKind
- **EV-006** (e.code): ESC 处理保持 `e.code === 'Escape'`
- **EV-007** (全局事件管理器): 删除 KeyB 快捷键 + 无其他路径可激活 region-select，入口唯一化
- **EV-008** (窄面板 number input): 本次无新增 number input，不触发

---

## Phase 09: 架构骨架 (IMPL_ARCHITECT_BACKEND)

### T-A1 · sceneStore 扩展（含 T-B1 合并）

**文件**: `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts`

**实施**:
1. 新增 `import { useEditorStore } from './editor'`
2. 新增类型导出: `export type PendingCreateKind = 'floor' | 'prop' | null`（含完整 JSDoc）
3. 新增 state: `const pendingCreateKind = ref<PendingCreateKind>(null)`
4. 新增 actions（完整业务逻辑）:
   - `startCreateFloor()` — 场景守护 + discardPendingSelection + setKind + setTool
   - `startCreateProp()` — 同上
   - `clearPendingCreateKind()` — setter
5. 扩展 `requestCancelSelection()` — 新增一行 `pendingCreateKind.value = null`
6. return 对象追加暴露 4 个新字段
7. 头部 @changelog 追加 v4.0.0

**LL-004 决策偏差记录**: 按 LL-004 经验，Pinia setup-store 的 return 需一次写完，因此将 T-B1 业务逻辑合并到 T-A1 一起实施，不严格区分骨架/业务两步。

### T-A2 · PanelId 类型收敛 + panels 字段删除

**文件 1**: `types/editor.ts` — `PanelId` 删除 `'toolbar'`，@changelog v0.3.0
**文件 2**: `stores/panels.ts` — visibility/collapsed 删除 toolbar 字段，@changelog v0.2.0

---

## Phase 10: 业务代码实现 (IMPL_CODE)

### T-B2 · Viewport.vue

**文件**: `components/viewport/Viewport.vue`

**实施**:
1. `watch(pendingSelection)` 扩展：新增 `val !== null` 分支，按 pendingCreateKind 自动提交（kind='floor'/'prop'/null 三路处理）
2. `teardownViewerSDK()` 末尾新增 `sceneStore.clearPendingCreateKind()` 兜底（RISK-DS005）
3. @changelog 追加 v2.4.0

### T-B3 · HierarchyPanel.vue

**文件**: `components/panels/HierarchyPanel.vue`

**实施**:
1. 保留旧 `addFloor/addProp` 函数不删除（ADR-004）
2. 新增 3 个 computed: `canCreate` / `isCreatingFloor` / `isCreatingProp`
3. 新增 2 个 handler: `handleAddFloorClick` / `handleAddPropClick`（含就近撤销分支）
4. 改造 4 处按钮 template:
   - Floor 标题 "+ 新增"
   - Floor 空态 "新增第一个地面"
   - Prop 标题 "+ 新增"
   - Prop 空态 "新增第一个对象"
   - 全部新增 `:disabled` + `:title` + 激活态样式 + `@click` 改为新 handler
5. 激活态视觉: `bg-accent/20`（或 `bg-type-floor/30` / `bg-type-prop/30`）+ 文字改为"框选中… (ESC)"或"框选中… 请在 Viewport 中拖拽选区" + pulse 小圆点
6. @changelog 追加 v3.0.0

**v3.1.0 UX 修订（IMPL_SELF_CHECK 阶段用户反馈后）**:
- 反馈: "新增按钮应该一直存在，不要添加一个之后就隐藏了"
- 决策: 方案 A — 移除标题行小"+新增"按钮，列表下方大 CTA 改为常驻（无论列表是否为空都显示）
- 实施:
  1. Floor/Prop 标题行右侧的 "+ 新增" 小按钮 template 块整段删除
  2. Floor/Prop 列表下方的空态 `<template v-if="floor.length === 0">` 移除 guard，大 CTA 改为永远渲染
  3. 大 CTA 文案改为三态 computed：
     - `pendingCreateKind === kind` → "框选中… 请在 Viewport 中拖拽选区"
     - `kind[].length === 0` → "新增第一个地面/对象"
     - 否则 → "+ 新增地面/对象"
  4. @changelog 追加 v3.1.0

### T-B4 · InspectorPanel.vue

**文件**: `components/panels/InspectorPanel.vue`

**实施**:
1. 移除 `import AnnotationBar from '../inspector/AnnotationBar.vue'`
2. template 中移除 `<AnnotationBar />` 标签
3. 移除 `<template v-if="!sceneStore.hasPendingSelection">` 和匹配的结束 `</template>` 注释
4. @changelog 追加 v4.0.0

### T-B5 · 删除文件

- DELETE `components/panels/Toolbar.vue`
- DELETE `components/inspector/AnnotationBar.vue`

### T-B6 · SplatStudio.vue

**文件**: `SplatStudio.vue`

**实施**:
1. 删除 `import Toolbar from './components/panels/Toolbar.vue'`
2. 删除 `import type { ToolType } from './types/editor'`（不再被使用）
3. 删除 `TOOL_SHORTCUTS` 常量定义
4. `handleGlobalKeyDown` 删除 KeyB 分发块（保留 ESC 双档语义）
5. 新增 `cleanupBeforeDialog()` helper（ADR-003 Dialog 冲突清理）
6. 新增 `openSceneUrlDialog()` wrapper
7. `handleExportConfig()` 中 ExportErrorDialog 打开前调 `cleanupBeforeDialog()`
8. template 删除 `<Toolbar v-if="panelsStore.visibility.toolbar" />`
9. template 两处 `@open-scene-url="showOpenDialog = true"` 改为 `@open-scene-url="openSceneUrlDialog"`
10. @changelog 追加 v3.0.0

### T-B7 · StatusBar.vue

**文件**: `components/layout/StatusBar.vue`

**实施**:
1. 左侧 `flex-1` 区块新增最高优先级分支 `v-if="sceneStore.pendingCreateKind !== null"`：
   - Pulse accent 小圆点 + 文字"正在新增地面/对象 · ESC 取消"
2. 原有"选中对象"分支改为 `v-else-if`
3. @changelog 新增 v1.0.0（首次 changelog，之前无头部）

---

## Phase 11: 自检 (IMPL_SELF_CHECK)

### 规范检查

| 检查项 | 结果 |
|-------|------|
| 所有前端变更文件 @changelog 完整 | ✅ |
| 所有文件 @author v_djlzhou | ✅ |
| TypeScript 编译 | ✅ 0 error |
| ESLint | ✅ 0 error（@tailwind 警告是 VSCode 识别问题，非本次引入） |
| 组件 props 类型定义 | ✅ 无新增组件 props |
| 样式作用域隔离 | ✅ 所有新增样式通过 Tailwind class（非 CSS-in-JS） |
| 无硬编码敏感信息 | ✅ |

**已存在的 hint**（非本次引入）: `loadScene` 已 `@deprecated`，保持不变。

### 前端运行验证（v4.3.2 强制）

- **项目**: `packages/scene-operator-template/h5`
- **开发服务器**: vite v6.4.2 @ `http://localhost:8081/`
- **页面**: `http://localhost:8081/#/splat-studio`
- **编译状态**: PASS（0 error）
- **页面渲染**: 正常（已通过 preview_url 打开）
- **Vite overlay**: 无
- **预期验证点**（在后续 TEST 阶段人工验收）:
  - [ ] 未加载场景时 4 处"+新增"按钮显示禁用态
  - [ ] HierarchyPanel 的按钮 click → 进入框选意图（激活态 + Viewport 十字光标）
  - [ ] 框选 → 自动创建并选中 + Inspector 显示表单
  - [ ] 再次点激活按钮 → 取消
  - [ ] ESC → 取消
  - [ ] 按 B 键 → 无反应
  - [ ] 无底部 Toolbar

### 自检修复
- 无需修复（0 error / 0 warning）

---

## 变更汇总

- **修改**: 7 个文件
- **删除**: 2 个文件
- **新增**: 0 个文件
- **搜索预算**: Phase 09 用 2 次（两个前置 search_content 防 dangling），Phase 10 用 0 次，累计 DESIGN+IMPL = 8 次 / 100

变更明细见 `07_impl_changed-files.md`。
