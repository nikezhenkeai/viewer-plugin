# 任务拆分 — Light ECS 模块化（含 sky/cloud/ambient/directional 子模块）

> **REQ-ID**: `REQ-20260427-light-ecs-module`
> **Phase**: 08 DESIGN_TASK_SPLIT
> **Agent**: 03-design-agent
> **拆分日期**: 2026-04-27
> **输入**: `04_design_tech-design.md` v1.1.0 + `risks.json`（DA001/DA002 用户决策已锁定）
> **输出物**: 本文件（任务清单）
> **端类型**: 单端（viewer-sdk TypeScript + 调试工具 Vue3）→ 仅输出 Frontend 分组

<!-- @changelog -->
| 版本 | 变更说明 | 关联 |
| ---- | ------- | ---- |
| v1.0.0 | 初始任务拆分：4 架构任务 + 12 业务任务（含 DebugPanel 26 处迁移） | REQ: 20260427-light-ecs-module PHASE: 08-design-task-split |
| v1.1.0 | Phase 09 IMPL_ARCHITECT 完成：A1~A4 架构骨架全部 DONE；登记 CORR-009（链式入口改名 launch() 避免与 start() 主循环冲突） | REQ: 20260427-light-ecs-module PHASE: 09-impl-architect-backend |
| v1.2.0 | DEC-20260427-001 范围扩展：追加 B8 (HdriModule 实现, ~250 行) + B9 (PointLightModule 实现, ~60 行) + D6 (DebugPanel 12 处 HDRI 二次迁移) + D7 (scene-manager 清理 22 项：setupLights+12 public+4 loader+1 createPointLight+3 字段+loadScene 调用点) + T3 (HDRI 6 项手动回归) | REQ: 20260427-light-ecs-module PHASE: 08-design-task-split-v2 SCOPE: DEC-20260427-001 |
<!-- /@changelog -->

**@author** fancylin

---

## 0. 风险前置条件检查（v2.6）

| 检查项 | 结果 |
|-------|------|
| risks.json 中 `severity=high` 且 `discussionStatus != closed` | ✅ 0 项（DA001 已 resolved） |
| risks.json 中 `needsUserDecision=true` 且 `discussionStatus IN [pending,in_progress]` | ✅ 0 项（DA002 已 resolved） |
| risks.json 中 `strategy IN [pending,transfer]` 且未 closed | ✅ 0 项 |

**结论**：✅ 所有阻塞风险已闭环，进入任务拆分。

---

## 1. 任务总览

| 类别 | 任务数 | 复杂度合计 | 关联 ADR / 风险 |
|------|-------|-----------|---------------|
| **架构任务**（Phase 09 IMPL_ARCHITECT） | 4 | 8 | ADR-1 / ADR-5 |
| **业务任务 — 主流程**（Phase 10 IMPL_CODE） | 7 | 21 | ADR-2/3/4 |
| **业务任务 — Breaking 迁移**（Phase 10） | 3 | 8 | ADR-6 / ADR-7 / RISK-DA008 |
| **业务任务 — 测试 & 回归**（Phase 10） | 2 | 5 | RISK-DA008 |
| **总计** | **16** | **42** | — |

复杂度评估：1=极小（< 30 行）/ 2=小（30~150 行）/ 3=中（150~400 行）/ 5=大（400~800 行）/ 8=超大

---

## 2. 架构任务（Phase 09: IMPL_ARCHITECT）

> **执行顺序**：A1 → A2 → A3 → A4（A1 是其他全部任务的前置）

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 技术栈 | 状态 |
|---|------|-------|-------|---------|-------|------|
| **A1** | 在 `types/ecs.ts` 新增 `assertModuleRegistered<T>(ctx, moduleDef, configPath)` 工具函数（ADR-1）| P0 | 1 | `types/ecs.ts` | TypeScript | ✅ DONE |
| **A2** | 在 `types/gs.ts` 调整 SkyConfig：增 `sun?: { color?, intensity?, position? 忽略 }`，**删除 `enabled?`**（ADR-7）；CloudConfig 删 `enabled?`（D-6） | P0 | 1 | `types/gs.ts` | TypeScript | ✅ DONE（同步修正 scene-manager.ts 4 处 `.enabled` 访问点为字段存在性判断，消除编译污染） |
| **A3** | 新增 `light/` 目录 5 个文件骨架（`index.ts` / `light-module.ts` / `types.ts` / `sky/sky-module.ts` / `cloud/cloud-module.ts` / `ambient/ambient-module.ts` / `directional/directional-module.ts`）— **仅 class 骨架 + IEngineModule 接口实现（空函数体），不含业务逻辑** | P0 | 3 | `light/**` | TypeScript | ✅ DONE（8 文件：index + types + light-module + ambient + directional + sky/sky-module + sky/sky-uniforms + cloud/cloud-module + cloud/cloud-texture，共 9 新文件） |
| **A4** | 改造 `WebEngine`：新增 `use(module): this` + `start(config)` 链式 API（ADR-5）；保留 `bootstrap()` thin proxy 兼容路径（RISK-DA005） | P0 | 3 | `scene-manager.ts`（WebEngine 入口） | TypeScript | ✅ DONE — **CORR-009**：链式入口从 `start()` 改名为 `launch()`，避免与现有 `start(): void`（主循环启动）命名冲突；`launch()` = bootstrap+register，不启动主循环 |

