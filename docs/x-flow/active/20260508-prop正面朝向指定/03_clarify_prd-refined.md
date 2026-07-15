---
req_id: 20260508-prop正面朝向指定
title: splat-studio Prop 标注 — 正面朝向指定（方案 E：默认面向相机 + 四面点选）
priority: P1
created_at: 2026-05-08T15:30:00+08:00
author: v_djlzhou
keywords: [splat-studio, prop, 正面朝向, rotation.y, OBB, FacePicker, 标注, 框选, 创建驱动]
related_archives: [20260427-创建驱动标注, 20260427-splat-studio-create-driven-annotation]
---

# splat-studio Prop 标注 — 正面朝向指定

## 1. 背景与目标

### 1.1 背景

splat-studio 当前的 Prop 标注流程（在「创建驱动标注」需求基础上）是：

```
点击「新增对象」 → activeTool = region-select → 用户拖框
→ computeOBB 实时显示线框（含 rotationY，来自拖拽方向）
→ pointerUp → setPendingSelection(aabb)
→ Viewport 的 watch(pendingSelection) 检测到 kind === 'prop' → 立即 commitPendingAsProp
→ sceneConfig.prop[] 写入新记录 → 自动切到 move 工具
```

整个流程**框选松手后立即提交**，prop 的 `rotation.y` 直接来自 OBB 拖拽方向，但这个角度是任意的（取决于用户拖框时的方向），**没有"正面"的语义**。

### 1.2 问题

下游消费方（如导出后的 viewer 还原、AI 任务输入、用户视角自动对齐等）需要知道 prop 的"正面朝向"才能正确定位、还原、放置或观察。当前流程：

- 用户无法表达"这个物体的哪一面是正面"
- 程序无从计算正确的 `rotation.y`
- Inspector 中虽然可以手动输入 `rotation.y` 数值，但这是事后补救，且数值与"正面"的语义不可见、不直观
- 用户必须在心里把"正面"翻译成度数，认知成本极高

### 1.3 目标

在 prop 框选**松手到 commit 之间**插入一个轻量的"指定正面"环节：

1. 框选完成后**默认将"面向相机的那一面"作为正面**（满足大多数场景一步完成）
2. 提供 OBB 四个竖直面的**点选切换**能力（90° 步长翻转）
3. 用户**确认**（Enter / 双击 / 右键）后，由程序根据正面与 +Z 轴夹角反算最终 `rotation.y` 并写入 sceneConfig
4. 用户**取消**（ESC）则回退到 region-select，保留创建意图，等待重新框选

### 1.4 约定（核心语义）

- **正面 = 物体的本地 +Z 方向**（即 `rotation.y = 0` 时正面朝向世界 +Z）
- **`rotation.y` 含义**：把"默认朝向（正面 = +Z）"旋转到"当前实际朝向"所需的绕 Y 轴角度（角度制，[0, 360)）
- **导出无额外字段**：`rotation.y` 已隐含正面信息，消费端按"+Z 即正面"的约定还原；不在 sceneConfig 中新增 `frontDirection` 等字段
- **仅 prop 适用**：floor 不经过此流程，维持现有直接 commit 逻辑

## 2. 用户故事

### 2.1 主路径（默认面向相机，1 步完成）

> **作为** splat-studio 标注用户，
> **当我** 在视口拖框完成一个 prop 后，
> **我希望** 系统默认把面向我的那一面作为正面，
> **以便** 大多数情况下我直接按 Enter 确认即可，无需手动指定方向。

### 2.2 调整路径（点击切换面，2 步完成）

> **作为** 标注用户，
> **当我** 默认正面不符合实际（如物体朝侧面或背面被框选）时，
> **我希望** 通过点击 OBB 线框的另一面快速切换正面（90° 翻转），
> **以便** 用最少的操作纠正方向。

### 2.3 取消路径

> **作为** 标注用户，
> **当我** 框选后发现选区不理想或想重新选时，
> **我希望** 按 ESC 取消正面指定流程，回到框选状态保留创建意图，
> **以便** 不需要重新点"新增对象"按钮。

