# 任务拆分 — Renderer & Viewport ECS 模块

> **需求 ID**: 20260422-渲染视口ECS模块  
> **版本**: v1.0  
> **日期**: 2026-04-22  
> **依据**: `04_design_tech-design.md`

---

## 任务总览

| 阶段 | 任务数 | 预计涉及文件数 |
|------|--------|-------------|
| Phase 09 (架构搭建) | 3 个 | 4 个文件 |
| Phase 10 (编码实现) | 5 个 | 17 个文件 |
| **合计** | **8 个任务** | **21 个文件** |

---

## Phase 09: 架构搭建 (IMPL_ARCHITECT_BACKEND)

> 目标：创建 ECS 基础设施、目录骨架和接口扩展，为 Phase 10 的模块实现做准备。

### Task 09-1: 安装 bitecs 依赖 & 创建 ECS 基础设施

**优先级**: P0 — 阻塞所有后续任务

**操作**:
1. 在 `packages/viewer-sdk/package.json` 中添加 `bitecs: "^0.3.40"` 依赖
2. 运行 `npm install`
3. 创建 `scene-viewer/types/ecs.ts`:
   - `EngineWorld` 类型定义
   - `createEngineWorld()` 工厂函数
   - `ensureSingletonEntity(world, Component)` 工具函数

**产出文件**:
| 文件 | 操作 |
|------|------|
| `packages/viewer-sdk/package.json` | 修改 |
| `scene-viewer/types/ecs.ts` | 新增 |

**验收**:
- [x] `import { createWorld } from 'bitecs'` 可正常导入
- [x] `createEngineWorld()` 返回有效 World
- [x] `ensureSingletonEntity()` 首次创建、后续返回同一 eid

---

### Task 09-2: 扩展 EngineContext 接口

**优先级**: P0 — 阻塞 Module 实现

**操作**:
1. 在 `types/engine.ts` 的 `EngineContext` 接口中新增 `world: EngineWorld` 字段
2. 更新 `EngineContext` 的 JSDoc 注释

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-viewer/types/engine.ts` | 修改 |

**验收**:
- [x] TypeScript 编译通过
- [x] 现有 Adapter 不受影响（`world` 为新增字段）

---

### Task 09-3: WebEngine 创建 ECS World 实例

**优先级**: P0 — 阻塞 Module 注册

**操作**:
1. 在 `scene-manager.ts` 的 WebEngine 类中添加 `private world: EngineWorld` 字段
2. 在构造函数中调用 `this.world = createEngineWorld()`
3. 在 `getEngineContext()` 返回值中添加 `world: this.world`
4. 在 `dispose()` 中清理 world

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-manager.ts` | 修改 |

**验收**:
- [x] `getEngineContext().world` 返回有效 World 实例
- [x] 现有功能不受影响

---

## Phase 10: 编码实现 (IMPL_CODE)

> 目标：实现 RendererModule 和 ViewportModule 全套文件，集成到 WebEngine，验证向后兼容。

### Task 10-1: 实现 ViewportModule 全套文件

**优先级**: P0 — RendererModule 依赖 camera 实例

**依赖**: Task 09-1, 09-2, 09-3

