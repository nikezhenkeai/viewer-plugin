# Phase 08 — DESIGN_TASK_SPLIT 任务拆分

**REQ**: 20260506-三模式变换  
**Phase**: 08 / 15  
**Agent**: 03-design-agent  
**依据**: `05_design_tech.md` · `risks.json`（RISK-DA001 已 closed / 方案 A）  
**说明**: 单端需求（splat-studio H5），无需多端分组。

---

## 架构任务（Phase 09: IMPL_ARCHITECT_BACKEND）

> 建立骨架 = 类型定义 + store 字段占位 + 常量表 + 空组件挂载点。Phase 10 再填充逻辑。

| #   | 任务                                                              | 优先级 | 复杂度 | 涉及模块                                            | 技术栈     | 状态    |
| --- | ---------------------------------------------------------------- | ------ | ------ | --------------------------------------------------- | ---------- | ------- |
| A01 | **新增类型定义** `AxisLock` / `TransformSpace`                   | P0     | S      | `types/editor.ts`                                   | TypeScript | DONE    |
| A02 | **editor store 字段占位** `axisLock` / `transformSpace` + 空 actions | P0     | S      | `stores/editor.ts`                                  | Pinia      | DONE    |
| A03 | **快捷键常量表** `constants/shortcuts.ts`（含 SDK 黑名单注释）    | P0     | S      | `constants/shortcuts.ts`                            | TypeScript | DONE    |
| A04 | **useTransformProxy 接口扩展**（新增 options 字段 + 空 watch 占位） | P0     | M      | `composables/useTransformProxy.ts`                  | Vue3       | DONE    |
| A05 | **ViewportToolbar 空组件骨架**（Vue SFC + TSX 定义）             | P0     | S      | `components/viewport/ViewportToolbar.vue`（新建）   | Vue3 SFC   | DONE    |
| A06 | **AxisLockToast 空组件骨架**                                     | P1     | S      | `components/viewport/AxisLockToast.vue`（新建）     | Vue3 SFC   | DONE    |
| A07 | **useTransformShortcuts 空函数骨架**                             | P0     | S      | `composables/useTransformShortcuts.ts`（新建）      | Vue3       | DONE    |

**架构阶段完成标准**：
- ✅ 所有类型/常量导出可 `tsc --noEmit` 通过
- ✅ 空组件挂载后页面正常渲染（不报错）
- ✅ editorStore 新字段可被 DevTools 观察到

---

## 业务任务（Phase 10: IMPL_CODE）

> 单端（前端）— splat-studio H5。

### 前端任务（Frontend）

| #   | 任务                                                                               | 优先级 | 复杂度 | 涉及模块                                              | 依赖              | 状态    |
| --- | --------------------------------------------------------------------------------- | ------ | ------ | ----------------------------------------------------- | ----------------- | ------- |
| B01 | **editor store actions 实现**：`toggleAxisLock` / `clearAxisLock` / `toggleTransformSpace` / `setTool` 清轴锁 | P0     | S      | `stores/editor.ts`                                    | A02               | DONE    |
| B02 | **transformSpace localStorage 持久化**（load/save Safe 模式，容错 try/catch）      | P0     | S      | `stores/editor.ts`                                    | B01               | DONE    |
| B03 | **useTransformProxy.applyTransformMode 合并 axisLock**（外层收窄 showX/Y/Z）       | P0     | M      | `composables/useTransformProxy.ts`                    | A04, B01          | DONE    |
| B04 | **useTransformProxy.onObjectChange delta 过滤**（rotate/scale 分支 + snapshot 对齐）| P0     | M      | `composables/useTransformProxy.ts`                    | B03               | DONE    |
| B05 | **useTransformProxy.watch(transformSpace)** → `tc.setSpace`（immediate）          | P0     | S      | `composables/useTransformProxy.ts`                    | A04, B01          | DONE    |
| B06 | **useTransformShortcuts 按键处理**（G/R/T/X/Y/Z/Backquote/Escape + 三层守卫）      | P0     | M      | `composables/useTransformShortcuts.ts`                | A03, A07, B01     | DONE    |
| B07 | **SplatStudio.vue 挂载 useTransformShortcuts**（全局 keydown 注册）                | P0     | S      | `SplatStudio.vue`                                     | B06               | DONE    |
| B08 | **Viewport.vue 向 useTransformProxy 传入 axisLock/transformSpace Refs**            | P0     | S      | `components/viewport/Viewport.vue`                    | B03, B05          | DONE    |
| B09 | **ViewportToolbar.vue 布局 + 交互**（三模式按钮组 + 坐标系 toggle，LL-007 视觉规范）| P0     | M      | `components/viewport/ViewportToolbar.vue`             | A05, B01          | DONE    |
| B10 | **ViewportToolbar 可见性控制**（activeTool ∈ {select,move,rotate,scale} + 选中对象） | P1     | S      | `components/viewport/ViewportToolbar.vue`             | B09               | DONE    |
| B11 | **ViewportToolbar 挂载到 Viewport.vue**（与 ViewportOverlay 同级，pointer-events-auto）| P0     | S      | `components/viewport/Viewport.vue`                    | B09               | DONE    |
| B12 | **AxisLockToast 动效实现**（watch axisLock/activeTool → 300ms fade-in/3s/500ms fade-out）| P1     | S      | `components/viewport/AxisLockToast.vue`               | A06, B01          | DONE    |
| B13 | **AxisLockToast 文案格式化**（G X / R Y / S Y / 解锁 / 模式名）                    | P1     | S      | `components/viewport/AxisLockToast.vue`               | B12               | DONE    |
| B14 | **AxisLockToast 挂载到 ViewportOverlay**                                           | P1     | S      | `components/viewport/ViewportOverlay.vue`             | B12               | DONE    |
| B15 | **StatusBar 三元组徽标**（模式 / 轴锁 / 坐标系 — 常驻可见，右侧胶囊）              | P0     | M      | `components/layout/StatusBar.vue`                     | B01               | DONE    |

