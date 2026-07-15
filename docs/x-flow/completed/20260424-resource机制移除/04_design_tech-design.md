# 技术设计 — 移除 Resource 机制，运行时对象下沉到 Module.state

> **需求 ID**: 20260424-resource机制移除
> **版本**: v1.0
> **架构师**: AI Design Agent (03-design-agent)
> **日期**: 2026-04-24
> **迭代来源**: 20260422-渲染视口ECS模块（CORR-008）

---

## 1. 需求摘要

撤销父需求 CORR-008 引入的"通过 `setResource(SceneResource, scene)` 全局注册"通道，彻底删除 Resource 机制（6 个 Resource 定义 + 5 个 API + 1 个类型系统），将共享运行时对象按模块职责下沉到 `Module.state`，通过统一的 `getModule(ctx, XxxModule).state.*` 访问。

**核心目标**（对应 PRD §1.2 G1~G7）：G1/G2 删 API 和 `__resources` 字段；G3 按职责下沉（RendererModule / ViewportModule）；G4 统一用 `getModule.state` 访问；G5 删 `getScene/getRenderer/getLabelRenderer/getCamera/getOrbitControls` 静态方法；G6 `scene-manager.ts` 缓存字段保留；G7 外部 SDK API 零变化。

---

## 2. 现有代码分析（Phase 06 探索结果）

### 2.1 Resource 机制定义位置

- **`types/ecs.ts` (302 行)** 提供 Resource API：`defineResource` / `setResource` / `getResource` / `tryGetResource` / `removeResource` + `ResourceToken<T>` / `ResourceSchema` / `ResourceSchemaField`
- **`EngineWorld` 扩展字段**: `__resources?: Map<ResourceToken<unknown>, unknown>`（由 `ensureResourceMap` 懒初始化）
- **`types/resources.ts` (68 行)** 定义 6 个 Resource Token：`CameraResource` / `OrbitControlsResource` / `RendererResource` / `LabelRendererResource` / `SceneResource` / `ContainerResource`

### 2.2 Resource 使用点清单（13 个文件，97 处命中）

| 文件 | 命中数 | 主要操作 | 所属模块 |
|------|-------|---------|---------|
| `types/ecs.ts` | 16 | 定义 API + `__resources` 声明 | 基础设施 |
| `types/resources.ts` | 3 + 6 `defineResource` | 定义 6 个 Token | 基础设施 |
| `renderer/renderer-module.ts` | 27 | setResource 3 次 + 大量 tryGetResource | **RendererModule** |
| `renderer/systems/renderer-init-system.ts` | 6 | 创建 + setResource Renderer/LabelRenderer | **RendererModule** |
| `renderer/systems/render-submit-system.ts` | 6 | 读取 Scene/Camera/Renderer/LabelRenderer 提交渲染 | **RendererModule** |
| `renderer/systems/tone-mapping-system.ts` | 3 | 读取 Renderer 应用 tone mapping | **RendererModule** |
| `renderer/systems/renderer-stats-system.ts` | 3 | 读取 Renderer 收集统计 | **RendererModule** |
| `viewport/viewport-module.ts` | 16 | setResource Camera/OrbitControls + 读取 Renderer/LabelRenderer/Container | **ViewportModule** |
| `viewport/systems/camera-init-system.ts` | 3 | 创建 + setResource Camera | **ViewportModule** |
| `viewport/systems/camera-config-system.ts` | 2 | 读取 Camera | **ViewportModule** |
| `viewport/systems/orbit-controls-system.ts` | 2 | 读取 OrbitControls | **ViewportModule** |
| `viewport/systems/canvas-management-system.ts` | 5 | 读取 Renderer/LabelRenderer/Container | **ViewportModule** |
| `scene-manager.ts` | 5 | setResource ContainerResource + 注释 | 引擎主类 |
| **9 个 Adapter** | **0** | — | 零命中 ✅ |

