# 进化记忆 — 用户纠正 & 经验沉淀

> 本文件记录 AI 自我进化的关键记忆。

---

## EVOL-20260423-008 | scene/renderer 实例化下沉到 RendererModule.create（对齐 thirdroom） {#EVOL-20260423-008}

- **触发**: user-correction
- **日期**: 2026-04-23（跨零点至 2026-04-24）
- **优先级**: high
- **关键词**: RendererModule, create 返回 state, scene 下沉, thirdroom 对齐, 构造函数职责收敛, definite assertion, Manager 依赖推迟

### 原始做法/认知
`WebEngine` 构造函数中直接 `this.scene = new THREE.Scene()` / `this.renderer = new THREE.WebGLRenderer()` / `this.labelRenderer = new CSS2DLabelRenderer()` 三行占位赋值，然后 `setResource(world, SceneResource, this.scene)`。ECS 模块改造只接管了 "Renderer 是从哪里来的" 的下半部分（register 后 this.renderer 被 `RendererModule.getRenderer` 返回的真实实例覆盖），但构造函数仍然 new 了一个立即被丢弃的空 WebGLRenderer —— 既浪费资源也违反"模块负责实例化"的语义。

### 正确做法/新认知
对齐 thirdroom `renderer.render.ts` 中 `RendererModule = defineModule<RenderContext, RendererModuleState>({ async create(ctx, { waitForMessage }) { ... return { renderer, scene, ... } } })` 模式，**把 Three.js 核心对象（scene / renderer / labelRenderer）纳入 `RendererModuleState`**：

**RendererModule 改造（v2.3.0）**：
```typescript
export interface RendererModuleState {
  configEid: number;
  scene: THREE.Scene;           // ← 新增
  renderer: THREE.WebGLRenderer; // ← 新增
  labelRenderer: CSS2DLabelRenderer; // ← 新增
}

create(ctx: GameContext): RendererModuleState {
  const scene = new THREE.Scene();
  setResource(ctx.world, SceneResource, scene);   // ← 向后兼容：已有 SceneResource 消费者照常运行
  const { renderer, labelRenderer } = RendererInitSystem(ctx);
  const configEid = ensureSingletonEntity(ctx.world, RendererConfig);
  ensureSingletonEntity(ctx.world, RenderStats);
  return { configEid, scene, renderer, labelRenderer };
}

static getScene(ctx: GameContext): THREE.Scene | null {
  return tryGetResource(ctx.world, SceneResource) ?? null;
}
```

**scene-manager 改造（v1.4.0）**：
1. 字段改定义断言（`scene!: THREE.Scene` / `renderer!: ...` / `labelRenderer!: ...` / `camera!: ...`）
2. **构造函数删除**：三行 `new THREE.Scene()/WebGLRenderer()/CSS2DLabelRenderer()`；`setResource(SceneResource, this.scene)`
3. **推迟到 init()**：`new PhysicsWorldManager / DebugManager / TerrainManager / NPCManager`（这四个依赖 `this.scene`，对应字段也改为 definite assertion）
4. init() 的新执行顺序：`await registerAll([renderer, viewport]) → 回填 this.scene/renderer/labelRenderer/camera → 设置 scene.background → new 各依赖 Scene 的 Manager → 其余初始化`

### 原因
- **职责单一**：Scene/Renderer 的实例化语义上属于 RendererModule，构造函数挂一份纯粹是"还没迁移完"的残留
- **浪费资源 + 潜在副作用**：`new THREE.WebGLRenderer()` 即使不用也会创建 WebGL context，立即丢弃不仅浪费还可能导致 context lost 告警
- **可测试性**：把 "Scene 从哪里来" 收束到一个模块的 create 里，测试时替换掉 RendererModule 就能整体替换渲染层（符合 ECS 模块化初衷）
- **缓存字段保留（Q1=A 不选 C）**：63 处 `this.scene` + 16 处 `this.renderer` + 4 处 `this.labelRenderer` 全量改 `RendererModule.getXxx(this.gameContext)` 工作量过大且收益低；保留字段作缓存（register 后回填），外部需要时走静态方法，两者并存是最务实的折衷
- **definite assertion 比 `| undefined`更好**：如果用 `scene: THREE.Scene | undefined`，63 处使用点全部要加 `!`/`?.` —— 破坏性远大于加 3 个 `!` 的字段声明

### 适用场景
- **任何"构造函数 new 占位，后续被真实实例覆盖"的字段**：一律诊断为"模块化未完成"的信号，应迁移到对应模块的 `create()` 返回值
- **ECS 重构时**：Three.js/Renderer/PhysicsWorld 这类 heavy 对象的实例化入口必须唯一，且在 Module 的 create 中
- **依赖链分析法**：重构构造函数时，先 grep 出"用 this.scene 做参数的 `new XxxManager(this.scene)`"，确定哪些必须推迟；不依赖的保留构造函数原位（如本次 PhysicsWorldManager 虽然不依赖 scene 但与依赖的统一推迟，保证生命周期一致）
- **向后兼容 setResource**：新 state 字段同时 setResource 到 World —— 所有既有 `getResource(world, SceneResource)` 消费者零改动

### 验证指标
- tsc `-p packages/viewer-sdk/tsconfig.json --noEmit` 过滤预存 TS6133 后零错误
- 构造函数内**无任何** `this.scene/renderer/labelRenderer/camera/debugManager/npcManager/terrainManager/physicsWorldManager` 的实际访问（仅注释）
- 63 处 `this.scene` 使用点零改动（都在 bootstrap 之后才被调用）

---

## EVOL-20260423-007 | register 异步化：async/await + registerAll + bootstrap 入口 {#EVOL-20260423-007}

- **触发**: user-correction
- **日期**: 2026-04-23
- **优先级**: high
- **关键词**: async register, Promise<void>, registerAll, 启动链路异步化, bootstrap, 构造函数副作用下沉, 命名冲突

### 原始做法/认知
`WebEngine.register(module): void` 为同步方法。当 `module.create()` 或 `module.init()` 返回 Promise 时主动抛错 "请等待 register 异步版本"。构造函数内部直接调用 `this.init()` 完成 ECS 模块注册 —— 这使得"异步模块"根本无法在当前架构落地。

### 正确做法/新认知
1. **`register` 改为 `async`，签名 `Promise<void>`**：内部对 `create()` / `init()` 返回值统一 `await`，同步返回值会被包装为立即 resolve 的 Promise，零代价兼容。
2. **新增 `registerAll(modules[])`**：内部 `for...of await register(m)` 串行推进，保证前一个模块的 state 已落入 `__modules` Map 再启动下一个。
3. **拆出 `public async bootstrap(): Promise<void>`** 替代构造函数中同步的 `this.init()`：
   - 原构造函数 `this.init()` 调用被移除，改由调用方 `new WebEngine(...); await engine.bootstrap()` 两段式启动
   - **命名避坑**：本想叫 `start()`，但 `WebEngine` 已有 `public start(): void` 方法启动主循环 —— 首次编译报 `TS2393: Duplicate function implementation`。最终改名 `bootstrap()`，语义更准确（一次性引导 vs 可重复的主循环启停）
