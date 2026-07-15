<!--
@changelog
| 版本   | 变更说明                                                                                          | 关联                                                                 |
| v1.1.0 | 修订：云参数占位由3项扩展为5项（含cloudScale/cloudSpeed），并移除背景cross-fade兜底策略（高斯相关后续处理） | REQ: 20260611-tod-system-phase1-fix TECH: 本文件                       |
/@changelog

@author DannyCheung
-->

# TOD Phase 1 — 修复版本（Sky / Sun / 大气 / HDRI / DebugPanel 修复与增强）

> **定位**：本文件是 TOD Phase 1 MVP（`tod-phase-1-mvp.md`）上线后的**修复 + 增强**设计蓝本，系统性补齐天空 / 太阳 / 云占位 / 大气 / HDRI / 调试面板能力。
> **交付边界**：本阶段**仅产出本设计文档**，作为实现蓝本；确认后再进入代码实现。
> **关联**：`REQ: 20260611-tod-system-phase1-fix`，基线 `tod-phase-1-mvp.md` / `tod-roadmap.md`。

---

## 0. three.js 版本核查结论（前置事实）

| 项 | 结果 |
|----|------|
| 项目声明版本 | `three: "^0.180.0"`（`packages/viewer-sdk/package.json`） |
| 实测安装版本 | **0.180.0**（最新主线之一） |
| 标准 `Sky.js` / `SkyMesh.js`（含 r180）的 uniform | **仅** `turbidity / rayleigh / mieCoefficient / mieDirectionalG / sunPosition / up` |
| 是否含 `cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation/showSunDisc` | **从未有**（任何版本，含 r180） |

**结论**：`cloudCoverage` 等参数**不是 three.js 任何版本的官方特性，升级 three.js 也拿不到**。需求图片来自**自定义扩展版 Sky 着色器**。本期采用「保留官方大气散射 + 自行扩展 uniform」的最小侵入路线，**不升级 three.js**。

---

## 1. 修复目标总览（6 项）

| # | 目标 | 类型 | 本期范围 |
|---|------|------|---------|
| 1a | 废弃 Sprite 假云模块（`cloudModule`） | 删除 | ✅ 完整删除 + 旧配置兼容告警 |
| 1b | 云五参数 `cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation` uniform 打通 | 新增 | ✅ 仅打通数据链路（占位 uniform），**不写 fbm 云 GLSL** |
| 2 | 太阳圆盘 `showSunDisc` + `SkySun` 平行光 **独立显隐** | 新增 | ✅ 圆盘走最小 shader 改动；平行光走 `visible` |
| 3 | 大气参数全量接入 TOD（补 `mieCoefficient/mieDirectionalG`） | 修复 | ✅ |
| 4 | HDRI 平滑过渡（预混合 CubeMap + 权重插值） | 新增 | ✅ 含适用边界与降级 |
| 5 | DebugPanel TOD 调试面板（时间/速度/当前阶段大气参数） | 新增 | ✅ + 云五参数 + 太阳显隐开关 |

> **明确不在本期范围**：fbm 程序化云 GLSL（待用户验证 uniform 链路与整体效果后另行评估）；directional/pointLight 随时段联动（留 Phase 2+）。

---

## 2. 当前 6 大气参数支持现状（实测）

| 参数 | SkyConfig 静态配置 | SkyModule 实例 API | TOD 关键帧驱动 | 结论 |
|------|:--:|:--:|:--:|------|
| `turbidity` | ✅ | ✅ `setTurbidity` | ✅ `TodSkyKeyframe.turbidity` | **完整** |
| `rayleigh` | ✅ | ✅ `setRayleigh` | ✅ | **完整** |
| `elevation` | ✅ | ✅ `setElevation` | ✅ | **完整**（日出日落已由 TOD 关键帧驱动） |
| `azimuth` | ✅ | ✅ `setAzimuth` | ✅ | **完整** |
| `mieCoefficient` | ✅ | ✅ `setMieCoefficient` | ❌ 不在 `TodSkyKeyframe` | **缺 TOD 驱动 → 本期补齐（目标 3）** |
| `mieDirectionalG` | ✅ | ✅ `setMieDirectionalG` | ❌ | **缺 TOD 驱动 → 本期补齐（目标 3）** |
| `cloudScale` / `cloudSpeed` / `cloudCoverage` / `cloudDensity` / `cloudElevation` | ❌ | ❌ | ❌（不纳入 TOD） | **完全未支持 → 本期仅打通 uniform 占位（目标 1b）** |
| `showSunDisc` | ❌ | ❌ | ⚠️ 可入 `TodSunKeyframe` | **完全未支持 → 本期实现（目标 2）** |

