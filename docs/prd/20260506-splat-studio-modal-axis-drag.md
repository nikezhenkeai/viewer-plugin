---
req_id: 20260506-splat-studio-modal-axis-drag
title: splat-studio 锁轴后屏幕拖拽（Modal Axis Drag）
priority: P1
created_at: 2026-05-06T16:55:00+08:00
updated_at: 2026-05-07T10:55:00+08:00
keywords:
  - splat-studio
  - TransformControls
  - 锁轴
  - axisLock
  - 屏幕拖拽
  - modal-transform
  - Blender风格
  - translate
  - scale
  - 投影数学
  - FlyCamera共存
  - 误触阈值
related_archives:
  - 20260506-splat-studio-transform-modes
  - 20260427-selection-migration-to-h5
  - 20260422-creative-camera-scene-loading
---

# splat-studio 锁轴后屏幕拖拽（Modal Axis Drag）

## 1. 背景与目标

### 1.1 背景

`20260506-splat-studio-transform-modes` 已经为 splat-studio 落地了三模式变换（translate / rotate / scale）+ 轴向锁定（X/Y/Z）+ 坐标系切换（local/world）的完整能力。当前锁轴后的交互链路是：

1. 用户按 `G X` → `editorStore.axisLock = 'X'`
2. `useTransformProxy.applyTransformMode` 将 TransformControls 设为 `showX = true, showY = false, showZ = false`
3. Gizmo 只剩一根 X 轴箭头
4. **用户必须用鼠标精确命中那根 ~2px 粗的箭头才能拖动**

**用户已经通过键盘明确表达了"我只想沿 X 轴操作"的意图**，但系统仍然要求"用鼠标在屏幕上精确瞄准那根细线"才能完成操作——**这里存在明显的交互冗余与期望落差**。

#### 1.1.1 痛点放大因素

| 因素 | 影响 |
|------|------|
| `TransformControls.setSize(0.75)`（`useTransformProxy.ts` L337） | Gizmo 比 three 默认值小 25% |
| FlyCamera 自由飞行 | 用户离物体远时 Gizmo 在屏幕上仅几个像素 |
| 锁轴后只剩 1 根线 | 屏幕可拾取热区从 ~30px²（3 轴 + 平面方块）骤降到 ~4px² |
| 移动端触控 | 手指在 4px 目标上做 tap 几乎不可能 |

#### 1.1.2 业界对照

本项目快捷键体系（G/R/T + X/Y/Z + ESC）抄自 Blender，但**只抄了"键位触发"没抄"模态响应"**：

| 软件 | 锁轴后行为 |
|------|-----------|
| **Blender** | `G X` 进入 modal transform，屏幕**任意位置**移动鼠标即沿 X 轴操作，左键确认 / ESC&右键取消 |
| **Maya** | `W` + 中键拖动 + `X/Y/Z` 约束 → 全屏幕响应 |
| **3ds Max** | 锁轴后整个视口都是该轴的"手柄" |

锁轴的语义是"限制自由度"——从 3DOF 变成 1DOF。**既然已经限制了自由度，操作门槛理应降低而非升高**，这是 EV-014「禁止 false affordance」精神的延伸：从"告知锁轴生效"升级到"让锁轴操作真正便捷"。

### 1.2 目标

在 `20260506-splat-studio-transform-modes` 已落地的锁轴基础上，新增「**锁轴后屏幕拖拽**」能力：

- 用户进入锁轴态（`axisLock !== null`）时，**鼠标在 Viewport 任意位置按下并拖拽**即可触发沿锁定轴的变换，无需精确命中 Gizmo 手柄
- 范围：**translate + scale 两种模式**（rotate 不在本期范围内，详见 §4.3）
- 与 SDK FlyCamera、Selection 框选、TransformControls 手柄拖拽**完全共存**，不破坏既有交互
- 提供 **ESC 取消 + 拖拽阈值防误触** 两层安全机制

### 1.3 用户角色

splat-studio 编辑器的内部使用者（场景搭建 / QA / 内容运营），具备 Blender / Maya 等主流 DCC 工具操作经验，期望 modal-transform 标准交互范式。

