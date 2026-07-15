---
req_id: 20260427-创建驱动标注
title: splat-studio 标注交互改版 — 从「选后标注」到「创建驱动」(精化版)
priority: P1
created_at: 2026-04-27T11:35:00+08:00
refined_at: 2026-04-27T14:06:00+08:00
keywords: [splat-studio, region-select, 标注, Floor, Prop, HierarchyPanel, Toolbar, 交互改版, 框选, pendingSelection]
related_archives: [20260422-splat-studio-scene-config-editor]
---

# splat-studio 标注交互改版 — 从「选后标注」到「创建驱动」(精化版)

> **精化说明**: 本文档在原始 PRD 基础上合并了 CLARIFY 阶段的 4 项澄清决议，
> 覆盖禁用态、Dialog 冲突、按钮激活态、提示文字等边界行为。
> 未被 CLARIFY 覆盖的内容与原始 PRD 完全一致。

## 1. 背景与目标

### 1.1 背景

当前 splat-studio 的 Floor/Prop 标注走的是「先框选、后标注」的两步式流程：

1. 用户在底部工具栏激活 **region-select** 工具（或按 B 快捷键）
2. 在 Viewport 里框选一块区域 → 生成 `pendingSelection`
3. `InspectorPanel` 弹出「标注为 Floor / 标注为 Prop」两个按钮，用户再点一次完成分类
4. 进入 Inspector 编辑细节

同时，HierarchyPanel 的 Floor/Prop 分组里已经有「+ 新增」按钮和空态 CTA，但这些入口走的是另一条路径——**直接调用 `addFloor()` / `addProp()` 创建一条没有 AABB 的空记录**，要求用户在 Inspector 里手动输入坐标。

### 1.2 问题

- 两条路径（框选标注 vs 直接新增）**语义割裂**，用户心智负担重
- 工具栏只有一个「框选」按钮，信息量极低，占用视觉焦点
- 「选了再标」要求用户先抽象地"选一块区域"，再回过头去定性，违背自然的"我要新增一个 X"意图
- 无选区直接新增出来的记录坐标全为 0，实际几乎不可用

### 1.3 目标

把"标注"行为改造成**以意图驱动**的一步式流程：

**新流程**：从 HierarchyPanel 点「+ 新增地面 / + 新增对象」→ 光标变十字立即进入框选 → 框完自动以对应类型创建并选中 → 进 Inspector 编辑细节。

**删除**：不再需要单独的 Toolbar 工具栏，也不再需要「标注选区为 Floor / Prop」这个二次选择环节。

## 2. 用户角色

- **唯一角色**：splat-studio 的场景标注者（内部运营/开发调试人员）

## 3. 功能需求

### 3.1 F-1：HierarchyPanel 新增入口的行为改造

**描述**：复用 HierarchyPanel 已有的 4 处"+新增"按钮，改变其点击行为。

**涉及的 4 个入口**：
- Floor 分组标题右侧的「+ 新增」按钮
- Floor 分组空态的「新增第一个地面」大 CTA
- Prop 分组标题右侧的「+ 新增」按钮
- Prop 分组空态的「新增第一个对象」大 CTA

**用户故事**：作为标注者，我希望点击 HierarchyPanel 中「+新增地面」后，鼠标立刻变为十字准星进入框选状态，框完直接出现一条地面记录并进入编辑，不再需要点两次、走两个面板。

**优先级**：P0

**验收标准**：
- [ ] 点击上述任一 Floor 入口 → `editorStore.activeTool = 'region-select'`，Viewport 光标变为十字（复用现有 region-select 样式）
- [ ] 同时在 store 里记录"待创建目标类型 = floor"
- [ ] 点击上述任一 Prop 入口 → 同上，记录"待创建目标类型 = prop"
- [ ] 框选完成（`pendingSelection` 写入）→ **立即**按记录的目标类型调 `commitPendingAsFloor()` / `commitPendingAsProp()`，无需用户再点"标注"按钮
- [ ] 提交后自动选中新建项（`selectedConfigKey = { kind, id }`）并展开 InspectorPanel
- [ ] 期间若用户按 ESC 或切换工具 → 放弃当前创建意图（目标类型清空），不创建任何记录