**根因（mie 为何不生效）**：`tod-module.ts` 的 `applyTime` 仅向 `skyModule.updateUniforms` 传 `elevation/azimuth/turbidity/rayleigh`；`keyframe-curve.ts` 的 `lerpSky` 也只插值这 4 个；`TodSkyKeyframe` 类型本身缺 mie 两项 → 即便 SkyConfig/SkyModule API 支持 mie，TOD 模式下它们也恒为 SkyModule 默认 `0.005 / 0.7`。

---

## 3. 技术栈与架构（沿用现有）

- **语言**：TypeScript（`viewer-sdk` 引擎层）+ Vue 3 `<script setup>`（`scene-operator-template` 调试面板）。
- **渲染**：three.js 0.180.0 —— `WebGLRenderer` + `three/examples/jsm/objects/Sky.js`(`Sky.SkyShader`) + `RGBELoader/UltraHDRLoader/KTX2Loader` + `PMREMGenerator`。
- **模块体系**：ECS 风格（`IEngineModule` 生命周期 + `getModule`/`assertModuleRegistered` 护栏 + 单例导出 + priority 排序）。
- **面板**：DebugPanel 经 composable（`useSkyParams`/`useHdriParams`/…）+ `useEngineContextGetter` 拿 `ctx`，调子模块实例方法。

### 整体数据流

```mermaid
flowchart TD
  Cfg[lighting.timeOfDay 配置] --> Tod[TodModule.applyTime]
  Tod -->|elevation/azimuth/turbidity/rayleigh/mie 全量| Sky[SkyModule 最小克隆 SkyShader]
  Tod -->|showSunDisc 随 phase| Sky
  Tod -->|ambient color/intensity| Amb[AmbientModule]
  Tod -->|跨 phase 触发 + weight 推进| Hdri[HdriModule 过渡]
  Sky -->|片元一处改动| Disk[showSunDisc 太阳圆盘显隐]
  Sky -->|uniform 占位 无 GLSL| CloudU[cloudScale/Speed/Coverage/Density/Elevation]
  Sky --> SunLight[SkySun DirectionalLight.visible]
  Hdri --> PMREM[预生成 PMREM + onBeforeCompile mix weight]
  Panel[DebugPanel: TOD / Sky 云 / 太阳分区] -->|useTodParams + useSkyParams + 互锁| Tod
  Cloud[旧 CloudModule Sprite 假云] -.废弃删除.-> X[ ]
```

---

## 4. 目标 1 — 废弃 Sprite 假云 + 云五参数 uniform 打通

### 4.1 删除 Sprite 假云

| 文件 | 改动 |
|------|------|
| `light/cloud/cloud-module.ts` | **删除** |
| `light/cloud/cloud-texture.ts` | **删除** |
| `light/light-module.ts` | 移除 `if (lighting?.cloud) await engine.register(cloudModule)` 分支与 `subModuleTags` 中的 `cloud`；保留 `lighting.cloud` 存在性检测，仅打印**一次** deprecation warn |
| `light/index.ts` | 移除 `cloudModule` 桶导出（及 `CloudModule` 类导出，如有） |
| `types/gs.ts` | `CloudConfig` **保留**并标注 `@deprecated`（保证旧场景 JSON 反序列化不报错）；不再被任何模块消费 |

**deprecation warn 示例**（`light-module.ts` 注册段）：

```typescript
if (lighting?.cloud) {
  console.warn(
    '[LightModule] lighting.cloud 已废弃（Sprite 假云移除）。' +
    '该字段被忽略，不再渲染贴图云。云相关参数请改用 lighting.sky.cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation。',
  );
}
```

### 4.2 云五参数 uniform 打通（占位，无 GLSL）

> ⚠️ **本期不写 fbm 云 GLSL**。标准 `Sky.SkyShader` 片元不消费这些 cloud uniform，因此**设置它们当前不会产生任何可见云效果**，仅打通「配置 → uniform → API → 面板」数据链路，便于用户先验证整体效果，后续再补 GLSL。

