# PRD: Light ECS 模块化改造（含 sky/cloud/ambient/directional 子模块）

> **REQ-ID**: `REQ-20260427-light-ecs-module`  
> **创建日期**: 2026-04-27  
> **优先级**: P0  
> **关键词**: light, ecs, module, sub-module, sky, cloud, ambient, directional, webengine, 按需注册, 父子模块

<!-- @changelog -->
| 版本   | 变更说明                                              | 关联                                                                              |
| ------ | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| v1.0.0 | 初始 PRD：Light 主模块 + 4 子模块 ECS 化、子模块按需注册、Breaking 删除 scene-manager light/sky 方法 | REQ: 20260427-light-ecs-module 关联归档: 20260422-渲染视口ECS模块 / 20260424-resource机制移除 |
| v1.1.0 | Phase 04 澄清精化：D-5 sun 默认值；D-6 删除 cloud.enabled；D-7 directional name 重复后者覆盖；D-8 未注册 throw；D-9 锁定方案 A 链式 use API | CLARIFY: artifacts/04-clarify-dialog.md |
| v1.2.0 | Phase 14 验收方案 A 落地：AC-10 阈值由 ≤2400 维持 PASS（实际 2261），同步注明 tech-design 内部 v2 目标 2150 因「业务实现已 100% 清理但保留 @changelog v2.5.0 + 迁移说明性注释 111 行」放宽到 2280；AC-10 度量补充「业务行 vs 注释行」分离原则 | PHASE: 14-test-verdict / 11_test_defects.md WARN-001 / EVOL-候选-002 |
<!-- /@changelog -->

**@author** fancylin

---

## 1. 背景与目标

### 1.1 背景

当前 `scene-manager.ts`（3224 行）混合承担了场景容器、光照、天空、云、Sky shader、AmbientLight、DirectionalLight、CloudGroup 等多重职责。`lighting` 配置块下已有完整的 4 类配置子项：

```jsonc
"lighting": {
  "sky":      { turbidity, rayleigh, elevation, azimuth, ... },
  "cloud":    { enabled, count, height, opacity, color, animate, ... },
  "ambient":  { color, intensity },
  "directional": [ { name, color, intensity, direction, distance, shadow }, ... ]
}
```

但实现侧全部塞在 `SceneManager` 内（`setupLights / setupAmbientLight / setupSky / setupCloud / createCloudGroup / createDirectionalLight / createPointLight` 等约 40+ 私有方法 + 10+ 私有字段如 `cloudGroup / cloudParams / cloudAnimationEnabled / skyMaterial`），与已落地的 ECS 架构（`renderer-module / viewport-module`）完全不同构。

继 `20260422-渲染视口ECS模块` 与 `20260424-resource机制移除` 之后，本需求是 **ECS 模块化系列的第三轮**：将 light 整体收编为 ECS 模块，并按光学组件性质拆分为 **1 个主模块 + 4 个独立子模块**。

### 1.2 目标

**功能目标**:
1. 新增 `LightModule`（Light 主模块），持有 `lightGroup: THREE.Group` 共享 state，聚合所有光学物体
2. 新增 4 个**独立可注册子模块**，挂载到 `lightGroup`：
   - `SkyModule` — 程序化 Sky shader + Sun（天空与太阳一体）
   - `CloudModule` — 粒子云 / 精灵云 + 动画
   - `AmbientModule` — 环境光（`THREE.AmbientLight`）
   - `DirectionalModule` — 方向光（数组，单次 register 内部按数组创建多盏）
3. 设计**大模块按需注册机制**，使 viewer-sdk 调用方可显式指定要启用哪些大模块（如 `LightModule`）
4. 子模块由 **Light 主模块自身**根据 `lighting.{sky/cloud/ambient/directional}` 子字段**主动 register**，配置缺失则零开销不注册
5. **Breaking**: 从 `SceneManager` 删除所有 light/sky/cloud/ambient/directional 相关方法和字段，调用方改用 `getModule(ctx, xxxModule).state` 或子模块静态 API

