# PRD: Renderer & Viewport ECS 模块设计

> **文档编号**: 20260422-renderer-viewport-ecs-modules  
> **创建日期**: 2026-04-22  
> **状态**: ✅ Implemented (v2.1 — IEngineModule 对象字面量风格)  
> **优先级**: P0  
> **作者**: AI PRD Creator (基于用户需求)  
> **变更记录**:
> - v1.0: 初始实现 — IEngineModule + bitECS Component + System(world)
> - v1.1: Resource 模式 — defineResource + World-scoped 单例存储
> - v2.0: ECS 原语规范适配 — defineModule/getModule/GameContext + System PascalCase (参照 `20260422-ecs-primitives-specification.md`)
> - **v2.1**: IEngineModule 对象字面量风格 — 新增 `create?`/`init?` 方法（对齐 thirdroom `defineModule`）；viewport/renderer 从 class 改为 `const XxxModule: IEngineModule<State> = { ... }` 对象字面量；删除并行的 `ViewportModuleDef`/`RendererModuleDef`；`WebEngine.register()` 负责调用 create/init 生命周期。Adapter 类（无内部 state）保持原样，create/init 为可选。

---

## 1. 背景与目标

### 1.1 背景

当前 `viewer-sdk` 的 `WebEngine`（原 `SceneManager`）是一个 3000+ 行的巨型类，渲染逻辑（WebGLRenderer 创建/配置/ToneMapping/render call）和视口逻辑（Camera 创建/resize/OrbitControls/Canvas 管理）直接耦合在 `WebEngine.init()` 和 `WebEngine.animate()` 中，不具备独立复用性。

已有的 `IEngineModule` + `EngineContext` 模块注册机制（参见 PRD `20260421-viewersdk-api-cleanup`）为模块化提供了基础，但 renderer 和 viewport 这两个核心基础设施仍以硬编码形式存在于 `WebEngine` 内部。

