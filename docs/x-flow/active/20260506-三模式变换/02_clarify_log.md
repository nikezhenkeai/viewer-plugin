# 需求澄清日志 — splat-studio 三模式变换控制器

- **需求 ID**: `20260506-三模式变换`
- **PRD 来源**: `docs/prd/20260506-splat-studio-transform-modes.md` (v1.1)
- **澄清轮次**: 1 / 3
- **澄清时间**: 2026-05-06 12:25 +08:00
- **澄清者**: 用户（产品负责人）+ AI 资深需求分析师

---

## 轮 1 澄清结果

### Q1 [P0] 轴锁定的"作用时机"（UI 遮罩 vs 真实约束）

- **原始问题**: PRD §2.2 只描述 handle 显示，未说明拖动中轴锁是否真实约束输入。
- **候选方案**: A. 纯 UI 遮罩 / B. 真实约束 / C. three.js 原生折中
- **用户选择**: **B. 真实约束**
- **✅ 澄清结论**:
  > **轴锁定必须真实约束输入**。锁定某轴时（如锁 Y），拖动/旋转/缩放产生的 delta 在**非锁定轴方向**被丢弃。
  > 实现上 TransformControls 自身通过 `showX/showY/showZ=false` 已能阻止 handle 响应，但需在 `useTransformProxy` 变换提交层**再加一道过滤**，确保无论来自 gizmo 还是其他输入（未来可能扩展数值面板）的 delta 都遵守锁。
- **对设计的影响**:
  - `editor.ts` 的 `axisLock: 'x' | 'y' | 'z' | null` 既是 UI 状态也是**业务约束**
  - `useTransformProxy` 需在 `dragging-changed` / `objectChange` 回调中基于 `axisLock` 过滤位移/旋转/缩放分量
  - 与 Q2 的 dimensions 映射需要配合（锁轴时只允许对应轴的 dimension 变化）

---

### Q2 [P0] 旋转/缩放持久化 schema

- **原始问题**: PRD §6 开放问题 #1 — 本期是否扩展 scene-config schema？
- **候选方案**: A. 仅运行时 / B. 扩展 schema / C. A + 延后 B
- **用户选择**: **A（基于已有 schema）** + 重要纠正
- **🔑 用户纠正（关键信号 → 进化记忆候选）**:
  > **scene-config schema 中 rotation/scale 已存在**：
  > - `rotation` 仅 `{ y: number }`（业务语义：物体仅绕 Y 轴旋转，因贴地场景）
  > - "缩放"对应的是 `dimensions`（物体世界尺寸），**不是** Three.js 的相对 scale
  >   - `FloorConfigItem.dimensions`: `{ width, depth }`（2D，无 height）
  >   - `PropConfigItem.dimensions`: `{ x, y, z }`（3D）
- **✅ 澄清结论**:
  > **持久化基于既有 schema，无需扩展**：
  > 1. **旋转模式**：仅作用于 Y 轴；X/Z 轴锁定在 UI 上表现为"禁用 / 灰态"，不允许选中
  >    - 落盘时写 `rotation.y`（经 `normalizeRotationY()` 归一化到 `[0, 360)`）
  > 2. **缩放模式**：将 TransformControls 的 `Object3D.scale` 变化**映射到 `dimensions`**
  >    - 每一帧 dragging 时：`newDimensions = initialDimensions × currentScale`，然后 `Object3D.scale` 立即重置为 1（或每次拖完写回后重置），避免双重缩放
  >    - Floor 模式下**仅允许 X/Z 轴缩放**（因 `dimensions = {width, depth}`，无 height）；Y 轴在 Floor 上应锁/隐藏
  >    - Prop 模式下三轴皆可缩放
  > 3. **保存格式**：完全沿用现有 `scene-config.json` schema，不引入新字段
- **对设计的影响**:
  - **核心风险**: TransformControls 的 `scale` 模式暴露的是**相对倍率**，需要"scale → dimensions"映射层（设计为独立 adapter）
  - `useTransformProxy` 需根据目标对象类型（Floor vs Prop）**约束可用轴**
  - Y 轴锁在 Floor 对象上的语义：Floor 的"旋转只 y 轴"+"缩放只 x/z 轴"与全局轴锁协同，需要明确**对象类型约束优先级 > 全局轴锁**
  - 单元测试必须覆盖"scale → dimensions" 往返一致性（避免浮点累积误差）

