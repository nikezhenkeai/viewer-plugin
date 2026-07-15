---
req_id: 20260506-splat-studio-transform-modes
title: splat-studio 三模式变换控制器（平移 / 旋转 / 缩放）
priority: P0
created_at: 2026-05-06T11:05:00+08:00
updated_at: 2026-05-06T12:30:00+08:00
refined_at: 2026-05-06T12:30:00+08:00
keywords:
  - splat-studio
  - TransformControls
  - 变换模式
  - 平移
  - 旋转
  - 缩放
  - 工具栏
  - 快捷键
  - Blender风格
  - 轴向锁定
  - 坐标系切换
  - 物理键位互斥
  - scene-config
  - dimensions
related_archives:
  - 20260422-创造模式
  - 20260422-creative-camera-scene-loading
  - 20260422-splat-studio-scene-config-editor
clarify_rounds: 1
clarify_log: 02_clarify_log.md
---

# splat-studio 三模式变换控制器（平移 / 旋转 / 缩放）— 精化版

> 本文件是 `01_init_prd.md` 合并 `02_clarify_log.md` 澄清结论后的**最终技术真源**。
> 带 **[澄清]** 标注的为本轮新增/修订内容。

## 1. 背景与目标

### 1.1 背景

splat-studio 是 viewer-plugin 中基于 Vue3 + Three.js 的 H5 场景编辑器。当前已落地选择系统与变换代理（`useTransformProxy.ts`，基于 three.js r169+ `TransformControls.getHelper()` 接入），但**线框 Gizmo 控制器仅暴露平移（translate）一种模式**，无法满足对 prop / floor 等可选中对象进行旋转和缩放编辑的需求。

> **关键背景（v1.1 修订）**：splat-studio 编辑器**始终运行在 ViewerSDK 创造模式（Creative Mode）之上**，FlyCameraController 全程激活，`KeyW/A/S/D/Q/E/Shift` 物理键位被 SDK 占用。因此三模式快捷键设计采用「**物理键位互斥避让**」策略，而非"作用域门禁"。

### 1.2 目标

为 splat-studio 编辑器的变换控制器新增 **旋转（rotate）** 与 **缩放（scale）** 两种模式，与既有的平移模式形成完整的三模式编辑能力，并通过：