**操作**:
1. 创建 `viewport/components/viewport-components.ts` — 定义 CameraConfig, ViewportSize, OrbitControlsConfig, CanvasContainer
2. 创建 `viewport/types.ts` — 模块内部类型
3. 创建 `viewport/systems/camera-init-system.ts` — 创建 PerspectiveCamera、初始 FOV 计算
4. 创建 `viewport/systems/camera-config-system.ts` — fov/near/far 同步、updateProjectionMatrix
5. 创建 `viewport/systems/resize-viewport-system.ts` — resize 监听、camera aspect 更新、renderer.setSize 联动
6. 创建 `viewport/systems/orbit-controls-system.ts` — OrbitControls 创建/更新/配置同步
7. 创建 `viewport/systems/canvas-management-system.ts` — DOM 容器管理、CSS transform
8. 创建 `viewport/viewport-module.ts` — ViewportModule 类实现（IEngineModule 接口）
9. 创建 `viewport/index.ts` — 导出桶

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-viewer/viewport/components/viewport-components.ts` | 新增 |
| `scene-viewer/viewport/types.ts` | 新增 |
| `scene-viewer/viewport/systems/camera-init-system.ts` | 新增 |
| `scene-viewer/viewport/systems/camera-config-system.ts` | 新增 |
| `scene-viewer/viewport/systems/resize-viewport-system.ts` | 新增 |
| `scene-viewer/viewport/systems/orbit-controls-system.ts` | 新增 |
| `scene-viewer/viewport/systems/canvas-management-system.ts` | 新增 |
| `scene-viewer/viewport/viewport-module.ts` | 新增 |
| `scene-viewer/viewport/index.ts` | 新增 |

**验收**:
- [x] `ViewportModule` 实现 `IEngineModule` 接口
- [x] `init()` 创建 Camera + OrbitControls
- [x] `update()` 按顺序调用各 System
- [x] `getCamera()` / `getOrbitControls()` 返回有效实例
- [x] `handleResize()` 正确更新 viewport + camera + renderer

**关键实现参考**:
- Camera 初始化 → `scene-manager.ts` L2753-2805 `init()` 中的相机创建逻辑
- FOV 计算 → `scene-manager.ts` L1312-1315 `getOrientationFov()`
- Camera 参数 → `scene-manager.ts` L1321-1395 `applyCameraParams()`
- Resize → `scene-manager.ts` L275-293 `handleResize()`
- RenderScale → `scene-manager.ts` L300-331 `applyRenderScale()`
- OrbitControls → `orbit-control-manager.ts` 全文

---

### Task 10-2: 实现 RendererModule 全套文件

**优先级**: P0 — 核心渲染管线

**依赖**: Task 09-1, 09-2, 09-3

**操作**:
1. 创建 `renderer/components/renderer-components.ts` — 定义 RendererConfig, RenderStats, RenderPass
2. 创建 `renderer/types.ts` — 模块内部类型（ToneMappingType 枚举等）
3. 创建 `renderer/systems/renderer-init-system.ts` — 创建 WebGLRenderer、CSS2DLabelRenderer
4. 创建 `renderer/systems/tone-mapping-system.ts` — ToneMapping 配置同步
5. 创建 `renderer/systems/render-submit-system.ts` — renderer.render() + labelRenderer.render()
6. 创建 `renderer/systems/renderer-stats-system.ts` — 渲染统计收集
7. 创建 `renderer/renderer-module.ts` — RendererModule 类实现（IEngineModule 接口）
8. 创建 `renderer/index.ts` — 导出桶

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-viewer/renderer/components/renderer-components.ts` | 新增 |
| `scene-viewer/renderer/types.ts` | 新增 |
| `scene-viewer/renderer/systems/renderer-init-system.ts` | 新增 |
| `scene-viewer/renderer/systems/tone-mapping-system.ts` | 新增 |
| `scene-viewer/renderer/systems/render-submit-system.ts` | 新增 |
| `scene-viewer/renderer/systems/renderer-stats-system.ts` | 新增 |
| `scene-viewer/renderer/renderer-module.ts` | 新增 |
| `scene-viewer/renderer/index.ts` | 新增 |

**验收**:
- [x] `RendererModule` 实现 `IEngineModule` 接口
- [x] `init()` 创建 WebGLRenderer + CSS2DLabelRenderer
- [x] `update()` 按顺序调用各 System
- [x] `getRenderer()` 返回有效实例
- [x] ToneMapping API（set/get）功能正常

**关键实现参考**:
- Renderer 初始化 → `scene-manager.ts` L2760-2770
- ToneMapping → `scene-manager.ts` L1400-1419 `setupToneMapping()`
- ToneMapping API → `scene-manager.ts` L524-561
- Render call → `scene-manager.ts` L267-270
- CSS2D → `css2d-label-renderer.ts` 全文

---

### Task 10-3: WebEngine 集成 — 注册模块 & 兼容性 API

**优先级**: P0 — 核心集成

**依赖**: Task 10-1, 10-2