---

## 3. 业务任务（Phase 10: IMPL_CODE）

### 3.1 前端任务 — 主流程实现（Frontend / TypeScript）

> **执行顺序**：B1 → B2/B3/B4/B5 并行（4 子模块独立）→ B6（lightModule.init register 子模块）→ B7（demo 配置调整）

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|-------|-------|---------|------|------|
| **B1** | **LightModule 主模块实现**：`light/light-module.ts` 完整实现 `create`（new lightGroup）+ `init`（挂载 lightGroup → scene + register 4 子模块占位 await，4 子模块未完成时空跳）+ `dispose` | P0 | 2 | `light/light-module.ts` | A1, A3 | pending |
| **B2** | **AmbientModule 实现**：`light/ambient/ambient-module.ts` create 内 `new THREE.AmbientLight(parseColor, intensity)` 挂载到 lightGroup；2 个静态 API：setColor / setIntensity；`assertModuleRegistered` 接入（ADR-2） | P0 | 2 | `light/ambient/ambient-module.ts` | A1, A3, B1 | pending |
| **B3** | **DirectionalModule 实现**：`light/directional/directional-module.ts` 内 `Map<name, DirectionalLight>` 管理；7 个静态 API；name 重复 console.warn 后者覆盖（D-7）；`init` 内按 `lighting.directional[]` 批量创建 | P0 | 3 | `light/directional/directional-module.ts` | A1, A3, B1 | pending |
| **B4** | **SkyModule 实现**：`light/sky/sky-module.ts` create 内 `new Sky() + sun: DirectionalLight`（D-5 默认值）；`light/sky/sky-uniforms.ts` 实现 `recomputeSunPosition`（球→笛卡尔，ADR-4 按需重算，**不实现 update**）；10 个静态 API；setElevation/setAzimuth 内同步重算 sun.position；`assertModuleRegistered` 接入 | P0 | 5 | `light/sky/**` | A1, A3, B1 | pending |
| **B5** | **CloudModule 实现**：`light/cloud/cloud-module.ts` create 内 `cloudGroup + cloudParams (Required<Omit<CloudConfig,'enabled'>>)`；`light/cloud/cloud-texture.ts` 移植原 `generateCloudTexture`（Canvas 纹理）；11 个静态 API；**实现 update（每帧）** 吸收原 `updateCloudAnimation` 全部位移/边界回绕逻辑；`assertModuleRegistered` 接入 | P0 | 5 | `light/cloud/**` | A1, A3, B1 | pending |
| **B6** | **LightModule.init 完成 4 子模块按需 register**：按 `lighting.{ambient/sky/directional/cloud}` 字段存在性 `await engine.register(子模块)`（CORR-007 异步链）；priority 60→61→62→63→81 顺序 | P0 | 1 | `light/light-module.ts` | B2, B3, B4, B5 | pending |
| **B7** | **WebEngine 入口调用方迁移**：业务侧 `WebEngine.create(canvas).use(rendererModule).use(viewportModule).use(lightModule).start(config)` 链式注册落地；现有 `bootstrap()` 内部走 `use().start()`（兼容） | P0 | 2 | `scene-manager.ts` 入口 / `index.ts` | A4, B6 | pending |

### 3.2 前端任务 — Breaking 删除 & 调用方迁移（Frontend / TypeScript + Vue3）