4. **unregister / dispose 保持同步**（用户选择 Q4=B）：最小扩散。
5. **外层调用链同步迁移**：`ViewerSDK.initManagers` 改 `async`，构造 `WebEngine` 后插入 `await this.sceneManager.bootstrap()`；`ViewerSDK.init` 中 `this.initManagers(...)` 改 `await this.initManagers(...)`。h5 Vue 页面因已经 `await viewerSDK.init(...)`，零改动。

### 原因
- **构造函数不能 `await`**：这是改造的核心物理约束。把初始化副作用下沉到 `bootstrap()` 是 JS/TS 异步构造的规范模式（参考 `init()`-after-`new` pattern），比"异步构造函数替代品"更清晰
- **零抛错 > 动态分支**：旧代码"检测 Promise 就抛错"是面向未来的占位 guard；改 async 后让类型系统自动覆盖所有情况（`await` 对同步值无副作用），动态检查变成静态类型保证
- **串行 vs 并行默认串行**（Q2=B 的 registerAll）：ECS 模块之间天然有依赖顺序（Renderer 先于 Viewport），并行注册等价于放弃依赖保证；默认串行最安全，需要并行的调用方可直接 `Promise.all(modules.map(m => engine.register(m)))`
- **命名避冲突**：在为类添加新的初始化方法前必须 grep 现有同名方法；`start`/`init`/`setup` 这类常用词高度易撞车

### 适用场景
- 同类场景：对外暴露 `register/use/install/attach` 等插件注册 API 时，一开始就设计为 `async` 并用 `await` 吸收同步返回值 —— 比"同步版本 + 未来异步版本"的二元设计简单
- 构造函数里若含 I/O、跨资源、跨模块初始化，立即抽取 `async init()` 入口；即使当下所有依赖都是同步，也优先保留异步入口形态
- 检查仓库中所有 `new XxxClass(...)` 调用点，确定是否需要补 `await xxx.bootstrap()`；对外部框架（Vue/React）入口若已 async 化，新增 `await` 通常不产生破坏

### 调用模式对照
```typescript
// 旧（同步）
const engine = new WebEngine(container, configUrl, ...);
engine.register(rendererModule);     // void
engine.register(viewportModule);     // void

// 新（异步）
const engine = new WebEngine(container, configUrl, ...);
await engine.bootstrap();             // 内部已 await registerAll([renderer, viewport])
// 或独立场景使用：
await engine.register(someAsyncModule);
await engine.registerAll([moduleA, moduleB, moduleC]);  // 串行
```

---

## EVOL-20260423-006 | 持续清理死代码：setModuleState 零调用 {#EVOL-20260423-006}

- **触发**: user-correction
- **日期**: 2026-04-23
- **优先级**: medium
- **关键词**: 反冗余, 死代码清理, setModuleState, 封装泄漏, 持续重构, API 表面最小化

### 原始做法/认知
`types/ecs.ts` 中同时保留 `getModule / setModuleState / removeModuleState` 三件套，视为对称的"模块状态 CRUD API"。

### 正确做法/新认知
Grep 全仓后发现 `setModuleState` **零业务调用**：
- `scene-manager.register()` 直接使用 `this.gameContext.__modules.set(module, state)` 写入，未经辅助函数
- 当前 viewport/renderer 两个模块也未实现 `create()`，该路径根本不走
- `getModule` 13 处使用、`removeModuleState` 2 处使用（viewport/renderer dispose）—— 唯独写入端没调用方

因此删除 `setModuleState`，文件从 312 行缩至 299 行。scene-manager 的直写保持不变（只有 1 处写入点，不必额外抽象）。

### 原因
- **对称性不是保留 API 的充分理由**：如果写入只有 1 处且来自框架内部（register），辅助函数反而成了"仅用于打印日志/类型提示"的空壳
- **封装泄漏判断**：scene-manager 直接 `__modules.set()` 已经泄漏了"内部字段"注释，但该行就地注释充分，不比走一层函数差
- 坚持"零调用即删除"原则，抵抗"先留着以后会用"的幻觉

### 适用场景
- 定期审视 API 三件套（create/read/delete），任意一角零调用即说明实际模式非对称
- 清理前用 grep 确认调用方数量，而非阅读 JSDoc 猜用途
- 当框架内部唯一调用方选择"直写"而非"通过辅助函数"，说明辅助函数设计过度

---

## EVOL-20260423-001 | IEngineModule 应按 thirdroom defineModule 风格（对象字面量+create/init） {#EVOL-20260423-001}

- **触发**: user-correction
- **日期**: 2026-04-23
- **优先级**: high
- **关键词**: IEngineModule, defineModule, thirdroom, 对象字面量, 反冗余, ECS 模块定义

### 原始做法/认知
在 `20260422-渲染视口ECS模块` 的 v2.0 实现中，viewport 和 renderer 模块使用了**双层结构**：
- 外层 `class ViewportModule implements IEngineModule`（持有 Three.js 实例字段、实现 update/dispose）
- 内层 `ViewportModuleDef = defineModule<ViewportModuleState>('Viewport', ctx => { ... })`
- class 的 init() 内部再调用 `ViewportModuleDef.init(this.ctx)` 并手动 `ctx.__modules.set(def, state)`

这种结构有明显冗余：class 几乎只是 ModuleDef 的 facade，两个概念并存且含义重叠。

### 正确做法/新认知
参照 thirdroom `src/engine/module/module.common.ts` 的 `Module<ThreadContext, ModuleState>` 接口，
将 `IEngineModule` 扩展为**泛型 + 可选 create/init 的统一接口**：

```ts
interface IEngineModule<ModuleState extends object = object> extends ModuleLike<ModuleState> {
  readonly name: string;
  readonly priority: number;
  create?: (ctx: GameContext, loader: ModuleLoader) => ModuleState | Promise<ModuleState>;
  init?: (ctx: EngineContext) => void | (() => void) | Promise<void> | Promise<() => void>;
  update(dt: number, ctx: EngineContext): void;
  dispose(): void;
}
```

viewport/renderer 直接以**对象字面量**形式声明：

```ts
export const ViewportModule: IEngineModule<ViewportModuleState> = {
  name: 'viewport', priority: 1,
  create(ctx, loader) { /* 创建 Camera、初始化 Component，返回 state */ },
  init(context) { /* 创建 OrbitControls，返回 cleanup */ },
  update(dt, context) { /* 各 System 依次执行 */ },
  dispose() { /* ... */ },
};
```

`WebEngine.register(module)` 负责自动触发 create → `setModuleState` → init，并保存 cleanup。
删除并行的 `ViewportModuleDef` / `RendererModuleDef`。

### 原因
1. **反冗余**：一个概念就够了（对象字面量 Module），不需要 class 外壳包装 ModuleDef 内核
2. **对齐主流 ECS 框架**：thirdroom 的 `defineModule` 是经过生产验证的 Module 定义模式
3. **简化 API 表面**：用户只需学习一种 Module 定义方式
4. **生命周期职责清晰**：
   - `create` = 构建自己的 state（不依赖其他模块）
   - `init` = 二次初始化（可依赖其他模块 state，如 OrbitControls 依赖 Renderer.domElement）
   - cleanup 由 init 返回，dispose 作为兜底