## 2. 功能需求

### 2.1 锁轴后屏幕拖拽（Translate）

- **描述**：在 translate 模式下，按下 `G X` / `G Y` / `G Z` 后，鼠标在 Viewport 内任意空白位置（非 Gizmo 手柄、非 Selection 框选区域）按下并拖拽，物体沿锁定轴位移；拖动距离与世界单位呈 **1:1 跟手**关系（屏幕上拖到哪、物体到哪，不引入"灵敏度"参数）。
- **用户故事**：作为编辑器使用者，我按 `G X` 后希望直接在屏幕上拖鼠标就能沿 X 轴推物体，而不是去瞄那根细细的红色箭头。
- **优先级**：P0
- **验收标准**：
  - [ ] 进入 `translate + axisLock=X` 状态后，在 Viewport **空白处**按下左键并拖拽，物体沿世界 X 轴位移
  - [ ] 同上，axisLock=Y / Z 时分别沿对应轴位移
  - [ ] 1:1 跟手：屏幕拖动 100px、相机视角下投影到 X 轴对应 5m 世界距离时，物体应位移 5m
  - [ ] 坐标系切换为 local 时，锁定轴方向使用 `proxyGroup.matrixWorld` 的对应列向量（物体本身有旋转时沿物体本地轴位移）
  - [ ] 锁定轴**与相机 forward 方向夹角过小**（abs(dot) > 0.95）时，给出 toast 提示"视角与锁定轴接近平行，请旋转视角"，并 clamp delta 防止暴冲
  - [ ] 拖拽期间复用 `useTransformProxy` 的 `onLiveTransform` 链路，BoundsHighlightRenderer 选中线框实时跟手
  - [ ] 拖拽结束（pointerup）触发 `commitProxyToStore`，scene store 中的 prop position 持久化更新

### 2.2 锁轴后屏幕拖拽（Scale）

- **描述**：在 scale 模式下，按下 `T X` / `T Y` / `T Z` 后，鼠标在 Viewport 任意空白位置按下并拖拽，物体沿锁定轴**乘性缩放**。语义采用 Blender 的「距离比」公式：鼠标离物体屏幕中心越远 → 越大，越近 → 越小。
- **用户故事**：作为编辑器使用者，我按 `T Y` 后希望屏幕拖鼠标就能直接放大/缩小物体的高度。
- **优先级**：P0
- **验收标准**：
  - [ ] 进入 `scale + axisLock=Y` 状态后，在 Viewport 空白处按下左键，鼠标向远离物体屏幕投影中心的方向移动 → 物体 Y 轴 scale 增大；向中心方向移动 → scale 减小
  - [ ] factor 计算公式：`distNow / distStart`，其中两者均为屏幕像素距离（鼠标当前位置 / 起始位置 到 `proxyGroup.position` 屏幕投影点的距离）
  - [ ] 锁定轴方向**永远使用 local 空间**（与 EV-011 / 三模式 PRD §4.1 一致：three r169 TransformControls 对 scale 强制 local）
  - [ ] factor 下限 clamp 到 `MIN_DIMENSION`（沿用 `sanitizeProxyTransform` 现有常量），避免过中心翻为负值导致镜像
  - [ ] 起始距离过小（distStart < 5px，鼠标几乎压在物体投影中心按下）时，退化为线性映射 `factor = 1 + |mouseDelta| / 100`，避免除零暴冲
  - [ ] 拖拽期间 sanitizeProxyTransform 与 onLiveTransform 链路复用，线框跟手
  - [ ] 拖拽结束触发 `commitProxyToStore`，scale 持久化

### 2.3 拖拽阈值与误触防护

- **描述**：用户在 Viewport 空白处按下鼠标可能只是想**点击取消选中**或**做其他工具操作**（如 region-select 框选起手），不一定是要拖拽。需要阈值判定。
- **优先级**：P0
- **验收标准**：
  - [ ] pointerdown → pointermove 累计位移 **< 3px** 时不进入 drag 态，不修改 proxyGroup
  - [ ] pointerdown → pointerup 累计位移 < 3px 时视为"点击"，不调用 `commitProxyToStore`，pointer 事件透传给下游（保留点击空白取消选中的可能性）
  - [ ] 进入 drag 态后才调用 `flyCameraController.setEnabled(false)`，确保短点击不打断飞行相机

