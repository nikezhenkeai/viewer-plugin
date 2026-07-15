# 技术设计 — Light ECS 模块化（含 sky/cloud/ambient/directional 子模块）

> **REQ-ID**: `REQ-20260427-light-ecs-module`  
> **Phase**: 07 DESIGN_ARCHITECT  
> **Agent**: design-architect-agent  
> **设计日期**: 2026-04-27  
> **输入**: `03_clarify_prd-refined.md` v1.1.0 + `artifacts/06-design-explore.md`  
> **输出物**: 本文件 + `risks.json`（追加 RISK-DA001~006）  
> **设计基线**: ECS-002 v3.x 模块化范式 + EVOL-20260423-001~008 + EVOL-20260424-003

<!-- @changelog -->
| 版本 | 变更说明 | 关联 |
| ---- | ------- | ---- |
| v1.0.0 | 初始技术设计：5 模块（1 主 + 4 子）接口契约 + ADR-1~5 + 风险矩阵 + DA-1~4 待决抉择 | REQ: 20260427-light-ecs-module PHASE: 07-design-architect |
| v1.1.0 | 用户决策落定：ADR-6 改为 Breaking 立即删除 thin proxy（DebugPanel.vue 26 处迁移）；ADR-7 同步删除 SkyConfig.enabled；RISK-DA001/DA002 关闭 → mitigated | REQ: 20260427-light-ecs-module PHASE: 07-design-architect DECISION: 2026-04-27 user |
| v1.2.0 | DEC-20260427-001 范围扩展：新增 §8 HdriModule（priority 59）+ §9 PointLightModule（priority 64）+ §10 API 迁移映射表 + ADR-8/ADR-9 + DA-5~DA-10 设计抉择 + RISK-DA009~DA012 | REQ: 20260427-light-ecs-module PHASE: 07-design-architect-v2 SCOPE: DEC-20260427-001 |
<!-- /@changelog -->

**@author** fancylin

---

## 0. 经验记忆参考（三层检索结果）

| 来源 | 命中条目 | 设计约束 |
|------|---------|---------|
| **L1 长期记忆** | `INIT-002` 管理器架构 / `INIT-006` 数据流 / `ECS-001` ECS 决策 / `ECS-002 v3.x` 模块化模式 | 单例 module / `Module.state` 唯一通道 / `IEngineModule.create` 第三参 engineCtx / 禁止新增 EngineContext 字段 |
| **L2 进化经验** | `EVOL-20260423-001/002` IEngineModule v2.1+class 实现 / `EVOL-20260423-005` static API + 首参 ctx / `EVOL-20260423-007` async register / `EVOL-20260423-008` create 内 new 三大对象 / `EVOL-20260423-003/004/006` 反冗余 / `EVOL-20260424-003` G7 子模块独立可注册 / **`EVOL-20260424-003`** 禁止 Cargo Cult thirdroom 多线程抽象 | LightModule 100% 复用 RendererModule/ViewportModule 模板；对外 API 全部 static + 首参 ctx；register 必须 await；scene/lightGroup 走 getModule；不引入 World/Resource 抽象 |
| **L3 归档需求** | `20260422-渲染视口ECS模块` / `20260424-resource机制移除` / `20260424-sky-ecs模块化` | 已在 PRD 附录 A 引用；本设计不再重复；继承 `Module.state` 唯一通道与 ConfigManager 不直接 register 子模块的约定 |

**结论**：L1+L2+L3 全命中，无新增进化空白。本设计**不另起炉灶**，5 模块全部沿用既有模板。

---

## 1. 需求摘要

将 `scene-manager.ts` 中混杂的 light/sky/cloud/ambient/directional 共 ~800 行实现，**Breaking** 重构为 **1 个主模块 + 4 个独立子模块**：

- **LightModule**（主）：持 `lightGroup: THREE.Group` 共享 state，挂载到 scene，作为 4 子模块的容器
- **SkyModule** / **CloudModule** / **AmbientModule** / **DirectionalModule**（子）：各自独立 register，挂载到 `lightGroup`
- **大模块按需注册**：`WebEngine.create(canvas).use(rendererModule).use(viewportModule).use(lightModule).start(config)` 链式 API（D-9 锁定方案 A）
- **子模块按需注册**：LightModule.register 内按 `lighting.{sky/cloud/ambient/directional}` 字段存在性决定子模块 register（D-2c 零开销）

---

## 2. 现有代码分析

### 2.1 相关类和模块（继承自 06-design-explore §1）

| 现状产出物 | 文件位置 | 职责 |
|-----------|---------|-----|
| `IEngineModule<State>` v2.3 接口 | `types/engine.ts` | class 实现模板：readonly name/priority + create/init/update/dispose |
| `getModule<T>(ctx, moduleDef)` | `types/ecs.ts:71` | 共享 state 唯一获取通道；未注册 throw |
| `removeModuleState(ctx, moduleDef)` | `types/ecs.ts:84` | dispose 时清理 |
| `RendererModule` | `renderer/renderer-module.ts` | 模板参考：class + 单例 + state.scene/renderer + static `tryReadState` |
| `ViewportModule` | `viewport/viewport-module.ts` | 模板参考：state.viewportSize/canvas |
| `SceneManager.register/registerAll/bootstrap` | `scene-manager.ts:617-678, 247` | 当前 WebEngine 角色（充当 engine） |
| `ConfigManager.getLightingConfig()` | `config-manager.ts:385+` | 已存在；本设计**不变更**其职责 |
| `CloudAnimationModuleAdapter` | `adapters/cloud-animation-module-adapter.ts` | **历史 adapter，本次删除**（Cargo Cult 清理） |

### 2.2 现有模式识别（必须 100% 继承）

```typescript
// 模板（来自 RendererModule / ViewportModule）
export class XxxModule implements IEngineModule<XxxModuleState> {
  readonly name = 'xxx';
  readonly priority = N;

  create(_ctx: GameContext, _loader, engineCtx?: EngineContext): XxxModuleState { /* new ... */ }
  init?(ctx: EngineContext): (() => void) | void { /* hook 注册 */ }
  update?(_dt: number, _ctx: GameContext): void { /* 每帧 */ }
  dispose(ctx: GameContext): void { removeModuleState(ctx, this); }

  static setXxx(ctx: GameContext, v: T): void {
    assertModuleRegistered(ctx, xxxModule, 'lighting.xxx');
    const state = getModule<XxxModuleState>(ctx, xxxModule);
    /* mutate state */
  }
}
export const xxxModule = new XxxModule();
```

---

## 3. 技术方案

### 3.1 整体方案

#### 3.1.1 模块树与 priority 分布

```
WebEngine
├─ rendererModule       priority=999  (终端：最后渲染)
├─ viewportModule       priority=1
├─ lightModule          priority=60   ★ 新增主模块
│   └─ register 内主动 register 以下子模块（按 lighting 字段存在性）
│       ├─ ambientModule     priority=61
│       ├─ skyModule         priority=62
│       ├─ directionalModule priority=63
│       └─ cloudModule       priority=81  (沿用历史，含 update)
```