5. **Adapter 类不受影响**：create/init 为可选，Adapter（只有 update/dispose）保持原样

### 适用场景
- 定义任何需要持有内部状态的 ECS 模块（如 Camera/Renderer/Physics/Character 等引擎级模块）
- 需要在模块间传递状态时，统一通过 `getModule(ctx, ModuleObj)` 从 GameContext.__modules 访问
- **关键原则**：如果一个 Module 会持有"内部 state"，就用 create 返回 state；如果没内部 state（纯 Adapter），不实现 create/init 即可

### 关联
- PRD: `docs/prd/20260422-renderer-viewport-ecs-modules.md` v2.1
- 工作流: `docs/x-flow/active/20260422-渲染视口ECS模块/` CORR-001
- 参考：`/Users/linfan/work/ecs架构/thirdroom/src/engine/module/module.common.ts`

---

## EVOL-20260423-002 | 对象字面量 vs class 写法的权衡 — 保留 class 作为 IEngineModule 的承载形式 {#EVOL-20260423-002}

- **触发**: user-correction
- **日期**: 2026-04-23
- **优先级**: high
- **关键词**: IEngineModule, class, 对象字面量, OOP 风格, 实例方法, 封装性

### 原始做法/认知
基于 EVOL-20260423-001 的澄清问答中，用户选择 Q1=A"对象字面量完全替代 class"，
于是把 `ViewportModule`/`RendererModule` 全部改为对象字面量形式：
```ts
export const ViewportModule: IEngineModule<ViewportModuleState> = { name, priority, create, init, update, dispose };
```
并把所有对外 API 拆成独立的辅助函数（`getViewportCamera(ctx)` / `setRendererToneMappingType(ctx, type)` / ...）。

### 正确做法/新认知
用户后续纠正：**应保留 `class ViewportModule implements IEngineModule<ViewportModuleState>` 的 class 写法**，
仅 `IEngineModule` 接口本身采用 v2.1 新设计（泛型 + `create?` + `init?`）。

- class 实现 IEngineModule 的所有生命周期方法（create/init/update/dispose）作为实例方法
- 对外 API（如 `getCamera()` / `setToneMappingType()` / `handleResize()`）还原为**实例方法**
- `scene-manager.ts` 恢复 `new ViewportModule()` / `new RendererModule()`，通过 `this.viewportModule.getCamera()` 访问
- 内部访问自己的 state 时，使用 `getModule<ViewportModuleState>(ctx, this)`（需手动标注泛型因为 `this` 在 class 内类型推断不完整）
- 删除为对象字面量写的大量辅助函数导出

### 原因
1. **封装性**：模块持有 Three.js 运行时对象（Renderer、LabelRenderer、OrbitControls）引用时，class 的字段封装和 this 语义比对象字面量更直观
2. **IDE 友好度**：`viewportModule.getCamera()` 有自动补全、Go to Definition 直达实例方法；辅助函数方案下需要记住大量散落的函数名（`getViewportCamera` / `getViewportOrbitControls` / `handleViewportResize` ...）
3. **调用方心智负担低**：WebEngine 已经以"类 + register"模式组织了 9 个 Adapter（character/physics/npc/...），ViewportModule/RendererModule 保持 class 与整体风格一致
4. **接口保持 v2.1 优势**：IEngineModule 本身仍保留可选 `create`/`init` + 泛型 ModuleState，这样 state 存储仍然走 `GameContext.__modules`，Adapter 类依然不用实现 create/init

### 适用场景
- 在已有 OOP 风格管理器体系的项目中引入 thirdroom 风格的接口设计时，**接口层泛型化**比**实现层对象字面量化**更有价值
- 实现层优先保留 class，以兼容项目原有代码风格
- 仅当模块确实是**无状态的纯函数集合**时才考虑对象字面量；有运行时引用要持有的模块保持 class

### 对 EVOL-20260423-001 的修订
EVOL-20260423-001 的"对象字面量 Module + 辅助函数" **不应作为普适推荐**；
对"需要持有运行时引用"的模块，class 实现仍是首选。
EVOL-20260423-001 的**接口层面**的改造（IEngineModule 泛型化 + create/init）保持有效。

