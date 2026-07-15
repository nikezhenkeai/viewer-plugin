# Phase 06 (v2) — DESIGN_EXPLORE 增量摸底报告（范围扩展）

> **Agent**: design-architect-agent  
> **执行时间**: 2026-04-27 21:20  
> **搜索预算**: 35 / 50（70%，本次增量消耗约 3）  
> **前置决策**: `DEC-20260427-001` — 用户在 Phase 11 ACK 后提出「setupLights 合并到 LightModule」，选定方案 A 纳入本工作流  
> **输入**:  
> - `artifacts/06-design-explore.md`（原始摸底 — 仅覆盖 sky/cloud/ambient/directional 4 子模块）  
> - `04_design_tech-design.md` v1.1.0  
> - `scene-manager.ts` 现状（Phase 10 D1 清理后的残留状态）  
> - `DebugPanel.vue`（Phase 10 D2 迁移后的残留 HDRI 调用）  
> **目标**: 为 Phase 07 (v2) 增量设计提供事实基础，覆盖 HDRI + PointLight 合并范围

---

## 0. 本次增量的边界定义

| 项 | 原始 Phase 06 范围 | 本次 v2 增量范围 |
|----|------------------|----------------|
| 核心立意 | lighting.ambient / lighting.sky / lighting.directional / lighting.cloud → 4 子模块 | **lighting.hdri / lighting.points → 新增 2 子模块** |
| scene-manager 残留 | 已清理 sky 13 方法 + cloud 14 方法 + setupAmbientLight + createDefaultDirectionalLights | 仍保留：setupLights + HDRI 12 方法 + PointLight 2 方法 + 3 字段 |
| DebugPanel 迁移 | 26 处 setSky*/setCloud* → 静态 API | 新增 12 处 HDRI 相关调用待迁移 |
| 测试回归 | T2 DebugPanel 17 项（sky 6 + cloud 9 + ambient 2） | T2 追加 HDRI 6 项（intensity / background toggle / blurriness / intensity / load debug / remove） |

---

## 1. 残留代码现状详尽盘点

### 1.1 `setupLights` 入口（scene-manager.ts:2590~2608）

```ts
private setupLights() {
  const lightingConfig = this.configManager.getLightingConfig();
  if (!lightingConfig) {
    console.log('💡 无 lightingConfig，跳过 HDRI / 点光源设置');
    return;
  }
  // ===== HDRI 环境贴图 =====
  if (lightingConfig?.hdri?.url) {
    this.loadHDRI(lightingConfig.hdri);
  }
  // ===== 点光源 =====
  if (lightingConfig?.points && lightingConfig.points.length > 0) {
    for (const config of lightingConfig.points) {
      this.createPointLight(config);
    }
  }
}
```

**调用点**：`loadScene()` 内（scene-manager.ts:1371，配置加载完成后）。

**观察**：
1. 入口仅 18 行，是**非 ECS 的双轨残留**
2. 逻辑完全是"按字段存在性决策"，与 LightModule.init 对 4 子模块的决策语义对称
3. 调用顺序：`bootstrap() → init() (ECS 模块链) → loadScene() → setupLights() (非 ECS)` — 双轨入口

### 1.2 HDRI 相关代码清单（需迁移到 HdriModule）