## 3. 功能需求

### 3.1 新增编辑器状态：`facePicking`

- **优先级**: P0
- **描述**: 在编辑器状态机中插入新的中间态，仅在 `pendingCreateKind === 'prop'` 时触发
- **状态转移**:
  ```
  region-select(committed) → facePicking → propCommitted(写入 sceneConfig + 切到 move 工具)
                          ↑           └─ ESC ─→ region-select(保留创建意图)
                          └─ 点击/键盘切换面 ──┘
  ```
- **floor 不受影响**: `pendingCreateKind === 'floor'` 时维持现有"立即 commit"逻辑

**验收标准**:
- [ ] prop 框选松手后**不立即** commit，进入 facePicking 模式
- [ ] floor 框选松手后**仍立即** commit，行为不变
- [ ] facePicking 模式下 OBB 线框保持显示
- [ ] facePicking 模式下相机控制（FlyCamera / OrbitControls）不被禁用，用户可以自由旋转视角观察

### 3.2 默认正面计算（面向相机）

- **优先级**: P0
- **描述**: 进入 facePicking 时，自动选择"最面向相机"的那一面作为默认正面
- **算法**:
  ```
  1. 取相机在世界空间的视线方向 camDir = camera.getWorldDirection()
  2. 物体正面应面向相机，即正面法线 ≈ -camDir（投影到 XZ 平面归一化后取 frontDir）
  3. 将 frontDir 反旋转 OBB.rotationY 转换到 OBB 本地坐标系
  4. 在本地坐标系下与 4 个候选法线（+Z/+X/-Z/-X）计算点积，取最大者作为默认 faceIndex
  ```

**验收标准**:
- [ ] 透视视角下，默认正面始终是最朝向相机的那一面
- [ ] 当用户从俯视、侧视等不同视角触发时，默认正面随之合理变化
- [ ] OBB rotationY 非零（拖框方向倾斜）时，默认面计算依然正确（已正确转换到本地系）

### 3.3 OBB 四面点选切换正面

- **优先级**: P0
- **描述**: 在 facePicking 模式下，OBB 的 4 个竖直面成为可点击区域；点击哪一面，正面就切换到哪一面
- **面索引约定**（OBB 本地坐标系）:
  | faceIndex | 本地法线 | 含义 |
  |-----------|---------|------|
  | 0 | +Z | OBB 本地"前" |
  | 1 | +X | OBB 本地"右" |
  | 2 | -Z | OBB 本地"后" |
  | 3 | -X | OBB 本地"左" |
- **实现方式**: 在 THREE.Scene 中添加 4 个透明 PlaneGeometry mesh 作为 raycast 目标
- **视觉反馈**: 当前 faceIndex 对应的面用半透明高亮材质显示（推荐绿色，区分于 OBB 的黄色/绿色线框）

**验收标准**:
- [ ] 点击 OBB 任意一面时，高亮立即切换到该面
- [ ] 4 个面的点击区域大小与 OBB 真实尺寸一致（不会越界或漏点）
- [ ] 高亮面随相机视角自然遮挡（深度正确）；不要求"始终浮顶"
- [ ] 点击 OBB 之外的空白区域不触发切换、不触发取消

### 3.4 确认与取消

- **优先级**: P0
- **描述**: facePicking 模式下的快捷键交互
- **快捷键映射**（v1.2.2 修订，移除 Enter —— 用户反馈双击/右键够用）:
  | 输入 | 行为 |
  |------|------|
  | 鼠标双击 | 确认正面，commit prop |
  | 鼠标右键单击 | 确认正面，commit prop（与框选右键确认一致） |
  | ESC | 取消正面指定，丢弃 pendingSelection，回到 region-select 工具且保留 pendingCreateKind |
  | 鼠标左键单击 OBB 某一面 | 切换正面到该面 |
  | 鼠标左键单击空白处 | 无操作 |