> **执行顺序**：D1 → D2/D3 并行（D2/D3 互不依赖）

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|-------|-------|---------|------|------|
| **D1** | **scene-manager.ts Breaking 清理**（ADR-6 用户决策 B）— 彻底删除（不保留 thin proxy）：<br/>- Sky 8 方法：`setSkyTurbidity` / `setSkyRayleigh` / `setSkyMieCoefficient` / `setSkyMieDirectionalG` / `setSkyElevation` / `setSkyAzimuth` / `setSkyParams` / `getSkyParams`<br/>- Cloud 11 方法：`setCloudCount/Height/HeightVariation/Spread/Opacity/Scale/Color/Speed/Animate/Params/getCloudParams`<br/>- Ambient/Directional：`setupLights` / `createDirectionalLight` 等核心方法（PRD §6.1 AC-8）<br/>- 删除关联私有字段 8+ 个（sky/cloud/ambientLight/directionalLights 等） | P0 | 3 | `scene-manager.ts` | B7 | pending |
| **D2** | **DebugPanel.vue 26 处调用迁移**（ADR-6 用户决策 B 同步改造 / RISK-DA008）：<br/>- 顶部新增 `const ctx = computed(() => props.sceneManager.gameContext)`（或 props 直接透传 gameContext）<br/>- Sky 6 项：替换 `props.sceneManager.setSkyXxx(v)` → `SkyModule.setXxx(ctx.value, v)`<br/>- Cloud 9 项：替换 `props.sceneManager.setCloudXxx(v)` → `CloudModule.setXxx(ctx.value, v)`<br/>- Ambient 2 项：替换为 `AmbientModule.setColor/setIntensity`<br/>- 验证 Vue 响应式 + ctx getter 正确触发（assertModuleRegistered 不抛错） | P0 | 3 | `DebugPanel.vue` | D1 | pending |
| **D3** | **删除 CloudAnimationModuleAdapter**（ADR-3）：<br/>- 删除 `adapters/cloud-animation-module-adapter.ts` 整个文件<br/>- 修改 `adapters/index.ts` 移除该导出<br/>- grep 验证无残留引用 | P0 | 1 | `adapters/**` | B5 | pending |
| **D4** | **demo JSON 配置同步**（D-6 + ADR-7）：<br/>- 3 个 demo 配置文件删除 `lighting.cloud.enabled: true` 行<br/>- grep 确认无 `lighting.sky.enabled` 实际写法（已确认为 0）<br/>- 验证 demo 启动后 cloud / sky 仍正确 register | P1 | 1 | `demo/configs/*.json` | A2, B6 | pending |

### 3.3 前端任务 — 测试 & 回归（Frontend）

> **执行顺序**：T1 与 D2 协同 / T2 在全部 D 任务完成后

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|-------|-------|---------|------|------|
| **T1** | **5 模块单元测试**（Phase 11 自检 / Phase 12 测试用例）：<br/>- 每模块 register 后 `getModule(ctx, xxxModule)` 取 state 验证非空<br/>- LightModule.init 后 4 子模块全部 register（按字段存在性）<br/>- DirectionalModule name 重复后者覆盖 console.warn 触发<br/>- assertModuleRegistered 未 register 调用 throw | P1 | 2 | `light/**/*.test.ts` | B6 | pending |
| **T2** | **DebugPanel 17 项手动回归**（RISK-DA008 强制）：<br/>- Sky 6 项 slider 全量触发 + 视觉一致性对比（重点 elevation/azimuth → sun position）<br/>- Cloud 9 项 slider + animate toggle 触发 + 云移动正常<br/>- Ambient 2 项 color/intensity 触发<br/>- 与 Breaking 改造前截图 diff，确认无渲染差异 | P0 | 3 | 手动测试 | D2 | pending |

---

## 4. 任务依赖图

```
       A1 (assertModuleRegistered)
       │
       ├──> A2 (gs.ts: 删 enabled?)
       │
       ├──> A3 (light/ 骨架)
       │     │
       │     └──> B1 (LightModule)
       │           ├──> B2 (Ambient)
       │           ├──> B3 (Directional)
       │           ├──> B4 (Sky)
       │           ├──> B5 (Cloud) ──> D3 (删 CloudAdapter)
       │           │
       │           └──> B6 (Light.init register 子模块)
       │                 │
       │                 └──> B7 (WebEngine use().start() 迁移)
       │                       │
       │                       └──> D1 (scene-manager Breaking 清理)
       │                             │
       │                             └──> D2 (DebugPanel 26 处迁移) ──> T2 (回归)
       │
       └──> A4 (WebEngine.use/start API)  ──┐
                                              │
                                              └──> B7 (合流)

A2 ──> D4 (demo JSON)
B6 ──> T1 (单测)
```