落点：复用目标 2 的「最小克隆 SkyShader」材质（集中一处），在其 `uniforms` 上声明五条占位 uniform：

```typescript
// sky-module.ts —— 克隆出的 ShaderMaterial.uniforms 追加（对齐需求图片红框写法）
const u = sky.material.uniforms;
u.cloudScale     = { value: skyCfg?.cloudScale     ?? 0.0002 };
u.cloudSpeed     = { value: skyCfg?.cloudSpeed     ?? 0.0001 };
u.cloudCoverage  = { value: skyCfg?.cloudCoverage  ?? 0.4 };
u.cloudDensity   = { value: skyCfg?.cloudDensity   ?? 0.4 };
u.cloudElevation = { value: skyCfg?.cloudElevation ?? 0.5 };
// 灌值（运行期）同样对齐图片：u['cloudScale'].value = v;
```

配套：

- `sky/sky-uniforms.ts`：`SkyShaderUniforms` 快照新增 `cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation`。
- `types/gs.ts`：`SkyConfig` 新增五个可选字段（默认 `0.0002/0.0001/0.4/0.4/0.5`）。
- `sky-module.ts`：新增实例 API `setCloudScale/setCloudSpeed/setCloudCoverage/setCloudDensity/setCloudElevation`（+ 对应 getter 或并入 `getUniforms`），沿用 `assertModuleRegistered('lighting.sky')` 护栏，写法与现有 `setTurbidity` 一致。
- **不纳入 TOD**：五参数仅作为 `SkyConfig` 静态配置 + DebugPanel 可调，**不随时间变化**（不进 `TodSkyKeyframe`、不进 `applyTime`）。

### 4.3 后续 TODO 钩子（文档预埋，本期不做）

```glsl
// TODO(fbm-cloud): 在克隆版 SkyShader fragment 内、大气色合成后叠加程序化云：
//   1) 由 direction.y 与 cloudElevation 定位云带高度；
//   2) hash + value/simplex noise + fbm(4~5 octave) 生成云形；
//   3) cloudScale 控噪声尺度，cloudSpeed 控时间流动；
//   4) cloudCoverage 控覆盖阈值(smoothstep)，cloudDensity 控不透明度/对比；
//   5) 与天空色 mix，置于 #include <tonemapping_fragment> 之前。
// 仅当用户确认需要可见云后再实现；当前五 uniform 已预埋。
```

---

## 5. 目标 2 — 太阳圆盘 `showSunDisc` + `SkySun` 平行光独立显隐

项目里存在**两个"太阳"概念**，本期使其各自独立可控：

1. **视觉太阳圆盘**（`Sky.SkyShader` 片元里的 `sundisk` 高光）；
2. **作为光源的平行光** `SkySun`（`THREE.DirectionalLight`，负责打光与投影）。

### 5.1 太阳圆盘 — 最小 shader 改动（一处）

标准 `Sky.js` 把太阳圆盘烤死在片元：

```glsl
// 原始（three/examples/jsm/objects/Sky.js 片元）
L0 += ( vSunE * 19000.0 * Fex ) * sundisk;
```

`node_modules` 不可改，方案：**在 `sky-module.ts` 内克隆 `Sky.SkyShader`**（复制 `vertexShader`/`fragmentShader` 文本 + `UniformsUtils.clone(Sky.SkyShader.uniforms)`），用克隆出的 `ShaderMaterial` 替换 `new Sky()` 的默认材质。**仅做一处改动**：

```glsl
// 克隆版片元（新增 uniform float showSunDisc; 默认 1.0）
L0 += ( vSunE * 19000.0 * Fex ) * sundisk * showSunDisc;
```

- 其余 uniform / 常量 / 公式**逐字保持官方一致**，避免大气视觉回归。
- 该克隆材质**同时承载** §4.2 的三个云占位 uniform（集中一处管理）。

### 5.2 平行光 — `DirectionalLight.visible`

直接控制 `SkySun.visible`（不动其 `castShadow` / shadow camera 配置），关闭后停止打光与投影，但太阳圆盘仍可独立存在。

### 5.3 配置 / API / 关键帧

