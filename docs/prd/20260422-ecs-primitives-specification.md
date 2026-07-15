# PRD: ECS 原语定义规范 — defineModule / defineResource / defineComponent / System

| 字段       | 值                                                        |
|-----------|----------------------------------------------------------|
| **需求 ID** | 20260422-ECS原语定义规范                                   |
| **版本**    | v1.0.0                                                    |
| **状态**    | Draft                                                     |
| **优先级**  | P1 — 重要但不阻塞当前进行中的工作                            |
| **作者**    | AI (prd-creator)                                          |
| **日期**    | 2026-04-22                                                |
| **关联**    | 前置: 20260422-渲染视口ECS模块（v1.1 Resource 已实现）       |

---

## 1. 背景与目标

### 1.1 背景

当前 viewer-sdk 已基于 bitECS 实现了一套简化的 ECS 架构（参见 `20260422-渲染视口ECS模块`），包含：
- `defineResource()` — World-scoped 类型安全单例存储
- `defineComponent()` — bitECS 原生 SoA Component
- `ensureSingletonEntity()` — 单例 Entity 工具
- `IEngineModule` — 模块接口 + `RendererModule` / `ViewportModule` 实现

但现有架构存在以下不足：

1. **缺少 `defineModule()` 原语**：当前的 `IEngineModule` 是一个 OOP 类接口，而 ThirdRoom 的 `defineModule()` + `getModule(ctx, XxxModule)` 模式更适合作为全局服务的依赖注入器。现有的 `getResource()` 混淆了"全局服务/单例"与"实体级跨线程资源"的语义。
2. **未预留多线程通信特性**：现有 `defineResource()` 明确标注"不含 TripleBuffer"，但后期引入 Game Worker / Render Worker 架构时，需要 `defineResource()` 承载跨线程同步语义。
3. **缺少标准化的数据结构决策流程**：开发者不清楚何时用 `defineComponent()` vs `Map<eid, T>` vs `defineResource()` vs `defineModule()`。
4. **System 缺少标准化约定**：目前 System 以普通函数实现，但无统一的上下文参数约定和注册方式。

### 1.2 目标

建立 ECS 架构中 **5 种核心原语** 的标准规范，使开发者能根据以下流程图快速决策：

```
                    需要声明一个新的"东西"
                            │
                    ┌───────┴───────┐
                    │  它是什么级别？  │
                    └───┬───┬───┬───┘
                        │   │   │
          ┌─────────────┘   │   └──────────────┐
          ▼                 ▼                   ▼
    全局/单例            实体级              每帧执行逻辑
    不属于特定实体       附加到特定 eid
          │                 │                   │
          ▼                 │                   ▼
    defineModule()          │           普通函数 XxxSystem(ctx)
    ┌─────────────┐         │           ┌──────────────────┐
    │物理世界       │         │           │PhysicsSystem      │
    │Ring Buffer   │         │           │CameraRigSystem    │
    │ActionMap     │         │           │AnimationSystem    │
    │第三方库实例   │         │           │注册到 config.systems│
    └─────────────┘         │           └──────────────────┘
                            │
                    ┌───────┴────────┐
                    │需要跨线程同步吗？│
                    └───┬────────┬───┘
                        │        │
                      是│        │否（仅 Game Worker）
                        ▼        │
                 defineResource() │
                 ┌──────────┐    │
                 │Node       │    │
                 │Camera     │    ┌───────┴─────────┐
                 │Light      │    │  数据结构复杂吗？  │
                 │Material   │    └───┬─────────┬───┘
                 │Audio, UI  │        │         │
                 └──────────┘    简单│         │复杂
                                     ▼         ▼
                            defineComponent()  Map<eid, T>
                            ┌───────────┐     + addComponent
                            │Player      │     ┌──────────────┐
                            │CameraRef   │     │PitchComponent │
                            │Networked   │     │YawComponent   │
                            └───────────┘     │XRAvatarRig    │
                                              └──────────────┘
```

### 1.3 核心设计原则

1. **跨线程边界是最核心的判断维度** — 只要数据要穿越 Worker 边界 → `defineResource()`，否则绝对不用
2. **System 是纯逻辑，不持有状态** — 状态要么在 Module（全局）、要么在 Component/Resource（实体级）
3. **Module 是 System 的依赖注入器** — System 通过 `getModule(ctx, XxxModule)` 获取运行时需要的全局服务
4. **命名约定**：`XxxModule`、`XxxSystem`、`XxxResource`、`XxxComponent`
5. **文件约定**：Module 和 System 通常定义在同一个文件中