**关键洞察**：
1. **9 个 Adapter 零命中** — PRD §2.5 F5 验收标准中"9 个 Adapter 全部改写"属于过度估计，实际**零改动**
2. **ContainerResource 归属未定** — 存储 DOM 元素，在 `scene-manager.ts` 构造函数中 `setResource`，被 `renderer-init-system` / `canvas-management-system` 消费。按职责归属应划归 **RendererModule.state**（RendererInitSystem 是主消费者，container 是渲染输出目标）
3. **SceneResource 由 RendererModule 的 create 设置**，其他 Renderer/LabelRenderer 由 RendererInitSystem 设置 — 都在 RendererModule 内，职责清晰
4. **CameraResource 由 CameraInitSystem 设置**，OrbitControlsResource 由 ViewportModule.init 设置 — 都在 ViewportModule 内，职责清晰

### 2.3 `scene-manager.ts` 现状（关键文件）

- 第 44 行导入 `setResource` + `createEngineWorld` + `createGameContext`
- 第 212 行 `setResource(this.world, ContainerResource, this.container)` — 构造函数里设置
- 第 2845-2847 行 bootstrap() 注释说明 `registerAll([rendererModule, viewportModule])` 的顺序
- 缓存字段 `this.scene!` / `this.renderer!` / `this.labelRenderer!` / `this.camera!` 在 bootstrap() 中回填（父需求 CORR-008 已确立）

---

## 3. 技术方案

### 3.1 整体方案

```
┌────────────────────────────────────────────────────────────┐
│  旧架构（父需求 CORR-008）                                    │
│                                                            │
│    ┌──────────┐        ┌─────────────────┐                 │
│    │ System A │──get── │ world.__resources│ ─┐              │
│    └──────────┘        │  ┌──────────────┤  │              │
│                        │  │ SceneRes → Scene│             │
│    ┌──────────┐        │  │ CameraRes →Cam│                │
│    │ System B │──get── │  │ ...          │                 │
│    └──────────┘        └─────────────────┘                 │
│                                                            │
│        同时还有:                                            │
│    ┌──────────┐        ┌─────────────────┐                 │
│    │ System C │──get── │ ctx.__modules   │ ← 并存通道       │
│    └──────────┘        └─────────────────┘                 │
└────────────────────────────────────────────────────────────┘

                       ↓ 本次迭代

┌────────────────────────────────────────────────────────────┐
│  新架构（单一通道）                                           │
│                                                            │
│    ┌──────────┐                                            │
│    │ System A │──┐                                         │
│    └──────────┘  │    ┌─────────────────┐                 │
│                  ├──►│ ctx.__modules    │                  │
│    ┌──────────┐  │    │ ┌──────────────┤                  │
│    │ System B │──┤    │ │ RendererModule│                  │
│    └──────────┘  │    │ │  .state       │                  │
│                  │    │ │  ├─ scene      │                  │
│    ┌──────────┐  │    │ │  ├─ renderer   │                  │
│    │ System C │──┘    │ │  ├─ labelRenderer│                │
│    └──────────┘       │ │  └─ container  │ ←ContainerRes归属│
│                       │ │                │                  │
│                       │ │ ViewportModule │                  │
│                       │ │  .state        │                  │
│                       │ │  ├─ camera     │                  │
│                       │ │  └─ orbitControls│                │
│                       └─────────────────┘                  │
└────────────────────────────────────────────────────────────┘
```

### 3.2 State 结构设计

#### RendererModuleState（扩展）

```typescript
export interface RendererModuleState {
  /** RendererConfig 单例 Entity ID（缓存） */
  configEid: number;
  /** 主场景 — create() 中 new 出来 */
  scene: THREE.Scene;
  /** WebGLRenderer — RendererInitSystem 中 new 出来 */
  renderer: THREE.WebGLRenderer;
  /** CSS2D 标签渲染器 — RendererInitSystem 中 new 出来 */
  labelRenderer: CSS2DLabelRenderer;
  /** DOM 容器 — 构造时从 WebEngine 传入（新增，替代 ContainerResource） */
  container: HTMLElement;
}
```

