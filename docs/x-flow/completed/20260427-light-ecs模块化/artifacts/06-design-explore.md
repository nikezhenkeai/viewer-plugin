# Phase 06 — DESIGN_EXPLORE 现状摸底报告

> **Agent**: design-architect-agent  
> **执行时间**: 2026-04-27 11:40~11:50  
> **搜索预算**: 24 / 50（48%）  
> **输入**: `03_clarify_prd-refined.md` v1.1.0  
> **目标**: 为 Phase 07 DESIGN_ARCHITECT 提供事实基础（不做方案决策）

---

## 0. 进化记忆三层检索结果

| 来源 | 命中条目 | 关键约束（移植到本需求） |
|------|---------|------------------------|
| **L1 长期记忆** | `INIT-002` 管理器架构 / `INIT-006` 数据流 / `ECS-001` ECS 决策 / **`ECS-002` v3.x 模块化模式** | 单例 module / Module.state 唯一通道 / IEngineModule.create 第三参 engineCtx |
| **L2 进化经验** | `EVOL-20260423-001/002` IEngineModule 接口 v2.1 + class 实现 / `EVOL-20260423-005` static API + 首参 ctx / `EVOL-20260423-007` async register + bootstrap / `EVOL-20260423-008` create 内 new 三大对象 / `EVOL-20260423-003/004/006` 反冗余 / **`EVOL-20260424-003` 禁止 Cargo Cult thirdroom** | LightModule 必须照搬：class + readonly name/priority + create/init/update/dispose；对外 API static + 首参 ctx；register 必须 await；scene 等共享对象走 getModule |
| **L3 归档需求** | `20260422-渲染视口ECS模块` / `20260424-resource机制移除` | 已在 PRD 附录 A 引用，本阶段**确认**所有架构约定继承 |

**结论**：L1+L2+L3 全命中，无新增进化空白；**架构基线已锁定** —— Light 模块设计**100% 复用** RendererModule/ViewportModule 模板，DESIGN_ARCHITECT 不应另起炉灶。

---

## 1. 功能点 → 现状代码映射（P0）

### 1.1 Light 主模块（lightGroup 容器）

> PRD §3.1.2

| 维度 | 现状 | 备注 |
|------|------|-----|
| **是否存在** | ❌ 不存在 lightGroup | 当前 ambient/directional/sky/cloud 全部直接 `this.scene.add(...)` |
| **挂载点** | `scene-manager.ts:1558,1670,1691,1704,3029,3142` | 6 处直接操作 scene |
| **新建方向** | LightModule.create 内 `new THREE.Group()` 命名 'LightGroup' → `scene.add(lightGroup)` → 子模块挂到 lightGroup | 与 viewport-module / renderer-module create 范式一致 |

### 1.2 SkyModule（含 sun 默认值 — D-5）

> PRD §3.1.2 / §3.1.8

| 维度 | 现状代码定位 | 行数 |
|------|------------|-----|
| 字段 | `private sky: Sky \| null` / `sunPosition: THREE.Vector3` / `skyParams = {turbidity, rayleigh, mieCoefficient, mieDirectionalG, elevation, azimuth}` | scene-manager:156-165 |
| import | `import { Sky } from 'three/examples/jsm/objects/Sky.js'` | scene-manager:5 |
| 创建 | `setupSky(config)` → `new Sky() + sky.scale.setScalar(450000) + scene.add(sky)` | scene-manager:3007-3035 |
| Uniforms | `updateSkyUniforms()` 内置「球坐标→笛卡尔」太阳位置算法 | scene-manager:3040-3057 |
| 调节 API | `setSkyTurbidity / setSkyRayleigh / setSkyMieCoefficient / setSkyMieDirectionalG / setSkyElevation / setSkyAzimuth / setSkyParams / getSkyParams / isSkyEnabled` | scene-manager:1080-1191（13 个方法） |
| **sun 字段** | ❌ 类型 `SkyConfig` 中**没有** sun 字段（gs.ts:613-628） | **新增点**（D-5）：需扩展 SkyConfig.sun + 内部新建 THREE.DirectionalLight 跟随 sunPosition |

