# 实现日志 — 移除 Resource 机制

> **需求 ID**: 20260424-resource机制移除
> **实现者**: 04-implement-agent
> **日期**: 2026-04-24

---

## 实现摘要

按 `05_design_task-breakdown.md` 的 8 任务顺序（09-1/09-2/10-2/10-3/10-4/10-5/10-6/10-7/10-1）全部完成。零新增编译错误，零新增 lint 警告。

---

## 任务完成清单

| Task | 描述 | 状态 | 关键变更 |
|------|------|------|---------|
| 09-1 | EngineContext.container + create 第三参 | ✅ | engine.ts v2.3.0；EngineContext.container 已存在无需新增；IEngineModule.create 签名新增 `engineCtx?: EngineContext` |
| 09-2 | ecs.ts 删除 Resource API | ✅ | ecs.ts v3.0.0；删除 ResourceToken/ResourceSchema/defineResource/setResource/getResource/tryGetResource/removeResource/ensureResourceMap；EngineWorld.__resources 字段删除 |
| 10-2 | camera-init/renderer-init System 返回值化 | ✅ | camera-init v3.0.0（删 setResource）；renderer-init v3.0.0（container 改参数，删 setResource × 2） |
| 10-3 | RendererModule 改造 | ✅ | renderer-module v3.0.0；state 新增 container；create 签名增加 engineCtx；删除 getState/getScene/getRenderer/getLabelRenderer；保留 5 个 ToneMapping 业务 static（删 instance 参）；末尾导出 `rendererModule` 单例 |
| 10-4 | ViewportModule 改造 | ✅ | viewport-module v3.0.0；state 新增 camera/orbitControls；删除 getState/getCamera/getOrbitControls；保留 setInitialCameraDistance/handleResize（删 instance 参）；末尾导出 `viewportModule` 单例 |
| 10-5 | Renderer 3 System | ✅ | render-submit/tone-mapping/renderer-stats 全部改用 `getModule(ctx, rendererModule).state` |
| 10-6 | Viewport 3 System | ✅ | camera-config/orbit-controls/canvas-management 全部改用 `getModule(ctx, xxxModule).state` |
| 10-7 | scene-manager 收尾 | ✅ | scene-manager v2.0.0；使用 rendererModule/viewportModule 单例；bootstrap 回填改为 Module.state；删除 setResource(ContainerResource)；ToneMapping/handleResize 调用点同步简化签名 |
| 10-1 | 删除 types/resources.ts | ✅ | 68 行整文件删除，6 个 Resource Token 定义彻底清除 |

---

## 关键实现决策（落地）

### ADR-001 模块单例导出（已实施）

```typescript
// renderer-module.ts 末尾
export const rendererModule = new RendererModule();

// viewport-module.ts 末尾
export const viewportModule = new ViewportModule();
```

- 模块桶文件（renderer/index.ts 和 viewport/index.ts）同步 re-export `rendererModule` / `viewportModule` 便于消费方导入
- scene-manager.ts 构造函数改为直接赋值 `this.viewportModule = viewportModule`（单例），不再 `new`
- 跨模块 System 读取（如 `render-submit-system.ts` 需要 camera）直接 import 两个单例 + `getModule` 读取

### ADR-002 ContainerResource → EngineContext.container（已实施）

- `EngineContext.container` 字段在 engine.ts 中**原本就存在**（第 32 行），Phase 09 Task 09-1 仅做签名扩展，无需新增字段
- `RendererModule.create(ctx, loader, engineCtx)` 第三参通过 `engineCtx.container` 读取 DOM 元素
- `RendererInitSystem(ctx, container)` 签名接收 container 参数（替代原 `getResource(ContainerResource)`）

### ADR-003 ToneMapping 业务 static 保留（已实施）

- 5 个静态方法保留：`setToneMappingType / setToneMappingExposure / getToneMappingType / getToneMappingExposure / setupToneMapping`
- 签名简化：删除 `instance: RendererModule` 参数（不再需要），首参统一 `ctx: GameContext`
- 内部实现通过新增的辅助函数 `tryReadState(ctx)` 读取 state，与 `getModule + state.renderer` 等价，容错异常路径

### ADR-004 init System 返回值化（已实施）

- `CameraInitSystem(ctx) -> PerspectiveCamera`（删除 `setResource` 副作用）
- `RendererInitSystem(ctx, container) -> { renderer, labelRenderer }`（删除 2 次 `setResource` 副作用）

### ADR-005 orbitControls 可空（已实施）

- `ViewportModuleState.orbitControls: OrbitControls | null` — create 阶段为 null，init 阶段赋值
- OrbitControlsSystem 保留 null 检查

### ADR-006 删除共享对象 static getter（已实施）

| 已删除的方法 | 替代方式 |
|------------|---------|
| `RendererModule.getState(ctx, instance)` | `getModule(ctx, rendererModule)` |
| `RendererModule.getScene(ctx)` | `getModule(ctx, rendererModule).state.scene` |
| `RendererModule.getRenderer(ctx)` | `getModule(ctx, rendererModule).state.renderer` |
| `RendererModule.getLabelRenderer(ctx)` | `getModule(ctx, rendererModule).state.labelRenderer` |
| `ViewportModule.getState(ctx, instance)` | `getModule(ctx, viewportModule)` |
| `ViewportModule.getCamera(ctx)` | `getModule(ctx, viewportModule).state.camera` |
| `ViewportModule.getOrbitControls(ctx)` | `getModule(ctx, viewportModule).state.orbitControls` |

### ADR-007 scene-manager 缓存字段保留（已实施）

`this.scene! / this.camera! / this.renderer! / this.labelRenderer!` 定义断言字段保留。**63+ 处 `this.scene` 业务使用点零改动**，仅 bootstrap() 回填来源从 `RendererModule.getScene(this.gameContext)!` 改为 `getModule(this.gameContext, rendererModule).state.scene`。

---

## 经验记忆参考（三层检索）

### Layer 4 迭代上下文（优先级最高）

- **父需求 CORR-008**：scene/renderer/labelRenderer 下沉到 RendererModule.create — ✅ 本次保留（仅撤销 setResource 部分）
- **父需求 CORR-007**：register 异步 + bootstrap() — ✅ 本次保留不变
- **父需求 CORR-005**：class 无可变字段 + static API 首参 ctx — ✅ 本次延续，模块单例的 class 仍无可变字段

### Layer 2 进化经验

- **EVOL-20260423-003/004/006（反冗余系列）**：死代码清理模式 — 本次是系列中规模最大的一次（删除整个 `types/resources.ts` 68 行 + `types/ecs.ts` 约 150 行 Resource API）

### Layer 1 长期记忆

- **ECS-002**：viewer-sdk ECS 模块化模式（v2.x） — 本次将其强化为 v3.x：单通道（仅 Module.state）

---

## 编译与 Lint 验证

- **tsc --noEmit**：所涉及 14 个文件零新增错误（仅预存的 TS6133 unused variable 基线警告）
- **ESLint / Prettier**：零新增警告
- **代码规模变化**：
  - 新增：`rendererModule` / `viewportModule` 单例导出 2 行
  - 删除：`types/resources.ts` 整文件（-68 行）+ `types/ecs.ts` Resource API（-126 行）+ renderer-module `5 个 getter` + viewport-module `3 个 getter`
  - 净删除：约 -250 行代码