- **顶部工具栏（Toolbar.vue）** 的图标按钮可视化切换
- **键盘快捷键（Blender 风格修正版 G/R/T）** 快速切换
- **轴向锁定**（X/Y/Z 单轴约束）—— **[澄清 Q1] 真实约束（非仅 UI）**
- **坐标系切换**（local / world，使用反引号 `` ` `` 切换）

为编辑器使用者提供与主流 DCC 工具（Blender / Maya / Unity）对齐的标准编辑体验。

### 1.3 用户角色

splat-studio 编辑器的内部使用者（场景搭建 / QA / 内容运营），具备基本的 3D 编辑器操作经验。

---

## 2. 功能需求

### 2.1 模式切换（核心）

- **描述**：在编辑器中可任意切换 `translate / rotate / scale` 三种变换模式，切换后选中对象的 Gizmo 渲染立即更新为对应模式（箭头 / 圆环 / 立方体）。
- **用户故事**：作为编辑器使用者，我希望按 `G/R/T` 即可快速切换变换模式（参照 Blender G/R/S 习惯，因 `S` 被 SDK 飞行相机占用，缩放改用 `T` = Transform-scale）。
- **优先级**：P0
- **验收标准**：
  - [ ] Toolbar 上展示三个图标按钮（平移 / 旋转 / 缩放），当前激活模式高亮显示
  - [ ] 点击工具栏按钮可切换模式，TransformControls 的 mode 属性同步更新
  - [ ] 键盘按下 `G` → translate，`R` → rotate，`T` → scale，立即生效
  - [ ] 按下 `S` 时**不得**触发缩放模式切换（该键被 FlyCamera 占用为后退）
  - [ ] 切换模式时若已有选中对象，Gizmo 形态平滑切换不丢失选中状态
  - [ ] 模式状态持久化到 editor store（`editor.transformMode`），会话内保留，不跨刷新

### 2.2 轴向锁定（单轴约束）— [澄清 Q1 修订]

- **描述**：在任意模式下按下 `X` / `Y` / `Z` 键可将变换约束到单一轴向；再次按下相同键或按 `Esc` 解除锁定。
- **用户故事**：作为编辑器使用者，我希望在拖动 Gizmo 时按 `X` 键将操作锁定到 X 轴，以便精确编辑某一维度。
- **优先级**：P0

#### **[澄清 Q1] 轴锁作用时机：真实约束（非仅 UI 遮罩）**

锁定某轴时（如锁 Y），拖动/旋转/缩放产生的 delta 在**非锁定轴方向必须被丢弃**，而不仅是隐藏其他轴的 handle。

实现分两层：
1. **UI 层**：`tc.showX/showY/showZ` 控制 handle 显隐（three.js 原生已阻止非显示 handle 响应）
2. **约束层**：`useTransformProxy` 在 `objectChange` / `change` 回调中基于 `editor.axisLock` **过滤 delta**，确保即使来自未来扩展的其他输入源（数值面板等）也遵守锁

- **验收标准**：
  - [ ] 按下 `X/Y/Z` 后，TransformControls 仅显示对应轴向 handle，其他轴隐藏
  - [ ] **[澄清 Q1]** 拖动时仅锁定轴方向上的 delta 被提交到目标对象（非锁定轴的位移/旋转/缩放分量被丢弃）
  - [ ] Viewport Overlay + StatusBar 双通道显示锁定状态（详见 §2.6）
  - [ ] 再次按下相同键或按 `Esc` 恢复全轴显示
  - [ ] 切换变换模式（G/R/T）时自动清除轴锁定
  - [ ] `X/Y/Z` 三键不与 FlyCamera 的 `KeyW/A/S/D/Q/E` 重叠，无冲突 ✅

### 2.3 坐标系切换（local / world）

- **描述**：按 **`` ` ``（反引号 / Backquote）** 键在本地坐标系（local）和世界坐标系（world）之间切换，TransformControls.space 属性同步。
- **用户故事**：作为编辑器使用者，当对象本身有旋转时，我希望切换到 local space 沿对象自身轴向编辑。
- **优先级**：P0
- **验收标准**：
  - [ ] 按 `` ` ``（`e.code === 'Backquote'`）触发坐标系切换
  - [ ] 不再使用 `Tab` 作为坐标系切换键（`Tab` 在浏览器中常被用于焦点切换）
  - [ ] Toolbar 中展示 local/world 切换按钮（与三模式按钮在同组，按钮样式由 DESIGN Q5 决定）
  - [ ] TransformControls.space 与 store 中的 `transformSpace` 双向同步
  - [ ] 切换瞬间 Gizmo 朝向立即更新

### 2.4 工具栏 UI 集成 — [澄清 Q3 修订]

- **描述**：在 `Toolbar.vue` 中新增三模式切换按钮组 + 坐标系切换按钮。
- **优先级**：P0

#### **[澄清 Q3] 按钮位置：由 DESIGN_EXPLORE 阶段自决**

用户授权 AI 在 DESIGN_EXPLORE 阶段读 `Toolbar.vue` 现状后自主决策，流程：
1. 读取 Toolbar.vue 既有按钮分组/顺序/间距规范
2. 参考 LL-007（UI 主役判断）选择视觉主役位置
3. 默认倾向 **"Blender/Unity 风格的左侧主工具区"**；若既有 Toolbar 已有强左锚定元素则折中
4. 方案在 `05_design_tech.md §UI 布局` 章节明确标注，用户在 DESIGN_GATE 阶段最终裁决

- **验收标准**：
  - [ ] 三个模式按钮以图标按钮组（icon button group）形式展示，单选互斥
  - [ ] 当前激活模式按钮使用主题色高亮（参考 LL-007 主役原则）
  - [ ] hover 时显示 tooltip，含模式名 + 快捷键提示（如 "平移 (G)" / "旋转 (R)" / "缩放 (T)"）
  - [ ] 坐标系按钮独立分组，按钮样式（文字/图标）跟随既有 Toolbar 风格（P2 自决 Q5）
  - [ ] 所有按钮必须可点击且有真实功能，禁止 false affordance（参考 EV-014）
  - [ ] **[澄清 Q3]** 最终布局方案在 DESIGN_GATE 由用户裁决

### 2.5 快捷键全局监听

- **描述**：在 splat-studio 页面级注册键盘事件，使用 `e.code` 而非 `e.key`（参考 EV-006），并在以下场景**透传不消费**：
  - 焦点位于 input/textarea/contenteditable 元素时
  - 任意修饰键（ctrlKey / metaKey / altKey）按下时
- **关键设计**：本需求快捷键集合 `{KeyG, KeyR, KeyT, KeyX, KeyY, KeyZ, Backquote, Escape}` 与 SDK FlyCamera 的 `TRACKED_KEYS = {KeyW, KeyA, KeyS, KeyD, KeyQ, KeyE, ShiftLeft, ShiftRight}` **物理键位完全无交集**。
- **优先级**：P0
- **验收标准**：
  - [ ] 使用 `e.code === 'KeyG' / 'KeyR' / 'KeyT' / 'KeyX' / 'KeyY' / 'KeyZ' / 'Backquote' / 'Escape'`
  - [ ] 在 `<input>` 内输入"R"等字符不应触发模式切换
  - [ ] `Ctrl+S` / `Cmd+S`（保存）/ `Ctrl+R`（刷新）等：检测到 ctrlKey/metaKey/altKey 时直接 return
  - [ ] 按下 `T` 切换缩放模式时，FlyCamera **不应**有任何反应
  - [ ] 按下 `W/A/S/D` 时，三模式控制器**不应**有任何反应，FlyCamera 正常飞行
  - [ ] 同时按下（如先按 `R` 再按 `W`）：模式切换为 rotate，相机正常前进，互不阻塞

### 2.6 状态可视反馈 — [澄清 Q4 新增章节]

> 原 PRD §2.2 与 §6 开放问题 #3 合并澄清。

- **描述**：轴锁定、当前模式、当前坐标系通过**双通道反馈**向用户展示。
- **优先级**：P0

#### **[澄清 Q4] 双通道反馈方案**

| 通道 | 位置 | 内容 | 展示策略 |
|------|------|------|---------|
| **ViewportOverlay（瞬时）** | 视口内（建议顶部居中或左下角，由 DESIGN 确定） | Blender 风格短提示 `"G X"` / `"R Z"` / `"S Y"` | 轴锁定/模式切换时淡入，3s 后自动淡出 |
| **StatusBar（常驻）** | 编辑器底部状态栏（组件可能需新建） | 完整当前态 `"模式: 平移 \| 轴锁: X \| 坐标系: Local"` | 持续显示，与状态同步 |

- **验收标准**：
  - [ ] 按 `X/Y/Z` 时 ViewportOverlay 立即出现轴锁瞬时提示，3s 后淡出（或下次锁变化时被替换）
  - [ ] StatusBar 持续显示当前"模式 / 轴锁 / 坐标系"三元组，任一字段变化时同步更新
  - [ ] 两个 UI 组件均从 `editorStore` 读状态（单向数据流，不持有本地态）
  - [ ] **[澄清 Q4 实施前置]** DESIGN_EXPLORE 需先搜索 `StatusBar.vue` 是否已存在，决定新建 vs 扩展（可能影响工作量评估）

---

## 3. 非功能需求

- **性能**：模式切换响应延迟 < 16ms（一帧内完成）；切换时不应造成 Gizmo 重建（复用同一 TransformControls 实例，仅修改 `mode` / `space` / `showX/Y/Z` 属性）
- **兼容性**：仅运行在桌面端浏览器（Chrome/Edge）
- **可维护性**：快捷键映射表集中定义在 `splat-studio/constants/shortcuts.ts`，含 SDK 占用黑名单注释
- **i18n**：Toolbar 按钮文案与 tooltip 走现有 i18n 机制；否则使用中文文案

---

## 4. 约束与假设

### 4.1 技术约束

- 必须复用现有 `useTransformProxy.ts` 中的 TransformControls 单实例（参考 EV-011）
- 切换模式时必须保持 useTransformProxy 的对象绑定（attach 状态）不变
- **物理键位避让约束**：严禁使用 `KeyW/A/S/D/Q/E/ShiftLeft/ShiftRight`

### 4.2 业务假设 — [澄清 Q2 大幅修订]

#### **[澄清 Q2] 持久化基于既有 scene-config schema，无需扩展**

**关键认知修订**（用户纠正 AI 的假设）：
- `scene-config.ts` 中 rotation/scale 字段**已存在**，但语义与 Three.js 原生不同：
  - `rotation` 仅 `{ y: number }`（业务语义：物体仅绕 Y 轴旋转，因场景贴地）
  - "缩放"对应的是 `dimensions`（物体世界尺寸），**不是** Three.js 的相对 `scale`
    - `FloorConfigItem.dimensions`: `{ width, depth }`（2D，无 height）
    - `PropConfigItem.dimensions`: `{ x, y, z }`（3D）

**因此本期实现契约**：

| 模式 | 数据流向（拖动提交时） |
|------|----------------------|
| **translate** | `Object3D.position` → `scene-config.position: {x,y,z}` |
| **rotate** | **仅 y 轴**：`Object3D.rotation.y` → `normalizeRotationY(y)` → `scene-config.rotation.y`；**X/Z 轴锁不允许**（UI 禁用或抛弃 delta） |
| **scale** | `Object3D.scale` × `initialDimensions` → `scene-config.dimensions`；拖完立即 `Object3D.scale.set(1,1,1)` 避免双重缩放 |

**对象类型约束 vs 全局轴锁的优先级**：**对象类型约束 >> 全局轴锁**

| 对象类型 | rotate 可用轴 | scale 可用轴 |
|---------|--------------|--------------|
| **Floor** | 仅 Y（`rotation.y`） | 仅 X/Z（`dimensions.width/depth`），Y 轴锁或隐藏 |
| **Prop** | 仅 Y（`rotation.y`） | X/Y/Z（`dimensions.x/y/z`） |

对象类型约束由 `useTransformProxy` 在 attach 时根据选中对象类型配置 `tc.showX/showY/showZ` 的初始可见性，全局轴锁仅能在类型允许的子集内进一步收窄。

### 4.3 已知冲突与避让方案

| 冲突源 | 占用键位 | 避让方案 |
|-------|---------|---------|
| **SDK FlyCamera** | `W/A/S/D/Q/E/Shift` | 三模式改用 `G/R/T`；`S` 让位；锁轴用 `X/Y/Z`（不重叠） |
| **Ctrl+S 保存** / **Ctrl+R 刷新** | `Ctrl+S/R` | 监听器在任何修饰键按下时直接 return |
| **Tab 焦点切换** | `Tab` | 坐标系切换用 `` ` `` 反引号 |
| **input/textarea 文本输入** | 全部字母键 | 焦点判断后透传不消费 |