### 2.4 ESC / 右键取消

- **描述**：拖拽过程中按 ESC 或按下鼠标右键，立即回滚 proxyGroup 到拖拽起始 snapshot，不 commit。
- **优先级**：P0
- **验收标准**：
  - [ ] 拖拽态下按 `Escape` → proxyGroup.position/scale 恢复到 snapshot 值，pointer 事件不再 commit，FlyCamera 恢复 enabled
  - [ ] 拖拽态下按下鼠标右键 → 同上语义（与 Blender 一致）
  - [ ] 取消后 `axisLock` 状态保持不变（用户可能想再次尝试），由 `Escape` 的轴锁清除逻辑由 `useTransformShortcuts` 单独处理（已在三模式 PRD 中验收）
  - [ ] 取消时 BoundsHighlightRenderer 同步回滚到 snapshot 形态

### 2.5 与 TransformControls 手柄拖拽的优先级

- **描述**：用户**精确点中 Gizmo 手柄**时仍走 TransformControls 原有逻辑（保留精确微调能力），点中**空白处**才触发本期新交互。
- **优先级**：P0
- **验收标准**：
  - [ ] 鼠标按下时若 TransformControls 内部 raycast 命中手柄并发出 `dragging-changed(true)` 事件，本期新逻辑**不接管**
  - [ ] 判定时机：pointerdown 后通过 `setTimeout(0)` 或 `requestAnimationFrame` 让 TC 的同步 raycast 先执行，再检查 `tc.dragging` 标志位
  - [ ] 手柄拖拽 vs 屏幕拖拽**互斥**，同一帧内只有一条链路修改 proxyGroup
  - [ ] 切换路径不影响 snapshot 机制：两条路径共享同一份 `captureSnapshot` 调用契约

### 2.6 视觉反馈（最小形态）

- **描述**：拖拽过程中给出"我正在沿 X 轴拖物体"的视觉反馈，避免用户操作时无感。
- **优先级**：P1
- **验收标准**：
  - [ ] 拖拽期间复用现有 `AxisLockToast` 组件，附加显示当前 delta（translate: `+0.42m / X`；scale: `×1.35 / Y`）
  - [ ] 鼠标光标在拖拽态变为 `grabbing`，结束后恢复 `default`
  - [ ] Viewport 边缘**不**绘制额外辅助线（避免与 BoundsHighlightRenderer 视觉竞争）

### 2.6+ 视觉反馈（v1.2.0 增强 — scale 模式）

> 本节是对 §2.6 的增量扩展，仅作用于 **scale 模式**。move 模式保持 §2.6 原样（grab/grabbing cursor）。

- **描述**：scale 锁轴下，给用户一条"从线框原点射向鼠标"的 Blender 风格视觉指示，降低"远离中心放大 / 靠近中心缩小"语义的理解成本；hover 阶段即以双向箭头 cursor 预演拖拽方向。
- **优先级**：P1
- **验收标准**：
  - [ ] `scale + axisLock + hover 命中线框` 时，cursor 切换为**双向箭头**，角度 = `atan2(mouse - screenCenter)`，鼠标围绕物体中心转动一圈箭头也随之转一圈（5° 量化）
  - [ ] `scale + axisLock` 下 `pointerdown` 成功且 `projectWorldToScreen(proxy.position)` 成功：Viewport 显示一条**白色虚线**，起点 = 线框原点（`proxy.position`）的屏幕投影（**pointerdown 冻结**，整段拖拽不变），终点 = 当前鼠标 CSS 坐标
  - [ ] 虚线视觉规格：`stroke="#ffffff" stroke-opacity="0.7" stroke-width="1.5" stroke-dasharray="6 4"`
  - [ ] 虚线 SVG 层级为 `pointer-events: none`，不拦截 Viewport 的 pointer 交互
  - [ ] 鼠标到起点距离 `< 2px` 时**虚线不渲染**（避免 0 长度闪烁），cursor 角度沿用上一帧（避免奇异点抖动）
  - [ ] `floor + 锁 Y`（业务无效组合）：不显示箭头 cursor，pointerdown 直接放行（与 §4.3 既有约定一致）
  - [ ] 物体位于相机视锥外 / 投影失败：hover cursor 为 null，不显示箭头
  - [ ] pointerup / ESC / 右键取消：虚线立即隐藏，cursor 恢复到 hover 态（如仍命中则继续箭头，否则 null）
  - [ ] move 模式 cursor 保持 `grab`/`grabbing` 不变，不显示虚线（move 是 1:1 跟手，无需径向指示）
  - [ ] 算法保持 v1.1.0 距离比 `distNow / distStart` 不变，本节仅新增 UI 反馈

