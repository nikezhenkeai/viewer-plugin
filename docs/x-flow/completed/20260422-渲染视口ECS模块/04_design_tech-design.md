# 技术设计 — Renderer & Viewport ECS 模块

> **需求 ID**: 20260422-渲染视口ECS模块  
> **版本**: v1.0  
> **架构师**: AI Design Agent  
> **日期**: 2026-04-22

---

## 1. 需求摘要

将 `WebEngine`（3078 行巨型类）中硬编码的渲染逻辑和视口逻辑提取为两个独立的 bitECS 模块（`RendererModule` + `ViewportModule`），通过现有 `IEngineModule` 注册机制集成，保持向后兼容。

**核心目标**：
- G1: 渲染相关逻辑 → RendererModule
- G2: 视口相关逻辑 → ViewportModule
- G3: 采用 bitECS Component + System 架构
- G4: 通过 IEngineModule 接口注册
- G5: 现有 SDK API 向后兼容

---

## 2. 现有代码分析

### 2.1 核心文件清单

| 文件 | 行数 | 职责 |
|------|------|------|
| `scene-manager.ts` | 3078 | WebEngine 主类（巨型 God Object） |
| `types/engine.ts` | ~60 | `IEngineModule` + `EngineContext` 接口定义 |
| `orbit-control-manager.ts` | ~250 | OrbitControls 管理（创建/配置/激活切换） |
| `css2d-label-renderer.ts` | ~50 | CSS2D 标签渲染器封装 |
| `character-camera-manager.ts` | 681 | 第三人称相机跟随（弹簧臂/碰撞检测） |
| `adapters/*.ts` | 9 个 | 现有模块适配器（physics=10, character=20, ...） |

### 2.2 现有模式识别

**IEngineModule 接口**（来自 `types/engine.ts`）：
```typescript
export interface IEngineModule {
  readonly name: string;
  readonly priority: number;
  init(context: EngineContext): void;
  update(dt: number, context: EngineContext): void;
  dispose(): void;
}

export interface EngineContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  clock: THREE.Clock;
  container: HTMLElement;
}
```

**模块注册机制**（`scene-manager.ts` L586-662）：
- `register(module)` → 存入 `moduleRegistry` Map → 重建 `sortedModules`
- `animate()` 中按 priority 排序调用 `mod.update(dt, context)`
- 当前已注册 9 个 Adapter（priority 10~90）

**animate() 执行流程**（L201-272）：
1. 模块系统 update（按 priority 排序）
2. 硬编码 update 调用（physics、debug、npc、character、gs 等）
3. `orbitControls.update()` — **需迁移到 ViewportModule**
4. `renderer.render(scene, camera)` — **需迁移到 RendererModule**
5. `labelRenderer.render(scene, camera)` — **需迁移到 RendererModule**

**init() 流程**（L2753-2805）：
1. `scene.background = black`
2. 创建 PerspectiveCamera（根据横竖屏 FOV）— **需迁移到 ViewportModule**
3. 创建 WebGLRenderer（antialias: false, pixelRatio: 1.5, shadowMap: true）— **需迁移到 RendererModule**
4. 创建 CSS2DLabelRenderer — **需迁移到 RendererModule**
5. 创建 GaussianSplattingManager（依赖 scene, camera, renderer）
6. 创建 OrbitControls — **需迁移到 ViewportModule**

### 2.3 关键发现

1. **鸡生蛋问题**：`GaussianSplattingManager`、`CharacterManager`、`NPCSystemManager`、`Gracia4DGSThreeJSManager` 在构造时需要 `camera` 和 `renderer` 引用。如果 ViewportModule 和 RendererModule 在 `init()` 中才创建这些对象，需要确保初始化顺序正确。

2. **handleResize() 跨模块联动**：resize 需要同时更新 camera aspect（ViewportModule）和 renderer.setSize（RendererModule），还需要同步 labelRenderer.resize。

3. **applyRenderScale() 双模块逻辑**：渲染分辨率缩放涉及 renderer.setSize（RendererModule）+ container/canvas CSS transform（ViewportModule）+ labelRenderer.resize（RendererModule）。

