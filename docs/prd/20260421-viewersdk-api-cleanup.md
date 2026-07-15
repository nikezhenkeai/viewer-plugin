---
req_id: 20260421-ViewerSDK-WebEngine重构
title: SceneManager → WebEngine 架构重构：保留现有 Manager + 动态注册机制
priority: P1
created_at: 2026-04-21T17:06:00+08:00
updated_at: 2026-04-22T00:17:00+08:00
keywords: [ViewerSDK, WebEngine, SceneManager, 动态注册, 主循环, update, IEngineModule]
related_archives: []
---

# SceneManager → WebEngine 架构重构

## 1. 背景与目标

### 1.1 背景

当前 `SceneManager` 存在以下核心问题：

1. **职责过重**: 3100+ 行代码，承担场景初始化、资源加载、渲染循环、角色控制、NPC管理、天空/云/HDR、调试工具等所有职责
2. **接口膨胀**: 90+ 个公共方法，SDK 消费者无法区分核心 API 和内部实现
3. **强耦合**: 构造函数一次性初始化所有子 Manager（13个），无法按需加载
4. **渲染循环硬编码**: `animate()` 方法硬编码了所有子模块的 update 调用顺序

### 1.2 核心设计变更（用户决策）

> **SceneManager 重命名为 WebEngine**  
> **现有子 Manager 暂时不改名、不改动内部实现，保持现有初始化和引用方式**  
> **仅在 WebEngine 层增加动态注册机制**（`init` + `register` + `loop`）  
> 子 Manager 实现 `IEngineModule` 适配器接口，注册到引擎后由 `loop()` 统一驱动 `update`

### 1.3 目标

将 `SceneManager` 重构为 `WebEngine` 引擎类，在 **保留现有 Manager 不变** 的前提下，增加 **动态注册 + 主循环驱动** 机制：

| # | 目标 | 说明 |
|---|------|------|
| 1 | **重命名** | `SceneManager` → `WebEngine` |
| 2 | **动态注册** | 通过 `init()` / `register()` 将现有 Manager 注册为引擎模块 |
| 3 | **统一主循环** | `loop()` 方法（原 `animate`）遍历所有已注册模块，调用其 `update()` |
| 4 | **不改现有 Manager** | 所有子 Manager 保持原名、原有初始化方式、原有内部实现不变 |
| 5 | **文档输出** | 接口清单 + TypeScript 类型定义 |

### 1.4 重构策略：渐进式 / 最小侵入

本次重构采用 **适配器模式**，而非重写：

- 各 Manager 内部代码 **零修改**
- 通过轻量级 **Adapter 包装类** 实现 `IEngineModule` 接口
- WebEngine 持有注册表，`loop()` 遍历注册表调用 `update()`
- 现有 `animate()` 中的硬编码调用逐步迁移到注册模块

## 2. 现状分析

### 2.1 当前 SceneManager 子模块清单

构造函数中直接初始化（**全部强制加载**）：

| # | 属性名 | 类名 | animate 中 update | dispose | 备注 |
|---|--------|------|:---:|:---:|------|
| 1 | `stats` | `StatsComponent` | ✅ begin/end | ❌ | 调试用 |
| 2 | `scene` | `THREE.Scene` | — | ✅ clear | 基础设施 |
| 3 | `camera` | `THREE.PerspectiveCamera` | — | — | 基础设施 |
| 4 | `renderer` | `THREE.WebGLRenderer` | ✅ render | ✅ | 基础设施 |
| 5 | `labelRenderer` | `CSS2DLabelRenderer` | ✅ render | ✅ | NPC 标签 |
| 6 | `orbitControlManager` | `OrbitControlManager` | ✅ update | ❌ | 相机控制 |
| 7 | `clock` | `THREE.Clock` | ✅ getDelta | — | 基础设施 |
| 8 | `physicsWorldManager` | `PhysicsWorldManager` | ✅ update(dt) | ✅ | 核心 |
| 9 | `debugManager` | `DebugManager` | ✅ update(dt) | ✅ | 调试用 |
| 10 | `terrainManager` | `TerrainManager` | — | ✅ | 地形加载 |
| 11 | `npcManager` | `NPCManager` | ✅ update(dt) | ✅ | NPC |
| 12 | `eventManager` | `EventManager` | — | ❌ | 输入事件 |
| 13 | `configManager` | `ConfigManager` | — | ✅ | 配置读取 |