**关键路径**：A1 → A3 → B1 → B2/3/4/5 → B6 → B7 → D1 → D2 → T2  
**预估串行复杂度**：1+3+2+5+1+2+3+3+3 = **23**（约 8~12 工时）  
**并行可优化**：B2/B3/B4/B5 4 子模块可由 4 人并行 → 关键路径降至 **18**

---

## 5. 用户决策记录引用

| RISK-ID | 用户决策 | 影响任务 |
|---------|---------|---------|
| **RISK-DA001** (DA-3) | **B 立即 Breaking 删除** | D1 / D2（新增 26 处 DebugPanel 迁移工作量） |
| **RISK-DA002** (DA-4) | **A 同步删除 SkyConfig.enabled** | A2（types/gs.ts SkyConfig 删 `enabled?`） |

---

## 6. 待 ADR 确认项（Phase 09 前补齐）

- [x] ADR-1：assertModuleRegistered 落 `types/ecs.ts`（建议方案，无用户反馈，默认采纳）
- [x] ADR-4：sun 按需重算（建议方案，无用户反馈，默认采纳）
- [x] ADR-6：Breaking 立即删除（**用户决策 B 已锁定**）
- [x] ADR-7：删 SkyConfig.enabled（**用户决策 A 已锁定**）
- [x] ADR-2 / ADR-3 / ADR-5：Phase 07 已锁定

---

## 7. Phase 09 前置条件 Checklist

- [x] 任务清单 16 项已生成
- [x] 架构 / 业务任务已区分（4 + 12）
- [x] 用户决策已嵌入任务（D1/D2/A2 三条 Breaking 任务）
- [x] 依赖关系图已绘制（关键路径 = 23 复杂度）
- [x] 风险 RISK-DA008 在 T2 任务中明确接管
- [x] 单端（Frontend）分组明确，无需多端协同
- [ ] **HALT**：等待用户对任务清单 ACK 后进入 Phase 09 IMPL_ARCHITECT

---

**Phase 08 完成 — 任务清单已就绪，等待用户确认进入 Phase 09。**

---

# v1.2.0 增量任务拆分（DEC-20260427-001 范围扩展）

> **背景**: 用户在 Phase 11 ACK 后提出「setupLights 合并到 LightModule」；Phase 07 v1.2.0 已定稿 HdriModule + PointLightModule 设计。  
> **输入**: `04_design_tech-design.md` v1.2.0 §8~§13  
> **增量任务数**: 5 个（B8 + B9 + D6 + D7 + T3）  
> **预估总复杂度**: 3 + 1 + 3 + 3 + 2 = **12**

---

## v2-1. 增量任务清单

### v2-1.1 业务任务 — 主流程实现

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|-------|-------|---------|------|------|
| **B8** | **HdriModule 实现**（tech-design §8）：`light/hdri/hdri-module.ts` 全量实现：<br/>- state: `{ environment, debugTexture, originalBackground, originalEnvironment }`<br/>- priority=59；create 返回空 state；init 按 `lighting.hdri?.url` 决策调 `static loadHDRI(ctx, config)`<br/>- 12 个静态 API（loadHDRI / loadDebugUltraHDR / removeDebugUltraHDR / setEnvironmentIntensity / getEnvironmentIntensity / setHDRIBackground / isHDRIBackgroundEnabled / setBackgroundBlurriness / getBackgroundBlurriness / setBackgroundIntensity / getBackgroundIntensity / getHDRIConfig / hasHDRIEnvironment）<br/>- 3 个 private loader (loadRGBEHDR / loadUltraHDR / loadFastHDR) 改造为 `Promise<Texture>` 返回形式<br/>- `assertModuleRegistered` 接入所有 static API<br/>- cleanup: 清理 scene.environment / scene.background + dispose textures | P0 | 3 | `light/hdri/**` | A1, B1, B6 | pending |
| **B9** | **PointLightModule 实现**（tech-design §9）：`light/point-light/point-light-module.ts`：<br/>- state: `{ lights: Map<string, PointLight> }`<br/>- priority=64；create 返回空 Map；init 按 `lighting.points[]` 批量创建并挂 `lightGroup`<br/>- 使用独立纯函数 `createPointLight(config)`（从 scene-manager 迁出）<br/>- 复用 `light/color-utils.ts` 的 `parseColor`<br/>- name 冲突 D-7 后者覆盖 + console.warn<br/>- **无 static API**（ADR-9 YAGNI）<br/>- cleanup: 从 lightGroup 移除所有 point lights | P0 | 1 | `light/point-light/**` | A1, B1, B6 | pending |