**操作**:
1. 在 WebEngine 构造函数中创建并注册 `ViewportModule`（priority=1）和 `RendererModule`（priority=999）
2. 在 `init()` 的相机/渲染器创建位置，改为调用模块 `init()`
3. 实现兼容性 API 代理（9 个方法，详见 tech-design §3.4）:
   - `getCamera()` → `viewportModule.getCamera()`
   - `getRenderer()` → `rendererModule.getRenderer()`
   - `getOrbitControls()` → `viewportModule.getOrbitControls()`
   - `handleResize()` → `viewportModule.handleResize()`
   - `setToneMappingType()` / `setToneMappingExposure()` → RendererModule
   - `getToneMappingType()` / `getToneMappingExposure()` → RendererModule
4. 注册 ViewportModule 后自动注销 `OrbitControlModuleAdapter`（ADR-007）
5. 更新 `dispose()` 清理两个模块

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-manager.ts` | 修改（构造函数 + init + API 代理 + dispose） |

**验收**:
- [x] `engine.getCamera()` / `engine.getRenderer()` 返回与之前相同类型的对象
- [x] 所有 9 个兼容性 API 功能正常
- [x] OrbitControlModuleAdapter 被自动注销
- [x] `dispose()` 正确清理模块资源

---

### Task 10-4: animate() 清理 — 移除硬编码渲染调用

**优先级**: P0 — 消除重复执行

**依赖**: Task 10-3

**操作**:
1. 从 `animate()` 中移除硬编码的 `renderer.render(scene, camera)` 调用（已由 RendererModule 处理）
2. 从 `animate()` 中移除硬编码的 `labelRenderer.render(scene, camera)` 调用（已由 RendererModule 处理）
3. 从 `animate()` 中移除硬编码的 `orbitControls.update()` 调用（已由 ViewportModule 处理）
4. 保留 stats.begin() / stats.end()（可选迁移到 RendererStatsSystem，但不强制）
5. **逐行对照 PRD §4 迁移映射表**，确保无遗漏

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-manager.ts` | 修改（animate 方法） |

**验收**:
- [x] `renderer.render()` 不再在 animate() 中直接调用
- [x] `orbitControls.update()` 不再在 animate() 中直接调用
- [x] 渲染功能正常（由 RendererModule 驱动）
- [x] 无重复渲染（每帧只 render 一次）

---

### Task 10-5: 导出更新 & 最终清理

**优先级**: P1 — 收尾工作

**依赖**: Task 10-3, 10-4

**操作**:
1. 更新 `scene-viewer/index.ts`，新增 `renderer/` 和 `viewport/` 模块导出
2. 移除 WebEngine 中已迁移到模块的 private 字段（如 `this.renderer` 直接引用，改为通过模块获取）
3. 确认所有 TypeScript 编译通过
4. 确认没有循环依赖

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-viewer/index.ts` | 修改 |
| `scene-manager.ts` | 修改（清理冗余字段） |

**验收**:
- [x] `import { RendererModule, ViewportModule } from './renderer'` / `'./viewport'` 可用
- [x] TypeScript 编译 0 errors
- [x] 无循环依赖

---

## 任务依赖图

```
Task 09-1 (bitecs + ecs.ts)
    │
Task 09-2 (EngineContext 扩展) ──┐
    │                             │
Task 09-3 (WebEngine World) ─────┤
                                  │
    ┌─────────────────────────────┘
    │
    ├── Task 10-1 (ViewportModule) ──┐
    │                                 │
    ├── Task 10-2 (RendererModule) ──┤
    │                                 │
    │                   Task 10-3 (WebEngine 集成) ◄─┘
    │                        │
    │                   Task 10-4 (animate 清理)
    │                        │
    │                   Task 10-5 (导出 & 最终清理)
    │
    └── 注意: Task 10-1 和 10-2 可并行
```

---

## 执行策略

| 阶段 | 策略 | 说明 |
|------|------|------|
| Phase 09 | **串行** | 3 个任务有依赖关系，必须按顺序执行 |
| Phase 10 (10-1, 10-2) | **可并行** | ViewportModule 和 RendererModule 互不依赖，可同时开发 |
| Phase 10 (10-3 ~ 10-5) | **串行** | 集成 → 清理 → 导出，有严格依赖 |

**预计文件变更统计**:
- 新增文件: 18 个
- 修改文件: 3 个（`types/engine.ts`, `scene-manager.ts`, `scene-viewer/index.ts`）
- 新增依赖: 1 个（`bitecs`）