### 1.4 非目标

- **不在本 PRD 中实现真正的多线程**：Phase 1 仅预留接口和 schema 描述，不实现 TripleBuffer / SharedArrayBuffer
- **不替换现有的 `IEngineModule` 接口**：`defineModule()` 是新增原语，与 `IEngineModule` 共存（Module 可实现 `IEngineModule` 来参与引擎 update 循环）
- **不迁移 PhysicsManager / CharacterManager 等现有管理器**：它们已有 Adapter 包装，可以在后续需求中逐步迁移

---

## 2. 术语定义

| 术语 | 定义 |
|------|------|
| **Module** | 全局单例服务，不绑定特定 Entity。通过 `defineModule()` 定义，通过 `getModule(ctx, XxxModule)` 获取。作为 System 的依赖注入器 |
| **Resource** | 实体级数据，**需要跨线程同步**（当前为简单版 World 存储，后续可升级为 TripleBuffer）。通过 `defineResource()` 定义 |
| **Component** | 实体级简单数据（tag / 数字 / eid），仅在 Game Worker 中使用。通过 bitECS `defineComponent()` 定义 |
| **Map Store** | 实体级复杂数据（对象 / vec3 / 嵌套结构），仅在 Game Worker 中使用。使用 `Map<eid, T>` + `addComponent` 做 query |
| **System** | 每帧执行的纯逻辑函数。不持有状态，通过 `getModule()` / `getResource()` / Component 访问数据 |
| **Game Worker** | 运行游戏逻辑的线程（当前为主线程，后续可分离） |
| **Render Worker** | 运行渲染逻辑的线程（当前为主线程，后续可分离） |
| **GameContext** | System 函数的统一上下文参数，包含 world、dt、Module 访问器等 |

---

## 3. 功能规格

### 3.1 原语一：`defineModule()` — 全局服务定义

#### 3.1.1 API 设计

```typescript
// ========== Module 定义 API ==========

/**
 * Module 初始化函数签名
 * 在 World 创建后、System 首次运行前调用
 */
type ModuleInitFn<T> = (ctx: GameContext) => T;

/**
 * Module 定义
 * T 为 Module 的状态类型
 */
interface ModuleDef<T> {
  /** Module 名称（用于调试） */
  readonly name: string;
  /** 初始化函数 */
  readonly init: ModuleInitFn<T>;
  /** Module 状态类型标记 */
  readonly __phantom?: T;
}

/**
 * 定义一个全局 Module
 * 
 * @param name Module 名称
 * @param init 初始化函数，返回 Module 的状态对象
 * @returns ModuleDef 定义对象
 * 
 * @example
 * const PhysicsModule = defineModule<PhysicsModuleState>('Physics', (ctx) => ({
 *   world: new RAPIER.World(new RAPIER.Vector3(0, -9.81, 0)),
 *   rigidBodies: new Map(),
 *   characterController: null,
 * }));
 */
function defineModule<T>(name: string, init: ModuleInitFn<T>): ModuleDef<T>;

/**
 * 获取 Module 实例（类型安全）
 * 
 * @param ctx GameContext
 * @param module ModuleDef
 * @returns Module 状态对象
 * @throws 如果 Module 未初始化
 * 
 * @example
 * function PhysicsSystem(ctx: GameContext) {
 *   const physics = getModule(ctx, PhysicsModule);
 *   physics.world.step();
 * }
 */
function getModule<T>(ctx: GameContext, module: ModuleDef<T>): T;
```

#### 3.1.2 GameContext 定义

```typescript
/**
 * System 函数的统一上下文
 * 
 * 设计原则：
 * - GameContext 是 System 获取一切运行时信息的唯一入口
 * - 包含 world（ECS 数据）、dt（时间）、模块访问器
 * - 后续多线程时，可在 GameContext 中标记当前所在 Worker
 */
interface GameContext {
  /** bitECS World */
  readonly world: EngineWorld;
  /** 帧间隔时间（秒） */
  readonly dt: number;
  /** 总运行时间（秒） */
  readonly elapsed: number;
  /** 当前帧号 */
  readonly tick: number;

  // ===== 内部字段（由引擎维护，用户不应直接访问） =====
  /** @internal Module 存储 */
  readonly __modules: Map<ModuleDef<unknown>, unknown>;
}
```