**非功能目标**:
- 与 `RendererModule / ViewportModule` 同构（class 实现 + 单例 + `async register`）
- 严格遵守 `ECS-002 v3.x`：**`Module.state` 唯一通道**，禁止新增 `EngineContext` 字段或 Resource
- 严格遵守 `EVOL-20260424-003` G7：子模块独立可注册，但 Light 主模块的对外契约（`state.lightGroup`）保持稳定

### 1.3 价值

- **架构一致性**：ECS 模块化在第三个领域（光照）落地，验证「主-子模块」模式的可复用性
- **解耦**：`SceneManager` 体积下降约 800 行（光照相关代码全部外迁）
- **按需加载**：用户只配置 `lighting.sky` 时，cloud/ambient/directional 完全不参与 register，无运行时开销
- **配置驱动**：保留现有 `lighting` JSON 结构，调用方零迁移成本（仅 SDK 内部 API 重构）

---

## 2. 用户角色

| 角色 | 描述 |
|------|------|
| **SDK 内部架构调用方** | viewer-sdk 内部代码（`SceneManager / WebEngine / ConfigManager`），以模块方式注册和访问 light/sky/cloud/ambient/directional |
| **viewer-sdk 业务接入方** | 通过 `WebEngine` 显式 register 大模块（如 `webEngine.register(lightModule)`）的下游业务代码 |
| **场景配置作者** | 编辑 `scene config.lighting.{sky/cloud/ambient/directional}` JSON 字段，决定子模块是否被 register |

---

## 3. 功能范围

### 3.1 In Scope（本轮交付）

#### 3.1.1 Light 主模块（`LightModule`）

- 路径：`packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/light-module.ts`
- 单例：`export const lightModule = new LightModule()`
- `state`:
  ```typescript
  interface LightState {
    lightGroup: THREE.Group;  // 聚合所有光学物体的容器，挂载到 scene
  }
  ```
- `async register(ctx)` 流程：
  1. 创建 `THREE.Group()`，命名 `'LightGroup'`
  2. 通过 `getModule(ctx, rendererModule).state.scene` 拿到 scene，将 `lightGroup` 加入 scene
  3. 读取 `configManager.getLightingConfig()`
  4. **按子字段存在性主动 register 子模块**（详见 §3.1.6）
  5. 返回 `{ lightGroup }` 作为 state

#### 3.1.2 SkyModule（子模块）

- 路径：`light/sky/sky-module.ts`
- `state`:
  ```typescript
  interface SkyState {
    sky: Sky;                    // three/examples/jsm/objects/Sky
    sun: THREE.DirectionalLight; // 跟随 sunPosition 的方向光
    uniforms: SkyShaderUniforms;
  }
  ```
- `register(ctx)`：通过 `getModule(ctx, lightModule).state.lightGroup` 挂载 `sky` 与 `sun`
- 静态 API（替代 scene-manager 的 setSky*）：
  - `SkyModule.setTurbidity(ctx, v)` / `setRayleigh / setMieCoefficient / setMieDirectionalG / setElevation / setAzimuth`
  - `SkyModule.updateUniforms(ctx, partial)`
  - **[澄清 D-8]** 所有静态 API 入口必须先执行 `assertModuleRegistered(ctx, SkyModule, 'lighting.sky')`，未 register 时 throw `Error('[SkyModule] Module not registered. Ensure lighting.sky is configured before calling SkyModule.<api>()')`
- **[澄清 D-5]** sun 字段默认值规则:
  - `SkyConfig.sun` 缺失 → 用默认值创建：`color = 0xffffff` / `intensity = 1`
  - sun 的 `position` **强制由** `sky.elevation / sky.azimuth` 计算（球面→笛卡尔），**不允许** `sun.position` 独立配置
  - **不支持** `sun.castShadow` / `sun.shadowMapSize` 等阴影配置（Out of Scope）

#### 3.1.3 CloudModule（子模块）

- 路径：`light/cloud/cloud-module.ts`
- `state`:
  ```typescript
  interface CloudState {
    cloudGroup: THREE.Group;
    cloudParams: Required<CloudConfig>;
    animationEnabled: boolean;
  }
  ```