延迟/懒初始化的模块（**可空属性**）：

| # | 属性名 | 类名 | 初始化时机 | animate 中 update | dispose |
|---|--------|------|-----------|:---:|:---:|
| 14 | `gaussianSplattingManager` | `GaussianSplattingManager` | `init()` | ✅ update() | ✅ |
| 15 | `characterManager` | `CharacterManager` | `loadCharacter()` | ✅ update(dt,keys,orbit) | ❌ ⚠️ |
| 16 | `collisionManager` | `CollisionManager` | `loadSceneCollision()` | — | ✅ |
| 17 | `npcSystemManager` | `NPCSystemManager` | `initNPCSystemManager()` | ✅ update(dt) | ❌ ⚠️ |
| 18 | `gracia4DGSThreeJSManager` | `Gracia4DGSThreeJSManager` | `createGracia4DGSNPC()` | ✅ update() | ✅ |

### 2.2 当前 `animate()` 调用顺序

```
animate() {
  stats.begin()
  requestAnimationFrame(animate)
  delta = clock.getDelta()
  
  physicsWorldManager.update(delta)      // 1. 物理
  debugManager.update(delta)             // 2. 调试
  npcManager.update(delta)               // 3. NPC动画
  npcSystemManager?.update(delta)        // 4. NPC系统(交互)
  interactionStateChecker?.()            // 5. 交互状态
  characterManager?.update(delta,...)    // 6. 角色
  gaussianSplattingManager?.update()     // 7. 高斯泼溅
  gracia4DGSThreeJSManager?.update()     // 8. 4DGS
  gracia4DGS→updateListenerPosition()   // 9. 音频同步
  updateCloudAnimation(delta)            // 10. 云动画
  orbitControls.update()                 // 11. 轨道控制器
  renderer.render(scene, camera)         // 12. WebGL 渲染
  labelRenderer.render(scene, camera)    // 13. CSS2D 渲染
  
  stats.end()
}
```

### 2.3 当前公共接口统计

| 分类 | 公共方法数 | 说明 |
|------|:---:|------|
| 生命周期 | 3 | animate, handleResize, dispose |
| 角色输入控制 | 6 | joystick, touch, run, keys, jump 等 |
| Getter（获取内部模块） | 11 | getCamera, getScene, getRenderer, get各Manager |
| 角色相关 | 6 | spawn, switch, height, info |
| 弹簧臂 | 4 | add/remove/set/is SpringArm |
| ToneMapping | 6 | set/get type/exposure/config, static types |
| 场景就绪 | 2 | isSceneReady, onSceneReady |
| 环境光照/HDRI/背景 | 12 | environment, HDRI, background, blurriness, intensity |
| 天空系统 | 16 | enable/disable/is + 7组 get/set 参数 |
| 云系统 | 22 | enable/disable/is + 10组 get/set 参数 |
| Debug 调试 | 6 | torus, spheres, HDR |
| NPC 交互 | 2 | getNPCInteractionConfigs |
| 相机配置 | 2 | switchCameraConfig, getCurrentCameraConfigId |
| **总计** | **~98** | |

## 3. 架构设计

### 3.1 IEngineModule 接口定义

所有可注册模块必须实现统一的 `IEngineModule` 接口：

