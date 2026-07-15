---
req_id: 20260424-resource机制移除
title: 移除 Resource 机制，运行时对象下沉到 Module.state
priority: P0
created_at: 2026-04-24T10:50:00+08:00
keywords:
  - ECS
  - Resource
  - 反冗余
  - RendererModule
  - ViewportModule
  - getModule
  - __resource
  - API 表面最小化
  - 职责分离
related_archives:
  - 20260422-渲染视口ECS模块
iterates_from: 20260422-渲染视口ECS模块
---

# 移除 Resource 机制，运行时对象下沉到 Module.state

## 1. 背景与目标

### 1.1 背景

需求 `20260422-渲染视口ECS模块` 在 CORR-008 阶段确立了"heavy 对象（scene/renderer/labelRenderer）在 `RendererModule.create` 中实例化，并通过 `setResource(SceneResource, scene)` 注册到全局 Resource 表 `ctx.__resource`"的模式。当前存在两条平行的对象共享通道：

1. **Module.state 通道**：`getModule(ctx, RendererModule).state.scene` — class implements 的原生机制
2. **Resource 通道**：`getResource(ctx, SceneResource)` / `ctx.__resource.get(SceneResource)` — 参照 thirdroom `defineResource` 遗留

两套机制并存导致：
- 同一对象 `scene` 有两个获取入口，System/Adapter 的调用方式不统一
- `__resource: Map<ResourceId, unknown>` 在 `EngineContext/GameContext` 上增加了一个仅存 1~3 个条目的运行期字段
- thirdroom 的 Resource 系统本质服务于多线程 `RemoteResource` 定义（schema + tripleBuffer），在本项目单线程语境下退化为"带全局索引的 Map"，与 `getModule` 功能重叠

### 1.2 目标

- **G1**: 彻底删除 Resource 机制的全部 API 与类型定义（`setResource`/`getResource`/`removeResource`/`hasResource`/`ResourceId`/`SceneResource` 等所有常量）
- **G2**: 从 `EngineContext` / `GameContext` 中移除 `__resource` 属性字段
- **G3**: 共享运行时对象按**职责归属**下沉到对应 Module 的 state：
  - `scene` / `renderer` / `labelRenderer` → `RendererModule.state`
  - `camera` / `orbitControls` → `ViewportModule.state`
- **G4**: 所有跨模块访问统一通过 `getModule(ctx, XxxModule).state.*`（最薄接口，不新增 static getter）
- **G5**: 废弃/删除 CORR-008 新增的 `RendererModule.getScene(ctx)` 静态方法（与 G4 原则冲突）
- **G6**: `scene-manager.ts` 保留 63+ 处 `this.scene` / `this.renderer` / `this.labelRenderer` / `this.camera` 缓存字段，仅在 `bootstrap()` 中改为从 Module.state 回填（定义断言 `!`），调用点零改动
- **G7**: 所有现有外部 SDK API（`getRenderer()` / `getCamera()` / `handleResize()` 等）保持向后兼容

---

## 2. 功能需求

### 2.1 F1：删除 Resource 机制（P0）

- **描述**：移除 `types/ecs.ts`（或 Resource 所在文件）中与 Resource 相关的全部导出和内部定义
- **用户故事**：作为 viewer-sdk 维护者，我希望项目只保留一套对象共享机制（`getModule`），以便降低 API 表面复杂度，避免新人面对两条等价通道时的选择困扰
- **优先级**：P0
- **验收标准**：
  - [ ] `setResource` / `getResource` / `removeResource` / `hasResource` 导出函数在 `types/ecs.ts` 中全部删除
  - [ ] `ResourceId` 类型别名删除
  - [ ] 所有 Resource 常量（`SceneResource`、如有 `CameraResource`/`RendererResource` 等）从声明处删除
  - [ ] 全仓 `grep "setResource\|getResource\|SceneResource\|ResourceId"` 零命中（除本 PRD 与归档文档外）
  - [ ] `types/engine.ts` 中 `EngineContext` / `GameContext` 接口的 `__resource` 字段删除
  - [ ] `scene-manager.ts` 中 `WebEngine` 类的 `__resource: Map<...>` 字段初始化代码删除
  - [ ] `tsc --noEmit` 涉及文件零编译错误

### 2.2 F2：RendererModule.state 扩展（P0）

- **描述**：`RendererModuleState` 保留 CORR-008 新增的 `scene` / `renderer` / `labelRenderer` 字段作为唯一权威来源
- **优先级**：P0
- **验收标准**：
  - [ ] `RendererModuleState` 包含 `scene: THREE.Scene` / `renderer: THREE.WebGLRenderer` / `labelRenderer: CSS2DLabelRenderer` 字段
  - [ ] `RendererModule.create(ctx)` 中完成三者实例化并作为 state 返回（不再调用 `setResource(SceneResource, scene)`）
  - [ ] 删除 `RendererModule.getScene(ctx)` 静态方法（与 G4 最薄接口原则冲突）
  - [ ] 其他 System/Adapter 获取 scene 的统一写法：`const { scene } = getModule(ctx, RendererModule).state`

