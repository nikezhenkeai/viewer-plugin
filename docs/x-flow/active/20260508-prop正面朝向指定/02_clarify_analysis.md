# Phase 03 — CLARIFY_ANALYZE 分析报告

> Agent: 02-clarify-agent | 生成时间: 2026-05-08T15:48:00+08:00
> 输入: `01_init_prd.md`
> 输出: 待澄清项列表（共 4 项 P0/P1，1 项 P2 可延后）

---

## 1. 审阅结论

PRD 整体清晰度 **高**：核心语义（正面=本地 +Z）、状态机、四面索引、快捷键、rotation.y 公式、范围外条款均给出明确定义和验收标准。

不需要澄清的部分（已穷举/已明确，逻辑可推断）：
- §1.4 核心语义
- §3.1 状态机转移图
- §3.2 默认面算法（已给完整伪代码）
- §3.3 4 个面索引枚举（0/1/2/3 对应 +Z/+X/-Z/-X）
- §3.4 快捷键映射（含右键、双击、ESC、空白处无操作）
- §3.5 rotation.y 公式（已对照代码确认 OBB.rotationY 是弧度，与公式一致）
- §3.7 状态清理触发条件
- §6.1 与 BoundsHighlightRenderer 的字段约束（明确引用 EV-009/010/013）
- §6.4 范围外条款

## 2. 待澄清项（按优先级）

### P0 — 阻断级

#### Q1 | facePicking 期间是否允许重新拖框？

**疑点**: §3.1 描述的状态机是 `region-select(committed) → facePicking → propCommitted`，但未定义在 facePicking 中再次按下鼠标左键并拖动会发生什么：
- 选项 A: 视为"切换面失败"（左键空白处=无操作，即使拖动也不生效）
- 选项 B: 视为"重新框选"（自动 ESC 当前 facePicking → 进入 region-select 拖框）
- 选项 C: 仅在拖动距离 > 阈值时才视为重新框选，否则按"切换面"处理

**影响**: 决定 face-picker 与 region-select 的事件优先级，以及是否需要保留 region-select 的 pointerdown 监听器。

#### Q2 | 默认面是否随相机视角动态跟随？

**疑点**: §3.2 默认面计算只描述"进入 facePicking 时计算"，但未说在 facePicking 期间用户旋转/平移相机时，是否：
- 选项 A: **锁定** — 进入瞬间计算一次后就固定，用户旋转视角默认面不变（点击切换才生效）
- 选项 B: **跟随** — 每次相机移动后重新选最朝向相机的面作为新默认面（除非用户已点击过）
- 选项 C: **跟随直到首次点击** — 进入时跟随相机直到用户首次点击/确认，之后固定

**影响**: 影响事件订阅复杂度（option B/C 需监听相机变化），以及 UX 心智模型。

### P1 — 重要

#### Q3 | 4 个面 mesh 的世界变换计算细节

**疑点**: §3.5 给出标量公式 `rotation.y = obbDeg + faceIndex*90`，但 §3.3 创建 4 个 PlaneGeometry mesh 时，每个面的 `position` / `quaternion` / `scale` 计算公式未在 PRD 中显式给出。这是几何常规但需要明确：
- 每个面 mesh 的 size 是 `(width, height)` 还是 `(depth, height)`（取决于 face 朝向 +Z/+X 哪一面）
- 每个面 mesh 在 OBB 本地坐标系下的 position 是 `(±halfX, centerY, 0)` 还是 `(0, centerY, ±halfZ)`，以及 X/Z 取舍要严格对应 faceIndex 0..3
- mesh 的 quaternion 是先 yaw rotationY 再施加面朝向，还是反之

**影响**: 索引错位会导致点击 +Z 面但高亮 +X 面（参考 EV-012 多通路一致性教训）。建议在技术设计阶段固化为一张表格。

#### Q4 | "用户切换工具"清理路径是否丢弃 pendingCreateKind？

**疑点**: §3.7 列出了 "用户切换工具" 作为清理触发，但 §3.4 ESC 路径明确说"保留 pendingCreateKind"以便用户重新拖框。两条路径的语义差异：
- ESC: 用户想"换个角度再选一次"，保留意图
- 切工具: 用户想"放弃创建，去做别的"，应该完全丢弃

PRD 没明说切工具是否丢弃 pendingCreateKind。期望：**切工具 = 完全放弃**（与 ESC 区分），但需用户确认。

**影响**: 决定 cancelFacePicking 是否需要参数 `keepPendingCreateKind: boolean`。

### P2 — 一般（可延后到 IMPL 阶段）

#### Q5 | facePicking 期间 OBB 线框颜色样式

**疑点**: §3.1 验收"OBB 线框保持显示"，但未指定是用拖框中的黄色，还是已 commit prop 的绿色，还是新增第三种颜色（如蓝色）以表达"待确认"语义。

**影响**: 仅视觉差异，不影响功能。可在 IMPL 阶段对照视觉效果决定，或采用与 §6.1 引用的 BoundsHighlightRenderer 现有方案。

---

## 3. 流转决策

| 优先级 | 数量 | 是否阻塞设计 |
|------|------|-----------|
| P0   | 2 (Q1, Q2) | ✅ 阻塞 — 必须澄清才能进入 DESIGN |
| P1   | 2 (Q3, Q4) | ⚠️ 影响实现细节，建议澄清 |
| P2   | 1 (Q5)     | ⏸️ 可延后到 IMPL |

→ 流转到 **Phase 04 CLARIFY_DIALOG**，与用户对话澄清 Q1-Q4。
