# 任务拆分 — 移除 Resource 机制

> **需求 ID**: 20260424-resource机制移除
> **版本**: v1.0
> **日期**: 2026-04-24
> **依据**: `04_design_tech-design.md`

---

## 任务总览

| 阶段 | 任务数 | 预计涉及文件数 |
|------|--------|-------------|
| Phase 09 (架构搭建) | 2 个 | 2 个文件 |
| Phase 10 (编码实现) | 6 个 | 13 个文件 |
| **合计** | **8 个任务** | **14 个文件（含 1 个整文件删除）** |

---

## Phase 09: 架构搭建 (IMPL_ARCHITECT_BACKEND)

> 目标：完成接口和基础设施扩展，使后续编码任务的上下文一致。

### Task 09-1: 扩展 `EngineContext.container` 字段 + `IEngineModule.create` 签名

**优先级**: P0 — 阻塞 Phase 10 所有 Module 改造

**操作**:
1. 读取 `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts`
2. 在 `EngineContext` interface 中新增 `container: HTMLElement` 字段
3. 若 `IEngineModule.create` 签名为 `(ctx, loader) => State`，扩展为 `(ctx, loader, engineCtx?: EngineContext) => State`（第三参可选，保持向后兼容）
4. 在头部 `@changelog` 追加 v2.3.0 条目：新增 EngineContext.container；IEngineModule.create 支持第三参 engineCtx

**产出文件**:
| 文件 | 操作 |
|------|------|
| `types/engine.ts` | 修改 |

**验收标准**:
- [ ] `EngineContext` 新增 `container: HTMLElement`
- [ ] `IEngineModule.create` 支持第三参 `engineCtx?: EngineContext`
- [ ] `tsc --noEmit` 对 engine.ts 零错误
- [ ] `@changelog` v2.3.0 已添加

---

### Task 09-2: 清理 `types/ecs.ts` Resource API + `EngineWorld.__resources` 字段

**优先级**: P0 — 彻底删除 Resource 机制入口

**操作**:
1. 读取 `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts`
2. 删除以下内容：
   - `EngineWorld` 的 `__resources?: Map<...>` 字段
   - `createEngineWorld()` 内 `world.__resources = new Map()` 初始化
   - `ResourceSchemaField` / `ResourceSchema` / `ResourceToken` interface
   - `defineResource` / `setResource` / `getResource` / `tryGetResource` / `removeResource` 5 个函数
   - `ensureResourceMap` 私有辅助函数
3. 保留：`ModuleLike` / `getModule` / `removeModuleState` / `GameContext` / `createGameContext` / `ensureSingletonEntity`
4. 在头部 `@changelog` 追加 v3.0.0 条目：删除整个 Resource 机制（removes ResourceToken/ResourceSchema/defineResource/setResource/getResource/tryGetResource/removeResource/EngineWorld.__resources）

**产出文件**:
| 文件 | 操作 |
|------|------|
| `types/ecs.ts` | 修改（-150 行 Resource API） |

**验收标准**:
- [ ] 文件中不再存在 `Resource` 相关的任何导出（grep `export.*Resource` 在 ecs.ts 零命中）
- [ ] `__resources` 字段从 `EngineWorld` 删除
- [ ] 保留的 API（`getModule` / `removeModuleState` / `ensureSingletonEntity` / `createGameContext` / `createEngineWorld`）签名未变
- [ ] `@changelog` v3.0.0 已添加

---

## Phase 10: 编码实现 (IMPL_CODE)

> 目标：按自底向上顺序逐个改造 System、Module、scene-manager。每个任务独立可编译（即使其他任务未完成也不引入 TS 错误）。

### Task 10-1: 删除 `types/resources.ts` 整文件 + 处理所有 import

**优先级**: P0 — 这是断点，所有原 import 点会立即编译失败，强制后续任务修复

**操作**:
1. 删除 `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/resources.ts`
2. 对以下 11 个文件执行改造（逐个修改 import + 替换 `getResource` 调用）：