#### 3.1.3 使用示例

```typescript
// ========== 定义 Module ==========
// physics-module.ts

interface PhysicsModuleState {
  world: RAPIER.World;
  rigidBodies: Map<string, RigidBodyInfo>;
  characterController: RAPIER.KinematicCharacterController | null;
}

export const PhysicsModule = defineModule<PhysicsModuleState>('Physics', (ctx) => ({
  world: new RAPIER.World(new RAPIER.Vector3(0, -9.81, 0)),
  rigidBodies: new Map(),
  characterController: null,
}));

// ========== System 中使用 ==========
// physics-system.ts

export function PhysicsSystem(ctx: GameContext): void {
  const physics = getModule(ctx, PhysicsModule);
  physics.world.step();

  // 同步刚体位置到 ECS Component
  for (const [id, info] of physics.rigidBodies) {
    const pos = info.rigidBody.translation();
    // ... 更新 Component
  }
}
```

#### 3.1.4 与现有 `IEngineModule` 的关系

| 维度 | `IEngineModule`（现有） | `defineModule()`（新增） |
|------|----------------------|------------------------|
| 定位 | WebEngine 的模块注册/生命周期接口 | ECS 全局服务定义 + 依赖注入 |
| 状态持有 | 类实例内部 (`this.xxx`) | Module 状态对象（存储在 GameContext.__modules） |
| 获取方式 | `webEngine.getModule<T>(name)` | `getModule(ctx, XxxModule)` |
| 生命周期 | `init()` / `update()` / `dispose()` | `init` 回调（在 World 创建后自动调用） |
| **共存方式** | Module 类可同时实现 `IEngineModule`，在 `update()` 中使用 `getModule()` | Module 状态独立于类实例，System 直接通过 ctx 获取 |

**渐进迁移路径**：
1. Phase 1（本 PRD）：`defineModule()` 作为独立新原语，不影响现有 `IEngineModule`
2. Phase 2（后续）：`IEngineModule.update()` 的 context 参数扩展为 `GameContext`
3. Phase 3（后续）：现有 Module 类逐步将状态迁移到 `defineModule()` + `getModule()`

### 3.2 原语二：`defineResource()` — 跨线程实体资源

#### 3.2.1 API 设计（Phase 1 — 简单版 + Schema 预留）

```typescript
// ========== Resource 定义 API（Phase 1: 简单版） ==========

/**
 * Resource Schema — 描述数据布局（为多线程预留）
 * 
 * Phase 1: 仅作为元数据存储，不影响运行时行为
 * Phase 2+: 用于自动生成 TripleBuffer 布局
 */
interface ResourceSchema {
  /** 字段描述 */
  fields?: Record<string, {
    type: 'f32' | 'f64' | 'u8' | 'u16' | 'u32' | 'i8' | 'i16' | 'i32';
    /** 数组长度（vec3 = 3, mat4 = 16） */
    size?: number;
  }>;
  /** 是否需要跨线程同步（Phase 1 忽略，Phase 2+ 用于决定是否分配 SharedArrayBuffer） */
  threadShared?: boolean;
}

/**
 * Resource Token（扩展版，兼容现有 API）
 */
interface ResourceToken<T> {
  readonly __brand: unique symbol;
  readonly __phantom?: T;
  readonly name: string;
  /** Schema 描述（Phase 1 仅元数据，Phase 2+ 用于 TripleBuffer 布局） */
  readonly schema?: ResourceSchema;
}

/**
 * 定义一个 Resource 类型
 * 
 * Phase 1 行为：等同于现有 defineResource，返回 Token，数据存在 World.__resources
 * Phase 2+ 行为：如果 schema.threadShared = true，自动分配 SharedArrayBuffer
 * 
 * @param name Resource 名称
 * @param schema 可选的 Schema 描述（为多线程预留）
 * 
 * @example
 * // 无 schema — 纯 JS 对象存储（等同于现有行为）
 * const CameraResource = defineResource<THREE.PerspectiveCamera>('Camera');
 * 
 * // 有 schema — 预留跨线程同步描述
 * const TransformResource = defineResource<Float32Array>('Transform', {
 *   fields: {
 *     position: { type: 'f32', size: 3 },
 *     rotation: { type: 'f32', size: 4 },
 *     scale: { type: 'f32', size: 3 },
 *   },
 *   threadShared: true,  // Phase 1 忽略，Phase 2+ 自动分配 SAB
 * });
 */
function defineResource<T>(name: string, schema?: ResourceSchema): ResourceToken<T>;
```