**验收标准**:
- [ ] 鼠标双击触发 commit，sceneConfig.prop[] 出现新记录，rotation.y 正确
- [ ] 鼠标右键触发 commit
- [ ] ESC 清理 facePicking 状态、丢弃 pendingSelection、恢复到 region-select 工具
- [ ] ESC 后用户可以**直接重新拖框**，无需再次点"新增对象"

### 3.5 `rotation.y` 计算

- **优先级**: P0
- **描述**: commit 时根据 OBB 角度 + 选定面索引计算最终 `rotation.y`
- **公式**:
  ```
  obbDeg  = OBB.rotationY * (180 / Math.PI)         // OBB 拖框朝向（度）
  faceDeg = faceIndex * 90                          // 选定面在本地系下与 +Z 的偏移（度）
  finalRotationY = normalizeRotationY(obbDeg + faceDeg)   // 归一化到 [0, 360)
  ```
- **意义**: 选定面在世界空间中的实际朝向角 = 该面与 +Z 的夹角 = sceneConfig 中的 `rotation.y`

**验收标准**:
- [ ] OBB 正交拖框（rotationY = 0）+ 选 face 0 → rotation.y = 0
- [ ] OBB 正交拖框 + 选 face 1（+X 面）→ rotation.y = 90
- [ ] OBB 正交拖框 + 选 face 2（-Z 面）→ rotation.y = 180
- [ ] OBB 正交拖框 + 选 face 3（-X 面）→ rotation.y = 270
- [ ] OBB 倾斜拖框（rotationY = 30°）+ 选 face 0 → rotation.y = 30
- [ ] 任意组合下结果都被归一化到 [0, 360)

### 3.6 视觉反馈：正面高亮

- **优先级**: P1
- **描述**: 当前选定的"正面"在 3D 视口中需要有清晰的视觉标识
- **方案**: 半透明绿色面片（与 OBB 黄色线框形成对比）
- **可选增强（P2）**: 在正面外侧叠加一个朝外的小箭头指示器（默认实现可省略）

**验收标准**:
- [ ] 高亮面与选定 faceIndex 实时同步
- [ ] 高亮面尺寸与 OBB 该面的真实矩形一致
- [ ] 高亮材质参数遵循已有 BoundsHighlightRenderer 的字段约定（详见 §6 风险）

### 3.7 状态清理

- **优先级**: P0
- **描述**: facePicking 状态需要在以下场景下被正确清理
- **清理触发**:
  - commit 成功后（自然结束）
  - ESC 取消后
  - 用户切换工具（如点击底部工具栏其他工具）
  - 场景卸载 / SDK 切换 / Viewport 组件销毁
  - 用户在 facePicking 中再次点击"新增对象"或"新增地面"

**验收标准**:
- [ ] 任意一种清理触发后，4 个面 mesh 从 THREE.Scene 移除并 dispose
- [ ] pendingFaceIndex / pendingFaceOBB 状态归零
- [ ] activeTool 不残留 'face-pick'
- [ ] 不出现内存泄漏（重复进入 facePicking 不累积 mesh）

## 4. 非功能需求

### 4.1 性能

- 4 个面 mesh 的 raycast 在 60fps 下无可感知卡顿
- 切换 faceIndex 不触发完整的 OBB 重新计算，只更新高亮面位置
- facePicking 状态下不阻塞相机控制和场景渲染

### 4.2 兼容性

- 与现有 region-select、move、TransformControls 工具体系无冲突
- 与 BoundsHighlightRenderer（v1.4+）现有渲染管线兼容，**复用其材质字段约定**（参考 §6 风险）
- 不影响 floor 标注、prop 编辑（已存在的 prop 选中后通过 Inspector 修改 rotation.y 仍然有效）
- 不影响 Hierarchy / Inspector / Toolbar 现有 UI 行为

### 4.3 视觉一致性

- 高亮材质参数（transparent/depthTest/depthWrite）需与 BoundsHighlightRenderer 保持一致，避免出现 EV-009/EV-010 类问题（紫屏/黑色矩形/Gizmo 被遮）
- 颜色选择避免与现有 OBB 黄色线框、绿色已选中状态、TransformControls Gizmo 颜色冲突

## 5. 流程图（参考方案 E）