**【CLARIFY-Q1 决议】场景未加载时的禁用态（新增强制约束）**：
- [ ] 4 处入口按钮（Floor 标题按钮 / Floor 空态 CTA / Prop 标题按钮 / Prop 空态 CTA）**`:disabled` 绑定 `!sceneStore.sdkSceneUrl`**
- [ ] 禁用态样式: 透明度 40% + `cursor: not-allowed` + 轮廓保持
- [ ] `:title` 属性 = `'请先加载场景'` 提供原生 tooltip
- [ ] `startCreateFloor()` / `startCreateProp()` store action 内部守护: 若 `sdkSceneUrl === null` 直接 return

### 3.2 F-2：移除工具栏

**描述**：彻底删除 Toolbar 组件及其所有引用点。

**优先级**：P0

**验收标准**：
- [ ] 删除 `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/Toolbar.vue`
- [ ] `SplatStudio.vue` 中移除 `import Toolbar` 和 `<Toolbar v-if="panelsStore.visibility.toolbar" />` 渲染
- [ ] `stores/panels.ts` 中移除 `visibility.toolbar` 字段（连同 MenuBar 里"窗口"菜单的对应项，如有）
- [ ] **移除 `KeyB` 快捷键**：`SplatStudio.vue` 中 `TOOL_SHORTCUTS` 表清空（或只保留未来扩展骨架），避免用户通过快捷键绕过"从 HierarchyPanel 入口发起创建意图"这条唯一路径
- [ ] `region-select` 作为 `ToolType` 枚举值仍保留（供 F-5 的 `startCreateFloor/Prop` 内部驱动），只是不再有任何 UI/键盘直接触发入口

### 3.3 F-3：移除 InspectorPanel 的「标注为 Floor/Prop」按钮区

**描述**：原 InspectorPanel 在 `pendingSelection !== null` 时会显示两个大按钮让用户选择分类；新流程下该 UI 不再需要（目标类型在点击入口时已确定）。

**优先级**：P0

**验收标准**：
- [ ] InspectorPanel 中负责显示"标注为 Floor / 标注为 Prop"两个按钮的代码块**彻底移除**
- [ ] 由于 F-2 移除了 KeyB 快捷键，创建入口收敛唯一化 → `pendingSelection` 只会由 F-1 流程写入并被 F-5 立即消费，InspectorPanel 不再需要处理"无主 pendingSelection"的态
- [ ] 正常选中 Floor/Prop 条目时，Inspector 的编辑表单（bounds / position / dimensions 等）**保持不变**

### 3.4 F-4：store.addFloor() / addProp() 行为的语义治理

**描述**：现有 store 的 `addFloor()` / `addProp()` 是"直接创建空记录并选中"。新流程下 HierarchyPanel 的 4 处入口不再直接调用它们。

**实施决策（合理默认）**：
- **保留** `addFloor()` / `addProp()` 的原始能力不删除（避免破坏潜在的内部调用或未来程序化创建的需要）
- HierarchyPanel 的 4 处入口改为调用**新增的** `startCreateFloor()` / `startCreateProp()` action
- 新 action 的职责：激活 region-select 工具 + 记录待创建目标类型（见 F-5）

**优先级**：P1

**验收标准**：
- [ ] `addFloor()` / `addProp()` 保持原签名/行为，全局搜索后确认外部无"通过 UI 调用"的路径
- [ ] 新增 `startCreateFloor()` / `startCreateProp()` action
- [ ] HierarchyPanel 的 4 处按钮 `@click` 改为调新 action

### 3.5 F-5：创建意图状态与自动提交

**描述**：新增一个 store 级别的"待创建目标类型"状态，贯穿"点击入口 → 框选 → 自动提交"全链路。

**优先级**：P0

**验收标准**：
- [ ] `useSceneStore` 新增 `pendingCreateKind: 'floor' | 'prop' | null` 状态
- [ ] `startCreateFloor()` 等价于：`pendingCreateKind = 'floor'` + `editorStore.setTool('region-select')`；Prop 同理
- [ ] Viewport 里监听 `pendingSelection` 写入的 watch 中，新增分支：
    - 若 `pendingCreateKind === 'floor'` → 调 `commitPendingAsFloor()` → 清空 `pendingCreateKind`
    - 若 `pendingCreateKind === 'prop'` → 调 `commitPendingAsProp()` → 清空 `pendingCreateKind`
    - 若 `pendingCreateKind === null`：**不应出现**（入口已唯一化），但为防御性编程：丢弃该 `pendingSelection`（调 `discardPendingSelection()`）+ console.warn 记录异常路径
