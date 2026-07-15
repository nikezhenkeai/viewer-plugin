# 测试计划 — REQ-20260427-light-ecs-module

> **REQ-ID**: `REQ-20260427-light-ecs-module`
> **Phase**: 12 TEST_PLAN
> **Agent**: 05-test-agent
> **生成日期**: 2026-04-28
> **输入**: `03_clarify_prd-refined.md` v1.1.0 / `04_design_tech-design.md` v1.2.0 / `05_design_task-breakdown.md` v1.2.0 / `06_impl_log.md` / `changed-files.md` / `.codebuddy/memory/{index.json,evolve/corrections.md}` / `docs/x-flow/completed/*/12_archive_summary.md`
> **范围**: v1.0.0（sky/cloud/ambient/directional） + v1.2.0（HdriModule + PointLightModule） 合并测试

<!-- @changelog -->
| 版本 | 变更说明 | 关联 |
| ---- | ------- | ---- |
| v1.0.0 | 初始测试计划：T2 17 项（v1） + T3 6 项 HDRI + PointLight 视觉确认 + 兜底验证；命中 EVOL-20260427-001/002 / EVOL-20260423-007 等 4 条进化经验，转化为回归用例 | REQ: 20260427-light-ecs-module PHASE: 12-test-plan |
<!-- /@changelog -->

**@author** fancylin

---

## 0. 测试范围

| 维度 | 数值 |
|------|------|
| 变更文件数（新增/修改/删除） | 11 / 10 / 1 |
| 净行数变化 | -352 行（v1） + -270 行（v2）≈ **-622 行** |
| 验收标准数（PRD §4） | 14（AC-1 ~ AC-14）+ 4 增量隐式（HDRI 字段决策 + PointLight 字段决策 + DebugPanel HDR 兜底 + scene-manager v2.5.0 清理） |
| 单元/静态检查用例数 | 9（TC-001 ~ TC-009） |
| 手动回归用例数 | 23+（TC-010 ~ TC-026 = T2 17 项 + TC-027 ~ TC-032 = T3 6 项 + TC-033 兜底） |
| E2E 端到端场景数 | 4（E2E-001 启动链路 / E2E-002 完整 lighting 配置 / E2E-003 部分配置（HDRI 不存在 PointLight 不存在）/ E2E-004 BUG-002 回归（无 lighting 字段）） |

---

## 1. 命中的经验记忆 → 测试点映射

