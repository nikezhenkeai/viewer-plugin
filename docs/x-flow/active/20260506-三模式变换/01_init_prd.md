---
req_id: 20260506-splat-studio-transform-modes
title: splat-studio 三模式变换控制器（平移 / 旋转 / 缩放）
priority: P0
created_at: 2026-05-06T11:05:00+08:00
updated_at: 2026-05-06T11:20:00+08:00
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
related_archives:
  - 20260427-selection-migration-to-h5
  - 20260422-creative-camera-scene-loading
---

# splat-studio 三模式变换控制器（平移 / 旋转 / 缩放）

## 1. 背景与目标

### 1.1 背景

splat-studio 是 viewer-plugin 中基于 Vue3 + Three.js 的 H5 场景编辑器。当前已落地选择系统与变换代理（`useTransformProxy.ts`，基于 three.js r169+ `TransformControls.getHelper()` 接入），但**线框 Gizmo 控制器仅暴露平移（translate）一种模式**，无法满足对 prop / region / floor 等可选中对象进行旋转和缩放编辑的需求。

> **关键背景（v1.1 修订）**：splat-studio 编辑器**始终运行在 ViewerSDK 创造模式（Creative Mode）之上**，FlyCameraController 全程激活，`KeyW/A/S/D/Q/E/Shift` 物理键位被 SDK 占用（参考 `fly-camera-controller.ts` v1.3.0 TRACKED_KEYS）。因此三模式快捷键设计采用「**物理键位互斥避让**」策略，而非「作用域门禁」。

### 1.2 目标

为 splat-studio 编辑器的变换控制器新增 **旋转（rotate）** 与 **缩放（scale）** 两种模式，与既有的平移模式形成完整的三模式编辑能力，并通过：