| 维度 | 定位 | 行数/规模 |
|------|------|----------|
| **字段** | `debugUltraHDRTexture: THREE.Texture \| null` | scene-manager.ts:147 |
| **字段** | `originalBackground: THREE.Color \| THREE.Texture \| null` | scene-manager.ts:148 |
| **字段** | `originalEnvironment: THREE.Texture \| null` | scene-manager.ts:149 |
| **private 实现** | `loadHDRI(config: HDRIConfig): void` — 生产路径，按后缀分派 | scene-manager.ts:1268~1328（60 行） |
| **private 实现** | `loadRGBEHDR(url: string): void` — .hdr 分支 | scene-manager.ts:2364~2397（34 行） |
| **private 实现** | `loadUltraHDR(url: string): void` — .hdr.jpg 分支 | scene-manager.ts:2403~2436（34 行） |
| **private 实现** | `loadFastHDR(url: string): void` — .ktx2 分支 | scene-manager.ts:2442~2478（37 行） |
| **public API（DebugPanel 调用）** | `loadDebugUltraHDR(url?, fileName?): void` — 调试加载入口 | scene-manager.ts:990~1012（23 行） |
| **public API** | `removeDebugUltraHDR(): void` — 调试卸载入口 | scene-manager.ts:1017~1036（20 行） |
| **public API** | `setEnvironmentIntensity(intensity: number): void` | scene-manager.ts:1042~1044（3 行） |
| **public API** | `getEnvironmentIntensity(): number` | scene-manager.ts:1049~1051（3 行） |
| **public API** | `setHDRIBackground(show: boolean): void` | scene-manager.ts:1057~1069（13 行） |
| **public API** | `isHDRIBackgroundEnabled(): boolean` | scene-manager.ts:1074~1076（3 行） |
| **public API** | `setBackgroundBlurriness(b: number): void` | scene-manager.ts:1082~1084（3 行） |
| **public API** | `getBackgroundBlurriness(): number` | scene-manager.ts:1089~1091（3 行） |
| **public API** | `setBackgroundIntensity(i: number): void` | scene-manager.ts:1097~1099（3 行） |
| **public API** | `getBackgroundIntensity(): number` | scene-manager.ts:1104~1106（3 行） |
| **public API** | `getHDRIConfig(): HDRIConfig \| undefined` | scene-manager.ts:1111~1113（3 行） |
| **public API** | `hasHDRIEnvironment(): boolean` | scene-manager.ts:1118~1120（3 行） |
| **总计** | **12 public 方法 + 4 private 方法 + 3 字段** | 约 **245 行**（含 JSDoc） |

### 1.3 PointLight 相关代码清单（需迁移到 PointLightModule）

| 维度 | 定位 | 行数/规模 |
|------|------|----------|
| **private 实现** | `createPointLight(config: PointLightConfig): THREE.PointLight` | scene-manager.ts:1338~1356（19 行） |
| **辅助** | 借用 `parseColor()` 私有方法 | scene-manager.ts:1251~1262（共用） |
| **public API** | 无对外 API — 当前 DebugPanel 未对 PointLight 做任何调节 | — |
| **总计** | **1 private 方法** | 约 **19 行** |

**关键观察**：
- **PointLight 没有任何运行时调节需求**（DebugPanel 全文检索无调用）
- 因此 PointLightModule **暂不需要对外提供 static API**，仅需 init 时按配置创建并 dispose 时清理
- 范围比 HdriModule 小一个数量级

### 1.4 DebugPanel.vue HDRI 调用点精确清单（12 处）

| # | 行号 | 调用 | 所在函数/上下文 |
|---|------|------|----------------|
| 1 | 1035 | `props.sceneManager.getHDRIConfig()` | onMounted 同步 |
| 2 | 1041 | `props.sceneManager.hasHDRIEnvironment()` | onMounted 同步 |
| 3 | 1045 | `props.sceneManager.getEnvironmentIntensity()` | onMounted 同步 |
| 4 | 1046 | `props.sceneManager.isHDRIBackgroundEnabled()` | onMounted 同步 |
| 5 | 1047 | `props.sceneManager.getBackgroundBlurriness()` | onMounted 同步 |
| 6 | 1048 | `props.sceneManager.getBackgroundIntensity()` | onMounted 同步 |
| 7 | 1052 | `props.sceneManager.hasHDRIEnvironment()` | onMounted 同步 |
| 8 | 1056~1059 | 同 #3~#6 的 4 个 getter | onMounted fallback 分支 |
| 9 | 1390 | `props.sceneManager.loadDebugUltraHDR(url, fileName)` | "加载 HDR 文件"按钮 |
| 10 | 1401 | `props.sceneManager.removeDebugUltraHDR()` | "移除 HDR"按钮 |
| 11 | 1418 | `props.sceneManager.setEnvironmentIntensity(v)` | intensity slider 回调 |
| 12 | 1424 | `props.sceneManager.setHDRIBackground(v)` | background toggle |
| 13 | 1430 | `props.sceneManager.setBackgroundBlurriness(v)` | blurriness slider |
| 14 | 1436 | `props.sceneManager.setBackgroundIntensity(v)` | bg intensity slider |

