<!--
@changelog
| 版本   | 变更说明                                                              | 关联                                              |
| v1.0.0 | 初始：TOD Phase 2 联动详细计划（2.1 高斯染色 / 2.2 高斯 envMap / 2.3 shadow+cloud） | REQ: 20260612-tod-phase2-linkage TECH: 本文件 / tod-roadmap.md |
/@changelog

@author DannyCheung
-->

# TOD Phase 2 — 与其他模块的联动（详细计划）

> **定位**：本文件是 TOD 路线图 Phase 2 的详细设计蓝本，承接 `tod-roadmap.md` 的「4 联动主题 + 3 子阶段」结构。
> **交付边界**：本阶段**仅产出本设计文档**，作为后续实现蓝本；确认后再分子阶段进入代码实现。
> **关联**：`REQ: 20260612-tod-phase2-linkage`，基线 `tod-phase-1-mvp.md` / `tod-phase-1-fix.md` / `tod-roadmap.md`。
> **签名约定**：文中所有方法签名均为**建议签名**，具体落地细节在各子阶段启动时再核实确认。

---

## 0. 总览

### 0.1 主题与子阶段对应

TOD 已在 Phase 1 接管 sky / sun / ambient / hdri。Phase 2 把联动面扩展到 **高斯渲染主体 + 阴影 + 云** 三类未触达的子模块，围绕 4 个主题、拆为 3 个子阶段：

| 子阶段 | 主题 | 联动子模块 | 核心机制 |
|--------|------|-----------|---------|
| **2.1** | 高斯整体昼夜染色 | `spark` | 体积式调色：全局 `SplatEdit(MULTIPLY)` + `SplatEditSdf(type=ALL)`，颜色取 `mix(sun.color, ambient.color, w)` |
| **2.2** | 高斯 envMap（反射） | `spark` + `hdri` | `SparkRenderer.renderEnvMap` 烘焙程序化天空 → 注入 `scene.environment`；与 hdriUrls 互斥 |
| **2.3** | 阴影 + 云联动 | `shadow` + `sky` | 阴影色/透明度随时段；云 coverage/density 随时段（不改 sky-shader） |

### 0.2 单向依赖约束（不可违反）

```
light-module ──register──▶ tod-module ──push──▶ { sky, ambient, hdri, shadow, spark* }
                                                  ▲
                              事件总线 onTimeChanged ┘ （高斯染色 / envMap 经此解耦）
```

- TOD **绝不反向 import** spark（`@tencent/spark` / `@sparkjsdev/spark`），避免与高斯组件循环耦合。
- shadow / sky 走 TOD 直接 setter 调用（这些子模块已是 light 体系内单例，无循环风险）。
- 所有被联动子模块**零感知 TOD**：只接受 setter 调用，不感知调用方。

### 0.3 已确认的源码事实（探查 + 官方 demo 验证）

| 事实 | 落点 |
|------|------|
| TOD 配置类型统一收口 | `src/types/gs.ts`（`TodKeyframe` 847-859 / `TodSkyKeyframe` 808-821 / `TodConfig` 891-969），`tod-types.ts` 仅 re-export + 原生 `TodSnapshot`(37-47) |
| 颜色插值用 HSL 空间 | `keyframe-curve.ts:48 lerpColorHSL`（`THREE.Color.lerpHSL`，输出 hex），数值线性 `lerp`(35)，方位角最短弧 `lerpAzimuth`(74) |
| `applyTime` 仅协调 sky/ambient/hdri | `tod-module.ts:539-589`，**完全不涉及 shadow 与 spark** |
| shadow API 就绪且无条件注册 | `shadow-module.ts:268 setShadowAppearance` / 286 `setShadowColor` / 485 `setShadowCatcherOpacity` |
| sky updateUniforms 已支持 cloud 入参 | `sky-module.ts:316 updateUniforms`，335-339 处理 5 个 cloud 字段；`setCloudCoverage`(442)/`setCloudDensity`(451) |
| hdri 无外部贴图注入接口 | `hdri-module.ts`：环境贴图只能经 `loadHDRI(url)`(266) 内部加载；过渡为 intensity 淡入淡出（212-246） |
| Spark 两版本 API 一致 | `@tencent/spark` 与 `@sparkjsdev/spark` 的 `SplatEdit.d.ts` 逐字一致；本地版 `SplatEditRgbaBlendMode` **无 DARKEN** |
| SparkRenderer 挂载/获取 | `GaussianComponent.ensureSparkRenderer`(132) → `globalScene.add(sparkRenderer)`(166)，按 `scene.uuid:type` 缓存；`getSparkRenderer(scene)`(196) 获取 |