- `register(ctx)`：挂载 `cloudGroup` 到 `lightGroup`，按 `CloudConfig` 创建 N 个 sprite
- `update(ctx, deltaTime)` 系统：每帧驱动云动画（`cloudGroup.children` 位移 + 边界回绕）
- 静态 API：`setCount / setHeight / setSpread / setOpacity / setColor / setSpeed / setAnimate`
  - **[澄清 D-8]** 所有静态 API 入口先执行 `assertModuleRegistered(ctx, CloudModule, 'lighting.cloud')`，未 register 时 throw
- **[澄清 D-6]** **删除** `CloudConfig.enabled` 字段。register 条件统一为「`lighting.cloud` 字段存在性」：
  - `lighting.cloud` 存在（哪怕 `{}` 空对象）→ register CloudModule
  - `lighting.cloud` 不存在 / `undefined` → **不** register（零开销）
  - 现有配置 / demo 中 `cloud.enabled: true|false` 写法**必须**在 IMPLEMENT 阶段一并清理
- **注**：原 scene-manager 中 `updateCloudAnimation` 改为 CloudModule 注册到主循环的 system

#### 3.1.4 AmbientModule（子模块）

- 路径：`light/ambient/ambient-module.ts`
- `state`:
  ```typescript
  interface AmbientState {
    ambientLight: THREE.AmbientLight;
  }
  ```
- `register(ctx)`：按 `AmbientLightConfig` 创建 `THREE.AmbientLight(color, intensity)`，加入 `lightGroup`
- 静态 API：`setColor / setIntensity`
  - **[澄清 D-8]** 所有静态 API 入口先执行 `assertModuleRegistered(ctx, AmbientModule, 'lighting.ambient')`，未 register 时 throw

#### 3.1.5 DirectionalModule（子模块）

- 路径：`light/directional/directional-module.ts`
- `state`:
  ```typescript
  interface DirectionalState {
    lights: Map<string, THREE.DirectionalLight>;  // key 为 config.name
  }
  ```
- `register(ctx)`：**单次 register**，内部按 `lighting.directional[]` 数组**循环创建多盏 DirectionalLight**，全部挂载到 `lightGroup`
- **[澄清 D-7]** name 重复处理：遍历配置数组时若 `lights.has(name)` 则 `console.warn('[DirectionalModule] Duplicate light name "<name>", later config overrides earlier')` + `lights.set(name, newLight)` 后者覆盖。**不 throw、不加索引后缀**
- 静态 API：
  - `getLight(ctx, name): THREE.DirectionalLight | undefined`
  - `setLightColor(ctx, name, color)` / `setLightIntensity(ctx, name, v)` / `setLightDirection(ctx, name, dir)`
  - `addLight(ctx, config)` / `removeLight(ctx, name)`
  - **[澄清 D-8]** 所有静态 API 入口先执行 `assertModuleRegistered(ctx, DirectionalModule, 'lighting.directional')`，未 register 时 throw

#### 3.1.6 大模块按需注册机制（§5 详述）

- **[澄清 D-9]** 锁定 §5.2 **方案 A 链式 use API**：`WebEngine.create(canvas).use(rendererModule).use(lightModule).start(config)`
- `engine.use(module)` 返回 `engine` 自身（流式），register 在 `start(config)` 内**按 `use` 顺序**集中触发
- ConfigManager **不直接** register 子模块，只负责把 config 提供给已 register 的大模块
- 大模块 `register` 内部读取 lighting 配置，按子字段存在性 register 子模块

#### 3.1.7 Breaking 改造：scene-manager 删除清单