---

## 5. 影响范围 — [澄清综合修订]

### 5.1 涉及代码模块（splat-studio）

| 模块 | 文件 | 变更类型 | 澄清影响 |
|------|------|---------|---------|
| 工具栏 UI | `components/panels/Toolbar.vue` | 修改：新增模式按钮组 + 坐标系按钮 | Q3 位置待 DESIGN 定 |
| 编辑器状态 | `stores/editor.ts` | 修改：新增 `transformMode` / `transformSpace` / `axisLock` 字段 + actions | — |
| 场景写回 | `stores/scene.ts` | **[澄清 Q2]** 新增：rotate/scale 模式 drag 结束时同步 `rotation.y` / `dimensions` | Q2 新增 |
| 变换代理 | `composables/useTransformProxy.ts` | 修改：监听 store 状态变化 + **[澄清 Q1] delta 过滤层** + **[澄清 Q2] scale→dimensions 映射层** + 按对象类型约束可用轴 | Q1+Q2 核心改动 |
| 快捷键映射 | `constants/shortcuts.ts`（新建） | 新建 | — |
| 全局快捷键监听 | `composables/useTransformShortcuts.ts`（新建） | 新建 | — |
| Viewport 浮层 | `components/viewport/ViewportOverlay.vue` | 修改：增加轴锁/模式瞬时提示（Blender 风格） | **[澄清 Q4]** |
| **状态栏** | `components/panels/StatusBar.vue`（**可能新建**） | **[澄清 Q4]** 新建或扩展，展示模式/轴锁/坐标系三元组常驻显示 | **[澄清 Q4]** |
| 主入口集成 | `SplatStudio.vue` | 修改：挂载 useTransformShortcuts + StatusBar 布局 | — |
| 单元测试 | `__tests__/useTransformProxy.spec.ts` 等 | **[澄清 Q2]** 新增：scale↔dimensions 往返一致性测试 | Q2 新增 |

