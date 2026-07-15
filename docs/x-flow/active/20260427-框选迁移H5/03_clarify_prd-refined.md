---
req_id: 20260427-框选迁移H5
title: 框选业务逻辑从 viewer-sdk 迁移到 H5（创建驱动标注 v2 迭代）
priority: P1
created_at: 2026-04-27T16:10:00+08:00
refined_at: 2026-04-27T16:18:00+08:00
keywords: [splat-studio, 框选迁移, viewer-sdk, useSelection, Vue-Composable, SelectionManager, BoundsHighlightRenderer, SelectionOverlay, 架构纯化, 低层访问器, 技术债清理]
related_archives: [20260423-splat-studio-region-selection, 20260427-创建驱动标注]
iterates_from: 20260427-创建驱动标注
clarify_rounds: 1
clarify_changes: 4
---

# 框选业务逻辑从 viewer-sdk 迁移到 H5（精化版）

> **本需求是 active 工作流『20260427-创建驱动标注』的延伸迭代**：
> 上一轮迭代刚完成 IMPL_SELF_CHECK，明确"不动 SelectionManager"——本轮迭代正面解决该技术债，让 SDK 回归"通用 3D 场景查看器"职责。

> **[澄清版本变更]**：v1 → v2 共修订 4 处（详见各章节 [澄清] 标注 + §11 澄清结论汇总）

## 1. 背景与目标

### 1.1 背景