---

### Q3 [P1] 工具栏按钮组插入位置

- **原始问题**: 三模式按钮组插入 Toolbar 的哪个位置
- **候选方案**: A. 最左 / B. 居中 / C. 最右 / D. 由 DESIGN 决定
- **用户选择**: **D. 由 DESIGN 阶段读 Toolbar.vue 现状后自行决定，在 `05_design_tech.md` 中给出具体方案**
- **✅ 澄清结论**:
  > DESIGN_EXPLORE 阶段必须：
  > 1. 读 `Toolbar.vue` 现状，梳理既有按钮分组/顺序/间距规范
  > 2. 参考 LL-007（UI 主役判断）选择视觉主役位置
  > 3. 默认倾向 "Blender/Unity 风格的左侧主工具区"，若 Toolbar 已有强左锚定元素则折中
  > 4. 方案在 `05_design_tech.md §UI 布局` 章节明确标注，用户在 DESIGN_GATE 阶段最终裁决
- **对设计的影响**: DESIGN 阶段加一个小调研任务；不影响技术架构

---

### Q4 [P1] 轴锁定可视反馈位置

- **原始问题**: StatusBar vs ViewportOverlay
- **候选方案**: A. ViewportOverlay / B. StatusBar / C. 两处都显示
- **用户选择**: **C. 两处都显示**
- **✅ 澄清结论**:
  > **双通道反馈**：
  > 1. **ViewportOverlay（瞬时）**: 轴锁定时在视口内（建议顶部居中或左下）显示 Blender 风格短提示如 `"G X"` / `"R Z"` / `"S Y"`，淡入淡出，3s 后自动淡出
  > 2. **StatusBar（常驻）**: 状态栏显示完整当前态 `"模式: 平移 | 轴锁: X | 坐标系: Local"`，与操作同步
  > 3. StatusBar 若代码库中不存在，本期**新建一个**作为 splat-studio 的底部状态栏组件（独立于面板系统）；若已存在则扩展
- **对设计的影响**:
  - DESIGN 阶段需先搜索 `StatusBar.vue` 是否存在，决定"新建 vs 扩展"
  - 两个 UI 组件都从 `editorStore` 读状态（`mode` / `axisLock` / `coordinateSpace`），单向数据流
  - 工作量增加：新增 StatusBar 组件 + 扩展 ViewportOverlay 的瞬时提示区

---

## P2 自动决策项（无需对话）

以下两项将由 DESIGN_EXPLORE 阶段读取代码后自行决策，并在 `05_design_tech.md` 中列明选择：

| 编号 | 议题 | 决策依据 |
|------|------|---------|
| Q5 | Toolbar 坐标系切换按钮的文字 vs 图标形态 | 跟随 Toolbar 既有按钮风格（若都是图标 → 图标+tooltip；若有文字 → 文字） |
| Q6 | hover tooltip 实现方案 | 优先复用既有 Toolbar 按钮的 tooltip 机制；若无则使用原生 `title` 属性（低成本，无新依赖） |

---

## 开放问题（流转到下一阶段）

无 — 所有 P0/P1 问题均已明确。

---

## 📌 进化候选信号（记忆系统自动监控捕获）

### 信号 1: 用户纠正 — scene-config schema 认知偏差

- **触发**: user-correction
- **日期**: 2026-05-06
- **优先级**: high
- **原始认知**: AI 假设 scene-config 未包含 rotation/scale 字段，需要本期扩展
- **正确认知**:
  > splat-studio 的 scene-config schema 中：
  > - `rotation` 业务语义是**仅 Y 轴旋转**（`{ y: number }`），因场景是贴地 + 绕 y 轴
  > - "缩放"在数据模型中**不是** `scale`，而是 `dimensions`（物体世界尺寸）
  >   - Floor: `{ width, depth }`（仅 XZ 平面尺寸，无高度）
  >   - Prop: `{ x, y, z }`（3D 尺寸）
- **原因**: AI 未先阅读 `types/scene-config.ts` 就进行假设；应先验证再提问
- **适用场景**: 涉及 splat-studio 场景变换/保存相关的所有后续设计
- **应用动作**: 已在本轮澄清结论中体现；将在 Phase 15 归档时沉淀到 `long-term/project-conventions.md`