| 类别 | 待删除项 |
|------|---------|
| 字段 | `cloudGroup / cloudParams / cloudAnimationEnabled / skyMaterial / sun / sky / directionalLights` 等所有 light/sky/cloud 相关私有字段 |
| 方法（光照） | `setupLights / setupAmbientLight / createDirectionalLight / createPointLight / createDefaultDirectionalLights` |
| 方法（Sky） | `setupSky / updateSkyUniforms / setSkyTurbidity / setSkyRayleigh / setSkyMieCoefficient / setSkyMieDirectionalG / setSkyElevation / setSkyAzimuth / getSky*  / enableSky / disableSky` 等 13+ 方法 |
| 方法（Cloud） | `setupCloud / createCloudGroup / removeCloudGroup / updateCloudAnimation / enableCloud / disableCloud / setCloudCount / setCloudHeight / setCloudOpacity / setCloudColor / setCloudSpeed / setCloudAnimate` 等 12+ 方法 |
| 主循环 | `tick()` 中 `this.updateCloudAnimation(...)` 调用，改由 CloudModule 注册到主循环 |
| 字段（HDRI 不在本轮范围）| `hdri` / `loadHDRI` 暂保留（独立功能，下轮处理） |

#### 3.1.8 SceneConfig 类型扩展

**[澄清 D-5 / D-6]** 类型变更如下：

`SkyConfig` 增加可选 `sun` 字段（仅 color/intensity，禁止 position 与 shadow）：
```typescript
interface SkyConfig {
  // ... 现有字段（turbidity / rayleigh / elevation / azimuth ...）
  sun?: {
    color?: number;     // 默认 0xffffff
    intensity?: number; // 默认 1
    // 注意：禁止 position（强制跟随 sky.elevation/azimuth 计算）
    // 注意：不支持 castShadow（Out of Scope）
  };
}
```

`CloudConfig` **删除** `enabled` 字段：
```typescript
interface CloudConfig {
  // ❌ enabled?: boolean;  ← 删除（D-6）
  density?: number;
  speed?: number;
  // ... 其他云参数
}
```

（`directional` 已是数组，`ambient` 已完整，无需类型变更。）

### 3.2 Out of Scope（本轮不做）

- **HDRI 环境贴图**（`lighting.hdri`）— 独立模块，下轮处理
- **PointLight**（`lighting.points`）— 当前使用率为 0（grep 仅 1 处 dead code），下轮按需做
- **Fog 雾效**（`scene.fog`）— 与 light 不同领域，独立模块下轮处理
- **`SceneManager` 整体瘦身重构** — 仅删除 light 相关方法
- **外部业务代码迁移辅助**（migration guide）— 仅产出 CHANGELOG，不写迁移工具

---

## 4. 验收标准（DoD）

### 4.1 功能验收

| # | 标准 | 验证方式 |
|---|------|---------|
| AC-1 | 调用方可通过 `webEngine.useModule(lightModule)` 显式启用 light 大模块 | 集成测试：未 useModule 时 light 完全不参与 register |
| AC-2 | 配置含 `lighting.sky` 时，SkyModule 自动 register；移除该字段后不 register | 单测：mock 配置场景，验证 `getModule(ctx, skyModule)` 存在性 |
| AC-3 | 配置含 `lighting.cloud` 时，CloudModule 自动 register 且云动画每帧运行 | 集成测试：跑 60 帧后 cloudGroup.position 有变化 |
| AC-4 | 配置含 `lighting.directional` 数组（3 项）时，DirectionalModule 单次 register 创建 3 盏方向光 | 单测：`getModule(ctx, directionalModule).state.lights.size === 3` |
| AC-5 | 配置含 `lighting.ambient` 时，AmbientModule register 后 scene 中存在 1 个 AmbientLight | 单测：遍历 scene 子节点 |
| AC-6 | 4 个子模块均通过 `getModule(ctx, lightModule).state.lightGroup` 挂载，scene 直属子节点中只新增 1 个 `LightGroup` | 单测：`scene.children.find(c => c.name === 'LightGroup')` |
| AC-7 | 全部子模块通过 `Module.state` 通道暴露，无任何字段写入 `EngineContext` | grep 验证：`(ctx as any).light = ` / `(ctx as any).sky = ` 等 0 命中 |

### 4.2 Breaking 验收