**ContainerResource 归属决策**：划归 `RendererModule.state.container`（RendererInitSystem 是主消费者；CanvasManagementSystem 是次消费者，通过 `getModule(ctx, rendererModule).state.container` 读取）。

#### ViewportModuleState（扩展）

```typescript
export interface ViewportModuleState {
  /** 渲染分辨率限制 */
  renderSizeLimit: [number, number] | null;
  /** 当前渲染缩放比 */
  rendererScale: number;
  /** 初始相机距离 */
  initialCameraDistance: number | null;
  /** PerspectiveCamera — CameraInitSystem 中 new 出来（新增） */
  camera: THREE.PerspectiveCamera;
  /** OrbitControls — init() 中 new 出来（新增） */
  orbitControls: OrbitControls | null;
}
```

**`orbitControls` 可空**：因为 `create()` 阶段 RendererModule 可能未就绪，真正实例化在 `init()` 阶段（沿用现有时序）。System 使用时检查 null。

### 3.3 System 访问模式改造

**统一模式**：所有 System 签名保持 `(ctx: GameContext)`，内部通过 `getModule` 获取模块 state。

但由于 System 文件不持有 Module class 实例引用，需要额外导入模块 class 作为 key。

```typescript
// Before
import { getResource } from '../../types/ecs';
import { RendererResource, SceneResource } from '../../types/resources';

export function RenderSubmitSystem(ctx: GameContext): void {
  const renderer = getResource(ctx.world, RendererResource);
  const scene = getResource(ctx.world, SceneResource);
  // ...
}

// After
import { getModule } from '../../types/ecs';
import { rendererModule } from '../renderer-module';  // 导入单例实例

export function RenderSubmitSystem(ctx: GameContext): void {
  const { renderer, scene } = getModule(ctx, rendererModule).state;
  // ...
}
```

**关键设计决策**：模块单例实例导出

父需求 `scene-manager.ts` 现状是 `new RendererModule()` 在构造函数/init 内创建，class 实例仅在 scene-manager 内部引用。System 文件要用 `getModule` 必须拿到同一个实例引用。

**方案 A（推荐）**：每个模块文件导出**单例实例**
```typescript
// renderer-module.ts 末尾
export class RendererModule { ... }
export const rendererModule = new RendererModule();  // 模块级单例
```
- ✅ System 直接 `import { rendererModule }` 即可
- ✅ `scene-manager.ts` 也用同一实例 `register(rendererModule)`
- ✅ Class 实例唯一，与 `ctx.__modules.get(instance)` 匹配
- ⚠️ 模块加载时副作用（`new` 立即执行），但 RendererModule class 构造函数无副作用（仅赋值 `name`/`priority`）

**方案 B**：保留 scene-manager 的 `new`，通过 `getModuleByName(ctx, 'renderer')` 查找
- ❌ 需要新增 name→instance 索引，与"用对象引用做 Map key"的 thirdroom 设计背道而驰
- ❌ 违背 PRD G4 "最薄接口"原则

**决策**：采用**方案 A**。模块文件导出 `export const rendererModule = new RendererModule()` 单例。父需求 CORR-002/005 已确立 class 无可变字段（除 `name`/`priority` 只读），`new` 是纯操作，无副作用风险。

### 3.4 WebEngine `register()` 时序验证

父需求 CORR-007 的流程：
```
1. scene-manager 构造：new WebEngine(container)
2. WebEngine 构造函数：createEngineWorld() + createGameContext() + setResource(ContainerResource, container)
3. sceneManager.bootstrap()（async）:
   a. await engine.registerAll([rendererModule, viewportModule])
      - RendererModule.create(ctx) → state 注入 ctx.__modules
      - RendererModule.init(ctx) → noop
      - ViewportModule.create(ctx) → state 注入 ctx.__modules
      - ViewportModule.init(ctx) → 创建 OrbitControls（依赖 Renderer state 已存在）
   b. 回填 this.scene/renderer/labelRenderer/camera
   c. 创建依赖 scene 的 Manager
```