### 关联
- 工作流: `docs/x-flow/active/20260422-渲染视口ECS模块/` CORR-002
- 涉及文件：
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/viewport/viewport-module.ts`（class 恢复）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/renderer/renderer-module.ts`（class 恢复）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`（new + 实例方法）

---

## EVOL-20260423-003 | 清理前期为对象字面量风格保留的 defineModule/ModuleDef 死代码 {#EVOL-20260423-003}

- **触发**: user-correction
- **日期**: 2026-04-23
- **优先级**: medium
- **关键词**: 反冗余, 死代码清理, defineModule, ModuleDef, AsModuleDef, ModuleStateOf

### 原始做法/认知
在 EVOL-20260423-001 → EVOL-20260423-002 的来回调整中，`types/ecs.ts` 累积了两套并行的 Module 定义 API：
- v2.0 风格：`ModuleInitFn<T>` / `ModuleDef<T>` / `defineModule()` / `initializeModules()`
- v2.1 风格：`ModuleLike<T>` + `getModule/tryGetModule/setModuleState/removeModuleState`

CORR-002 后 viewport/renderer 恢复 class 写法，整个项目中不再有任何地方使用
`defineModule` / `ModuleDef` / `ModuleInitFn` / `initializeModules`——但它们仍在源码里，成为死代码。
类似地 `types/engine.ts` 中的 `AsModuleDef` / `ModuleStateOf` 类型别名也从未被任何文件导入使用。

### 正确做法/新认知
**发现一个导出的 API 不再被使用时应立即清理**，不要留着"以防万一"：
- 从 `types/ecs.ts` 删除 `ModuleInitFn`、`ModuleDef<T>`、`defineModule()`、`initializeModules()`
- 从 `types/engine.ts` 删除 `ModuleStateOf<M>`、`AsModuleDef<M>` 类型别名
- 更新 `__modules` 注释和 `getModule` 错误消息以反映"只有 IEngineModule 作为 key"的当前事实

保留的 API：
- `ModuleLike<T>`（被 `IEngineModule<State>` extends）
- `getModule` / `tryGetModule`（class 内部读取自己的 state）
- `setModuleState` / `removeModuleState`（WebEngine.register/unregister 维护 __modules）

### 原因
1. **反冗余原则**：不使用的代码既增加阅读负担，也会误导后来者以为两套 API 同时推荐
2. **API 表面最小化**：模块定义方式统一为"class implements IEngineModule<State>"一种
3. **清理的安全性已验证**：通过 `search_content` 全局搜索确认了零使用点，tsc 编译 0 错误

### 适用场景
- 任何"为短期方案引入、但方案调整后遗留"的导出 API，应在下一次自检时主动清理
- 架构迭代时利用 `search_content` + 全局匹配导出名作为"死代码探针"

### 关联
- 工作流: `docs/x-flow/active/20260422-渲染视口ECS模块/` CORR-003
- 涉及文件：
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts` v2.2.0
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts` v2.1.1

---

## EVOL-20260423-004 | 持续清理：删除外部零调用的实例方法和工具函数 {#EVOL-20260423-004}

- **触发**: user-correction
- **日期**: 2026-04-23
- **优先级**: medium
- **关键词**: 反冗余, 死代码清理, API 表面最小化, 持续重构

### 原始做法/认知
CORR-003 清理后仍残留一些"为了 API 完整性预先添加"但**项目内零调用**的导出/方法：
- `viewport-module.ts`: `getGameContext() / setRenderSizeLimit() / getRenderScale()`
- `renderer-module.ts`: `getGameContext()`
- `types/ecs.ts`: `tryGetModule() / hasResource() / SystemFn`
- `types/engine.ts`: 文档注释仍写"对象字面量风格优先"，与 CORR-002 后的 class-first 决策不一致

### 正确做法/新认知
**任何"以备万一"的导出在被调用前都不该存在**——清理标准：
1. 用 `search_content` 全局匹配导出名
2. 排除自定义文件、注释提及
3. 零外部使用 → 删除

具体动作：
- 删除 viewport: `getGameContext / setRenderSizeLimit / getRenderScale`（保留 `getCamera / getOrbitControls / setInitialCameraDistance / handleResize`，scene-manager 有用到）
- 删除 renderer: `getGameContext`（保留 `getRenderer / getLabelRenderer / setupToneMapping / setToneMappingType / setToneMappingExposure / getToneMappingType / getToneMappingExposure`）
- 删除 ecs.ts: `tryGetModule`（class 内 getState 用 try/catch + getModule 即可）/ `hasResource`（无人调用）/ `SystemFn`（无人用作类型标注）
- 修订 engine.ts IEngineModule 的 JSDoc：从"对象字面量风格优先"改为"推荐 class 实现，也支持对象字面量"

### 原因
1. **API 表面最小化**：每个对外导出都是契约负担，零调用的导出只增加阅读心智，不带来价值
2. **文档与决策一致**：CORR-002 已确定 class-first，文档仍宣传对象字面量会误导后来者
3. **可逆性高**：未来真需要再加回，比保留废弃 API 更安全

### 适用场景
- 每次架构迭代/方案回滚后，对所有改动文件进行**死代码扫描**作为收尾步骤
- 标准扫描命令：`search_content` + `grep -v` 过滤定义点 + 阅读外部使用情况

### 已沉淀的 v2.x 模块定义最终形态
1. **接口** (`IEngineModule<State extends object>`): `name / priority` 必需 + `create? / init? / update / dispose` 可选/必需混合
2. **状态访问** (ecs.ts): 仅保留 `getModule / setModuleState / removeModuleState` + `ModuleLike<T>`
3. **资源管理** (ecs.ts): `defineResource / setResource / getResource / tryGetResource / removeResource`（删除了 hasResource）
4. **实例化**: `new ViewportModule()` / `new RendererModule()`，对外 API 全部为实例方法
5. **scene-manager 集成**: `register(instance)` 自动触发 create→setModuleState→init 生命周期，保存 init 返回的 cleanup

### 关联
- 工作流: `docs/x-flow/active/20260422-渲染视口ECS模块/` CORR-004
- 涉及文件：
  - `viewport/viewport-module.ts` v2.1.1
  - `renderer/renderer-module.ts` v2.1.1
  - `types/ecs.ts` v2.2.1
  - `types/engine.ts` v2.1.2

---

## EVOL-20260423-005 | 去除模块内部 ctx 缓存：对外 API 改为静态方法 + dispose 增加 ctx 参数 {#EVOL-20260423-005}

- **触发**: user-correction
- **日期**: 2026-04-23
- **优先级**: high
- **关键词**: 去 private ctx, 静态方法, 纯函数式模块, dispose(ctx), IEngineModule 接口演进

### 原始做法/认知
CORR-002/003/004 后的 ViewportModule / RendererModule：
- 仍持有 `private ctx: GameContext | null = null` 字段
- create/init/update 每次被调用时会"顺手"把 ctx 赋值给 this.ctx 缓存
- 对外实例方法 `getCamera() / setToneMappingType(type) / handleResize(container, renderer)` 依赖 this.ctx
- dispose() 也从 this.ctx 读取 world 做清理

问题：模块 class 变成了"有状态对象"（不是业务状态，而是基础设施上下文的缓存），违背"模块即定义"的目标。

### 正确做法/新认知
彻底移除 class 中的 `private ctx` 字段，让模块成为**仅持有 name/priority 常量**的"纯定义型" class：
- `create(ctx, loader)` / `init(context)` / `update(dt, context)` / `dispose(context)` 都从参数获取 ctx，不缓存到字段
- **IEngineModule.dispose 签名升级**：`dispose(): void` → `dispose(ctx: EngineContext): void`
  - 9 个 Adapter 同步加 `_ctx: EngineContext` 参数（内部用不到，下划线前缀）
  - WebEngine.unregister 调用 module.dispose 时构造 EngineContext 传入
- **对外 API 改为 `static` 方法**，首参 `ctx: GameContext`，需要 module state 时第二参为 `instance: XxxModule`：
  ```ts
  // 旧：this.viewportModule.getCamera()
  // 新：ViewportModule.getCamera(this.gameContext)
  
  // 旧：this.rendererModule.setToneMappingType(type)
  // 新：RendererModule.setToneMappingType(this.gameContext, this.rendererModule, type)
  ```
- scene-manager 保留 class 实例（供 `engine.register(instance)`）+ `private gameContext`，所有对外调用统一用静态方法 + 传 `this.gameContext`

### 原因
1. **纯定义语义**：class 只存 name/priority 这两个常量 + 实现接口方法；运行时状态全部走 GameContext.__modules
2. **调用方显式控制上下文**：scene-manager 清楚地看到自己在传什么 ctx，避免模块内部"偷偷"缓存与外部不一致的 ctx
3. **未来多线程友好**：若引入 Worker，ctx 可能按线程不同而不同；模块若缓存 ctx 就会跨线程错配
4. **对齐 thirdroom 风格**：thirdroom 的 Module 本身就是纯数据 + 函数，不缓存 ctx

### 代价与权衡
- 调用方签名变长：`ViewportModule.setInitialCameraDistance(ctx, instance, distance)` 比 `viewport.setInitialCameraDistance(distance)` 啰嗦
- 9 个 Adapter 都要改 dispose 签名（一次性改完即可，改动简单）
- 静态方法失去了 IDE 的"点方法"自动补全便利性（需要先敲 `ViewportModule.` 才能看到方法列表）

综合评估：ctx 显式化带来的清晰度 > 调用长度代价，值得。

### 调用方迁移规则
| 旧调用 | 新调用 |
|---|---|
| `viewport.getCamera()` | `ViewportModule.getCamera(ctx)` |
| `viewport.getOrbitControls()` | `ViewportModule.getOrbitControls(ctx)` |
| `viewport.setInitialCameraDistance(d)` | `ViewportModule.setInitialCameraDistance(ctx, viewport, d)` |
| `viewport.handleResize(container, renderer)` | `ViewportModule.handleResize(ctx, viewport, container, renderer)` |
| `renderer.getRenderer()` | `RendererModule.getRenderer(ctx)` |
| `renderer.getLabelRenderer()` | `RendererModule.getLabelRenderer(ctx)` |
| `renderer.setToneMappingType(type)` | `RendererModule.setToneMappingType(ctx, renderer, type)` |
| `renderer.setToneMappingExposure(e)` | `RendererModule.setToneMappingExposure(ctx, renderer, e)` |
| `renderer.getToneMappingType()` | `RendererModule.getToneMappingType(ctx)` |
| `renderer.getToneMappingExposure()` | `RendererModule.getToneMappingExposure(ctx)` |
| `renderer.setupToneMapping(type, exp)` | `RendererModule.setupToneMapping(ctx, renderer, type, exp)` |

**传 instance 的判定规则**：方法需要读/写模块自己的 state（`RendererModuleState / ViewportModuleState`）→ 传 instance；只需要 world 上的 Resource → 不传 instance。

### 关联
- 工作流: `docs/x-flow/active/20260422-渲染视口ECS模块/` CORR-005
- 涉及文件：
  - `types/engine.ts` v2.2.0（IEngineModule.dispose 签名变更）
  - `viewport/viewport-module.ts` v2.2.0
  - `renderer/renderer-module.ts` v2.2.0
  - `scene-manager.ts` v1.2.2
  - 9 个 Adapter 文件（dispose 签名统一）

---





## EVOL-20260424-003 | 单线程项目禁止照搬多线程框架的 Resource/RemoteResource 抽象 {#EVOL-20260424-003}

- **触发**: user-correction（父需求归档后用户立即指出 Resource 退化为冗余 Map）
- **日期**: 2026-04-24
- **优先级**: high
- **关键词**: 框架移植, Cargo Cult, thirdroom, Resource, RemoteResource, 单线程, Module.state, 抽象动机, 反冗余, 飞轮 ROI
- **来源需求**: 20260424-resource机制移除（iteratesFrom 20260422-渲染视口ECS模块）

### 原始做法/认知

参照 thirdroom 引入 `setResource(SceneResource, scene)` / `getResource(ctx, SceneResource)` 通道，将 scene/renderer 等 heavy 对象注册到 `ctx.__resource: Map<Token, unknown>`。理由："对齐 thirdroom"。

### 正确做法/新认知

**删除 Resource 机制全部 6 个 Token + 4 个 API + `__resources` 字段 + `types/resources.ts` 整文件**。共享对象统一下沉到 `Module.state`，跨模块访问 `getModule(ctx, M).state.x`。

### 原因

thirdroom 的 Resource 本质是**多线程 RemoteResource 协议层**（schema + tripleBuffer 跨 Worker 同步 SAB）。本项目是**单线程 Three.js**，直接对象引用足矣。Resource 在本项目语境下退化为"带全局索引的 Map"，与 `getModule().state` 通道完全功能重叠 — 是模仿驱动设计（Cargo Cult）的典型失误。

同类失误已在 EVOL-20260423-001/002（class vs 对象字面量对齐）出现过 2 次，本次是第 3 次，**必须升级为 Rules**。

### 适用场景

DESIGN 阶段任何"对齐 X 框架 / 参照 Y 项目 / 采用 Z 模式"的决策，必须执行"框架移植预设审查 5 问"：
1. 目标框架的部署预设（单/多线程）
2. 运行预设（浏览器/Node/WASM）
3. 状态共享预设（引用/拷贝/视图）
4. 本项目实际预设的差异
5. 抽象动机审查（在本项目仍成立？）

任一项回答"该抽象动机不成立" → 用本项目原生抽象替代。

### 飞轮 ROI 元观察

本需求作为"自我修订型"（iteratesFrom 父需求）的首个完整案例：
- searchBudget = 13/100（13% — 历史最低）
- clarifyRounds = 0
- defects = 0（一次通过）
- 风险预测准确率 = 100%（6/6）

证明记忆飞轮在"同作者短期内的二次重构"场景下 ROI 极高，应作为飞轮设计的核心目标场景之一。

---


## EVOL-20260427-001 | Vue SFC `<script>` 内 @changelog 不能用 markdown 表格/裸 `*/`（编译回归） {#EVOL-20260427-001}

- **触发**: defect-trace（自检阶段引入回归）
- **日期**: 2026-04-27
- **优先级**: high
- **关键词**: vue-sfc, @changelog, markdown-table, jsdoc, vite-vue-compiler, babel-parser, comment-pitfall

### 原始做法/认知

按 `references/code-indexing-spec.md` 规范，在 Vue SFC 的 `<script setup lang="ts">` 块顶部插入标准 `@changelog` 注释：

```ts
/**
 * @changelog
 * | 版本   | 变更说明                        | 关联     |
 * | v1.1.0 | D2: 26 处 setSky*/setCloud* ... | REQ: ... |
 * /@changelog
 */