- **lightModule 选 60**：在 cloud(81)、debug(90)、renderer(999) 之前，确保 register 时 lightGroup 已挂载到 scene
- **4 子模块 priority 61~63 + 81**：仅 cloudModule 有 update，其余无 update（priority 仅决定 register 顺序，不影响渲染）

#### 3.1.2 目录结构（新增）

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/
├─ index.ts                       (5 模块桶导出 + 类型导出)
├─ light-module.ts                (主模块 LightModule)
├─ types.ts                       (LightState / SkyState / CloudState / AmbientState / DirectionalState)
├─ guards.ts                      (assertModuleRegistered 工具 — 见 ADR-1)
├─ sky/
│   ├─ sky-module.ts              (SkyModule + Sky shader 封装)
│   └─ sky-uniforms.ts            (球→笛卡尔 sun position 算法)
├─ cloud/
│   ├─ cloud-module.ts            (CloudModule + 云动画 update)
│   └─ cloud-texture.ts           (generateCloudTexture)
├─ ambient/
│   └─ ambient-module.ts          (AmbientModule)
└─ directional/
    └─ directional-module.ts      (DirectionalModule + Map<name, light> 管理)
```

#### 3.1.3 数据流

```
ConfigManager.getLightingConfig()
        │
        ▼
LightModule.register(ctx)
  ├─ create lightGroup → rendererModule.state.scene.add(lightGroup)
  ├─ if (lighting.ambient)             → engine.register(ambientModule)
  ├─ if (lighting.sky)                  → engine.register(skyModule)
  ├─ if (lighting.directional?.length)  → engine.register(directionalModule)
  └─ if (lighting.cloud)                → engine.register(cloudModule)   // D-6 不再判 .enabled
        │
        ▼  (子模块 register 内)