---

## Phase 2.1 — 高斯 dynamic-lighting（整体昼夜染色）

### 范围 / 目标

让 Spark 高斯椭球随 TOD 昼夜整体变色（白天冷白、黄昏暖橙、夜晚暗蓝），使高斯主体与天空/光照氛围一致。Spark **无 PBR 受光管线**，所谓"动态光照"本质是**体积式调色**。

- ✅ 本阶段：全局整体染色（对整个高斯做统一色调偏移）。
- ❌ 不做：局部 SDF 光照（球/盒区域光）、逐 splat 受光计算。

### 关键设计点

#### 1) Spark 染色 API（已确认导出）

```ts
enum SplatEditSdfType { ALL, PLANE, SPHERE, BOX, ELLIPSOID, CYLINDER, CAPSULE, INFINITE_CONE }
enum SplatEditRgbaBlendMode { MULTIPLY, SET_RGB, ADD_RGBA }   // 本地版无 DARKEN
class SplatEditSdf { type; color: THREE.Color; opacity; radius; invert; displace }
class SplatEdit { rgbaBlendMode; sdfSmooth; softEdge; addSdf(); removeSdf() }  // extends THREE.Object3D
```

- `SplatEditSdfType.ALL` = **全局模式**，正好用于"对整个高斯整体染色"，无需局部 SDF 球。
- 压暗用 `MULTIPLY`（夜晚整体压暗），如需叠加暖光可评估 `ADD_RGBA`；本阶段先用 `MULTIPLY`。
- `SplatEdit` / `SplatEditSdf` 均 `extends THREE.Object3D`，加入 scene 即生效；运行时改 `sdf.color` / `sdf.visible` 即触发重新调色（无需重建）。

#### 2) 落点：SparkComponent 暴露 setter

由 `SparkComponent`（`components/spark-component.ts`）暴露 public setter，内部维护一个全局 `SplatEdit` + `SplatEditSdf`：

```ts
// SparkComponent（建议签名）
setTodTint(color: THREE.Color): void;        // 写入内部 sdf.color
setTodTintEnabled(on: boolean): void;        // 控制 sdf.visible / edit 挂载

// 内部初始化（懒创建，首次 setTodTintEnabled(true) 时）
//   this._todEdit = new SplatEdit({ rgbaBlendMode: SplatEditRgbaBlendMode.MULTIPLY });
//   this._todSdf  = new SplatEditSdf({ type: SplatEditSdfType.ALL, color: new THREE.Color(1,1,1) });
//   this._todEdit.addSdf(this._todSdf);
//   <挂载到高斯所在 scene / SparkRenderer 同级>
```

- SDK 通过 `getSparkSdk(type)` 动态 `import('@tencent/spark' | '@sparkjsdev/spark')`，染色构造需走同一 SDK 路由（与该组件 splat 的 type 一致），避免跨版本类实例混用。
- 挂载时机参考 `GaussianComponent.ensureSparkRenderer`：染色 edit 应与对应 `SparkRenderer`（`scene.uuid:type`）同生命周期，组件销毁时 `removeSdf` + dispose。

#### 3) 调用链：事件总线驱动（解耦核心）

TOD **不直接调用** SparkComponent，而是经事件总线广播，由高斯侧订阅：