```

### 正确做法/新认知

Vue SFC 的 `<script>` 块由 `@vue/compiler-sfc` 经 `@babel/parser` 解析，对 JSDoc 块注释中的 markdown table 与 `*/` 序列均有以下两处致命陷阱：

1. **markdown 表格的 `|` 会被 babel 当作位运算符解析**：表格的中间分隔符让 babel 抛 `Missing semicolon`，整个 SFC 编译失败
2. **`*/` 序列会提前关闭注释块**：示例中的 `setSky*/setCloud*` 字面量包含 `*/`，会让 JSDoc 提前终结，后续代码错乱

**Vue SFC 中的安全格式**（替代 markdown 表格）：

```ts
/**
 * @changelog
 *   v1.1.0 - D2: 26 处 sceneManager.setSkyXxx/setCloudXxx 调用迁移到 SkyModule/CloudModule
 *            REQ: 20260427-light-ecs-module
 *            TECH: 04_design_tech-design.md §3.3
 * /@changelog
 *
 * @author fancylin
 */
```

要点：
- 用缩进列表替代 `| ... |` 表格（`.ts` 文件不受影响仍可用表格，仅 `.vue` 受限）
- 函数/方法名通配符不要用 `*`，改用 `Xxx` 或具名后缀（如 `setSkyTime`/`setSkyExposure`/`setCloud*` → `setSkyXxx`/`setCloudXxx`）

### 原因

`.ts` 文件的 babel 解析在文件级别带 `attachComments`，注释内容不参与 AST。但 vue 的 SFC 在抽取 `<script>` 内容时，使用了较严格的 babel 模式，注释中的 `|` 字符仍可能被某些版本的 vue-compiler 误判（实测 vite 6.4 + @vue/compiler-sfc 触发）；而 `*/` 是 C-family 语言注释结束符，永远是错误。

### 适用场景

- 任何 `.vue` 文件的 `<script setup>` 块顶部 JSDoc 注释
- 含动态版本号、变更项较多的场景，原表格格式必须替换
- IMPL/IMPL_SELF_CHECK 阶段在 .vue 中补 @changelog 时

### 关联

- REQ: 20260427-light-ecs-module / x-flow active
- 文件: `packages/scene-operator-template/h5/src/components/DebugPanel.vue`
- 规范: `.codebuddy/skills/x-smart-workflow/references/code-indexing-spec.md`（建议补充 .vue 例外条款）

---

## EVOL-20260427-002 | ECS 模块化「字段存在即启用」语义需保留兜底默认值（Breaking 删除原 createDefaultDirectionalLights 导致人物无光） {#EVOL-20260427-002}

- **触发**: defect-trace（用户回归发现：T2 手动回归"人物身上的光不见了"）
- **日期**: 2026-04-27
- **优先级**: high
- **关键词**: ecs-module, light-module, default-fallback, breaking-change, regression, character-lighting, three.js, directional-light, ambient-light, lightingConfig, semantic-trap

### 原始做法/认知

D-6 / D-9 设计：「lighting 子字段存在即 register 对应 ECS 子模块」，`LightModule.init` 严格按字段决策：

```ts
// 旧 BUG 实现
const lighting = configManager.getLightingConfig();
if (lighting?.ambient)        await engine.register(ambientModule);
if (lighting?.sky)            await engine.register(skyModule);
if (lighting?.directional?.length) await engine.register(directionalModule);
if (lighting?.cloud)          await engine.register(cloudModule);
```

D1 同时删除了 scene-manager 中的 `createDefaultDirectionalLights()` 兜底（注释云"已由 ECS 子模块默认值托管"）。

### 正确做法/新认知

**「字段存在即启用」的语义只适用于「装饰性可选」模块（sky、cloud），不适用于「人物可见性必需」模块（ambient、directional）。**

旧 `setupLights` 在 `lightingConfig` 缺失时调用 `createDefaultDirectionalLights`，创建 1 ambient + 3 directional（主/补/背）保证 PBR 材质（人物模型）可见。新 ECS 路径删了这个兜底但**没有在 LightModule.init 里恢复 register 决策的兜底**——导致「无 lighting 配置 → 0 光源 → 人物全黑」回归。

**修复**：

1. `LightModule.init`：ambient / directional **永远 register**（无论 lighting 是否存在）
2. `AmbientModule.create`：已有内置默认值（color=#fff, intensity=0.8）✓
3. `DirectionalModule`：新增 `DEFAULT_DIRECTIONAL_CONFIGS` 常量（主/补/背 3 灯，与旧 createDefaultDirectionalLights 等价），`init` 中当 `lighting.directional` 缺失或空数组时使用兜底
4. sky / cloud 仍按字段决策（装饰性，缺失符合直觉）

### 原因

「字段存在即启用」是配置驱动语义，但**Breaking 删除内联兜底前必须确认 ECS 子模块已经具备完整的「无配置自启动」能力**。本次回归的根因是：ECS 模块的「内置默认值」只在「被 register」之后才生效，而 register 决策本身依赖配置存在。链路被切断。

更深层的设计原则：**对人物/场景可见性有强保障的模块（光照、相机），register 必须有"默认场景"兜底；对 UI/装饰可选的模块（sky、cloud、debug），按配置字段决策**。

### 适用场景

- ECS 模块化重构：删除 scene-manager 内联兜底前
- IMPLEMENT 阶段评审 D1（Breaking）任务：必须穷举"无配置/部分配置"场景
- IMPL_TEST 阶段：T2 手动回归必须包含「不带 lighting 配置的最简场景」一项
- code-indexing-spec 建议补充：Breaking 类 changelog 必须列出"被删除的兜底逻辑及替代方案"

### 关联

- REQ: 20260427-light-ecs-module / x-flow active
- 修复文件: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/light-module.ts` (v1.1.0)
- 修复文件: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/directional/directional-module.ts` (v1.1.0)
- 反例代码: 旧 `scene-manager.ts:createDefaultDirectionalLights` (HEAD 已删)
- 验证日志: `[LightModule] ... (fallback: ambient-default, directional-default)` + `[DirectionalModule] ... (using DEFAULT_DIRECTIONAL_CONFIGS fallback)`

---

## EVOL-20260428-001 | Phase 11 IMPL_SELF_CHECK 必须强制 `eslint --fix`，仅 `--check` 会让 prettier 行宽错误流到 Phase 13 {#EVOL-20260428-001}

- **触发**: retry-success（Phase 13 自动化阶段连续两次发现 Phase 11 自检遗漏的 prettier 错误）
- **日期**: 2026-04-28
- **优先级**: medium
- **关键词**: impl-self-check, eslint, prettier, --fix vs --check, sky-module, point-light-module, AUTO-FIX, Phase 11 漏网, 行宽折叠

### 原始做法/认知

Phase 11 IMPL_SELF_CHECK 阶段执行 `npx eslint --check` 验证业务代码 0 errors 即放行进入 Phase 13。本需求 Phase 11 自检报告显示「业务代码 0 ERROR」，但 Phase 13 实际跑 `eslint` 时发现 2 处 prettier 行宽错误：

- `light/sky/sky-module.ts:243` — `static updateUniforms(...)` 函数签名跨行未折叠
- `light/point-light/point-light-module.ts:89` — `console.log` template literal 跨行未折叠

### 正确做法/新认知

**Phase 11 IMPL_SELF_CHECK 的 lint 验证必须强制 `eslint --fix`**（保存修复后再 `--check` 兜底），原因：

1. `eslint --check` 仅"报告"问题，不"修复"；prettier 行宽这种**确定性**修复完全应在自检阶段消除
2. 本类错误流到 Phase 13 后会被记录为 AUTO-FIX 缺陷条目，污染缺陷报告（本次 AUTO-FIX-001/002）
3. Phase 13 是「测试执行」阶段，不应承担「样式修复」职责，违反阶段单一职责

**Phase 11 self-check 标准 lint 流程**（修订建议）:

```bash
# 1. 强制 --fix（自动修复 prettier/可修复 ESLint 规则）
npx eslint --fix '<changed files>'