**SkyConfig 现状字段**（gs.ts:613）：`enabled? / turbidity? / rayleigh? / mieCoefficient? / mieDirectionalG? / elevation? / azimuth?`
- ⚠️ **`enabled` 字段** 当前存在；本需求未涉及 D-6 同等清理 sky.enabled，但 D-5 的「字段存在=register」语义建议同步删除（**待 DESIGN_ARCHITECT 决策**）。

### 1.3 CloudModule（删除 enabled — D-6）

> PRD §3.1.3 / §3.1.8 / §5.3

| 维度 | 现状代码定位 | 行数 |
|------|------------|-----|
| 字段 | `cloudGroup: THREE.Group \| null` / `cloudParams = {count, height, heightVariation, spread, opacity, scale, color, speed, animate}` / `cloudAnimationEnabled` | scene-manager:168-180 |
| 创建主入口 | `setupCloud(config)` → `createCloudGroup()` | scene-manager:3065-3090 |
| 云组创建 | `createCloudGroup()` 内 N 个 `THREE.Sprite` + 自定义 Canvas 纹理 | scene-manager:3095-3143 |
| 云纹理生成 | `generateCloudTexture()` 程序化绘制 10 个 bubble 椭圆 | scene-manager:3149-3203 |
| 云销毁 | `removeCloudGroup()` 遍历 dispose material/map | scene-manager:3208-3220+ |
| 云动画（每帧） | `updateCloudAnimation(dt)` 在 `animate()` 中硬编码调用 | scene-manager:1196-1213, 313 |
| 调节 API | `setCloudCount / setCloudHeight / setCloudHeightVariation / setCloudSpread / setCloudOpacity / setCloudScale / setCloudColor / setCloudSpeed / setCloudAnimate / setCloudParams / getCloudParams / enableCloud / disableCloud / isCloudEnabled` | scene-manager:1218-1406（14 个方法） |
| **既有 Adapter** | `CloudAnimationModuleAdapter`（priority=81，包装 updateCloudAnimation 函数） | adapters/cloud-animation-module-adapter.ts |
| **enabled 引用** | `setupCloud()` / `setupSky()` 都有 `config.enabled === false` 判断 | scene-manager:3008, 3066, 2991, 2997 |

**Cargo Cult 风险点提示**：现有 `CloudAnimationModuleAdapter` 是历史 adapter（仅包装函数指针）。Phase 07 应**直接吸收**到 CloudModule 的 update() 中，**删除该 adapter** 文件。

**JSON 配置中 `cloud.enabled: true` 实际写法清单**（D-6 IMPLEMENT 清理范围）：
- `packages/scene-operator-template/h5/public/config/proj_chinese_garden/model.meta.region_replace_spark_npc.json:169`
- `packages/scene-operator-template/h5/public/config/proj_chinese_garden/model.meta.region_replace_spark_npc-v3.json:53`
- `packages/scene-operator-template/h5/public/config/proj_chinese_garden/model.meta.region_replace_spark_npc-v2.json:53`

⚠️ **需 IMPLEMENT 阶段（Phase 10）一并删除上述 3 处 `"enabled": true` 行**。

### 1.4 AmbientModule

> PRD §3.1.4

| 维度 | 现状代码定位 | 行数 |
|------|------------|-----|
| 创建 | `setupAmbientLight(lightingConfig)` → `new THREE.AmbientLight(color, intensity) + scene.add` | scene-manager:1552-1560 |
| 字段 | 无私有字段（局部变量） | — |
| 调节 API | ❌ **当前无** setAmbient* 方法 | **新增点**：`setColor / setIntensity` |
| 默认值 | `color = parseColor(?, 0xffffff)`, `intensity = ?? 0.8` | scene-manager:1554-1555 |
| AmbientLightConfig 类型 | `{ color?: ColorValue; intensity?: number }` | gs.ts:475-480 |

