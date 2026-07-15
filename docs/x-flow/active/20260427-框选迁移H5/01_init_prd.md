---
req_id: 20260427-框选迁移H5
title: 框选业务逻辑从 viewer-sdk 迁移到 H5（创建驱动标注 v2 迭代）
priority: P1
created_at: 2026-04-27T16:10:00+08:00
keywords: [splat-studio, 框选迁移, viewer-sdk, SelectionManager, BoundsHighlightRenderer, SelectionOverlay, 架构纯化, 低层访问器, 技术债清理]
related_archives: [20260423-splat-studio-region-selection, 20260427-创建驱动标注]
iterates_from: 20260427-创建驱动标注
---

# 框选业务逻辑从 viewer-sdk 迁移到 H5

> **本需求是 active 工作流『20260427-创建驱动标注』的延伸迭代**：
> 上一轮迭代刚完成 IMPL_SELF_CHECK，明确"不动 SelectionManager"——本轮迭代正面解决该技术债，让 SDK 回归"通用 3D 场景查看器"职责。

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

把 SelectionManager + SelectionOverlay + BoundsHighlightRenderer **三件套整体迁移到 H5**，让架构清晰收敛：

- **SDK 侧**：只保留"加载场景 + 创造模式（FlyCamera）"两大核心能力 + 暴露低层访问器
- **H5 侧**：splat-studio 自己持有框选业务，从 SDK 拿 camera/scene/renderer/domElement 自行组装
- **行为契约**：用户可见的标注交互**完全不变**（创建驱动标注 v1 已建立的 UX 全部保留）

## 2. 用户角色

- **唯一角色**：splat-studio 的场景标注者（功能层无感知，本次是纯架构改造）
- **隐性受益方**：未来其他业务的 SDK 使用方（不再被迫看到无意义的框选 API）
- **开发者**：SDK 维护者 + H5 维护者（职责边界清晰化）

## 3. 功能需求

### 3.1 F-1：H5 侧承接框选三件套

**描述**：在 H5 splat-studio 下新建 `selection/` 目录，承接从 SDK 平移过来的三个文件。

**用户故事**：作为 splat-studio 的开发者，我希望框选相关代码就在 splat-studio 自己的目录下，修改时不再跨包跳转。

**优先级**：P0

**验收标准**：
- [ ] 新增 `packages/scene-operator-template/h5/src/pages/splat-studio/selection/` 目录
- [ ] 新增 `selection/selection-manager.ts`（从 SDK 平移；构造参数改为接收 `{ camera, renderer, scene, domElement, onSelectionCommitted, onStateChange }`，不再依赖 SDK 内部类型）
- [ ] 新增 `selection/selection-overlay.ts`（从 SDK 平移，逻辑完全一致）
- [ ] 新增 `selection/bounds-highlight-renderer.ts`（从 SDK 平移，逻辑完全一致）
- [ ] 新增 `selection/index.ts` 桶导出 + `SelectionAABB / SelectionState / HighlightLabel` 类型
- [ ] H5 侧三个文件的 `@changelog` 标注本次迁移来源（v1.0.0：从 viewer-sdk 平移；REQ: 20260427-框选迁移H5）

### 3.2 F-2：SDK 侧暴露 4 个低层访问器

**描述**：在 `ViewerSDK` 顶层新增 4 个 getter，让 H5 能拿到 Three.js 核心对象自行组装框选逻辑。

**优先级**：P0

**验收标准**：
- [ ] `ViewerSDK.getCamera(): THREE.PerspectiveCamera | null`
- [ ] `ViewerSDK.getScene(): THREE.Scene | null`
- [ ] `ViewerSDK.getRenderer(): THREE.WebGLRenderer | null`
- [ ] `ViewerSDK.getDomElement(): HTMLCanvasElement | null`（即 `renderer.domElement`）
- [ ] 4 个 getter 在场景未就绪时返回 `null`，对应 JSDoc 注明
- [ ] 实现策略：内部链路 `this.sceneManager?.getXxx()`；如 `SceneManager` 已有相应 getter 直接复用，如无则 DESIGN 阶段补加（PRD 阶段不展开"怎么做"）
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

### 3.4 F-4：H5 侧改造 Viewport 与 Store 联动

**描述**：把现有 `Viewport.vue` 中调用 SDK `creativeManager.setTool/onSelectionChange/highlightAABB` 等位置，改为本地 SelectionManager 实例。

**用户故事**：作为标注者，我框选 → 自动创建 Floor/Prop → 进 Inspector 编辑的端到端流程**完全不变**。

**优先级**：P0