# 2. --check 兜底（保证无残留）
npx eslint '<changed files>' --max-warnings=0

# 3. 业务代码 0 ERROR 才放行
```

### 原因

- **Cargo Cult 反面案例**：照搬 `--check` 是早期 CI 流水线的"只读验证"心智，但 Phase 11 是**带写权限的本地自检**，应该利用 `--fix` 的修复能力
- **缺陷分级污染**：本类样式问题被 Phase 13 记录为缺陷会让真正的业务缺陷被淹没（本次 AUTO-FIX-001/002 占用 11_test_defects.md 表格 2 行）
- **重复出现信号**：本次 sky / point-light 两文件同类错误同一 phase 同一根因 → 二次触发模式，必须升级为规则
- **零成本修复**：`--fix` 对已合格代码无副作用，对不合格代码自动修复，无负向影响

### 适用场景

- 任何 IMPL_SELF_CHECK / pre-commit / pre-push 钩子的 lint 验证
- 任何团队合作中"个人本地 lint" vs "CI lint" 边界划分讨论
- 启用 prettier-eslint 集成的项目，prettier 规则可 100% 自动修复时

### 关联

- REQ: 20260427-light-ecs-module
- 缺陷: 11_test_defects.md AUTO-FIX-001 / AUTO-FIX-002
- 修订对象: `.codebuddy/skills/x-smart-workflow/phases/11-impl-self-check.md`
- 同类历史: 20260424-resource机制移除 / 20260422-渲染视口ECS模块 均无此问题，但样式错误流到测试阶段是首次出现 → 升级 Rules

---

## EVOL-20260428-002 | 大型重构后行数验证应区分「业务行」vs「@changelog/迁移说明注释行」 {#EVOL-20260428-002}

- **触发**: key-info（Phase 14 评审 WARN-001 时识别度量盲区）
- **日期**: 2026-04-28
- **优先级**: medium
- **关键词**: ac-line-threshold, scene-manager, refactor-validation, wc-l, 业务行 vs 注释行, @changelog 迁移痕迹, 度量陷阱, MIGRATION 注释, AC-10

### 原始做法/认知

PRD 验收标准 AC-10 / tech-design v2 内部目标使用 `wc -l <file>` 单一指标判定行数压缩成功（如 ≤2150 / ≤2400）。本需求 scene-manager.ts v2.5.0 实际 2261 行，超 v2 内部目标 2150 共 111 行 → 触发 WARN-001 缺陷。

但实际业务清理：
- 13+ 业务方法 grep 命中 → **0 业务行**（全部在 `@changelog v2.5.0` 注释 / 历史性删除清单 lines 994-1001）
- HDRI 12 public API grep 命中 → **0 业务行**（全部在 lines 980-985 / 2145-2147 迁移说明注释）
- 私有字段 grep → **0 命中**

净业务代码 -963 行（3224 → 2261），但被 100% 注释填充的 +111 行误判为"未达成"。

### 正确做法/新认知

**Phase 12 TEST_PLAN / Phase 14 TEST_VERDICT 中所有「行数阈值」类 AC 必须配套「注释比例」度量**：

```bash
# 1. 总行数（保留作粗指标）
total=$(wc -l < "$file")

