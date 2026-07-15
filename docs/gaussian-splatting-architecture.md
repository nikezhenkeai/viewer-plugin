# 高斯泼溅模块架构文档

> **最后更新**: 2026-04-21  
> **维护者**: viewer-sdk 团队  
> **路径**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/`

---

## 目录

1. [整体架构分层](#1-整体架构分层)
2. [模块依赖关系](#2-模块依赖关系)
3. [核心模块详解](#3-核心模块详解)
4. [类型定义层](#4-类型定义层)
5. [设计模式总结](#5-设计模式总结)
6. [关键调用链路](#6-关键调用链路)
7. [文件清单与职责](#7-文件清单与职责)
8. [开发指南](#8-开发指南)

---

## 1. 整体架构分层

高斯泼溅模块采用 **四层分层架构**，从上到下分别是：

```
┌─────────────────────────────────────────────────────────────┐
│  Layer 4: 消费层                                            │
│  ├── scene-manager.ts        — 场景总管理器，持有并驱动 GSM  │
│  ├── debug-manager.ts        — 调试管理器，控制边界可视化    │
│  └── DebugSceneViewer.vue    — 前端交互界面                  │
├─────────────────────────────────────────────────────────────┤
│  Layer 3: 门面层 — GaussianSplattingManager                 │
│  统一 API 入口：场景生命周期 + 边界可视化 + 模块位置检测     │
├─────────────────────────────────────────────────────────────┤
│  Layer 2: 策略层 (strategies/)                              │
│  ├── GaussianSplatStrategyManager   — 策略选择器/代理        │
│  ├── GaussianSplatLoadStrategy      — 策略抽象基类           │
│  ├── SingleSceneStrategy            — 单场景加载策略         │
│  └── RegionReplaceStrategy          — 区域替换加载策略       │
├─────────────────────────────────────────────────────────────┤
│  Layer 1: 组件层 (components/)                              │
│  ├── GaussianComponent              — 工厂类（按类型创建）   │
│  ├── GaussianAbstractComponent<T>   — 抽象基类（统一接口）   │
│  ├── SparkComponent                 — @tencent/spark 后端    │
│  └── GaussianSplats3DComponent      — gaussian-splats-3d    │
├─────────────────────────────────────────────────────────────┤
│  Layer 0: 类型定义层 (types/gs.ts)                          │
│  所有接口/枚举/配置类型                                      │
└─────────────────────────────────────────────────────────────┘
```

**核心设计原则**：

- **上层依赖下层**，下层不感知上层
- **同层之间不直接依赖**（策略之间独立，组件之间独立）
- **通过接口/抽象类解耦**，新增策略或组件只需扩展基类

---

## 2. 模块依赖关系

### 2.1 依赖关系图

```
scene-manager.ts ────────────────────────────────────────────┐
  │ import GaussianSplattingManager                          │
  │ 创建实例，每帧调用 update()，loadSplatScene()            │
  │ 注入到 debug-manager                                     │
  ▼                                                          │
gaussian-splatting-manager.ts                                │
  │ import:                                                  │
  │   ├── THREE + LineSegments2 / LineMaterial               │
  │   ├── SplatConfig ← types/gs.ts                         │
  │   ├── ColorUtils ← utils/color.ts                       │
  │   ├── PhysicsWorldManager ← ./physics-world-manager     │
  │   ├── GaussianSplatStrategyManager ← ./strategies/      │
  │   └── GaussianSplatLoadStrategy ← ./strategies/          │
  ▼                                                          │
strategies/gaussian-splat-strategy-manager.ts                │
  │ import:                                                  │
  │   ├── GaussianSplatLoadStrategy                          │
  │   ├── SingleSceneStrategy                                │
  │   ├── RegionReplaceStrategy                              │
  │   ├── SplatConfig ← types/gs.ts                         │
  │   └── PhysicsWorldManager                                │
  ▼                                                          │
strategies/gaussian-splat-load-strategy.ts (抽象基类)        │
  │ import: GaussianAbstractComponent, SplatConfig            │
  │                                                          │
  ├── strategies/single-scene-strategy.ts                     │
  │   └── 使用 GaussianComponent.create() 创建渲染后端       │
  │                                                          │
  └── strategies/region-replace-strategy.ts                   │
      └── 使用 GaussianComponent.create() + 世界原点重置      │
          + 预加载 + 物理碰撞体同步                           │
  ▼                                                          │
components/gaussian-component.ts (工厂)                      │
  │ import:                                                  │
  │   ├── SparkComponent (动态 import)                       │
  │   ├── GaussianSplats3DComponent (动态 import)            │
  │   └── GaussianComponentType ← types/gs.ts               │
  ▼                                                          │
components/gaussian-abstract-component.ts (抽象基类)         │
  ├── components/spark-component.ts                           │
  │   └── 动态 import @tencent/spark / @sparkjsdev/spark2.0  │
  └── components/gaussian-splats-3d-component.ts              │
      └── 动态 import @mkkellogg/gaussian-splats-3d           │
  ▼                                                          │