**验收标准**：
- [ ] `Viewport.vue` 在 SDK init 完成、场景就绪后，从 SDK 拿 4 个低层对象，`new SelectionManager({...})` 实例化
- [ ] `editorStore.activeTool === 'region-select'` 切换时，调用本地 `selectionManager.setEnabled(true/false)`，**不再调** SDK 的 `setTool()`
- [ ] 框选 committed 回调直接写入 `sceneStore.setPendingSelection(aabb)`（保持现有 store 契约）
- [ ] ESC 取消（`requestCancelSelection()` 内）调用本地 `selectionManager.cancelSelection()`，不再走 SDK
- [ ] 选中已有 Floor/Prop 时，原本调 `creativeManager.highlightAABB()` 改为调用本地 `boundsHighlightRenderer.show(aabb, label)`
- [ ] H5 持有的 SelectionManager / BoundsHighlightRenderer 在 Viewport 卸载时正确 `dispose()`
- [ ] `pendingCreateKind` / `commitPendingAsFloor/Prop` / `discardPendingSelection` / `cancelSelectionTick` 等 store 字段与 action **一律不动**
- [ ] 用户端到端验收（参见 §8）100% 与上一轮『创建驱动标注』PRD §8 的 10 条流程**逐条等价**

### 3.5 F-5：移除 H5 对 SDK 框选 API 的所有引用

**描述**：全局清理 H5 代码中残留的 SDK 框选 API 引用。

**优先级**：P0

**验收标准**：
- [ ] H5 全局搜索 `creativeManager.setTool` / `creativeManager.onSelectionChange` / `creativeManager.onSelectionStateChange` / `creativeManager.highlightAABB` / `creativeManager.clearHighlight` / `creativeManager.getSelectionManager` 命中数 = 0
- [ ] H5 全局搜索 `from '@tencent/viewer-sdk'` 引入的 `SelectionManager / SelectionAABB / SelectionState / BoundsHighlightRenderer / SelectionOverlay / HighlightLabel / CreativeTool` 命中数 = 0（改为从 H5 本地 `selection/` 导入）
- [ ] `CreativeTool` 在 H5 内部仍可保留为 `editorStore.activeTool` 的 `'region-select' | 'select'` 字符串字面量，但**不再来自 SDK 包**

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

- **性能**：无影响（同样的代码逻辑，仅物理位置变化）
- **代码体量**：
  - SDK 净减少 ≈ 600 行（`selection-manager.ts` ~308 + `selection-overlay.ts` ~80 + `bounds-highlight-renderer.ts` ~222 + `creative-mode-manager.ts` 删除约 80 行）
  - H5 净增加 ≈ 620 行（三件套平移 + Viewport 改造约 30 行）
  - SDK 公开 API 净减 7 个、净增 4 个
- **构建/打包**：H5 项目体积应略增 ≈ 15KB（gzip 前），SDK 体积应略减 ≈ 15KB
- **兼容性**：本次为内部架构改造，对外（如其他可能依赖 SDK 的项目）造成 **Breaking Change**——所有 SelectionManager 等导出消失。需在 PR 描述显式标注

## 5. 约束与假设

### 5.1 强约束

- **不得破坏 active 工作流 v1 已合入的成果**：本需求是 v1 的延伸，所有 v1 引入的 store 字段（`pendingCreateKind / pendingSelection / cancelSelectionTick` 等）和 action 必须保留
- **viewer-sdk 仅暴露低层访问器**（Q3 决策）：SDK 不提供"框选模式开关""坐标投影服务"等中高层 API，H5 自行组装
- **CreativeModeManager 仍是创造模式编排者**：保留 `init/dispose/update`，只是不再编排 SelectionManager（H5 自己管）

### 5.2 假设（DESIGN 阶段需验证）

- [AI 推断] `SceneManager` 已有获取 camera/scene/renderer 的内部 getter，可直接被 ViewerSDK 4 个新 getter 复用；如无，DESIGN 阶段需补加（不是 PRD 范围）
- [AI 推断] H5 现行 `Viewport.vue` 已能在场景就绪时拿到 sdk 实例（v1 已建立），本次只是改变后续调用对象
- [AI 推断] 没有其他业务（除 splat-studio 外）正在使用 SDK 的 `SelectionManager` 等导出。如有，需该业务方知会迁移；目前 monorepo 内仅 splat-studio 使用

### 5.3 工作流编排假设

- 本需求作为 active 工作流『20260427-创建驱动标注』的 **v2 迭代**注入：
  - x-flow `state.json` 重新进入 DESIGN_EXPLORE 阶段（已有第二组 PENDING 占位符正好对应）
  - DESIGN/IMPL/TEST/ARCHIVE 完整走一遍
  - 如编排器要求独立 reqId，则新建 active 目录 `docs/x-flow/active/20260427-框选迁移H5/`，归档时与 v1 合并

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
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | 可能修改 | 如缺 camera/scene/renderer 公开 getter 则补加 |
| `packages/viewer-sdk/src/index.ts` 顶层 export | 可能修改 | 移除从 `creative/index.ts` 透出去的框选相关类型（如有顶层 re-export） |