```typescript
/**
 * WebEngine 模块接口
 * 所有注册到引擎的模块必须实现此接口
 */
interface IEngineModule {
  /** 模块唯一标识 */
  readonly name: string;
  
  /** 模块优先级（数字越小越先执行 update，默认 100） */
  readonly priority?: number;
  
  /** 
   * 每帧更新，由 WebEngine.loop() 统一调用
   * @param deltaTime 距上一帧的时间差（秒）
   * @param context 引擎上下文，提供 scene/camera/renderer 等基础设施引用
   */
  update(deltaTime: number, context: EngineContext): void;
  
  /** 
   * 模块销毁，释放资源
   */
  dispose(): void;
}

/**
 * 引擎上下文 — 提供基础设施引用，由 WebEngine 传入各 Module
 */
interface EngineContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  clock: THREE.Clock;
  container: HTMLElement;
}
```

### 3.2 适配器模式：Manager 不变，Adapter 包装

**关键设计**：现有 Manager 完全不修改，通过 Adapter 类包装为 `IEngineModule`：

```typescript
/**
 * 示例：PhysicsWorldManager 的适配器
 * PhysicsWorldManager 本身不做任何改动
 */
class PhysicsModuleAdapter implements IEngineModule {
  readonly name = 'physics';
  readonly priority = 10;
  
  constructor(private manager: PhysicsWorldManager) {}
  
  update(deltaTime: number, _context: EngineContext): void {
    this.manager.update(deltaTime);
  }
  
  dispose(): void {
    this.manager.dispose();
  }
}

/**
 * 示例：CharacterManager 的适配器（有额外参数的情况）
 */
class CharacterModuleAdapter implements IEngineModule {
  readonly name = 'character';
  readonly priority = 20;
  
  constructor(
    private manager: CharacterManager,
    private getKeysPressed: () => Record<string, boolean>,
    private getOrbitControlActive: () => boolean,
  ) {}
  
  update(deltaTime: number, _context: EngineContext): void {
    this.manager.update(
      deltaTime,
      this.getKeysPressed(),
      this.getOrbitControlActive(),
    );
  }
  
  dispose(): void {
    // CharacterManager 的 dispose 逻辑
  }
}
```

### 3.3 WebEngine 核心接口设计

```typescript
class WebEngine {
  // ========== 生命周期 ==========
  
  /**
   * 初始化引擎，注册模块
   * @param container DOM 容器
   * @param modules 要注册的模块列表（按需传入）
   */
  init(container: HTMLElement, modules: IEngineModule[]): void;
  
  /**
   * 动态注册单个模块（init 之后添加）
   */
  register(module: IEngineModule): void;
  
  /**
   * 注销模块
   */
  unregister(moduleName: string): void;
  
  /**
   * 主循环 — 每帧调用所有已注册模块的 update()
   * 按 priority 排序执行，最后执行渲染
   */
  loop(): void;
  
  /**
   * 启动主循环（开始 requestAnimationFrame）
   */
  start(): void;
  
  /**
   * 暂停主循环
   */
  pause(): void;
  
  /**
   * 处理窗口大小变化
   */
  handleResize(): void;
  
  /**
   * 销毁引擎及所有已注册模块
   */
  dispose(): void;
  
  // ========== 模块查询 ==========
  
  /**
   * 获取已注册的模块（类型安全）
   */
  getModule<T extends IEngineModule>(name: string): T | null;
  
  /**
   * 获取所有已注册模块名称
   */
  getModuleNames(): string[];
  
  // ========== 基础设施访问 ==========
  
  /** Three.js 场景 */
  readonly scene: THREE.Scene;
  
  /** 相机 */
  readonly camera: THREE.PerspectiveCamera;
  
  /** 渲染器 */
  readonly renderer: THREE.WebGLRenderer;
  
  /** 引擎是否正在运行 */
  readonly isRunning: boolean;
  
  // ========== 事件 ==========
  
  /** 注册场景就绪回调 */
  onReady(callback: () => void): void;
}
```

### 3.4 loop() 方法实现逻辑

```typescript
loop() {
  stats.begin();
  this.animationId = requestAnimationFrame(() => this.loop());
  
  const deltaTime = this.clock.getDelta();
  const context: EngineContext = {
    scene: this.scene,
    camera: this.camera,
    renderer: this.renderer,
    clock: this.clock,
    container: this.container,
  };
  
  // 按 priority 排序执行所有已注册模块的 update
  for (const module of this.sortedModules) {
    module.update(deltaTime, context);
  }
  
  // 最后统一渲染
  this.renderer.render(this.scene, this.camera);
  this.labelRenderer?.render(this.scene, this.camera);
  
  stats.end();
}
```