#### 3.2.2 兼容性保证

- 现有 `defineResource<T>(name)` 调用 **零修改** — `schema` 参数可选，默认 `undefined`
- 现有 `setResource` / `getResource` / `tryGetResource` / `hasResource` / `removeResource` API **不变**
- 现有 6 个 Resource Token（`CameraResource` 等）**不变**

#### 3.2.3 多线程升级路径

```
Phase 1 (本 PRD)           Phase 2 (后续)           Phase 3 (最终)
┌─────────────────┐   ┌─────────────────────┐   ┌──────────────────┐
│ defineResource() │   │ defineResource()     │   │ defineResource() │
│ → World.__res    │──>│ + schema 解析        │──>│ + TripleBuffer   │
│ Map<Token, any>  │   │ + SAB 分配 (if       │   │ + 自动跨线程同步 │
│                  │   │   threadShared)      │   │ + 读写锁         │
└─────────────────┘   └─────────────────────┘   └──────────────────┘
```

### 3.3 原语三：`defineComponent()` — 实体级简单数据

#### 3.3.1 规范

使用 bitECS 原生 `defineComponent()`，**不做自定义封装**：

```typescript
import { defineComponent, Types } from 'bitecs';

// ✅ 正确用法：简单标量 / 标记 / eid 引用
const Player = defineComponent();                          // Tag Component
const KinematicControls = defineComponent({
  moveForward: Types.f32,
  moveRight: Types.f32,
  jump: Types.ui8,
});
const CameraRef = defineComponent({ eid: Types.eid });     // Entity 引用
const Networked = defineComponent({ peerId: Types.ui32 }); // 网络标识

// ❌ 错误用法：不要在 defineComponent 中存储复杂数据
// defineComponent 的字段只能是 bitECS Types (f32/f64/ui8/ui16/ui32/i8/i16/i32/eid)
// 不能存储对象、字符串、数组引用
```

#### 3.3.2 使用场景

| 场景 | 示例 |
|------|------|
| Tag Component（无字段） | `Player`、`IsActive`、`NeedsSync` |
| 标量数据 | `CameraConfig { fov, near, far }`、`ViewportSize { width, height }` |
| 枚举 / 状态机 | `AnimationState { state: Types.ui8 }` |
| Entity 引用 | `CameraRef { eid: Types.eid }`、`ParentRef { eid: Types.eid }` |
| 脏标记 | `needsUpdate: Types.ui8`（1 = 需要同步，0 = 已同步） |

### 3.4 原语四：`Map<eid, T>` — 实体级复杂数据

#### 3.4.1 规范

当数据结构无法放入 bitECS SoA（Float32Array/Uint8Array）时，使用 `Map<eid, T>` + Tag Component 做 Query：

```typescript
import { defineComponent, addComponent, defineQuery } from 'bitecs';

// 1. 定义 Tag Component（用于 Query，不存储数据）
const HasPitchYaw = defineComponent();

// 2. 定义 Map Store
interface PitchYawData {
  pitch: number;    // 俯仰角（弧度）
  yaw: number;      // 偏航角（弧度）
  sensitivity: number;
}
const PitchYawStore = new Map<number, PitchYawData>();

// 3. 封装 add/get/remove 操作
function addPitchYaw(world: EngineWorld, eid: number, data: PitchYawData): void {
  addComponent(world, HasPitchYaw, eid);
  PitchYawStore.set(eid, data);
}

function getPitchYaw(eid: number): PitchYawData | undefined {
  return PitchYawStore.get(eid);
}

function removePitchYaw(world: EngineWorld, eid: number): void {
  removeComponent(world, HasPitchYaw, eid);
  PitchYawStore.delete(eid);
}

// 4. System 中通过 Query 遍历
const pitchYawQuery = defineQuery([HasPitchYaw]);

function PitchYawSystem(ctx: GameContext): void {
  const entities = pitchYawQuery(ctx.world);
  for (const eid of entities) {
    const data = PitchYawStore.get(eid);
    if (!data) continue;
    // ... 更新逻辑
  }
}
```

#### 3.4.2 使用场景

| 场景 | 示例 |
|------|------|
| 向量 / 矩阵 | `PitchYawData { pitch, yaw, sensitivity }` |
| 嵌套对象 | `XRAvatarRig { head, leftHand, rightHand }` |
| 可变长数组 | `PathWaypoints: Vec3[]` |
| 字符串数据 | `EntityName { name: string }` |