当前 viewer-sdk 的 `creative/` 目录承载了大量**与 splat-studio 标注业务强耦合**的逻辑：

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/
├── creative-mode-manager.ts       ← SDK 核心：编排 FlyCamera + 工具切换
├── fly-camera-controller.ts       ← SDK 核心：自由飞行相机控制
├── selection-manager.ts           ← 业务层：框选状态机 + 地面投影 + AABB（标注业务专用）
├── selection-overlay.ts           ← 业务层：2D 黄色虚线 DOM 叠加（标注 UI 风格）
├── bounds-highlight-renderer.ts   ← 业务层：unlabeled/floor/prop 三色高亮（标注语义专用）
└── index.ts
```

**SelectionManager / SelectionOverlay / BoundsHighlightRenderer 三件套**：
- 概念上属于 splat-studio 标注业务（`unlabeled / floor / prop` 是标注语义）
- 物理位置在 SDK 中（历史上为图省事直接放 SDK）
- 通过 `CreativeModeManager.setTool('region-select')` + `onSelectionChange()` 回调与 H5 联动

### 1.2 问题

1. **职责越界**：SDK 不应知道"标注"概念，更不应携带 `unlabeled/floor/prop` 三色语义
2. **复用阻塞**：其他业务（非标注场景）使用创造模式时被迫接收一堆无意义的框选 API
3. **演进割裂**：上一轮 active 工作流『创建驱动标注』在 H5 引入 `pendingCreateKind`，但 SDK 中又有 `selectionStateChangeCallback`，两端各管一半状态机，未来变更要双向同步
4. **已沉淀踩坑成本**：EV-002（模式分流三组清理）、EV-007（OrbitControlManager 重新激活覆盖）等历史教训表明，跨 SDK/H5 的状态机分流极易出错

### 1.3 目标

把 SelectionManager + SelectionOverlay + BoundsHighlightRenderer **三件套整体迁移到 H5**，并以 **Vue Composable** 形式对外暴露，让架构清晰收敛：

- **SDK 侧**：只保留"加载场景 + 创造模式（FlyCamera）"两大核心能力 + 暴露低层访问器
- **H5 侧**：splat-studio 自己持有框选业务，从 SDK 拿 camera/scene/renderer/domElement 自行组装；对外通过 `useSelection()` Composable 提供能力
- **行为契约**：用户可见的标注交互**完全不变**（创建驱动标注 v1 已建立的 UX 全部保留）

## 2. 用户角色

- **唯一角色**：splat-studio 的场景标注者（功能层无感知，本次是纯架构改造）
- **隐性受益方**：未来其他业务的 SDK 使用方（不再被迫看到无意义的框选 API）
- **开发者**：SDK 维护者 + H5 维护者（职责边界清晰化）

## 3. 功能需求

### 3.1 F-1：H5 侧承接框选三件套并封装为 Vue Composable

> **[澄清]** Q4 决策：从"裸 TS 类的 `selection/` 目录"改为 **Vue Composable 封装**。

**描述**：在 H5 splat-studio 下新建 `composables/useSelection/` 目录，承接从 SDK 平移过来的三个文件，并新增 Composable 入口对外暴露。

**用户故事**：作为 splat-studio 的开发者，我希望框选能力通过 `useSelection()` Composable 一行代码引入到 Viewport，自动管理生命周期，无需手动 init/dispose。

**优先级**：P0

**验收标准**：
- [ ] 新增目录 `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/`
- [ ] 新增 `useSelection/selection-manager.ts`（从 SDK 平移；构造参数改为接收 `{ camera, renderer, scene, domElement, onSelectionCommitted, onStateChange }`）
- [ ] 新增 `useSelection/selection-overlay.ts`（从 SDK 平移，逻辑一致）
- [ ] 新增 `useSelection/bounds-highlight-renderer.ts`（从 SDK 平移，逻辑一致）
- [ ] 新增 `useSelection/useSelection.ts` 作为 Composable 入口，签名（DESIGN 阶段可微调字段名）：
  ```ts
  export function useSelection(options: {
    sdk: Ref<ViewerSDK | null> | ViewerSDK;
    enabled?: Ref<boolean>;                    // 响应式 enable/disable，用 watch 联动 setEnabled
    onCommitted?: (aabb: SelectionAABB) => void;
    onStateChange?: (state: SelectionState) => void;
  }): {
    setEnabled: (enabled: boolean) => void;    // 命令式 fallback
    cancelSelection: () => void;
    commitSelection: () => void;
    highlightAABB: (aabb: SelectionAABB, label: HighlightLabel) => void;
    clearHighlight: () => void;
    currentAABB: ComputedRef<SelectionAABB | null>;
    state: ComputedRef<SelectionState>;
  }
  ```
- [ ] Composable 内置 `onMounted` 时机检查 sdk 就绪后实例化 SelectionManager + 独立 BoundsHighlightRenderer；`onBeforeUnmount` 自动 dispose
- [ ] 新增 `useSelection/index.ts` 桶导出 `useSelection` + 类型 `SelectionAABB / SelectionState / HighlightLabel`
- [ ] **底层三件套类不对外导出**（仅 useSelection 内部使用），避免 H5 其他位置直接 new 实例绕过 Composable
- [ ] H5 侧三个底层文件的 `@changelog` 标注本次迁移来源（v1.0.0：从 viewer-sdk 平移；REQ: 20260427-框选迁移H5）

### 3.2 F-2：SDK 侧暴露 4 个低层访问器

> **[澄清]** Q1 决策：实施路径推迟到 DESIGN_EXPLORE。Q2 决策：类型签名锁定为具体强类型（与 v1 PRD 完全一致）。

**描述**：在 `ViewerSDK` 顶层新增 4 个 getter，让 H5 能拿到 Three.js 核心对象自行组装框选逻辑。

**优先级**：P0

**验收标准**：
- [ ] `ViewerSDK.getCamera(): THREE.PerspectiveCamera | null` ✅ 签名锁定
- [ ] `ViewerSDK.getScene(): THREE.Scene | null` ✅ 签名锁定
- [ ] `ViewerSDK.getRenderer(): THREE.WebGLRenderer | null` ✅ 签名锁定
- [ ] `ViewerSDK.getDomElement(): HTMLCanvasElement | null` ✅ 签名锁定
- [ ] 4 个 getter 在场景未就绪时返回 `null`，对应 JSDoc 注明
- [ ] **实现路径**（DESIGN_EXPLORE 阶段决策）：
  - 由 DESIGN_EXPLORE 优先读取 `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` 检查现有 getter
  - 在技术设计文档中给出最终方案（直接转发 / 部分补加 / 全部补加）
  - 该探索属于 P0 探索项，搜索预算上限 2 次（仅 read_file 不需要 grep）
- [ ] 4 个 getter 的 JSDoc **明确声明使用契约**：返回值仅用于读取/挂载 DOM 事件；H5 不应改写 camera/renderer 的核心配置

### 3.3 F-3：SDK 侧删除框选业务代码

**描述**：删除 SDK creative/ 目录下的三个业务文件 + 清理 `CreativeModeManager` 内的框选相关 API。

**优先级**：P0

**验收标准**：
- [ ] 删除 `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/selection-manager.ts`
- [ ] 删除 `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/selection-overlay.ts`
- [ ] 删除 `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/bounds-highlight-renderer.ts`
- [ ] `creative-mode-manager.ts` 删除以下成员：
  - `selectionManager` / `highlightRenderer` 字段
  - `setTool()` / `getActiveTool()` / `getSelectionManager()` 方法
  - `onSelectionChange()` / `onSelectionStateChange()` 方法
  - `highlightAABB()` / `clearHighlight()` 方法
  - `selectionChangeCallback` / `selectionStateChangeCallback` 字段
  - `activeTool` 字段（含 `private activateTool/deactivateTool` 私有逻辑）
  - 与 SelectionManager 联动的 `init()` 内的步骤 3、4
- [ ] `CreativeTool` 类型定义删除（FlyCameraController 不需要"工具"概念）
- [ ] `creative/index.ts` 仅导出 `CreativeModeManager / FlyCameraController` 及 `CameraMode / FlyCameraConfig` 类型
- [ ] **保留**：`CreativeModeManager` 的 `init() / dispose() / update() / getCameraMode() / getFlyCameraController() / setupInitialCameraLook()` 全部不动
- [ ] **保留**：`FlyCameraController` 完全不动

### 3.4 F-4：H5 侧改造 Viewport 与 Store 联动（基于 useSelection）

> **[澄清]** Q4 决策：Viewport 通过 `useSelection()` Composable 引入框选能力，不再 `new SelectionManager()`。

**描述**：把现有 `Viewport.vue` 中调用 SDK `creativeManager.setTool/onSelectionChange/highlightAABB` 等位置，改为 `useSelection()` Composable 提供的能力。

**用户故事**：作为标注者，我框选 → 自动创建 Floor/Prop → 进 Inspector 编辑的端到端流程**完全不变**。

**优先级**：P0

**验收标准**：
- [ ] `Viewport.vue` 在 setup 中调用 `useSelection({ sdk, enabled, onCommitted, onStateChange })`
  - `sdk` 传入 Viewport 持有的 viewerSdk 实例（或 ref）
  - `enabled` 传入 `computed(() => editorStore.activeTool === 'region-select')`，Composable 内部 watch 它驱动底层 setEnabled
  - `onCommitted` 直接写入 `sceneStore.setPendingSelection(aabb)`
- [ ] **不再调用** SDK 的 `creativeManager.setTool() / onSelectionChange() / highlightAABB()` 等任何框选相关 API
- [ ] ESC 取消（`requestCancelSelection()` 内）调用 `useSelection` 返回的 `cancelSelection()`，不再走 SDK
- [ ] 选中已有 Floor/Prop 时，原本调 `creativeManager.highlightAABB()` 改为调用 `useSelection` 返回的 `highlightAABB(aabb, label)`
- [ ] Viewport 卸载时**无需**手动 dispose（Composable 的 `onBeforeUnmount` 自动处理）
- [ ] `pendingCreateKind` / `commitPendingAsFloor/Prop` / `discardPendingSelection` / `cancelSelectionTick` 等 store 字段与 action **一律不动**
- [ ] 用户端到端验收（参见 §8）100% 与上一轮『创建驱动标注』PRD §8 的 10 条流程**逐条等价**

### 3.5 F-5：移除 H5 对 SDK 框选 API 的所有引用

**描述**：全局清理 H5 代码中残留的 SDK 框选 API 引用。

**优先级**：P0

**验收标准**：
- [ ] H5 全局搜索 `creativeManager.setTool` / `creativeManager.onSelectionChange` / `creativeManager.onSelectionStateChange` / `creativeManager.highlightAABB` / `creativeManager.clearHighlight` / `creativeManager.getSelectionManager` 命中数 = 0
- [ ] H5 全局搜索 `from '@tencent/viewer-sdk'` 引入的 `SelectionManager / SelectionAABB / SelectionState / BoundsHighlightRenderer / SelectionOverlay / HighlightLabel / CreativeTool` 命中数 = 0（改为从 `composables/useSelection` 本地导入类型）
- [ ] `editorStore.activeTool` 字段类型仍可使用 `'region-select' | 'select'` 字符串字面量，但**不再来自 SDK 包导入**

### 3.6 F-6：保留 v1 已建立的所有交互契约（防回归）

**描述**：本需求是纯架构改造，所有用户可见行为必须 1:1 保持。

**优先级**：P0

**验收标准**：
- [ ] HierarchyPanel 4 处『+新增地面/对象』入口行为不变（点击 → 光标变十字 → 框完自动创建 → 选中 → Inspector 展开）
- [ ] ESC 双档语义不变（第一档取消框选，第二档退出 region-select 工具回到 select）
- [ ] `pendingCreateKind` 意图覆盖语义不变（先点 Floor 再点 Prop → 框出来是 Prop）
- [ ] 框选时的视觉表现不变（黄色虚线 2D 叠加 + 黄色 3D AABB 高亮）
- [ ] 选中已有 Floor/Prop 时的高亮颜色不变（floor 绿色实线 / prop 蓝色实线）
- [ ] 导出的 `scene-config.json` 结构 100% 不变

## 4. 非功能需求

- **性能**：无影响（同样的代码逻辑，仅物理位置变化 + 一层 Composable 包装）
- **代码体量**：
  - SDK 净减少 ≈ 600 行（`selection-manager.ts` ~308 + `selection-overlay.ts` ~80 + `bounds-highlight-renderer.ts` ~222 + `creative-mode-manager.ts` 删除约 80 行）
  - H5 净增加 ≈ 700 行（三件套平移 ~620 + useSelection.ts 包装 ~50 + Viewport 改造 ~30）
  - SDK 公开 API 净减 7 个、净增 4 个
- **构建/打包**：H5 项目体积应略增 ≈ 18KB（gzip 前），SDK 体积应略减 ≈ 15KB
- **兼容性**：本次为内部架构改造，对外（如其他可能依赖 SDK 的项目）造成 **Breaking Change**——所有 SelectionManager 等导出消失。**[澄清]** Q3 已确认仅 splat-studio 一个消费方，无需兼容层

## 5. 约束与假设

### 5.1 强约束

- **不得破坏 active 工作流 v1 已合入的成果**：本需求是 v1 的延伸，所有 v1 引入的 store 字段（`pendingCreateKind / pendingSelection / cancelSelectionTick` 等）和 action 必须保留
- **viewer-sdk 仅暴露低层访问器**（Q3 决策）：SDK 不提供"框选模式开关""坐标投影服务"等中高层 API，H5 自行组装
- **CreativeModeManager 仍是创造模式编排者**：保留 `init/dispose/update`，只是不再编排 SelectionManager（H5 自己管）
- **[澄清新增]** **H5 框选能力以 Composable 为唯一对外形态**：底层三件套类不向 splat-studio 之外的代码暴露；同 splat-studio 内部其他位置如需用框选能力，也必须通过 useSelection（避免多实例并存）

### 5.2 假设

- **[已确认]** [Q3] 监 monorepo 内仅 splat-studio 使用 SDK 的框选导出 — 无需兼容层、无需迁移其他消费方
- **[澄清待 DESIGN 验证]** [Q1] `SceneManager` 的现有 getter 状况 — DESIGN_EXPLORE 阶段第一时间读取 `scene-manager.ts` 决策最终实现路径
- **[AI 推断]** H5 现行 `Viewport.vue` 已能在场景就绪时拿到 sdk 实例（v1 已建立），本次只是改变后续调用对象

### 5.3 工作流编排假设

- 本需求作为 active 工作流『20260427-创建驱动标注』的 **v2 迭代**注入：
  - 编排器 INIT 阶段已决议为 **独立 reqId**（`20260427-框选迁移H5`），与 v1 并行存在于 active 中
  - DESIGN/IMPL/TEST/ARCHIVE 完整走一遍
  - 与 v1 共享 Git 分支 `feat/splat-studio`（INIT 阶段决策 B）

## 6. 影响范围

### 6.1 删除文件（SDK 侧）

| 文件 |
|------|
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/selection-manager.ts` |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/selection-overlay.ts` |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/bounds-highlight-renderer.ts` |