### 2.6++ 缩放手感调优（v1.2.1）

- **问题**：v1.1.0/v1.2.0 的 `factor = distNow / distStart` 在用户按得离线框原点较近时（例如 `distStart=30px`），拖 30px 就对应 ×2 放大，用户反馈"拖一点点就暴冲"。
- **方案**：在 `computeScaleFactor` 中把 `distStart` 下限钳到 `SCALE_DIST_START_MIN_PX=200`，即 `distStartEff = max(distStart, 200)`，分母基数不随按下位置变化。
- **验收标准**：
  - [ ] `distStart < 200` 时：factor 与 distNow 近似线性，拖 200px 对应 ×1 变化量
  - [ ] `distStart ≥ 200` 时：退回 Blender 式 `distNow / distStart`，保留"按得远=变化慢"的径向语义
  - [ ] `distStart < 5px`（退化分支）行为不变：线性 `1 + |mouseDelta|/100`
  - [ ] 公式在 `distStart=200` 处连续（无跳跃）

### 2.6+++ 虚线跟手修复（v1.2.1）

- **问题**：v1.2.0 的虚线由 Vue `ref` 驱动 ViewportOverlay 渲染，更新走 microtask flush；cursor 则是同步写 `style.cursor`。快速拖动 / 高刷屏下，用户可见 1 帧的"箭头到了、虚线在后面"。
- **方案**：`useModalAxisDrag` 内部改为命令式 SVG 管理 —— `document.createElementNS` 创建 `<svg><line>` 挂到 `domElement.parentElement`，pointermove 里与 `setCursor` 同步直写 `line.x1/y1/x2/y2` + `svg.style.display`，零响应式延迟。
- **验收标准**：
  - [ ] 快速拖动时虚线终点与 cursor 箭头在视觉上完全同步（无"拖尾感"）
  - [ ] `ViewportOverlay.vue` 不再承接 `scaleDashedLine` prop；`Viewport.vue` 不再从 `modalAxisDrag` 提取相关 ref
  - [ ] `dispose` 时 SVG 元素从 DOM 移除，无泄漏
  - [ ] SVG 覆盖层 `pointer-events: none`，不拦截 Viewport 交互
  - [ ] 视觉规格保持 §2.6+ 不变：白色 / 0.7 透明度 / 1.5 线宽 / 6-4 dasharray

### 2.6++++ 缩放 & 虚线双修复（v1.2.2）

- **问题 A（缩放跳变）**：v1.2.1 的 `factor = distNow / max(distStart, 200)` 在 `distStart < 200` 时，pointerdown 瞬间 `factor = distStart/200 < 1`——用户刚按下还没拖动，物体就先瞬间缩小到原来的 `distStart/200`（例如 `distStart=30` → 瞬间缩到 15%）。用户反馈"按下瞬间先变小再缩放"。
- **方案 A**：改为 **delta 线性模式** `factor = 1 + (distNow - distStart) / SCALE_DELTA_SENSITIVITY_PX`（常量 200）。关键性质：pointerdown 瞬间 `distNow == distStart` → `factor = 1`，天然无跳变。与按下位置离中心远近完全解耦。
- **问题 B（虚线仍有滞后）**：v1.2.1 的命令式 SVG `setAttribute` 虽然绕开了 Vue 响应式，但 SVG 属性变更走完整渲染管线（layout + paint），比 `style.cursor`（compositor-only）重一档，高刷屏下仍有视觉滞后。
- **方案 B**：虚线从 SVG 改为 **HTML `<div>` + CSS transform**：
  - 1×0 的 div，`position: fixed` 挂到 `document.body`，`border-top: 1.5px dashed rgba(255,255,255,0.7)`
  - `transform: translate(x1,y1) rotate(θ) scaleX(length)`——compositor 层合成，与 cursor 同级同步
  - 坐标系改用 **viewport**（`clientX/clientY`），彻底规避 `domElement` / `parentElement` 的布局偏移；起点 `dashedLineOrigin = screenCenter + rect.left/top` 在 pointerdown 冻结