**实际调用点去重后 = 12 处唯一 public API**（其中 `hasHDRIEnvironment` 出现 2 次）。

---

## 2. 配置 Schema 现状

### 2.1 `HDRIConfig` 当前类型定义

从 scene-manager.ts import 的现有字段（`types/gs.ts`）：

```ts
interface HDRIConfig {
  url: string;
  intensity?: number;
  background?: boolean;
  backgroundBlurriness?: number;
  backgroundIntensity?: number;
}
```

- 类型已完整，**本次 v2 不新增 HDRIConfig 字段**（零 Breaking）。
- 「字段存在即启用」语义天然可复用：`lighting.hdri` 字段存在 → register HdriModule。

### 2.2 `PointLightConfig` 当前类型定义

```ts
interface PointLightConfig {
  name?: string;
  color?: ColorValue;
  intensity?: number;
  distance?: number;
  decay?: number;
  position: { x: number; y: number; z: number };
  castShadow?: boolean;
}
```

- **`lighting.points: PointLightConfig[]`** — 数组形式，与 directional 对称
- 「字段存在即启用」：`lighting.points?.length > 0` 时 register PointLightModule
- 类型现成可用，**零 Breaking**。

---

## 3. 影响面与风险信号（给 Phase 07 决策）

### 3.1 新增风险（DESIGN_ARCHITECT 阶段应形成 RISK-DA 登记）

| 风险 ID | 类别 | 严重度 | 描述 |
|---------|------|--------|------|
| **RISK-DA009** | regression | medium | DebugPanel.vue 12 处 HDRI 调用二次迁移遗漏/错传 ctx（与 DA008 同机制） |
| **RISK-DA010** | design | medium | `debugUltraHDRTexture` + `originalBackground` + `originalEnvironment` 3 字段的归属决策：A) 作为 HdriModule.state 的一部分（推荐，统一资源归属）B) 抽出 DebugHdriModule 子模块（过度拆分）C) 保留在 scene-manager（违背立意） |
| **RISK-DA011** | integration | medium | LightModule 现为「装饰性 lighting 字段存在即 register 子模块」，新加 HdriModule / PointLightModule 是否沿用？HDRI 属于环境光照（影响人物 PBR），语义上接近 ambient/directional（BUG-002 经验：永远 register？）；需 DA 决策 |
| **RISK-DA012** | scope | low | `loadHDRI` 的 60 行代码分派到 3 个 loader 私有方法（RGBE/UltraHDR/FastHDR），是否在 HdriModule 内拆为 3 个子函数，或沿用原结构 |

### 3.2 待 Phase 07 决策的设计抉择

| 决策 ID | 问题 | 选项 | 推荐 |
|---------|------|------|------|
| **DA-5** | HdriModule 的 priority | A) 59（在 LightModule=60 之前） B) 61（和 ambient 并列） C) 64（在 directional=63 之后） | **A**：HDRI 是环境光源载体，language 语义上先于 ambient/directional，priority 59 既保证晚于 Renderer=0/Viewport=10，又明确"先环境后光源"的时序 |
| **DA-6** | PointLightModule 的 priority | A) 64 B) 65 | **A=64**：放在 directional(63) 之后；与 cloud(81) 保持距离，为未来插入其他光源类型留缓冲 |
| **DA-7** | BUG-002 兜底语义是否延伸到 HDRI？ | A) HDRI 字段存在即 register（装饰性语义） B) 永远 register（兜底语义） | **A**：HDRI 无兜底必要 — 没有 HDRI 配置时场景应该就是"无环境反射"而非"死黑"；ambient+directional 已保证人物可见 |
| **DA-8** | `debugUltraHDRTexture` 归属 | A) HdriModule.state 字段（推荐） B) 独立 DebugHdriModule | **A**：它与 `originalBackground` / `originalEnvironment` 3 字段是紧耦合的"Debug 状态快照"，属于 HDRI 的一部分功能 |
| **DA-9** | 是否彻底删除 `setupLights()` 方法 | A) 删除（scene-manager.loadScene 不再调用） B) 保留为 no-op 方法并 @deprecated | **A**：与 D1 的 Breaking 精神一致；loadScene 中的调用点直接删除 |
| **DA-10** | HDRI 相关 public API 的迁移接口命名 | A) `HdriModule.setBackgroundIntensity(ctx, v)`（静态方法风格，与 SkyModule/CloudModule 一致） B) 函数式导出 `hdriSetBackgroundIntensity(ctx, v)` | **A**：与本工作流既有范式一致（EVOL-20260423-005：static API + 首参 ctx） |