- **顶部工具栏（Toolbar.vue）** 的图标按钮可视化切换
- **键盘快捷键（Blender 风格修正版 G/R/T）** 快速切换
- **轴向锁定**（X/Y/Z 单轴约束）
- **坐标系切换**（local / world，使用反引号 `` ` `` 切换）

为编辑器使用者提供与主流 DCC 工具（Blender / Maya / Unity）对齐的标准编辑体验。

### 1.3 用户角色

splat-studio 编辑器的内部使用者（场景搭建 / QA / 内容运营），具备基本的 3D 编辑器操作经验。

## 2. 功能需求

### 2.1 模式切换（核心）

- **描述**：在编辑器中可任意切换 `translate / rotate / scale` 三种变换模式，切换后选中对象的 Gizmo 渲染立即更新为对应模式（箭头 / 圆环 / 立方体）。
- **用户故事**：作为编辑器使用者，我希望按 `G/R/T` 即可快速切换变换模式（参照 Blender G/R/S 习惯，因 `S` 被 SDK 飞行相机占用，缩放改用 `T` = Transform-scale），以便高效完成对象编辑。
- **优先级**：P0
- **验收标准**：
  - [ ] Toolbar 上展示三个图标按钮（平移 / 旋转 / 缩放），当前激活模式高亮显示
  - [ ] 点击工具栏按钮可切换模式，TransformControls 的 mode 属性同步更新
  - [ ] 键盘按下 `G` → translate，`R` → rotate，`T` → scale，立即生效
  - [ ] 按下 `S` 时**不得**触发缩放模式切换（该键被 FlyCamera 占用为后退）
  - [ ] 切换模式时若已有选中对象，Gizmo 形态平滑切换不丢失选中状态
  - [ ] 模式状态持久化到 editor store（`editor.transformMode`），刷新页面前保留当前会话内的最后选择（不要求跨刷新持久化）

### 2.2 轴向锁定（单轴约束）

- **描述**：在任意模式下按下 `X` / `Y` / `Z` 键可将变换约束到单一轴向；再次按下相同键或按 `Esc` 解除锁定。
- **用户故事**：作为编辑器使用者，我希望在拖动 Gizmo 时按 `X` 键将操作锁定到 X 轴，以便精确编辑某一维度。
- **优先级**：P0
- **验收标准**：
  - [ ] 按下 `X/Y/Z` 后，TransformControls 仅显示对应轴向 handle，其他轴隐藏
  - [ ] 状态栏（StatusBar）或 Viewport 浮层显示当前锁定轴提示（如 `🔒 X-Axis`）
  - [ ] 再次按下相同键或按 `Esc` 恢复全轴显示
  - [ ] 切换变换模式（G/R/T）时自动清除轴锁定
  - [ ] `X/Y/Z` 三键不与 FlyCamera 的 `KeyW/A/S/D/Q/E` 重叠，无冲突 ✅

### 2.3 坐标系切换（local / world）

- **描述**：按 **`` ` ``（反引号 / Backquote）** 键在本地坐标系（local）和世界坐标系（world）之间切换，TransformControls.space 属性同步。
- **用户故事**：作为编辑器使用者，当对象本身有旋转时，我希望切换到 local space 沿对象自身轴向编辑。
- **优先级**：P0
- **验收标准**：
  - [ ] 按 `` ` ``（`e.code === 'Backquote'`）触发坐标系切换
  - [ ] 不再使用 `Tab` 作为坐标系切换键（`Tab` 在浏览器中常被用于焦点切换，且未来可能需要做面板切换）
  - [ ] Toolbar 中展示一个 local/world 切换按钮（与三模式按钮在同组），按钮图标或文字反映当前态
  - [ ] TransformControls.space 与 store 中的 `transformSpace` 双向同步
  - [ ] 切换瞬间 Gizmo 朝向立即更新

### 2.4 工具栏 UI 集成

- **描述**：在 `Toolbar.vue` 中新增三模式切换按钮组 + 坐标系切换按钮，替换/扩展现有的工具栏布局。
- **优先级**：P0
- **验收标准**：
  - [ ] 三个模式按钮以图标按钮组（icon button group）形式展示，单选互斥
  - [ ] 当前激活模式按钮使用主题色高亮（参考 LL-007 主役原则）
  - [ ] hover 时显示 tooltip，含模式名 + 快捷键提示（如 "平移 (G)" / "旋转 (R)" / "缩放 (T)"）
  - [ ] 坐标系按钮独立分组，文字显示当前态（"World" / "Local"），tooltip 提示 "切换坐标系 (\`)"
  - [ ] 所有按钮必须可点击且有真实功能，禁止 false affordance（参考 EV-014）

### 2.5 快捷键全局监听

- **描述**：在 splat-studio 页面级注册键盘事件，使用 `e.code` 而非 `e.key`（参考 EV-006），并在以下场景**透传不消费**（即不调用 preventDefault、不切换模式，让 SDK / 浏览器正常处理）：
  - 焦点位于 input/textarea/contenteditable 元素时
  - 任意修饰键（ctrlKey / metaKey / altKey）按下时（避开 Ctrl+S 保存、Ctrl+R 刷新等系统快捷键）
- **关键设计**：本需求快捷键集合 `{KeyG, KeyR, KeyT, KeyX, KeyY, KeyZ, Backquote, Escape}` 与 SDK FlyCamera 的 `TRACKED_KEYS = {KeyW, KeyA, KeyS, KeyD, KeyQ, KeyE, ShiftLeft, ShiftRight}` **物理键位完全无交集**，两套监听器可同时存活、互不干扰。
- **优先级**：P0
- **验收标准**：
  - [ ] 使用 `e.code === 'KeyG' / 'KeyR' / 'KeyT' / 'KeyX' / 'KeyY' / 'KeyZ' / 'Backquote' / 'Escape'`
  - [ ] 在 `<input>` 内输入"R"等字符不应触发模式切换
  - [ ] `Ctrl+S` / `Cmd+S`（保存）/ `Ctrl+R`（刷新）等：检测到 ctrlKey/metaKey/altKey 时直接 return
  - [ ] 按下 `T` 切换缩放模式时，FlyCamera **不应**有任何反应（因 `KeyT` 不在 TRACKED_KEYS 中）
  - [ ] 按下 `W/A/S/D` 时，三模式控制器**不应**有任何反应，FlyCamera 正常飞行
  - [ ] 同时按下（如先按 `R` 再按 `W`）：模式切换为 rotate，相机正常前进，互不阻塞

## 3. 非功能需求

- **性能**：模式切换响应延迟 < 16ms（一帧内完成）；切换时不应造成 Gizmo 重建（复用同一 TransformControls 实例，仅修改 `mode` / `space` / `showX/Y/Z` 属性）
- **兼容性**：仅运行在桌面端浏览器（Chrome/Edge），暂不考虑触屏快捷键替代方案
- **可维护性**：快捷键映射表集中定义在常量文件（`splat-studio/constants/shortcuts.ts`），便于后续扩展；常量文件需同时声明"已被 SDK 占用、禁止使用"的物理键位黑名单（KeyW/A/S/D/Q/E/Shift），作为团队约定
- **i18n**：Toolbar 按钮文案与 tooltip 走现有 i18n 机制（如已存在），否则使用中文文案

## 4. 约束与假设

### 4.1 技术约束

- 必须复用现有 `useTransformProxy.ts` 中的 TransformControls 单实例，**禁止创建多个 TransformControls**（参考 EV-011：r169+ 必须 `scene.add(tc.getHelper())`）
- 切换模式时必须保持 useTransformProxy 的对象绑定（attach 状态）不变
- 如旋转/缩放变换需要写回的字段在 `scene-config.ts` 中尚未定义（如 `rotation` / `scale`），由 IMPL Agent 在设计阶段补齐数据契约（参考 EV-012：多通路数据契约必须语义一致）
- **物理键位避让约束**：splat-studio 全程运行于 SDK 创造模式之上，FlyCamera 始终激活并消费 `KeyW/A/S/D/Q/E/ShiftLeft/ShiftRight`；本需求与未来扩展的所有快捷键**严禁**使用上述键位

### 4.2 业务假设

- **作用对象范围**：与现有平移模式完全一致，**所有可选中对象**（prop / region / floor 等）均支持三模式
- 不需要按对象类型差异化禁用某模式（如 floor 也支持 Y 轴缩放、绕 Y 轴旋转）；如未来需要差异化，由 useTransformProxy 内的 selectionType 分支处理
- 不要求支持鼠标右键菜单触发模式切换（仅工具栏 + 快捷键两条路径）

### 4.3 已知冲突与避让方案

| 冲突源 | 占用键位 | 避让方案 |
|-------|---------|---------|
| **SDK FlyCamera**（创造模式飞行） | `W/A/S/D/Q/E/Shift` | 三模式快捷键改用 `G/R/T`，**`S` 让位给 SDK 后退**；锁轴使用 `X/Y/Z`（不重叠） |
| **Ctrl+S 保存** / **Ctrl+R 刷新** | `Ctrl+S/R` | 监听器在任何修饰键按下时直接 return |
| **Tab 焦点切换** | `Tab` | 坐标系切换改用 `` ` `` 反引号（Backquote） |
| **input/textarea 文本输入** | 全部字母键 | 焦点判断后透传不消费 |