### 1.5 DirectionalModule（含 name 重复处理 — D-7）

> PRD §3.1.5

| 维度 | 现状代码定位 | 行数 |
|------|------------|-----|
| 创建单盏 | `createDirectionalLight(config)` 支持 position/direction+distance、shadow.enabled、shadow.camera/bias/normalBias | scene-manager:1631-1673 |
| 数组遍历创建 | `setupLights()` 中 `for (config of lightingConfig.directional) createDirectionalLight(config)` | scene-manager:2974-2980 |
| 字段 | 无私有 lights Map（创建后即丢失引用） | — |
| 调节 API | ❌ **当前无** 任何 setDirectional* 方法 | **新增点**：`getLight / setLightColor / setLightIntensity / setLightDirection / addLight / removeLight` |
| 默认方向光 | `createDefaultDirectionalLights()` 在 `setupLights()` 无 lighting 配置时使用 | scene-manager:1701-1714+ |
| name 处理 | ✅ DirectionalLightConfig 已有 `name?` 字段；当前**未做**重复检测 | gs.ts:526-541 |

### 1.6 大模块按需注册（D-9 — 链式 use）

> PRD §3.1.6 / §5.2

| 维度 | 现状 | 备注 |
|------|------|-----|
| **WebEngine.use()** | ❌ **不存在** | scene-manager 充当 WebEngine 角色，没有 use() 方法 |
| 现有注册方式 | `await this.registerAll([this.rendererModule, this.viewportModule])` 在 `init()` 内**硬编码** | scene-manager:2871 |
| `register` 签名 | `public async register(module): Promise<void>` 已 async（CORR-007） | scene-manager:617-678 |
| `registerAll` 签名 | `public async registerAll(modules: IEngineModule<object>[]): Promise<void>` 串行 await | scene-manager:678 |
| `bootstrap()` | `public async bootstrap()` → `await this.init()` | scene-manager:247-249 |
| **新增点** | `use(module): this` 链式 + `start(config)` 内集中按 use 顺序调用 register | DESIGN_ARCHITECT 输出契约 |

### 1.7 子模块未注册时静态 API throw（D-8）

> PRD §3.1.2~5 全部静态 API

| 维度 | 现状参考 | 备注 |
|------|---------|-----|
| 现有 RendererModule 静态 API | `tryReadState(ctx)` 内部 try-catch；**未命中返回 null + 静默** | renderer-module.ts:160, 175, 186, 194, 200, 221 |
| 现有 ViewportModule 静态 API | 同 `tryReadState` 风格静默 | viewport-module.ts:212, 296 |
| **决策对比** | D-8 要求**throw**而非静默 → 与现有 RendererModule/ViewportModule 不一致 | **抽象点**：DESIGN_ARCHITECT 应在 `types/ecs.ts` 增 `assertModuleRegistered<T>(ctx, module, configPath)` 工具，Light 子模块全部接入；旧两模块**保持兼容**（不强制改造，避免影响范围扩散） |

---

## 2. 架构基线（继承自 ECS-002 + EVOL-20260423-* 系列）

### 2.1 IEngineModule v2.3 接口（types/engine.ts）

```typescript
interface IEngineModule<State extends object> {
  readonly name: string;
  readonly priority: number;
  create?(ctx, loader, engineCtx?): State | Promise<State>;
  init?(ctx: EngineContext): void | (()=>void) | Promise<...>;
  update(dt, ctx: EngineContext): void;
  dispose(ctx: EngineContext): void;
}
```

### 2.2 模块文件骨架（继承 RendererModule 范式）