### 3.5 原语五：System — 每帧执行逻辑

#### 3.5.1 规范

```typescript
/**
 * System 函数签名
 * 
 * 设计原则：
 * - 纯函数（或至少是函数形式），不持有状态
 * - 通过 GameContext 获取一切运行时信息
 * - 命名约定：XxxSystem
 * - 通常与相关 Module 定义在同一个文件中
 */
type SystemFn = (ctx: GameContext) => void;

// ========== 示例 ==========

// physics-system.ts（与 PhysicsModule 同文件或相邻文件）
export function PhysicsSystem(ctx: GameContext): void {
  const physics = getModule(ctx, PhysicsModule);
  physics.world.step();
}

// camera-rig-system.ts
export function CameraRigSystem(ctx: GameContext): void {
  const camera = getResource(ctx.world, CameraResource);
  const cameraRig = getModule(ctx, CameraRigModule);
  // ... 更新相机位置
}
```

#### 3.5.2 注册方式

```typescript
// engine-config.ts

const engineConfig = {
  modules: [
    PhysicsModule,
    CameraRigModule,
    ActionMapModule,
    // ... 其他全局模块
  ],

  systems: [
    // 数组顺序 = 执行顺序
    PhysicsSystem,        // 1. 物理模拟
    CameraRigSystem,      // 2. 相机跟随
    AnimationSystem,      // 3. 动画更新
    OrbitControlsSystem,  // 4. 轨道控制
    ResizeViewportSystem, // 5. 视口 resize
    ToneMappingSystem,    // 6. 色调映射
    RenderSubmitSystem,   // 7. 渲染提交（最后）
  ],
};
```

#### 3.5.3 System 函数签名演进（现有 → 新规范）

| Before (现有) | After (新规范) | 说明 |
|--------------|---------------|------|
| `function renderSubmitSystem(world: EngineWorld)` | `function RenderSubmitSystem(ctx: GameContext)` | 参数从 `world` 升级为 `ctx`，命名 PascalCase |
| `function toneMappingSystem(world: EngineWorld)` | `function ToneMappingSystem(ctx: GameContext)` | 同上 |
| System 由 Module.update() 手动调用 | System 注册到 `config.systems[]` | 从嵌套调用变为扁平化注册 |

---

## 4. 影响范围与适配计划

### 4.1 需要适配的现有代码

| 文件 | 当前状态 | 适配内容 |
|------|---------|---------|
| `types/ecs.ts` | `defineResource` + `ensureSingletonEntity` | 新增 `defineModule` / `getModule` / `GameContext` / `ResourceSchema` |
| `types/resources.ts` | 6 个 Resource Token | 部分 Token 补充 `schema` 描述（预留） |
| `types/engine.ts` | `IEngineModule` + `EngineContext` | 新增 `GameContext`、与 `EngineContext` 共存 |
| `renderer/renderer-module.ts` | `RendererModule` 类 | 抽取 `RendererModule` 的状态为 `defineModule()` |
| `viewport/viewport-module.ts` | `ViewportModule` 类 | 抽取 `ViewportModule` 的状态为 `defineModule()` |
| `scene-manager.ts` | WebEngine 主循环 | 新增 `GameContext` 构建逻辑、Module 初始化、System 注册 |
| 所有 System 文件 | `fn(world: EngineWorld)` | 函数签名改为 `fn(ctx: GameContext)` |

### 4.2 示例模块实现（PhysicsModule）

作为参考实现，将现有 `PhysicsWorldManager` 的核心功能抽取为 `defineModule()` + System 模式：

```typescript
// physics/physics-module.ts

interface PhysicsModuleState {
  world: RAPIER.World;
  rigidBodies: Map<string, RigidBodyInfo>;
  characterController: RAPIER.KinematicCharacterController | null;
  characterRigidBody: RAPIER.RigidBody | null;
  characterCollider: RAPIER.Collider | null;
}

export const PhysicsModule = defineModule<PhysicsModuleState>('Physics', (ctx) => {
  const world = new RAPIER.World(new RAPIER.Vector3(0, -9.81, 0));
  return {
    world,
    rigidBodies: new Map(),
    characterController: null,
    characterRigidBody: null,
    characterCollider: null,
  };
});

// physics/physics-system.ts

export function PhysicsSystem(ctx: GameContext): void {
  const physics = getModule(ctx, PhysicsModule);
  if (!physics.world) return;
  physics.world.step();
}
```