本次改造对时序的影响：
- `RendererModule.create(ctx)` **必须在参数或 ctx 中能拿到 container**。原先通过 `ContainerResource` 从 world 取，改造后有两种选择：
  - **B1**: `create(ctx, loader)` 扩展为 `create(ctx, loader, initArgs?)` 支持注入，`register` 新增 init args 支持 — 改动大
  - **B2**: `RendererModule` class 的 `new` 时传入 container（构造参数），状态在 create 中用 `this.container` — 但父需求 CORR-005 已强制 class 无可变字段
  - **B3（推荐）**: WebEngine 在构造时持有 `container` 实例字段，`register` 方法将 `container` 作为第三参数注入给 `module.create(ctx, loader, createArgs?)`；或更简单 —— 让 `rendererModule` 的 `create` 方法**直接从 WebEngine 的 getter 读取**（通过 EngineContext 传入）

**最简方案（采纳）**: 新增一个极小的"引擎级共享"通道 — `EngineContext.container: HTMLElement`（由 WebEngine 在构造时设置）。这不引入新机制，只是把原来存在 `ContainerResource` 里的 HTMLElement 改成 `EngineContext` 的直接字段（1 个字段 vs 删除整个 Resource 机制 — 代价可接受）。

> **重要修订**: PRD 中未提及 ContainerResource 的处理方式，本 tech-design 按"最薄接口"原则推荐将 `container` 放到 `EngineContext`（已有类型）作为字段，不再经过 Resource 机制。这与 PRD G4 "最薄接口" 一致 — container 是引擎级共享对象，放 EngineContext 比放任一 Module 都更合理。

#### 修订后的最终归属

| 运行时对象 | 归属 | 访问方式 |
|-----------|------|---------|
| `container: HTMLElement` | `EngineContext.container`（新增字段） | `context.container` |
| `scene: THREE.Scene` | `RendererModule.state.scene` | `getModule(ctx, rendererModule).state.scene` |
| `renderer: WebGLRenderer` | `RendererModule.state.renderer` | `getModule(ctx, rendererModule).state.renderer` |
| `labelRenderer: CSS2DLabelRenderer` | `RendererModule.state.labelRenderer` | `getModule(ctx, rendererModule).state.labelRenderer` |
| `camera: PerspectiveCamera` | `ViewportModule.state.camera` | `getModule(ctx, viewportModule).state.camera` |
| `orbitControls: OrbitControls` | `ViewportModule.state.orbitControls` | `getModule(ctx, viewportModule).state.orbitControls` |

### 3.5 核心改造步骤

#### S1: `types/ecs.ts` — 删除 Resource API

```diff
- import { ... } from ... // 保留 bitECS imports

  export type EngineWorld = IWorld & {
-   __resources?: Map<ResourceToken<unknown>, unknown>;
  };

- export interface ResourceSchemaField { ... }
- export interface ResourceSchema { ... }
- export interface ResourceToken<T> { ... }
- export function defineResource<T>(...): ResourceToken<T> { ... }
- export function setResource<T>(...): void { ... }
- export function getResource<T>(...): T { ... }
- export function tryGetResource<T>(...): T | undefined { ... }
- export function removeResource<T>(...): void { ... }
- function ensureResourceMap(...) { ... }
```

保留：`getModule` / `removeModuleState` / `ModuleLike` / `createGameContext` / `ensureSingletonEntity`。

#### S2: `types/resources.ts` — **整个文件删除**

文件内 6 个 `defineResource` 调用全部成为死代码，文件整体删除。

#### S3: `types/engine.ts` — `EngineContext` 新增 container 字段

```diff
 export interface EngineContext {
+  container: HTMLElement;
   gameContext: GameContext;
   // ... 其他字段
 }
```

（待 Phase 09 读取现有 engine.ts 决定是否已有 container 字段）

#### S4: `RendererModule` 改造