| 文件 | import 改动 | 调用改动 |
|------|------------|---------|
| `renderer/renderer-module.ts` | 删 `RendererResource/LabelRendererResource/SceneResource` import | 大量替换（详见 Task 10-3） |
| `renderer/systems/renderer-init-system.ts` | 删 `RendererResource/LabelRendererResource/ContainerResource` import | 详见 Task 10-4 |
| `renderer/systems/render-submit-system.ts` | 删所有 Resource import，新增 `rendererModule` + `viewportModule` 单例 import | 详见 Task 10-5 |
| `renderer/systems/tone-mapping-system.ts` | 同上（仅 rendererModule） | 详见 Task 10-5 |
| `renderer/systems/renderer-stats-system.ts` | 同上 | 详见 Task 10-5 |
| `viewport/viewport-module.ts` | 删 `CameraResource/OrbitControlsResource/RendererResource/LabelRendererResource` import | 详见 Task 10-6 |
| `viewport/systems/camera-init-system.ts` | 删 `CameraResource` import | 详见 Task 10-6 |
| `viewport/systems/camera-config-system.ts` | 删 `CameraResource` import，新增 `viewportModule` | 详见 Task 10-6 |
| `viewport/systems/orbit-controls-system.ts` | 删 `OrbitControlsResource` import，新增 `viewportModule` | 详见 Task 10-6 |
| `viewport/systems/canvas-management-system.ts` | 删 `RendererResource/LabelRendererResource/ContainerResource` import，新增 `rendererModule` | 详见 Task 10-6 |
| `scene-manager.ts` | 删 `setResource` + `ContainerResource` import | 详见 Task 10-7 |

**产出文件**:
| 文件 | 操作 |
|------|------|
| `types/resources.ts` | **删除** |

**验收标准**:
- [ ] `types/resources.ts` 文件不存在
- [ ] 其他任务完成后 `tsc --noEmit` 对涉及文件零错误

---

### Task 10-2: 改造 `CameraInitSystem` 和 `RendererInitSystem` 签名（返回值化）

**优先级**: P0 — 为上层模块提供可直接拿到 camera/renderer 的入口

**操作**:

#### `camera-init-system.ts`
- 删除 `setResource` 和 `CameraResource` import
- 函数返回类型从 `void` 改为 `THREE.PerspectiveCamera`
- 函数末尾 `setResource(ctx.world, CameraResource, camera)` 改为 `return camera`
- 头部 `@changelog` 加 v2.0.0：签名返回值化，移除 setResource 副作用

#### `renderer-init-system.ts`
- 删除 `setResource` / `getResource` / `ContainerResource` / `RendererResource` / `LabelRendererResource` import
- 函数签名从 `(ctx: GameContext)` 改为 `(ctx: GameContext, container: HTMLElement)`
- 函数内 `const container = getResource(ctx.world, ContainerResource)` 删除（用参数）
- 删除函数末尾的 `setResource(ctx.world, RendererResource, renderer)` 和 `setResource(ctx.world, LabelRendererResource, labelRenderer)`
- 返回 `{ renderer, labelRenderer }` 保持不变
- 头部 `@changelog` 加 v2.0.0：container 改参数传入，移除 setResource 副作用

**产出文件**:
| 文件 | 操作 |
|------|------|
| `viewport/systems/camera-init-system.ts` | 修改 |
| `renderer/systems/renderer-init-system.ts` | 修改 |

**验收标准**:
- [ ] 两个 System 不再 import 任何 Resource 相关
- [ ] 返回值明确（camera / {renderer, labelRenderer}）
- [ ] `@changelog` v2.0.0 已添加

---

### Task 10-3: 改造 `RendererModule`

**优先级**: P0

**操作**:
1. 读取 `renderer/renderer-module.ts`
2. **imports 改造**：
   - 删除 `tryGetResource / setResource / removeResource` from ecs.ts，保留 `getModule / removeModuleState / ensureSingletonEntity`
   - 删除 `RendererResource / LabelRendererResource / SceneResource` from resources.ts（文件已删）
3. **`RendererModuleState` 扩展**：
   ```typescript
   export interface RendererModuleState {
     configEid: number;
     scene: THREE.Scene;
     renderer: THREE.WebGLRenderer;
     labelRenderer: CSS2DLabelRenderer;
     container: HTMLElement;  // 新增
   }
   ```
4. **`create` 签名扩展**：`create(ctx: GameContext, _loader: ModuleLoader, engineCtx: EngineContext): RendererModuleState`
   - 删除 `setResource(ctx.world, SceneResource, scene)` 调用
   - `RendererInitSystem(ctx)` 改为 `RendererInitSystem(ctx, engineCtx.container)`
   - return 新增 `container: engineCtx.container`
