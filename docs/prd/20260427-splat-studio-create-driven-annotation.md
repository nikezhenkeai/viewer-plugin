---
req_id: 20260427-创建驱动标注
title: splat-studio 标注交互改版 — 从「选后标注」到「创建驱动」
priority: P1
created_at: 2026-04-27T11:35:00+08:00
keywords: [splat-studio, region-select, 标注, Floor, Prop, HierarchyPanel, Toolbar, 交互改版, 框选, pendingSelection]
related_archives: [20260422-splat-studio-scene-config-editor]
---

# splat-studio 标注交互改版 — 从「选后标注」到「创建驱动」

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

### 3.6 F-6：视觉反馈（轻量）

**描述**：进入"创建意图"态时给用户明确的视觉暗示。

**优先级**：P2

**验收标准 [AI 推断，可在实施时微调]**：
- [ ] Viewport 光标样式复用现有 region-select 十字样式（无需新增）
- [ ] StatusBar 或 Viewport 顶部显示一条细提示："正在新增地面 / 对象，请在场景中框选一块区域（ESC 取消）"
- [ ] 对应的 HierarchyPanel 入口按钮在 `pendingCreateKind` 非空时显示激活态（高亮），提示用户当前创建意图归属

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

- [ ] 暂无 — Q1/Q2/Q3 已在 v2 决议：移除 KeyB 快捷键 + 入口唯一收敛 + 意图覆盖允许

## 8. 验收总流程（端到端）

1. 启动 splat-studio，加载一个场景
2. **看不到底部工具栏**（Toolbar.vue 已删），**按 B 键无任何反应**（KeyB 快捷键已移除）
3. HierarchyPanel → Floor 分组空态 → 点「新增第一个地面」
4. Viewport 光标变十字；StatusBar 或顶部出现"正在新增地面…"提示；HierarchyPanel 上对应按钮显示激活态
5. 在 Viewport 里拖拽一块矩形区域
6. 松开鼠标 → 立刻：（a）一条 Floor 记录出现在 HierarchyPanel Floor 分组中（b）该记录被选中（c）InspectorPanel 展开并显示其 bounds/position/dimensions；**InspectorPanel 内无「标注为 Floor/Prop」按钮**
7. 在 Inspector 里微调数值 ✅ 编辑流程完成
8. 重复 3-7 但点「+新增对象」/「新增第一个对象」→ Prop 分支走通
9. 在步骤 4 后按 ESC → 恢复 select 工具、无记录创建、无报错、`pendingCreateKind` 清零
10. **意图覆盖**：步骤 4 后再点「+新增对象」→ 激活态迁移到 Prop 入口，`pendingCreateKind` 从 'floor' 变为 'prop'，之后框选创建出来的是 Prop 记录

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
- **LL-007** (编辑器主役原则)：Toolbar 只承载一个按钮本就是违反主役/删减原则的遗留；本需求顺势清理

### 历史踩坑经验参考
- **EV-002** (模式分流的三组问题)：本次改动涉及工具切换 + 全局事件；需确保 `startCreateFloor/Prop` → region-select 工具激活后，原有的 SelectionManager 生命周期、ESC 监听、requestCancelSelection 都能正确挂接 `pendingCreateKind` 的清理，避免"入口被点但框选不生效"的分流遗漏
- **LL-005** (Vue3 async watch 时序)：Viewport 的 `pendingSelection` watch 新增分支时注意保持同步写入顺序（`commitPending* → clear pendingCreateKind`），避免下一帧状态错乱