## 5. 影响范围

### 5.1 涉及代码模块（splat-studio）

| 模块 | 文件 | 变更类型 |
|------|------|---------|
| 工具栏 UI | `components/panels/Toolbar.vue` | 修改：新增模式按钮组 + 坐标系按钮 |
| 编辑器状态 | `stores/editor.ts` | 修改：新增 `transformMode` / `transformSpace` / `axisLock` 字段 + actions |
| 变换代理 | `composables/useTransformProxy.ts` | 修改：监听 store 状态变化，同步 TransformControls 的 mode/space/showXYZ |
| 快捷键映射 | `constants/shortcuts.ts`（新建） | 新建：集中维护快捷键定义 + SDK 占用黑名单注释 |
| 全局快捷键监听 | `composables/useTransformShortcuts.ts`（新建） | 新建：注册 keydown 监听 + 焦点判断 + 修饰键过滤 |
| 状态浮层（可选） | `components/viewport/ViewportOverlay.vue` | 修改：增加轴锁定提示 |
| 主入口集成 | `SplatStudio.vue` | 修改：挂载 useTransformShortcuts |

### 5.2 不涉及

- viewer-sdk（无需 SDK 改动；SDK FlyCamera v1.3.0 的 TRACKED_KEYS 设计已天然兼容本需求）
- 后端 / 数据库
- 其他子项目（mp / mini-plugin）

## 6. 开放问题

- [ ] **数据持久化**：旋转/缩放变换值是否需要写回 scene-config（保存场景）？若需要，目标 schema 字段命名（`rotation: [x,y,z]` 用欧拉角还是四元数？`scale: [x,y,z]` 还是单 number）由 DESIGN Agent 在技术设计阶段确定
- [ ] **撤销/重做集成**：是否需要将三模式变换接入未来的 undo/redo 体系？本期可暂不实现，但 store actions 应预留 history hook
- [ ] **状态栏轴锁定提示** vs **Viewport 浮层提示** 的视觉位置由 IMPL_DESIGN Agent 确定；本 PRD 仅要求"必须有可见提示"

## 7. 知识库参考

> 以下信息来自项目知识库，DESIGN / IMPL 阶段务必加载。

### 7.1 相关历史需求

- **20260427-selection-migration-to-h5**：建立了选择系统与 useTransformProxy 基础设施，本需求在其基础上扩展
- **20260422-creative-camera-scene-loading**：创造模式 FlyCameraController 来源；其 v1.3.0 的 `TRACKED_KEYS` 白名单是本需求物理键位避让方案的依据

### 7.2 相关项目约定