### 6.2 修改文件（SDK 侧）

| 文件 | 修改类型 | 说明 |
|------|---------|------|
| `packages/viewer-sdk/src/sdk/index.ts` | 修改 | 新增 `getCamera/getScene/getRenderer/getDomElement` 4 个公开 getter；`@changelog` 追加 v1.2.0 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts` | 修改 | 删除 SelectionManager + 工具切换全部代码；`@changelog` 追加 v3.0.0（Breaking Change） |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/index.ts` | 修改 | 删除 SelectionManager / BoundsHighlightRenderer / SelectionOverlay 及类型导出；`@changelog` 追加 v2.0.0 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | 可能修改 | 由 DESIGN_EXPLORE 决策（缺则补 getter） |
| `packages/viewer-sdk/src/index.ts` 顶层 export | 可能修改 | 移除从 `creative/index.ts` 透出去的框选相关类型（如有顶层 re-export） |

### 6.3 新增文件（H5 侧）

> **[澄清]** Q4 决策：目录改名为 `composables/useSelection/`

| 文件 | 说明 |
|------|------|
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/selection-manager.ts` | 从 SDK 平移（底层类，不对外） |
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/selection-overlay.ts` | 从 SDK 平移（底层类，不对外） |
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/bounds-highlight-renderer.ts` | 从 SDK 平移（底层类，不对外） |
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/useSelection.ts` | **Composable 入口（对外）** |
| `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/index.ts` | 桶导出 useSelection + 类型 |