- [ ] ESC 取消框选时一并清空 `pendingCreateKind`（挂到 `requestCancelSelection()` 内）
- [ ] 用户切换工具（如 setTool('select')）时也清空 `pendingCreateKind`，避免下次框选误触
- [ ] **意图覆盖**：若 `pendingCreateKind` 已有值且用户在框选前又点了另一个入口（如先点 Floor 后点 Prop），**新点击直接覆盖**旧意图，无确认弹窗、无报错

**【CLARIFY-Q2 决议】Dialog 冲突安全处理（新增强制约束）**:
- [ ] `SplatStudio.vue` 中，切换 `showOpenDialog` / `showExportErrorDialog` 为 `true` 之前，若 `sceneStore.pendingCreateKind !== null`，先执行：
    - 调 `sceneStore.requestCancelSelection()`（复用 cancelSelectionTick 分层治理）
    - 清空 `pendingCreateKind`（由 `requestCancelSelection` 内部处理）
    - 调 `editorStore.setTool('select')`
- [ ] Dialog 关闭时不做任何恢复动作（pendingCreateKind 已被 Dialog 打开清理，用户若需继续创建需重新点入口）
- [ ] 所有在新需求实施过程中新增的 Dialog 触发点（如未来扩展）都应遵循此策略 → 建议抽取为 SplatStudio.vue 的 helper 函数 `openDialogWithCleanup(dialogRef)`

### 3.6 F-6：视觉反馈（CLARIFY 锁定版）

**描述**：进入"创建意图"态时给用户明确的视觉暗示。

**优先级**：P1（CLARIFY 阶段升级：从 P2 升为 P1，因为 UX 清晰度关乎操作可撤销性）

**【CLARIFY-Q3+Q4 决议】视觉反馈规范（替换原 AI 推断）**：

**视觉信号 1：Viewport 光标**
- [ ] 进入创建意图态时，Viewport 光标变为十字（**复用现有 region-select 样式**，由 `editorStore.setTool('region-select')` 自动驱动）
- [ ] 无需新增任何 CSS

**视觉信号 2：HierarchyPanel 对应按钮激活态**

激活判定：`pendingCreateKind === 'floor'` → Floor 的两处按钮激活；`=== 'prop'` → Prop 的两处按钮激活。

- [ ] **Floor/Prop 标题行小按钮（激活态样式）**：
    - 底色改为 `bg-accent/20`
    - 文字从 `"+ 新增"` 改为 `"框选中… (ESC)"`
    - 图标前加一个 pulse 的小圆点 `<span class="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse">`
- [ ] **Floor/Prop 空态大 CTA（激活态样式）**：
    - 底色从 `bg-type-{kind}/15` 改为 `bg-type-{kind}/30`
    - 文字改为 `"框选中… 请在 Viewport 中拖拽选区"`
- [ ] **就近撤销**：激活态按钮**仍可点击**；再次点击等价于调用 `sceneStore.requestCancelSelection()`，取消当前创建意图
- [ ] **不新增**："取消"次级链接、外发光、边框高亮等额外装饰
- [ ] **仅一处激活**：由于 `pendingCreateKind` 只有 `'floor' | 'prop' | null` 三态，永远不会出现 Floor 和 Prop 按钮同时激活

**视觉信号 3：StatusBar 提示（可选增强）**
- [ ] 检查 `components/layout/StatusBar.vue` 是否有合适的自由文本槽
- [ ] 若有 → 在 `pendingCreateKind !== null` 时显示 `"正在新增地面 · ESC 取消"` / `"正在新增对象 · ESC 取消"`
- [ ] 若无合适槽位 → **跳过本项**，仅依赖信号 1+2（信号 1+2 已足够传达状态）
- [ ] **不在 Viewport 顶部新增 Banner**、不使用 Toast、不覆盖 3D 视图

## 4. 非功能需求

- **性能**：无额外性能开销；新流程仅涉及状态流转，不新增渲染逻辑
- **兼容性**：导出的 `scene-config.json` 结构**完全不变**（复用已有 `commitPendingAsFloor/Prop`）
- **代码体量**：预期净减少代码（删除 Toolbar.vue ≈40 行 + InspectorPanel 标注按钮块 ≈30-50 行，新增 store/Hierarchy 改动 ≈50 行）

## 5. 约束与假设