---

## 4. 设计要点预研（供 Phase 07 落地）

### 4.1 HdriModule 骨架

```ts
// light/hdri/hdri-module.ts
export interface HdriState {
  environment: THREE.Texture | null;      // 当前生产路径加载的 HDRI
  debugTexture: THREE.Texture | null;     // Debug 加载的 HDRI（对应旧 debugUltraHDRTexture）
  originalBackground: THREE.Color | THREE.Texture | null;
  originalEnvironment: THREE.Texture | null;
  debugLoaded: boolean;
}

export class HdriModule implements IEngineModule<HdriState> {
  readonly name = 'hdri';
  readonly priority = 59;

  create(ctx, _loader, _engineCtx): HdriState { /* 仅初始化空 state */ }

  async init(context: EngineContext): Promise<() => void> {
    const lighting = configManager.getLightingConfig();
    if (lighting?.hdri?.url) {
      await HdriModule.loadHDRI(ctx, lighting.hdri);  // 按后缀分派 3 个 loader
    }
    return () => HdriModule.cleanup(ctx);  // dispose 时清理 scene.environment/background
  }

  dispose(ctx) { /* 清理 texture + removeModuleState */ }

  // === 静态 API（对应原 scene-manager 的 12 个 public 方法）===
  static async loadHDRI(ctx, config: HDRIConfig): Promise<void> { ... }
  static async loadDebugUltraHDR(ctx, url?, fileName?): Promise<void> { ... }
  static removeDebugUltraHDR(ctx): void { ... }
  static setEnvironmentIntensity(ctx, v: number): void { ... }
  static getEnvironmentIntensity(ctx): number { ... }
  static setHDRIBackground(ctx, show: boolean): void { ... }
  static isHDRIBackgroundEnabled(ctx): boolean { ... }
  static setBackgroundBlurriness(ctx, v: number): void { ... }
  static getBackgroundBlurriness(ctx): number { ... }
  static setBackgroundIntensity(ctx, v: number): void { ... }
  static getBackgroundIntensity(ctx): number { ... }
  static getHDRIConfig(ctx): HDRIConfig | undefined { ... }
  static hasHDRIEnvironment(ctx): boolean { ... }
}
```

### 4.2 PointLightModule 骨架（简化版，无 DebugPanel 调用）

```ts
// light/point-light/point-light-module.ts
export interface PointLightState {
  lights: THREE.PointLight[];   // 按配置创建的所有点光源
}

export class PointLightModule implements IEngineModule<PointLightState> {
  readonly name = 'pointLight';
  readonly priority = 64;

  create(_ctx, _loader, _engineCtx): PointLightState {
    return { lights: [] };
  }

  async init(context: EngineContext): Promise<() => void> {
    const lighting = configManager.getLightingConfig();
    const points = lighting?.points ?? [];
    if (points.length === 0) {
      // 字段存在即启用语义：LightModule 已按 .length > 0 决策 register，
      // 此处 defensive 再查一次
      return () => {};
    }
    const lightGroup = getModule(ctx, lightModule).lightGroup;
    for (const config of points) {
      const light = createPointLight(config);  // 从 scene-manager 迁来的逻辑
      lightGroup.add(light);
      state.lights.push(light);
    }
    return () => {
      state.lights.forEach(l => lightGroup.remove(l));
      state.lights = [];
    };
  }

  dispose(ctx) { /* removeModuleState */ }
}
```

### 4.3 LightModule.init 增量（新增 2 行）