```typescript
// types/gs.ts
interface SkyConfig {
  /* ...原字段... */
  showSunDisc?: boolean;   // 太阳圆盘显隐，默认 true
}
interface SkySunConfig {
  /* ...原字段（color/intensity/shadow）... */
  visible?: boolean;       // SkySun 平行光显隐，默认 true
}
interface TodSunKeyframe {
  color: ColorValue;
  intensity: number;
  showSunDisc?: boolean;   // 新增：随 phase 控制圆盘（缺省沿用上一状态/默认 true）
}
```

```typescript
// SkyModule 新增实例方法
setShowSunDisc(ctx: EngineContext, on: boolean): void;     // 写克隆材质 uniform showSunDisc = on?1:0
setSunLightVisible(ctx: EngineContext, on: boolean): void; // 写 state.sun.visible = on
```

- **TOD 默认行为**：`showSunDisc` 默认 `true`；`DEFAULT_KEYFRAMES` 的 `night` 段（及可选 `midnight`）设 `showSunDisc: false`，使夜晚自动隐藏太阳圆盘。
- **applyTime**：读取 `snapshot.sun.showSunDisc`（若存在）调用 `skyModule.setShowSunDisc`。
- **日出日落**：维持现状——由 `TodSkyKeyframe.elevation/azimuth` 经 `recomputeSunPosition` 驱动太阳方向，无需新增逻辑。

### 5.4 独立性验收

- 关 `showSunDisc`：天空大气仍在、圆盘消失；
- 关 `SkySun.visible`：打光/投影消失、圆盘仍在；
- 两者互不影响。

---

## 6. 目标 3 — 大气参数全量接入 TOD（mie 补齐）

向后兼容：新增字段全部可选 + 缺省回退默认，零配置回归。

| 文件 | 改动 |
|------|------|
| `types/gs.ts` | `TodSkyKeyframe` 增 `mieCoefficient?`（缺省 `0.005`）、`mieDirectionalG?`（缺省 `0.8`） |
| `tod/curves/default-keyframes.ts` | 5 段各补 mie 默认值（`dawn`/`dusk` 取略高，强化黄昏米氏光晕；`day` 取标准 `0.005/0.8`） |
| `tod/curves/keyframe-curve.ts` | `lerpSky` 增 mie 两项线性插值（`from.mieCoefficient ?? 0.005` 兜底） |
| `tod/tod-module.ts` | `applyTime` 的 `updateUniforms` 补传 `mieCoefficient/mieDirectionalG` |

```typescript
// tod-module.ts applyTime（补 mie）
skyModule.updateUniforms(ctx, {
  elevation: snapshot.sky.elevation,
  azimuth: snapshot.sky.azimuth,
  turbidity: snapshot.sky.turbidity,
  rayleigh: snapshot.sky.rayleigh,
  mieCoefficient: snapshot.sky.mieCoefficient,   // 新增
  mieDirectionalG: snapshot.sky.mieDirectionalG, // 新增
});
```

> `SkyModule.updateUniforms` 已支持这两个字段（见 `sky-module.ts` 现有实现），**无需改 SkyModule API**。

**验收**：`setTime` 扫 0–23 时，`sky.material.uniforms.mieCoefficient/mieDirectionalG` 随关键帧连续变化（误差 < 1e-6），不再恒为默认。

---

## 7. 目标 4 — HDRI 平滑过渡（预混合 CubeMap + 权重插值）

### 7.1 现状

`hdri-module.loadHDRI` 直接替换 `scene.environment` / `scene.background` → **硬切**，跨 phase 时反射/背景瞬跳。

### 7.2 ⚠️ 适用边界（关键，决定方案价值）

> 经探查（证据见 §7.6）：**项目主体可见物是高斯泼溅（SplatMesh / 各 GS 库自定义 shader），不走 three 的 IBL/envMap 管线**。因此 `onBeforeCompile` 注入「双 envMap 反射混合」**只对标准 PBR 材质生效**（GLB 角色模型 + Debug 校准物体），**对高斯泼溅主体无效**。
>
> 本期按用户要求：**不做 background cross-fade 兜底**。因此 HDRI 混合过渡仅覆盖 `scene.environment` 的 PBR 反射路径；高斯相关过渡问题后续单独处理。

### 7.3 资源预生成（PMREM）

- 各 phase HDRI 加载后用 `PMREMGenerator.fromEquirectangular(texture)` 预生成 envMap 常驻内存，受现有 `maxCachedPhases` LRU 约束（当前显示 phase 不淘汰，淘汰时 `.dispose()`）。
- 复用现有基础设施：`renderer-init-system.ts:99` 已用 `PMREMGenerator`，`renderer-module.ts` 已持有/释放实例；HDRI 模块当前直接把 equirect 贴图交给 `scene.environment`（three 内部转 CubeUV）。