```
[Idle]
   │ 点击"新增对象"
   ▼
[pendingCreateKind=prop, activeTool=region-select]
   │ 用户拖框
   ▼
[dragging] ── 面积过小 / ESC ──→ [Idle]
   │ pointerup（面积足够）
   ▼
[committed: pendingSelection 已写入]
   │ watch 检测到 kind === 'prop'
   ▼
[facePicking]
   │  - pendingFaceOBB = aabb
   │  - pendingFaceIndex = computeDefaultFace(camera, obb)
   │  - activeTool = 'face-pick'
   │  - 渲染 4 个面 mesh + 高亮当前面
   │
   ├── 点击 OBB 某一面 ──→ pendingFaceIndex = clickedIndex（保持在 facePicking）
   │
   ├── ESC ──→ 取消：丢弃 pendingSelection, 清理 facePicking, activeTool=region-select
   │            （保留 pendingCreateKind=prop，用户可重新拖框）
   │
   └── Enter / 双击 / 右键
        │ rotation.y = computeFinalRotationY(obb, faceIndex)
        ▼
   [propCommitted]
        - commitPendingAsProp(rotation.y)
        - 清理 facePicking（移除 mesh / 重置状态）
        - activeTool = 'move'
```

## 6. 约束与已知风险

### 6.1 与现有 BoundsHighlightRenderer 的协作

参考 EV-009 / EV-010 / EV-013 经验：

- 高亮面材质必须显式设置 `transparent`、`depthTest`、`depthWrite`、`opacity` 字段，且与 BoundsHighlightRenderer 现有字段对齐
- **绝不使用** `onBeforeRender` 副作用（如 clearDepth）实现"浮顶"
- 颜色不能采用与现有线框、Gizmo 重叠的色相
- 升级或修改时优先做"老新代码字段 diff"而非深挖渲染管线

### 6.2 视角极端情况

- **正俯视（Top View）**: 4 面在屏幕上几乎重合，难以精确点击
  - **降级策略**: 允许用户先旋转相机到斜视角再点击；或后续迭代加 Tab 循环切换/数字键 1-4 直选
  - **本期不实现** Tab/数字键，但代码预留扩展点
- **极近相机**: 相机进入 OBB 内部时高亮面可能被相机近裁剪面截断
  - **接受现状**: 不做特殊处理，用户后退即可

### 6.3 多通路数据契约一致性（EV-012 教训）

- `pendingFaceOBB` 必须包含完整的 Y 维度（minY/maxY/yBase/yTop），不允许"可选字段 + 默认回退"
- FacePicker 与 BoundsHighlightRenderer 共享同一份 OBB 数据源，避免拖动 / 静止双链路歧义

### 6.4 范围外（不做）

- ❌ 不支持任意角度（非 90° 倍数）的正面指定 — 用户如需精细调整可在 commit 后通过 Inspector 修改 `rotation.y`
- ❌ 不在 sceneConfig 中新增 `frontDirection` 字段
- ❌ 不为 floor 增加正面朝向能力
- ❌ 不修改既有 prop 的"重新指定正面"流程（已存在的 prop 仍只能通过 Inspector rotation.y 修改）

## 7. 影响范围

### 7.1 涉及文件清单