```
TodModule.applyTime → emitSafely(timeListeners, payload{ snapshot })   // tod-module.ts:578
        │
        └─▶ SparkComponent 在自身 onMounted 时 todModule.onTimeChanged(ctx, listener)
                listener(payload):
                  const w = <加权系数，见下>
                  const tint = mix(payload.snapshot.sun.color, payload.snapshot.ambient.color, w)
                  this.setTodTint(tint)
```

- 复用 Phase 1 已落地的 `onTimeChanged(ctx, listener)` / `offTimeChanged`（组件卸载时退订）。
- payload 已含 `snapshot.sun.color` / `snapshot.ambient.color`（`TodSnapshot`，hex 字符串）。

#### 4) 加权混合规则

染色颜色 = `sun.color` 与 `ambient.color` 的加权混合：

```
tintColor = mix(sun.color, ambient.color, w)
```

- 建议 `w` 由 `TodConfig.gaussianTintAmbientWeight`（默认约 `0.5`）控制，或随 sun.intensity 动态：白天 sun 占主导（w 偏小），夜晚 ambient 占主导（w 偏大）。
- 混合在 RGB 还是 HSL 空间需在实现期定（与 `keyframe-curve.ts` 的 HSL 插值保持视觉一致性优先）。
- 可选 `TodConfig.gaussianTintStrength`（0–1）整体强度，避免染色过饱和（在 white 与 tintColor 之间再 lerp）。

### 配置 / 类型扩展（向 `src/types/gs.ts` 追加，均可选）

```ts
interface TodConfig {
  /* ...原 891-969 字段不动... */
  gaussianTint?: boolean;                 // 总开关，默认 false（不开启高斯染色，零回归）
  gaussianTintAmbientWeight?: number;     // sun/ambient 混合权重 w，默认 0.5
  gaussianTintStrength?: number;          // 染色强度 0–1，默认 1.0
}
```

> 注：本阶段染色色源直接取自 `snapshot.sun/ambient`，**无需扩展 `TodKeyframe`**；如后续要求逐 phase 指定独立染色色，再追加 `TodKeyframe.gaussianTint?: { color?, strength? }`（YAGNI，暂不做）。

### 互斥 / 兼容关系

- 与既有 GS recolor（若高斯本身有静态 recolor / 顶点色）为**叠加关系**：`SplatEdit(MULTIPLY)` 在最终渲染色上再乘一层，需在实现期确认叠加顺序不产生过暗（dawn 暖色 × 已偏暖的 splat）。
- `gaussianTint=false`（默认）时不创建任何 `SplatEdit`，对现有高斯渲染**零影响**。

### 风险点 & 性能

| 风险 | 说明 | 缓解 |
|------|------|------|
| 跨 Spark 版本兼容 | Spark1/Spark2 类型一致，但 `createRenderer`/挂载路径差异 | 2.1 启动时核实 `getSparkRenderer(scene)` 取实例时机；染色 edit 走同一 `getSparkSdk(type)` 路由 |
| 染色 × 既有 recolor 叠加 | MULTIPLY 可能与既有偏色叠加过暗 | 提供 `gaussianTintStrength` 限幅；扫 24h 目视比对 |
| 无 DARKEN 模式 | 本地版仅 MULTIPLY/SET_RGB/ADD_RGBA | 压暗统一用 MULTIPLY（color < 1 即压暗），不依赖 DARKEN |
| 事件频率 | onTimeChanged 每次 applyTime 触发（已节流 0.25h） | 仅写 `sdf.color`（O(1)），无重建开销，可接受 |

### 测试要点

- 沿用 `node:test` + `.test.mjs`。
- mock SparkComponent 的 `setTodTint`，验证 `setTime(0/9/18.5/20.5)` 后传入的 tint 颜色符合 `mix(sun,ambient,w)` 预期（误差 < 1e-6）。
- `gaussianTint=false` 时 `setTodTint` 零调用（回归保护）。
- 组件卸载后 `offTimeChanged` 被调用，无悬挂监听。

### 注册决策（DEC-TOD-001 沿用）

- TOD 不新增 spark 注册依赖；染色能力由 SparkComponent 自身在挂载时订阅 TOD 事件实现，TOD 无 spark 时（无高斯场景）listener 自然不存在，零副作用。