```typescript
// renderer-module.ts
import { getModule, removeModuleState } from '../types/ecs';

export interface RendererModuleState {
  configEid: number;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  labelRenderer: CSS2DLabelRenderer;
  container: HTMLElement;  // 从 EngineContext 复制进来
}

export class RendererModule implements IEngineModule<RendererModuleState> {
  readonly name = 'renderer';
  readonly priority = 999;

  create(ctx: GameContext, loader: ModuleLoader, engineCtx: EngineContext): RendererModuleState {
    // 1. Scene
    const scene = new THREE.Scene();
    // 2. Renderer + LabelRenderer（container 从 engineCtx 读取，不再从 Resource）
    const { renderer, labelRenderer } = RendererInitSystem(ctx, engineCtx.container);
    // 3. configEid
    const configEid = ensureSingletonEntity(ctx.world, RendererConfig);
    ensureSingletonEntity(ctx.world, RenderStats);
    return { configEid, scene, renderer, labelRenderer, container: engineCtx.container };
  }

  init(_context: EngineContext): () => void { return () => {}; }

  update(_dt: number, context: EngineContext): void {
    const ctx = context.gameContext;
    ToneMappingSystem(ctx);
    RenderSubmitSystem(ctx);
    RendererStatsSystem(ctx);
  }

  dispose(context: EngineContext): void {
    const ctx = context.gameContext;
    const state = getModule(ctx, rendererModule);
    state.labelRenderer.dispose();
    state.renderer.dispose();
    removeModuleState(ctx, rendererModule);
  }

  // ❌ 删除所有对外 static 方法:
  //   - getScene / getRenderer / getLabelRenderer / getState
  //   - setToneMappingType / setToneMappingExposure / getToneMappingType / getToneMappingExposure / setupToneMapping
  // ⚠️ ToneMapping 类 static 方法属于业务 API，PRD 未要求删除 — 保留但内部改用 getModule 读取 state
}

export const rendererModule = new RendererModule();
```

> **开放点（待用户确认）**: `setToneMappingType` 等 ToneMapping 业务方法是否保留为 static？它们不是"访问共享对象"类 API，而是业务控制接口。PRD G4 "最薄接口" 只针对"访问共享对象"，业务 API 不在此列。**建议保留**，内部实现从 Resource 改为 state 读取即可。

#### S5: `RendererInitSystem` 签名扩展

```typescript
// Before
export function RendererInitSystem(ctx: GameContext): { renderer, labelRenderer };

// After
export function RendererInitSystem(ctx: GameContext, container: HTMLElement): { renderer, labelRenderer };
```

删除 `setResource(RendererResource/LabelRendererResource/...)` 调用，直接 return。

#### S6: `ViewportModule` 改造

```typescript
export interface ViewportModuleState {
  renderSizeLimit: [number, number] | null;
  rendererScale: number;
  initialCameraDistance: number | null;
  camera: THREE.PerspectiveCamera;
  orbitControls: OrbitControls | null;
}

export class ViewportModule implements IEngineModule<ViewportModuleState> {
  create(ctx: GameContext, _loader: ModuleLoader): ViewportModuleState {
    const camera = CameraInitSystem(ctx);  // 改为返回 camera
    // ... (ensureSingleton 等保持不变)
    return {
      renderSizeLimit: null, rendererScale: 1, initialCameraDistance: null,
      camera, orbitControls: null,
    };
  }

  init(context: EngineContext): () => void {
    const ctx = context.gameContext;
    const state = getModule(ctx, viewportModule);
    const renderer = getModule(ctx, rendererModule).state.renderer;
    const orbitControls = new OrbitControls(state.camera, renderer.domElement);
    // ... 配置
    state.orbitControls = orbitControls;  // 写回 state
    // ...
    return () => {
      if (state.orbitControls) { state.orbitControls.dispose(); state.orbitControls = null; }
    };
  }

  update(dt, context) { /* ... */ }
  dispose(context) { /* removeModuleState */ }

  // ❌ 删除: getCamera / getOrbitControls / getState
  // ✅ 保留业务 API: setInitialCameraDistance / handleResize / applyRenderScale（内部改用 getModule.state）
}

export const viewportModule = new ViewportModule();
```

