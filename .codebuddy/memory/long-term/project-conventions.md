# 项目约定 — 长期记忆

> 本文件由 AI 记忆系统自动维护。

---

## INIT-001 | Monorepo 项目总览 — soulmate-monorepo {#INIT-001}

- **来源**: x-flow:init（L2层探索）
- **日期**: 2026-04-16
- **优先级**: high
- **关键词**: monorepo, soulmate, 3D高斯泼溅, viewer-sdk, mini-plugin, scene-operator-template

### 项目概述
- **名称**: `soulmate-monorepo`（3D 高斯泼溅场景查看器）
- **类型**: npm workspaces Monorepo
- **Node.js**: >= 22.0.0
- **TypeScript**: ^5.0.0
- **核心依赖**: `@tencent/spark`（高斯泼溅渲染引擎）

### 子项目列表

| 子项目 | 包名 | 技术栈 | 构建工具 | 职责 |
|--------|------|--------|---------|------|
| `packages/viewer-sdk` | `@tencent/viewer-sdk` | TypeScript + Three.js + Rapier3D | webpack + tsc | 核心 SDK：3D 场景渲染、角色控制、物理引擎、高斯泼溅管理 |
| `packages/scene-operator-template/h5` | `@soulmate/h5` | Vue 3 + Vite + Pinia | Vite | H5 演示应用：场景列表页 + 场景查看器 + 调试面板 |
| `packages/scene-operator-template/mp` | `@soulmate/mp` | 微信小程序 + TypeScript | 微信开发者工具 | 小程序版场景操作模板 |
| `packages/mini-plugin` | `@soulmate/mini-plugin` | 微信小程序插件 + TypeScript + RxJS6 | 微信开发者工具 | 微信小程序插件（QQ音乐项目 appid: wx7dd995a95de8b93d） |

### 关键脚本
- `npm run dev:viewer` — 启动 viewer-sdk 开发模式（tsc watch）
- `npm run dev:h5` — 启动 H5 开发服务器（Vite, localhost:8080）
- `npm run build:viewer` — 构建 viewer-sdk（webpack 输出 CJS/ESM/Bundle）
- `npm run build:h5` — 构建 H5 应用（输出到 `../dist/h5/`）

---

## INIT-002 | viewer-sdk 核心架构 {#INIT-002}

- **来源**: x-flow:init（L2层探索）
- **日期**: 2026-04-16
- **优先级**: high
- **关键词**: viewer-sdk, ViewerSDK, SceneManager, 管理器模式, Three.js, Rapier3D

### SDK 入口
- **入口文件**: `packages/viewer-sdk/src/index.ts`
- **核心类**: `ViewerSDK`（`src/sdk/index.ts`）
- **导出**: ViewerSDK + SceneViewer 模块 + Managers + Types + Utils
- **默认导出**: `GSViewerSDK` 对象（runJsInSandbox, getPlatformAdapter, ViewerSDK）

### 架构设计 — 管理器模式（Manager Pattern）

`ViewerSDK` 是门面类（Facade），内部通过多个 Manager 协作：

| Manager | 文件 | 职责 |
|---------|------|------|
| `SceneManager` | scene-manager.ts | **核心管理器**：Three.js 场景/摄像机/渲染器、动画循环、其他 Manager 初始化与协调 |
| `CharacterManager` | character-manager.ts | 角色创建/销毁/切换、角色生命周期管理 |
| `PhysicsWorldManager` | physics-world-manager.ts | Rapier3D 物理世界初始化、刚体/碰撞体管理、悬崖检测 |
| `GaussianSplattingManager` | gaussian-splatting-manager.ts | 高斯泼溅场景管理、模块边界检测、自动加载/卸载 |
| `OrbitControlManager` | orbit-control-manager.ts | 摄像机轨道控制（单手/双手/自动模式） |
| `EventManager` | event-manager.ts | 键盘/鼠标/触摸/窗口大小事件统一管理 |
| `DebugManager` | debug-manager.ts | 调试可视化（碰撞体、线框、高斯边界等） |
| `NPCManager` | npc-manager.ts | NPC 创建/销毁/漫游/巡逻管理 |
| `CollisionManager` | collision-manager.ts | 碰撞模型加载与管理 |
| `TerrainManager` | terrain-manager.ts | 地形（高度图）加载与管理 |
| `ConfigManager` | config-manager.ts | 场景配置文件加载与解析 |
| `AnimationManager` | animation-manager.ts | 角色动画播放控制 |
| `CapsuleManager` | capsule-manager.ts | 角色胶囊碰撞体参数计算 |
| `CSS2DLabelRenderer` | css2d-label-renderer.ts | 2D标签渲染（NPC名牌等） |
| `SpringArmManager` | spring-arm-manager.ts | 弹簧臂摄像机（碰撞回缩） |
| `CharacterCameraManager` | character-camera-manager.ts | 角色跟随摄像机控制 |