- **INIT-005**：H5 演示应用 Vue3+Vite+Pinia 技术栈
- **LL-007**：编辑器 UI/UX 主役原则 — Toolbar 模式按钮的高亮态需符合"未激活=ghost / 激活=主色实底"

### 7.3 历史踩坑经验（IMPL 阶段必读）

- **EV-006**（高优先级）：键盘事件必须用 `e.code` 而非 `e.key`，避免 Shift 组合键大小写残留
- **EV-011**（高优先级）：three r169+ TransformControls 不再是 Object3D，必须 `scene.add(tc.getHelper())`，模式切换写 `tc.mode = 'rotate'` 不写在 helper 上
- **EV-012**（高优先级）：多通路数据契约一致性 — 旋转/缩放写回的字段在 useTransformProxy / Viewport / scene-config 必须语义对齐，可选字段+默认回退是隐式契约破裂源
- **EV-002**（高优先级）：模式分流必须覆盖加载阶段、每帧循环、全局监听三组问题；本需求采用「物理键位互斥避让」策略 —— 两套监听器消费**完全不重叠**的键集，无需运行时模式判断，是 EV-002 的最强形式（编译期/常量期隔离）
- **EV-014**（高优先级）：禁止 false affordance — 工具栏新增按钮必须接通真实功能，不允许 noop 占位
- **LL-004**：editor store 是 Pinia setup-style，扩展字段时一次性写完 return 对象，避免 Phase 09/10 拆分破坏

## 8. 验收 Demo 路径

> 提供给 QA / 用户的端到端验收脚本。

1. 打开 splat-studio 编辑器，加载任意场景（含 prop）
2. 点击选中一个 prop，确认默认进入 translate 模式（Gizmo 显示三轴箭头）
3. 按 `R` → Gizmo 切换为旋转圆环
4. 按 `T` → Gizmo 切换为缩放立方体
5. 按 `G` → 回到平移箭头
6. **关键互斥验证**：按 `S` → 相机后退，**Gizmo 不变**（仍为平移模式）；按 `W/A/D/Q/E` → 相机正常飞行，模式控制器无反应
7. **同时操作验证**：按 `R` 切到旋转后立即按住 `W` → 模式为 rotate，相机持续前进，互不干扰
8. 在缩放模式下按 `Y` → 仅 Y 轴 handle 可见，状态提示显示 `🔒 Y-Axis`
9. 按 `Esc` → 全轴恢复
10. 按 `` ` `` (反引号) → 坐标系切换为 local，Toolbar 按钮文字更新为 "Local"；再按一次 → 回到 World
11. 在 input 输入框中输入 "R" / "T" / "G" 字符 → 不应触发模式切换
12. 按 `Ctrl+S` → 浏览器保存对话框（或编辑器保存动作）正常触发，**不应**切换缩放模式（事实上 `T` 才是缩放，但需验证修饰键过滤）
13. 点击 Toolbar 三个按钮 → 三模式可视化切换正常
14. 任何按钮 hover → tooltip 显示模式名 + 快捷键（G/R/T/\`）

---

## 📊 PRD 质量评估

| 检查项 | 状态 |
|--------|------|
| 功能点验收标准覆盖率 | 5/5 ✅（每个功能点均有 ≥4 条验收标准） |
| AI 推断项数 | 0 个（关键决策均由用户确认） |
| 开放问题数 | 3 个（数据持久化 / undo/redo / 提示位置） |
| 知识库关联 | 8 条相关记忆/历史（EV-002/006/011/012/014, LL-004/007, INIT-005） |
| 业务关键维度 | 不适用（本需求非接口封装） |
| 物理键位冲突分析 | ✅ 完整覆盖，FlyCamera TRACKED_KEYS 已对照 |

---

## 相关历史（由飞轮自动注入 — Phase 02）

本需求与以下已归档需求存在关键词交集（≥2），作为领域知识基线参考：

| # | 归档 ID | 标题 | 关联点 |
|---|---------|------|--------|
| 1 | `20260422-创造模式` | SDK 创造模式（Creative Mode） | 本需求的键位避让策略直接源自该需求沉淀的 `FlyCamera TRACKED_KEYS + 模式分流`（EV-002） |
| 2 | `20260422-creative-camera-scene-loading` | 创造模式相机驱动场景动态加载 | 该需求踩过 `e.code vs e.key` 的坑；本需求所有键位监听必须沿用 `e.code`（KeyG/KeyR/KeyT）而非 `key` |

> 飞轮将在 DESIGN_EXPLORE 阶段读取这些归档的 `12_archive_summary.md §2 关键决策` 与 `§6 踩坑经验`，避免重复踩坑。