- **验收标准**：
  - [ ] pointerdown 瞬间（distNow == distStart）物体 scale 不变（factor = 1），不再有"先变小"的跳变
  - [ ] 向外拖 200px → scale 从 1 线性到 2（放大一倍）
  - [ ] 向内拖 200px → scale 从 1 线性到 0（由 MIN_DIMENSION clamp 兜底，不会真的到 0）
  - [ ] 按下位置离线框中心近或远，相同位移对应相同 factor 变化量
  - [ ] 高刷屏（120Hz+）快速拖动，虚线终点与 cursor 箭头在视觉上完全同步，无拖尾
  - [ ] 虚线起点冻结在线框原点的屏幕投影（与 v1.2.0 视觉一致）
  - [ ] `dispose` 时虚线 div 从 document.body 移除，无泄漏

### 2.7 模式范围限制

- **描述**：本期仅 translate + scale 模式实现屏幕拖拽，rotate 模式保持原有"必须点 Gizmo 圆环"的交互。
- **优先级**：P0
- **验收标准**：
  - [ ] `rotate + axisLock=Y` 状态下，Viewport 空白处按下左键拖拽**无任何反应**（不报错、不修改 proxy、不 toast）
  - [ ] `useModalAxisDrag` composable 在 mount 时检查 `editorStore.transformMode`，仅在 `move`/`scale` 时挂载 pointer listener，rotate 不挂载
  - [ ] AxisLockToast 在 rotate 模式下不显示 delta 信息（保持原状）

## 3. 非功能需求

- **性能**：
  - 拖拽期间 pointermove handler 单次执行 < 4ms（包括平面投影 / NDC 计算 / proxy 写值 / live-transform 触发）
  - 不引入新的 Three.js 对象（投影平面、临时向量全部用 `THREE.Plane` / `THREE.Vector3` 模块级单例 + 复用）
- **兼容性**：
  - 桌面端 Chrome/Edge：完整支持
  - 移动端触屏：本期**不强制保证**，统一通过 PointerEvent 接入但不专项测试，单独验收（标记为 OQ-3）
- **可维护性**：
  - 新逻辑收敛在新 composable `useModalAxisDrag.ts` 内，**不修改** `useTransformProxy.ts` 主体
  - `useTransformProxy.ts` 仅 expose 必要的句柄（`captureSnapshot` / `commitProxyToStore` / `proxyGroup` / `onLiveTransform`），通过 return 暴露，不要在内部引用 useModalAxisDrag
  - 投影数学（屏幕→世界、世界→屏幕、距离比）单独抽到 `utils/axis-projection.ts`，便于单测
- **可测性**：投影函数应是**纯函数**，输入 camera + axis + screenDelta + worldOrigin，输出 worldDelta，可在不启动渲染的前提下做 unit test

## 4. 约束与假设

### 4.1 技术约束

- **必须复用** `useTransformProxy.ts` 现有的 snapshot / sanitize / commit / live-transform 链路，不允许在新 composable 内重新实现一套写回逻辑（避免 EV-012「多通路数据契约破裂」）
- **必须复用** `axisLock` / `transformMode` / `transformSpace` 三个 editor store 字段（来源：三模式 PRD），新需求**不新增**任何全局状态字段
- **必须遵守** EV-006：所有键盘事件用 `e.code`，避免 Shift 组合大小写残留
- **必须遵守** EV-011：scale 锁轴方向永远 local，禁止读 `editorStore.transformSpace` 影响 scale
- **事件源**：pointer 事件监听 SDK 的 `domElement`（与 TransformControls 同层），确保事件序与 TC 一致；不在 `Viewport.vue` 的 template `@pointerdown` 上监听（容易被 stopPropagation 挡掉）
- **FlyCamera 共存**：仅响应 `pointerdown.button === 0`（左键）；右键被 FlyCamera 占用、用作旋转视角，本期复用为"取消拖拽"语义需要**仅在 drag 态下**消费右键，drag 态外右键正常透传给 FlyCamera