#### S7: `CameraInitSystem` 签名变更

```typescript
// Before
export function CameraInitSystem(ctx: GameContext): void;  // setResource 副作用

// After
export function CameraInitSystem(ctx: GameContext): THREE.PerspectiveCamera;  // return
```

删除 `setResource(CameraResource, camera)`。

#### S8: 其他 System 改造（6 个 System）

- `render-submit-system.ts`: 删除 Resource import，改用 `getModule(ctx, rendererModule).state` 读取 scene/renderer/labelRenderer；camera 读 `getModule(ctx, viewportModule).state.camera`
- `tone-mapping-system.ts`: 改用 `getModule(ctx, rendererModule).state.renderer`
- `renderer-stats-system.ts`: 同上
- `camera-config-system.ts`: 改用 `getModule(ctx, viewportModule).state.camera`
- `orbit-controls-system.ts`: 改用 `getModule(ctx, viewportModule).state.orbitControls`（检查 null）
- `canvas-management-system.ts`: 改用 `getModule(ctx, rendererModule).state.{renderer, labelRenderer, container}`

#### S9: `scene-manager.ts` 改造

- 删除第 44 行 `setResource` 导入
- 删除第 45 行 `ContainerResource` 导入
- 删除第 211-212 行 `setResource(this.world, ContainerResource, this.container)` — 替换为 `EngineContext.container = this.container`（在构造函数中设置）
- **保留** `this.scene!` / `this.renderer!` / `this.labelRenderer!` / `this.camera!` 缓存字段（父需求 CORR-008 已确立）
- `bootstrap()` 回填逻辑改为从 Module.state 读取（PRD G6 示例代码）
- 使用 `rendererModule` 和 `viewportModule` **单例**而非 `new RendererModule()`

### 3.6 向后兼容验证

PRD §3 承诺"外部 SDK API 保持向后兼容"。检查外部 API 调用链：

| SDK API（`sdk/index.ts`） | 内部实现路径 | 受影响？ |
|------------------------|-------------|---------|
| `viewerSDK.getRenderer()` | `sceneManager.renderer` | ❌ 缓存字段保留 |
| `viewerSDK.getCamera()` | `sceneManager.camera` | ❌ 缓存字段保留 |
| `viewerSDK.handleResize()` | `viewportModule.handleResize(...)` | ❌ 实例方法或 static 保持 |
| `viewerSDK.setToneMappingType()` | `rendererModule.setToneMappingType(...)` | ❌ 保留 static（S4 已说明） |

所有外部 API 零变化。

---

## 4. 影响评估

| 维度 | 评估 |
|------|------|
| 代码删除 | `types/resources.ts` 整文件（68 行）+ `types/ecs.ts` 约 150 行 Resource API |
| 代码修改 | 13 个文件（renderer-module / viewport-module / 6 个 System + scene-manager + renderer-init-system + types/ecs + types/engine + 可能涉及 camera-init-system 的返回值） |
| 代码新增 | `EngineContext.container` 字段（1 行） + `rendererModule` / `viewportModule` 单例导出（2 行） |
| 编译影响 | 所有原 `setResource/getResource` 调用点都会有 TS 编译错误，强制修复，不会漏改 |
| 运行时行为 | 零变化（Map 查找替换为 Map 查找，路径长度一致） |
| 外部 SDK 用户 | 零影响 |
| 测试范围 | L1 编译零错误 + L3 Vite dev server 启动冒烟 + L4 浏览器手测（用户负责） |

---

## 5. 技术决策记录 (ADR)

### ADR-001: 模块单例导出模式
- **决策**: 每个 Module 文件末尾 `export const xxxModule = new XxxModule()` 导出单例实例
- **原因**: System 文件需要稳定的实例引用作为 `getModule` 的 Map key，避免引入 name→instance 反查
- **替代方案**: B1 (name 索引) 被拒绝，违背 thirdroom 对象引用设计