```typescript
// 1) State interface
export interface XxxModuleState { ... }

// 2) class 实现 + readonly name/priority
export class XxxModule implements IEngineModule<XxxModuleState> {
  readonly name = 'xxx';
  readonly priority = N;

  create(ctx, _loader, engineCtx?): XxxModuleState { ... }
  init?(ctx: EngineContext): ()=>void { ... }
  update(dt, ctx): void { ... }
  dispose(ctx): void { removeModuleState(ctx, xxxModule); }

  // 静态业务 API（首参 ctx）
  static setXxx(ctx: GameContext, ...): void {
    assertModuleRegistered(ctx, xxxModule, 'lighting.xxx');  // D-8
    const state = getModule<XxxModuleState>(ctx, xxxModule);
    ...
  }
}

// 3) 末尾导出单例
export const xxxModule = new XxxModule();
```

### 2.3 优先级建议（priority 数轴）

现有：`viewport=1, physics=10, character=20, npc=30, gaussianSplatting=40, orbitControl=50, cloud=81, debug=90, renderer=999`

Light 模块组建议（待 Phase 07 最终决策）：
- **lightModule**: `priority = 60`（cloud 81 之前；阴影需要先于渲染）
- **ambientModule / skyModule / directionalModule**: 无 update（可任意）；**cloudModule.update**: `priority = 81`（沿用现有）

---

## 3. 影响面（Breaking 改造清单）

| # | 文件 | 改造内容 | 影响 |
|---|------|---------|-----|
| B1 | `scene-manager.ts:156-180` | 删除 `sky/sunPosition/skyParams/cloudGroup/cloudParams/cloudAnimationEnabled` 6 个字段 | 模块化下沉 |
| B2 | `scene-manager.ts:1080-1191` | 删除 13 个 setSky*/getSky* / isSkyEnabled 实例方法 | DebugPanel.vue 受影响 |
| B3 | `scene-manager.ts:1196-1406` | 删除 14 个 setCloud*/getCloud* / enable / disable / isCloudEnabled 实例方法 + updateCloudAnimation | DebugPanel.vue 受影响 |
| B4 | `scene-manager.ts:1552-1714+` | 删除 setupAmbientLight / createDirectionalLight / createPointLight / createDefaultDirectionalLights | setupLights 入口需重写 |
| B5 | `scene-manager.ts:2965-2999` | `setupLights()` 主体替换为 `lightModule.register(ctx)` 触发 | init 流程精简 |
| B6 | `scene-manager.ts:313` | 移除 `this.updateCloudAnimation(dt)` 硬编码调用（迁到 CloudModule.update） | animate() 精简 |
| B7 | `adapters/cloud-animation-module-adapter.ts` | **删除整文件** + adapters/index.ts 同步移除 export | Cargo Cult 清理 |
| B8 | `gs.ts:585-606 CloudConfig` | 删除 `enabled?: boolean` 字段 + 注释 | D-6 类型变更 |
| B9 | `gs.ts:613-628 SkyConfig` | （建议）删除 `enabled?` + 增加 `sun?: { color?; intensity? }` | D-5 类型变更 |
| B10 | `packages/scene-operator-template/h5/src/components/DebugPanel.vue:1083-1287` | 26 处调用 `props.sceneManager.setSky*/setCloud*/enableCloud/disableCloud/isSkyEnabled/isCloudEnabled` 全部迁移到 `SkyModule.setX(ctx, v)` / `CloudModule.setX(ctx, v)` 静态调用 | **最大改造点**（3 个 demo 文件） |
| B11 | 3 个 demo JSON | 删除 `lighting.cloud.enabled: true` 行 | D-6 配置清理 |
| B12 | `scene-manager.ts:2871` | `registerAll([renderer, viewport])` 改为 use 链式 + 增加 `use(lightModule)` | D-9 大模块注册 |

**总计 12 类影响**，其中 B10 最重（DebugPanel.vue 26 处调用迁移）。

---

## 4. 风险信号