getModule(ctx, lightModule).state.lightGroup.add(子物体)
```

### 3.2 数据库设计

> 不涉及。

### 3.3 接口设计

#### 3.3.1 类型定义（`light/types.ts`）

```typescript
import type * as THREE from 'three';
import type { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { CloudConfig } from '../../../../types/gs';

// ===== 主模块 state =====
export interface LightState {
  /** 聚合所有光学物体的容器，挂载到 scene */
  lightGroup: THREE.Group;
}

// ===== Sky 子模块 state（D-5 含 sun）=====
export interface SkyShaderUniforms {
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  elevation: number; // degree
  azimuth: number;   // degree
  sunPosition: THREE.Vector3;
}
export interface SkyState {
  sky: Sky;
  sun: THREE.DirectionalLight;       // 跟随 elevation/azimuth
  uniforms: SkyShaderUniforms;
}

// ===== Cloud 子模块 state =====
export interface CloudState {
  cloudGroup: THREE.Group;
  cloudParams: Required<Omit<CloudConfig, 'enabled'>>;  // D-6 删除 enabled
  animationEnabled: boolean;
}

// ===== Ambient 子模块 state =====
export interface AmbientState {
  ambientLight: THREE.AmbientLight;
}

// ===== Directional 子模块 state（D-7 Map<name, light>）=====
export interface DirectionalState {
  /** key 为 config.name；name 重复时后者覆盖前者并 console.warn */
  lights: Map<string, THREE.DirectionalLight>;
}
```

#### 3.3.2 LightModule 接口契约（`light/light-module.ts`）

```typescript
export class LightModule implements IEngineModule<LightState> {
  readonly name = 'light';
  readonly priority = 60;

  create(_ctx: GameContext, _loader, _engineCtx?: EngineContext): LightState {
    const lightGroup = new THREE.Group();
    lightGroup.name = 'LightGroup';
    return { lightGroup };
  }

  /**
   * init 在 create 之后由 SceneManager.register 调用（参考 RendererInitSystem 范式）
   * - 拿到 scene 并挂载 lightGroup
   * - 按 lighting 子字段主动 register 4 子模块
   */
  async init(ctx: EngineContext): Promise<() => void> {
    const { gameContext, engine, configManager } = ctx;
    const lightState = getModule<LightState>(gameContext, lightModule);

    // 1. 挂载 lightGroup → scene
    const rendererState = getModule<RendererModuleState>(gameContext, rendererModule);
    rendererState.scene.add(lightState.lightGroup);

    // 2. 按子字段存在性主动 register 子模块
    const lighting = configManager.getLightingConfig();
    if (lighting?.ambient)              await engine.register(ambientModule);
    if (lighting?.sky)                   await engine.register(skyModule);
    if (lighting?.directional?.length)   await engine.register(directionalModule);
    if (lighting?.cloud)                 await engine.register(cloudModule);  // D-6

    // 3. 返回清理函数
    return () => {
      rendererState.scene.remove(lightState.lightGroup);
    };
  }

  dispose(ctx: GameContext): void {
    const state = getModule<LightState>(ctx, lightModule);
    state.lightGroup.clear();
    removeModuleState(ctx, lightModule);
  }
}
export const lightModule = new LightModule();
```

#### 3.3.3 SkyModule 静态 API 表（`light/sky/sky-module.ts`）

| 静态 API | 签名 | 等价旧 sceneManager API |
|---------|------|------------------------|
| `setTurbidity` | `(ctx, v: number) => void` | `setSkyTurbidity` |
| `setRayleigh` | `(ctx, v: number) => void` | `setSkyRayleigh` |
| `setMieCoefficient` | `(ctx, v: number) => void` | `setSkyMieCoefficient` |
| `setMieDirectionalG` | `(ctx, v: number) => void` | `setSkyMieDirectionalG` |
| `setElevation` | `(ctx, deg: number) => void` | `setSkyElevation`（同时重算 sun.position — DA-2） |
| `setAzimuth` | `(ctx, deg: number) => void` | `setSkyAzimuth`（同时重算 sun.position — DA-2） |
| `updateUniforms` | `(ctx, partial: Partial<SkyShaderUniforms>) => void` | `setSkyParams` |
| `getUniforms` | `(ctx) => Readonly<SkyShaderUniforms>` | `getSkyParams` |
| `setSunColor` | `(ctx, color: ColorValue) => void` | — (D-5 新增) |
| `setSunIntensity` | `(ctx, v: number) => void` | — (D-5 新增) |

**create 时 sun 默认值（D-5）**：
```typescript
const sunCfg = config.sun ?? {};
const sun = new THREE.DirectionalLight(
  parseColor(sunCfg.color, 0xffffff),
  sunCfg.intensity ?? 1,
);
// position 强制由 elevation/azimuth 计算（球面→笛卡尔），用户配置 sun.position 被忽略
recomputeSunPosition(uniforms, sun);
```

#### 3.3.4 CloudModule 静态 API 表（`light/cloud/cloud-module.ts`）

| 静态 API | 签名 | 等价旧 API |
|---------|------|-----------|
| `setCount` | `(ctx, n: number) => void` | `setCloudCount` |
| `setHeight` | `(ctx, h: number) => void` | `setCloudHeight` |
| `setHeightVariation` | `(ctx, v: number) => void` | `setCloudHeightVariation` |
| `setSpread` | `(ctx, s: number) => void` | `setCloudSpread` |
| `setOpacity` | `(ctx, o: number) => void` | `setCloudOpacity` |
| `setScale` | `(ctx, s: number) => void` | `setCloudScale` |
| `setColor` | `(ctx, color: ColorValue) => void` | `setCloudColor` |
| `setSpeed` | `(ctx, v: number) => void` | `setCloudSpeed` |
| `setAnimate` | `(ctx, on: boolean) => void` | `setCloudAnimate` |
| `setParams` | `(ctx, partial: Partial<CloudConfig>) => void` | `setCloudParams` |
| `getParams` | `(ctx) => Readonly<...>` | `getCloudParams` |

**update（每帧）**：吸收原 `updateCloudAnimation` + 原 `CloudAnimationModuleAdapter`（**ADR-3 删除该 adapter**）：
```typescript
update(dt: number, ctx: GameContext): void {
  const state = getModule<CloudState>(ctx, cloudModule);
  if (!state.animationEnabled) return;
  // 沿用原 cloud sprite 位移 + 边界回绕逻辑
}
```

#### 3.3.5 AmbientModule 静态 API 表

| 静态 API | 签名 |
|---------|------|
| `setColor` | `(ctx, color: ColorValue) => void` |
| `setIntensity` | `(ctx, v: number) => void` |

#### 3.3.6 DirectionalModule 静态 API 表（D-7 Map 管理）

| 静态 API | 签名 |
|---------|------|
| `getLight` | `(ctx, name: string) => THREE.DirectionalLight \| undefined` |
| `setLightColor` | `(ctx, name: string, color: ColorValue) => void`（name 不存在 → throw） |
| `setLightIntensity` | `(ctx, name: string, v: number) => void` |
| `setLightDirection` | `(ctx, name: string, dir: THREE.Vector3) => void` |
| `addLight` | `(ctx, config: DirectionalLightConfig) => void`（name 重复 → console.warn + 覆盖） |
| `removeLight` | `(ctx, name: string) => boolean` |
| `getAllLightNames` | `(ctx) => string[]` |

**register 流程**：
```typescript
async init(ctx) {
  const lighting = ctx.configManager.getLightingConfig();
  const state = getModule<DirectionalState>(ctx.gameContext, directionalModule);
  const lightGroup = getModule<LightState>(ctx.gameContext, lightModule).lightGroup;

  for (const cfg of lighting?.directional ?? []) {
    if (state.lights.has(cfg.name)) {
      console.warn(`[DirectionalModule] Duplicate light name "${cfg.name}", later config overrides earlier`);
      const old = state.lights.get(cfg.name)!;
      lightGroup.remove(old);
      old.dispose();
    }
    const light = createDirectionalLight(cfg);
    state.lights.set(cfg.name, light);
    lightGroup.add(light);
  }
  return () => { /* dispose 全部 */ };
}
```

#### 3.3.7 WebEngine.use(...).start(...) 链式 API（D-9）

```typescript
class WebEngine {
  private _pendingModules: IEngineModule<object>[] = [];
  private _started = false;

  static async create(canvas: HTMLCanvasElement): Promise<WebEngine> { /* 同现状 */ }

  /** 链式声明大模块（不立即 register；start 时按 use 顺序集中 register） */
  use(module: IEngineModule<object>): this {
    if (this._started) throw new Error('[WebEngine] use() called after start()');
    this._pendingModules.push(module);
    return this;
  }

  /** 入口：执行 init() + 按 use 顺序 await register 全部 pending modules */
  async start(config: SceneConfig): Promise<void> {
    if (this._started) throw new Error('[WebEngine] start() called twice');
    this._started = true;

    await this.init(config);  // 现有 init 内部仍 createGameContext/createEngineWorld/configManager 等

    for (const m of this._pendingModules) {
      await this.register(m);  // 复用现有 async register（CORR-007）
    }
  }
}
```

**调用方迁移示例**：
```typescript
// 旧
const engine = await WebEngine.create(canvas);
await engine.init(config);
await engine.registerAll([rendererModule, viewportModule]);

// 新
const engine = await WebEngine.create(canvas);
await engine
  .use(rendererModule)
  .use(viewportModule)
  .use(lightModule)
  .start(config);
```

### 3.4 核心逻辑

#### 3.4.1 `assertModuleRegistered` 工具（D-8）

> **DA-1 抉择**：放在 `light/guards.ts`（局部）还是 `types/ecs.ts`（全局）？  
> **设计建议**：**放在 `types/ecs.ts`**，与 `getModule` 同族；后续其他大模块也能复用。

```typescript
// types/ecs.ts 追加
export function assertModuleRegistered<T>(
  ctx: GameContext,
  moduleDef: ModuleLike<T>,
  configPath: string,
): void {
  if (!ctx.__modules.has(moduleDef as ModuleLike<unknown>)) {
    throw new Error(
      `[${moduleDef.name}Module] Module not registered. ` +
      `Ensure ${configPath} is configured before calling ${moduleDef.name}Module.<api>().`,
    );
  }
}
```

**与现有 `tryReadState` 风格不一致的处理（R1 → ADR-2）**：
- D-8 仅强制 **Light 4 子模块** + LightModule 全部静态 API 接入 `assertModuleRegistered`
- **旧 RendererModule/ViewportModule 不强制改造**，保持兼容（避免影响范围扩散）
- 后续若需统一，单开 REQ 处理

#### 3.4.2 sun position 重算（DA-2 抉择）

> **建议方案**：**按需重算**（不每帧 update）

理由：
- `setElevation` / `setAzimuth` 调用频率低（仅调试/编辑场景）
- 每帧 update 计算无意义开销
- SkyModule 不实现 `update`（保持只在 setter 内重算）

```typescript
function recomputeSunPosition(uniforms: SkyShaderUniforms, sun: THREE.DirectionalLight): void {
  const phi = THREE.MathUtils.degToRad(90 - uniforms.elevation);
  const theta = THREE.MathUtils.degToRad(uniforms.azimuth);
  uniforms.sunPosition.setFromSphericalCoords(1, phi, theta);
  // sun 位置（场景中是方向，距离不重要）
  sun.position.copy(uniforms.sunPosition).multiplyScalar(100);
  sun.lookAt(0, 0, 0);
}

static setElevation(ctx: GameContext, deg: number): void {
  assertModuleRegistered(ctx, skyModule, 'lighting.sky');
  const state = getModule<SkyState>(ctx, skyModule);
  state.uniforms.elevation = deg;
  recomputeSunPosition(state.uniforms, state.sun);
  state.sky.material.uniforms.sunPosition.value.copy(state.uniforms.sunPosition);
}
```

#### 3.4.3 sceneManager Breaking 删除（DA-3 用户决策：B 立即 Breaking）

> ✅ **用户决策（2026-04-27）**：方案 **B 立即 Breaking 删除** sceneManager.setSky*/setCloud*  
> → DebugPanel.vue 26 处调用同步迁移到 SkyModule.setX(ctx, v) / CloudModule.setX(ctx, v)

**改造范围（IMPLEMENT 阶段）**：
- **scene-manager.ts**：彻底删除以下方法（不保留 thin proxy）
  - Sky 相关：`setSkyTurbidity` / `setSkyRayleigh` / `setSkyMieCoefficient` / `setSkyMieDirectionalG` / `setSkyElevation` / `setSkyAzimuth` / `setSkyParams` / `getSkyParams`（共 8 个）
  - Cloud 相关：`setCloudCount` / `setCloudHeight` / `setCloudHeightVariation` / `setCloudSpread` / `setCloudOpacity` / `setCloudScale` / `setCloudColor` / `setCloudSpeed` / `setCloudAnimate` / `setCloudParams` / `getCloudParams`（共 11 个）
  - Ambient/Directional：删除 setupLights / createDirectionalLight 等核心方法（PRD AC-8 范围）
- **DebugPanel.vue**：26 处 `props.sceneManager.setXxx(v)` → 改为通过 ctx 调用：
  ```typescript
  // 旧
  props.sceneManager.setSkyTurbidity(v);
  // 新（DebugPanel 需要拿到 gameContext，由 props 透传或注入）
  SkyModule.setTurbidity(props.sceneManager.gameContext, v);
  ```
- **DebugPanel props 调整**：sceneManager 仍传入（便于过渡），但 SkyModule/CloudModule import 由 DebugPanel 自身完成
- **可选优化（IMPLEMENT 自决）**：在 DebugPanel.vue 内顶部加 `const ctx = computed(() => props.sceneManager.gameContext)` 减少重复

**回归测试要求**：
- DebugPanel 全部调试面板手动触发一遍（sky 6 项 + cloud 9 项 + ambient 2 项）
- 与现状视觉对比无差异

#### 3.4.4 SkyConfig.enabled 同步删除（DA-4 用户决策：A 同步删除）

> ✅ **用户决策（2026-04-27）**：方案 **A 同步删除** SkyConfig.enabled

**改造范围（IMPLEMENT 阶段）**：
- **types/gs.ts SkyConfig**：删除 `enabled?: boolean` 字段
- **demo 配置 JSON**：grep 确认无实际 `sky.enabled` 写法 → 0 文件改动
- **LightModule.init**：原 `if (lighting?.sky)` 已实现「字段存在性 = register 信号」，无需调整
- **scene-manager.ts**：原 `setupSky` 中 `if (!skyConfig?.enabled) return` 改为「skyModule 不 register 即不生效」语义

### 3.5 多端架构设计

> 不适用（单端：viewer-sdk 内部架构重构，无前后端交互）。

---

## 4. 影响评估

### 4.1 改动文件清单

| # | 路径 | 类型 | 说明 |
|---|------|------|-----|
| C1 | `light/index.ts` | 新增 | 5 模块桶导出 |
| C2 | `light/light-module.ts` | 新增 | LightModule 主模块 |
| C3 | `light/types.ts` | 新增 | 5 个 State 类型定义 |
| C4 | `light/sky/sky-module.ts` + `sky-uniforms.ts` | 新增 | SkyModule + 球面坐标算法 |
| C5 | `light/cloud/cloud-module.ts` + `cloud-texture.ts` | 新增 | CloudModule + Canvas 纹理 |
| C6 | `light/ambient/ambient-module.ts` | 新增 | AmbientModule |
| C7 | `light/directional/directional-module.ts` | 新增 | DirectionalModule |
| M1 | `types/ecs.ts` | 修改 | 新增 `assertModuleRegistered` 工具 |
| M2 | `types/gs.ts` | 修改 | SkyConfig 增 `sun?` + 删 `enabled?`（DA-4 用户决策 A）；CloudConfig 删 `enabled?` |
| M3 | `scene-manager.ts` | 重构 | **彻底删除** 30+ 方法（含 8 setSky* + 11 setCloud*） + 8+ 字段；不保留 thin proxy（DA-3 用户决策 B） |
| M4 | `scene-manager.ts (init/registerAll)` | 重构 | `registerAll` 改 `use` 链式入口（D-9） |
| M5 | `index.ts (web-engine 入口)` | 修改 | 调用方采用 `use(...).start(...)` |
| M6 | **`DebugPanel.vue`** | **重构** | **26 处** `props.sceneManager.setXxx` → `SkyModule.setX(ctx, v)` / `CloudModule.setX(ctx, v)`（DA-3 用户决策 B） |
| D1 | `adapters/cloud-animation-module-adapter.ts` | **删除** | Cargo Cult 清理（ADR-3） |
| D2 | `adapters/index.ts` | 修改 | 移除 cloud-animation-module-adapter 导出 |
| D3 | 3 个 demo JSON | 修改 | 删除 `lighting.cloud.enabled: true` 行（D-6） |

### 4.2 测试影响

- **新增**：5 个模块单测（每模块 register 后 `getModule` 取 state 验证）
- **新增**：集成测试 — `WebEngine.use(...).start()` 流程
- **回归**：现有 demo 场景视觉一致性（AC-质量）

---

## 5. 技术决策记录 (ADR)

### ADR-1: assertModuleRegistered 工具落位

- **决策**：放在 `types/ecs.ts`，与 `getModule` / `removeModuleState` 同族导出
- **备选**：新建 `light/guards.ts`（局部）
- **理由**：通用工具应在 ECS 原语层；后续其他大模块同样可复用
- **状态**：✅ 建议采纳，待用户确认

### ADR-2: 仅 Light 接入 D-8 throw 风格，旧模块保持 tryReadState 静默

- **决策**：D-8 仅约束 Light 4 子模块 + LightModule 静态 API；RendererModule/ViewportModule 现有 `tryReadState` 静默风格**不改动**
- **理由**：避免改造影响面扩散；后续若需统一，单开 REQ
- **状态**：✅ 已锁定（继承自 R1）

### ADR-3: 删除 CloudAnimationModuleAdapter（Cargo Cult 清理）

- **决策**：整文件删除 `adapters/cloud-animation-module-adapter.ts`，逻辑直接吸收到 `CloudModule.update`
- **理由**：该 adapter 是历史包装层（仅函数指针包装），CloudModule 自身已是 IEngineModule，无需双层
- **状态**：✅ 锁定

### ADR-4: sun position 按需重算（仅在 setElevation/setAzimuth 时）

- **决策**：SkyModule 不实现 `update`；sun.position 仅在 `setElevation` / `setAzimuth` / `updateUniforms` 调用时重算
- **理由**：调用频率低；每帧 update 无意义开销；与现有 `updateSkyUniforms` 按需语义一致
- **状态**：✅ 建议采纳，待用户确认

### ADR-5: WebEngine.use(...).start(...) 链式注册

- **决策**：新增 `use(module): this` 链式 API + `start(config)` 集中 register；废弃外部直接调用 `registerAll`
- **理由**：D-9 锁定方案 A；调用方表达力清晰，模块顺序由 `use` 调用顺序保证
- **状态**：✅ 锁定

### ADR-6: Breaking 立即删除 sceneManager.setSky*/setCloud*（DA-3 用户决策 B）

- **决策**：✅ **立即 Breaking 删除** sceneManager 的全部 19 个 setSky*/setCloud* 方法，**不保留 thin proxy**
- **同步改造**：`DebugPanel.vue` 26 处调用同步迁移到 `SkyModule.setX(props.sceneManager.gameContext, v)` / `CloudModule.setX(...)`
- **理由（用户决策原文）**：改造干净彻底，避免遗留 `@deprecated` 技术债；与 PRD §6.1 Breaking 范式一致
- **状态**：✅ **用户决策锁定（2026-04-27）**

### ADR-7: SkyConfig.enabled 同步删除（DA-4 用户决策 A）

- **决策**：✅ **同步删除** `SkyConfig.enabled`，与 CloudConfig 对称
- **同步改造**：`types/gs.ts` SkyConfig 删除 `enabled?: boolean` 字段；demo 配置 grep 已验证 0 影响
- **理由（用户决策原文）**：与 D-6 对称，认知统一；demo 中 0 写法影响
- **状态**：✅ **用户决策锁定（2026-04-27）**

---

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | design | high | likely | DA-3：sceneManager thin proxy 保留 vs 立即删除（影响 DebugPanel.vue 26 处调用迁移工作量） | mitigate | ✅ 用户决策 B：立即 Breaking 删除；DebugPanel.vue 26 处 IMPLEMENT 阶段同步迁移；新增 M6 改动项 | mitigated |
| RISK-DA002 | design | medium | possible | DA-4：SkyConfig.enabled 是否同步删除（与 CloudConfig 对称性） | mitigate | ✅ 用户决策 A：同步删除；demo 中 0 写法 | mitigated |
| RISK-DA003 | design | low | possible | DA-1：assertModuleRegistered 落位 types/ecs.ts vs 局部 guards.ts | mitigate | 建议 types/ecs.ts；不影响功能 | open |
| RISK-DA004 | design | low | unlikely | DA-2：sun 是否每帧 update | mitigate | 建议按需重算；ADR-4 已固化 | mitigated |
| RISK-DA005 | integration | medium | possible | WebEngine.use().start() 与现有 SceneManager.bootstrap()/init() 调用链整合 — 是否破坏现有 viewer-plugin-harness 调用入口 | mitigate | 保留 bootstrap 兼容路径；新调用方走 use().start() | open |
| RISK-DA006 | technical | medium | possible | LightModule.init 内主动 `engine.register(子模块)`（递归 register）— 现有 `register` async 链是否能正确 await（CORR-007） | mitigate | 子模块 register 在 LightModule.init 中 await；priority 不影响 init 链路（init 是注册顺序触发） | open |
| RISK-DA007 | scope | low | likely | scene-manager 仍保留大量未迁移的 Manager 调用（physics/debug/npc/character...） | accept | 不在本需求范围（D-4 P0 仅 Light） | accepted |
| RISK-DA008 | regression | medium | likely | DebugPanel.vue 26 处迁移可能遗漏 / 调用错 ctx — 调试面板回归视觉差异 | mitigate | IMPLEMENT 阶段强制手动触发全部 sky 6 项 + cloud 9 项 + ambient 2 项；与现状对比无差异 | open |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |        |          |
medium  | 🟡DA008 | 🟡DA005   |
        |        | 🟡DA006   |
low     | 🟢DA007 | 🟢DA003   | 🟢DA004
```

🟡 IMPLEMENT 阶段重点关注 / 🟢 接受或已缓解 / ✅ 已通过用户决策关闭：DA001 / DA002 / DA004

### 6.3 用户决策记录（2026-04-27）

| RISK-ID | 用户选择 | 影响 |
|---------|---------|-----|
| **RISK-DA001 (DA-3)** | **B：立即 Breaking 删除** | sceneManager 删除 19 个 setSky*/setCloud* + DebugPanel.vue 26 处迁移；新增 M6 改动项 + RISK-DA008 回归风险 |
| **RISK-DA002 (DA-4)** | **A：同步删除 SkyConfig.enabled** | types/gs.ts SkyConfig 删除 `enabled?` 字段；demo 0 影响 |

### 6.4 已缓解的风险

- ✅ **RISK-DA001** (DA-3)：用户决策 B → mitigated；新增 IMPLEMENT 阶段 26 处迁移子任务
- ✅ **RISK-DA002** (DA-4)：用户决策 A → mitigated
- **RISK-DA003** (DA-1)：建议 `types/ecs.ts`，不影响功能演化
- **RISK-DA004** (DA-2)：ADR-4 已固化按需重算
- **RISK-DA005** (WebEngine 入口整合)：bootstrap 路径保留兼容
- **RISK-DA006** (递归 register)：依赖现有 async register 链路（CORR-007 已验证）
- **RISK-DA007** (scope 限定)：D-4 P0 范围已锁定
- **RISK-DA008** (DebugPanel 回归)：IMPLEMENT 阶段强制手动回归 17 项调试面板

---

## 7. Phase 08 前置条件 Checklist

- [x] 04_design_tech-design.md 生成 v1.1.0
- [x] §6 风险评估章节完整（八维度扫描）
- [x] high 风险已用户决策关闭（RISK-DA001 → mitigated）
- [x] medium 风险已用户决策关闭（RISK-DA002 → mitigated）
- [x] risks.json 待更新（RISK-DA001/DA002 状态变更 + decisionRecord + 新增 RISK-DA008 回归风险）
- [x] ADR-6 / ADR-7 用户确认锁定（2026-04-27）
- [x] 影响清单 §4.1 新增 M6 改动项（DebugPanel.vue 26 处迁移）
- [ ] **进入 Phase 08 DESIGN_TASKS**：基于 v1.1.0 设计拆分实现任务列表

---

**Phase 07 v1.1.0 — 用户决策已落定，所有 high/medium 风险关闭，可进入 Phase 08。**

---

# §8~§11 v1.2.0 增量设计（DEC-20260427-001 范围扩展）

> **范围背景**: 用户在 Phase 11 ACK 后提出「setupLights 合并到 LightModule」，本节增量设计 HdriModule + PointLightModule 2 个新子模块，并定义 scene-manager 彻底清理路径。  
> **设计输入**: `artifacts/06-design-explore-v2.md` 的 6 项设计抉择 + 4 项新增风险  
> **不重复定义**: 第 0 章经验记忆 / 第 2 章现有代码分析 / 第 3 章 LightModule/4 子模块契约等 v1.1.0 已定稿内容。

---

## §8 HdriModule — 环境贴图子模块

### §8.1 职责

- 管理 `scene.environment` / `scene.background`（HDRI 环境贴图）
- 按 `lighting.hdri` 配置自动加载生产 HDRI（支持 `.hdr` / `.hdr.jpg` / `.ktx2` 三种格式）
- 提供 12 个静态 API（原 scene-manager public）供 DebugPanel 运行时调节
- 管理 Debug HDRI 加载/卸载（用户在 DebugPanel 上传本地 HDR 文件调试）

### §8.2 模块基本信息

| 维度 | 值 |
|------|---|
| **name** | `'hdri'` |
| **priority** | `59` — 先于 LightModule (60)，保证环境贴图在任何光源创建前就绪（scene.environment 影响 PBR 材质渲染） |
| **state 接口** | `HdriState` |
| **注册时机** | LightModule.init 内按 `lighting.hdri` 字段存在性决策 register |
| **文件位置** | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/hdri/hdri-module.ts` |

### §8.3 `HdriState` 类型

```ts
export interface HdriState {
  /** 生产路径加载的 HDRI 纹理（loadHDRI 成功后） */
  environment: THREE.Texture | null;
  /** Debug 路径加载的 HDRI 纹理（对应旧 debugUltraHDRTexture） */
  debugTexture: THREE.Texture | null;
  /** Debug 加载前的原始 scene.background 快照（用于 removeDebugUltraHDR 还原） */
  originalBackground: THREE.Color | THREE.Texture | null;
  /** Debug 加载前的原始 scene.environment 快照 */
  originalEnvironment: THREE.Texture | null;
}
```

### §8.4 生命周期

```ts
export class HdriModule implements IEngineModule<HdriState> {
  readonly name = 'hdri';
  readonly priority = 59;

  create(_ctx, _loader, _engineCtx): HdriState {
    return { environment: null, debugTexture: null, originalBackground: null, originalEnvironment: null };
  }

  async init(context: EngineContext): Promise<() => void> {
    const { gameContext, configManager } = context;
    const lighting = configManager.getLightingConfig() as LightingConfig | undefined;

    // 按 lighting.hdri 字段决策加载（字段存在即启用）
    if (lighting?.hdri?.url) {
      await HdriModule.loadHDRI(gameContext, lighting.hdri);
    }

    return () => {
      // cleanup：清理 scene.environment / scene.background（由 RendererModule 提供 scene 引用）
      HdriModule.cleanupScene(gameContext);
    };
  }

  dispose(ctx: GameContext): void {
    const state = getModule<HdriState>(ctx, hdriModule);
    state.environment?.dispose();
    state.debugTexture?.dispose();
    removeModuleState(ctx, hdriModule);
  }

  // === 静态 API（12 个，对应原 scene-manager public API）===
  static async loadHDRI(ctx: GameContext, config: HDRIConfig): Promise<void>;
  static async loadDebugUltraHDR(ctx: GameContext, url?: string, fileName?: string): Promise<void>;
  static removeDebugUltraHDR(ctx: GameContext): void;
  static setEnvironmentIntensity(ctx: GameContext, intensity: number): void;
  static getEnvironmentIntensity(ctx: GameContext): number;
  static setHDRIBackground(ctx: GameContext, show: boolean): void;
  static isHDRIBackgroundEnabled(ctx: GameContext): boolean;
  static setBackgroundBlurriness(ctx: GameContext, blurriness: number): void;
  static getBackgroundBlurriness(ctx: GameContext): number;
  static setBackgroundIntensity(ctx: GameContext, intensity: number): void;
  static getBackgroundIntensity(ctx: GameContext): number;
  static getHDRIConfig(ctx: GameContext): HDRIConfig | undefined;
  static hasHDRIEnvironment(ctx: GameContext): boolean;

  // === 内部辅助（从 scene-manager 迁来的 4 个 private loader）===
  private static loadRGBEHDR(ctx, url): Promise<THREE.Texture>;
  private static loadUltraHDR(ctx, url): Promise<THREE.Texture>;
  private static loadFastHDR(ctx, url): Promise<THREE.Texture>;
  private static cleanupScene(ctx: GameContext): void;
}
```

### §8.5 设计要点

1. **priority=59** — 比 LightModule (60) 早 1 优先级。因为 scene.environment 一旦设置，后续所有 Mesh 的 PBR 材质（包括 ambient/directional 照亮的物体）都会读取这个环境贴图做反射/折射计算；必须在任何光源实例化之前就绪。
2. **所有 static API 首参 ctx** — 严格遵循 EVOL-20260423-005；通过 `getModule(ctx, hdriModule)` + `getModule(ctx, rendererModule)` 访问 state 和 scene。
3. **3 个 loader 分派逻辑**：原 scene-manager.loadHDRI 60 行按后缀分派逻辑完整迁入 static `loadHDRI`；3 个具体 loader 改造为 `Promise<Texture>` 返回值形式，便于主入口 async/await。
4. **DebugPanel 下载本地 HDR** 的 `loadDebugUltraHDR` 路径独立于生产 loadHDRI，使用单独字段 `debugTexture` 与 `originalBackground/originalEnvironment` 快照机制保证 `removeDebugUltraHDR` 能完整还原。
5. **无 update()**：HDRI 无每帧逻辑（环境贴图是静态资源，只有 DebugPanel 主动调节参数）。

---

## §9 PointLightModule — 点光源子模块

### §9.1 职责

- 按 `lighting.points[]` 配置批量创建 `THREE.PointLight` 并挂载到 lightGroup
- 生命周期管理（init 创建 / cleanup 移除 / dispose 清理 state）
- **无运行时调节需求**（DebugPanel 当前未调用 PointLight 相关 API，保持简化设计）

### §9.2 模块基本信息

| 维度 | 值 |
|------|---|
| **name** | `'pointLight'` |
| **priority** | `64` — 晚于 directional (63)，早于 cloud (81)；在主光源体系之后 |
| **state 接口** | `PointLightState` |
| **注册时机** | LightModule.init 内按 `lighting.points?.length > 0` 决策 register |
| **文件位置** | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/point-light/point-light-module.ts` |

### §9.3 `PointLightState` 类型

```ts
export interface PointLightState {
  /** 按配置创建的所有点光源（name → light 映射，支持 D-7 后者覆盖语义） */
  lights: Map<string, THREE.PointLight>;
}
```

### §9.4 生命周期

```ts
export class PointLightModule implements IEngineModule<PointLightState> {
  readonly name = 'pointLight';
  readonly priority = 64;

  create(_ctx, _loader, _engineCtx): PointLightState {
    return { lights: new Map() };
  }

  async init(context: EngineContext): Promise<() => void> {
    const { gameContext, configManager } = context;
    const lighting = configManager.getLightingConfig() as LightingConfig | undefined;
    const points = lighting?.points ?? [];

    if (points.length === 0) {
      // defensive: LightModule 已按 .length > 0 决策 register，但保持幂等
      return () => {};
    }

    const state = getModule<PointLightState>(gameContext, pointLightModule);
    const lightState = getModule<LightState>(gameContext, lightModule);

    for (const config of points) {
      const name = config.name || `__point_${state.lights.size}`;
      const existing = state.lights.get(name);
      if (existing) {
        lightState.lightGroup.remove(existing);  // D-7 后者覆盖
      }
      const light = createPointLight(config);  // 从 scene-manager 迁来的纯函数
      state.lights.set(name, light);
      lightState.lightGroup.add(light);
    }

    console.log(`[PointLightModule] init done: ${state.lights.size} lights = [${[...state.lights.keys()].join(', ')}]`);

    return () => {
      // cleanup: 从 lightGroup 移除所有点光源
      state.lights.forEach(light => lightState.lightGroup.remove(light));
      state.lights.clear();
    };
  }

  dispose(ctx: GameContext): void {
    removeModuleState(ctx, pointLightModule);
  }
}

// 纯函数辅助（从 scene-manager.createPointLight 迁来，不再依赖 this）
function createPointLight(config: PointLightConfig): THREE.PointLight {
  const color = parseColor(config.color, 0xffffff);
  const intensity = config.intensity ?? 1.0;
  const distance = config.distance ?? 0;
  const decay = config.decay ?? 2;
  const light = new THREE.PointLight(color, intensity, distance, decay);
  light.position.set(config.position.x, config.position.y, config.position.z);
  if (config.castShadow) light.castShadow = true;
  return light;
}
```

### §9.5 设计要点

1. **priority=64** — 放在 directional (63) 之后；PointLight 属于补充性/点缀性光源，不如 directional 关键。
2. **Map<name, light>** — 与 DirectionalModule 的 Map 结构对称（D-7：后者 name 冲突覆盖前者），保证配置变更时增量 diff 可行。
3. **无 static API** — 当前 DebugPanel 和其他外部代码未调用任何 PointLight 运行时 API；YAGNI 原则下不预先暴露。后续若需运行时调节可在本模块追加 static `setIntensity(ctx, name, v)` 等。
4. **`createPointLight` 纯函数化** — 不再是 class private method，不依赖 `this.scene.add()`；由 init 内显式挂载到 `lightGroup`（与 ambient/directional 模式一致）。
5. **`parseColor` 复用** — 从 `light/color-utils.ts` 导入（Phase 10 D1 时已抽出的公共工具）。
6. **无每帧 update()**。

---

## §10 API 迁移映射表（DebugPanel 12 处改造）

### §10.1 原 scene-manager 方法 → HdriModule 静态 API 对照

| # | 原 scene-manager 方法 | 新 HdriModule 静态 API | DebugPanel 调用行 |
|---|----------------------|----------------------|-------------------|
| 1 | `sceneManager.getHDRIConfig()` | `HdriModule.getHDRIConfig(ctx)` | 1035 |
| 2 | `sceneManager.hasHDRIEnvironment()` | `HdriModule.hasHDRIEnvironment(ctx)` | 1041, 1052 |
| 3 | `sceneManager.getEnvironmentIntensity()` | `HdriModule.getEnvironmentIntensity(ctx)` | 1045, 1056 |
| 4 | `sceneManager.isHDRIBackgroundEnabled()` | `HdriModule.isHDRIBackgroundEnabled(ctx)` | 1046, 1057 |
| 5 | `sceneManager.getBackgroundBlurriness()` | `HdriModule.getBackgroundBlurriness(ctx)` | 1047, 1058 |
| 6 | `sceneManager.getBackgroundIntensity()` | `HdriModule.getBackgroundIntensity(ctx)` | 1048, 1059 |
| 7 | `sceneManager.loadDebugUltraHDR(url, fileName)` | `HdriModule.loadDebugUltraHDR(ctx, url, fileName)` | 1390 |
| 8 | `sceneManager.removeDebugUltraHDR()` | `HdriModule.removeDebugUltraHDR(ctx)` | 1401 |
| 9 | `sceneManager.setEnvironmentIntensity(v)` | `HdriModule.setEnvironmentIntensity(ctx, v)` | 1418 |
| 10 | `sceneManager.setHDRIBackground(v)` | `HdriModule.setHDRIBackground(ctx, v)` | 1424 |
| 11 | `sceneManager.setBackgroundBlurriness(v)` | `HdriModule.setBackgroundBlurriness(ctx, v)` | 1430 |
| 12 | `sceneManager.setBackgroundIntensity(v)` | `HdriModule.setBackgroundIntensity(ctx, v)` | 1436 |

### §10.2 ctx 获取方式

DebugPanel 获取 ctx 方式与 D2 阶段一致 — 通过 `props.sceneManager.ctx` getter（Phase 10 已新增的 public getter）。调用形如：

```ts
// 原：
hdriParams.intensity = props.sceneManager.getEnvironmentIntensity();

// 新：
hdriParams.intensity = HdriModule.getEnvironmentIntensity(props.sceneManager.ctx);
```

### §10.3 错误防护

所有 HdriModule 静态 API 内部通过 `assertModuleRegistered(ctx, hdriModule)` 守卫（ADR-1）。若 `lighting.hdri` 缺失（HdriModule 未 register），则任何调用都会在开发期立即 throw 明确的 "HdriModule not registered — check lighting.hdri config" 错误，便于定位。

**特殊情况处理**：
- `loadDebugUltraHDR` 在 HdriModule 未 register 时抛错 → DebugPanel 应先隐藏"加载 HDR"按钮（通过 `getHDRIConfig` 返回 undefined 判断）。**本改动已包含在 D6 任务中**。

---

## §11 架构决策记录（ADR 增量）

### ADR-8 — HDRI 作为独立子模块 vs 合并到 AmbientModule

**Context**: HDRI 提供的环境光本质上是"一种全方位环境光"，与 AmbientModule 功能有一定重叠（都影响 PBR 材质的环境反射）。是否将 HDRI 功能合并到 AmbientModule 内部？

**Decision**: **独立为 HdriModule 子模块（A 方案）**

**Rationale**:
1. **语义分离**：AmbientConfig 管的是 "uniform color ambient light"（单色环境光，对应 `THREE.AmbientLight`），HDRI 管的是 "image-based environment"（基于图像的环境光，`scene.environment`）。Three.js 文档中这两者是独立概念。
2. **代码规模**：HDRI 含 12 个 public API + 4 个 loader + 3 个字段（~250 行）；塞进 AmbientModule 会让 AmbientModule 膨胀 3 倍。
3. **独立演化**：HDRI 的未来演化路径（如预计算 irradiance map / 多 HDRI 混合切换）与 ambient 的"单色光"演化完全不同。
4. **priority 差异**：HDRI 需要比 LightModule 更早 register（priority=59），而 ambient 是 LightModule 的子模块（priority=61）；priority 语义上不兼容合并。

**Status**: Accepted

---

### ADR-9 — PointLightModule 简化设计（无 static API）

**Context**: DirectionalModule 提供了 `addLight / removeLight / updateLight` 等 static API 支持运行时增删；PointLight 是否需要同等 API？

**Decision**: **暂不实现任何 static API（YAGNI）**

**Rationale**:
1. **无调用方**：全代码库 grep `setPoint* / getPoint* / addPointLight / removePointLight` 无任何命中
2. **DebugPanel 无 PointLight 面板**：无需运行时调节
3. **保持简化**：~60 行精简实现；若未来有需求，可在 PointLightModule 内平滑追加 static API（不破坏既有 state 结构）

**Status**: Accepted  
**Revisit Trigger**: DebugPanel 新增 PointLight 调节面板 / 外部业务代码需要动态增删 PointLight 时

---

## §12 RISK-DA 新增风险登记（v1.2.0）

### RISK-DA009 — DebugPanel HDRI 12 处迁移回归风险

| 维度 | 内容 |
|------|------|
| **类别** | regression |
| **严重度** | medium |
| **概率** | likely |
| **描述** | DebugPanel.vue 12 处 HDRI 调用二次迁移（从 `sceneManager.xxx` 改为 `HdriModule.xxx(ctx)`）可能遗漏或错传 ctx；调试面板 HDRI 面板回归视觉差异 |
| **影响** | 若任一处迁移失败：HDRI 调节面板对应项无效或运行时 throw；用户无法调节 HDRI 参数 |
| **缓解** | Phase 11 自检强制 T2 新增 HDRI 6 项手动回归：intensity slider / background toggle / blurriness slider / bg intensity slider / "加载 HDR 文件"按钮 / "移除 HDR"按钮；每项点击后 console 0 error + 视觉变化正确 |
| **状态** | open（Phase 11 验证后转 mitigated） |
| **衍生自** | DEC-20260427-001 用户范围扩展决策 |

### RISK-DA010 — debugUltraHDRTexture 归属决策

| 维度 | 内容 |
|------|------|
| **类别** | design |
| **严重度** | medium |
| **概率** | certain |
| **描述** | 原 scene-manager 的 `debugUltraHDRTexture / originalBackground / originalEnvironment` 3 字段如何归属：A) HdriModule.state 的字段 B) 抽出 DebugHdriModule 子模块 C) 保留在 scene-manager |
| **决策** | **A：HdriModule.state 字段**（§8.3 已定） |
| **决策理由** | 3 个字段构成"Debug HDR 加载的状态快照"，与 HDR 生产加载 (`environment` 字段) 属于同一概念域（HDR 资源管理）；拆分 DebugHdriModule 会造成"调 loadDebugUltraHDR 时同时依赖 2 个模块"的 API 割裂 |
| **状态** | resolved |