# 2. 注释 + 空行（包括 //, /*, *, 空行）
comments_blank=$(grep -cE '^\s*(//|\*|/\*|$)' "$file")

# 3. 业务行 = 总行 - 注释/空行
business=$((total - comments_blank))

# 4. 验收准则建议
#   - 主指标：业务行 ≤ X（强约束）
#   - 副指标：总行 ≤ Y（软约束，超出 ≤30% 时由 ACCEPTANCE 评审注释合理性）
```

**Acceptance 评审决策树**（用于 Phase 14 处理超阈值情形）:

1. 主指标（业务行）通过 → ACCEPT（如本次方案 A）
2. 主指标失败但注释 100% 为「迁移痕迹/changelog/废弃说明」→ 评审是否蒸馏到独立 MIGRATION.md
3. 主指标失败且注释含活跃业务说明 → 回退 IMPLEMENT 阶段优化

### 原因

- **wc -l 单一指标的本质缺陷**：把"目的（清理业务复杂度）"和"手段（减少文件物理大小）"混淆，重构留下的迁移痕迹被错判为"未清理"
- **重构注释的价值**：`@changelog v2.5.0` 和「方法 X 已迁移到 ModuleY.api()」类注释是**未来维护者的导航**，删除会增加未来认知负担（git log 反查成本）
- **Phase 14 验收灵活性**：当超阈值 100% 由注释引起时，方案 A（放宽阈值）比方案 B（清理注释）更优 — 注释承担文档职责，独立 MIGRATION.md 增加交付物且降低发现率
- **元规则**：所有"数值型 AC"应配套「主/副指标 + 评审降级路径」，避免硬阈值在边界场景成为反生产力

### 适用场景

- 任何 ECS 模块化 / Manager 拆分 / 大规模 Breaking Change 类需求
- PRD 编写阶段：定义「行数 ≤ X」AC 时同步加「业务行 ≤ Y」副指标
- Phase 12 TEST_PLAN：行数 TC 必须包含 grep 业务清理 + 注释比例计算
- Phase 14 TEST_VERDICT：超阈值时使用上述决策树

### 关联

- REQ: 20260427-light-ecs-module
- 缺陷: 11_test_defects.md WARN-001
- PRD AC-10 修订: 03_clarify_prd-refined.md v1.2.0（阈值 ≤2400 维持 + v2 内部目标 2150→2280）
- 修订对象: `.codebuddy/skills/x-smart-workflow/phases/12-test-plan.md`（行数 TC 模板）+ `.codebuddy/rules/test-agent/RULE.mdc`

---

## EVOL-20260428-003 | TEST_PLAN 测试用例描述应基于「实际代码字段命名」而非「通用术语」 {#EVOL-20260428-003}

- **触发**: retry-success（Phase 13 验证 TC-008 时发现关键词检索失败）
- **日期**: 2026-04-28
- **优先级**: low
- **关键词**: test-plan, tc-008, config-manager, loadingPromise, inflight, cache, 字段命名, 关键词检索, 通用术语 vs 真实标识符

### 原始做法/认知

Phase 12 TEST_PLAN 编写 TC-008（验证 ConfigManager 幂等加载 + 并发去重）时使用通用术语命名验证关键字：「检索 `inflight` / `cache` 字段是否存在」。Phase 13 实际执行时 `grep -E 'inflight|cache'` 在 config-manager.ts 中 0 命中，需测试 agent 阅读源码后才发现实际字段名为 `loadingPromise`，等价语义。

### 正确做法/新认知

**Phase 12 TEST_PLAN 的「静态/grep 验证类 TC」必须基于实际代码字段命名**：

1. 编写 TC 前先读取目标源文件的实际命名（`read_file` + 定位字段/方法行）
2. TC 描述用真实标识符 + 一句话语义说明：
   - ❌ 「验证 ConfigManager 含 `inflight/cache` 并发去重机制」
   - ✅ 「验证 `config-manager.ts:112` `loadingPromise: Promise<ProjectConfig> \| null` 字段 + L131 并发去重 + L140 finally 清理」
3. 当语义抽象与具体命名差异大时，TC 描述模板 = `<真实标识符>(<位置>) — <语义说明>`

### 原因

- **测试可执行性**：通用术语让 Phase 13 grep 失败，测试 agent 需要二次推断；真实标识符直接可执行
- **追溯链路**：用真实命名让验收清单 §1 可直接 click-through 到代码定位
- **避免认知偏差**：通用术语依赖 agent 对"业内常用词"的认知，跨人/跨工具会失配

### 适用场景

- Phase 12 TEST_PLAN 编写所有「grep / 静态验证」类 TC
- Phase 14 TEST_VERDICT 验收清单回填证据时
- 跨 Phase 任意"测试计划 → 测试执行"的语言一致性场景

### 关联

- REQ: 20260427-light-ecs-module
- TC: 08_test_plan.md TC-008
- 实际代码: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/config-manager.ts:112`
- 修订对象: `.codebuddy/skills/x-smart-workflow/phases/12-test-plan.md`（TC 描述模板）