### 5.2 不涉及

- viewer-sdk（SDK 已兼容）
- `types/scene-config.ts` 本身的 schema 定义（**仅沿用，不扩展**）
- 后端 / 数据库
- 其他子项目（mp / mini-plugin）

---

## 6. 开放问题 — [澄清后更新]

| # | 问题 | 澄清后状态 |
|---|------|----------|
| 1 | 旋转/缩放是否持久化 | ✅ **已解决** — 沿用既有 schema（rotation.y / dimensions） |
| 2 | 撤销/重做集成 | ⏸️ **延后** — 本期不实现，但 store actions 预留 history hook |
| 3 | 状态栏/Overlay 位置 | ✅ **已解决** — Q4 决策"双通道"（Overlay 瞬时 + StatusBar 常驻） |
| 4 | Toolbar 按钮位置 | 🔄 **DESIGN 决策** — Q3 授权 AI 在 DESIGN_EXPLORE 后给方案，DESIGN_GATE 确认 |
| 5 | 坐标系按钮文字 vs 图标 | 🔄 **P2 自决** — DESIGN 读 Toolbar 现状后决策 |
| 6 | hover tooltip 实现方案 | 🔄 **P2 自决** — 优先复用现有机制，无则用原生 `title` |

---

## 7. 知识库参考