### ✅ 实现记录（2026-06-12，已落地）

实现期对设计做了两处**架构校准**（基于源码探查 + Spark `compileScene` 机制核实）：

1. **染色 edit 落点：`SparkComponent` → `GaussianComponent`（scene 级单例）**
   - 依据：`spark.cjs.js:10964` `compileScene` 将「不在任何 SplatMesh 之下」的可见 `SplatEdit` 收集为 **globalEdit**，作用于该 SparkRenderer 渲染的**全部 splat**。`region-replace-strategy` 下多个 SparkComponent **共享同一 scene + SparkRenderer**，若每个组件各挂一个全局 `MULTIPLY` 染色 edit 会**叠乘多次**。
   - 方案：染色 edit 按 `scene.uuid:type` **单例**，由 `GaussianComponent`（已按同 key 管理 SparkRenderer 的静态管理器）持有，生命周期挂钩 `ensureSparkRenderer` / `removeSparkRenderers` / `disposeAll`。新增 API：`GaussianComponent.setGaussianTint(scene, color)` / `setGaussianTintEnabled(scene, on)`。
   - SparkComponent 因此**保持完全零改动**（比原 plan 的「SparkComponent 暴露 setter」更彻底地零侵入）。

2. **桥接方式：新增 `GaussianTintModule`（IEngineModule, priority=71）替代「SparkComponent 自订阅」**
   - 障碍：`SparkComponent` 构造仅收 `viewerOptions/globalScene/type`，**拿不到 `EngineContext`**，无法直接 `todModule.onTimeChanged(ctx, ...)`；层层透传 ctx 改动面大。
   - 方案（即 plan「light 层提供注入」的落地）：新建 `light/tod/gaussian-tint-module.ts`，天然持 ctx → `getModule(ctx, rendererModule).scene` 取到与高斯同一 scene → 订阅 `onTimeChanged` → `mix(sun,ambient,w)×strength` → `GaussianComponent.setGaussianTint`。由 `LightModule` 在 `timeOfDay.gaussianTint=true` 时于 todModule 之后注册（DEC-TOD-001）。
   - TOD 仍**零感知 spark**，单向依赖未被破坏。

**改动文件**：`types/gs.ts`（+3 可选字段）、`components/gaussian-component.ts`（scene 级染色管理）、`light/tod/gaussian-tint-module.ts`（新建桥接模块）、`light/light-module.ts`（条件注册）、`light/types.ts`（导出 GaussianTintState）、`test/tod-gaussian-tint.test.mjs`（5 用例全过）。

3. **新增「夜晚变暗」亮度轴（v1.1，与色相 strength 正交）**
   - 诉求：染色不仅调色相，还要让高斯夜晚整体变暗。
   - 方案：在色相结果上再乘一个亮度因子 `brightness = lerp(nightDarkness, 1, clamp01(L / maxL))`，其中 `L = sun.intensity + ambient.intensity`、`maxL` 由关键帧表动态求峰值（自适应自定义关键帧）。最终 `finalTint = lerp(white, mix(sun,ambient,w), strength) × brightness`，经 `MULTIPLY` 压暗。
   - 正交性：`strength=0`（无色相）时仍按 `brightness` 压暗（白→灰），色相轴与亮度轴互不干扰。
   - 新增配置 `TodConfig.gaussianTintNightDarkness`（默认 `0.25`，`1`=不压暗）。测试增至 8 用例（色相 + 亮度 + 开关/生命周期）全过。

> **遗留提示**：既有 `test/tod-module.test.mjs` / `tod-keyframe-curve.test.mjs` 仍引用 v4.0.0 已删除的 `createGameContext` + 3 参 `create`，属**预存陈旧**，会阻塞 `npm test` 全量运行（非本阶段引入）。新测试 `tod-gaussian-tint.test.mjs` 已对齐当前 API，可独立 `node --test` 通过。

---

## Phase 2.2 — 高斯 envMap（renderEnvMap 反射）

### 范围 / 目标