### ADR-002: ContainerResource → EngineContext.container
- **决策**: `HTMLElement` 容器不归属任一 Module state，改为 `EngineContext` 的直接字段
- **原因**: container 是引擎级共享（RendererInitSystem / CanvasManagementSystem 跨模块消费），放在 EngineContext 比放 RendererModule.state 更符合语义；EngineContext 本身就是引擎级传递通道，增加 1 个字段是最薄改动

### ADR-003: ToneMapping 业务 API 保留 static 方法
- **决策**: `setToneMappingType` 等业务控制方法保留为 static，仅内部实现从 `getResource(RendererResource)` 改为 `getModule(ctx, rendererModule).state.renderer`
- **原因**: PRD G4 "最薄接口" 只针对"共享对象访问"，业务 API 是对模块状态的操作行为，属于模块对外公开的业务表面

### ADR-004: camera-init-system / renderer-init-system 签名返回值化
- **决策**: 两个 init System 从 void/setResource 副作用模式改为返回创建的对象
- **原因**: 无 Resource 机制后，副作用式的 setResource 不再可行，改为显式返回值是最直接替换

### ADR-005: orbitControls 可空
- **决策**: `ViewportModuleState.orbitControls: OrbitControls | null`，create 阶段为 null，init 阶段被赋值
- **原因**: 沿用父需求 CORR-007 的 "create → init" 时序；init 依赖 RendererModule state 已就绪

### ADR-006: 删除 RendererModule 的 5 个 static getter
- **决策**: 删除 `getScene / getRenderer / getLabelRenderer / getCamera / getOrbitControls / getState` 静态方法
- **原因**: 对应 PRD G4/G5。使用处改为 `getModule(ctx, xxxModule).state.field` 直接访问，更薄更统一

### ADR-007: 保留 scene-manager.ts 的 definite assertion 缓存字段
- **决策**: `this.scene!` / `this.camera!` 等字段保留，bootstrap() 回填来源改为 Module.state
- **原因**: 对应 PRD G6。63+ 处使用点零改动，控制改动半径

---

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | integration | medium | likely | System 文件需要导入模块单例 `rendererModule`/`viewportModule`，可能引入循环依赖（System 文件 ← 模块文件 ← System 文件） | mitigate | 单例在模块文件**末尾**导出（class 声明之后），System 文件只从模块文件导入；验证无循环：System 文件仅导入 `getModule`（ecs.ts）和单例（module.ts），模块文件导入 System 函数。若出现循环，将单例下沉到独立 `module-instances.ts` 文件 | open |
| RISK-DA002 | integration | low | possible | ContainerResource 改为 `EngineContext.container` 时，若现有 `EngineContext` 类型定义不在可修改位置（如 thirdroom 原始类型），需要本地扩展 | mitigate | Phase 09 读取 `types/engine.ts`，直接在 interface 中新增字段；engine.ts 属于本项目自定义类型，可自由修改 | open |
| RISK-DA003 | design | low | unlikely | 用户可能期望 ToneMapping 业务 static 方法也一并删除（激进解读 PRD G4） | pending | ADR-003 明确业务 API 保留，但用户若表达"全删"需重新评估 | pending_decision |
| RISK-DA004 | technical | medium | possible | `rendererModule.dispose` 内访问单例自引用 `getModule(ctx, rendererModule)` 可能在 unregister 时序中出错（state 已被删除） | mitigate | dispose 改用 `tryGetModule`（若保留）或显式 try-catch；实际流程 unregister 先调 dispose 再 removeModuleState，state 仍在，风险可控 | open |
| RISK-DA005 | requirement | medium | likely | PRD §4 假设"Resource 使用点仅 SceneResource 一处"与实际（13 个文件 97 处）严重偏差，可能导致用户对工作量预估不足 | transfer | 本 tech-design 明确列出 13 文件清单并澄清工作量；用户已在 CORR-008 父需求中经历类似改造，对波及面有预期 | mitigated |
| RISK-DA006 | design | medium | possible | `rendererModule.create()` 签名需要 `engineCtx: EngineContext` 第三参数，可能与现有 `IEngineModule.create(ctx, loader)` 签名不兼容 | mitigate | Phase 09 读取 `IEngineModule` 接口确认第三参数支持；若不支持则改为 `rendererModule` 持有构造参数（与 CORR-005 "无可变字段" 冲突）或从 `loader` 读取 container。备选方案：container 从 `GameContext` 读（不优雅但改动最小） | open |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |         |          |
medium  |  RISK-DA005 | RISK-DA001/DA004/DA006 |
low     |         | RISK-DA002 | RISK-DA003

