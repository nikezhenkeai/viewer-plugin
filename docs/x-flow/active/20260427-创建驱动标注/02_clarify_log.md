# 需求澄清记录 — 20260427-创建驱动标注

## 审阅摘要

- **PRD 总体评估**: 高（prd-creator 已做过充分澄清，本阶段只补边界场景）
- **待澄清项**: 4 个（P0: 0, P1: 3, P2: 1）
- **已澄清**: 4 个
- **总轮次**: 1

---

## 轮次 1 (2026-04-27 14:00)

### 问题 1: [P1] 场景未加载状态下的入口行为

- **PRD 位置**: §3.1 F-1 / §5 约束
- **问题**: `sceneStore.sdkSceneUrl === null` 时点击 HierarchyPanel 4 处"+新增"按钮的行为？
- **用户回答**: 禁用4处入口按钮(灰态不可点击)，hover显示'请先加载场景'tooltip
- **✅ 澄清结论**:
  - HierarchyPanel 所有 4 处"+新增"入口按钮 `:disabled` 绑定 `!sceneStore.sdkSceneUrl`
  - 禁用态样式：透明度 40% + `cursor: not-allowed` + 保持原配色轮廓
  - `:title` 属性 = `'请先加载场景'` 提供原生 tooltip
  - Floor/Prop 空态大 CTA 同样禁用
  - `startCreateFloor()` / `startCreateProp()` store action 内部做守护：若 `sdkSceneUrl === null` 直接 return（防御性编程，避免任何路径绕过）

---

### 问题 2: [P2] 创建意图与 Dialog 的冲突处理

- **PRD 位置**: §3.5 F-5
- **问题**: `pendingCreateKind !== null` 时用户打开 Dialog（如 OpenSceneUrlDialog/ExportErrorDialog），意图如何处理？
- **用户回答**: 按合理默认实现
- **✅ 澄清结论（合理默认）**:
  - **场景分析**：Dialog 打开意味着用户意图转移；若保留 pendingCreateKind，Dialog 关闭后用户可能已经忘记正在创建
  - **决议**：采用"安全优先"策略
    - Dialog 打开（任一）时，若 `pendingCreateKind !== null` → 调 `sceneStore.requestCancelSelection()` + 清空 `pendingCreateKind` + `editorStore.setTool('select')`
    - 实现位置：`SplatStudio.vue` 在切换 `showOpenDialog` / `showExportErrorDialog` 为 `true` 之前先清理
    - Dialog 关闭时不做任何恢复动作（用户若想继续创建需重新点击入口）
  - **理由**：符合 EV-002 的模式分流三组问题治理思路；避免 pendingCreateKind 在 Dialog 关闭后与 active tool 不同步的状态腐化

---

### 问题 3: [P1] HierarchyPanel 按钮激活态 UI

- **PRD 位置**: §3.6 F-6
- **问题**: 正在等待用户框选时，对应入口按钮的视觉表达？
- **用户回答**: 按合理默认实现
- **✅ 澄清结论（合理默认 + LL-007 主役/删减原则）**:
  - **Floor/Prop 标题行「+新增」小按钮（激活态）**：
    - 底色改为 `bg-accent/20`（类比现有选中项样式）
    - 文字改为 `"框选中… (ESC)"` + 字号保持不变
    - 图标前加上一个 pulse 的小圆点 `<span class="animate-pulse w-1.5 h-1.5 rounded-full bg-accent">`
    - 保持按钮**可点击**：再次点击 = 调用 `requestCancelSelection()` 取消当前创建意图（提供就近撤销入口，符合 LL-007 主役/就近原则）
  - **Floor/Prop 空态大 CTA（激活态）**：
    - 底色从 `bg-type-{kind}/15` 改为 `bg-type-{kind}/30`
    - 文字改为 `"框选中… 请在 Viewport 中拖拽选区"`
    - 再次点击 = 取消意图
  - **仅一处按钮展示激活态**：由 `pendingCreateKind` 的值决定是 Floor 还是 Prop 的按钮激活，不会同时激活
  - **不引入「取消」次级小链接**：避免增加视觉复杂度（LL-007 删减原则）；再次点击主按钮本身就是取消

---

### 问题 4: [P1] 提示文字位置

- **PRD 位置**: §3.6 F-6
- **问题**: "正在新增地面/对象，ESC 取消" 提示文字显示在哪？
- **用户回答**: 按合理默认实现
- **✅ 澄清结论（合理默认）**:
  - **不新增独立的 Banner 或 Toast**（LL-007 删减原则）
  - **复合视觉信号**已足够：
    1. Viewport 光标为十字（SDK SelectionManager 已有）
    2. HierarchyPanel 对应按钮显示激活态 "框选中…（见问题 3）"
    3. StatusBar 左侧追加一条简短提示文字（如存在合适位置，否则跳过）
  - **StatusBar 提示具体实现**：
    - 检查现有 StatusBar.vue，若有自由文本槽 → 在激活态时显示 `"正在新增地面 · ESC 取消"` / `"正在新增对象 · ESC 取消"`
    - 若 StatusBar 无合适槽位 → 跳过 StatusBar 提示，仅依赖信号 1+2
  - **不阻塞 Viewport**：不在 Viewport 上叠加覆盖层/Banner，避免遮挡用户框选目标

---

## 澄清产出汇总

本轮澄清为 PRD 新增/锁定的实施决议：

1. **禁用态约束**（Q1）：4 处入口按钮绑定 `:disabled = !sdkSceneUrl`；store action 内部守护
2. **Dialog 安全优先**（Q2）：Dialog 打开前清理 pendingCreateKind + 回到 select 工具
3. **激活态就近撤销**（Q3）：激活态按钮再次点击 = 取消意图；不新增"取消"次级链接
4. **轻量提示策略**（Q4）：不引入新 UI 元素；复用光标+按钮激活态两个信号；StatusBar 提示为可选增强