### 6.3 新增文件（H5 侧）

| 文件 | 说明 |
|------|------|
| `packages/scene-operator-template/h5/src/pages/splat-studio/selection/selection-manager.ts` | 从 SDK 平移 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/selection/selection-overlay.ts` | 从 SDK 平移 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/selection/bounds-highlight-renderer.ts` | 从 SDK 平移 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/selection/index.ts` | 桶导出 |

### 6.4 修改文件（H5 侧）

| 文件 | 修改类型 | 说明 |
|------|---------|------|
| `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue` | 修改 | 改用本地 SelectionManager + BoundsHighlightRenderer，不再调 SDK 框选 API |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts` | 可能微调 | 如有引入 SDK 框选类型则改本地导入；store 业务字段不动 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/stores/editor.ts` | 可能微调 | 同上 |
| `packages/scene-operator-template/h5/src/pages/splat-studio/types/scene-config.ts` | 可能微调 | 同上 |

### 6.5 不受影响

- 数据库/接口变更：无
- 外部 API：无（SDK 公开 API 是 Breaking，但当前仅 H5 splat-studio 一个内部消费方）
- 用户可见行为：无（参见 F-6）

## 7. 开放问题

- [ ] **OQ-1**：`SceneManager` 是否已有 `getCamera/getScene/getRenderer` 公开 getter？— DESIGN_EXPLORE 阶段第一时间确认，决定 F-2 实现路径
- [ ] **OQ-2**：本需求是否在 active 工作流 `state.json` 内增量推进（共用 reqId），还是独立开新工作流？— x-smart-workflow 编排器接管时由其策略决定，PRD 阶段不预设
- [ ] **OQ-3**：H5 侧 `selection/` 目录的命名是否与现有 splat-studio 子模块约定一致？（已存在 `components/`、`stores/`、`utils/`、`types/`，新增 `selection/` 与平级）— DESIGN_ARCHITECT 阶段确认；如有约定要求收编到 `utils/selection/` 或 `services/selection/` 则微调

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
    - SDK 包构建产物中 `selection-manager.js` 等三个文件不存在
    - H5 包构建产物中 `selection/` 目录正常打入

## 9. 知识库参考

### 相关历史需求
- **20260423-splat-studio-region-selection**（已废弃但代码仍在）：原始建立 SelectionManager 的需求；本次完成其在物理位置上的归位
- **20260427-创建驱动标注**（active）：v1 迭代——交互改版（"先选后标"→"创建驱动"），明确不动 SelectionManager。本次 v2 迭代承接其留下的技术债

### 相关项目约定
- **INIT-001 / INIT-002**：viewer-sdk 是 monorepo 内的核心 SDK，采用管理器模式；本次迁移让 SDK 边界更纯粹
- **INIT-006**：SDK→H5 的依赖方向（H5 是消费方，SDK 不应反过来知道 H5 的业务概念）；本次正面修正这一原则违反

### 历史踩坑经验参考
- **EV-002**（模式分流三组清理 — 加载 + 每帧 + 全局监听）：本次迁移涉及 H5 自管 pointer 监听，必须确认 `setEnabled(false)` 同时清理 listener、状态机、overlay、highlight 三组资源（SelectionManager 已实现，平移时不丢失）
- **EV-007**（OrbitControlManager.handleMouseDown 重新激活）：迁移到 H5 后，H5 直接监听 `domElement` 上的 pointer 事件，不再受 SDK 的 EventManager 链路干扰；但需确认 SDK 内 OrbitControlManager 在 creative 模式下已禁用（v1 已做），否则 mousedown 会被双方抢占
- **LL-006**（ViewerSDK.init 自管 canvas）：H5 拿 `getDomElement()` 时必须在 SDK init 完成后；否则拿到 null。需在 Viewport 现有的"等场景就绪"时序基础上再校验
- **LL-005**（Vue3 async watch 时序）：F-4 中 Viewport 实例化 SelectionManager 的时机如果走 `watch(sceneReady)` 异步分支，需注意 nextTick + setTimeout(0) 的两步等待
- **EV-005**（XZ 平面 AABB 检测）：SelectionManager 已实现 XZ 投影逻辑，平移时不得改动该决策

### 飞轮可借鉴的盲区分析（来自 EV-004）
- 上一轮 v1 的风险预测命中率为 0/5；本需求 DESIGN 阶段必须特别警惕"看似纯平移实则隐含语义漂移"的盲区，例如：
  - SelectionOverlay 的 `container = domElement.parentElement` 在 SDK 上下文中是 SDK 容器，迁到 H5 后 `parentElement` 变成 Viewport.vue 的 DOM，需确认坐标计算依然正确
  - BoundsHighlightRenderer 直接 `scene.add(group)`，迁移后是同一个 scene 还是 H5 自己拿到的 scene？需要确认是同一引用