### v2-1.2 业务任务 — 清理 & 迁移

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|-------|-------|---------|------|------|
| **B10** | **LightModule.init 追加 HDRI / PointLight register**：在 v1.1.0 后追加 2 行：<br/>```ts<br/>if (lighting?.hdri) { await engine.register(hdriModule); }<br/>if (lighting?.points && lighting.points.length > 0) { await engine.register(pointLightModule); }<br/>```<br/>- `light/index.ts` barrel 追加 HdriModule / PointLightModule 导出<br/>- `light/types.ts` 追加 HdriState / PointLightState 类型<br/>- @changelog 升级 LightModule v1.2.0 | P0 | 1 | `light/light-module.ts` / `light/index.ts` / `light/types.ts` | B8, B9 | pending |
| **D6** | **DebugPanel.vue 12 处 HDRI 调用迁移**（tech-design §10 / RISK-DA009）：<br/>- 顶部 import 追加：`import { HdriModule } from '@wfun/viewer-sdk'`<br/>- 12 处替换（从 `props.sceneManager.xxx()` → `HdriModule.xxx(props.sceneManager.ctx, ...)`）：精确行号见 §10.1<br/>- `hasHDRIEnvironment` 容错：用 try/catch 包裹，HdriModule 未 register 时返回 false（隐藏 HDR 面板区块 — RISK-DA011 缓解）<br/>- @changelog 升级 DebugPanel v1.2.0（避开 SFC 编译陷阱：EVOL-20260427-001） | P0 | 3 | `DebugPanel.vue` | B8 | pending |
| **D7** | **scene-manager.ts 彻底清理**（tech-design §8~§9 + DA-9）：删除以下 22 项：<br/>- `setupLights()` 方法 (1)<br/>- `loadScene()` 中对 `this.setupLights()` 的调用行 (1)<br/>- private loader 方法：`loadHDRI` / `loadRGBEHDR` / `loadUltraHDR` / `loadFastHDR` (4)<br/>- public API 方法：`loadDebugUltraHDR` / `removeDebugUltraHDR` / `setEnvironmentIntensity` / `getEnvironmentIntensity` / `setHDRIBackground` / `isHDRIBackgroundEnabled` / `setBackgroundBlurriness` / `getBackgroundBlurriness` / `setBackgroundIntensity` / `getBackgroundIntensity` / `getHDRIConfig` / `hasHDRIEnvironment` (12)<br/>- PointLight: `createPointLight` (1)<br/>- 字段：`debugUltraHDRTexture` / `originalBackground` / `originalEnvironment` (3)<br/>- import 清理：`HDRIConfig / PointLightConfig` 不再需要则删除（保留给 types 下游即可）<br/>- `parseColor` 私有方法：grep 确认 scene-manager 内无其他调用，删除<br/>- @changelog 升级 scene-manager v2.5.0 | P0 | 3 | `scene-manager.ts` | D6 | pending |

### v2-1.3 业务任务 — 测试 & 回归

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|-------|-------|---------|------|------|
| **T3** | **HDRI + PointLight 手动回归**（RISK-DA009 强制）：<br/>- **HDRI 6 项**：intensity slider / background toggle / blurriness slider / bg intensity slider / 「加载 HDR 文件」按钮 / 「移除 HDR」按钮；每项触发后 console 0 error + 视觉变化正确<br/>- **PointLight 视觉确认**：有 `lighting.points` 配置的场景进入后 console `[PointLightModule] init done: N lights` 输出 + 对应位置可见光源<br/>- **兜底验证**：无 `lighting.hdri` 配置的场景进入后 DebugPanel HDR 面板整块隐藏 + 无异常<br/>- 与 Phase 11 BUG-002 修复状态对比，人物光照持续正常 | P0 | 2 | 手动测试 | D6, D7 | pending |

---

## v2-2. 增量任务依赖图