### 6.4 修改文件（H5 侧）

| 文件 | 修改类型 | 说明 |
|------|---------|------|
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue` | 修改 | 改用 `useSelection()` Composable，不再调 SDK 框选 API |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts` | 可能微调 | 如有引入 SDK 框选类型则改本地导入；store 业务字段不动 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/editor.ts` | 可能微调 | 同上 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/types/scene-config.ts` | 可能微调 | 同上 |

### 6.5 不受影响

- 数据库/接口变更：无
- 外部 API：无（SDK 公开 API 是 Breaking，但 [Q3 已确认] 当前仅 H5 splat-studio 一个内部消费方）
- 用户可见行为：无（参见 F-6）

## 7. 开放问题

- [x] ~~**OQ-1**~~ → CLARIFY Q1 已决议：DESIGN_EXPLORE 阶段读取 `scene-manager.ts` 决策最终实现路径
- [x] ~~**OQ-2**~~ → INIT 阶段已决议：独立 reqId `20260427-框选迁移H5`
- [x] ~~**OQ-3**~~ → CLARIFY Q4 已决议：`composables/useSelection/` Vue Composable 形态
- [ ] **新 OQ-4**（DESIGN_ARCHITECT 阶段需细化）：Composable 的 `enabled` 参数采用 `Ref<boolean>` 响应式输入还是命令式 setEnabled() 方法？PRD 当前预设两者并存（响应式优先 + 命令式 fallback），DESIGN 阶段可微调