### 4.2 业务假设

- **作用对象范围**：与三模式 PRD 完全一致，prop / region / floor 等所有可选中对象均支持
- **优先级语义**：拖拽期间不响应任何快捷键切换（如拖到一半按 `R` 不切到 rotate；拖到一半按 `Y` 不切轴），保持当前操作的原子性；切换发生在 drag 态退出后
- **不要求**支持以下扩展（明确排除）：
  - 数值键入精确变换（Blender 的 `G X 5 Enter`）
  - 法线方向锁轴（Blender 的双 N 键）
  - 多步撤销/重做（依赖未来 undo 体系）

### 4.3 已知冲突与避让

| 冲突源 | 触发条件 | 避让方案 |
|-------|---------|---------|
| **TransformControls 手柄拖拽** | 用户精确点中手柄 | TC 优先；通过 `setTimeout(0)` + `tc.dragging` 检查互斥（§2.5） |
| **Selection 框选（region-select 工具）** | activeTool === 'region-select' | 工具互斥：`useModalAxisDrag` 在 `activeTool ∈ {move, scale}` 时才挂载（已通过 transformMode 间接判定） |
| **FlyCamera 右键旋转 / 中键平移** | drag 态外的右/中键 | 仅左键触发新交互；右键仅在 drag 态消费用于"取消" |
| **FlyCamera WASD 飞行** | 拖拽期间用户按 WASD | 拖拽期间通过 `flyCameraController.setEnabled(false)` 暂停（已有机制，复用） |
| **input/textarea 文本输入焦点** | 焦点在输入框内 | pointerdown 检查 `event.target` 是否在输入框内（与 useTransformShortcuts 共用判断函数） |
| **rotate 模式** | transformMode === 'rotate' | 不挂载 pointer listener（§2.7） |

### 4.4 退化与降级

- 锁定轴与相机 forward 几乎平行（abs(dot) > 0.95）：clamp delta + toast 警告，不阻断操作（§2.1）
- scale 起始距离过小（distStart < 5px）：退化为线性 delta 映射（§2.2）
- TC 与新逻辑判定竞争失败（极端情况两条都触发）：以 TC 为优先，新 composable 在检测到 `tc.dragging === true` 时立即 abort 自己的 drag 态

## 5. 影响范围

### 5.1 涉及代码模块（splat-studio）

| 模块 | 文件 | 变更类型 |
|------|------|---------|
| 屏幕拖拽核心 | `composables/useModalAxisDrag.ts`（新建） | 新建：pointer 事件接管 + 阈值判定 + delta 计算调度 |
| 投影数学 | `utils/axis-projection.ts`（新建） | 新建：纯函数库（screenToAxisDelta / scaleFactorFromScreen / projectWorldToScreen） |
| 箭头 cursor 生成器（v1.2.0） | `utils/axis-arrow-cursor.ts`（新建） | 新建：5° 量化 + LRU 缓存的双向箭头 SVG dataURL 生成器 |
| 视口虚线 overlay（v1.2.2 div+transform） | `composables/useModalAxisDrag.ts` 内部 | HTML `<div>` + CSS transform（`position: fixed` 挂 `document.body`，viewport 坐标系）。`transform: translate + rotate + scaleX` 在 compositor 层合成，和 cursor 同级同步。`ViewportOverlay.vue` 不再承接虚线渲染。 |
| 变换代理 | `composables/useTransformProxy.ts` | 修改：return 对象暴露 `captureSnapshot` / `commitProxyToStore` / `proxyGroup` / `applyLiveTransform`（如尚未暴露） |
| Toast 反馈 | `components/viewport/AxisLockToast.vue` | 修改：扩展 props 显示 delta 文案（translate: 米数；scale: 倍率） |
| 主入口集成 | `SplatStudio.vue` 或 `Viewport.vue` | 修改：在 useTransformProxy 同级挂载 useModalAxisDrag |
| 单元测试 | `utils/axis-projection.spec.ts`（新建，可选） | 新建：投影数学纯函数测试 |