### 7.4 环境反射过渡（onBeforeCompile，影响 PBR 物体）

three 0.180 PBR 的 IBL 落点为 `<lights_fragment_maps>`，核心函数 `getIBLIrradiance/getIBLRadiance`（`envmap_physical_pars_fragment`），累加到 `iblIrradiance` / `radiance`，关键 uniform 为 `envMap` / `envMapIntensity` / `envMapRotation`。

注入策略（对参与 IBL 的 `MeshStandardMaterial`/`MeshPhysicalMaterial` 逐材质 `onBeforeCompile`）：

```text
新增 uniform：envMap2（目标 PMREM）、uEnvMixWeight（0→1）
改写 <lights_fragment_maps>：
  - 在 iblIrradiance / radiance 累加处，对 envMap 与 envMap2 各算一次 IBL 贡献，
    用 mix(contribA, contribB, uEnvMixWeight) 后再累加；
  - 维护 material.needsUpdate 与 customProgramCacheKey，避免重复编译/缓存键冲突。
```

> 实现期注意：`scene.environment` 为全局共享，需对目标材质集合遍历注入；过渡完成后把 B 提升为当前、释放旧 PMREM；不参与 IBL 的材质跳过。

### 7.5 过渡推进 + 降级

- **推进**：新增 `TodConfig.transitionDuration`（默认 `1.5s`）。TOD 跨 phase 时启动过渡，在 `update` 中按 `deltaTime` 推进 `weight` 0→1（复用 `TodPlayback.accumulator` 预留位）；完成后 B 成为 A。
- **仅 TOD 模式启用**；非 TOD 路径零影响。
- **降级**：环境无法注入 / 不支持时，回退「weight 达 0.5 时硬切」或保持现有硬切。

### 7.6 探查证据（写入文档备查）

- `onBeforeCompile`：viewer-sdk 源码**零使用**（仅 `tod-roadmap.md` 文字提及）→ 本方案属"从无到有"引入。
- 环境设置入口：`renderer/systems/renderer-init-system.ts:99-102`（RoomEnvironment 默认 IBL）、`light/hdri/hdri-module.ts:152-159`（HDRI）。
- IBL chunk：`ShaderChunk/envmap_physical_pars_fragment.glsl.js`（`getIBLIrradiance/getIBLRadiance`）、`lights_fragment_maps.glsl.js:13-31`（累加 `iblIrradiance/radiance`）、`lights_fragment_begin.glsl.js:172/198`（变量定义）。
- 高斯泼溅材质：`components/spark-component.ts`（`SplatMesh`）、`gaussian-splats-3d-component.ts`（`DropInViewer`）→ 不走 three IBL。
- PBR 物体：`character-manager.ts`（GLB → `MeshStandardMaterial`）、`scene-manager.ts:813/865/874`（Debug 金属环/校准球）。
- `PMREMGenerator` 已用：`renderer-init-system.ts:99`、`renderer-module.ts:52/114/158`。

---

## 8. 目标 5 — DebugPanel TOD 调试面板

### 8.1 新增 composable `useTodParams.ts`

封装 `todModule` 实例方法（经 `useEngineContextGetter` 拿 ctx，未注册时 try/catch 容错隐藏分区，对齐 `useSkyParams` 范式）：

```text
setTime / getTime / play / pause / setSpeed / getPlaybackState /
getCurrentPhase / getSnapshot / getKeyframes /
lockManualOverride / unlockManualOverride / onTimeChanged(订阅，组件卸载时退订)
```

### 8.2 新增「🕑 时间系统(TOD)」分区

- **时间滑块**：0–24，步进 0.1 → `setTime`；
- **速度滑块 / 数字输入** → `setSpeed`；
- **播放 / 暂停按钮** → `play` / `pause`（显示 `getPlaybackState`）；
- **当前 phase 徽标** + **该 phase 大气参数只读卡片**：`turbidity / rayleigh / mieCoefficient / mieDirectionalG / elevation / azimuth / sun.color+intensity / ambient.color+intensity`，订阅 `onTimeChanged` 实时刷新（数据源 `getSnapshot`）。