TOD phase 切换时，由 `SparkRenderer.renderEnvMap` 把"含程序化天空的当前场景"烘焙成环境贴图，注入 `scene.environment`，**反向影响 PBR mesh（GLB 角色 / Debug 物体）的反射**，使反射环境随昼夜变化。

- ✅ 本阶段：renderEnvMap 烘焙 → 注入 hdri-module → scene.environment。
- ❌ 不做：高斯主体自身反射（高斯不走 IBL，envMap 对其无效，与 2.1 染色互补）。

### 关键设计点

#### 1) Spark renderEnvMap API（已确认导出，两版本均有）

```ts
SparkRenderer.renderEnvMap(opts: {
  scene: THREE.Scene; worldCenter: THREE.Vector3;
  size?: number; near?: number; far?: number;
  hideObjects?: THREE.Object3D[]; update?: boolean;
}): Promise<THREE.Texture>;

recurseSetEnvMap(root: THREE.Object3D, envMap: THREE.Texture): void;  // 备用：逐材质下发
```

#### 2) 落点：hdri-module 新增贴图注入接口

当前 hdri-module **无外部贴图注入接口**（环境贴图只能经 `loadHDRI(url)`(266) 内部加载）。新增直接注入通道，复用现有 `scene.environment` 设置/过渡链路：

```ts
// hdri-module（建议签名）
setEnvironmentTexture(ctx: EngineContext, texture: THREE.Texture): void;
//   绕开文件 loader，直接走与 loadHDRI 硬切分支(325) 等价的 scene.environment = texture；
//   若 transitionMode='intensity'，复用现有淡入淡出链路(212-246) 平滑切换。
```

#### 3) 调用链：phase 跨界触发烘焙

```
TodModule.applyTime → phase 跨界(phaseListeners, tod-module.ts:586)
        │  （envMapMode === 'renderEnvMap' 时）
        ├─▶ const renderer = GaussianComponent.getSparkRenderer(scene)   // 经事件/回调获取，TOD 不直接 import
        ├─▶ const tex = await renderer.renderEnvMap({ scene, worldCenter, size, hideObjects })
        └─▶ hdriModule.setEnvironmentTexture(ctx, tex)
```

- 与 2.1 一致，TOD **不直接 import spark**：renderEnvMap 触发可由"高斯侧订阅 phaseChanged 后回烘 + 注入"，或由 light 层提供一个注入回调给 TOD（实现期二选一，优先沿用事件总线模式）。

### 配置 / 类型扩展（向 `src/types/gs.ts` 追加）

```ts
interface TodConfig {
  /* ...原字段... */
  envMapMode?: 'hdriUrls' | 'renderEnvMap';  // 默认 'hdriUrls'（保持现状）
  renderEnvMapSize?: number;                  // 烘焙分辨率，默认 256
  renderEnvMapHideCharacter?: boolean;        // 烘焙时是否排除角色，默认 true
}
```

### 互斥 / 兼容关系（关键）

- **`envMapMode` 互斥**：
  - `'hdriUrls'`（默认）：维持 Phase 1 行为，HDRI 由 `timeOfDay.hdriUrls` 懒加载驱动。
  - `'renderEnvMap'`：**忽略 `hdriUrls` 注册分支**，环境贴图完全由 renderEnvMap 烘焙产生。
- 沿用 DEC-TOD-001 注册决策模式：`envMapMode='renderEnvMap'` 时，hdri 注册不再依据 `hdriUrls` 非空（改为按 envMapMode 决策），二者**不可同时生效**。
- 与 2.1 染色互补：2.1 管高斯自身色调，2.2 管 PBR mesh 反射，互不冲突。

### 风险点 & 性能