### 3.5 模块注册示例（消费方使用）

> 注意：下面示例中的 Manager 都是**现有类**，名字和初始化方式完全不变，
> 只是通过 Adapter 注册到 WebEngine。

```typescript
// === 步骤1: 创建引擎，初始化 Three.js 基础设施 ===
const engine = new WebEngine();
engine.init(container, []);  // 先初始化基础设施，暂不注册模块

// === 步骤2: 按现有方式创建 Manager（名字、参数完全不变） ===
const physicsWorldManager = new PhysicsWorldManager();
physicsWorldManager.init();

const debugManager = new DebugManager(engine.scene);
const npcManager = new NPCManager(engine.scene, physicsWorldManager);
const orbitControlManager = new OrbitControlManager();
// ... 其他 Manager 按现有方式创建

// === 步骤3: 通过 Adapter 注册到引擎 ===
engine.register(new PhysicsModuleAdapter(physicsWorldManager));     // priority: 10
engine.register(new DebugModuleAdapter(debugManager));             // priority: 90
engine.register(new NPCModuleAdapter(npcManager));                 // priority: 30
engine.register(new OrbitControlModuleAdapter(orbitControlManager)); // priority: 50

// === 步骤4: 启动主循环 ===
engine.start();

// === 动态注册（懒初始化的 Manager 创建后注册） ===
// 高斯泼溅加载完成后
const gsManager = new GaussianSplattingManager({ scene, camera, renderer, ... });
engine.register(new GaussianSplattingModuleAdapter(gsManager));    // priority: 40

// 角色加载完成后
const characterManager = new CharacterManager(scene, physicsWorldManager, ...);
engine.register(new CharacterModuleAdapter(characterManager, getKeysPressed, getOrbitActive));

// === 查询已注册模块 ===
const physics = engine.getModule<PhysicsModuleAdapter>('physics');
```

### 3.6 现有 Manager → Adapter 映射

> **所有 Manager 保持原名、原有初始化方式不变**，仅新增 Adapter 包装类。

| 原属性名 | 原 Manager 类名 | Adapter 类名 | name | priority | 说明 |
|----------|-----------------|-------------|------|:---:|------|
| `physicsWorldManager` | `PhysicsWorldManager` | `PhysicsModuleAdapter` | `physics` | 10 | 物理世界最先 update |
| `debugManager` | `DebugManager` | `DebugModuleAdapter` | `debug` | 90 | 调试工具 |
| `npcManager` | `NPCManager` | `NPCModuleAdapter` | `npc` | 30 | NPC 动画 |
| `npcSystemManager` | `NPCSystemManager` | `NPCSystemModuleAdapter` | `npcSystem` | 31 | NPC 交互 |
| `characterManager` | `CharacterManager` | `CharacterModuleAdapter` | `character` | 20 | 角色（依赖物理） |
| `gaussianSplattingManager` | `GaussianSplattingManager` | `GaussianSplattingModuleAdapter` | `gaussianSplatting` | 40 | 高斯泼溅 |
| `gracia4DGSThreeJSManager` | `Gracia4DGSThreeJSManager` | `FourDGSModuleAdapter` | `fourDGS` | 41 | 4DGS NPC |
| `orbitControlManager` | `OrbitControlManager` | `OrbitControlModuleAdapter` | `orbitControl` | 50 | 轨道控制器 |
| `collisionManager` | `CollisionManager` | — | — | — | 不参与 update 循环 |
| `terrainManager` | `TerrainManager` | — | — | — | 不参与 update 循环 |
| `eventManager` | `EventManager` | — | — | — | 不参与 update 循环 |
| `configManager` | `ConfigManager` | — | — | — | WebEngine 内部配置 |
| `stats` | `StatsComponent` | — | — | — | WebEngine 内置统计 |
| `labelRenderer` | `CSS2DLabelRenderer` | — | — | — | WebEngine 渲染管线 |
| 云动画 | （SceneManager 内部方法） | `CloudAnimationModuleAdapter` | `cloudAnimation` | 81 | 云动画 |