### Manager 依赖关系
```
ViewerSDK (门面)
  └─ SceneManager (核心协调者)
       ├─ CharacterManager ← PhysicsWorldManager, OrbitControls, CapsuleManager
       ├─ PhysicsWorldManager ← TerrainManager, Rapier3D
       ├─ GaussianSplattingManager ← GaussianSplatStrategyManager
       │    ├─ SingleSceneStrategy
       │    └─ RegionReplaceStrategy
       ├─ CollisionManager
       ├─ DebugManager
       ├─ NPCManager → NPCSystemManager
       ├─ ConfigManager
       ├─ OrbitControlManager
       └─ EventManager
```

---

## INIT-003 | 高斯泼溅加载策略系统 {#INIT-003}

- **来源**: x-flow:init（L2层探索）
- **日期**: 2026-04-16
- **优先级**: high
- **关键词**: gaussian-splatting, 策略模式, SingleScene, RegionReplace, Spark, GaussianSplats3D

### 策略模式
高斯泼溅使用**策略模式**加载，由 `GaussianSplatStrategyManager` 根据配置自动选择策略：

| 策略 | 文件 | 触发条件 | 说明 |
|------|------|---------|------|
| `SingleSceneStrategy` | single-scene-strategy.ts | 配置含 `singleSceneConfigPath` | 单场景整体加载 |
| `RegionReplaceStrategy` | region-replace-strategy.ts | 配置含 `regionReplaceConfigPath` | 分区域按需加载/卸载（根据用户位置） |

### 高斯渲染组件
支持多种高斯泼溅渲染后端（`GaussianComponentType` 枚举）：
- `spark` — @tencent/spark 渲染
- `spark2.0` — @sparkjsdev/spark2.0 新版渲染
- `gaussian-splats-3d` — @mkkellogg/gaussian-splats-3d 第三方库

组件接口: `GaussianAbstractComponent`（gaussian-abstract-component.ts）

---

## INIT-004 | 角色与NPC系统 {#INIT-004}

- **来源**: x-flow:init（L2层探索）
- **日期**: 2026-04-16
- **优先级**: medium
- **关键词**: character, NPC, 动画状态机, 物理角色, 寻路, 交互

### 角色系统继承链
```
BaseCharacter (base-character.ts)
  ├─ Character (character.ts) — 玩家角色
  └─ NPC (npc.ts) — NPC 角色
```

### 角色功能
- **动画**: 5种基础动画状态（Idle/Walking/Running/Falling/Jumping），由 `AnimationStateMachine` 管理
- **物理**: Rapier3D KinematicCharacterController，支持悬崖检测（block/slide/slow 三种模式）
- **胶囊体**: `CapsuleManager` 根据目标身高自动计算胶囊参数
- **模型格式**: 支持 GLB 和 FBX
- **操作模式**: auto（自动）, single（单手）, dual（双手）

### NPC 系统
- **移动模式**: IDLE（静止）、WANDER（漫游）、PATROL（巡逻）、PATHFINDING（A*寻路）
- **交互类型**: guide（引导）、shop（商店）、quest（任务）、trainer（训练师）、collector（收集者）
- **子系统**: `npc/` 目录下包含 interaction/（交互）、navigation/（导航）模块
- **名牌**: `npc-name-tag.ts` 通过 CSS2D 渲染 NPC 名牌

---

## INIT-005 | H5 演示应用架构 {#INIT-005}

- **来源**: x-flow:init（L2层探索）
- **日期**: 2026-04-16
- **优先级**: medium
- **关键词**: H5, Vue3, Vite, SceneViewer, DebugSceneViewer, ModelList

### 技术栈
- Vue 3 + Vue Router（Hash 模式）+ Pinia
- Vite 构建，开发服务器 localhost:8080
- 依赖 `@tencent/viewer-sdk`（workspace 引用）

### 路由页面