## 8. 验收总流程（端到端）

> **关键原则**：本流程必须与 active 工作流 v1 的 §8 流程（"创建驱动标注"）**逐条等价**。任何用户可见差异都视为回归 bug。

1. 启动 splat-studio，加载一个场景 → SDK init 成功，Viewport 中可见高斯泼溅画面
2. **看不到底部工具栏**（v1 已删），**按 B 键无任何反应**（v1 已移除）
3. HierarchyPanel → Floor 分组空态 → 点「新增第一个地面」
4. Viewport 光标变十字；StatusBar 或顶部出现"正在新增地面…"提示；HierarchyPanel 上对应按钮显示激活态
5. 在 Viewport 里拖拽一块矩形区域 → **黄色虚线 2D 叠加层**实时显示拖拽区域，**黄色 3D AABB 高亮框**实时投影到地面
6. 松开鼠标 → 立刻：（a）一条 Floor 记录出现在 HierarchyPanel Floor 分组中（b）该记录被选中（c）InspectorPanel 展开显示其 bounds/position/dimensions（d）3D 高亮框颜色从黄色虚线变为**绿色实线**（floor 颜色）
7. 在 Inspector 里微调数值 → 高亮框跟随更新 ✅
8. 重复 3-7 但点「+新增对象」/「新增第一个对象」→ Prop 分支走通，提交后高亮框为**蓝色实线**（prop 颜色）
9. 在步骤 4 后按 ESC → 恢复 select 工具、无记录创建、无报错、`pendingCreateKind` 清零
10. **意图覆盖**：步骤 4 后再点「+新增对象」→ 激活态迁移到 Prop 入口，`pendingCreateKind` 从 'floor' 变为 'prop'
11. **架构验收**（开发者视角）：
    - 全局搜索 `creativeManager.setTool` 等 6 个 SDK 框选 API 命中数 = 0
    - 全局搜索 `from '@tencent/viewer-sdk'` 引入 SelectionManager 等命中数 = 0
    - SDK 包构建产物中 `selection-manager.js` 等三个文件不存在
    - H5 包构建产物中 `composables/useSelection/` 目录正常打入
    - Viewport.vue 中只有 `useSelection()` 一处引入框选能力，无 `new SelectionManager()` 直接 new