| # | 标准 | 验证方式 |
|---|------|---------|
| AC-8 | `SceneManager` 上的 13+ Sky 方法、12+ Cloud 方法、5+ Light 方法全部删除 | grep `setSky / setCloud / setupLights / createDirectionalLight` 在 `scene-manager.ts` 中 0 命中 |
| AC-9 | `SceneManager` 上 `cloudGroup / cloudParams / skyMaterial` 等私有字段全部删除 | grep 0 命中 |
| AC-10 | `scene-manager.ts` 行数从 3224 下降至 ≤ 2400（PRD 阈值）。**v2 tech-design 内部加严目标 ≤2150 → 经 Phase 14 评审放宽至 ≤2280**：超出 v2 目标 111 行 100% 为 `@changelog v2.5.0` 大段注释 + 删除项的迁移说明性注释（业务实现 grep 0 命中），承担「迁移痕迹文档」功能；后续行数验证应区分「业务行」vs「注释行」（参见 EVOL-候选-002） | wc -l + grep 业务清理验证 |
| AC-11 | `tick()` 主循环不再调用 `updateCloudAnimation`，云动画由 CloudModule 的 system 驱动 | 代码审查 |

### 4.3 架构验收

| # | 标准 | 验证方式 |
|---|------|---------|
| AC-12 | 目录结构与 `renderer / viewport` 同构 | `ls light/{sky,cloud,ambient,directional}/{components,systems,index.ts,*-module.ts}` 全部存在 |
| AC-13 | 5 个模块（1 主 + 4 子）均使用 class 实现 + 单例导出 + `async register` | 代码审查 |
| AC-14 | 子模块在 register 中通过 `getModule(ctx, lightModule).state.lightGroup` 拿到容器，**禁止**通过 ctx 直接访问 scene | grep `state.scene` 在子模块中 0 命中 |

### 4.4 质量验收

- ESLint / Prettier 全绿
- 所有新增 .ts 文件含 `@changelog` 头部块
- `npm run build` 通过
- 现有 demo 场景（含完整 lighting 配置）视觉效果与改造前**像素级一致**

---

## 5. 大模块按需注册机制（架构设计点）

> 这是本需求的**关键架构设计**，需 Phase 07 DESIGN_ARCHITECT 详细评审与定型。本节给出方向性约束，最终以 tech-design 为准。

### 5.1 核心约束

1. ConfigManager **不应直接知道有哪些子模块**（避免 ConfigManager 膨胀为模块注册中心）
2. 调用方应能**显式选择启用哪些大模块**（如只想要 light 不想要 viewport）
3. 大模块负责自己的子模块注册（光照领域的内聚）

### 5.2 候选方案（待 DESIGN 阶段择优）

> **[澄清 D-9]** 已锁定 **方案 A**。方案 B / C 作废，仅保留作历史参考。Phase 07 DESIGN_ARCHITECT 输出 `WebEngine.use()` 接口契约 + `start()` 内集中 register 顺序保证。

#### 方案 A：`WebEngine.use(moduleInstance)` 链式声明 ✅【锁定】
```typescript
const engine = await WebEngine.create(canvas);
await engine
  .use(rendererModule)
  .use(viewportModule)
  .use(lightModule)   // ← light 大模块按需启用
  .start(config);
```
- ConfigManager 不参与；大模块在 `register` 内自行读取 config 并按需 register 子模块
- `use()` 返回 `this`（流式）；`start(config)` 内部按 use 顺序遍历 modules 调用 `register(ctx, config)`

#### ~~方案 B~~：`WebEngine.create(canvas, config, { modules: [...] })` 声明式（已弃）
#### ~~方案 C~~：保持 ConfigManager 驱动 + 大模块白名单（已弃）

### 5.3 子模块按需注册（不依赖方案选型）

无论上面哪个方案，**LightModule.register 内部统一按以下逻辑工作**：
```typescript
async register(ctx) {
  const lightGroup = new THREE.Group();
  // ... 挂载到 scene ...

  const lightingConfig = this.configManager.getLightingConfig();
  if (lightingConfig?.ambient)        await ctx.engine.register(ambientModule);
  if (lightingConfig?.sky)             await ctx.engine.register(skyModule);
  if (lightingConfig?.cloud)           await ctx.engine.register(cloudModule);  // [澄清 D-6] 不再判 .enabled
  if (lightingConfig?.directional?.length)
                                        await ctx.engine.register(directionalModule);

  return { lightGroup };
}
```
即：**配置缺失字段 → 子模块完全不 register → 零开销**。