### 2.3 F3：ViewportModule.state 保留 camera/orbitControls（P0）

- **描述**：`ViewportModuleState` 维持现状，`camera` 和 `orbitControls` 留在此处，不跨模块搬家
- **优先级**：P0
- **验收标准**：
  - [ ] `ViewportModuleState` 包含 `camera: THREE.PerspectiveCamera` 和 `orbitControls: OrbitControls`（或等价字段）
  - [ ] 其他 System/Adapter 获取 camera 的统一写法：`const { camera } = getModule(ctx, ViewportModule).state`
  - [ ] `ViewportModule.getCamera(ctx)` 静态方法如存在 → 评估是否一并删除以贯彻 G4（待实现阶段结合当前代码决定，若保留需在实现阶段给出理由）

### 2.4 F4：scene-manager.ts 缓存字段保留策略（P0）

- **描述**：`WebEngine` 类的 `this.scene` / `this.renderer` / `this.labelRenderer` / `this.camera` 字段保留为 definite assertion，仅改回填来源
- **优先级**：P0
- **验收标准**：
  - [ ] `this.scene!` / `this.renderer!` / `this.labelRenderer!` / `this.camera!` 字段声明保留
  - [ ] `bootstrap()` 中回填逻辑改为：
    ```typescript
    const rendererState = getModule(this.gameContext, RendererModule).state;
    this.scene = rendererState.scene;
    this.renderer = rendererState.renderer;
    this.labelRenderer = rendererState.labelRenderer;
    const viewportState = getModule(this.gameContext, ViewportModule).state;
    this.camera = viewportState.camera;
    ```
  - [ ] 现有 63+ 处 `this.scene` / `this.renderer` / `this.camera` 的业务调用点**零改动**
  - [ ] `orbitControls` 如在 scene-manager 有缓存字段，同步从 ViewportModule.state 回填

### 2.5 F5：System/Adapter 调用点改造（P0）

- **描述**：项目内所有使用 `getResource(ctx, SceneResource)` / `getResource(ctx, CameraResource)` 等的调用点改为 `getModule(ctx, XxxModule).state.*`
- **优先级**：P0
- **验收标准**：
  - [ ] 9 个 Adapter 文件（character/physics/npc/npc-system/debug/cloud/4dgs/orbit-control/gaussian-splatting）如有 Resource 读取点，全部改写
  - [ ] `RendererInitSystem` / `ViewportInitSystem` 等模块内部 System 如有 Resource 写入点（`setResource`），改为直接写 `state.scene = new Scene()`（或在 `create()` 返回值中一次性构造）
  - [ ] 全仓编译通过，启动冒烟 `:8080` dev server 正常渲染

### 2.6 F6：getModule 错误消息更新（P1）

- **描述**：`getModule` 在模块未注册时抛出的错误消息如提及 Resource，需同步更新
- **优先级**：P1
- **验收标准**：
  - [ ] 错误消息准确反映当前架构（仅 Module，无 Resource）

---

## 3. 非功能需求

- **性能**：零性能影响（同一 Map 查找，路径长度相同）
- **向后兼容**：外部 SDK API（`viewerSDK.getRenderer()` / `.getCamera()` / `.handleResize()`）保持签名和行为不变
- **内部 Breaking Change**：`setResource`/`getResource` 不再可用；如有用户代码（不太可能，因为这是 v2.x 短期 API）直接调用需同步改造 — 影响面：零（Resource 机制在本次迭代之前仅服务于 20260422 需求内部，未暴露给 SDK 外部用户）

---

## 4. 约束与假设

- **约束 1**：必须保持 `scene-manager.ts` 业务代码调用点零改动（63+ 处 `this.scene` 等）
- **约束 2**：遵循 `register` 异步 + `bootstrap()` 启动的现有顺序（RendererModule 先于 ViewportModule 注册 → scene 先于 camera 就绪，依赖正确）
- **约束 3**：本次变更不涉及 Resource 以外的架构改动（不改 IEngineModule 接口、不改 register 签名、不改 class vs object 字面量决策）
- **假设 1**：Resource 机制在本项目内的全部使用点可通过 grep 枚举（基于 20260422 需求归档明确只有 `SceneResource` 一处且受控）

---

## 5. 影响范围

- **涉及服务**：viewer-sdk（单一服务）
- **涉及模块**：
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts`（Resource API 定义）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts`（EngineContext/GameContext 接口的 `__resource` 字段）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/renderer/renderer-module.ts`（删除 setResource 调用 + 删除 getScene 静态方法）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/viewport/viewport-module.ts`（视 getCamera 静态方法处理结果）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`（删除 `__resource` 字段初始化；`bootstrap()` 回填来源调整；可能有 Resource 使用点）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/adapters/*.ts`（9 个文件排查 Resource 调用）
  - 模块内部 System（如 `RendererInitSystem`/`ViewportInitSystem`）
- **数据库变更**：否
- **外部 API 变更**：否（SDK 表面零变化）

---

## 6. 开放问题