4. **现有 Adapter 已有 OrbitControlModuleAdapter**（priority=50）：但只是转发 `orbitControls.update()`。新的 ViewportModule 需要取代它。

---

## 3. 技术方案

### 3.1 整体方案

采用 **渐进迁移** 策略：

```
Phase 1: 创建 bitECS 基础设施（World + 工具函数）
Phase 2: 实现 ViewportModule（Camera + OrbitControls + Resize + Canvas）
Phase 3: 实现 RendererModule（WebGLRenderer + ToneMapping + RenderSubmit + Stats）
Phase 4: WebEngine 集成（注册模块 + 代理 API + 移除硬编码）
Phase 5: 清理（移除冗余代码 + 更新导出）
```

### 3.2 关键设计决策

**ADR-001: bitECS 引入方式**
- **决策**: 引入 `bitecs` npm 包作为 ECS 基础
- **原因**: PRD 明确要求使用 bitECS；它极轻量（~8KB gzip），SoA 存储性能好
- **替代方案**: 手写简单 ECS — 被否，因为 bitECS 已足够轻量且成熟

**ADR-002: 单例 Entity 管理**
- **决策**: 封装 `ensureSingletonEntity(world, Component)` 工具函数
- **原因**: RendererConfig、CameraConfig、ViewportSize 等都是全局单例，需要标准化的创建/获取方式
- **实现**: 首次调用创建 Entity + addComponent，后续调用通过 query 返回已有 Entity

**ADR-003: Three.js 对象的持有方式 — defineResource 单例资源**
- **决策（v1.1 修订）**: 引入简化版 `defineResource` / `getResource` 机制，将 Three.js 复杂对象（Camera、Renderer、LabelRenderer、OrbitControls、Scene、Container）作为 Resource 挂载到 World 上，System 通过 `getResource(world, XxxResource)` 自行获取
- **原因**: 
  1. 消除 Module → System 的参数传递链，System 函数签名从 `(world, camera, renderer, ...)` 简化为 `(world)`
  2. 消除跨模块通过 EngineContext 间接耦合的问题（如 renderSubmitSystem 需要从 context 取 camera）
  3. 参考 ThirdRoom 的 `getModule(ctx, SomeModule)` 模式，用对象引用做 Map key 实现类型安全
- **实现**: World 上挂一个 `Map<ResourceToken, any>`，`defineResource<T>()` 返回 token，`getResource(world, token)` 返回 `T`
- **替代方案**: Module private 字段 + System 函数参数（原 v1.0 方案）— 导致函数签名臃肿、跨模块耦合

**ADR-003a: 数据结构决策流程（v1.1 新增）**
- **决策**: 按以下流程选择数据存储方式：
  - 简单标量（fov/near/far/toneMapping 等）→ `defineComponent()`（bitECS SoA）
  - 复杂 JS 对象且全局单例 → `defineResource()`（World 单例存储）
  - 复杂 JS 对象且多实例 → `Map<eid, T>` + addComponent 做 query
- **原因**: 参考用户提供的 ThirdRoom 数据结构决策流程图，适配单线程场景

**ADR-004: 初始化顺序 — 先创建后注册**
- **决策**: ViewportModule 和 RendererModule 的 `init()` 在 WebEngine 构造函数中**显式调用**，确保 camera 和 renderer 在其他管理器创建前就绑定好
- **原因**: GaussianSplattingManager 等在构造时就需要 camera/renderer 引用
- **约束**: init 的调用顺序必须是 ViewportModule → RendererModule → 其余初始化

**ADR-005: EngineContext 扩展方式**
- **决策**: 向 `EngineContext` 接口新增 `world: EngineWorld` 字段
- **原因**: 所有 ECS 模块需要共享同一个 World
- **兼容性**: 现有 Adapter 不使用 world 字段，不受影响

**ADR-006: handleResize 跨模块协调**
- **决策**: `ViewportModule.handleResize()` 负责完整 resize 流程，内部通过 `EngineContext.renderer` 引用来同步 renderer.setSize
- **原因**: resize 是一个原子操作（camera aspect + renderer size + labelRenderer size + CSS transform），不适合拆到两个模块
- **替代方案**: 事件发布订阅 — 被否，过度设计且增加复杂度