| 路由 | 组件 | 说明 |
|------|------|------|
| `/` | `ModelList.vue` | 场景列表首页（卡片展示可用场景） |
| `/viewer2` | `SceneViewer.vue` | 正式场景查看器 |
| `/debug-viewer` | `DebugSceneViewer.vue` | 调试场景查看器（扩展调试面板、模块管理等） |

### 核心组件
- `SceneViewer.vue` — 主查看器，集成 ViewerSDK
- `DebugSceneViewer.vue` — 调试版查看器，额外提供碰撞体可视化、高斯边界、NPC 管理等
- `VirtualJoystick.vue` — 移动端虚拟摇杆

### 部署要求
- 需配置 `Cross-Origin-Embedder-Policy: require-corp` 和 `Cross-Origin-Opener-Policy: same-origin`（SharedArrayBuffer 依赖）
- API 代理: 开发环境 Vite 代理 → `https://api.wuji.qq.com`

---

## INIT-006 | 模块间依赖关系 {#INIT-006}

- **来源**: x-flow:init（L2层探索）
- **日期**: 2026-04-16
- **优先级**: high
- **关键词**: 依赖关系, workspace, viewer-sdk, h5, mini-plugin

### 依赖图

```
@soulmate/h5 (H5 演示应用)
  └─ 依赖 → @tencent/viewer-sdk (workspace:*)

@soulmate/mp (小程序模板)
  └─ 独立（无 workspace 依赖）

@soulmate/mini-plugin (微信插件)
  └─ 独立（QQ音乐小程序插件项目）

@tencent/viewer-sdk (核心 SDK)
  ├─ three (^0.181.2) — 3D 渲染引擎
  ├─ @dimforge/rapier3d-compat (^0.19.3) — 物理引擎
  ├─ @tencent/spark (^0.1.11) — 高斯泼溅渲染
  ├─ @sparkjsdev/spark2.0 — Spark 2.0 预览版
  ├─ @mkkellogg/gaussian-splats-3d (^0.4.7) — 第三方高斯泼溅
  ├─ lil-gui — 调试 GUI
  ├─ stats.js — 性能统计
  └─ vconsole — 移动端控制台

根 package.json
  └─ @tencent/spark (^0.1.12) — 全局依赖
```

### 关键数据流
```
用户操作 → EventManager → ViewerSDK → SceneManager
                                          ├─ CharacterManager → PhysicsWorldManager (角色移动)
                                          ├─ GaussianSplattingManager (场景加载)
                                          └─ NPCManager (NPC 交互)
```

### 场景配置流转
```
URL sceneUrl 参数 → ConfigManager 加载 JSON 配置 → 解析 ProjectConfig
  ├─ gaussianSplatting → GaussianSplatStrategyManager 选择策略 → 加载高斯泼溅
  ├─ collision → CollisionManager 加载碰撞网格
  ├─ terrain → TerrainManager 加载地形高度图
  ├─ initial.player → CharacterManager 创建玩家角色
  ├─ npcs → NPCManager 创建 NPC
  └─ lighting → SceneManager 配置光照
```

---

## CONV-001 | 终端执行 Node.js 版本要求 {#CONV-001}

- **来源**: x-flow:consult（Owner 约定）
- **日期**: 2026-04-17
- **优先级**: high
- **关键词**: Node.js, node, nvm, 版本, 终端, 运行环境

### 版本要求
- **最低版本**: Node.js >= 22.0.0
- **配置文件**: `.nvmrc`（内容 `22`）、`package.json` engines 字段

### 终端执行行为约定
当 AI 需要在终端执行命令时（如 `npm install`、`npm run dev` 等），必须：

1. **检测 nvm 是否可用**: 执行 `command -v nvm` 或检查 `$NVM_DIR`
2. **如果 nvm 可用**:
   - 执行 `nvm use 22` 或 `nvm use`（会读取 `.nvmrc`）
   - 如果 Node 22 未安装，先执行 `nvm install 22` 再 `nvm use 22`
3. **如果 nvm 不可用**:
   - 检查当前 `node --version` 是否 >= 22
   - 如果版本不满足，**提示用户**安装 Node.js 22 以上版本（推荐使用 nvm 管理）
4. **不得在低于 Node 22 的环境下执行项目命令**

---

## ARCH-001 | 高斯泼溅模块深度架构 {#ARCH-001}

- **来源**: x-flow:consult（架构咨询）
- **日期**: 2026-04-21
- **优先级**: high
- **关键词**: gaussian-splatting, 四层架构, 门面模式, 策略模式, 工厂模式, 组件层, 调用链路, 开发指南