- **保留 ESC 双档语义不变**（REQ 20260423 的沉淀成果）：第一档取消框选、第二档退出 region-select 工具回到 select；本次改造在此基础上**增量**加上 `pendingCreateKind` 清理（挂在 `requestCancelSelection()` 内，两档都会经过）
- **保留 `cancelSelectionTick` / `requestCancelSelection()` 分层治理不变**
- **保留 SelectionManager (viewer-sdk 侧) 的框选能力不变**——本次改造纯粹在 H5 层重排交互入口
- **保留 `region-select` ToolType 枚举**——仍是驱动 SDK 框选的底层工具，只是不再有 UI/键盘触发入口
- **移除 KeyB 快捷键**——创建意图路径唯一收敛到 HierarchyPanel 入口

## 6. 影响范围

### 6.1 修改文件

| 文件 | 修改类型 | 说明 |
|------|---------|------|
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/HierarchyPanel.vue` | 修改 | 4 处按钮 @click 改走新 action |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts` | 修改 | 新增 `pendingCreateKind` + `startCreateFloor/Prop`；`requestCancelSelection` 补清理 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/panels.ts` | 修改 | 移除 `visibility.toolbar` |
| `packages/scene-operator-template/h5/src/pages/splat-studio/SplatStudio.vue` | 修改 | 移除 Toolbar import/渲染 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue` | 修改 | `pendingSelection` watch 分支处理 pendingCreateKind |
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/InspectorPanel.vue` | 修改 | 移除"标注为 Floor/Prop"按钮区 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/layout/MenuBar.vue` | 可能修改 | 如有"窗口 > 工具栏"菜单项则移除 |

### 6.2 删除文件

| 文件 |
|------|
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/Toolbar.vue` |

### 6.3 不受影响的文件（显式声明）

- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/selection-manager.ts` —— 不改
- `packages/scene-operator-template/h5/src/pages/splat-studio/utils/sceneConfigExporter.ts` —— 不改（导出结构不变）

### 6.4 不涉及

- 数据库变更：否
- 外部 API：否

## 7. 开放问题

- [ ] 无 — Q1/Q2/Q3 已在 v2 决议；CLARIFY 阶段又新增 4 项决议（见下文 §11）全部关闭

## 8. 验收总流程（端到端 · CLARIFY 精化版）

1. 启动 splat-studio，**未加载场景** → HierarchyPanel 的 4 处"+新增"按钮**全部为禁用态**（40% 透明 + not-allowed 光标 + hover tooltip "请先加载场景"）
2. 通过 MenuBar 加载场景 → 4 处入口按钮恢复可点击
3. **看不到底部工具栏**（Toolbar.vue 已删），**按 B 键无任何反应**（KeyB 快捷键已移除）
4. HierarchyPanel → Floor 分组空态 → 点「新增第一个地面」
5. 该按钮立刻变为激活态：底色变浅 + 文字变为"框选中… 请在 Viewport 中拖拽选区"；Viewport 光标变十字
6. 在 Viewport 里拖拽一块矩形区域
7. 松开鼠标 → 立刻：（a）一条 Floor 记录出现在 HierarchyPanel Floor 分组中（b）该记录被选中（c）InspectorPanel 展开并显示 bounds/position/dimensions（d）HierarchyPanel 按钮恢复未激活态（e）**InspectorPanel 内无"标注为 Floor/Prop"按钮**
8. 在 Inspector 里微调数值 ✅ 编辑流程完成
9. 重复 4-8 但点"+新增对象"/"新增第一个对象"→ Prop 分支走通
10. **ESC 取消**：在步骤 5 后按 ESC → 恢复 select 工具、无记录创建、按钮恢复未激活态、`pendingCreateKind` 清零
11. **再次点击撤销**：步骤 5 后再次点同一按钮 → 等同 ESC（就近撤销）
12. **意图覆盖**：步骤 5 后点另一个按钮（Floor → Prop）→ 激活态从 Floor 迁移到 Prop，之后框选创建的是 Prop
13. **Dialog 冲突**：步骤 5 后通过 MenuBar 打开"打开场景 URL"Dialog → pendingCreateKind 自动清零、回到 select 工具；关闭 Dialog 后需重新点入口
14. **StatusBar 提示（若存在槽位）**：步骤 5 后 StatusBar 显示"正在新增地面 · ESC 取消"

## 9. 知识库参考