---

## 5. 验收标准

| ID | 验收标准 | 验证方式 |
|----|---------|---------|
| AC1 | `defineModule()` 可定义全局模块，`getModule(ctx, XxxModule)` 可类型安全获取 | 单元测试 |
| AC2 | `defineResource()` 新增可选 `schema` 参数，现有代码零修改无报错 | TypeScript 编译 |
| AC3 | `GameContext` 类型定义完整，包含 `world` / `dt` / `elapsed` / `tick` / `__modules` | 类型检查 |
| AC4 | System 函数签名从 `(world)` 升级为 `(ctx: GameContext)`，所有现有 System 已适配 | 编译 + 运行 |
| AC5 | `RendererModule` / `ViewportModule` 的状态已通过 `defineModule()` 重新定义 | 代码审查 |
| AC6 | 示例 `PhysicsModule` 实现，展示 `defineModule` + `getModule` + System 的完整用法 | 代码审查 |
| AC7 | `config.systems[]` 注册方式可用，System 按数组顺序执行 | 运行时验证 |
| AC8 | 现有 `IEngineModule` 接口不变，`RendererModule.update()` / `ViewportModule.update()` 正常工作 | 回归测试 |
| AC9 | 所有 Resource Token 可选添加 `schema`，`threadShared: true` 不影响 Phase 1 运行时行为 | 运行时验证 |
| AC10 | 命名约定一致：`XxxModule` / `XxxSystem` / `XxxResource` / `XxxComponent` | 代码审查 |

---

## 6. 技术约束

### 6.1 多线程预留要求

| 维度 | Phase 1（本 PRD） | Phase 2+（后续） |
|------|-------------------|-----------------|
| `defineModule()` | Module 状态存在 `GameContext.__modules` Map 中 | 可选标记 Module 所属 Worker（Main/Game/Render） |
| `defineResource()` | `schema` 参数为元数据，不影响运行时 | `threadShared: true` 的 Resource 自动分配 SharedArrayBuffer |
| `GameContext` | 单线程，`ctx` 在主线程构建 | 多线程时，各 Worker 有独立的 `ctx`，通过 Resource 同步数据 |
| `config.systems[]` | 单线程顺序执行 | 可标记 System 所属 Worker，跨线程 System 自动编排 |

### 6.2 性能约束

- `getModule()` 必须是 O(1) — 使用 Map 查找
- `getResource()` 保持 O(1) — 使用 Map 查找（不变）
- System 函数不应有副作用导致的性能退化
- `GameContext` 每帧复用同一对象，不每帧 new

### 6.3 向后兼容

- 所有现有代码必须在不修改的情况下继续工作
- `defineResource(name)` 无 schema 版本行为不变
- `IEngineModule` 接口不变
- `EngineContext` 不变（`GameContext` 是新增并列类型）

---

## 7. ThirdRoom 参考映射

| ThirdRoom 概念 | viewer-sdk 对应（本 PRD） | 差异说明 |
|---------------|--------------------------|---------|
| `defineModule()` + Module 状态 | `defineModule()` + ModuleDef | API 几乎一致，参照 ThirdRoom 的 `getModule(ctx, XxxModule)` 模式 |
| `getModule(ctx, Module)` | `getModule(ctx, XxxModule)` | 相同 |
| `defineResource()` + TripleBuffer | `defineResource()` + `schema` 预留 | Phase 1 无 TripleBuffer，通过 schema 描述预留升级路径 |
| `defineComponent()` | `defineComponent()` (bitECS 原生) | 相同 |
| `System` 函数 | `SystemFn = (ctx: GameContext) => void` | 相同模式 |
| `config.systems[]` 注册 | `config.systems[]` 注册 | 相同模式 |
| Game Thread / Render Thread / Main Thread | 单线程（预留分离点） | Phase 1 全部在主线程 |

---

## 8. 里程碑与任务拆解

### Phase 1: 基础设施（约 2-3 天）

| 任务 | 描述 | 文件 |
|------|------|------|
| T1.1 | 实现 `defineModule()` / `getModule()` / `ModuleDef` / `GameContext` | `types/ecs.ts` |
| T1.2 | 扩展 `defineResource()` 支持可选 `schema` 参数 | `types/ecs.ts` |
| T1.3 | 实现 `GameContext` 工厂函数（`createGameContext`） | `types/ecs.ts` |
| T1.4 | 新增 Module 初始化生命周期（`initializeModules`） | `types/ecs.ts` |