---

## 6. 影响范围

### 6.1 代码改动

| 路径 | 类型 | 说明 |
|------|------|------|
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/light-module.ts` | 新增 | LightModule 主模块 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/sky/sky-module.ts` | 新增 | SkyModule 子模块 + Sky shader 封装 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/cloud/cloud-module.ts` | 新增 | CloudModule + 云动画 system |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/ambient/ambient-module.ts` | 新增 | AmbientModule |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/directional/directional-module.ts` | 新增 | DirectionalModule |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/index.ts` | 新增 | 5 个模块的桶导出 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | 删除 | 移除 30+ 方法 + 8+ 字段（详见 §3.1.7） |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/index.ts` | 修改 | 注册点新增 light 大模块；调整大模块注册机制 |
| `packages/viewer-sdk/src/types/gs.ts` | 修改 | `SkyConfig` 增加可选 `sun` 字段 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/adapters/cloud-animation-module-adapter.ts` | 评估 | 如有重叠功能，废弃或合并到 CloudModule |

### 6.2 调用方影响

- **viewer-sdk 内部**：`SceneManager` 对外的所有 sky/cloud/light 方法调用点需迁移到 `getModule(ctx, xxxModule).state` 或子模块静态 API（grep 调用清单在 RESEARCH 阶段产出）
- **viewer-plugin-harness 上层 demo**：如有调用 `sceneManager.setSkyTurbidity` 等方法，需迁移到 `SkyModule.setTurbidity(ctx, v)`
- **配置作者**：JSON 配置结构**零变化**

### 6.3 风险预警（DESIGN 阶段详细扫描）

| 风险 | 影响 |
|------|------|
| 大模块注册机制设计选型错误 | 影响后续所有大模块（renderer/viewport 也需按新机制重构） |
| CloudModule 的 system 主循环时机 | 与 viewport.update / scene 渲染顺序冲突可能导致动画不生效 |
| DirectionalModule 单次 register 多 light 的 state 设计 | Map 查找的 key 选型（name 重复怎么办？） |
| Breaking 删除导致 SceneManager 内部调用断裂 | 必须穷尽 grep 调用点 |

---

## 7. 优先级与里程碑

- **优先级**: P0（紧急，本轮单工作流交付）
- **里程碑**: 按 x-smart-workflow 15 阶段推进，预计 IMPLEMENT 阶段产物：
  - 5 个新 module 文件
  - 1 个 light/index.ts 桶导出
  - scene-manager.ts 净减约 800 行
  - 1 个大模块注册机制（webEngine 入口或 config 驱动）

---

## 8. 关联与历史

### 8.1 相关已归档迭代

| REQ-ID | 关系 | 关键参考 |
|--------|------|---------|
| `20260422-渲染视口ECS模块` | 模板参考 | class 实现 + 单例 + `async register` 模板 |
| `20260424-resource机制移除` | 架构前置 | `Module.state` 唯一通道，禁止新增 Resource 或 EngineContext 字段 |
| `20260424-sky-ecs模块化` | **被本需求取代** | 上一轮独立 sky 模块化范围被收编为 light 子模块 |

### 8.2 关联记忆 / Rules

- `ECS-001` — ConfigManager 按 scene config 自动 register（本轮在大模块层面延续）
- `ECS-002 v3.x` — `Module.state` 唯一通道
- `EVOL-20260424-003` G7 — 子模块独立 register 设计原则

---

## 9. 已澄清决策记录

> 用户在 PRD 创建轮已明确以下 4 项关键决策，IMPLEMENT 阶段不得反向决议。