**不参与 update 循环的模块**不需要 Adapter，继续由 WebEngine 直接持有引用。

### 3.7 WebEngine 公共接口

**引擎核心（~15 个接口）**：

| 分类 | 方法 | 说明 |
|------|------|------|
| 生命周期 | `init(container, modules)` | 初始化引擎 + 注册模块 |
| 生命周期 | `start()` | 启动主循环 |
| 生命周期 | `pause()` | 暂停主循环 |
| 生命周期 | `loop()` | 主循环（通常不需消费方调用） |
| 生命周期 | `handleResize()` | 窗口变化响应 |
| 生命周期 | `dispose()` | 销毁引擎 |
| 模块管理 | `register(module)` | 动态注册模块 |
| 模块管理 | `unregister(name)` | 注销模块 |
| 模块管理 | `getModule<T>(name)` | 获取已注册模块 |
| 模块管理 | `getModuleNames()` | 列出所有模块 |
| 基础设施 | `scene` (readonly) | Three.js 场景 |
| 基础设施 | `camera` (readonly) | 相机 |
| 基础设施 | `renderer` (readonly) | 渲染器 |
| 状态 | `isRunning` (readonly) | 运行状态 |
| 事件 | `onReady(callback)` | 就绪回调 |

**现有 ~98 个公共接口暂时保留**（在 WebEngine 上透传或通过 `getModule()` 访问），
后续版本可逐步收敛到各 Manager 自身暴露。

## 4. 功能需求

### 4.1 IEngineModule 接口定义

- **描述**: 定义 `IEngineModule` 接口和 `EngineContext` 类型
- **优先级**: P0
- **验收标准**:
  - [ ] 定义 `IEngineModule` 接口（name, priority, update, dispose）
  - [ ] 定义 `EngineContext` 类型（scene, camera, renderer, clock, container）
  - [ ] TypeScript 编译通过

### 4.2 WebEngine 核心类实现

- **描述**: 实现 `WebEngine` 引擎类，SceneManager 重命名 + 增加模块注册机制
- **优先级**: P0
- **验收标准**:
  - [ ] SceneManager 重命名为 WebEngine
  - [ ] `init(container, modules)` 方法：初始化 Three.js 基础设施 + 按序注册模块
  - [ ] `register(module)` / `unregister(name)`：动态注册/注销模块
  - [ ] `loop()`：按 priority 排序调用所有已注册模块的 `update(deltaTime, context)`
  - [ ] `start()` / `pause()`：启动/暂停 requestAnimationFrame 循环
  - [ ] `handleResize()`：响应窗口变化
  - [ ] `dispose()`：按逆序 dispose 所有已注册模块 + 清理 Three.js 资源
  - [ ] `getModule<T>(name)`：类型安全地获取模块实例
  - [ ] `onReady(callback)`：场景就绪通知
  - [ ] 保留现有所有公共方法（暂时透传到内部 Manager）

### 4.3 Adapter 适配器实现

- **描述**: 为参与 update 循环的现有 Manager 创建 `IEngineModule` 适配器
- **优先级**: P0
- **关键约束**: **现有 Manager 内部代码零修改**
- **验收标准**:
  - [ ] `PhysicsModuleAdapter` — 包装 `PhysicsWorldManager`（priority: 10）
  - [ ] `DebugModuleAdapter` — 包装 `DebugManager`（priority: 90）
  - [ ] `NPCModuleAdapter` — 包装 `NPCManager`（priority: 30）
  - [ ] `NPCSystemModuleAdapter` — 包装 `NPCSystemManager`（priority: 31）
  - [ ] `CharacterModuleAdapter` — 包装 `CharacterManager`（priority: 20）
  - [ ] `GaussianSplattingModuleAdapter` — 包装 `GaussianSplattingManager`（priority: 40）
  - [ ] `FourDGSModuleAdapter` — 包装 `Gracia4DGSThreeJSManager`（priority: 41）
  - [ ] `OrbitControlModuleAdapter` — 包装 `OrbitControlManager`（priority: 50）
  - [ ] `CloudAnimationModuleAdapter` — 包装云动画逻辑（priority: 81）
  - [ ] 每个 Adapter 正确转发 `update()` 和 `dispose()` 调用
  - [ ] 每个 Adapter 设置合理的 `priority` 确保执行顺序与原 `animate()` 一致