| 风险 | 说明 | 缓解 |
|------|------|------|
| renderEnvMap 异步 + 单次开销大 | 同步每帧调用会严重掉帧 | **仅 phase 跨界触发**（非每帧）；节流到 phaseListeners |
| 异步返回与过渡时序竞态 | await 期间 phase 可能再次跨界 | 记录 inFlight phase，回调时校验仍是当前 phase 才注入（参考 Phase 1 HDRI 懒加载去重 `tod-phase-1-mvp.md` §5） |
| size 取值 / hideObjects | 过大爆显存，未排除角色会把角色烤进反射 | `renderEnvMapSize` 默认 256；`renderEnvMapHideCharacter` 默认排除角色 |
| 旧 texture 释放 | 多次烘焙累积 texture | 注入新 texture 前 dispose 旧的（hdri-module 内管理） |

### 测试要点

- mock `renderEnvMap` 返回 stub texture，验证仅在 phase 跨界时调用一次（同 phase 内多次 setTime 不重复烘焙）。
- `envMapMode='hdriUrls'`（默认）时 `renderEnvMap` / `setEnvironmentTexture` 零调用（回归保护）。
- 异步竞态：连续跨两个 phase，最终注入的是最后一个 phase 的 texture。

### 注册决策（DEC-TOD-001 沿用）

| 子模块 | 非 TOD | TOD + hdriUrls | TOD + renderEnvMap |
|--------|--------|----------------|--------------------|
| `hdri` | `lighting.hdri` 存在才注册 | `timeOfDay.hdriUrls` 非空决策 | **按 envMapMode 决策**（忽略 hdriUrls，仍注册以接收注入） |

---

## Phase 2.3 — Shadow + Cloud 联动

### 主题 3：阴影联动

#### 范围 / 目标

按 TOD 时段调整阴影**颜色 / 透明度**（黄昏暖色淡阴影、正午冷色实阴影、夜晚极淡）。当前 `applyTime` 完全未触达 shadow。

#### 关键设计点

shadow API 已就绪且 `shadowModule` **无条件注册**（总存在，可安全调用）：

```ts
shadowModule.setShadowAppearance(ctx, { color?: string; opacity?: number }): void;  // shadow-module.ts:268
```

落点与改动：

| 文件 | 改动 |
|------|------|
| `src/types/gs.ts` | `TodKeyframe`(847-859) 追加 `shadow?: { color?: string; opacity?: number }` |
| `tod-types.ts` | `TodSnapshot`(37-47) 追加 `shadow?: { color; opacity }` |
| `curves/keyframe-curve.ts` | `lerpSegment`(185) 内插值 shadow：color 走 `lerpColorHSL`(48)、opacity 走线性 `lerp`(35)；端点缺省时兜底 |
| `tod-module.ts` | 顶部 import `shadowModule`；`applyTime`(539-589) 在 ambient(562) 之后、`applyHdri`(565) 之前追加 `shadowModule.setShadowAppearance(ctx, snapshot.shadow)` |
| `curves/default-keyframes.ts` | 5 段补 shadow 默认值（day 较实、night 极淡/趋透明） |

```ts
// tod-module.ts applyTime 追加（建议落点：L562 之后）
if (snapshot.shadow) {
  shadowModule.setShadowAppearance(ctx, snapshot.shadow);
}
```

> `setShadowAppearance` 末尾已 `markShadowMapNeedsUpdate`，无需额外刷新调用。

### 主题 4：云联动

#### 范围 / 目标

按 TOD 时段调整云的 `coverage` / `density`（夜晚降低 density/coverage 模拟月光下云层暗淡）。**不改 sky-shader**——云由 vendored Sky 的 fbm 程序化云承载，复用 `updateUniforms` 已支持的 cloud 入参。

#### 关键设计点

| 文件 | 改动 |
|------|------|
| `src/types/gs.ts` | `TodSkyKeyframe`(808-821) 追加 `cloudCoverage?: number`、`cloudDensity?: number` |
| `tod-types.ts` | `TodSnapshot.sky` 随 `TodSkyKeyframe` 自动带新字段（re-export） |
| `curves/keyframe-curve.ts` | `lerpSky`(60) 增 cloudCoverage/cloudDensity 线性插值（`?? 默认值` 兜底） |
| `tod-module.ts` | `applyTime` 的 `skyModule.updateUniforms(...)`(547-554) **补传** cloudCoverage/cloudDensity（sky 侧零改动，updateUniforms:335-339 已支持） |
| `curves/default-keyframes.ts` | 夜晚相位（night/midnight）给较低 density/coverage |