### 四层分层架构

```
Layer 4: 消费层 — scene-manager.ts, debug-manager.ts, DebugSceneViewer.vue
Layer 3: 门面层 — GaussianSplattingManager (场景生命周期 + 边界可视化 + 模块位置检测)
Layer 2: 策略层 — StrategyManager → SingleSceneStrategy / RegionReplaceStrategy
Layer 1: 组件层 — GaussianComponent(工厂) → SparkComponent / GaussianSplats3DComponent
Layer 0: 类型层 — types/gs.ts (SplatConfig, RegionModule, GaussianComponentType 等)
```

### GaussianSplattingManager (门面层, 947行)

**方法分组**:
- **场景生命周期**: `loadSplatScene()` → `loadWithStrategy()` → `strategy.load()`
- **策略代理**: `manualLoadModule/Unload/isLoaded/getModules` 委托给 strategyManager
- **边界可视化**: `showModuleBounds/hideModuleBounds/updateBoundsHighlight` 用 Three.js LineSegments2 宽线
- **模块位置检测**: `detectCurrentModule()` 每帧检测角色在哪个 AABB 内, `onModuleLocationChange(cb)` 回调

### 策略层关键设计

- `GaussianSplatStrategyManager.createStrategy(config)`:
  - `config.singleSceneConfigPath` → SingleSceneStrategy
  - `config.regionReplaceConfigPath` → RegionReplaceStrategy
- RegionReplaceStrategy (44.78KB, 最复杂): 区域替换 + 世界原点重置 + 预加载 + 物理碰撞体同步

### 组件层关键设计

- `GaussianComponent.create(type, config, scene, renderer)` 工厂方法
- `GaussianAbstractComponent<T>`: 抽象基类, 统一接口 (addScene/setScene/removeScene/dispose/updatePosition/Rotation/Scale)
- **SparkComponent 特殊**: `scene.add(sparkRenderer)` 必须 add 才能渲染; 支持 Morton chunk streaming (256KB/chunk)
- **外部库全部 dynamic import()**: @tencent/spark, @sparkjsdev/spark2.0, @mkkellogg/gaussian-splats-3d

### 关键调用链路

**加载**: SceneManager → GSM.loadSplatScene → loadWithStrategy → StrategyManager.createStrategy → strategy.load → GaussianComponent.create → Component.addScene
**每帧**: SceneManager.update → GSM.update → strategyManager.update + detectCurrentModule + updateBoundsHighlight
**调试**: Vue → DebugManager.setGaussianBoundsVisualization → GSM.setGaussianBoundsVisible → show/hideModuleBounds

### 开发扩展指南

- **新增渲染后端**: 继承 GaussianAbstractComponent → 实现 addScene → 在 GaussianComponentType 枚举加类型 → 在 GaussianComponent.create 加分支
- **新增加载策略**: 继承 GaussianSplatLoadStrategy → 实现 load/dispose/update → 在 StrategyManager.createStrategy 加判断 → 在 SplatConfig 加配置路径字段

### 完整架构文档

详见 `docs/gaussian-splatting-architecture.md`

---

## ECS-002 | viewer-sdk ECS 模块化模式（v3.x，Resource 已删除）{#ECS-002}

- **来源**: x-flow: 20260422-渲染视口ECS模块 → 20260424-resource机制移除（v3.0 修订）
- **日期**: 2026-04-24（v2.x 初版）→ 2026-04-24（v3.x 修订：Resource 机制全部删除）
- **优先级**: high
- **关键词**: ECS, IEngineModule, bitECS, RendererModule, ViewportModule, class implements, static API, register async, bootstrap, thirdroom 对齐, Module.state 唯一通道, 反 Resource, 单例 module, API 表面最小化