本 PRD 参照 [ThirdRoom](https://github.com/thirdroom/thirdroom) 项目的 `src/engine/renderer/` 模块设计，采用 **bitECS 的 Component + System 模式**，将渲染管线和视口管理提取为独立的 ECS 模块。

### 1.2 目标

| # | 目标 | 衡量标准 |
|---|------|---------|
| G1 | 将 WebEngine 中所有渲染相关逻辑抽取到独立的 **RendererModule** | WebEngine 不再直接操作 `THREE.WebGLRenderer` 的创建/配置/render call |
| G2 | 将 WebEngine 中所有视口相关逻辑抽取到独立的 **ViewportModule** | WebEngine 不再直接操作 Camera/Controls/Resize/Canvas |
| G3 | 两个模块均采用 bitECS Component + System 架构 | 所有状态存储在 Component 中，逻辑由 System 驱动 |
| G4 | 模块通过现有 `IEngineModule` 接口注册到 WebEngine | 不修改 WebEngine 的模块注册机制 |
| G5 | 向后兼容：现有 SDK API（`getRenderer()`/`getCamera()`/`handleResize()` 等）保持可用 | 所有现有外部调用不需要修改 |

### 1.3 非目标

- **不引入多线程**：ThirdRoom 使用 Main/Game/Render 三线程架构 + TripleBuffer 同步，viewer-sdk 为单线程，不需要跨线程通信
- ~~不引入 ThirdRoom 的 `defineResource()` 自定义资源系统~~ → **v1.1 修订：引入简化版 `defineResource`**，仅做 World-scoped 类型安全的单例存储，不含 TripleBuffer 跨线程同步
- **不重构 WebEngine 的其他管理器**（PhysicsManager、CharacterManager 等）：它们已有 Adapter 包装
- **不做后处理管线**（EffectComposer/Bloom 等）：当前项目不需要，后续可扩展

---

## 2. 术语定义

| 术语 | 定义 |
|------|------|
| **Component** | bitECS 组件，以 SoA（Structure of Arrays）方式存储数据，不含逻辑 |
| **System** | bitECS 系统，一个纯函数，通过 Query 遍历匹配的实体并操作 Component 数据 |
| **Query** | bitECS 查询，定义一组 Component 条件，返回匹配的实体集合 |
| **World** | bitECS 世界，所有 Entity/Component 的容器 |
| **Entity (eid)** | bitECS 实体，一个纯数字 ID |
| **RendererModule** | 负责 WebGLRenderer 生命周期和渲染管线调度的 ECS 模块 |
| **ViewportModule** | 负责 Camera/Controls/Resize/Canvas 容器管理的 ECS 模块 |
| **RenderPipeline** | 渲染管线，定义渲染提交的流程（当前为单 pass：`renderer.render(scene, camera)`） |
| **Resource** | 挂载在 World 上的类型安全单例存储，用于在 System 之间共享复杂 JS 对象（如 THREE.PerspectiveCamera），参考 ThirdRoom 的 `defineResource` 简化实现 |

### 2.1 数据结构决策流程（v1.1 新增）

```
要声明一个新的数据结构
    │
    ▼
数据结构复杂吗？需要存对象/引用类型/嵌套？
    │
    ├── 简单（标记/数字/枚举）
    │   └── defineComponent()（bitECS 原生 SoA）
    │       例: CameraConfig{fov,near,far}, ViewportSize{width,height},
    │           RendererConfig{toneMapping,exposure}, OrbitControlsConfig
    │
    └── 复杂（JS 对象/DOM 元素/Three.js 实例）
        │
        ├── 全局单例（引擎级）
        │   └── defineResource() — World-scoped 类型安全单例
        │       例: Camera(PerspectiveCamera), Renderer(WebGLRenderer),
        │           LabelRenderer, OrbitControls, Scene, Container
        │
        └── 多实例（每 Entity 一个）
            └── Map<eid, T> + addComponent 做 query
                例: 未来的 MeshMap<eid, THREE.Mesh>,
                    MaterialMap<eid, THREE.Material>
```

> **注意**：我们的项目是单线程，不存在 ThirdRoom 中 "Render Worker / Game Worker" 的跨线程场景，
> 因此 `defineResource` 简化为 World 上的类型安全存储，不含 TripleBuffer 同步机制。

---

## 3. 系统设计

### 3.1 整体架构

```
┌──────────────────────────────────────────────────────────┐
│                        WebEngine                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │
│  │ ViewportMod │  │ RendererMod │  │  Other Modules   │  │
│  │  (priority  │  │  (priority  │  │  (physics/char/  │  │
│  │     1)      │  │     2)      │  │   npc/gs/...)    │  │
│  └──────┬──────┘  └──────┬──────┘  └────────┬────────┘  │
│         │                │                   │           │
│  ┌──────▼──────────────▼───────────────────▼────────┐  │
│  │              bitECS World (Singleton)              │  │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │  │
│  │  │Viewport  │ │Renderer  │ │  Future: Node/   │  │  │
│  │  │Components│ │Components│ │  Mesh/Material   │  │  │
│  │  └──────────┘ └──────────┘ └──────────────────┘  │  │
│  └───────────────────────────────────────────────────┘  │
│                                                          │
│  animate() → ViewportModule.update() → RendererModule.update() → ... │
└──────────────────────────────────────────────────────────┘
```

**执行顺序**：
1. `ViewportModule.update()` — 先处理 resize/camera 更新（priority = 1）
2. 其他业务模块（physics=10, character=20, ... ）
3. `RendererModule.update()` — 最后执行渲染提交（priority = 999）

### 3.2 bitECS World 管理

在 `WebEngine` 上创建一个单例 `World`，所有 ECS 模块共享：

```typescript
// types/ecs.ts
import { createWorld, IWorld } from 'bitecs';

/** 引擎 ECS 世界（单例，由 WebEngine 持有） */
export type EngineWorld = IWorld;

export function createEngineWorld(): EngineWorld {
  return createWorld();
}
```

`EngineContext` 需要扩展以包含 `world`：

```typescript
// types/engine.ts（扩展现有接口）
export interface EngineContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  clock: THREE.Clock;
  container: HTMLElement;
  /** bitECS 世界 — 所有 ECS 模块共享 */
  world: EngineWorld;
}
```

### 3.3 RendererModule 设计

#### 3.3.1 目录结构

```
scene-viewer/
├── renderer/
│   ├── index.ts                     # 模块导出桶
│   ├── renderer-module.ts           # RendererModule（IEngineModule 实现）
│   ├── components/
│   │   └── renderer-components.ts   # bitECS Components 定义
│   ├── systems/
│   │   ├── renderer-init-system.ts        # 初始化 WebGLRenderer
│   │   ├── tone-mapping-system.ts         # ToneMapping 配置同步
│   │   ├── render-submit-system.ts        # 最终渲染提交
│   │   └── renderer-stats-system.ts       # 渲染统计收集
│   └── types.ts                     # 模块内部类型
```

#### 3.3.2 Components

```typescript
// renderer/components/renderer-components.ts
import { defineComponent, Types } from 'bitecs';

/**
 * RendererConfig — 全局渲染器配置（单例 Entity）
 * 
 * 对应 WebEngine 中的：
 * - new THREE.WebGLRenderer({ antialias }) 
 * - renderer.setPixelRatio()
 * - renderer.shadowMap.enabled
 * - renderer.toneMapping / toneMappingExposure
 */
export const RendererConfig = defineComponent({
  /** 像素比 (默认 1.5) */
  pixelRatio: Types.f32,
  /** 是否启用抗锯齿 (0=false, 1=true) */
  antialias: Types.ui8,
  /** 是否启用阴影 (0=false, 1=true) */
  shadowMapEnabled: Types.ui8,
  /** ToneMapping 类型枚举值 (THREE.ToneMapping 对应的数值) */
  toneMapping: Types.ui8,
  /** ToneMapping 曝光度 */
  toneMappingExposure: Types.f32,
  /** 渲染分辨率缩放因子 (0~1, 默认 1) */
  renderScale: Types.f32,
  /** 渲染分辨率上限宽度 (0 = 不限制) */
  renderSizeLimitWidth: Types.ui16,
  /** 渲染分辨率上限高度 (0 = 不限制) */
  renderSizeLimitHeight: Types.ui16,
  /** 配置是否有变更（脏标记，1=需要同步到 Three.js 对象） */
  needsUpdate: Types.ui8,
});

/**
 * RenderStats — 渲染统计数据（单例 Entity）
 */
export const RenderStats = defineComponent({
  /** 当前 FPS */
  fps: Types.f32,
  /** Draw Calls */
  drawCalls: Types.ui32,
  /** 三角形数 */
  triangles: Types.ui32,
  /** 帧渲染时间 (ms) */
  frameTime: Types.f32,
});

/**
 * RenderPass — 渲染通道标记（可扩展为多 pass）
 * 当前只有一个主渲染 pass
 */
export const RenderPass = defineComponent({
  /** pass 类型 (0=main, 1=css2d, 未来可扩展) */
  passType: Types.ui8,
  /** 是否启用 (0=disabled, 1=enabled) */
  enabled: Types.ui8,
  /** 执行顺序 */
  order: Types.ui8,
});
```

#### 3.3.3 Systems

**1. RendererInitSystem** — 初始化（只运行一次）

```typescript
// 职责：
// - 创建 THREE.WebGLRenderer 实例
// - 应用 RendererConfig Component 中的配置
// - 将 renderer.domElement 挂载到 container
// - 初始化 CSS2DLabelRenderer
// 
// 对应 WebEngine 原有逻辑：
// - init() 中的 `new THREE.WebGLRenderer({ antialias: false })`
// - `renderer.setSize()`, `renderer.setPixelRatio()`, `renderer.shadowMap.enabled = true`
// - `container.appendChild(renderer.domElement)`
```

**2. ToneMappingSystem** — 每帧检查脏标记，同步 ToneMapping 设置

```typescript
// 职责：
// - 检查 RendererConfig.needsUpdate
// - 如果有变更，同步 toneMapping 和 toneMappingExposure 到 Three.js renderer
// 
// 对应 WebEngine 原有逻辑：
// - setupToneMapping()
// - setToneMappingType() / setToneMappingExposure()
```

**3. RenderSubmitSystem** — 每帧末尾提交渲染（核心）

```typescript
// 职责：
// - 执行 renderer.render(scene, camera) — 主渲染 pass
// - 执行 labelRenderer.render(scene, camera) — CSS2D 渲染 pass
// 
// 对应 WebEngine 原有逻辑：
// - animate() 末尾的 `this.renderer.render(this.scene, this.camera)`
// - `this.labelRenderer.render(this.scene, this.camera)`
//
// 参考 ThirdRoom: RenderSubmitSystem.ts
```

**4. RendererStatsSystem** — 收集渲染统计

```typescript
// 职责：
// - 从 renderer.info 读取 drawCalls / triangles
// - 更新 RenderStats Component
// 
// 对应 WebEngine 原有逻辑：
// - stats.begin() / stats.end()
```

#### 3.3.4 RendererModule 实现

```typescript
export class RendererModule implements IEngineModule {
  readonly name = 'renderer';
  readonly priority = 999; // 最后执行，确保所有业务逻辑已更新

  // 持有 Three.js 运行时对象（非 ECS 数据）
  private renderer: THREE.WebGLRenderer | null = null;
  private labelRenderer: CSS2DLabelRenderer | null = null;
  private configEid: number = -1; // RendererConfig 单例 Entity

  init(context: EngineContext): void { /* ... */ }
  update(dt: number, context: EngineContext): void { /* ... */ }
  dispose(): void { /* ... */ }

  // ====== 对外 API（供 WebEngine 的兼容性方法调用）======
  getRenderer(): THREE.WebGLRenderer | null { return this.renderer; }
  getLabelRenderer(): CSS2DLabelRenderer | null { return this.labelRenderer; }
  setToneMappingType(type: ToneMappingType): void { /* 修改 Component 数据 + needsUpdate */ }
  setToneMappingExposure(exposure: number): void { /* ... */ }
  getToneMappingType(): ToneMappingType { /* 从 Component 读取 */ }
  getToneMappingExposure(): number { /* ... */ }
  setRenderScale(scale: number): void { /* ... */ }
  setRenderSizeLimit(width: number, height: number): void { /* ... */ }
}
```

### 3.4 ViewportModule 设计

#### 3.4.0 相机所有权模型

> **核心结论：整个引擎只有一个 `THREE.PerspectiveCamera` 实例，由 ViewportModule 创建和管理，但运行时可被其他模块接管控制权。**

```
┌─────────────────────────────────────────────────────────────┐
│           同一个 THREE.PerspectiveCamera 实例                 │
│                                                               │
│  生命周期管理 → ViewportModule（创建者 & 配置者）                │
│    - 创建 PerspectiveCamera                                   │
│    - 管理 fov / aspect / near / far                          │
│    - 处理 resize → updateProjectionMatrix()                   │
│                                                               │
│  运行时控制权（互斥切换）:                                      │
│    ├─ 模式 A: OrbitControls（自由浏览）  ← ViewportModule      │
│    │   场景：无角色时，用户自由旋转/缩放/平移                     │
│    │                                                          │
│    └─ 模式 B: 角色跟随（第三人称）  ← CharacterCameraManager   │
│        场景：角色激活时，接管 camera.position + lookAt           │
│        实现：修改 camera.position + orbitControls.target        │
│        特性：弹簧臂碰撞检测、距离/高度/偏移动态调节               │
└─────────────────────────────────────────────────────────────┘
```

**关键设计决策**：

| 维度 | ViewportModule | CharacterCameraManager |
|------|---------------|----------------------|
| **角色** | 相机的"硬件管理者" | 相机的"运行时操控员" |
| **职责** | 创建相机、配置参数、处理分辨率变化 | 在角色激活时接管相机位置和朝向 |
| **所属模块** | ViewportModule（本 PRD） | CharacterModule（已有 Adapter） |
| **生命周期** | 与引擎同生共灭 | 与角色同生共灭 |
| **控制方式** | 通过 OrbitControls API | 通过直接修改 `camera.position` + `orbitControls.target` |

**ViewportModule 的设计边界**：
- ✅ 负责相机的创建、fov/aspect/near/far 配置、resize 响应
- ✅ 负责 OrbitControls 的创建和默认行为管理
- ⛔ **不负责**角色跟随逻辑（那是 `CharacterCameraManager` / `CharacterModule` 的职责）
- ⛔ **不需要**为角色相机创建额外的 Camera 实例

#### 3.4.1 目录结构

```
scene-viewer/
├── viewport/
│   ├── index.ts                     # 模块导出桶
│   ├── viewport-module.ts           # ViewportModule（IEngineModule 实现）
│   ├── components/
│   │   └── viewport-components.ts   # bitECS Components 定义
│   ├── systems/
│   │   ├── camera-init-system.ts          # 初始化相机
│   │   ├── camera-config-system.ts        # 相机参数更新（FOV/near/far）
│   │   ├── resize-viewport-system.ts      # 视口尺寸变化处理
│   │   ├── orbit-controls-system.ts       # OrbitControls 更新
│   │   └── canvas-management-system.ts    # Canvas/DOM 容器管理
│   └── types.ts                     # 模块内部类型
```

#### 3.4.2 Components

```typescript
// viewport/components/viewport-components.ts
import { defineComponent, Types } from 'bitecs';

/**
 * CameraConfig — 相机配置（单例 Entity）
 * 
 * 对应 WebEngine 中的：
 * - new THREE.PerspectiveCamera(fov, aspect, near, far)
 * - camera.fov / camera.aspect / camera.near / camera.far
 * - camera.updateProjectionMatrix()
 */
export const CameraConfig = defineComponent({
  /** 相机类型 (0=Perspective, 1=Orthographic) */
  type: Types.ui8,
  /** 视场角 (度) */
  fov: Types.f32,
  /** 宽高比 (0 = 自动从 viewport 计算) */
  aspectRatio: Types.f32,
  /** 近裁剪面 */
  near: Types.f32,
  /** 远裁剪面 */
  far: Types.f32,
  /** 横屏默认 FOV */
  fovLandscape: Types.f32,
  /** 竖屏默认 FOV */
  fovPortrait: Types.f32,
  /** 投影矩阵是否需要更新 */
  projectionNeedsUpdate: Types.ui8,
  /** 配置是否有变更（脏标记） */
  needsUpdate: Types.ui8,
});

/**
 * ViewportSize — 视口尺寸状态（单例 Entity）
 * 
 * 对应 WebEngine 中的：
 * - handleResize() 中的 getElementSize()
 * - applyRenderScale()
 */
export const ViewportSize = defineComponent({
  /** 视口逻辑宽度 (CSS 像素) */
  width: Types.f32,
  /** 视口逻辑高度 (CSS 像素) */
  height: Types.f32,
  /** 像素密度 */
  pixelRatio: Types.f32,
  /** 是否为横屏 (0=portrait, 1=landscape) */
  isLandscape: Types.ui8,
  /** 尺寸是否有变更（脏标记） */
  needsUpdate: Types.ui8,
});

/**
 * OrbitControlsConfig — OrbitControls 配置（单例 Entity）
 * 
 * 对应 WebEngine 中的：
 * - OrbitControlManager 的全部状态
 * - orbitControls.maxPolarAngle, minPolarAngle 等
 */
export const OrbitControlsConfig = defineComponent({
  /** 是否启用 (0=disabled, 1=enabled) */
  enabled: Types.ui8,
  /** 是否激活（可被切换） */
  isActive: Types.ui8,
  /** 自动旋转 (0=off, 1=on) */
  autoRotate: Types.ui8,
  /** 自动旋转速度 */
  autoRotateSpeed: Types.f32,
  /** 最小极角 (弧度) */
  minPolarAngle: Types.f32,
  /** 最大极角 (弧度) */
  maxPolarAngle: Types.f32,
  /** 最小距离 */
  minDistance: Types.f32,
  /** 最大距离 */
  maxDistance: Types.f32,
  /** 阻尼系数 */
  dampingFactor: Types.f32,
  /** 配置是否有变更（脏标记） */
  needsUpdate: Types.ui8,
});

/**
 * CanvasContainer — Canvas/DOM 容器状态（单例 Entity）
 */
export const CanvasContainer = defineComponent({
  /** 容器是否已就绪 (0=false, 1=true) */
  isReady: Types.ui8,
  /** 是否全屏 (0=false, 1=true) */
  isFullscreen: Types.ui8,
});
```

#### 3.4.3 Systems

**1. CameraInitSystem** — 初始化（只运行一次）

```typescript
// 职责：
// - 根据 CameraConfig Component 创建 THREE.PerspectiveCamera
// - 根据屏幕方向设置初始 FOV（横屏 45°，竖屏 60°）
// 
// 对应 WebEngine 原有逻辑：
// - init() 中的 `new THREE.PerspectiveCamera(initialFov, aspect, 0.1, 1000)`
// - getOrientationFov()
```

**2. CameraConfigSystem** — 每帧检查配置变更

```typescript
// 职责：
// - 检查 CameraConfig.needsUpdate
// - 同步 fov/near/far/aspect 到 Three.js Camera
// - 调用 camera.updateProjectionMatrix()
// 
// 对应 WebEngine 原有逻辑：
// - applyCameraParams()
// - setupInitialCamera() 中的相机参数应用
```

**3. ResizeViewportSystem** — 视口尺寸变化处理

```typescript
// 职责：
// - 监听 resize 事件，更新 ViewportSize Component
// - 根据 ViewportSize 更新 CameraConfig.aspectRatio
// - 设置 CameraConfig.projectionNeedsUpdate = 1
// - 通知 RendererModule 更新 renderer.setSize()
// - 处理渲染分辨率缩放（applyRenderScale 逻辑）
// 
// 对应 WebEngine 原有逻辑：
// - handleResize()
// - applyRenderScale()
// 
// 参考 ThirdRoom: ResizeViewportSystem.ts
```

**4. OrbitControlsSystem** — OrbitControls 更新

```typescript
// 职责：
// - 检查 OrbitControlsConfig.needsUpdate，同步配置变更
// - 每帧调用 orbitControls.update()
// - 处理 activate/deactivate 切换
// 
// 对应 WebEngine 原有逻辑：
// - animate() 中的 `orbitControls.update()`
// - OrbitControlManager 的全部功能
```

**5. CanvasManagementSystem** — Canvas/DOM 容器管理

```typescript
// 职责：
// - 管理 CSS2D/CSS3D 容器覆盖层
// - 同步 DOM 容器尺寸与 renderer 尺寸
// - 处理全屏状态
// 
// 对应 WebEngine 原有逻辑：
// - init() 中的 `container.appendChild(renderer.domElement)`
// - applyRenderScale() 中的 container.style 调整
```

#### 3.4.4 ViewportModule 实现

```typescript
export class ViewportModule implements IEngineModule {
  readonly name = 'viewport';
  readonly priority = 1; // 最先执行，确保 camera/viewport 状态就绪

  // 持有 Three.js 运行时对象
  private camera: THREE.PerspectiveCamera | null = null;
  private orbitControls: OrbitControls | null = null;
  private cameraEid: number = -1;
  private viewportEid: number = -1;
  private controlsEid: number = -1;

  init(context: EngineContext): void { /* ... */ }
  update(dt: number, context: EngineContext): void { /* ... */ }
  dispose(): void { /* ... */ }

  // ====== 对外 API（供 WebEngine 的兼容性方法调用）======
  getCamera(): THREE.PerspectiveCamera | null { return this.camera; }
  getOrbitControls(): OrbitControls | null { return this.orbitControls; }
  handleResize(): void { /* 设置 ViewportSize.needsUpdate = 1 */ }
  setFov(fov: number): void { /* 修改 CameraConfig.fov + needsUpdate */ }
  setCameraNearFar(near: number, far: number): void { /* ... */ }
  setOrbitControlsActive(active: boolean): void { /* ... */ }
  setAutoRotate(enabled: boolean): void { /* ... */ }
}
```

### 3.5 WebEngine 集成方案

#### 3.5.1 EngineContext 扩展

```typescript
export interface EngineContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;    // ← 由 ViewportModule 提供
  renderer: THREE.WebGLRenderer;       // ← 由 RendererModule 提供
  clock: THREE.Clock;
  container: HTMLElement;
  world: EngineWorld;                  // ← 新增：bitECS 世界
}
```

#### 3.5.2 WebEngine 改造要点

```typescript
class WebEngine {
  private world: EngineWorld;
  private viewportModule: ViewportModule;
  private rendererModule: RendererModule;

  constructor(container, configUrl, ...) {
    this.world = createEngineWorld();
    
    // 创建 ECS 模块
    this.viewportModule = new ViewportModule();
    this.rendererModule = new RendererModule();
    
    // 注册到模块系统
    this.register(this.viewportModule);  // priority = 1
    this.register(this.rendererModule);  // priority = 999
    
    // 初始化 ECS 模块
    this.viewportModule.init(this.getEngineContext());
    this.rendererModule.init(this.getEngineContext());
    
    // ... 其余初始化不变
  }

  animate() {
    this.stats.begin();
    this.animationId = requestAnimationFrame(() => this.animate());
    const dt = this.clock.getDelta();

    // 所有模块按 priority 排序 update
    // ViewportModule (1) → PhysicsModule (10) → ... → RendererModule (999)
    const context = this.getEngineContext();
    for (const mod of this.sortedModules) {
      mod.update(dt, context);
    }

    this.stats.end();
  }

  // ========== 兼容性 API（代理到 ECS 模块）==========
  
  getCamera() { return this.viewportModule.getCamera(); }
  getRenderer() { return this.rendererModule.getRenderer(); }
  
  handleResize() { this.viewportModule.handleResize(); }
  
  setToneMappingType(type) { this.rendererModule.setToneMappingType(type); }
  setToneMappingExposure(exp) { this.rendererModule.setToneMappingExposure(exp); }
  getToneMappingType() { return this.rendererModule.getToneMappingType(); }
  getToneMappingExposure() { return this.rendererModule.getToneMappingExposure(); }
}
```

### 3.6 数据流

```
                    每帧执行流程
                    
1. ViewportModule.update()
   ├─ ResizeViewportSystem:  检查 resize → 更新 ViewportSize Component
   ├─ CameraConfigSystem:   检查 needsUpdate → 同步到 THREE.PerspectiveCamera
   └─ OrbitControlsSystem:  orbitControls.update()

2. PhysicsModule.update() → CharacterModule.update() → NPCModule.update() → ...

3. RendererModule.update()
   ├─ ToneMappingSystem:    检查 needsUpdate → 同步到 THREE.WebGLRenderer
   ├─ RenderSubmitSystem:   renderer.render(scene, camera) + labelRenderer.render()
   └─ RendererStatsSystem:  收集渲染统计 → 更新 RenderStats Component
```

---

## 4. 迁移映射表

### 4.1 WebEngine → RendererModule 迁移

| WebEngine 原有代码 | 行号(约) | 目标 System/方法 |
|---------------------|----------|-----------------|
| `new THREE.WebGLRenderer({ antialias: false })` | 2762 | `RendererInitSystem` |
| `renderer.setSize(w, h)` | 2763 | `RendererInitSystem` + `ResizeViewportSystem` 联动 |
| `renderer.setPixelRatio(1.5)` | 2764 | `RendererInitSystem` |
| `renderer.shadowMap.enabled = true` | 2765 | `RendererInitSystem` |
| `container.appendChild(renderer.domElement)` | 2766 | `RendererInitSystem` |
| `setupToneMapping()` | 1404-1419 | `ToneMappingSystem` |
| `setToneMappingType()` / `setToneMappingExposure()` | 524-541 | `RendererModule` 对外 API |
| `getToneMappingType()` / `getToneMappingExposure()` | 546-561 | `RendererModule` 对外 API |
| `renderer.render(scene, camera)` | 267 | `RenderSubmitSystem` |
| `labelRenderer.render(scene, camera)` | 270 | `RenderSubmitSystem` |
| `applyRenderScale()` 中的 `renderer.setSize()` | 300-331 | `RenderSubmitSystem` 配合 `ResizeViewportSystem` |
| `stats.begin()` / `stats.end()` | 202, 272 | `RendererStatsSystem` |
| `CSS2DLabelRenderer` 初始化和渲染 | 2769, 270 | `RendererModule` 管理 |

### 4.2 WebEngine → ViewportModule 迁移

| WebEngine 原有代码 | 行号(约) | 目标 System/方法 |
|---------------------|----------|-----------------|
| `new THREE.PerspectiveCamera(fov, aspect, near, far)` | 2759 | `CameraInitSystem` |
| `getOrientationFov()` | 1312-1315 | `CameraInitSystem` |
| `handleResize()` | 275-293 | `ResizeViewportSystem` |
| `camera.aspect = size.width / size.height` | 279 | `ResizeViewportSystem` |
| `camera.updateProjectionMatrix()` | 289 | `CameraConfigSystem` |
| `applyCameraParams()` | 1319-1394 | `CameraConfigSystem` |
| `setupInitialCamera()` | 1834-1885 | `ViewportModule.init()` |
| `orbitControlManager.createOrbitControls()` | 2795 | `OrbitControlsSystem` |
| `orbitControls.update()` | 265 | `OrbitControlsSystem` |
| `applyRenderScale()` 中的 CSS transform 部分 | 300-331 | `CanvasManagementSystem` |
| `container.style.width` / `container.style.height` | 319-321 | `CanvasManagementSystem` |

---

## 5. 文件清单

### 5.1 新增文件

| 文件路径 | 说明 |
|---------|------|
| `scene-viewer/renderer/index.ts` | Renderer 模块导出桶 |
| `scene-viewer/renderer/renderer-module.ts` | RendererModule 类 |
| `scene-viewer/renderer/components/renderer-components.ts` | Renderer bitECS Components |
| `scene-viewer/renderer/systems/renderer-init-system.ts` | 渲染器初始化 System |
| `scene-viewer/renderer/systems/tone-mapping-system.ts` | ToneMapping System |
| `scene-viewer/renderer/systems/render-submit-system.ts` | 渲染提交 System |
| `scene-viewer/renderer/systems/renderer-stats-system.ts` | 渲染统计 System |
| `scene-viewer/renderer/types.ts` | Renderer 模块类型 |
| `scene-viewer/viewport/index.ts` | Viewport 模块导出桶 |
| `scene-viewer/viewport/viewport-module.ts` | ViewportModule 类 |
| `scene-viewer/viewport/components/viewport-components.ts` | Viewport bitECS Components |
| `scene-viewer/viewport/systems/camera-init-system.ts` | 相机初始化 System |
| `scene-viewer/viewport/systems/camera-config-system.ts` | 相机配置更新 System |
| `scene-viewer/viewport/systems/resize-viewport-system.ts` | Resize System |
| `scene-viewer/viewport/systems/orbit-controls-system.ts` | OrbitControls System |
| `scene-viewer/viewport/systems/canvas-management-system.ts` | Canvas 管理 System |
| `scene-viewer/viewport/types.ts` | Viewport 模块类型 |
| `scene-viewer/types/ecs.ts` | bitECS World 工厂 & 工具 |

### 5.2 修改文件

| 文件路径 | 修改内容 |
|---------|---------|
| `scene-viewer/types/engine.ts` | EngineContext 新增 `world: EngineWorld` 字段 |
| `scene-viewer/scene-manager.ts` | WebEngine 构造函数集成 ECS World + Renderer/Viewport 模块；`animate()` 移除硬编码 render 调用；兼容性 API 代理到模块 |
| `scene-viewer/index.ts` | 新增 renderer/ 和 viewport/ 模块导出 |

### 5.3 依赖新增

| 依赖 | 版本 | 说明 |
|------|------|------|
| `bitecs` | `^0.3.x` | bitECS 核心库 |

---

## 6. 验收标准

| # | 验收项 | 验证方式 |
|---|--------|---------|
| AC1 | `RendererModule` 和 `ViewportModule` 可通过 `engine.register()` 注册 | 单元测试 |
| AC2 | `WebEngine.getRenderer()` / `getCamera()` 返回与之前相同的对象 | 集成测试 |
| AC3 | `handleResize()` 正确更新视口尺寸和相机宽高比 | 手动验证（调整浏览器窗口） |
| AC4 | `setToneMappingType()` / `setToneMappingExposure()` 功能正常 | DebugPanel 手动验证 |
| AC5 | 高斯泼溅渲染正常（不出现黑屏/闪烁） | 视觉验证 |
| AC6 | OrbitControls 操作正常（旋转/缩放/平移） | 手动验证 |
| AC7 | CSS2D 标签正常显示 | 视觉验证 |
| AC8 | 所有 Component 数据通过 bitECS defineComponent 定义 | 代码审查 |
| AC9 | 所有逻辑通过 System 函数执行，不在 Component 中包含逻辑 | 代码审查 |
| AC10 | `WebEngine.dispose()` 正确清理两个模块的资源 | 内存泄漏检查 |

---

## 7. 实施计划

### Phase 1: 基础设施搭建
- 安装 `bitecs` 依赖
- 创建 `types/ecs.ts`（World 工厂）
- 扩展 `EngineContext` 接口
- WebEngine 构造函数创建 `world`

### Phase 2: ViewportModule 实现
- 定义 Viewport Components
- 实现 CameraInitSystem
- 实现 ResizeViewportSystem
- 实现 CameraConfigSystem
- 实现 OrbitControlsSystem
- 实现 CanvasManagementSystem
- 组装 ViewportModule

### Phase 3: RendererModule 实现
- 定义 Renderer Components
- 实现 RendererInitSystem
- 实现 ToneMappingSystem
- 实现 RenderSubmitSystem
- 实现 RendererStatsSystem
- 组装 RendererModule

### Phase 4: WebEngine 集成
- WebEngine 构造函数注册 Renderer/Viewport 模块
- `animate()` 移除硬编码渲染调用
- 添加兼容性 API 代理
- 验证所有现有功能正常

### Phase 5: 清理
- 移除 WebEngine 中的冗余渲染/视口代码
- 更新 index.ts 导出
- 更新文档

---

## 8. ThirdRoom 参考对照

| ThirdRoom 概念 | viewer-sdk 对应 | 差异说明 |
|----------------|-----------------|---------|
| 多线程 Module (Main/Game/Render) | 单线程 IEngineModule | 不需要 TripleBuffer，直接操作 |
| `defineResource()` + TripleBuffer 跨线程资源 | `defineResource()` 简化版 World 单例存储 | 去掉 TripleBuffer/byteOffset/schema，仅做类型安全的 World.resources Map |
| `getModule(ctx, SomeModule)` 获取模块状态 | `getResource(world, SomeResource)` 获取资源 | 类似的 Service Locator 模式，用对象引用做 Map key |
| `RenderSubmitSystem` | `RenderSubmitSystem` | 逻辑一致：`renderer.render(scene, camera)`，但从 Resource 取 renderer/camera |
| `ResizeViewportSystem` | `ResizeViewportSystem` | 逻辑一致：更新 aspect + setSize |
| `RenderPipeline` (EffectComposer) | 暂不实现 | 当前无后处理需求 |
| `config.render.ts` 系统注册顺序 | IEngineModule.priority 排序 | 通过 priority 值控制执行顺序 |
| 链表式场景图 (Node) | Three.js 原生场景图 | 不需要自建场景图 |
| `RemoteCamera` / `RenderCamera` 跨线程镜像 | Camera Resource（单线程直接持有） | 单线程无需 Remote/Render 两端镜像 |

---

## 9. 风险与缓解

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| bitECS 引入增加包体积 | 包体积增加 ~8KB (gzip) | bitECS 极小，可接受 |
| 模块 priority 冲突 | 执行顺序错误 | ViewportModule=1, RendererModule=999，预留大量空间给业务模块 |
| 向后兼容 API 遗漏 | 外部调用者报错 | 逐一对照 WebEngine 的 public API，全部做代理 |
| ECS 单例 Entity 管理复杂 | 代码复杂度上升 | 封装 `ensureSingletonEntity()` 工具函数 |
| 其他模块依赖 renderer/camera 对象引用 | 引用失效 | EngineContext 始终提供最新引用，模块通过 context 获取 |

---

## 附录 A: bitECS 快速参考

```typescript
import { 
  createWorld, addEntity, removeEntity,
  defineComponent, addComponent, removeComponent, hasComponent,
  defineQuery, enterQuery, exitQuery,
  Types
} from 'bitecs';

// 创建世界
const world = createWorld();

// 创建实体
const eid = addEntity(world);

// 定义组件
const Position = defineComponent({ x: Types.f32, y: Types.f32, z: Types.f32 });

// 添加组件到实体
addComponent(world, Position, eid);
Position.x[eid] = 1.0;

// 定义查询
const posQuery = defineQuery([Position]);

// 系统函数
function movementSystem(world) {
  const entities = posQuery(world);
  for (let i = 0; i < entities.length; i++) {
    const eid = entities[i];
    Position.x[eid] += 0.1;
  }
}
```