**ADR-007: 现有 OrbitControlModuleAdapter 处理**
- **决策**: 注册 ViewportModule 后注销 OrbitControlModuleAdapter（因为 ViewportModule 已包含 OrbitControls 更新逻辑）
- **迁移方式**: WebEngine.init() 中检测并自动注销

### 3.4 Resource 层设计（v1.1 新增）

#### 3.4.1 defineResource / getResource API

参考 ThirdRoom 的 `defineModule` + `getModule` 模式，我们实现一个轻量级的 Resource 系统：

```typescript
// types/ecs.ts 中新增

/** Resource 标识令牌，用作 Map key */
export interface ResourceToken<T> {
  readonly __brand: 'ResourceToken';
  readonly name: string;
}

/** 定义一个 Resource 类型（返回令牌，不含任何数据） */
export function defineResource<T>(name: string): ResourceToken<T>;

/** 将 Resource 实例存入 World */
export function setResource<T>(world: EngineWorld, token: ResourceToken<T>, value: T): void;

/** 从 World 获取 Resource（类型安全） */
export function getResource<T>(world: EngineWorld, token: ResourceToken<T>): T;

/** 尝试获取 Resource（可能返回 undefined） */
export function tryGetResource<T>(world: EngineWorld, token: ResourceToken<T>): T | undefined;

/** 检查 Resource 是否已设置 */
export function hasResource<T>(world: EngineWorld, token: ResourceToken<T>): boolean;

/** 移除 Resource */
export function removeResource<T>(world: EngineWorld, token: ResourceToken<T>): void;
```

实现原理：
- `EngineWorld` 上增加一个 `resources: Map<ResourceToken, any>` 存储
- `defineResource<T>(name)` 返回一个唯一对象引用作为 Map key（类似 ThirdRoom 用 Module 定义做 key）
- 类型安全通过 TypeScript 泛型保证

#### 3.4.2 Resource 清单

| Resource Token | 类型 | 设置者 | 消费者 |
|---------------|------|--------|--------|
| `CameraResource` | `THREE.PerspectiveCamera` | ViewportModule.init | cameraConfigSystem, renderSubmitSystem |
| `RendererResource` | `THREE.WebGLRenderer` | RendererModule.init | toneMappingSystem, renderSubmitSystem, rendererStatsSystem, canvasManagementSystem |
| `LabelRendererResource` | `CSS2DLabelRenderer` | RendererModule.init | renderSubmitSystem, canvasManagementSystem |
| `OrbitControlsResource` | `OrbitControls` | ViewportModule.createOrbitControls | orbitControlsSystem |
| `SceneResource` | `THREE.Scene` | WebEngine (在 createEngineWorld 后设置) | renderSubmitSystem |
| `ContainerResource` | `HTMLElement` | WebEngine (在 createEngineWorld 后设置) | rendererInitSystem, canvasManagementSystem |

#### 3.4.3 System 签名变化（Before → After）

**Before（v1.0 — 参数传递）**:
```typescript
function renderSubmitSystem(
  renderer: THREE.WebGLRenderer,
  labelRenderer: CSS2DLabelRenderer | null,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): void;

function canvasManagementSystem(
  world: EngineWorld,
  renderer: THREE.WebGLRenderer | null,
  labelRenderer: CSS2DLabelRenderer | null,
  container: HTMLElement
): void;
```

**After（v1.1 — Resource 自取）**:
```typescript
function renderSubmitSystem(world: EngineWorld): void {
  const renderer = getResource(world, RendererResource);
  const camera = getResource(world, CameraResource);
  const scene = getResource(world, SceneResource);
  const labelRenderer = tryGetResource(world, LabelRendererResource);
  // ...
}

function canvasManagementSystem(world: EngineWorld): void {
  const renderer = tryGetResource(world, RendererResource);
  const labelRenderer = tryGetResource(world, LabelRendererResource);
  const container = getResource(world, ContainerResource);
  // ...
}
```

### 3.5 数据流设计

