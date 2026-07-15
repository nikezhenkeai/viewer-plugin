# Viewer-SDK 基于 bitECS 的渲染视口架构

> 适用版本：`viewer-sdk` v3.0 及以后
> 代码路径：`packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/`
> 重点模块：`viewport/` 与 `renderer/`

本文梳理 Viewer-SDK 中以 `bitECS` 为底座、以 `IEngineModule` 为模块单位的渲染视口架构，并以 `ViewportModule` 和 `RendererModule` 为例说明其数据组织、生命周期与协作方式。

---

## 1. 架构全景：bitECS + 模块化 Engine

Viewer-SDK 采用 [`bitecs`](https://github.com/NateTheGreatt/bitECS) 作为底层 ECS 框架，引擎层借鉴 `thirdroom` 的 `Module` 模式，围绕三个核心原语组织运行时：

| 原语 | 定义位置 | 职责 |
|---|---|---|
| `EngineWorld`（= `IWorld`） | `types/ecs.ts` | 全引擎唯一的 bitECS World，由 `createEngineWorld()` 创建 |
| `GameContext` | `types/ecs.ts` | System 的统一运行时入口：`world / dt / elapsed / tick / __modules` |
| `EngineContext` | `types/engine.ts` | 引擎级上下文：`clock / container / world / gameContext`，传入各 Module 的生命周期方法 |

`GameContext` 的 `__modules` 字段是一个 `Map<ModuleLike, unknown>`，以**模块对象引用**为 key 存储各模块的运行时 `State`——模块即身份，无需字符串 ID 协议。

### 1.1 `IEngineModule<State>` 接口

```typescript
interface IEngineModule<State extends object = object> extends ModuleLike<State> {
  readonly name: string;
  readonly priority: number;                          // 越小越先执行
  create?(ctx, loader, engineCtx?): State;            // 构建 state，存入 ctx.__modules
  init?(ctx: EngineContext): () => void;              // 跨模块依赖的后置初始化；可返回 cleanup
  update(dt: number, ctx: EngineContext): void;
  dispose(ctx: EngineContext): void;
}
```

四个阶段的职责边界：

- **create**：模块自给自足的构建（创建 Three.js 对象、初始化 Component 单例 Entity），可从 `engineCtx` 取 `container` 等引擎级共享对象。
- **init**：依赖其它模块 state 的后置初始化（典型：`OrbitControls` 依赖 `renderer.domElement`）。返回值可作为 cleanup。
- **update**：每帧由 `WebEngine.loop()` 按 `priority` 升序调用。
- **dispose**：释放资源并 `removeModuleState(ctx, thisModule)`。

### 1.2 模块单例约定

每个模块文件末尾都会导出一个单例：

```typescript
export const viewportModule = new ViewportModule();
export const rendererModule = new RendererModule();
```

模块类本身不含可变字段（仅 `readonly name / priority`），`new` 操作无副作用，可放在模块加载期。其它 System/Adapter 通过导入该单例访问状态：

```typescript
const state = getModule(ctx, rendererModule); // 类型推断为 RendererModuleState
```

### 1.3 参考优先级表

```
viewport = 1
physics  = 10
character = 20
npc = 30
gaussianSplatting = 40
orbitControl = 50
cloud = 81
debug = 90
renderer = 999  // 最后执行，提交一帧 drawcall
```

---

## 2. bitECS 使用范式

### 2.1 Component 只存数据

Component 由 `defineComponent({...Types})` 声明，本质是 Struct of Arrays——**不持有任何运行时对象**，只保存可序列化的数值配置，并附带一个脏标记 `needsUpdate: Types.ui8`。

### 2.2 单例 Entity 模式

`ensureSingletonEntity(world, Component)` 用 `WeakMap<world, Map<Component, eid>>` 缓存全局唯一 Entity：首次创建 `Entity` + `addComponent` + 入缓存；后续直接返回缓存 `eid`。Viewport / Renderer 的所有配置 Component 都走这种"一个 Component 只有一个 eid"的全局配置语义。

### 2.3 数据/对象分层

这是 Viewer-SDK 架构中最重要的一条约束：

| 层次 | 存储位置 | 示例 |
|---|---|---|
| 可序列化配置、数值状态 | bitECS Component（SoA） | `CameraConfig.fov[eid]`、`RendererConfig.toneMappingExposure[eid]` |
| Three.js 等运行时对象 | 模块自身 `ModuleState` | `state.camera`、`state.renderer`、`state.scene` |
| 脏标记同步 | Component `needsUpdate` → System | 业务写 Component → System 下一帧落地到运行时对象 |

业务代码**不直接修改 Three.js 对象**，而是写 Component + 置位 `needsUpdate=1`，由对应的 System 在下一帧检查并同步。

---

## 3. ViewportModule —— 视口模块

**文件**：`viewport/viewport-module.ts`，`priority = 1`（最先执行）

### 3.1 Components

| Component | 字段 | 作用 |
|---|---|---|
| `CameraConfig` | `fov / aspectRatio / near / far / projectionNeedsUpdate / needsUpdate` | 透视相机参数 |
| `ViewportSize` | `width / height / dpr / needsUpdate` | 视口尺寸 |
| `OrbitControlsConfig` | `enableDamping / enablePan / min,maxPolarAngle / min,maxDistance / autoRotate / needsUpdate` | 轨道控制器参数 |
| `CanvasContainer` | `renderScale / renderSizeLimitWidth / renderSizeLimitHeight / needsUpdate` | 渲染分辨率缩放 |

### 3.2 ModuleState

```typescript
interface ViewportModuleState {
  renderSizeLimit: [number, number] | null;
  rendererScale: number;
  initialCameraDistance: number | null;
  camera: THREE.PerspectiveCamera;      // create 阶段创建
  orbitControls: OrbitControls | null;  // init 阶段创建（依赖 renderer.domElement）
}
```

### 3.3 生命周期

- **`create(ctx, _, engineCtx)`**
  调用 `CameraInitSystem(ctx)` 创建 `PerspectiveCamera`，同时初始化 `CameraConfig / ViewportSize` 单例 Entity；初始化 `CanvasContainer` 单例 Entity；返回初始 state（`orbitControls` 先置 `null`）。
- **`init(ctx: EngineContext)`**
  通过 `getModule(ctx.gameContext, rendererModule)` 拿到 `renderer.domElement`，`new OrbitControls(...)`，把距离限制、阻尼等参数写回 `OrbitControlsConfig` 单例 Entity，并把 `orbitControls` 赋值到自身 state。返回闭包 cleanup 用于 `unregister` 时释放。
- **`update(dt, ctx)`**
  维护 `ctx.dt / elapsed / tick`，顺序调用：
  ```
  ResizeViewportSystem
    → CameraConfigSystem
    → OrbitControlsSystem
    → CanvasManagementSystem
  ```
- **`dispose(ctx)`**
  `removeModuleState(ctx.gameContext, viewportModule)`；`camera` 随 state 生命周期释放，`orbitControls` 由 `init` 返回的 cleanup 处理。

### 3.4 对外业务 API（静态方法）

- `ViewportModule.setInitialCameraDistance(ctx, distance)`
- `ViewportModule.handleResize(ctx, container, renderer)` —— 由 `WebEngine.handleResize()` 代理调用，统一完成 `ViewportSize` 写入 → `ResizeViewportSystem` → `CameraConfigSystem` → `applyRenderScale`。

内部全部通过 `tryReadState(ctx)`（= `getModule + try/catch`）读写模块自身 state。

---

## 4. RendererModule —— 渲染模块

**文件**：`renderer/renderer-module.ts`，`priority = 999`（最后执行，负责提交帧）

### 4.1 Components

| Component | 字段 |
|---|---|
| `RendererConfig` | `pixelRatio / antialias / shadowMapEnabled / toneMapping / toneMappingExposure / needsUpdate` |
| `RenderStats` | `fps / drawCalls / triangles / frameTime` |
| `RenderPass` | `passType / enabled / order`（预留多 pass 扩展） |

### 4.2 ModuleState

```typescript
interface RendererModuleState {
  configEid: number;                  // RendererConfig 单例 eid 缓存
  scene: THREE.Scene;                 // create 中 new
  renderer: THREE.WebGLRenderer;      // RendererInitSystem 创建
  labelRenderer: CSS2DLabelRenderer;  // 同上
  container: HTMLElement;             // 从 EngineContext 透传
}
```

Three.js 核心对象（`scene / renderer / labelRenderer`）+ DOM `container` 统一内聚在 state 中，对外只暴露一个访问口子：`getModule(ctx, rendererModule).state.*`。

### 4.3 生命周期

- **`create(ctx, _, engineCtx)`**
  1. 校验 `engineCtx.container` 存在（否则抛异常）。
  2. `new THREE.Scene()`。
  3. `RendererInitSystem(ctx, container)` 返回 `{ renderer, labelRenderer }`。
  4. `ensureSingletonEntity(RendererConfig)` 并缓存 `configEid`；`ensureSingletonEntity(RenderStats)`。
- **`init`**：无跨模块依赖，返回 noop cleanup。
- **`update(_, ctx)`**
  ```
  ToneMappingSystem    // 脏标记同步 RendererConfig → renderer
    → RenderSubmitSystem   // 真正的 scene+camera 提交 drawcall
    → RendererStatsSystem  // 回填 RenderStats 的 fps/drawCalls/...
  ```
- **`dispose(ctx)`**
  `labelRenderer.dispose()` → `renderer.dispose()` → `removeModuleState(ctx.gameContext, rendererModule)`。

### 4.4 对外业务 API（静态方法）

全部为 ToneMapping 相关：`setToneMappingType / setToneMappingExposure / getToneMappingType / getToneMappingExposure / setupToneMapping`。

典型写法（业务入口）：

```typescript
static setToneMappingType(ctx: GameContext, type: ToneMappingType): void {
  const state = tryReadState(ctx);
  if (!state) return;
  const mapping = TONE_MAPPING_MAP[type];
  RendererConfig.toneMapping[state.configEid] = mapping;
  RendererConfig.needsUpdate[state.configEid] = 1;   // 让 ToneMappingSystem 下一帧落地
}
```

典型写法（System 侧）：

```typescript
// ToneMappingSystem 伪代码
if (RendererConfig.needsUpdate[configEid]) {
  renderer.toneMapping = RendererConfig.toneMapping[configEid];
  renderer.toneMappingExposure = RendererConfig.toneMappingExposure[configEid];
  RendererConfig.needsUpdate[configEid] = 0;
}
```

---

## 5. 两模块的协作

```
           ┌──────────────────── GameContext ───────────────────┐
           │  world(bitECS)   __modules   tick / dt / elapsed   │
           └────────────────────────────────────────────────────┘
                  ▲                                  ▲
     getModule(ctx, viewportModule)     getModule(ctx, rendererModule)
                  │                                  │
┌────────── ViewportModule ───────┐    ┌────────── RendererModule ─────────┐
│ state: {                        │    │ state: {                          │
│   camera, orbitControls,        │ ─► │   scene, renderer, labelRenderer, │
│   renderSizeLimit, ...          │    │   container, configEid            │
│ }                               │    │ }                                 │
│                                 │    │                                   │
│ Components(Singleton):          │    │ Components(Singleton):            │
│  - CameraConfig                 │    │  - RendererConfig                 │
│  - ViewportSize                 │    │  - RenderStats                    │
│  - OrbitControlsConfig          │    │  - RenderPass                     │
│  - CanvasContainer              │    │                                   │
│                                 │    │                                   │
│ Systems(每帧顺序):               │    │ Systems(每帧顺序):                 │
│  Resize → CameraConfig          │    │  ToneMapping → RenderSubmit       │
│        → Orbit → Canvas         │    │              → Stats              │
└─────────────────────────────────┘    └───────────────────────────────────┘
        priority = 1                             priority = 999
```

**依赖方向**：`Viewport → Renderer`（单向）。

- `ViewportModule.init` 读 `rendererModule.state.renderer.domElement` 构建 `OrbitControls`。
- `ViewportModule.handleResize` 在 resize 流程中读 `rendererModule.state.labelRenderer` 做尺寸同步。
- `RendererModule` 不反向依赖 `ViewportModule`。

**帧循环时序**：

```
frame N:
  Viewport.update  (priority=1)
    Resize → CameraConfig → Orbit → Canvas   // 更新相机 & 控制
  ... 其它业务模块（physics / character / npc / gs / ...）
  Renderer.update  (priority=999)
    ToneMapping → RenderSubmit → Stats       // 统一提交渲染
```

---

## 6. 设计要点提炼

1. **模块单例 + 对象引用作 key**
   `export const xxxModule = new XxxModule()` 搭配 `Map<ModuleLike, unknown>`，既类型安全又消除了字符串 key 的耦合与拼写风险。

2. **class 本身无可变字段**
   `ViewportModule / RendererModule` 只含 `readonly name / priority`，运行时数据全部在 `ModuleState`；`new` 无副作用，允许放在模块加载期。

3. **脏标记单向同步**
   `业务写 Component → 置位 needsUpdate → System 检测并同步到 Three.js 对象 → 复位`。业务代码不直接触碰 Three.js 的可变配置，便于将来序列化、回放、跨线程传输。

4. **create / init 分离跨模块依赖**
   `create` 只做自给自足的构建，保证"单模块可独立 create"；跨模块依赖（例如依赖 `renderer.domElement`）一律放到 `init` 阶段，避免 register 顺序耦合。

5. **priority 决定帧内执行顺序**
   `viewport=1`（先采集输入/相机）→ 业务模块 → `renderer=999`（最后提交 drawcall），保证当前帧所有输入都被纳入本次渲染。

6. **共享对象内聚到模块 state**
   `scene / renderer / labelRenderer / camera / orbitControls / container` 等共享运行时对象直接挂在各自模块的 state 上，通过 `getModule(ctx, xxxModule).state` 这一条访问路径对外暴露，权责清晰、生命周期随模块的 create/dispose 对齐。

---

## 7. 新增一个 ECS 模块的最小流程

以"新增一个 XxxModule"为例：

1. **定义 Components**（`xxx/components/xxx-components.ts`）：`defineComponent({...Types})`。
2. **定义 State**（`xxx/xxx-module.ts`）：`interface XxxModuleState { ... }`。
3. **编写 Systems**（`xxx/systems/*.ts`）：每个 System 是 `(ctx: GameContext) => void`，通过 `defineQuery` 或单例 eid 读写 Component，按需从 `getModule(ctx, xxxModule).state` 取运行时对象。
4. **实现 Module 类**：`class XxxModule implements IEngineModule<XxxModuleState>`，填 `name / priority / create / init? / update / dispose`。
5. **导出单例**：`export const xxxModule = new XxxModule()`。
6. **在 `WebEngine` 注册**：按依赖顺序 `register(xxxModule)`；引擎会依次触发 `create → init → 每帧 update → dispose`。

遵循以上约定即可获得：类型安全的跨模块访问、脏标记驱动的无侵入同步、以及可预测的帧循环顺序。