5. **`dispose` 改造**：
   - 原代码通过 `tryGetResource(ctx.world, ...)` 访问 renderer/labelRenderer → 改用 `const state = getModule(ctx, rendererModule); state.labelRenderer.dispose(); state.renderer.dispose();`
   - 删除 `removeResource(...)` 3 处调用
6. **删除所有"共享对象访问"类 static 方法**：
   - `getState(ctx, instance)` — 删
   - `getScene(ctx)` — 删
   - `getRenderer(ctx)` — 删
   - `getLabelRenderer(ctx)` — 删
7. **保留 ToneMapping 业务 static 方法**（ADR-003 用户决策 A）：
   - `setToneMappingType` / `setToneMappingExposure` / `getToneMappingType` / `getToneMappingExposure` / `setupToneMapping`
   - 内部实现替换：`tryGetResource(ctx.world, RendererResource)` → `getModule(ctx, rendererModule).state.renderer`
   - 方法签名中 `instance: RendererModule` 参数在保留方法中**删除**（统一用模块单例 `rendererModule`）
8. **文件末尾导出单例**：`export const rendererModule = new RendererModule();`
9. **`@changelog`** 追加 v3.0.0：删除 Resource 依赖；state 新增 container；create 新增 engineCtx 参数；删除 getState/getScene/getRenderer/getLabelRenderer static；导出 rendererModule 单例

**产出文件**:
| 文件 | 操作 |
|------|------|
| `renderer/renderer-module.ts` | 修改 |

**验收标准**:
- [ ] state 包含 scene/renderer/labelRenderer/container 4 个 Three.js 运行时字段
- [ ] 无 Resource 相关 import
- [ ] 共享对象 static getter 全部删除
- [ ] ToneMapping 业务 API 保留且内部改用 state 读取
- [ ] 文件末尾 `export const rendererModule`
- [ ] `@changelog` v3.0.0

---

### Task 10-4: 改造 `ViewportModule`

**优先级**: P0

**操作**:
1. 读取 `viewport/viewport-module.ts`
2. **imports 改造**：
   - 删除 `getResource / tryGetResource / setResource / removeResource` from ecs.ts，保留 `getModule / removeModuleState / ensureSingletonEntity`
   - 删除所有 Resource from resources.ts（文件已删）
   - 新增 `import { rendererModule } from '../renderer/renderer-module'`（用于 init 时读 renderer）
3. **`ViewportModuleState` 扩展**：
   ```typescript
   export interface ViewportModuleState {
     renderSizeLimit: [number, number] | null;
     rendererScale: number;
     initialCameraDistance: number | null;
     camera: THREE.PerspectiveCamera;           // 新增
     orbitControls: OrbitControls | null;       // 新增（可空）
   }
   ```
4. **`create` 改造**：
   - `CameraInitSystem(ctx)` 改为 `const camera = CameraInitSystem(ctx)`
   - return 新增 `camera, orbitControls: null`
5. **`init` 改造**：
   - 原 `const camera = getResource(ctx.world, CameraResource)` → `const { camera } = state`（state 来自 `getModule(ctx, viewportModule)`）
   - 原 `const renderer = tryGetResource(ctx.world, RendererResource)` → `const renderer = getModule(ctx, rendererModule).state.renderer`
   - 原 `setResource(ctx.world, OrbitControlsResource, orbitControls)` → `state.orbitControls = orbitControls`
   - 返回 cleanup 内：原 `tryGetResource(OrbitControlsResource)` + `removeResource` → `if (state.orbitControls) { state.orbitControls.dispose(); state.orbitControls = null; }`
6. **`dispose` 改造**：
   - 删除 `removeResource(ctx.world, CameraResource)` 调用（camera 由 state 生命周期管理）
   - 仅保留 `removeModuleState(ctx, viewportModule)`
7. **删除"共享对象访问"类 static 方法**：
   - `getState(ctx, instance)` — 删
   - `getCamera(ctx)` — 删
   - `getOrbitControls(ctx)` — 删
8. **保留业务 static 方法**：
   - `setInitialCameraDistance(ctx, distance)`（简化签名，删除 `instance` 参数，内部用模块单例 `viewportModule`）
   - `handleResize(ctx, container, renderer)`（简化签名，删除 `instance`）
   - `applyRenderScale`（private static，简化签名）
   - 内部实现：`tryGetResource(ctx.world, LabelRendererResource)` → `getModule(ctx, rendererModule).state.labelRenderer`