| # | 风险 | 来源 | 等级 | 建议 |
|---|------|------|-----|------|
| R1 | RendererModule/ViewportModule 用 `tryReadState` 静默风格，D-8 要求 throw 风格，**两套并存** | §1.7 | low | DESIGN_ARCHITECT 在 PRD §3.1 添加注释「D-8 仅强制 Light 子模块；旧模块保持兼容」 |
| R2 | DebugPanel.vue 26 处调用迁移工作量大 | §3 B10 | medium | IMPLEMENT 阶段需要细分 task；**建议**保留 sceneManager 的 setSky*/setCloud* 作为 thin proxy（一行委派 `SkyModule.setTurbidity(this.gameContext, v)`），减少 demo 改动；待 demo 自然迁移后再删 | 
| R3 | SkyConfig.enabled 与 D-5/D-6 语义不一致（cloud 删了，sky 保留？） | §1.2 | low | 建议同步删 sky.enabled，DESIGN_ARCHITECT 阶段补充澄清 |
| R4 | sun 默认 DirectionalLight 是否需要随 elevation/azimuth 实时旋转，每帧 update 还是仅 register 时计算一次 | §1.2 | low | 建议**仅在 setSkyElevation/setSkyAzimuth 时**触发 sun.position 重算，无需每帧 update；对齐现有 updateSkyUniforms 的「按需」语义 |
| R5 | scene-manager 仍保留大量未迁移的 Manager 调用（physics/debug/npc/character...）；本次仅迁 light，其他保持现状是否会让 scene-manager 持续臃肿？ | scene-manager:276-313 | info | **不在本需求范围**（D-4 P0 = Light 主+4 子全部一轮交付）；告知 Phase 07 不要扩散 |

⚠️ R2 是**关键设计取舍**：是「保留 thin proxy」还是「PRD §6.1 列的 Breaking 删除清单立即执行」？建议 Phase 07 加入此抉择。

---

## 5. 搜索预算账本

| 阶段 | 预算用 | 累计 |
|------|-------|-----|
| 三层记忆检索 | 0（直接 read） | 0 |
| P0-Sky | 4（grep 关键字、字段定位、setupSky 块、import） | 4 |
| P0-Cloud | 5（grep 字段、createCloudGroup、updateCloud、Adapter、JSON enabled） | 9 |
| P0-Ambient | 2（setupAmbientLight、AmbientLightConfig） | 11 |
| P0-Directional | 3（createDirectionalLight、setupLights 数组遍历、DirectionalLightConfig） | 14 |
| P0-WebEngine.use | 3（registerAll、async init、bootstrap） | 17 |
| P0-D-8 静态 API | 2（renderer-module.ts、viewport-module.ts 全文） | 19 |
| 影响面扫描 | 5（DebugPanel 调用、demo JSON、setupLights 主体、ConfigManager getLighting、init() 链路） | 24 |

**24 / 50（48%）**，留余 26 给 Phase 07 DESIGN_ARCHITECT 兜底搜索。

---

## 6. 给 Phase 07 DESIGN_ARCHITECT 的输入清单

1. **架构骨架**：见 §2.2，**100% 复用** RendererModule 模板
2. **必须解决的设计抉择**（4 项）：
   - DA-1：`assertModuleRegistered` 工具放在 `types/ecs.ts` 还是新建 `types/module-guards.ts`
   - DA-2：sun DirectionalLight 是否每帧 update（建议否，按需重算）
   - DA-3：是否保留 sceneManager.setSky*/setCloud* 作为 thin proxy（R2 抉择）
   - DA-4：SkyConfig.enabled 是否同步删除（R3）
3. **WebEngine.use(module).start(config)** 的 ctx/loader 注入时序与现有 `await registerAll` 的关系（D-9）
4. **CloudAnimationModuleAdapter 删除**作为 ADR 单独记录（Cargo Cult 清理）
5. **优先级数值**最终敲定：lightModule=60（建议），cloudModule=81（沿用）

---

**Phase 06 已完成。下一步进入 Phase 07 DESIGN_ARCHITECT，产出 `04_design_tech-design.md`。**