- [ ] `ViewportModule.getCamera(ctx)` 静态方法的去留：按 G4 应删除；但如历史决策 CORR-005 明确要求保留 static API 作为对外接口，需在 DESIGN 阶段再对齐（建议默认删除以贯彻 G4，由实现阶段最终确认）
- [ ] 模块内部 System（`RendererInitSystem` 等）如何访问 scene/renderer：由于 state 在 `create()` 返回后才登记到 `ctx.__modules`，System 在同一 tick 内能否立即通过 `getModule` 取到 state？需在 DESIGN 阶段核对 `register()` 流程中 `create → __modules.set → init` 的时序（如不安全则 System 继续通过构造时闭包持有引用）

---

## 7. 知识库参考

### 相关历史需求

- **20260422-渲染视口ECS模块（直接被迭代的父需求）**：本次变更是对 CORR-008 "scene 下沉到 Resource" 的再进化；保留 CORR-008 "下沉到 create()" 的决策，仅撤销"通过 SceneResource 注册"的选择
- 归档摘要中 ADR-004 + CORR-008 确立的 Manager 推迟到 `init()` 实例化的流程无需改动

### 相关项目约定

- **ECS-002** (long-term/project-conventions.md)：viewer-sdk ECS 模块化模式（v2.x）— `IEngineModule` 泛型 + class implements + static API + async register/bootstrap
- **EVOL-20260423-008**：CORR-008 scene 下沉到 `RendererModule.create` + setResource(SceneResource) 的记录 → 本次将部分修正：保留"下沉 create"部分，移除 "setResource 注册"部分
- **EVOL-20260423-003/004/006**（反冗余系列）：持续清理"为对称性保留的 API"的模式 → 本次是该模式的又一次应用，预期产出类似 EVOL

### 历史踩坑经验

- **踩坑 2（归档摘要 §6）**："设计阶段预留对称 CRUD API 的本能习惯在实际项目中 95% 是多余的" — 本次 Resource 机制就是典型：从 thirdroom 借鉴来但在单线程场景下与 `getModule` 功能重叠
- **EVOL-20260424-001（pending）**："API 对称性陷阱 — CRUD 对称设计在实际使用中大多只需非对称子集" — 本次验证此规则

---

> **下一步**：提交给 `x-smart-workflow` 启动实现工作流。由于本次变更范围受控（基于 20260422 的精准子集），预期 CLARIFY 阶段可 SKIP，DESIGN 阶段工作量低（核心为枚举 Resource 调用点 + 顺序校验），IMPL 阶段以替换 + 删除为主。

---

## 迭代上下文（由飞轮自动注入）

> ⚠️ 本需求是对归档需求 `20260422-渲染视口ECS模块` 的功能调整（精准子集）。

### 父需求关键决策（引自 `docs/x-flow/active/20260422-渲染视口ECS模块/12_archive_summary.md` §2）

- **ADR-004 + CORR-008**: scene/renderer/labelRenderer 在 `RendererModule.create()` 中实例化 → ✅ **本次保留**
- **CORR-008 后半段**: 通过 `setResource(SceneResource, scene)` 注册到 `ctx.__resource` 提供全局访问 → ❌ **本次撤销**
- **CORR-005**: 对外 API 全部 static 方法（首参 ctx）包括 `RendererModule.getScene(ctx)` → ⚠️ **本次 `getScene(ctx)` 删除；其他 static API 存留待评估**
- **CORR-007**: register 异步化 + bootstrap() 启动入口 → ✅ **本次保留，流程不变**
- **CORR-002**: 模块采用 class implements 写法 → ✅ **本次保留**

### 父需求变更文件（将受本次迭代再次触达）

- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts` — 删除 Resource API
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts` — 删除 `__resource` 字段
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/renderer/renderer-module.ts` — 删除 `setResource(SceneResource)` 调用 + 删除 `getScene(ctx)` 静态方法
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/viewport/viewport-module.ts` — 评估 `getCamera(ctx)` 去留
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` — 删除 `__resource` Map 初始化 + `bootstrap()` 回填来源改从 Module.state 读取
- 9 个 Adapter 文件（character/physics/npc/npc-system/debug/cloud/4dgs/orbit-control/gaussian-splatting）— 排查 Resource 调用点

### 父需求踩坑经验（引自 `docs/x-flow/active/20260422-渲染视口ECS模块/12_archive_summary.md` §6）

- **踩坑 2（反冗余）**: "设计阶段预留对称 CRUD API 的本能习惯在实际项目中 95% 是多余的" — Resource 机制即此类：从 thirdroom 借鉴但单线程场景下与 `getModule` 功能重叠
- **踩坑 4（命名冲突）**: 新增 public 方法前必须 grep 同名方法（本次无新增方法，风险低）
- **踩坑 5（占位 new → 实例化下沉 + definite assertion）**: 本次保留这一模式，仅改变 bootstrap 的回填来源

### 进化候选关联

- `EVOL-20260424-001`（pending）— API 对称性陷阱 — 本次是该规则的又一次实战验证