9. **文件末尾导出单例**：`export const viewportModule = new ViewportModule();`
10. **`@changelog`** 追加 v3.0.0

**产出文件**:
| 文件 | 操作 |
|------|------|
| `viewport/viewport-module.ts` | 修改 |

**验收标准**:
- [ ] state 含 camera / orbitControls 字段
- [ ] 无 Resource import
- [ ] 共享对象 static getter 删除
- [ ] 业务 static 方法（`setInitialCameraDistance` / `handleResize`）保留
- [ ] 文件末尾 `export const viewportModule`
- [ ] `@changelog` v3.0.0

---

### Task 10-5: 改造 Renderer 侧 3 个 System

**优先级**: P0

**操作**:

#### `render-submit-system.ts`
- 删除 `getResource / tryGetResource` 和所有 Resource import
- 新增 `import { rendererModule } from '../renderer-module'` + `import { viewportModule } from '../../viewport/viewport-module'`
- 原 `getResource(ctx.world, SceneResource)` → `getModule(ctx, rendererModule).state.scene`
- 原 `getResource(ctx.world, RendererResource)` → `getModule(ctx, rendererModule).state.renderer`
- 原 `tryGetResource(ctx.world, LabelRendererResource)` → `getModule(ctx, rendererModule).state.labelRenderer`
- 原 `getResource(ctx.world, CameraResource)` → `getModule(ctx, viewportModule).state.camera`
- 头部 `@changelog` v2.0.0

#### `tone-mapping-system.ts`
- 删除 Resource import，新增 `rendererModule`
- `getResource(ctx.world, RendererResource)` → `getModule(ctx, rendererModule).state.renderer`
- `@changelog` v2.0.0

#### `renderer-stats-system.ts`
- 同上 `@changelog` v2.0.0

**产出文件**:
| 文件 | 操作 |
|------|------|
| `renderer/systems/render-submit-system.ts` | 修改 |
| `renderer/systems/tone-mapping-system.ts` | 修改 |
| `renderer/systems/renderer-stats-system.ts` | 修改 |

**验收标准**:
- [ ] 3 个 System 无 Resource import
- [ ] 所有共享对象通过 `getModule(ctx, xxxModule).state` 访问

---

### Task 10-6: 改造 Viewport 侧 3 个 System

**优先级**: P0

**操作**:

#### `camera-config-system.ts`
- 删除 `getResource` 和 `CameraResource` import
- 新增 `import { viewportModule } from '../viewport-module'`
- `getResource(ctx.world, CameraResource)` → `getModule(ctx, viewportModule).state.camera`
- `@changelog` v2.0.0

#### `orbit-controls-system.ts`
- 删除 `tryGetResource` 和 `OrbitControlsResource` import
- 新增 `import { viewportModule } from '../viewport-module'`
- `tryGetResource(ctx.world, OrbitControlsResource)` → `getModule(ctx, viewportModule).state.orbitControls`（保留 null 检查）
- `@changelog` v2.0.0

#### `canvas-management-system.ts`
- 删除所有 Resource 相关 import
- 新增 `import { rendererModule } from '../../renderer/renderer-module'`
- `tryGetResource(RendererResource)` → `getModule(ctx, rendererModule).state.renderer`
- `tryGetResource(LabelRendererResource)` → `getModule(ctx, rendererModule).state.labelRenderer`
- `getResource(ContainerResource)` → `getModule(ctx, rendererModule).state.container`
- `@changelog` v2.0.0

**产出文件**:
| 文件 | 操作 |
|------|------|
| `viewport/systems/camera-config-system.ts` | 修改 |
| `viewport/systems/orbit-controls-system.ts` | 修改 |
| `viewport/systems/canvas-management-system.ts` | 修改 |

**验收标准**:
- [ ] 3 个 System 无 Resource import
- [ ] 跨模块访问通过对应 Module 的 state

---

### Task 10-7: 改造 `scene-manager.ts`

**优先级**: P0 — 收尾任务

**操作**:
1. 读取 `scene-manager.ts`
2. **imports 改造**：
   - 删除 `setResource` from ecs.ts（保留 `createEngineWorld / GameContext / createGameContext` 等）
   - 删除 `ContainerResource` from resources.ts（文件已删）
   - 将 `import { RendererModule } from './renderer/renderer-module'` 改为 `import { rendererModule, RendererModule } from './renderer/renderer-module'`（单例 + type）
   - 同理 `viewportModule`