### RISK-DA011 — HDRI 是否永远 register（BUG-002 语义延伸）

| 维度 | 内容 |
|------|------|
| **类别** | integration |
| **严重度** | medium |
| **概率** | possible |
| **描述** | BUG-002 修复确立"ambient/directional 永远 register"的兜底语义。HDRI 是否同等处理？选项：A) 字段存在即 register（纯装饰语义）B) 永远 register（BUG-002 兜底延伸） |
| **决策** | **A：字段存在即 register**（§8.4 已定） |
| **决策理由** | 1) HDRI 无配置时场景应是"无环境反射"而非"死黑"，ambient+directional 已保证人物可见；2) HDRI 加载是重 IO（~MB 级纹理），永远 register 没有加载动作仍会创建空 HdriModule.state 造成额外内存开销；3) DebugPanel 的「加载 HDR」按钮已通过 `getHDRIConfig` + `hasHDRIEnvironment` 双重判断 UI 可见性，未 register 时按钮本就不会出现 |
| **风险残留** | 用户如果在 `lighting.hdri` 未配置的场景中试图从 DebugPanel 加载本地 HDR → HdriModule 未 register → assertModuleRegistered throw |
| **缓解** | D6 任务中，DebugPanel 在 HdriModule 未 register 时（通过 try/catch getHDRIConfig）隐藏 HDR 相关整个面板区块 |
| **状态** | resolved |