### 4.4 消费方代码适配

- **描述**: 更新 H5 应用和 ViewerSDK 入口，使用新的 WebEngine API
- **优先级**: P1
- **验收标准**:
  - [ ] `packages/viewer-sdk/src/sdk/index.ts` 中 `SceneManager` 引用改为 `WebEngine`
  - [ ] `SceneViewer` / `DebugSceneViewer` 适配新接口
  - [ ] H5 演示应用调用代码更新（`new SceneManager(...)` → `new WebEngine()` + `init(...)`)
  - [ ] TypeScript 编译通过
  - [ ] 现有功能正常运行（高斯泼溅、角色、NPC、物理等）

### 4.5 接口文档与类型定义输出

- **描述**: 输出 WebEngine + Adapter 的 API 文档和类型定义
- **优先级**: P2
- **验收标准**:
  - [ ] 输出 `docs/api/web-engine-api.md` 引擎 API 文档
  - [ ] 输出 `docs/api/adapters/` 各 Adapter 文档
  - [ ] 明确 `export` 范围（哪些类型和类对外导出）
  - [ ] 包含使用示例（基础场景 / 完整场景 / 动态注册模块）

## 5. 非功能需求

- **向后兼容**: WebEngine 保留 SceneManager 所有现有公共方法（透传），消费方可渐进迁移
- **零改动约束**: 现有 Manager（PhysicsWorldManager, CharacterManager, NPCManager 等）内部代码不做任何修改
- **性能**: `loop()` 中的模块遍历不应引入显著开销（排序只在注册/注销时执行一次）
- **可维护性**: Adapter 文件与对应 Manager 放在同一目录或集中到 `adapters/` 子目录

## 6. 约束与假设

- 现有 Manager 的类名、构造函数签名、内部实现 **完全不变**
- Manager 之间的现有依赖关系保持不变（如 CharacterManager 依赖 PhysicsWorldManager）
- Adapter 仅做薄包装（转发 update/dispose），不增加业务逻辑
- 不参与 update 循环的 Manager（ConfigManager, TerrainManager, CollisionManager, EventManager）不需要 Adapter
- Three.js 基础设施（Scene, Camera, Renderer）由 WebEngine 持有，通过 EngineContext 注入 Adapter
- 后续版本可逐步将 WebEngine 上透传的接口下沉到各 Manager，进一步精简 WebEngine 接口

## 7. 影响范围

- **核心变更**: `scene-manager.ts` → 重命名为 `web-engine.ts`，增加模块注册机制
- **新增文件**: `IEngineModule` 接口定义 + 9 个 Adapter 文件
- **零修改文件**: 所有现有 Manager 文件（PhysicsWorldManager, CharacterManager 等）
- **涉及消费方**:
  - `packages/viewer-sdk/src/sdk/index.ts` — ViewerSDK 入口
  - `packages/scene-operator-template/h5/` — H5 演示应用
  - `packages/mini-plugin/` — 小程序插件

## 8. 开放问题

- [ ] Adapter 文件位置：集中到 `adapters/` 子目录？还是与 Manager 同目录放置？建议集中管理
- [ ] 后续版本是否让 Manager 直接实现 `IEngineModule`（省去 Adapter 层）？初期先用 Adapter，降低侵入
- [ ] 是否需要 Module 依赖声明？（如 CharacterModuleAdapter 依赖 PhysicsModuleAdapter）初期可不引入