### 5.2 不涉及

- viewer-sdk（无需 SDK 改动，FlyCamera / TransformControls 行为完全保持）
- editor store（不新增字段，复用现有 axisLock / transformMode / transformSpace）
- 其他子项目（mp / mini-plugin）
- rotate 模式相关代码

## 6. 开放问题

- [ ] **OQ-1（HUD 信息密度）**：AxisLockToast 显示 delta 后，"轴锁徽标 + delta 数值"两段信息是否需要分行 / 分色？由 IMPL_DESIGN Agent 在视觉走查阶段定稿
- [ ] **OQ-2（取消语义对齐）**：右键在 drag 态作为"取消"，是否需要同时 preventDefault 屏蔽浏览器右键菜单？默认 yes，但需在 PR 中确认不影响其他场景
- [ ] **OQ-3（移动端验收）**：本期不强制保证移动端，但 PointerEvent 链路天然兼容触屏，是否在 acceptance Demo 中加一条"iPad 触屏拖拽"的 smoke test？由 QA / 需求方决定
- [ ] **OQ-4（rotate 是否后续做）**：本期排除 rotate，但若用户反馈强烈，是否在下一期补 rotate 屏幕拖拽？需要新立 PRD，本 PRD 不承诺

## 7. 知识库参考

> 以下信息来自项目知识库，DESIGN / IMPL 阶段务必加载。

### 7.1 相关历史需求

- **20260506-splat-studio-transform-modes**（核心前置）：定义了 axisLock / transformMode / transformSpace 三个 store 字段、useTransformShortcuts 快捷键监听、AxisLockToast 浮层；本需求**完全建立在其能力之上**
- **20260427-selection-migration-to-h5**：建立选择系统与 useTransformProxy 基础设施
- **20260422-creative-camera-scene-loading**：FlyCameraController 来源；其 `setEnabled` 接口是本需求拖拽期暂停飞行相机的依赖

### 7.2 相关项目约定

- **INIT-005**：H5 Vue3+Vite+Pinia 技术栈
- **LL-007**：编辑器 UI/UX 主役原则 — AxisLockToast 扩展 delta 时需符合视觉层级

### 7.3 历史踩坑经验（IMPL 阶段必读）

- **EV-006**（高）：键盘事件用 `e.code` 而非 `e.key`（ESC 取消使用 `event.code === 'Escape'`）
- **EV-011**（高）：three r169+ TransformControls 对 scale 强制 local；本需求 §2.2 的"scale 锁轴永远 local"是对此的直接遵循
- **EV-012**（高）：多通路数据契约一致性 — 屏幕拖拽与手柄拖拽必须共用同一份 sanitize / commit 契约，不能在 useModalAxisDrag 内另起一套写回逻辑
- **EV-014**（高）：禁止 false affordance — 锁轴提示存在但操作仍困难，本需求是 EV-014 的延伸
- **EV-002**（高）：模式分流必须覆盖加载 / 每帧 / 全局监听三组问题；本需求新增的全局 pointer 监听器需与 SelectionManager / TransformControls 在「activeTool + transformMode + tc.dragging」三个维度互斥，避免每帧冲突
- **EV-007**（高）：禁用子系统时必须检查上层 handler 是否会重新激活；本需求拖拽期 `flyCameraController.setEnabled(false)` 后，需验证没有别处会在 drag 态中重新 setEnabled(true)
- **LL-005**：Vue3 async watch + nextTick + setTimeout(0) 时序 — §2.5 中"等 TC raycast 先执行再检查 tc.dragging"的实现可能用到类似时序

## 8. 验收 Demo 路径

> 提供给 QA / 用户的端到端验收脚本。

### 8.1 Translate 主路径