| 文件 | 改动类型 | 说明 |
|------|---------|------|
| `packages/scene-operator-template/h5/src/pages/splat-studio/types/editor.ts` | 修改 | ToolType 联合类型新增 `'face-pick'` |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts` | 修改 | 新增 `pendingFaceIndex` / `pendingFaceOBB` state、`confirmPropFace` / `cancelFacePicking` actions |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/editor.ts` | 修改（可能） | 如有工具切换辅助逻辑需同步 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue` | 修改 | watch(pendingSelection) 的 prop 分支改为进入 facePicking；集成 FacePicker 实例的创建/销毁/事件接线 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/face-picker.ts` | **新增** | FacePicker 类：4 面 mesh 管理、raycast、高亮、键盘监听 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/index.ts` | 修改 | 导出 FacePicker |
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/bounds-highlight-renderer.ts` | 修改（可选） | 如需将高亮面渲染纳入统一渲染层，则新增 `showFrontFace(aabb, faceIndex)` 方法 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/utils/rotation.ts`（如已存在）或 face-picker 内部 | 修改/新增 | `computeDefaultFaceIndex(camera, obb)` 与 `computeFinalRotationY(obb, faceIndex)` 工具函数 |

### 7.2 不涉及

- viewer-sdk（无 SDK 改动，纯 H5 编辑器层逻辑）
- sceneConfig schema（不新增字段，仅复用 `rotation.y`）
- 后端、序列化/反序列化、导出/导入

### 7.3 数据库变更

无。

## 8. 实施顺序建议

1. **Phase 1 — 数据骨架**: types/editor.ts + stores/scene.ts 新增状态与 actions（含 `confirmPropFace` / `cancelFacePicking`）
2. **Phase 2 — 流程改造**: Viewport.vue 改造 `watch(pendingSelection)` 的 prop 分支，floor 分支保持原状
3. **Phase 3 — FacePicker 核心**: 新建 face-picker.ts，实现 4 面 mesh + raycast + 高亮 + computeDefaultFaceIndex + computeFinalRotationY
4. **Phase 4 — 键盘交互**: Enter / ESC / 双击 / 右键的事件接线与生命周期管理
5. **Phase 5 — 视觉打磨**: 高亮材质参数确认（对照 BoundsHighlightRenderer）、颜色调整、可选箭头指示器（P2）

## 9. 开放问题

- [ ] 高亮面的具体颜色与不透明度（建议绿色 #4ade80, opacity 0.25，待 IMPL 阶段对照视觉效果调整）
- [ ] 是否在屏幕上叠加文字提示（如"点击物体某一面指定正面，按 Enter 确认"）— 本期可暂用浏览器 cursor 变化 + 状态栏文案，后续可加 ViewportOverlay 提示

## 10. 知识库参考

### 相关历史需求
- **20260427-创建驱动标注**（active）: 本需求建立在该需求改造后的"创建驱动"流程上，复用其 `pendingCreateKind` / `commitPendingAsProp` / Toolbar 等基础设施
- **20260422-splat-studio-scene-config-editor**（completed）: 编辑器整体架构

### 相关项目约定
- **INIT-005**: H5 演示应用 Vue3 + Pinia + Vite
- **LL-004**: Pinia setup-store 函数式定义注意事项
- **LL-005**: Vue3 async watch + nextTick + setTimeout(0) 时序

### 历史踩坑经验
- **EV-009 / EV-010 / EV-013**: BoundsHighlightRenderer 材质字段（transparent/depthTest/depthWrite）必须严格对齐，禁用 onBeforeRender 副作用；回归 bug 优先做老新代码字段 diff
- **EV-011**: three r169+ TransformControls 的 getHelper() 模式（仅与新增 mesh 加入 scene 的方式相关，作参考）
- **EV-012**: 多通路数据契约一致性 — `pendingFaceOBB` 必须无条件输出完整 Y 维度
- **EV-014**: 禁止 false affordance — 高亮面、4 面点击区域必须真实可点击且有反馈，不允许出现"看起来能点但其实不响应"的死区
- **EV-006**: 键盘事件用 `e.code` 而非 `e.key`（Enter / Escape 用 e.code 对应 'Enter' / 'Escape'，本身不受 Shift 影响，但保持团队统一）
- **EV-008**: 如本期需要在 InspectorPanel 中显示"正面方向"等只读字段，注意窄面板布局规范

## 相关历史（由飞轮自动注入）

本需求扫描到以下相关归档/活跃需求（按相关度排序）：

| 类型 | 需求 ID | 标题 | 关联说明 |
|------|--------|------|---------|
| 活跃 | 20260427-创建驱动标注 | 创建驱动标注（两步流程改一步） | 直接前置：本需求在其框选→提交流程中插入 facePicking 中间态 |
| 归档 | 20260422-splat-studio-scene-config-editor | scene-config.json 导出 + 属性面板 UI 重做 | prop 标注的数据契约和导出逻辑由该需求建立 |

## 澄清决策（Phase 04 CLARIFY_DIALOG 产出，2026-05-08 15:58）

以下决策由飞轮 CLARIFY_DIALOG 阶段与 Owner 协同确认，已固化进 PRD，作为 DESIGN/IMPL 阶段的硬性约束。

### CL-1 [P0] facePicking 期间的鼠标拖拽行为

**决策**: A. 视为切换面失败 — 完全交给 face-picker，左键空白处即使拖动也无操作。

**实现约束**:
- facePicking 状态期间，region-select 工具的 onPointerDown/onPointerMove 路径**短路返回**，不进入 OBB 拖框逻辑。
- 鼠标空白处的拖动既不切换面，也不重新框选；用户必须先按 ESC 退回 region-select 才能重新拖框。
- 验收用例：
  - 进入 facePicking → 在视口空白处按住左键拖动 100px → 释放 → 默认面不变、无新建 OBB、不进入新的 region-select。

---

### CL-2 [P0] facePicking 期间默认正面是否跟随相机

**决策**: A. 锁定 — 进入 facePicking 瞬间计算一次默认面后**全程固定**，用户旋转相机不会改变默认面，只有点击其它面才切换。

**实现约束**:
- defaultFaceIndex 在 setPendingSelection → enterFacePicking 时通过 §3.2 算法计算一次后写入 facePickingState.faceIndex。
- 后续 camera change 事件**不重新计算** defaultFaceIndex。
- 行为可预期：用户进入时看到的"亮起的那一面"就是默认正面，旋转相机不会"自动跳"，避免用户困惑。
- 验收用例：
  - 进入 facePicking 后，缓慢旋转相机 360° → 高亮面**始终是同一个 faceIndex**（世界位置随 OBB 不变，但 OBB 本身不动）。

---

### CL-3 [P1] 4 面 mesh 几何变换公式固化

**决策**: 同意 — 在 04_design_tech-design.md 中以表格形式固化「faceIndex → (offset, halfSize, normal, quaternion)」对照表。

**实现约束**:
- DESIGN 阶段必须产出该表，并附带 OBB 局部坐标系示意图（标明 +X/+Z 方向）。
- 表格至少包含：faceIndex（0..3）、对应法线（local space）、面中心 offset（相对 OBB 中心，local space）、面尺寸（halfWidth × halfHeight）、面 mesh 的 quaternion（用于 PlaneGeometry 朝向）。
- 防止 EV-012 类索引错位（前置需求 20260427 已记录该坑）。

---

### CL-4 [P1] facePicking 期间切换工具的清理范围

**决策**: A. 完全放弃 — 切工具 = 用户改变了主意，pendingCreateKind 一并清理，不保留创建意图。

**实现约束**:
- §3.7 状态清理逻辑细化：
  | 触发 | 清理 facePickingState | 清理 pendingSelection | 清理 pendingCreateKind |
  | --- | --- | --- | --- |
  | commit (Enter/双击/右键) | ✅ | ✅ | ✅（写入 sceneConfig 后） |
  | ESC | ✅ | ✅ | ❌（保留以支持重新框选） |
  | **切换工具（任意非当前工具）** | **✅** | **✅** | **✅（与 ESC 区分）** |
  | 卸载 splat-studio | ✅ | ✅ | ✅ |
  | 重新点击「新增对象」 | ✅ | ✅ | ✅（重置后再设置新意图） |
- 验收用例：
  - 进入 facePicking → 点击工具栏「移动」 → 退回 move 工具，pendingCreateKind = null，再切回 region-select 不会自动恢复创建意图。

---

### 待 IMPL 阶段处理的 P2 项

以下 P2 项不阻塞设计，留待 IMPL 阶段按经验自行决策（实现者可参考视觉一致性原则）：

- **Q5**: facePicking 期间 OBB 线框的颜色（黄色拖框态 vs 绿色已选中态） — **建议**: 沿用 region-select 完成时的颜色（即"框选完成"的视觉），避免视觉跳变。