| 记忆 ID | 摘要 | 转化为 |
|---------|------|--------|
| **EVOL-20260427-002** | ECS「字段存在即启用」对装饰性模块（sky/cloud/hdri/point-light）适用，但人物可见性必需模块（ambient/directional）必须永远 register 并保留兜底默认值 | **TC-005** + **E2E-004 兜底回归**（无 lighting 配置 → console 出现 `(fallback: ambient-default, directional-default)` + 人物正常可见） |
| **EVOL-20260427-001** | Vue SFC `<script>` 内 `@changelog` 不能用 markdown 表格 + 裸 `*/` 序列（vite-vue 编译陷阱） | **TC-001** vite dev 启动 0 编译错误（确认 DebugPanel.vue 修订后无回归） |
| **EVOL-20260423-007** | `WebEngine.register/registerAll/bootstrap` 异步链路：必须 `await engine.register(m)` 串行；命名避坑（已用 `launch()` 避开主循环 `start()`） | **TC-002** + **E2E-001 启动链路**：console 输出顺序必须为 priority 严格升序 — `[RendererModule] → [ViewportModule] → [HdriModule(59)] → [LightModule(60)] → [AmbientModule(61)] → [SkyModule(62)] → [DirectionalModule(63)] → [PointLightModule(64)] → [CloudModule(81)]` |
| **EVOL-20260424-003** | 单线程项目禁止 Cargo Cult 多线程 Resource 抽象；共享对象必须走 `Module.state` | **TC-003** grep 验证：light/* 内 0 处 `setResource` / `defineResource` / `(ctx as any).light = ` 等违规 |
| **EVOL-20260423-005** | 模块对外 API 必须 static + 首参 ctx，不缓存 private ctx | **TC-004** grep 验证：HdriModule / SkyModule / CloudModule / AmbientModule / DirectionalModule 内无 `private ctx` 字段；所有 setter 首参均为 `ctx: GameContext` |
| **EVOL-20260423-008** | scene/renderer 实例化下沉到 RendererModule.create；scene-manager 不持有 sky/cloud 实例化职责 | **TC-006** grep 验证：scene-manager.ts 内已无 `new Sky() / new THREE.AmbientLight() / new THREE.DirectionalLight() / new THREE.PointLight() / setupLights()` 等关键字 |
| **CORR-009** | 链式入口由 `start()` 改名为 `launch()`，避免与 `WebEngine.start(): void`（主循环启动）冲突 | **TC-007** grep `engine.launch(` 出现 ≥1 次 + `engine.start(` 仍指向主循环（不是 register 入口） |
| **CORR-010** | `getLightingConfig` 改为幂等加载 + 并发去重 Promise（v1.1.0），避免 LightModule.init 期间多子模块并发触发抛错 | **TC-008** + **E2E-001**：console 不应出现 "config already loading" 类异常；`config-manager.ts` 内含 `inflight` / `cache` 字段 |

---

## 2. 验收标准 → 测试用例追踪表

### 2.1 PRD §4.1 功能验收（AC-1 ~ AC-7）

| AC | 标准 | 单元/静态用例 | E2E 场景 | 后续证据要求 |
|---|------|---|---|---|
| AC-1 | 调用方可通过 `webEngine.use(lightModule).launch()` 显式启用 light 大模块 | TC-007 | E2E-001 | console 启动日志含 `[LightModule]` |
| AC-2 | 配置含 `lighting.sky` 时 SkyModule 自动 register；移除该字段后不 register | TC-009 / TC-018 / TC-019 / TC-020 / TC-021 / TC-022 / TC-023 | E2E-002 / E2E-003 | console `[SkyModule] init` ON / OFF 切换 |
| AC-3 | 配置含 `lighting.cloud` 时 CloudModule 自动 register 且云动画每帧运行 | TC-009 / TC-024 ~ TC-026（含 9 项 slider） | E2E-002 | 云位移可见 + console `[CloudModule] init` |
| AC-4 | 配置含 `lighting.directional` 数组（3 项）时 DirectionalModule 单次 register 创建 3 盏方向光 | TC-009 | E2E-002 / E2E-004 | console `[DirectionalModule] ... 3 lights = [...]` |
| AC-5 | 配置含 `lighting.ambient` 时 AmbientModule register 后 scene 中存在 1 个 AmbientLight | TC-009 / TC-016 / TC-017 | E2E-002 | scene.children 中有 LightGroup → AmbientLight |
| AC-6 | 4 个子模块均通过 `getModule(ctx, lightModule).state.lightGroup` 挂载，scene 直属子节点中只新增 1 个 `LightGroup` | TC-005 + TC-009 | E2E-001 | DOM/scene 检查仅 1 个 `LightGroup` |
| AC-7 | 全部子模块通过 `Module.state` 通道暴露，无任何字段写入 `EngineContext` | TC-003 | — | grep 0 命中 |

### 2.2 PRD §4.2 Breaking 验收（AC-8 ~ AC-11）

| AC | 标准 | 单元/静态用例 | E2E 场景 | 后续证据要求 |
|---|------|---|---|---|
| AC-8 | scene-manager 上 13+ Sky 方法 / 12+ Cloud 方法 / 5+ Light 方法全部删除 | TC-006 | — | grep `setSky / setCloud / setupLights / createDirectionalLight` 在 scene-manager.ts 中 0 命中 |
| AC-9 | scene-manager 上 `cloudGroup / cloudParams / skyMaterial` 等私有字段全部删除 | TC-006 | — | grep 0 命中 |
| AC-10 | scene-manager.ts 行数从 3224 → ≤ 2400（v1.0 验收）；v1.2.0 进一步删 22 项后预期 ≤ 2150 | TC-006 (扩展) | — | `wc -l scene-manager.ts` |
| AC-11 | tick() 主循环不再调用 updateCloudAnimation；云动画由 CloudModule 的 system 驱动 | TC-006 + TC-009 | E2E-002 | grep 0 命中 + 云动画仍可见 |

### 2.3 PRD §4.3 架构验收（AC-12 ~ AC-14）

| AC | 标准 | 单元/静态用例 | E2E 场景 | 后续证据要求 |
|---|------|---|---|---|
| AC-12 | 目录结构与 renderer / viewport 同构 | TC-009 | — | `ls light/{sky,cloud,ambient,directional,hdri,point-light}/*-module.ts` 全部存在 |
| AC-13 | 5 主模块（v1） + 2 增量模块（v2） 均使用 class 实现 + 单例导出 + `async register` | TC-004 | — | grep `export const xxxModule = new XxxModule()` 7 次 |
| AC-14 | 子模块在 register 中通过 `getModule(ctx, lightModule).state.lightGroup` 拿到容器，禁止通过 ctx 直接访问 scene | TC-005 | — | grep `state.scene` 在 light/{sky,cloud,ambient,directional,point-light} 中 0 命中（HdriModule 因要操作 scene.environment 例外，必须走 `getModule(ctx, rendererModule).state.scene`） |

### 2.4 v1.2.0 增量隐式验收

| 隐式 AC | 标准 | 用例 | E2E |
|---|------|---|---|
| AC-Δ1 | `lighting.hdri.url` 存在 → HdriModule register；缺失 → 不 register | TC-027 / TC-033 | E2E-002 / E2E-003 |
| AC-Δ2 | `lighting.points` 数组非空 → PointLightModule register 并创建 N 盏 PointLight | TC-032 | E2E-002 |
| AC-Δ3 | DebugPanel HDR 面板在 HdriModule 未 register 时不抛错（try/catch 包裹 `hasHDRIEnvironment`） | TC-033 | E2E-003 |
| AC-Δ4 | scene-manager v2.5.0 清理 22 项后 0 type error / 0 lint error | TC-006 / TC-008 | E2E-001 |

---

## 3. 单元 / 静态检查用例

### TC-001: vite dev 启动 0 编译错误（EVOL-20260427-001 回归）
- **关联**: EVOL-20260427-001
- **类型**: 静态/E2E 入口
- **前置**: 仓库当前 HEAD（v2 round 2 完成）
- **步骤**:
  1. `cd packages/scene-operator-template/h5 && npm run dev`
  2. 等待 vite 完成首次编译
- **预期**:
  - vite 输出 `ready in <ms>`，无 SFC 编译错误
  - 浏览器打开 `http://localhost:8081/` 后 console 0 红色错误
  - 特别确认 DebugPanel.vue 编译通过（`@changelog` 用缩进列表非 markdown table；无裸 `*/`）
- **证据**: vite dev 启动日志 + 浏览器 console 截图

### TC-002: 启动链路 priority 严格升序（EVOL-20260423-007 回归）
- **关联**: EVOL-20260423-007 / CORR-009
- **类型**: E2E 入口验证
- **步骤**: 启动 dev 后选择「含完整 lighting 配置」的场景（chinese_garden region_replace_spark_npc 系列），观察 console 模块初始化日志
- **预期**: 日志输出顺序为
  ```
  [RendererModule] init done
  [ViewportModule] init done
  [HdriModule] init done                  ← priority 59
  [LightModule] init done (children: ...) ← priority 60
  [AmbientModule] init done               ← priority 61 (永远 register)
  [SkyModule] init done                   ← priority 62 (字段存在)
  [DirectionalModule] init done: N lights ← priority 63 (永远 register)
  [PointLightModule] init done: M lights  ← priority 64 (字段存在)
  [CloudModule] init done                 ← priority 81 (字段存在)
  ```
- **证据**: console 截图

### TC-003: Module.state 唯一通道合规（EVOL-20260424-003）
- **关联**: AC-7 / EVOL-20260424-003
- **类型**: 静态 grep
- **步骤**:
  ```bash
  grep -rE "setResource|defineResource|tryGetResource|getResource\(" packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/
  grep -rE "\(ctx as any\)\.(light|sky|cloud|ambient|directional|hdri|pointLight) ?=" packages/viewer-sdk/src/
  ```
- **预期**: 0 命中

### TC-004: static API + 首参 ctx 合规（EVOL-20260423-005）
- **关联**: AC-13 / EVOL-20260423-005
- **类型**: 静态 grep + 代码审查
- **步骤**:
  - `grep -E "private (ctx|gameContext|engineCtx)" packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/**/*.ts`
  - 抽样 6 个 setter 检查首参签名（HdriModule.setEnvironmentIntensity / SkyModule.setTurbidity / CloudModule.setCount / AmbientModule.setColor / DirectionalModule.setLightIntensity / HdriModule.loadHDRI）
- **预期**: grep 0 命中 + 6/6 抽样首参均为 `ctx: GameContext`

### TC-005: 子模块挂载到 lightGroup（AC-6 / AC-14）
- **关联**: AC-6 / AC-14
- **类型**: 运行时断言（DevTools）
- **步骤**:
  1. 进入完整 lighting 场景
  2. 在浏览器 console 执行：
     ```js
     const sceneManager = window.__sceneManager; // 或通过 Vue devtools 拿到
     const ctx = sceneManager.gameContext ?? sceneManager.ctx;
     const scene = ctx.__modules.get(rendererModule).scene;
     const lightGroups = scene.children.filter(c => c.name === 'LightGroup');
     console.assert(lightGroups.length === 1, 'Only 1 LightGroup expected');
     console.log('LightGroup children:', lightGroups[0].children.map(c => c.name || c.type));
     ```
- **预期**:
  - `lightGroups.length === 1`
  - children 包含 `Sky / DirectionalLight × N / AmbientLight / CloudGroup / PointLight × M`（按配置）
  - 无独立悬挂的 light/sky 节点

### TC-006: scene-manager Breaking 清理彻底（AC-8 ~ AC-11 + AC-Δ4）
- **关联**: AC-8 / AC-9 / AC-10 / AC-11 / AC-Δ4
- **类型**: 静态 grep + 行数统计
- **步骤**:
  ```bash
  cd packages/viewer-sdk/src/infranstructure/viewers/scene-viewer
  # 1. Sky/Cloud/Light 方法
  grep -nE "setSky[A-Z]|setCloud[A-Z]|setupLights|createDirectionalLight|createDefaultDirectionalLights|setupAmbientLight|setupSky|setupCloud" scene-manager.ts
  # 2. HDRI public API（v2 D7 应已删除）
  grep -nE "loadHDRI|loadRGBEHDR|loadUltraHDR|loadFastHDR|loadDebugUltraHDR|removeDebugUltraHDR|setEnvironmentIntensity|setHDRIBackground|setBackgroundBlurriness|setBackgroundIntensity|getHDRIConfig|hasHDRIEnvironment|isHDRIBackgroundEnabled" scene-manager.ts
  # 3. createPointLight / parseColor
  grep -nE "createPointLight|private parseColor" scene-manager.ts
  # 4. 私有字段
  grep -nE "private (cloudGroup|cloudParams|skyMaterial|sun|sky|directionalLights|debugUltraHDRTexture|originalBackground|originalEnvironment) " scene-manager.ts
  # 5. 行数
  wc -l scene-manager.ts
  # 6. tick 不再调 updateCloudAnimation
  grep -n "updateCloudAnimation" scene-manager.ts
  ```
- **预期**:
  - 所有 grep 在「业务实现行」 0 命中（仅说明性注释允许保留）
  - `wc -l` ≤ 2150
  - `updateCloudAnimation` 0 命中

### TC-007: 链式 use().launch() 入口落地（CORR-009）
- **关联**: AC-1 / CORR-009
- **类型**: 静态 grep
- **步骤**:
  ```bash
  grep -rnE "\.use\(.*Module\)" packages/viewer-sdk/src/sdk/index.ts
  grep -rnE "\.launch\(" packages/viewer-sdk/src/sdk/index.ts
  grep -nE "public start\(\): void" packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts
  ```
- **预期**:
  - `use(lightModule)` 出现 ≥ 1 次
  - `launch()` 出现 ≥ 1 次
  - `public start(): void` 仍存在（主循环启动方法，与 launch 互不冲突）

### TC-008: ConfigManager 幂等加载（CORR-010）
- **关联**: CORR-010
- **类型**: 静态代码审查 + E2E console 检查
- **步骤**:
  - 静态：检查 `config-manager.ts` 的 `getLightingConfig` 实现含「inflight Promise 去重」字段（如 `private lightingConfigPromise?: Promise<...>`）
  - E2E：进入场景后 console 不出现 `'config already loading'` 或重复 fetch 同一 lighting URL 的 network 请求
- **预期**: 实现含去重 + 单次 fetch

### TC-009: 5 模块文件结构 + 单例导出（AC-12 / AC-13）
- **关联**: AC-12 / AC-13
- **类型**: 静态 ls + grep
- **步骤**:
  ```bash
  ls packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/
  # 期望：index.ts types.ts color-utils.ts light-module.ts ambient/ directional/ sky/ cloud/ hdri/ point-light/
  
  grep -E "^export const (lightModule|skyModule|cloudModule|ambientModule|directionalModule|hdriModule|pointLightModule) = new " \
    packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/**/*-module.ts
  ```
- **预期**:
  - 6 个目录结构 + 9+ 个核心文件
  - 7 个单例 `export const` 行（5 + 2 增量）

---

## 4. 手动回归用例（T2 — 17 项 v1）

> **背景**: T2 由 RISK-DA008 强制要求；DebugPanel.vue 26 处迁移后必须人工逐项验证 slider 触发链路 + 视觉一致性。

### TC-010 ~ TC-015: Sky 6 项 slider
> 关联 AC-2

| TC | Slider | 触发动作 | 预期效果 |
|---|---|---|---|
| TC-010 | Sky time | 拖动滑块 0 → 24 | sun.position 沿球面运动；天空颜色变化（黎明/正午/黄昏/夜晚）；console 0 error |
| TC-011 | Sky brightness | 0 → 100% | 整体亮度调节，scene 明暗变化连续 |
| TC-012 | Sky exposure | -2 → +2 | tone mapping 曝光调节 |
| TC-013 | Sky contrast | 0 → 100% | 对比度调节 |
| TC-014 | Sky saturation | 0 → 100% | 饱和度调节 |
| TC-015 | Sky atmosphere | 0 → 100% | 大气散射强度调节（rayleigh/turbidity 联动） |

**重点验证**:
- **elevation/azimuth → sun.position 联动**（D-5）：拖动 time slider 后 sun.position 必须实时跟随
- 与 v1 改造前截图 diff，无渲染差异
- console 0 ERROR / 0 警告

### TC-016 ~ TC-017: Ambient 2 项
> 关联 AC-5

| TC | Slider | 触发动作 | 预期效果 |
|---|---|---|---|
| TC-016 | Ambient color | color picker | 环境光颜色实时变化，影响所有 PBR 材质 |
| TC-017 | Ambient intensity | 0 → 2 | 环境光强度调节 |

**注意**: 任务拆分中标注「占位实现，2 项空操作」— 需确认实际改造是否已生效，若 v2 未升级则验证 console 0 error 即可。

### TC-018 ~ TC-026: Cloud 9 项 slider + animate toggle
> 关联 AC-3 / AC-11

| TC | Slider | 预期效果 |
|---|---|---|
| TC-018 | Cloud density | 云粒子密度变化 |
| TC-019 | Cloud coverage | 云覆盖范围变化 |
| TC-020 | Cloud speed | 云移动速度变化（need TC-026 animate=on） |
| TC-021 | Cloud scale | 单朵云大小 |
| TC-022 | Cloud fade | 云边缘渐隐 |
| TC-023 | Cloud color | color picker，云体颜色变化 |
| TC-024 | Cloud wind | 风向变化（速度方向） |
| TC-025 | Cloud height / layer | 云层高度调节 |
| TC-026 | Cloud animate toggle | ON/OFF 切换；ON 时云在每帧 update 中位移；OFF 时云静止 |

**重点验证**:
- **AC-11**: 云动画由 `CloudModule.update(dt, ctx)` 驱动，**不是**由 scene-manager.tick() 调用 `updateCloudAnimation`（grep 已 0 命中）
- **AC-3**: 跑 60 帧后 cloudGroup.children[0].position 应有变化

---

## 5. 手动回归用例（T3 — 6 项 v2 HDRI + PointLight）

> **背景**: T3 由 RISK-DA009（DebugPanel 12 处 HDRI 迁移回归）强制；新增 HdriModule + PointLightModule 后必须人工验证。

### TC-027 ~ TC-032: HDRI 6 项 + PointLight 视觉
> 关联 AC-Δ1 / AC-Δ2 / AC-Δ3 / RISK-DA009

| TC | 测试项 | 触发动作 | 预期效果 |
|---|---|---|---|
| TC-027 | HDRI 自动加载 | 进入有 `lighting.hdri.url` 的场景（chinese_garden 系列） | console 输出 `[HdriModule] init done`；scene.environment 非空；PBR 材质有正确反射 |
| TC-028 | HDRI environmentIntensity slider | 0 → 2 | scene.environment.intensity 变化，物体反射明暗变化 |
| TC-029 | HDRI background toggle | ON/OFF | ON：HDRI 显示为背景天空；OFF：背景恢复为 scene.background 默认色 |
| TC-030 | HDRI backgroundBlurriness slider | 0 → 1 | 背景模糊度连续变化 |
| TC-031 | HDRI backgroundIntensity slider | 0 → 2 | 背景亮度连续变化 |
| TC-032 | PointLight 视觉确认 | 进入有 `lighting.points` 配置的场景 | console 输出 `[PointLightModule] init done: N lights = [name1, name2, ...]`；对应位置场景中可见点光源照射效果 |

**重点验证**:
- DebugPanel HDR 面板 12 个调用点全部走 `HdriModule.xxx(ctx, ...)`，console 0 error
- 每次 slider 变化后立刻反映到 viewport，无 1 秒以上延迟
- 「加载本地 HDR 文件」+「移除 HDR」按钮工作正常（debugTexture / originalBackground / originalEnvironment 字段配合）

### TC-033: 兜底 — 无 lighting.hdri 配置（AC-Δ1 / AC-Δ3 / RISK-DA011）
- **关联**: AC-Δ1 / AC-Δ3 / RISK-DA011
- **步骤**:
  1. 进入**没有** `lighting.hdri` 字段的场景（如简单 demo 场景，或临时构造一个）
  2. 观察 console 与 DebugPanel
- **预期**:
  - console **不出现** `[HdriModule] init done`（HdriModule 未 register）
  - DebugPanel HDR 调节面板**整块隐藏**或显示为禁用态（D6 任务的 try/catch 在 `hasHDRIEnvironment` throw 时返回 false 的兜底）
  - **无任何异常**抛出
  - 场景仍可正常渲染（依赖 ambient + directional 兜底）

---

## 6. 端到端场景（E2E）

### E2E-001: 启动链路完整性（来源：EVOL-20260423-007 + CORR-009 + CORR-010）
- **入口**: `WebEngine.create(canvas).use(rendererModule).use(viewportModule).use(lightModule).launch(config)`
- **链路**:
  ```
  ViewerSDK.init
    → new WebEngine(...)
    → engine.use(rendererModule)  → use(viewportModule) → use(lightModule)（链式累积）
    → engine.launch(config)
        → registerAll([renderer, viewport, light])（按 priority 串行 await）
        → LightModule.init
            → configManager.getLightingConfig()（CORR-010 幂等去重）
            → 永远 register: ambient(61), directional(63)
            → 字段存在则 register: hdri(59 → 实际优先于 light register), sky(62), pointLight(64), cloud(81)
        → registerAll completes
    → engine.start()  ← 主循环（与 launch 不同）
  ```
- **关键断言**:
  1. console 顺序符合 TC-002 期望
  2. 整个启动流程 `await` 链未断裂（无 unhandled promise rejection）
  3. `getLightingConfig` 仅触发 1 次 fetch（CORR-010 单飞机制）
  4. 启动结束后 sceneManager.gameContext.__modules 包含全部 7 模块（按场景配置）
- **风险关注点**: 异步 register 顺序错乱会导致 LightGroup 未挂载就有子模块尝试访问
- **结论判定**: PASS = 全 4 断言成立 / FAIL = 任意 1 项失败

### E2E-002: 完整 lighting 配置场景（来源：PRD §4.1 全部 AC + AC-Δ1/Δ2）
- **入口**: chinese_garden region_replace_spark_npc 系列场景（含 hdri + sky + cloud + ambient + directional + （可选）points）
- **关键断言**:
  1. 全部 AC-1 ~ AC-7 通过
  2. AC-Δ1 / AC-Δ2 通过（HDRI / PointLight register）
  3. Sky 6 项 + Cloud 9 项 + Ambient 2 项 + HDRI 5 项 + PointLight 视觉 1 项 = 23 项手动回归全部 PASS
  4. 60 帧后云在动（AC-3 + AC-11）
  5. 与 v1 改造前截图 diff 无渲染差异
- **结论判定**: 23/23 PASS = E2E PASS；任一 FAIL 标 E2E FAIL

### E2E-003: 部分配置场景 — HDRI 不存在 / PointLight 不存在（来源：AC-Δ1/Δ3 + RISK-DA011）
- **入口**: 临时构造场景配置（删除 `lighting.hdri` 或 `lighting.points`，保留 sky/cloud/ambient/directional）
- **关键断言**:
  1. console **不**出现 `[HdriModule] init done` / `[PointLightModule] init done`
  2. 其他模块正常 register
  3. DebugPanel HDR 面板隐藏 / PointLight 区块隐藏 — 无 throw
  4. 场景渲染仍正常
- **结论判定**: PASS = 4 断言全成立

### E2E-004: BUG-002 回归 — 无 lighting 字段最简场景（来源：EVOL-20260427-002 强制）
> ⚠️ **本场景是 EVOL-20260427-002 沉淀的核心回归用例，必须执行**
- **入口**: 临时构造或选择**完全没有** `lighting` 字段的场景配置（极简 demo / single-scene）
- **关键断言**:
  1. console 输出 `[LightModule] ... (fallback: ambient-default, directional-default)`
  2. console 输出 `[DirectionalModule] ... 3 lights = [__default_key, __default_fill, __default_back] (using DEFAULT_DIRECTIONAL_CONFIGS fallback)`
  3. console 输出 `[AmbientModule] init done` 且 ambient.intensity > 0
  4. **场景中人物模型可见**（PBR 材质受 ambient + directional 照亮，**不是全黑**）
  5. 不会出现 `[HdriModule] / [SkyModule] / [CloudModule] / [PointLightModule]` 任一日志
- **风险关注点**: 此场景验证「字段存在即启用」语义对必需模块的兜底机制（EVOL-20260427-002 已修复）
- **结论判定**: PASS = 5 断言全成立 / FAIL = 人物全黑视为 🔴 阻断级回归

---

## 7. 验收追踪汇总表

| 验收项 | 对应单元/静态 TC | 对应手动回归 TC | 对应 E2E | 后续证据要求 |
|---|---|---|---|---|
| **AC-1** webEngine.use 显式启用 | TC-007 | — | E2E-001 | console `[LightModule]` 出现且仅在调用 use 后 |
| **AC-2** sky 字段存在性 | TC-009 | TC-010 ~ TC-015 | E2E-002 / E2E-003 | console `[SkyModule]` ON/OFF 切换 |
| **AC-3** cloud 自动 register + 每帧动画 | TC-009 | TC-018 ~ TC-026 | E2E-002 | cloudGroup.position 60 帧后变化 |
| **AC-4** directional 单次 register 多盏 | TC-009 | — | E2E-002 / E2E-004 | `lights.size === N` |
| **AC-5** ambient register | TC-009 | TC-016 / TC-017 | E2E-002 / E2E-004 | scene 子节点检查 |
| **AC-6** 仅 1 个 LightGroup | TC-005 / TC-009 | — | E2E-001 | DevTools 断言 |
| **AC-7** Module.state 唯一通道 | TC-003 | — | — | grep 0 命中 |
| **AC-8** 13+/12+/5+ 方法删除 | TC-006 | — | — | grep 0 命中 |
| **AC-9** 私有字段删除 | TC-006 | — | — | grep 0 命中 |
| **AC-10** scene-manager 行数 ≤ 2150 | TC-006 | — | — | wc -l |
| **AC-11** tick 不再调 updateCloudAnimation | TC-006 | TC-026 | E2E-002 | grep + 视觉 |
| **AC-12** 目录结构同构 | TC-009 | — | — | ls 命令 |
| **AC-13** class + 单例 + async register | TC-004 / TC-009 | — | — | grep 7 个 export const |
| **AC-14** 子模块走 lightGroup（不直接 scene） | TC-005 | — | — | grep `state.scene` 在 light/{除 hdri 外} 0 命中 |
| **AC-Δ1** HDRI 字段决策 | TC-009 | TC-027 / TC-033 | E2E-002 / E2E-003 | console 出现/不出现 `[HdriModule]` |
| **AC-Δ2** PointLight 字段决策 | TC-009 | TC-032 | E2E-002 / E2E-003 | console 出现 N 盏 |
| **AC-Δ3** DebugPanel HDR 兜底 | — | TC-033 | E2E-003 | DebugPanel 无 throw |
| **AC-Δ4** scene-manager v2.5.0 0 type/lint err | TC-006 / TC-008 | — | E2E-001 | tsc + lint 输出 |
| **EVOL-20260427-002 回归（BUG-002）** | — | — | **E2E-004** | console fallback 日志 + 人物可见 |
| **EVOL-20260427-001 回归（SFC 编译）** | TC-001 | — | E2E-001 | vite dev 0 编译错误 |
| **EVOL-20260423-007 回归（异步链）** | TC-002 | — | E2E-001 | 启动顺序日志 |
| **CORR-009 回归（launch 命名）** | TC-007 | — | E2E-001 | grep `engine.launch(` |
| **CORR-010 回归（config 幂等）** | TC-008 | — | E2E-001 | network 单次 fetch |

---

## 8. 通用质量检查项

| 检查项 | 执行方式 | 阈值 |
|---|---|---|
| TypeScript 编译 | `cd packages/viewer-sdk && npx tsc --noEmit -p tsconfig.json` | 0 type error（44 个 TS6133 unused 为预存，可忽略） |
| ESLint（业务代码） | `cd packages/viewer-sdk && npx eslint src/infranstructure/viewers/scene-viewer/light/ src/infranstructure/viewers/scene-viewer/scene-manager.ts` | 0 ERROR |
| Prettier | `npx prettier --check packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/` | 全绿 |
| `@changelog` 合规 | grep `@changelog` 在所有 light/* + 修改文件 | 全部到位（v2 round 2 已自检通过） |
| vite dev 启动 | `cd packages/scene-operator-template/h5 && npm run dev` | `ready in <ms>` 无编译错误 |
| 浏览器 console 错误 | preview_url 打开 + 进入场景 | 0 红色错误（黄色警告允许评估） |

---

## 9. 缺陷判定与回退预案

| 严重度 | 触发条件 | 处置 |
|---|---|---|
| 🔴 **阻断** | E2E-004 失败（人物全黑回归 BUG-002） / vite dev 编译失败 / tsc type error / 任一 AC-1 ~ AC-14 失败 | 回退到 Phase 10 IMPL_CODE 修复 |
| 🟡 **严重** | T2/T3 中 1~3 项视觉不一致 / DebugPanel slider 部分失效 / 启动顺序错乱（priority 不对） | 用户决策（修复 / 接受 / 跳过） |
| 🟢 **轻微** | console 黄色警告 / 性能微回退（< 5%） | 记录到 `11_test_defects.md` 留待下轮 |

---

## 10. 执行流程预览（Phase 13 TEST_EXECUTE 时）

```
Step 1: 静态检查（自动化）
   - TC-001 vite dev 启动
   - TC-003 / TC-004 / TC-006 / TC-007 / TC-008 / TC-009 grep 系列
   - 编译 / lint / prettier
   ↓
Step 2: 启动 dev server + preview_url
   - TC-002 启动链路 console 检查
   - E2E-001 验证
   ↓
Step 3: 进入完整 lighting 场景
   - TC-005 LightGroup DevTools 断言
   - TC-010 ~ TC-026 (T2 v1 17 项手动)
   - TC-027 ~ TC-032 (T3 v2 6 项手动)
   - E2E-002 综合
   ↓
Step 4: 进入部分配置场景（无 hdri / 无 points）
   - TC-033 兜底
   - E2E-003 验证
   ↓
Step 5: 进入无 lighting 场景
   - E2E-004 BUG-002 回归（关键！）
   ↓
Step 6: 汇总 09_test_report.md
```

---

## 11. 完成条件 Checklist

- [x] PRD §4 全部 14 AC + 4 增量隐式 AC 已建立测试追踪
- [x] T2 17 项 + T3 6 项 + 兜底 1 项 = 24 项手动回归用例已设计
- [x] 9 项单元/静态用例覆盖架构合规与 grep 验证
- [x] 4 个 E2E 场景覆盖启动链路 / 完整配置 / 部分配置 / BUG-002 兜底
- [x] 8 条经验记忆全部映射到测试点（EVOL-20260427-001/002 / EVOL-20260423-005/007/008 / EVOL-20260424-003 / CORR-009/010）
- [x] 缺陷判定与回退预案明确
- [ ] **HALT**：等待用户 ACK 进入 Phase 13 TEST_EXECUTE（实际启动 vite dev 执行 23 项手动回归）

---

**Phase 12 TEST_PLAN 完成 — 测试计划已就绪，等待用户确认进入 Phase 13。**