### 7.1 相关历史需求

- **20260422-创造模式**：FlyCameraController TRACKED_KEYS 来源，物理键位避让依据
- **20260422-creative-camera-scene-loading**：`e.code vs e.key` 踩坑经验
- **20260422-splat-studio-scene-config-editor**：[澄清 Q2 新增] scene-config schema 真源（rotation.y / dimensions），DESIGN 阶段必读

### 7.2 相关项目约定

- **INIT-005**：H5 演示应用 Vue3+Vite+Pinia 技术栈
- **LL-007**：编辑器 UI/UX 主役原则 — 未激活=ghost / 激活=主色实底
- **LL-004**：editor store Pinia setup-style 扩展字段一次性写完

### 7.3 历史踩坑经验（IMPL 阶段必读）

- **EV-006**（高优先级）：键盘事件必须用 `e.code`
- **EV-011**（高优先级）：three r169+ TransformControls 必须 `scene.add(tc.getHelper())`，mode 写 tc 不写 helper
- **EV-012**（高优先级）：多通路数据契约语义一致性 — **[澄清 Q2] 强化**：scale ≠ dimensions，rotate.x/z 不落盘
- **EV-002**（高优先级）：模式分流覆盖加载/循环/监听；本需求为编译期隔离的最强形式
- **EV-014**（高优先级）：禁止 false affordance