```
（复用 v1.0.0 图的 A1/A3/B1/B6 基础）
       B1 (LightModule 主) — 已 DONE
       │
       ├──> B8 (HdriModule 实现)  ──┐
       │                              │
       ├──> B9 (PointLightModule)  ──┤
       │                              │
       │                              v
       B6 (Light.init 已 register 4 子模块) — 已 DONE
                                      │
                                      └──> B10 (LightModule v1.2.0 追加 2 子模块 register)
                                            │
                                            ├──> D6 (DebugPanel 12 处 HDRI 迁移)
                                            │     │
                                            │     └──> D7 (scene-manager 清理 22 项)
                                            │            │
                                            │            └──> T3 (手动回归)
                                            │
                                            └─(与 D6 无依赖关系，可与 D6 并行开工，但必须在 D7 之前完成)
```

**关键路径**：B8 → B10 → D6 → D7 → T3  
**预估串行复杂度**：3 + 1 + 3 + 3 + 2 = **12**  
**并行可优化**：B9（1 复杂度，无 static API）可与 B8 并行；关键路径 **10**

---

## v2-3. Phase 09/10/11 执行路径预告

### Phase 09 IMPL_ARCHITECT (v2)
- **无需二次 IMPL_ARCHITECT**：v1.2.0 未引入新的架构原语（不新增 assertModuleRegistered 类工具；类型 HDRIConfig / PointLightConfig 已存在）
- 直接进入 Phase 10 IMPL_CODE

### Phase 10 IMPL_CODE (v2)
- 执行顺序：B8 & B9（并行）→ B10 → D6 → D7
- 预估时长：8~12 工时
- 需新建 2 目录：`light/hdri/` + `light/point-light/`

### Phase 11 IMPL_SELF_CHECK (v2)
- @changelog 自检：B8/B9/B10/D6/D7 五个改动点全部写入
- Lint 自检：business code 0 ERROR
- 前端运行验证：vite dev @ 8081 + 进入场景 console 检查 `[HdriModule] init done` + `[PointLightModule] init done: N lights` + 人物光照正常
- 进化经验捕获（如发生）

### Phase 12 IMPL_TEST/VERIFY (v2)
- T2（v1）+ T3（v2）合并执行：Sky 6 + Cloud 9 + Ambient 2 + HDRI 6 + PointLight 视觉 = **共 23+ 项回归**

---

## v2-4. 文件影响预估

### 新增文件（4 个）
1. `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/hdri/hdri-module.ts` (~250 行)
2. `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/point-light/point-light-module.ts` (~60 行)
3. `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/hdri/index.ts` (可选 barrel)
4. `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/point-light/index.ts` (可选 barrel)

### 修改文件（5 个）
1. `light/light-module.ts` — v1.2.0（追加 2 子模块 register + @changelog）
2. `light/types.ts` — 追加 HdriState / PointLightState 类型
3. `light/index.ts` — barrel 追加 2 新模块导出
4. `scene-manager.ts` — v2.5.0（删除 22 项，预估 -280 行）
5. `DebugPanel.vue` — v1.2.0（12 处 HDRI 调用迁移 + try/catch 容错）

### 删除文件
无。

### 总体代码净变化预估
- 新增：~310 行（B8+B9）
- 删除：~280 行（D7）
- DebugPanel 改造：±0 行（替换而非新增）
- **净 +30 行**（新增 2 子模块带来少量模板代码开销）

---

## v2-5. 风险引用

| RISK-ID | 状态 | 影响任务 |
|---------|------|---------|
| **RISK-DA009** (DebugPanel 12 处迁移回归) | open | D6 / T3 |
| **RISK-DA010** (debugUltraHDRTexture 归属) | mitigated | B8（§8.3 定案） |
| **RISK-DA011** (HDRI 是否永远 register) | mitigated | B10（字段存在即 register） + D6（未 register 时隐藏面板） |
| **RISK-DA012** (loadHDRI 分派逻辑) | mitigated | B8（沿用原结构） |

---

## v2-6. Phase 09 (v2) 前置条件 Checklist

- [x] 任务清单 v1.2.0 增量 5 项（B8/B9/B10/D6/D7/T3）已生成
- [x] tech-design v1.2.0 已定稿
- [x] risks.json RISK-DA009~DA012 已追加
- [x] 依赖图绘制（关键路径 = 12 复杂度）
- [x] DA-5~DA-10 自主决策（基于进化记忆+YAGNI+BUG-002 经验）
- [ ] **HALT**：等待用户对增量任务清单 ACK 后直接进入 Phase 10 IMPL_CODE（跳过 Phase 09，v1.2.0 无新架构原语）

---

**Phase 08 v1.2.0 — 增量任务清单已就绪，等待用户确认进入 Phase 10 (v2)。**
