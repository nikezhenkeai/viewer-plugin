# 变更文件清单 — 移除 Resource 机制

> **需求 ID**: 20260424-resource机制移除
> **总计**: 14 个文件（2 架构 + 11 实现修改 + 1 删除）

---

## Phase 09 架构层变更（2 个文件）

| # | 文件 | 操作 | 版本 | 关键变更 |
|---|------|------|------|---------|
| 1 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts` | 修改 | v2.3.0 | IEngineModule.create 签名新增第三参 `engineCtx?: EngineContext`（supported 同步/异步两种形式）。EngineContext.container 字段沿用（无需新增） |
| 2 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts` | 修改 | v3.0.0 | 删除 Resource API 体系（ResourceToken/ResourceSchema/ResourceSchemaField + defineResource/setResource/getResource/tryGetResource/removeResource + ensureResourceMap）；EngineWorld 删除 `__resources` 字段；从 306 行缩至 ~180 行 |

---

## Phase 10 实现层变更（11 个文件修改 + 1 个删除）

### 核心模块改造（4 个文件）

| # | 文件 | 操作 | 版本 | 关键变更 |
|---|------|------|------|---------|
| 3 | `renderer/renderer-module.ts` | 修改 | v3.0.0 | state 新增 container 字段；create 签名增加 engineCtx；删除 4 个共享对象 getter（getState/getScene/getRenderer/getLabelRenderer）；5 个 ToneMapping 业务 static 方法保留且简化签名；末尾 `export const rendererModule` 单例 |
| 4 | `viewport/viewport-module.ts` | 修改 | v3.0.0 | state 新增 camera + orbitControls（可空）字段；删除 3 个共享对象 getter（getState/getCamera/getOrbitControls）；setInitialCameraDistance/handleResize 简化签名；末尾 `export const viewportModule` 单例 |
| 5 | `renderer/index.ts` | 修改 | v3.0.0 | 同步 re-export `rendererModule` 单例 |
| 6 | `viewport/index.ts` | 修改 | v3.0.0 | 同步 re-export `viewportModule` 单例 |

### 初始化 System 改造（2 个文件）

| # | 文件 | 操作 | 版本 | 关键变更 |
|---|------|------|------|---------|
| 7 | `viewport/systems/camera-init-system.ts` | 修改 | v3.0.0 | 删除 `setResource(CameraResource)` 副作用；`return camera` 返回值模式 |
| 8 | `renderer/systems/renderer-init-system.ts` | 修改 | v3.0.0 | `container` 从参数传入（替代 getResource(ContainerResource)）；删除 2 处 setResource；返回 `{ renderer, labelRenderer }` |

### System 侧改造（6 个文件）

| # | 文件 | 操作 | 版本 | 关键变更 |
|---|------|------|------|---------|
| 9 | `renderer/systems/render-submit-system.ts` | 修改 | v3.0.0 | 改用 `getModule(ctx, rendererModule).state` 读取 scene/renderer/labelRenderer + `getModule(ctx, viewportModule).state.camera` |
| 10 | `renderer/systems/tone-mapping-system.ts` | 修改 | v3.0.0 | 改用 `getModule(ctx, rendererModule).state.renderer` |
| 11 | `renderer/systems/renderer-stats-system.ts` | 修改 | v3.0.0 | 改用 `getModule(ctx, rendererModule).state.renderer`（try-catch 容错） |
| 12 | `viewport/systems/camera-config-system.ts` | 修改 | v3.0.0 | 改用 `getModule(ctx, viewportModule).state.camera` |
| 13 | `viewport/systems/orbit-controls-system.ts` | 修改 | v3.0.0 | 改用 `getModule(ctx, viewportModule).state.orbitControls`（保留 null 检查） |
| 14 | `viewport/systems/canvas-management-system.ts` | 修改 | v3.0.0 | 改用 `getModule(ctx, rendererModule).state` 读取 renderer/labelRenderer/container |

### 引擎主类（1 个文件）

| # | 文件 | 操作 | 版本 | 关键变更 |
|---|------|------|------|---------|
| 15 | `scene-manager.ts` | 修改 | v2.0.0 | 删除 `setResource` + `ContainerResource` import；删除构造函数中 `setResource(ContainerResource)` 调用；使用单例 `viewportModule`/`rendererModule`（非 new）；register() 扩展为传入 engineContext 第三参；bootstrap() 回填来源改为 `getModule(ctx, xxxModule).state.*`；ToneMapping（×5）/handleResize（×1） 调用点简化签名 |

### 整文件删除（1 个）

| # | 文件 | 操作 | 说明 |
|---|------|------|------|
| 16 | `types/resources.ts` | **删除** | 68 行整文件；6 个 Resource Token 定义（Camera/OrbitControls/Renderer/LabelRenderer/Scene/Container）全部死代码 |

---

## 向后兼容验证

| SDK 公开 API | 内部实现路径 | 影响 |
|------------|-------------|------|
| `viewerSDK.getRenderer()` | `sceneManager.renderer`（缓存字段） | ❌ 零变化（定义断言字段保留） |
| `viewerSDK.getCamera()` | `sceneManager.camera` | ❌ 零变化 |
| `viewerSDK.handleResize()` | `viewportModule` 实例方法 → `ViewportModule.handleResize` | ❌ 零变化（签名简化仅内部） |
| `viewerSDK.setToneMappingType()` | `rendererModule.setToneMappingType` → `RendererModule.setToneMappingType(ctx, type)` | ❌ 零变化（签名简化仅内部） |

外部 SDK API 表面零变化 ✅，满足 PRD G7。

---

## 代码规模变化

| 文件 | Before | After | Δ |
|------|--------|-------|---|
| `types/ecs.ts` | 306 行 | ~180 行 | -126 |
| `types/resources.ts` | 68 行 | 删除 | -68 |
| `renderer/renderer-module.ts` | 254 行 | ~240 行 | -14 |
| `viewport/viewport-module.ts` | 300 行 | ~310 行 | +10（加业务 API 注释） |
| `scene-manager.ts` | ~3078 行 | ~3075 行 | -3 |
| 合计 | — | — | **净 -201 行** |

---

## 验收项覆盖检查（来自 PRD）

- [x] G1: 删除 setResource/getResource/... + ResourceId 类型 + 6 个 Resource 常量
- [x] G2: 删除 EngineWorld.__resources 字段 + 构造函数中的初始化
- [x] G3: scene/renderer/labelRenderer → RendererModule.state；camera/orbitControls → ViewportModule.state
- [x] G4: 统一 getModule(ctx, xxxModule).state 访问（共享对象零 static getter）
- [x] G5: 删除 RendererModule.getScene 等 5 个 static getter；ViewportModule.getCamera 等 3 个 static getter
- [x] G6: scene-manager 缓存字段保留（definite assertion），63+ 处使用点零改动
- [x] G7: 外部 SDK API 零变化

**所有 7 项核心目标 100% 达成。**