### RISK-DA012 — loadHDRI 分派逻辑是否拆分

| 维度 | 内容 |
|------|------|
| **类别** | scope |
| **严重度** | low |
| **概率** | unlikely |
| **描述** | loadHDRI 60 行代码按后缀分派 3 个 loader；是否保持单方法或拆为 3 个子函数 |
| **决策** | **沿用原结构** — 主 loadHDRI 内部分派到 3 个 private static `loadRGBEHDR / loadUltraHDR / loadFastHDR` |
| **理由** | 与 scene-manager 原结构 1:1 迁移，降低回归风险；3 个 loader 各自的 loader 配置（transcoderPath / dataType 等）独立，拆分反而更清晰 |
| **状态** | resolved |

---

## §13 设计抉择登记（v1.2.0）

| 决策 ID | 问题 | 决定 |
|---------|------|------|
| **DA-5** | HdriModule priority | **59**（先于 LightModule=60） |
| **DA-6** | PointLightModule priority | **64**（晚于 directional=63） |
| **DA-7** | HDRI 是否永远 register | **A 字段存在即 register**（见 RISK-DA011） |
| **DA-8** | debugUltraHDRTexture 归属 | **A HdriModule.state**（见 RISK-DA010） |
| **DA-9** | 是否彻底删除 setupLights() | **A 彻底删除**（与 D1 Breaking 精神一致） |
| **DA-10** | API 迁移接口命名 | **A 静态方法 `HdriModule.xxx(ctx, ...)`**（EVOL-20260423-005 统一范式） |

**用户确认需求**：DA-5~DA-10 均基于既有进化记忆 / BUG-002 经验 / YAGNI 原则自主决策，不阻塞流程。若用户有不同意见请在 ACK 阶段告知。

---

## §14 Phase 08 前置条件 Checklist (v1.2.0)

- [x] 04_design_tech-design.md 更新到 v1.2.0
- [x] §8 HdriModule 完整接口契约
- [x] §9 PointLightModule 完整接口契约
- [x] §10 API 迁移映射表（12 处）
- [x] §11 ADR-8 / ADR-9 锁定
- [x] §12 RISK-DA009~DA012 登记
- [x] §13 DA-5~DA-10 设计抉择自主决策
- [ ] risks.json 更新（追加 RISK-DA009~DA012）
- [ ] **进入 Phase 08 DESIGN_TASKS (v2)**：追加 B7/B8/D6/D7 任务

---

**Phase 07 v1.2.0 — DEC-20260427-001 增量设计已定稿，所有新增风险已决策，可进入 Phase 08 (v2) 任务拆分。**