## 9. 知识库参考

### 相关历史需求
- **20260423-splat-studio-region-selection**（已废弃但代码仍在）：原始建立 SelectionManager 的需求；本次完成其在物理位置上的归位
- **20260427-创建驱动标注**（active）：v1 迭代——交互改版（"先选后标"→"创建驱动"），明确不动 SelectionManager。本次 v2 迭代承接其留下的技术债

### 相关项目约定
- **INIT-001 / INIT-002**：viewer-sdk 是 monorepo 内的核心 SDK，采用管理器模式；本次迁移让 SDK 边界更纯粹
- **INIT-005**：H5 是 Vue3 应用，Composable 是 Vue3 推荐的逻辑复用模式；F-1 改用 Composable 与该约定对齐
- **INIT-006**：SDK→H5 的依赖方向（H5 是消费方，SDK 不应反过来知道 H5 的业务概念）；本次正面修正这一原则违反

### 历史踩坑经验参考
- **EV-002**（模式分流三组清理 — 加载 + 每帧 + 全局监听）：本次迁移涉及 H5 自管 pointer 监听，必须确认 `setEnabled(false)` 同时清理 listener、状态机、overlay、highlight 三组资源（SelectionManager 已实现，平移时不丢失）
- **EV-007**（OrbitControlManager.handleMouseDown 重新激活）：迁移到 H5 后，H5 直接监听 `domElement` 上的 pointer 事件，不再受 SDK 的 EventManager 链路干扰；但需确认 SDK 内 OrbitControlManager 在 creative 模式下已禁用（v1 已做），否则 mousedown 会被双方抢占
- **LL-006**（ViewerSDK.init 自管 canvas）：H5 拿 `getDomElement()` 时必须在 SDK init 完成后；否则拿到 null。Composable 的 `onMounted` 钩子内必须有"等 sdk 就绪"的逻辑（如 watch sdk.uiState.isSceneReady）
- **LL-005**（Vue3 async watch 时序）：useSelection Composable 内部如果用 watch 监听 sdk 就绪状态，需注意 nextTick + setTimeout(0) 的两步等待
- **LL-004**（Pinia setup-store return 一次写完）：本次 useSelection 不是 store，不受影响；但 Viewport 改造时如果触及 sceneStore 的 watch 链，需注意维持 v1 已建立的 setup return 一次性结构
- **EV-005**（XZ 平面 AABB 检测）：SelectionManager 已实现 XZ 投影逻辑，平移时不得改动该决策