### 相关历史需求
- **20260422-splat-studio-scene-config-editor**：引入了 HierarchyPanel 的 Floor/Prop 分组 + 4 处 +新增入口（原本调 `addFloor/addProp`）。本需求改变这 4 个入口的点击行为。

### 当前代码已具备的基础能力（继承自已废弃需求 20260423，但能力代码仍在仓库中）
本需求**复用**以下已实现的底层能力（不需重新设计）：
- `sceneStore.pendingSelection` + `setPendingSelection()`
- `sceneStore.commitPendingAsFloor()` / `commitPendingAsProp()` / `discardPendingSelection()`
- `sceneStore.cancelSelectionTick` + `requestCancelSelection()` 分层治理
- `sceneStore.isSelectionDragging` 镜像状态
- `editorStore.activeTool === 'region-select'` + ESC 双档语义（位于 SplatStudio.vue）
- viewer-sdk 侧 SelectionManager 的框选能力

### 相关项目约定
- **LL-004** (Pinia setup-store)：本次改动属于 store 增量新增 + 模板改动，规避 LL-04 中间态破碎问题应无风险
- **LL-007** (编辑器主役原则)：Toolbar 只承载一个按钮本就是违反主役/删减原则的遗留；本需求顺势清理；激活态按钮的"再次点击撤销"策略也遵循 LL-007 主役/就近原则

### 历史踩坑经验参考
- **EV-002** (模式分流的三组问题)：本次改动涉及工具切换 + 全局事件；需确保 `startCreateFloor/Prop` → region-select 工具激活后，原有的 SelectionManager 生命周期、ESC 监听、requestCancelSelection 都能正确挂接 `pendingCreateKind` 的清理，避免"入口被点但框选不生效"的分流遗漏。**Dialog 冲突决议（Q2）正是该经验的应用**。
- **EV-006** (键盘用 e.code)：本次改造删除 KeyB 快捷键但 ESC 处理仍保留，需检查 ESC handler 使用 `e.code === 'Escape'`（现有代码已符合）
- **EV-007** (模式分流必须检查全局事件管理器)：本次移除工具栏后，需确认没有其他 handler 会意外重新激活 region-select 工具
- **LL-005** (Vue3 async watch 时序)：Viewport 的 `pendingSelection` watch 新增分支时注意保持同步写入顺序（`commitPending* → clear pendingCreateKind`），避免下一帧状态错乱

## 10. 影响范围变化（CLARIFY 后）

| 文件 | 原计划修改 | CLARIFY 新增 |
|------|-----------|-------------|
| `HierarchyPanel.vue` | 4 处按钮 @click 改走新 action | + `:disabled` 绑定 + `:title` tooltip + 激活态样式 + 再次点击撤销 |
| `stores/scene.ts` | 新增 `pendingCreateKind` + `startCreateFloor/Prop`；`requestCancelSelection` 补清理 | + store action 内部守护 (sdkSceneUrl 检查) |
| `SplatStudio.vue` | 移除 Toolbar import/渲染 + 移除 KeyB 快捷键 | + Dialog 打开前清理 pendingCreateKind helper |
| `Viewport.vue` | `pendingSelection` watch 分支处理 pendingCreateKind | （无新增） |
| `InspectorPanel.vue` | 移除标注按钮区 | （无新增） |
| `stores/panels.ts` | 移除 `visibility.toolbar` | （无新增） |
| `MenuBar.vue` | 可能修改（如有工具栏菜单项） | （无新增） |
| `components/layout/StatusBar.vue` | — | **新增可选**：若存在自由文本槽则显示创建意图提示 |

## 11. CLARIFY 阶段决议索引

| ID | 主题 | 优先级 | 决议要点 | 关联位置 |
|----|-----|-------|---------|---------|
| CLARIFY-Q1 | 场景未加载禁用态 | P1 | 4 处入口按钮 `:disabled = !sdkSceneUrl` + tooltip + store 守护 | §3.1 |
| CLARIFY-Q2 | Dialog 冲突处理 | P2 | Dialog 打开前清理 pendingCreateKind + 回到 select 工具；关闭不恢复 | §3.5 / §10 |
| CLARIFY-Q3 | 激活态按钮 UI | P1 | bg-accent/20 + 文字改写 + pulse 点 + **再次点击 = 撤销**；不新增取消链接 | §3.6 |
| CLARIFY-Q4 | 提示文字位置 | P1 | 仅 StatusBar（可选）+ 按钮激活态 + 光标；不新增 Banner/Toast | §3.6 |