1. 打开 splat-studio，加载场景（含 prop）
2. 点击选中一个 prop，确认进入 translate 模式（默认）
3. 按 `X` → AxisLockToast 显示 `🔒 X-Axis`，Gizmo 仅剩红色 X 箭头
4. 在 Viewport **空白处**按下左键并向右拖拽 100px → prop 沿世界 X 轴正方向位移，BoundsHighlightRenderer 实时跟手
5. 松开鼠标 → InspectorPanel 中 prop 的 `position.x` 字段持久化更新
6. 验证 1:1 跟手：相机正对 X 轴俯视、屏幕拖动 100px → 世界位移与"在 Gizmo 手柄上拖动 100px"完全一致

### 8.2 Scale 主路径

7. 按 `T` 切换到 scale 模式
8. 按 `Y` → 锁定 Y 轴
9. 在 Viewport 空白处按下左键，鼠标**远离**物体屏幕中心方向移动 → prop 在 Y 方向被拉高
10. 同上反方向 → prop 被压扁
11. 鼠标越过物体屏幕中心继续拖（试图缩为负值）→ 物体最小高度被 clamp 到 MIN_DIMENSION，不出现镜像

### 8.3 取消与防误触

12. 在锁轴态下，鼠标在空白处**轻点一下**（位移 < 3px）→ 不触发拖拽，不修改 proxy（可保留点击取消选中的语义）
13. 在拖拽**进行中**按 `Escape` → 物体回到拖拽前位置，AxisLockToast 仍显示锁轴态，FlyCamera 恢复 enabled
14. 在拖拽进行中按下**鼠标右键** → 同上"取消"语义

### 8.4 与既有交互共存

15. 锁轴态下，鼠标精确**点击 Gizmo X 箭头**并拖拽 → 仍按原 TransformControls 逻辑工作（精确微调），新逻辑不介入
16. 锁轴态下，按住**右键**做相机旋转 → FlyCamera 正常旋转（drag 态外右键不被消费）
17. 锁轴态下拖拽期间，按 `W/A/S/D` → 飞行相机被暂停（setEnabled(false)），松开鼠标后恢复
18. 切换到 `region-select` 工具，再次进入"锁轴"是不可能的（region-select 不是 transform 工具）；空白处拖拽走 SelectionManager 的框选逻辑

### 8.5 模式范围

19. 切换到 rotate 模式，按 `Y` 锁定 Y 轴 → 在 Viewport 空白处拖拽**无任何反应**，必须点 Y 轴圆环操作（与本期排除范围一致）

### 8.6 退化场景

20. 旋转相机使其 forward 与 X 轴几乎平行（俯视 X 方向），按 `G X` 后空白处拖拽 → 弹出 toast 警告"视角与 X 轴接近平行，请旋转视角"，物体位移被 clamp 不出现暴冲
21. 把鼠标光标精确放到物体屏幕投影中心，按 `T Y` 后按下左键 → 起始距离过小，进入退化模式，拖动鼠标走线性映射（不出现 NaN / 暴冲）

### 8.7 文本输入透传

22. 在 InspectorPanel 的 number input 内输入数字时，鼠标在输入框内拖拽 → 不触发屏幕拖拽（pointerdown target 在 input 内时透传不消费）

---

## 📊 PRD 质量评估

| 检查项 | 状态 |
|--------|------|
| 功能点验收标准覆盖率 | 7/7 ✅（每个功能点 ≥3 条验收标准） |
| AI 推断项数 | 0 个（关键决策均基于已确认的前置 PRD + 知识库经验） |
| 开放问题数 | 4 个（HUD 信息密度 / 右键 preventDefault / 移动端验收 / rotate 后续） |
| 知识库关联 | 8 条相关记忆/历史（EV-002/006/007/011/012/014, LL-005/007, INIT-005）+ 2 条相关 PRD |
| 业务关键维度 | 不适用（本需求非接口封装） |
| 退化场景覆盖 | ✅ 锁定轴平行于相机 / scale 起点过近 / TC 优先级 / 工具互斥 |
| 与前置 PRD 衔接 | ✅ 完全建立在 20260506-splat-studio-transform-modes 之上，复用全部状态字段，不破坏既有交互 |