| # | 维度 | 决策 |
|---|------|------|
| D-1 | 主-子模块架构关系 | **父子型**：Light 主模块持 `lightGroup` 共享 state，4 子模块挂载到 lightGroup |
| D-2a | 大模块注册时机 | 由 viewer-sdk 调用方**显式指定**（设计大模块按需注册机制，§5） |
| D-2b | 子模块注册时机 | 由 Light 主模块**主动 register**，按 `lighting.{sky/cloud/ambient/directional}` 子字段存在性决定 |
| D-2c | 配置缺失行为 | 子字段不存在 → **完全不 register**（零开销） |
| D-2d | directional 多光处理 | DirectionalModule **单次 register**，内部按数组创建多盏 light |
| D-3 | API 兼容性 | **完全 Breaking**：删除 scene-manager 上所有 sky/light/cloud 方法和字段 |
| D-4 | 优先级与范围 | **P0 — 一轮全交付**：Light 主 + sky/cloud/ambient/directional 4 子模块全部落地 |

### 9.1 Phase 04 CLARIFY_DIALOG 补充决议（2026-04-27）

> 由 Phase 04 集中澄清后用户决议，与上表 D-1~D-4 同等约束力，IMPLEMENT 阶段不得反向决议。详细规约见 `artifacts/04-clarify-dialog.md`。

| # | 维度 | 决策 | 影响章节 |
|---|------|------|---------|
| D-5 | SkyConfig.sun 默认值 | 缺失时用默认值创建（color=0xffffff, intensity=1, position 跟随 sky.elevation/azimuth）；**不支持 castShadow**；**不允许 sun.position 独立配置** | §3.1.1 SkyState / §3.1.8 SkyConfig |
| D-6 | CloudConfig.enabled 字段 | **删除** `enabled` 字段；以「`lighting.cloud` 字段存在性」唯一决定是否 register；现有配置中 `cloud.enabled` 由 IMPLEMENT 阶段一并清理 | §3.1.5 / §5.3 伪代码（修正） |
| D-7 | DirectionalLight name 重复 | **后者覆盖前者** + `console.warn`（不 throw、不加索引后缀）；内部用 `Map<name, entry>` | §3.1.4 DirectionalState |
| D-8 | 子模块未 register 时静态 API 行为 | **Throw Error**（`[<ModuleName>] Module not registered. Ensure ... is configured`）；DESIGN 抽象通用 `assertModuleRegistered` 守卫 | §3.1.2 / §3.1.3 / §3.1.4 / §3.1.5 |
| D-9 | 大模块按需注册机制选型 | 采纳 **§5.2 方案 A：链式 `engine.use(...).start(config)`**；register 在 `start()` 内集中按 `use` 顺序触发 | §5.2 方案 A 锁定，B/C 作废 |

**§5.3 伪代码勘误**（D-6 联动）：

```typescript
// ❌ 旧（基于 cloud.enabled）
if (lightingConfig?.cloud?.enabled !== false && lightingConfig?.cloud) {
  await ctx.engine.register(cloudModule);
}

// ✅ 新（基于字段存在性）
if (lightingConfig?.cloud) {
  await ctx.engine.register(cloudModule);
}
```

---

## 附录 A. 相关历史归档（Phase 02 自动追加）

> 由 Phase 02 INIT_ARCHIVE_SCAN 基于关键词匹配自动检索。

### A.1 `20260422-渲染视口ECS模块` (relevance: high)

- **匹配关键词**: ECS, viewer-sdk, WebEngine, IEngineModule, bitECS
- **完成时间**: 2026-04-24
- **价值**: 本次 Light 模块复用其 `IEngineModule` 接口、父子模块概念、`ConfigManager` 触发注册机制、`Module.state` 共享 state 等核心架构。Light 主模块应作为 `RendererModule` 的同级模块挂载到 ECS 引擎。

### A.2 `20260424-resource机制移除` (relevance: high)

- **匹配关键词**: ECS, viewer-sdk, Module.state
- **完成时间**: 2026-04-24
- **价值**: 该需求已完成「Resource 机制下沉到 Module.state」改造。本次 Light 主模块的 `lightGroup` 必须放在 `LightModule.state.lightGroup`，子模块通过 `engine.getModule(LightModule).state.lightGroup` 访问，**不得**新增 Resource 机制。