### Phase 2: System 适配（约 1-2 天）

| 任务 | 描述 | 文件 |
|------|------|------|
| T2.1 | 所有 System 函数签名从 `(world)` 改为 `(ctx: GameContext)` | 所有 `*-system.ts` |
| T2.2 | System 内部从 `getResource(world, ...)` 改为 `getResource(ctx.world, ...)` | 所有 `*-system.ts` |
| T2.3 | 实现 `config.systems[]` 注册机制 | `scene-manager.ts` |

### Phase 3: Module 适配（约 2-3 天）

| 任务 | 描述 | 文件 |
|------|------|------|
| T3.1 | `RendererModule` — 抽取状态为 `defineModule()`，保留类包装 | `renderer/renderer-module.ts` |
| T3.2 | `ViewportModule` — 抽取状态为 `defineModule()`，保留类包装 | `viewport/viewport-module.ts` |
| T3.3 | WebEngine 适配 `GameContext` 构建 + Module 初始化 | `scene-manager.ts` |

### Phase 4: 示例实现（约 1 天）

| 任务 | 描述 | 文件 |
|------|------|------|
| T4.1 | 实现 `PhysicsModule` — 作为 `defineModule()` 的参考实现 | 新文件：`physics/physics-module.ts` |
| T4.2 | 补充 Resource schema 描述到现有 Token（Camera/Renderer 等） | `types/resources.ts` |

### Phase 5: 文档与测试（约 1 天）

| 任务 | 描述 |
|------|------|
| T5.1 | 更新 `decision-records.md` 记录 ADR |
| T5.2 | 编写开发者指南：何时用哪个原语 |

---

## 9. 风险与缓解

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|---------|
| System 签名变更导致大面积改动 | 中 | 高 | System 函数内部可先通过 `ctx.world` 获取 world，最小化改动 |
| `defineModule()` 与 `IEngineModule` 概念混淆 | 低 | 中 | 文档明确两者定位：`IEngineModule` = 引擎生命周期接口，`defineModule()` = ECS 全局服务 |
| Phase 2 多线程引入时 schema 设计不足 | 中 | 低 | schema 设计参考 ThirdRoom 的 ResourceDef，预留足够扩展点 |
| 现有代码回归 | 高 | 低 | 向后兼容为硬约束，所有 API 变更均为新增而非修改 |

---

## 10. 附录

### 10.1 完整决策流程图（文本版）

```
需要声明一个新的"东西"
    → 它是什么级别？

    [全局/单例，不属于特定实体]
        → defineModule()
        → 例: 物理世界、Ring Buffer、ActionMap、第三方库实例

    [实体级，附加到特定 eid]
        → 需要跨线程同步吗？
        
        [是 (Render/Main 需要读取)]
            → defineResource()
            → 例: Node, Camera, Light, Material, Audio, UI

        [否 (仅 Game Worker)]
            → 数据结构复杂吗？

            [简单: tag / 数字 / eid]
                → defineComponent()
                → 例: Player, KinematicControls, CameraRef, Networked

            [复杂: 对象 / vec3 / 嵌套]
                → Map<eid, T> + addComponent
                → 例: PitchYawData, XRAvatarRig, ZoomData

    [每帧执行逻辑]
        → 普通函数 function XxxSystem(ctx: GameContext)
        → 注册到 config.systems[]
        → 数组顺序 = 执行顺序
```

### 10.2 文件组织约定

```
scene-viewer/
├── types/
│   ├── ecs.ts              ← defineModule, defineResource, GameContext, etc.
│   ├── resources.ts        ← Resource Token 定义
│   └── engine.ts           ← IEngineModule, EngineContext
├── renderer/
│   ├── renderer-module.ts  ← RendererModule (defineModule + IEngineModule 包装)
│   ├── components/         ← defineComponent
│   └── systems/            ← System 函数
├── viewport/
│   ├── viewport-module.ts  ← ViewportModule (defineModule + IEngineModule 包装)
│   ├── components/
│   └── systems/
├── physics/                ← 新增：PhysicsModule 示例
│   ├── physics-module.ts   ← defineModule + PhysicsSystem (同文件)
│   └── components/
└── scene-manager.ts        ← WebEngine 主循环 + GameContext 构建
```