---

## 8. 验收 Demo 路径 — [澄清补充]

1. 打开 splat-studio 编辑器，加载任意场景（含 prop + floor）
2. 点击选中一个 prop，确认默认进入 translate 模式
3. 按 `R` → Gizmo 切换为旋转圆环（**[澄清 Q2]** 仅 Y 轴可拖，X/Z 轴 handle 不可见或禁用态）
4. 按 `T` → Gizmo 切换为缩放立方体（Prop 三轴可用）
5. 选中一个 floor，按 `T` → **[澄清 Q2]** 仅 X/Z 轴可缩放（Y 轴 handle 不可见）
6. 按 `G` → 回到平移
7. **关键互斥验证**：按 `S` → 相机后退，Gizmo 不变；按 `W/A/D/Q/E` → 相机飞行，模式控制器无反应
8. **同时操作验证**：按 `R` 切到旋转后立即按住 `W` → 模式 rotate + 相机前进
9. **[澄清 Q1]** 在缩放模式下按 `Y` → 仅 Y 轴 handle 可见；拖 Y handle 时**非 Y 轴方向的 delta 为 0**（真实约束，非仅 UI）
10. **[澄清 Q4]** 按 Y 瞬间 ViewportOverlay 显示 `"S Y"`（3s 后淡出）；StatusBar 持续显示 `"模式: 缩放 | 轴锁: Y | 坐标系: World"`
11. 按 `Esc` → 全轴恢复（类型允许范围内），Overlay 提示消失
12. 按 `` ` `` → 坐标系切换为 local，Toolbar 按钮 + StatusBar 同步更新
13. 在 input 输入框中输入 "R" / "T" / "G" 字符 → 不应触发模式切换
14. 按 `Ctrl+S` → 浏览器保存对话框正常触发，不应切换模式
15. 点击 Toolbar 三个按钮 → 三模式可视化切换正常
16. 任何按钮 hover → tooltip 显示模式名 + 快捷键
17. **[澄清 Q2] 持久化验证**：拖动 rotate 后保存场景 → 重开场景 → `rotation.y` 保留；拖动 scale 后保存 → `dimensions` 保留、`Object3D.scale` 为 1

---

## 📊 精化后 PRD 质量评估

| 检查项 | 状态 |
|--------|------|
| 功能点验收标准覆盖率 | 6/6 ✅（新增 §2.6 状态反馈） |
| AI 推断项数 | 0（用户纠正 scene-config schema 后完全基于事实） |
| 开放问题数 | 6 项（已解决 3，延后 1，DESIGN 决策 2） |
| 知识库关联 | 8 条相关记忆/历史 + 1 条进化信号登记 |
| 物理键位冲突分析 | ✅ 完整覆盖 |
| **[澄清]** schema 事实核对 | ✅ 已读 `types/scene-config.ts` 验证 |

---

## 📝 澄清变更摘要

| 澄清项 | 修订位置 | 变更类型 |
|--------|---------|---------|
| Q1 轴锁真实约束 | §2.2 新增"作用时机"小节、验收 #2 | **新增约束** |
| Q2 持久化 schema | §4.2 大幅重写、§5.1 新增 scene.ts + test、§8 新增验收 #17 | **核心修订**（AI 认知偏差纠正） |
| Q3 Toolbar 位置 | §2.4 新增"DESIGN 自决"小节、§6 问题 #4 | **流程委托** |
| Q4 双通道反馈 | §2.6 **新章节**、§5.1 新增 StatusBar、§8 新增验收 #10 | **新增功能点** |
| P2 Q5/Q6 | §6 问题 #5/#6 标注 DESIGN 自决 | **流程委托** |

变更共 **5 处**章节实质修订 + **1 个新功能点**（§2.6）+ **2 个新增文件改动**（`stores/scene.ts` 映射 + `StatusBar.vue`）。