```
每帧执行流程（animate loop）:
═══════════════════════════════════════════════════════════

 ViewportModule (priority=1)
 ┌─────────────────────────────────────────────────────┐
 │ 1. ResizeViewportSystem(world)                       │
 │    IF ViewportSize.needsUpdate:                      │
 │      → 更新 ViewportSize Component（width/height/dpr） │
 │      → 更新 CameraConfig.aspectRatio                 │
 │      → 设置 CameraConfig.projectionNeedsUpdate = 1   │
 │      → getResource(RendererResource).setSize()       │
 │      → tryGetResource(LabelRendererResource)?.resize()│
 │      → 更新 canvas CSS transform                     │
 │                                                       │
 │ 2. CameraConfigSystem(world)                          │
 │    camera = getResource(world, CameraResource)        │
 │    IF CameraConfig.needsUpdate:                       │
 │      → 同步 fov/near/far 到 camera                   │
 │      → camera.updateProjectionMatrix()                │
 │                                                       │
 │ 3. OrbitControlsSystem(world)                         │
 │    controls = tryGetResource(world, OrbitControlsResource) │
 │    → controls?.update()                               │
 │    IF OrbitControlsConfig.needsUpdate:                │
 │      → 同步配置到 controls                            │
 └─────────────────────────────────────────────────────┘

 ... Physics(10) → Character(20) → NPC(30) → GS(40) → ... (其他模块)

 RendererModule (priority=999)
 ┌─────────────────────────────────────────────────────┐
 │ 1. ToneMappingSystem(world)                          │
 │    renderer = getResource(world, RendererResource)    │
 │    IF RendererConfig.needsUpdate:                     │
 │      → 同步 toneMapping/exposure 到 renderer          │
 │                                                       │
 │ 2. RenderSubmitSystem(world)                          │
 │    renderer = getResource(world, RendererResource)    │
 │    camera = getResource(world, CameraResource)        │
 │    scene = getResource(world, SceneResource)          │
 │    → renderer.render(scene, camera)                   │
 │    → labelRenderer?.render(scene, camera)             │
 │                                                       │
 │ 3. RendererStatsSystem(world)                         │
 │    renderer = getResource(world, RendererResource)    │
 │    → 从 renderer.info 读取 drawCalls/triangles        │
 │    → 更新 RenderStats Component                       │
 └─────────────────────────────────────────────────────┘
```

### 3.4 兼容性 API 代理清单

以下 WebEngine public API 需要代理到新模块：

| # | WebEngine 方法 | 代理目标 | 说明 |
|---|---------------|---------|------|
| 1 | `getCamera()` | `ViewportModule.getCamera()` | 返回 PerspectiveCamera |
| 2 | `getRenderer()` | `RendererModule.getRenderer()` | 返回 WebGLRenderer |
| 3 | `getOrbitControls()` | `ViewportModule.getOrbitControls()` | 返回 OrbitControls |
| 4 | `getOrbitControlManager()` | 保留原有返回 | ViewportModule 不替代 OrbitControlManager 全部功能 |
| 5 | `handleResize()` | `ViewportModule.handleResize()` | 完整 resize 流程 |
| 6 | `setToneMappingType()` | `RendererModule.setToneMappingType()` | ToneMapping 配置 |
| 7 | `setToneMappingExposure()` | `RendererModule.setToneMappingExposure()` | ToneMapping 曝光 |
| 8 | `getToneMappingType()` | `RendererModule.getToneMappingType()` | 读取 ToneMapping |
| 9 | `getToneMappingExposure()` | `RendererModule.getToneMappingExposure()` | 读取曝光 |

**不代理的 API**（不属于 renderer/viewport 职责）：
- `getScene()` — Scene 仍由 WebEngine 持有
- `getPhysicsWorldManager()` — 物理世界独立
- `getCharacter()` / `getNPCManager()` 等 — 业务模块独立

---

## 4. 影响评估

### 4.1 受影响文件

| 文件 | 修改类型 | 影响范围 |
|------|---------|---------|
| `types/engine.ts` | 修改 | EngineContext 新增 world 字段 |
| `scene-manager.ts` | 修改 | 构造函数集成 ECS；animate() 移除硬编码 render；兼容性 API 代理 |
| `scene-viewer/index.ts` | 修改 | 新增 renderer/ 和 viewport/ 模块导出 |
| `renderer/**` (8 个新文件) | 新增 | RendererModule 全套文件 |
| `viewport/**` (8 个新文件) | 新增 | ViewportModule 全套文件 |
| `types/ecs.ts` (1 个新文件) | 新增 | bitECS World 工厂和工具 |