> **v3.x 关键变更（2026-04-24 同日修订）**：
> - 删除全部 Resource 机制（setResource/getResource/ResourceId/SceneResource/CameraResource/RendererResource/LabelRendererResource/OrbitControlsResource/ContainerResource）+ `EngineWorld.__resources` 字段 + `types/resources.ts` 整文件
> - 共享 heavy 对象（scene/renderer/labelRenderer/camera/orbitControls/container）全部下沉到 **Module.state**，跨模块访问统一为 `getModule(ctx, xxxModule).state.*`（最薄接口，零 static getter）
> - **Module 改为单例模式**：`renderer/index.ts` 和 `viewport/index.ts` 末尾 `export const rendererModule = new RendererModule()` / `viewportModule = new ViewportModule()`，scene-manager 直接使用单例（不再 `new`）
> - `IEngineModule.create` 签名扩展为 `(ctx: GameContext, loader: ModuleLoader, engineCtx?: EngineContext) => State | Promise<State>`，第三参 `engineCtx` 为容器/DOM 元素的注入通道（替代原 ContainerResource）
> - `RendererModule.getScene(ctx)` 等共享对象 static getter **全部删除**（v2.x 临时方案，v3.x 用 `getModule().state.scene` 替代）
> - ToneMapping/Resize 等业务 static API **保留**（外部 SDK 零变化，G7 验收通过）

### 模块定义三原则

1. **接口**：`IEngineModule<State extends object>` 泛型接口（`types/engine.ts` v2.2.0）
   - 必需字段: `readonly name: string` / `readonly priority: number`
   - 可选: `create?(ctx): State | Promise<State>` / `init?(ctx): (() => void) | void | Promise<...>`
   - 必需: `update(dt, ctx): void` / `dispose(ctx): void`

2. **实现形态**：推荐 **class implements IEngineModule<State>**（非对象字面量）
   - 持有的状态全部走 `ModuleState` + `getModule<State>(ctx, this)` 访问
   - 对外 API 全部为 **static 方法**，首参 `ctx: GameContext`，涉及 state 的加第二参 `instance`（用作 Map key）
   - class 不持有 private ctx / private gameContext，从参数获取

3. **实例化语义**：heavy 对象（Scene、Renderer、PhysicsWorld）的创建在对应 Module 的 `create` 中，构造函数绝不 `new` 占位
   - scene-manager 的对应字段改定义断言（`scene!: THREE.Scene`），`bootstrap()` 后回填
   - 依赖这些 heavy 对象的 Manager（Debug/NPC/Terrain/PhysicsWorld）推迟到 `init()` 实例化

### 集成流程（v3.x）

```typescript
// renderer/index.ts / viewport/index.ts —— 单例导出
export const rendererModule = new RendererModule();
export const viewportModule = new ViewportModule();

// scene-manager 构造函数（同步，零副作用）
constructor(...) {
  this.world = createEngineWorld();
  this.gameContext = createGameContext(this.world);
  this.engineContext = { container, ... };  // EngineContext.container（替代 ContainerResource）
  // 不再 new module — 直接用单例
}

// 异步启动
public async bootstrap(): Promise<void> {
  await this.registerAll([rendererModule, viewportModule]);  // 单例，注入 engineContext
  // 回填缓存字段（definite assertion）
  const r = getModule(this.gameContext, rendererModule).state;
  this.scene = r.scene; this.renderer = r.renderer; this.labelRenderer = r.labelRenderer;
  const v = getModule(this.gameContext, viewportModule).state;
  this.camera = v.camera;
  // ... new 依赖 scene 的 Manager
}

// 跨 System 访问（统一最薄接口）
const scene = getModule(ctx, rendererModule).state.scene;
const camera = getModule(ctx, viewportModule).state.camera;
```

### Adapter 兼容

现有 9 个 Adapter（character/physics/npc/npc-system/debug/cloud/4dgs/orbit-control/gaussian-splatting）仅实现 `name/priority/update/dispose`，`create/init` 可选字段省略。`dispose(_ctx: EngineContext)` 参数统一。

### 核心文件

- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts` — `IEngineModule<State>` + `EngineContext`
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts` — `getModule/ModuleLike/GameContext/Resource*`
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/renderer/renderer-module.ts` — RendererModule（scene/renderer/labelRenderer 所有权）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/viewport/viewport-module.ts` — ViewportModule（camera/orbitControls/resize）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` — WebEngine 主类（async bootstrap + registerAll）

### 参考

- ThirdRoom `src/engine/renderer/renderer.render.ts` 的 `defineModule<RenderContext, RendererModuleState>` 模式是对齐目标
- 本项目保留 class 写法而非对象字面量，因为 class 对 IDE 友好、封装性强（EVOL-20260423-002 纠正）
- v3.x 删除了 thirdroom 风格的 Resource 表，因为本项目单线程语境下 Resource 退化为"带全局索引的 Map"，与 `getModule` 功能完全重叠（详见 EVOL-20260424-003 / 20260424-resource机制移除 归档）

---