types/gs.ts ← ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
  所有层的公共类型定义：
  GaussianComponentType 枚举、SplatConfig、RegionModule、
  RegionReplaceConfig、SingleSceneConfig 等
```

### 2.2 外部依赖

| 外部包 | 使用位置 | 加载方式 |
|--------|---------|---------|
| `three` | 全局 | 静态 import |
| `three/examples/jsm/lines/*` | GaussianSplattingManager（边界可视化） | 静态 import |
| `@tencent/spark` | SparkComponent（Spark 1.0） | `dynamic import()` |
| `@sparkjsdev/spark2.0` | SparkComponent（Spark 2.0） | `dynamic import()` |
| `@mkkellogg/gaussian-splats-3d` | GaussianSplats3DComponent | `dynamic import()` |

---

## 3. 核心模块详解

### 3.1 GaussianSplattingManager — 门面层（947 行）

**定位**: 对外统一 API，内部委托 `GaussianSplatStrategyManager` 完成实际工作。

**构造函数注入**:

```typescript
constructor({
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  physicsWorldManager: PhysicsWorldManager,
  autoLoadEnabled: boolean
})
```

**核心方法分组**:

| 方法组 | 关键方法 | 说明 |
|--------|---------|------|
| **场景生命周期** | `loadSplatScene()` → `loadWithStrategy()` | 创建策略 → `strategy.load()` |
| | `disposeSplatScene()`, `disposeAllScenes()`, `disposeScenesExcept()` | 清理/批量卸载 |
| **策略代理** | `manualLoadModule()`, `manualUnloadModule()`, `isModuleLoaded()`, `getModules()` | 全部委托给 strategyManager |
| **边界可视化** | `showModuleBounds()`, `hideModuleBounds()`, `updateBoundsHighlight()`, `updateHorizHighlight()` | Three.js LineSegments2 宽线绘制 |
| **模块位置检测** | `detectCurrentModule()`, `onModuleLocationChange()`, `notifyModuleLocationChange()` | 每帧检测角色所在 AABB 包围盒 |
| **颜色系统** | `generateColorVariants()` | HSL 色相环临近色变体 + 交错排列 |

### 3.2 GaussianSplatStrategyManager — 策略选择器（215 行）

**核心逻辑**: 根据配置路径选择策略

```typescript
createStrategy(config: SplatConfig): GaussianSplatLoadStrategy {
  if (config.singleSceneConfigPath) → new SingleSceneStrategy(...)
  if (config.regionReplaceConfigPath) → new RegionReplaceStrategy(...)
}
```

**设计要点**: 策略管理器持有当前策略引用，部分方法需要 `instanceof RegionReplaceStrategy` 后向下转型调用。

### 3.3 GaussianSplatLoadStrategy — 策略抽象基类（43 行）

```typescript
abstract class GaussianSplatLoadStrategy {
  protected scene: THREE.Scene;
  protected viewer: GaussianAbstractComponent<any> | null;
  protected config: SplatConfig;

  abstract load(): Promise<void>;
  abstract dispose(): void;
  abstract update(): void;
}
```

### 3.4 两种具体策略

| 策略 | 文件大小 | 核心能力 |
|------|---------|---------|
| **SingleSceneStrategy** | 7.63 KB | 单场景加载 + Streaming LOD |
| **RegionReplaceStrategy** | 44.78 KB | 区域替换 + 世界原点重置 + 预加载 + 物理碰撞体同步 |

`RegionReplaceStrategy` 是**最复杂的模块**，负责：
- 根据角色位置自动加载/卸载区域模块
- 世界原点重置（解决浮点精度问题）
- 预加载最近模块
- 物理碰撞体与视觉场景同步

### 3.5 组件层 — 工厂模式 + 模板方法

**工厂入口**:

```typescript
GaussianComponent.create(type, config, globalScene, globalRenderer)
  → type=Spark/Spark2 → SparkComponent
  → type=GaussianSplats3D → GaussianSplats3DComponent
```

**抽象基类**:

```typescript
abstract class GaussianAbstractComponent<T> {
  protected viewer: T | null;
  abstract addScene(url, config?, id?): Promise<any>;
  setScene(), removeScene(), dispose();
  updatePosition(), updateRotation(), updateScale();
}
```

**SparkComponent 特殊点**: 
- Spark 渲染器必须 `scene.add(sparkRenderer)` 才能工作
- 支持 Spark 1.0 和 2.0 两个版本，通过 `GaussianComponentType` 枚举区分
- 支持 Morton 编码的流式加载（chunk-based streaming）

---

## 4. 类型定义层

核心类型定义在 `types/gs.ts`，关键接口：

| 接口 | 用途 |
|------|------|
| `SplatConfig` | 高斯点云场景的完整配置（渲染后端类型、选项、变换等） |
| `SingleSceneConfig` | 单场景模式的配置（url + transform） |
| `RegionReplaceConfig` | 区域替换模式的配置（modules 列表 + switchConfig） |
| `RegionModule` | 单个区域模块（id, url, transform, bounds, mortonConfig） |
| `GaussianComponentType` | 枚举：`Spark` / `Spark2` / `GaussianSplats3D` |
| `GaussianComponentClass` | 类型到组件类的映射 |

---

## 5. 设计模式总结

| 模式 | 应用位置 | 作用 |
|------|---------|------|
| **门面模式 (Facade)** | `GaussianSplattingManager` | 统一入口，封装策略管理器 + 边界可视化的复杂性 |
| **策略模式 (Strategy)** | `GaussianSplatLoadStrategy` + 两种策略 | 运行时根据配置选择 SingleScene 或 RegionReplace |
| **工厂方法 (Factory)** | `GaussianComponent.create()` | 根据枚举动态创建不同渲染后端 |
| **模板方法 (Template)** | `GaussianAbstractComponent` | 定义 setScene/removeScene/dispose 通用骨架，子类实现 addScene |
| **观察者 (Observer)** | `onModuleLocationChange(callback)` | 模块变化时回调通知 Vue 层 |
| **代理/委托 (Proxy)** | GSM → StrategyManager | 几乎所有模块操作方法都直接委托 |
| **懒加载 (Lazy)** | SparkComponent, GS3DComponent | 通过 dynamic import() 按需加载渲染库 |

---

## 6. 关键调用链路

### 6.1 场景加载完整链路

```
SceneManager.loadGaussianSplats(sceneId, config)
  → GaussianSplattingManager.loadSplatScene(sceneId, config)
    → loadWithStrategy(sceneId, config)
      → GaussianSplatStrategyManager.createStrategy(config)
        → 根据 config 中的配置路径选择策略
      → strategy.load()
        → GaussianComponent.create(type, config, scene, renderer)
          → SparkComponent / GaussianSplats3DComponent
            → component.addScene(url, config)
```

### 6.2 每帧更新链路

```
SceneManager.update()
  → GaussianSplattingManager.update()
    → GaussianSplatStrategyManager.update()
      → RegionReplaceStrategy.update()    // 检测角色位置，自动加载/卸载模块
    → detectCurrentModule()                // 角色在哪个 AABB 内
    → updateBoundsHighlight()              // 边界可视化更新（仅在 boundsVisible=true 时）
```

### 6.3 调试边界可视化链路

```
DebugSceneViewer.vue → DebugManager.setGaussianBoundsVisualization(enabled)
  → GaussianSplattingManager.setGaussianBoundsVisible(enabled)
    → showModuleBounds() / hideModuleBounds()
      → 创建/销毁 THREE.LineSegments2 宽线框
```

---

## 7. 文件清单与职责

```
scene-viewer/
├── gaussian-splatting-manager.ts        (33.6 KB)   ★ 核心门面
│
├── components/
│   ├── index.ts                         (175 B)     导出桶
│   ├── gaussian-component.ts            (8.09 KB)   工厂类 + FPS 自适应
│   ├── gaussian-abstract-component.ts   (3.12 KB)   抽象基类
│   ├── spark-component.ts               (23.8 KB)   Spark 1.0/2.0 后端
│   ├── gaussian-splats-3d-component.ts  (3.59 KB)   GS3D 后端
│   └── stats-component.ts              (456 B)      统计组件
│
├── strategies/
│   ├── gaussian-splat-load-strategy.ts      (924 B)    策略抽象基类
│   ├── gaussian-splat-strategy-manager.ts   (6.17 KB)  策略管理器
│   ├── single-scene-strategy.ts             (7.63 KB)  单场景策略
│   └── region-replace-strategy.ts           (44.78 KB) 区域替换策略 ★ 最复杂
│
└── (消费者)
    ├── scene-manager.ts                 (101.8 KB)  场景总管理器
    └── debug-manager.ts                 (27.06 KB)  调试管理器
```

---

## 8. 开发指南

### 8.1 新增渲染后端

1. 创建 `components/new-backend-component.ts`，继承 `GaussianAbstractComponent<T>`
2. 实现 `addScene()` 方法
3. 在 `GaussianComponentType` 枚举中添加新类型
4. 在 `GaussianComponent.create()` 工厂方法中添加分支
5. 使用 `dynamic import()` 懒加载第三方库

### 8.2 新增加载策略

1. 创建 `strategies/new-strategy.ts`，继承 `GaussianSplatLoadStrategy`
2. 实现 `load()`, `dispose()`, `update()` 方法
3. 在 `GaussianSplatStrategyManager.createStrategy()` 中添加判断分支
4. 在 `SplatConfig` 中添加对应的配置路径字段

### 8.3 注意事项

- **SparkRenderer 必须 add 到 scene**: Spark 的渲染器需要 `scene.add(sparkRenderer)` 才能工作，这与 GaussianSplats3D 不同
- **RegionReplace 的世界原点重置**: 大场景下为避免浮点精度问题，会重置世界原点
- **物理碰撞体同步**: 区域替换策略需要同步更新物理世界中的碰撞体
- **组件工厂中的 FPS 自适应**: `GaussianComponent` 会根据运行时 FPS 调整渲染参数
- **Morton 编码流式加载**: SparkComponent 支持基于 Morton 编码的分块流式加载，每块 256KB (CHUNK_THRESHOLD)