### 8.3 改造原「云」分区 → 「Sky 云参数」+ 太阳显隐

- 原 Sprite 云分区（`useCloudParams`）**移除**，`composables/useCloudParams.ts` 删除。
- 新增 `useSkyParams` 的云五参数 apply 方法：`cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation` 五滑块（**UI 标注"当前为参数占位，暂无可见云效果"**）。
- 新增太阳双开关：`showSunDisc`（`setShowSunDisc`）、`SkySun 平行光`（`setSunLightVisible`）。

### 8.4 互锁

手动拖动天空/太阳参数前调用 `lockManualOverride`（TOD `pause` + 阻断 `applyTime`），松手后 `unlockManualOverride`，避免 TOD 每帧覆盖手动值。

---

## 9. 实现期改动清单（本次仅产出本文档）

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/
├── tod/plan/tod-phase-1-fix.md         # [本文件]
├── sky/sky-module.ts                   # [MODIFY] 克隆 SkyShader(showSunDisc 一处改动 + 五云 uniform 占位)；setShowSunDisc/setSunLightVisible/setCloud*
├── sky/sky-uniforms.ts                 # [MODIFY] SkyShaderUniforms 增 cloud*/showSunDisc 快照字段
├── tod/tod-module.ts                   # [MODIFY] applyTime 补 mie + showSunDisc；HDRI weight 推进；transitionDuration
├── tod/tod-types.ts                    # [MODIFY] re-export 新增字段
├── tod/curves/keyframe-curve.ts        # [MODIFY] lerpSky 增 mie 插值；sun 透传 showSunDisc
├── tod/curves/default-keyframes.ts     # [MODIFY] 5 段补 mie + night 段 showSunDisc=false
├── hdri/hdri-module.ts                 # [MODIFY] PMREM 预生成 + 双图权重过渡 + onBeforeCompile + 降级
├── light-module.ts                     # [MODIFY] 移除 cloud 注册分支；cloud 字段 deprecation warn
├── index.ts                            # [MODIFY] 移除 cloudModule 桶导出
├── cloud/cloud-module.ts               # [DELETE]
└── cloud/cloud-texture.ts              # [DELETE]
packages/viewer-sdk/src/types/gs.ts      # [MODIFY] TodSkyKeyframe 增 mie；SkyConfig 增 showSunDisc+cloud*；SkySunConfig 增 visible；TodSunKeyframe 增 showSunDisc；TodConfig 增 transitionDuration；CloudConfig 标 @deprecated
packages/scene-operator-template/h5/src/
├── composables/useTodParams.ts         # [NEW]
├── composables/useSkyParams.ts         # [MODIFY] 增 cloud 五参数 + showSunDisc/平行光显隐 apply
├── components/DebugPanel.vue           # [MODIFY] 新增 TOD 分区；云分区改 Sky 云参数(标注占位)；太阳显隐双开关
└── composables/useCloudParams.ts       # [DELETE]
```

---

## 10. 关键数据结构（接口级）

```typescript
// types/gs.ts
interface SkyConfig {
  /* ...原字段... */
  showSunDisc?: boolean;   // 默认 true
  cloudScale?: number;     // 默认 0.0002（uniform 占位，本期无可见云）
  cloudSpeed?: number;     // 默认 0.0001（占位）
  cloudCoverage?: number;  // 默认 0.4（占位）
  cloudDensity?: number;   // 默认 0.4（占位）
  cloudElevation?: number; // 默认 0.5（占位）
}
interface SkySunConfig {
  /* ...原字段（color/intensity/shadow）... */
  visible?: boolean;       // 默认 true
}
interface TodSkyKeyframe {
  elevation: number; azimuth: number; turbidity: number; rayleigh: number;
  mieCoefficient?: number;   // 新增（缺省 0.005）
  mieDirectionalG?: number;  // 新增（缺省 0.8）
}
interface TodSunKeyframe {
  color: ColorValue; intensity: number;
  showSunDisc?: boolean;     // 新增（随 phase 控制圆盘）
}
interface TodConfig {
  /* ...原字段... */
  transitionDuration?: number; // HDRI 过渡时长(秒)，默认 1.5
}