```ts
// tod-module.ts applyTime — updateUniforms 补传云字段
skyModule.updateUniforms(ctx, {
  elevation, azimuth, turbidity, rayleigh, mieCoefficient, mieDirectionalG,
  cloudCoverage: snapshot.sky.cloudCoverage,   // 新增
  cloudDensity: snapshot.sky.cloudDensity,     // 新增
});
```

> **sky 侧零改动**：`updateUniforms`(sky-module.ts:316) 在 335-339 已处理全部 5 个 cloud 字段并经 `writeCloudUniform` 同步快照 + shader uniform。本主题仅"补传已支持的入参"。

#### 互斥 / 兼容关系

- 仅当云 fbm GLSL 已落地（参见 `tod-phase-1-fix.md` §4.3 钩子，"待用户确认后实现"）时才有可见效果；**若 GLSL 未落地，本主题打通的是数据链路**（uniform 占位），与 Phase 1-fix 的占位策略一致，不报错、不产生可见云。
- 云字段缺省（keyframe 未配）→ `lerpSky` 兜底用 SkyConfig 默认值，不覆盖用户静态配置。

### 风险点 & 性能（2.3 合并）

| 风险 | 说明 | 缓解 |
|------|------|------|
| shadow opacity 插值视觉跳变 | color/opacity 端点缺省时插值不连续 | keyframe 缺省走兜底默认；default-keyframes 5 段全配 |
| 云无可见效果 | fbm 云 GLSL 可能尚未落地 | 仅打通数据链路（与 Phase 1-fix 占位一致）；文档显式标注 |
| shadow 每帧重刷 shadowMap | setShadowAppearance 触发 needsUpdate | 已节流 0.25h；仅改外观（color/opacity）不重算 shadow camera |

### 测试要点

- shadow：`setTime` 扫 0–23，`setShadowAppearance` 入参 color/opacity 随关键帧连续变化（误差 < 1e-6）；keyframe 无 shadow 时零调用。
- cloud：`updateUniforms` 入参含正确的 cloudCoverage/cloudDensity；夜晚相位值低于白天。

### 注册决策（DEC-TOD-001 沿用）

- `shadow`：无条件注册（总存在），TOD 直接 import + 调用，无需新增注册分支。
- `sky`：TOD 模式下已强制注册（Phase 1），云字段经现有 `updateUniforms` 透传，无新增注册逻辑。

---

## 共通事项

### A. 类型扩展总表（向 `src/types/gs.ts` / `tod-types.ts` 追加，全部可选、向后兼容）

| 子阶段 | 接口 | 新增字段 | 默认值 | 落点 |
|--------|------|---------|--------|------|
| 2.1 | `TodConfig` | `gaussianTint?: boolean` | `false` | gs.ts 891-969 |
| 2.1 | `TodConfig` | `gaussianTintAmbientWeight?: number` | `0.5` | gs.ts 891-969 |
| 2.1 | `TodConfig` | `gaussianTintStrength?: number` | `1.0` | gs.ts 891-969 |
| 2.2 | `TodConfig` | `envMapMode?: 'hdriUrls' \| 'renderEnvMap'` | `'hdriUrls'` | gs.ts 891-969 |
| 2.2 | `TodConfig` | `renderEnvMapSize?: number` | `256` | gs.ts 891-969 |
| 2.2 | `TodConfig` | `renderEnvMapHideCharacter?: boolean` | `true` | gs.ts 891-969 |
| 2.3 | `TodKeyframe` | `shadow?: { color?: string; opacity?: number }` | 缺省走兜底 | gs.ts 847-859 |
| 2.3 | `TodSkyKeyframe` | `cloudCoverage?: number` | SkyConfig 默认 0.4 | gs.ts 808-821 |
| 2.3 | `TodSkyKeyframe` | `cloudDensity?: number` | SkyConfig 默认 0.4 | gs.ts 808-821 |
| 2.3 | `TodSnapshot` | `shadow?: { color; opacity }` | — | tod-types.ts 37-47 |