```ts
// 在原有 4 子模块 register 后追加：
if (lighting?.hdri) { await engine.register(hdriModule); }
if (lighting?.points && lighting.points.length > 0) { await engine.register(pointLightModule); }
```

### 4.4 scene-manager 清理范围（Phase 10 D7 新任务）

| 删除对象 | 数量 |
|---------|-----|
| `setupLights()` 入口方法 | 1 |
| `loadScene()` 中对 `this.setupLights()` 的调用 | 1 行 |
| HDRI private 实现方法（loadHDRI / loadRGBEHDR / loadUltraHDR / loadFastHDR） | 4 |
| HDRI public API 方法 | 12 |
| PointLight private 方法（createPointLight） | 1 |
| 字段（debugUltraHDRTexture / originalBackground / originalEnvironment） | 3 |
| `parseColor` 私有方法（若 createPointLight 移走后不再被 scene-manager 引用） | 视情况 1 |
| **总计** | **约 22 项删除 + 1 调用点** |

预估 scene-manager.ts 净减少行数：~280 行（含 JSDoc）。

---

## 5. 文件影响清单（Phase 10 IMPL_CODE 预判）

### 5.1 新增文件（2 个）

1. `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/hdri/hdri-module.ts`（~250 行）
2. `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/point-light/point-light-module.ts`（~60 行）

### 5.2 修改文件（5 个）

1. `light/light-module.ts` — v1.2.0：init 追加 hdri / pointLight register
2. `light/types.ts` — 新增 `HdriState` / `PointLightState` 类型
3. `light/index.ts` — barrel 追加 hdriModule / pointLightModule 导出
4. `scene-manager.ts` — v2.4.0（D7）：删除 22 项 HDRI/PointLight 相关代码
5. `packages/scene-operator-template/h5/src/components/DebugPanel.vue` — D6：12 处 HDRI 调用迁移

### 5.3 删除文件

无。

---

## 6. 给 Phase 07 DESIGN_ARCHITECT 的交接清单

1. ✅ 残留代码 22 项精确定位（行号级别）
2. ✅ DebugPanel 12 处调用点精确行号
3. ✅ 6 项待决设计抉择（DA-5 ~ DA-10）
4. ✅ 4 项新增风险（RISK-DA009 ~ RISK-DA012）
5. ✅ HdriModule / PointLightModule 骨架建议
6. ✅ scene-manager 清理范围预判（~280 行）
7. ✅ 新增 2 个文件 + 5 个文件修改 + 0 删除

**建议 Phase 07 产出物**：
- 增量更新 `04_design_tech-design.md` → v1.2.0：新增 §3.3.6 HdriModule + §3.3.7 PointLightModule + §4.7 API 迁移映射表
- 新增 ADR-8（HdriModule 归属决策）+ ADR-9（PointLightModule 简化设计）
- 更新 `risks.json`：RISK-DA009 ~ RISK-DA012
- 可选更新 `03_clarify_prd-refined.md` → v1.2.0：将 HDRI / PointLight 从"scene-manager 残留"改为"LightModule 子模块"

---

## 7. 搜索预算

| 阶段 | 使用 | 剩余 |
|------|------|------|
| Phase 06 (v1) | 24 | — |
| Phase 07 (v1) | 26 | — |
| Phase 08 (v1) | 26 | — |
| Phase 09 (v1) | 26 | — |
| Phase 10 (v1) | 32 | — |
| Phase 11 (v1 + BUG-002) | 35 | — |
| **Phase 06 (v2 本报告)** | **35** | **15** |

本次增量摸底共消耗 3 次搜索（已全部用于"DebugPanel HDRI 调用点定位"+ "scene-manager HDRI 方法边界确认"+ "PointLight 调用链检索"）。预留 15 次搜索额度给 Phase 07 增量设计。

---

**报告结论**: 增量范围清晰、技术可行、成本可控（~280 行 scene-manager 减法 + 2 个新子模块 + 12 处 DebugPanel 二次迁移）。推荐 Phase 07 DESIGN_ARCHITECT 按本报告 §3.2 的 6 项决策定稿 → 产出 tech-design v1.2.0。