// SkyModule 新增实例方法
setShowSunDisc(ctx: EngineContext, on: boolean): void;
setSunLightVisible(ctx: EngineContext, on: boolean): void;
setCloudScale(ctx: EngineContext, v: number): void;
setCloudSpeed(ctx: EngineContext, v: number): void;
setCloudCoverage(ctx: EngineContext, v: number): void;
setCloudDensity(ctx: EngineContext, v: number): void;
setCloudElevation(ctx: EngineContext, v: number): void;
```

---

## 11. 验收标准

### 11.1 业务验收

1. **零配置回归**：无 `timeOfDay` / 无 `lighting.sky` 时，天空/光照行为与改造前完全一致；不打印多余日志。
2. **旧 cloud 兼容**：含 `lighting.cloud` 的旧场景 JSON 加载**不报错**，仅打印一次 deprecation warn，不再渲染 Sprite 云，其余光照不受影响。
3. **mie 接入（重点）**：`setTime` 扫 0–23，`sky.material.uniforms.mieCoefficient/mieDirectionalG` 随关键帧连续变化。
4. **六参数全量**：`turbidity/rayleigh/mieCoefficient/mieDirectionalG/elevation/azimuth` 均随 TOD 关键帧变化。
5. **云五参数链路**：DebugPanel 调 `cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation` → `sky.material.uniforms` 对应值更新且不报错（**本期不验证可见云效果**，UI 已标注占位）。
6. **太阳独立显隐**：`showSunDisc` 关 → 圆盘消失、大气仍在；`SkySun.visible` 关 → 打光消失、圆盘仍在；`night` phase 默认隐藏圆盘。
7. **HDRI 过渡**：跨 phase 时 GLB 角色/Debug 物体反射在 `transitionDuration` 内平滑过渡（已知高斯泼溅主体不受 envMap 过渡影响，后续处理）；不支持时降级硬切可用，无明显掉帧。
8. **调试面板**：时间/速度可调、当前 phase 大气参数实时可视、云/太阳开关生效；手动调参与 TOD 互锁不打架。

### 11.2 零配置回归矩阵

| 配置情形 | 期望行为 |
|---------|---------|
| 无 `lighting` | 走 BUG-002 兜底，行为不变 |
| 有 `lighting.sky`、无 `timeOfDay` | Sky 静态生效；新增字段缺省 → 圆盘显示、平行光显示、云 uniform 占位默认值 |
| 有 `timeOfDay`、无新字段 | mie 走默认曲线值；圆盘默认显示（night 段隐藏）；HDRI 有 `hdriUrls` 才过渡 |
| 旧 JSON 含 `lighting.cloud` | warn 忽略，不渲染云 |

### 11.3 工程验收

- ESLint 两步流程：先 `pnpm eslint --fix`，再 `pnpm eslint --max-warnings=0` 零错误零警告。
- 所有新增/重度修改文件含规范 `@changelog` + `@author DannyCheung`。
- 现有测试套件（`tod-module` / `tod-keyframe-curve` / `shadow-module` 等）全部通过，无回归；mie 接入补充用例。

---

## 12. 风险与降级

| 风险 | 说明 | 缓解 |
|------|------|------|
| **HDRI 过渡覆盖面有限** | 高斯泼溅主体不走 envMap，反射过渡仅影响 GLB 角色/Debug 物体 | 文档显式声明；本期仅做环境反射过渡；高斯相关过渡后续处理 |
| **onBeforeCompile 编译/缓存成本** | 全局逐材质注入，需管理 `needsUpdate` / `customProgramCacheKey` | 仅对参与 IBL 的 PBR 材质注入；过渡结束释放旧 PMREM；提供关闭开关 |
| **克隆 SkyShader 视觉回归** | 复制官方 shader 文本易引入差异 | 除 `* showSunDisc` 一处外逐字保持一致；用扫 24h 截图比对 |
| **PMREM 显存** | 多 phase envMap 常驻 | 复用 `maxCachedPhases` LRU + 及时 dispose |
| **fbm 云缺失** | 云五参数本期无可见效果 | UI/文档标注占位 + TODO 钩子；待用户确认后再实现 |

---

## 13. 后续（不在本期）

- **fbm 程序化云 GLSL**：消费已预埋的 `cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation`（§4.3 钩子）。
- **directional/pointLight 随时段联动**、**shadow camera 随太阳自适应**：Phase 2+。
- **云参数随 TOD 时段变化**（若后续需要）：将五参数纳入 `TodSkyKeyframe` 曲线。