> **约束**：仅**追加**可选字段，不删改既有字段；缺省字段全部有兜底，保证未配新字段时零行为变化（零配置回归）。

### B. 单向依赖约束图

```
                    ┌──────────────┐
   light-module ───▶│  tod-module  │
                    └──────┬───────┘
        direct setter ┌────┴─────────────────────┐ 事件总线 onTimeChanged/onPhaseChanged
                      ▼                           ▼
        sky / ambient / hdri / shadow      SparkComponent（2.1 染色 / 2.2 envMap 触发）
        （tod 直接 import + 调用）          （订阅事件，tod 不 import spark）
```

- **直接 setter**（同 light 体系单例，无循环）：sky / ambient / hdri / shadow。
- **事件总线**（避免反向耦合）：spark 高斯染色（2.1）、renderEnvMap 触发（2.2）。

### C. 测试约束

- 沿用 `node:test` + `.test.mjs`，新增/扩展：
  - `test/tod-keyframe-curve.test.mjs`：补 shadow / cloud 插值用例。
  - `test/tod-module.test.mjs`：补 applyTime 调用 shadow、updateUniforms 含 cloud 字段、各开关默认关闭时的零调用回归。
  - 高斯染色 / envMap 用 mock 验证事件回调与 setter 入参。
- 现有测试套件（`tod-module` / `tod-keyframe-curve` / `shadow-module`）全部通过，无回归。

### D. 注册决策（DEC-TOD-001）总结

各子阶段均沿用 DEC-TOD-001「TOD 为唯一真相源 + 三元注册决策」模式：

- `shadow`：无条件注册，直接调用（无新决策）。
- `spark`：不纳入 TOD 注册依赖，经事件总线驱动。
- `hdri`：2.2 引入 `envMapMode` 互斥决策（renderEnvMap 时忽略 hdriUrls 分支）。

### E. `@changelog` 同步要求

- 实现各子阶段时，所有新增/重度修改文件头部维护 `@changelog` 块（版本号 + 变更说明 + `REQ`/`TECH` 关联 + `@author DannyCheung`）。
- 各子阶段独立递增版本号；关联 `REQ: 20260612-tod-phase2-linkage` 与对应子阶段 TECH 章节（本文件 Phase 2.1 / 2.2 / 2.3）。

---

## 实现期改动清单（本次仅产出本文档）

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/
├── light/tod/plan/tod-phase-2-linkage.md   # [本文件]
├── light/tod/plan/tod-roadmap.md           # [MODIFY] Phase 2 章节已改写（4 主题 + 3 子阶段）
│
│  —— Phase 2.1 ——
├── components/spark-component.ts           # [MODIFY] setTodTint/setTodTintEnabled + 内部 SplatEdit/SplatEditSdf
│
│  —— Phase 2.2 ——
├── light/hdri/hdri-module.ts               # [MODIFY] 新增 setEnvironmentTexture 注入接口
│
│  —— Phase 2.3 ——
├── light/tod/tod-module.ts                 # [MODIFY] import shadowModule；applyTime 追加 shadow + 补传 cloud
├── light/tod/tod-types.ts                  # [MODIFY] TodSnapshot 增 shadow
├── light/tod/curves/keyframe-curve.ts      # [MODIFY] lerpSegment 插值 shadow；lerpSky 插值 cloud
├── light/tod/curves/default-keyframes.ts   # [MODIFY] 5 段补 shadow + 夜晚云参数
│
└── ../../../../types/gs.ts                  # [MODIFY] TodConfig/TodKeyframe/TodSkyKeyframe 追加可选字段（见类型扩展总表）
test/tod-module.test.mjs                     # [MODIFY] 补 shadow/cloud/染色 用例
test/tod-keyframe-curve.test.mjs             # [MODIFY] 补 shadow/cloud 插值用例
```

> **本阶段交付边界**：以上为后续实现蓝本，本次**仅产出本文档 + roadmap Phase 2 改写**，不进行任何业务代码改动。