## 10. API 清理记录（v1.1 变更）

> **变更日期**: 2026-04-22
> **目标**: 删除 WebEngine 中完全没有外部调用的公共方法，精简 API 表面积

### 10.1 删除的天空单参数 getter（7 个）

已有 `getSkyParams()` 提供批量获取，这些单参数 getter 冗余：

| 方法 | 替代方案 |
|------|---------|
| `getSkyTurbidity()` | `getSkyParams().turbidity` |
| `getSkyRayleigh()` | `getSkyParams().rayleigh` |
| `getSkyMieCoefficient()` | `getSkyParams().mieCoefficient` |
| `getSkyMieDirectionalG()` | `getSkyParams().mieDirectionalG` |
| `getSkyElevation()` | `getSkyParams().elevation` |
| `getSkyAzimuth()` | `getSkyParams().azimuth` |
| `getSkyConfig()` | `getSkyParams()` 或通过 ConfigManager |

### 10.2 删除的云单参数 getter（10 个）

已有 `getCloudParams()` 提供批量获取，这些单参数 getter 冗余：

| 方法 | 替代方案 |
|------|---------|
| `getCloudCount()` | `getCloudParams().count` |
| `getCloudHeight()` | `getCloudParams().height` |
| `getCloudHeightVariation()` | `getCloudParams().heightVariation` |
| `getCloudSpread()` | `getCloudParams().spread` |
| `getCloudOpacity()` | `getCloudParams().opacity` |
| `getCloudScale()` | `getCloudParams().scale` |
| `getCloudColor()` | `getCloudParams().color` |
| `getCloudSpeed()` | `getCloudParams().speed` |
| `getCloudAnimate()` | `getCloudParams().animate` |
| `getCloudConfig()` | `getCloudParams()` 或通过 ConfigManager |

### 10.3 删除的完全未使用方法（14 个）

这些方法在整个项目中没有任何外部调用点：

| 方法 | 原因 |
|------|------|
| `setOrbitControlManager()` | 完全未调用 |
| `getConfigManager()` | 完全未调用 |
| `getCharacterSpawnTransform()` | 完全未调用 |
| `getCharacterSpawnPoint()` | 完全未调用 |
| `getCharacterSpawnRotation()` | 完全未调用 |
| `getCharacterTargetHeight()` | 完全未调用 |
| `addSpringArmCollisionObject()` | 完全未调用 |
| `removeSpringArmCollisionObject()` | 完全未调用 |
| `setSpringArmEnabled()` | 完全未调用 |
| `isSpringArmEnabled()` | 完全未调用 |
| `static getToneMappingTypes()` | 完全未调用 |
| `getToneMappingConfig()` | 完全未调用 |
| `getNPCInteractionConfigs()` | 完全未调用 |
| `getNPCInteractionConfig()` | 完全未调用 |
| `switchCameraConfig()` | 完全未调用 |
| `getCurrentCameraConfigId()` | 完全未调用 |

### 10.4 可见性变更（1 个）

| 方法 | 变更 | 原因 |
|------|------|------|
| `updateCloudAnimation()` | `public` → `private` | 仅在内部 `animate()` 中调用 |

### 10.5 移除的 import

| 类型 | 原因 |
|------|------|
| `ToneMappingConfig` | 仅在已删除的 `getToneMappingConfig()` 返回值中使用 |

### 10.6 清理结果统计

| 指标 | 清理前 | 清理后 | 变化 |
|------|:---:|:---:|:---:|
| 公共方法数 | ~98 | ~64 | **-34** |
| `get isSceneReady` | ✅ | ❌ | 删除 |
| 代码行数 | ~3287 | ~3060 | **-227** |

## 9. 知识库参考

- **INIT-002**: viewer-sdk 核心架构 — 管理器模式(Facade)，SceneManager 为核心协调者
- **INIT-006**: 模块间依赖与数据流
- **ARCH-001**: 高斯泼溅模块深度架构