### 单元测试任务

| #   | 任务                                                                               | 优先级 | 复杂度 | 涉及模块                                              | 依赖              | 状态    |
| --- | --------------------------------------------------------------------------------- | ------ | ------ | ----------------------------------------------------- | ----------------- | ------- |
| B16 | **useTransformProxy.spec.ts 补 axisLock 用例**（UI 层 showX/Y/Z + delta 过滤双层）  | P0     | M      | `__tests__/useTransformProxy.spec.ts`                 | B03, B04          | PENDING |
| B17 | **editor store 单测**（toggleAxisLock / setTool 清锁 / transformSpace 持久化）     | P0     | S      | `__tests__/editor.spec.ts`（若无则新建）               | B01, B02          | PENDING |
| B18 | **useTransformShortcuts 单测**（守卫三层 + 各按键路由 + Shift 不排除决策）         | P0     | M      | `__tests__/useTransformShortcuts.spec.ts`（新建）     | B06               | PENDING |

---

## 依赖关系图

```
A01 (types) ──┬──> A02 (store字段) ──> B01 (store actions) ──┬──> B02 (持久化)
              │                                              ├──> B03 (useTransformProxy.applyMode)
              │                                              │        └──> B04 (delta 过滤)
              │                                              ├──> B05 (watch space)
              │                                              ├──> B15 (StatusBar 徽标)
              │                                              └──> B09 (ViewportToolbar)
              │                                                        └──> B10/B11 (可见性/挂载)
A03 (常量) ──> A07 (shortcuts 骨架) ──> B06 (按键处理) ──> B07 (SplatStudio 挂载)
A04 (useTransformProxy 接口) ──> B03/B05 ──> B08 (Viewport 传参)
A05 (Toolbar 骨架) ──> B09
A06 (Toast 骨架) ──> B12 ──> B13 ──> B14 (挂 overlay)

测试：
B03/B04 ──> B16
B01/B02 ──> B17
B06 ──> B18
```

---

## 优先级与交付批次

| 批次 | 任务           | 目标                                        |
| ---- | -------------- | ------------------------------------------- |
| 批次 1 | A01~A07        | Phase 09 架构骨架（+类型/常量/空组件）       |
| 批次 2 | B01, B02, B15  | 状态核心 + StatusBar 反馈先行（便于肉眼验证）|
| 批次 3 | B03, B04, B05, B08 | useTransformProxy 核心扩展（轴锁生效）   |
| 批次 4 | B06, B07       | 快捷键全线贯通                               |
| 批次 5 | B09~B11        | ViewportToolbar UI 落地                     |
| 批次 6 | B12~B14        | AxisLockToast 瞬时反馈                       |
| 批次 7 | B16~B18        | 单元测试覆盖                                 |

**并行机会**：
- 批次 2 与批次 5（B09）可并行（UI 骨架不依赖核心逻辑）
- 批次 6（Toast）完全独立，可最后切入

---

## 任务汇总

- **架构任务**：7 个（A01~A07）
- **业务任务**：18 个（B01~B18）
  - 功能实现：15 个
  - 单元测试：3 个
- **总计**：25 个任务 / ~480 行代码增量
- **预估复杂度**：S(小)×10 + M(中)×8 + L(大)×0 = 中等规模

---

## 完成条件自检

- ✅ task-breakdown.md 已生成
- ✅ 架构任务与业务任务已区分
- ✅ 任务依赖关系已建图
- ✅ 单端需求（无多端分组）
- ✅ RISK-DA001 用户决策已记录到 risks.json (`userDecision: "A - 新建 ViewportToolbar.vue"`, `status: mitigated`, `discussionStatus: closed`)
- ✅ 其余风险已缓解或接受，不阻塞实现阶段