🔴 0 个 必须处理
🟡 5 个 建议处理
🟢 1 个 记录即可
```

### 6.3 需要用户决策的风险

> ⚠️ **RISK-DA003** — ToneMapping 业务 API 是否保留 static 方法

- **影响**: 如果保留：外部 SDK API（`viewerSDK.setToneMappingType` → 内部 `rendererModule.setToneMappingType`）零改动；如果删除：SDK 层需要改用 `getModule(ctx, rendererModule).state.renderer.toneMapping = ...` 直接操作 state
- **建议**: 保留（ADR-003） — PRD G4 "最薄接口" 针对"共享对象访问"，业务控制 API 不在此列
- **备选**: 
  1. **A. 保留** — ToneMapping static 方法内部改用 `getModule.state`，外部 API 零变化 ✅ 推荐
  2. **B. 删除** — 业务 API 也一并清理，外部 SDK 调用方需改造

**请确认处理方式**：A / B / 提供其他方案

### 6.4 已缓解的风险

- RISK-DA005（PRD 工作量偏差）：已通过明确的 13 文件清单 + ADR-002 ContainerResource 决策透明化

---

## 7. 经验记忆参考（Layer 1-4 检索结果）

### Layer 4（迭代上下文 — 优先级最高）

- **父需求 20260422 CORR-008**：scene/renderer/labelRenderer 实例化下沉到 create() 模式 — ✅ 本次完全保留
- **父需求 CORR-007**：register 异步 + bootstrap() — ✅ 本次完全保留，时序不变
- **父需求 CORR-005**：static 方法首参 ctx + class 无可变字段 — ⚠️ 本次对"共享对象访问"类 static 方法全部删除，业务 API 保留
- **父需求 CORR-008 ADR-004**：Manager 推迟到 init() — ✅ 本次保留不触碰

### Layer 2（进化经验）

- **EVOL-20260423-003/004/006（反冗余系列）**：死代码清理模式 — 本次是最大规模的一次（删除 68 行 resources.ts + 150 行 ecs.ts Resource API）
- **EVOL-20260424-001（pending）**：API 对称性陷阱 — Resource 机制的 `setResource/getResource/hasResource/removeResource/tryGetResource` 完整 CRUD 在实际只用了 setResource + getResource + tryGetResource，删除全套是该 EVOL 的再次实战验证

### Layer 1（长期记忆）

- **ECS-002**：viewer-sdk ECS 模块化模式 — 本次改造是 ECS-002 的强化：从"双通道（Module + Resource）"收敛到"单通道（Module 唯一）"

### Layer 3（归档经验）

- `docs/x-flow/completed/` 为空，父需求仍在 active/，已通过 Layer 4 访问

---

## 8. 用户决策确认（2026-04-24 11:46）

用户回复："全部 A" — 采纳所有推荐方案

| 决策点 | 用户选择 | 结果 |
|-------|---------|------|
| RISK-DA003 ToneMapping static API 去留 | **A. 保留** | ADR-003 生效 — static 方法保留，内部改用 `getModule(ctx, rendererModule).state.renderer` |
| ADR-002 ContainerResource 归属 | **A. EngineContext.container** | EngineContext 新增 container 字段，不放入 RendererModule.state |

所有设计风险已关闭，Phase 07 完成，进入 Phase 08 任务拆分。