### 飞轮可借鉴的盲区分析（来自 EV-004）
- 上一轮 v1 的风险预测命中率为 0/5；本需求 DESIGN 阶段必须特别警惕"看似纯平移实则隐含语义漂移"的盲区，例如：
  - **SelectionOverlay 的 `container = domElement.parentElement`** 在 SDK 上下文中是 SDK 容器，迁到 H5 后 `parentElement` 变成 Viewport.vue 的 DOM 包装层，需确认坐标计算依然正确
  - **BoundsHighlightRenderer 直接 `scene.add(group)`**，迁移后 H5 拿到的 scene 必须与 SDK 内部 SceneManager 持有的 scene 是**同一引用**（不是副本），否则 3D 高亮框完全看不见
  - **Composable 的生命周期与 SDK init 时序竞态**：useSelection 在 setup 阶段调用，但 sdk.getCamera() 此时可能为 null；必须有显式的"等就绪 + 重试"机制

## 10. 评估指标（用于 ARCHIVE 阶段反向校准）

为防止重蹈 v1 风险预测 0/5 的覆辙，本次 DESIGN_ARCHITECT 阶段需对以下 5 个真实可能的失败模式做显式预测：

1. **R-MIG-001**：SelectionOverlay 在 H5 容器层级下 `parentElement` 偏移导致 2D 拖拽矩形位置错乱
2. **R-MIG-002**：BoundsHighlightRenderer 在 H5 拿到的 scene 引用与 SDK 内部 scene 不同 → 高亮不可见
3. **R-MIG-003**：useSelection 在 sdk 未就绪时调用 getCamera/getScene 返回 null，未做重试导致功能 silently 失效
4. **R-MIG-004**：删除 CreativeModeManager.setTool 后，FlyCamera 的左右键分配（v1 region-select 时把左键让给框选）的状态没人接管，导致 FlyCamera 始终用左键旋转 → 用户拖不出选区
5. **R-MIG-005**：Viewport.vue 中 v1 的 `editorStore.activeTool === 'region-select'` watch 链路改成响应式 enabled 后，watch 顺序与 v1 不一致 → ESC 双档语义错乱

ARCHIVE 阶段需逐条对比：预测中了几条、漏了几条、误报几条。

## 11. 澄清结论汇总

| 编号 | 问题 | 决议 | 影响章节 |
|------|------|------|---------|
| Q1 | F-2 SDK 4 个 getter 实现路径 | DESIGN_EXPLORE 阶段读 scene-manager.ts 决策 | §3.2、§5.2、§7 OQ-1 关闭 |
| Q2 | F-2 4 个 getter 类型签名 | 强类型混合方案（与 v1 PRD 一致） | §3.2 验收标准锁定 |
| Q3 | 其他模块对 SDK 框选导出依赖 | 仅 splat-studio 使用，无需兼容层 | §4、§5.2、§6.5 |
| Q4 | H5 框选三件套形态与位置 | Vue Composable `composables/useSelection/` | §3.1、§3.4、§6.3、§7 OQ-3 关闭，新增 OQ-4 |