### 4.2 依赖变更

| 操作 | 包名 | 版本 | 说明 |
|------|------|------|------|
| 新增 | `bitecs` | `^0.3.x` | bitECS 核心库（~8KB gzip） |

### 4.3 风险总览

- 修改 3078 行的巨型类，需要格外小心
- 初始化顺序必须保证 camera/renderer 在 GaussianSplattingManager 等创建前可用
- 向后兼容 API 不得遗漏

---

## 5. 技术决策记录 (ADR)

| ID | 决策 | 选择 | 替代方案 | 理由 |
|----|------|------|---------|------|
| ADR-001 | ECS 库选择 | bitecs npm 包 | 手写简单 ECS | bitECS 轻量成熟，PRD 明确要求 |
| ADR-002 | 单例管理 | ensureSingletonEntity 工具函数 | 硬编码 Entity ID | 标准化且防止重复创建 |
| ADR-003 | Three.js 对象持有 | defineResource 单例资源 | Module private + 函数参数 | 消除参数传递链 + 跨模块耦合 |
| ADR-003a | 数据结构决策流程 | 简单→Component，复杂单例→Resource，复杂多实例→Map | 统一用 Module 字段 | 参考 ThirdRoom 决策流程，清晰分层 |
| ADR-004 | 初始化顺序 | 显式 init → 其余初始化 | 延迟创建 | 避免鸡生蛋问题 |
| ADR-005 | EngineContext 扩展 | 新增 world 字段 | 新建 ECSContext | 最小侵入，兼容现有 Adapter |
| ADR-006 | resize 协调 | ViewportModule 统一处理 | 事件发布订阅 | 原子操作，避免过度设计 |
| ADR-007 | OrbitControlAdapter | 注册 ViewportModule 后注销 | 保留共存 | 避免 OrbitControls 被更新两次 |

---

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | integration | medium | possible | 初始化顺序：GaussianSplattingManager 构造时需要 camera/renderer，如果模块 init 时机不对会 NPE | mitigate | ADR-004: ViewportModule.init() 和 RendererModule.init() 在 GaussianSplattingManager 创建前显式调用 | mitigated |
| RISK-DA002 | integration | medium | possible | handleResize 跨模块联动：renderer.setSize 和 camera.aspect 需要同步更新 | mitigate | ADR-006: ViewportModule 统一处理 resize，通过 EngineContext 获取 renderer 引用 | mitigated |
| RISK-DA003 | integration | low | unlikely | 现有 OrbitControlModuleAdapter 与新 ViewportModule 冲突：OrbitControls.update() 被调用两次 | avoid | ADR-007: 注册 ViewportModule 后自动注销 OrbitControlModuleAdapter | mitigated |
| RISK-DA004 | dependency | low | unlikely | bitecs 包版本兼容性：`^0.3.x` 的 API 是否稳定 | accept | bitecs 0.3.x 是稳定版，API 已经成熟；安装时锁定具体版本 | accepted |
| RISK-DA005 | technical | low | unlikely | animate() 中硬编码调用移除不完整：遗漏某个 render/update 调用导致功能缺失 | mitigate | PRD §4 迁移映射表逐行对照；移除硬编码时逐项验证 | open |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |         |          |
medium  |         | DA001    |
        |         | DA002    |
low     |         |          | DA003
        |         |          | DA004
        |         |          | DA005
```

所有风险均为 medium/low，无 high 级别风险，无需用户决策。

### 6.3 已缓解的风险

| ID | 应对措施 | ADR |
|----|---------|-----|
| RISK-DA001 | ViewportModule/RendererModule 在 GS Manager 创建前显式 init | ADR-004 |
| RISK-DA002 | ViewportModule 统一处理 resize | ADR-006 |
| RISK-DA003 | 注册新模块后自动注销旧 Adapter | ADR-007 |

---

## 经验记忆参考

⚠️ 设计阶段未命中进化经验（无 `.codebuddy/memory/index.json`，无归档需求）