---

## EVOL-20260529-001 | 移除 CharacterPositionProvider —— 「过早抽象」反模式 {#EVOL-20260529-001}

- **触发**: user-correction
- **日期**: 2026-05-29
- **优先级**: high
- **关键词**: CharacterPositionProvider, EngineContext.character, audio-zone-module, 过早抽象, 抽象动机缺失, sceneManager 单例, 过渡方案, character ECS 化, 反 Cargo Cult, types/engine.ts 边界

### 原始做法/认知

Phase 5 实现 audio-zone-module 时，为了"让模块不直接依赖 sceneManager"，在 `EngineContext` 上加了 `character?: CharacterPositionProvider` 字段（v2.6.0），并在 `web-engine.ts` 启动期把 `characterManager.getActiveCharacter()` 包成 provider 注入。**看起来很 ECS / 很解耦**。

### 正确做法/新认知

**character 不应是 WebEngine 抽象层概念**。理由：
1. CharacterPositionProvider 只有 audio-zone 一个使用方 → 抽象动机不足（YAGNI）
2. provider 还是要从 sceneManager 拿 character，**只是把单例耦合从模块挪到了 web-engine**，没有真正解耦
3. types/engine.ts 是引擎门面层，不该出现 "character"、"audio" 这类业务领域词
4. character 真正的解耦路径是把它本身 ECS 化（characterModule），届时直接 `getModule(ctx, characterModule)` 即可

**过渡方案（v2.7.0）**：audio-zone 改用 `getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition() ?? null` 单例直读链路，多层 optional chaining 兜底（dispose 后单例为 null / 角色未就绪 / activeCharacter 为 null 都返回 null 跳过本帧）。

变更：
- 删除 `EngineContext.character` 字段 + `CharacterPositionProvider` 接口
- 删除 `web-engine.ts` 中 provider 包装代码
- `scene-manager.ts` 暴露 `getSceneManagerInstance()` 单例 + `getCharacterManager()`
- audio-zone-module v1.1.0 切换到单例链路

### 原因

抽象的成本 = 类型表面积 + 维护负担 + 阅读理解成本。**只有当抽象服务于 ≥2 个真实消费方、或屏蔽了真正会变化的实现细节，才值得引入**。这里 provider 模式既不满足"≥2 消费方"，也没屏蔽 sceneManager 这个真实依赖（只是搬了位置），属于 Cargo Cult 式照搬 ECS 美学。

### 适用场景

- viewer-sdk 后续任何"为单一模块新增 EngineContext 字段"的提案 → 默认拒绝，先评估是否能用单例兜底过渡
- character / npc / physics 等模块 ECS 化时，避免在 EngineContext 上挂业务领域 provider，应通过 `getModule(ctx, xxxModule)` 直接访问其 state

### 相关文件

- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts`（v2.7.0 changelog）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/audio-zone/audio-zone-module.ts`（v1.1.0）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`（暴露 `getSceneManagerInstance`）

---

## EVOL-20260603-001 | 合并 GameContext 进 EngineContext —— 单一 ThreadContext 模式（v3.0 Breaking） {#EVOL-20260603-001}

- **触发**: user-correction
- **日期**: 2026-06-03
- **优先级**: high
- **关键词**: GameContext 合并, EngineContext, BaseThreadContext, thirdroom 对齐, 单一 ThreadContext, IEngineModule.create 签名, world/dt/elapsed 平铺, ctx.gameContext 二级访问, v3.0 breaking, types/engine.ts

### 原始做法/认知

历史上 viewer-sdk 同时存在两个上下文：
- `EngineContext`：引擎门面（clock / container / engine / configManager）
- `GameContext`：ECS 数据（world / dt / elapsed / tick / __modules）

模块通过 `ctx.gameContext.dt` / `ctx.gameContext.world` 二级访问；`IEngineModule.create` 第一参是 GameContext，第三参是 `engineCtx?: EngineContext`（v2.3 新增，为了让 create 也能拿到 container 等门面）。**两个 context 互相引用、签名割裂**。

### 正确做法/新认知

**对齐 thirdroom 单一 ThreadContext 模式**（thirdroom 主线程只有一个 `GameContext extends BaseThreadContext`）。v3.0 Breaking：

1. 新增 `BaseThreadContext { tick, __modules }` —— 仅作为类型骨架，作为未来多线程扩展锚点（**故意不含** sendMessage / Thread 枚举等具体多线程字段，YAGNI）
2. `EngineContext extends BaseThreadContext`，**平铺** `world / dt / elapsed`（消除 `ctx.gameContext.dt` 二级访问）
3. **删除独立 `GameContext` 类型** + `EngineContext.gameContext` 字段
4. `IEngineModule.create(ctx: EngineContext, loader: ModuleLoader)` —— **第一参由 GameContext 改为 EngineContext，删除第三参 engineCtx**（与 ctx 重复）
5. 所有 System 函数签名统一改为 `(ctx: EngineContext)`
6. 全量改造所有现有模块的 `create / init / update / dispose`

### 原因

- thirdroom 已验证：每个线程只有一个 ctx，平铺 ECS 字段是更简的设计
- 两个 ctx 互引导致签名割裂、模块需要同时记 "什么时候用 ctx、什么时候用 ctx.gameContext"
- create 第三参 engineCtx 是历史遗留补丁，合并后自然消除
- **未来多线程**：扩展时新增 `RenderContext extends BaseThreadContext` 即可，BaseThreadContext 是为这个扩展点预留的最小公共骨架

### 涉及文件

- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts`（v3.0.0 changelog）
- 所有 `*-module.ts`（音频 5 件套首批改造，作为 v3.0 的样板：audio-module / bgm-module / sfx-module / listener-module / audio-zone-module 全部 v2.0.0 changelog）
- 后续 light / renderer / viewport 等模块需要在下一轮迁移中跟进

### 适用场景

- 写新模块：`create(ctx: EngineContext, loader: ModuleLoader): State` —— 不再使用 GameContext / engineCtx 第三参
- 读 ECS 数据：直接 `ctx.world / ctx.dt / ctx.elapsed / ctx.tick`，不再 `ctx.gameContext.dt`
- 读引擎门面：直接 `ctx.container / ctx.clock / ctx.engine / ctx.configManager`
- 跨线程扩展：新线程的 ctx 类型 `extends BaseThreadContext`

### 关键迁移检查项

- [ ] grep 全仓 `ctx.gameContext` / `context.gameContext` —— 应该 0 命中
- [ ] grep `import { GameContext }` —— 应该 0 命中
- [ ] grep `engineCtx?: EngineContext` / 第三参 —— 应该 0 命中
- [ ] grep `: GameContext` —— 应该 0 命中

### 与 ECS-002 关系

ECS-002（v3.x）描述的是"模块状态下沉到 Module.state"；本进化（**ECS 模式 v4.x**）在此基础上进一步合并 ctx，形成"单一 EngineContext + Module.state 唯一通道"的最简形态。

---