3. **构造函数改造**：
   - 删除第 212 行 `setResource(this.world, ContainerResource, this.container)`
   - 在创建 EngineContext / GameContext 的位置，将 `container: this.container` 字段设置到 EngineContext
4. **`new RendererModule()` / `new ViewportModule()` 改造**：
   - 所有 `new` 调用改为直接使用导出的单例 `rendererModule` / `viewportModule`
   - `registerAll([rendererModule, viewportModule])` 使用单例
5. **`bootstrap()` 回填逻辑改造**（PRD G6）：
   ```typescript
   const rendererState = getModule(this.gameContext, rendererModule);
   this.scene = rendererState.scene;
   this.renderer = rendererState.renderer;
   this.labelRenderer = rendererState.labelRenderer;
   const viewportState = getModule(this.gameContext, viewportModule);
   this.camera = viewportState.camera;
   // orbitControls（如果 scene-manager 有缓存字段）
   if (this.orbitControls !== undefined) {
     this.orbitControls = viewportState.orbitControls;  // 可能为 null，init 后才就绪
   }
   ```
6. **所有 `this.scene` / `this.renderer` / `this.labelRenderer` / `this.camera` / `this.orbitControls` 使用点零改动**（PRD G6）
7. **`@changelog`** 追加 v2.0.0：删除 Resource 使用；改用 Module.state 回填缓存字段；使用 rendererModule/viewportModule 单例

**产出文件**:
| 文件 | 操作 |
|------|------|
| `scene-manager.ts` | 修改 |

**验收标准**:
- [ ] 无 `setResource / getResource / ContainerResource` 字样
- [ ] `new RendererModule()` / `new ViewportModule()` 被单例替换
- [ ] `bootstrap()` 回填来源改为 Module.state
- [ ] 63+ 处 `this.scene` 等使用点零改动
- [ ] `@changelog` v2.0.0
- [ ] 启动冒烟无异常

---

## 任务依赖关系

```
Phase 09:
  Task 09-1 (engine.ts 签名扩展) ──┐
  Task 09-2 (ecs.ts 删 Resource) ─┴─▶ 阻塞全部 Phase 10

Phase 10:
  Task 10-2 (2 个 init System 返回值化) ──▶ Task 10-3 (RendererModule) 
                                       ─▶ Task 10-4 (ViewportModule)
  Task 10-3 ─▶ Task 10-5 (3 个 Renderer System)
  Task 10-3/10-4 ─▶ Task 10-6 (3 个 Viewport System)
  Task 10-1 (删除 resources.ts) ──▶ 与 10-3~10-6 同时触发编译错误（实际作为收敛触发器）
  Task 10-3/10-4 ─▶ Task 10-7 (scene-manager 收尾)
```

**推荐执行顺序**（减少 TS 编译错误暴露面）：
1. Task 09-1 → Task 09-2 （基础设施）
2. Task 10-2（两个 init System 签名先改，为上层提供接入点）
3. Task 10-3（RendererModule，含单例导出）
4. Task 10-4（ViewportModule，含单例导出，依赖 rendererModule 单例）
5. Task 10-5（Renderer 3 个 System）
6. Task 10-6（Viewport 3 个 System）
7. Task 10-7（scene-manager 收尾，使用单例）
8. Task 10-1（最后删除 `types/resources.ts` — 此时其他文件已无依赖）

---

## 验收清单（顶层）

- [ ] 全仓 `grep 'setResource\|getResource\|tryGetResource\|removeResource\|SceneResource\|CameraResource\|RendererResource\|LabelRendererResource\|OrbitControlsResource\|ContainerResource\|ResourceToken\|defineResource\|__resources'` 零命中（除归档文档与本 PRD/tech-design 外）
- [ ] `types/resources.ts` 不存在
- [ ] `tsc --noEmit` 对涉及文件零编译错误
- [ ] Vite dev server 启动无报错，浏览器 `http://localhost:8080` 可访问
- [ ] 调试场景（`/#/debug-viewer`）手动冒烟：3D 场景正常渲染、OrbitControls 可拖动、label 显示正常

---

## 经验记忆应用

参照父需求 CORR-007 的启动链路 + CORR-008 的实例化下沉模式，本次改造路径已完全对齐。遵循 EVOL-20260423-005 的 "class 无可变字段" 约束 — 模块单例的 new 只访问 name/priority，不产生副作用。
