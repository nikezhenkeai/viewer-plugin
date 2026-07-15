# TOD 系统 — 路线图（Phase 2 ~ Phase 5）

> Phase 1 MVP 已落地（参见 `tod-phase-1-mvp.md`），完成 Sky / Sun / Ambient / HDRI 的协调 + 24h 控制 API + 双事件总线。
> 本文档勾勒后续阶段的范围与关键任务，**不展开实现细节**，每个 Phase 启动时再写各自的详细 plan。

---

## Phase 2 — TOD 与其他模块的联动

> **主题**：让 TOD 从「驱动 sky/sun/ambient/hdri」扩展到「单向联动高斯渲染 + 阴影 + 云」，使整个场景（包括高斯泼溅主体）随昼夜统一呼吸。
> **详细计划**：见 `tod-phase-2-linkage.md`（含各子阶段范围、API 落点、签名建议、类型扩展、互斥关系、风险、测试）。
> **依赖方向**：维持单向 `light-module → tod → {sky, ambient, hdri, shadow, spark}`，被联动子模块零感知 TOD。

### 4 个联动主题

| # | 主题 | 子模块 | 机制要点 |
|---|------|--------|---------|
| 1 | 高斯整体昼夜染色 | `spark`（SparkComponent / GaussianComponent） | 高斯无 PBR 受光管线，"动态光照"=体积式调色；用 `SplatEdit(MULTIPLY)` + `SplatEditSdf(type=ALL)` 全局染色，颜色取 `sun.color` 与 `ambient.color` 的加权混合 |
| 2 | 高斯 envMap（反射） | `spark` + `hdri` | TOD phase 切换时用 `SparkRenderer.renderEnvMap` 把含程序化天空的场景烘成环境贴图，注入 `scene.environment` 反向影响 PBR mesh 反射；与"手动 hdriUrls"互斥 |
| 3 | 阴影联动 | `shadow` | 按时段调整阴影颜色/透明度（`setShadowAppearance`）；当前 `applyTime` 完全未触达 shadow |
| 4 | 云联动 | `sky`（vendored fbm 云） | 按时段调整云 `coverage`/`density`（夜晚降低模拟月光下暗淡云层）；**不改 sky-shader**，复用 `updateUniforms` 已支持的 cloud 入参 |

### 3 个子阶段拆分

- **Phase 2.1 — 高斯 dynamic-lighting（整体昼夜染色）**：主题 1。SparkComponent 暴露 `setTodTint`/`setTodTintEnabled`，内部维护全局 `SplatEdit`+`SplatEditSdf`；TOD 经事件总线 `onTimeChanged` 把 `mix(sun.color, ambient.color, w)` 写入 `sdf.color`。
- **Phase 2.2 — 高斯 envMap（renderEnvMap）**：主题 2。新增 `hdriModule.setEnvironmentTexture(ctx, texture)` 注入通道 + `TodConfig.envMapMode: 'hdriUrls' | 'renderEnvMap'` 互斥开关；renderEnvMap 异步、单次开销大，节流到 phase 跨界触发。
- **Phase 2.3 — Shadow + Cloud 联动**：主题 3+4。`TodKeyframe.shadow` 驱动 `shadowModule.setShadowAppearance`；`TodSkyKeyframe.cloudCoverage/cloudDensity` 经 `applyTime` 的 `skyModule.updateUniforms` 补传（sky 侧零改动）。

### 边界约束

- 仅向 `TodConfig` / `TodKeyframe` / `TodSkyKeyframe` **追加可选字段**，不删改既有字段（详见 `tod-phase-2-linkage.md` 类型扩展总表）。
- 子模块保持零感知 TOD：只接受 setter 调用，不感知调用方是 TOD 还是 DebugPanel。
- 沿用 DEC-TOD-001 注册决策模式（尤其 2.2 的 envMapMode 互斥分支）。

> **与 Phase 3 的关系**：Phase 3 的「HDRI cross-fade（双纹理渐变）」与本阶段 2.2 的「renderEnvMap 程序化 envMap」是两条独立通道——前者解决"配置式 HDRI 跨 phase 平滑过渡"，后者解决"由实时天空烘焙出反射环境"；二者可在 Phase 3 评估是否合并到统一的环境过渡链路。

---

## Phase 3 — 点光源与 HDRI 渐变

### 范围

- **PointLightModule（点光源数组）**：按时段统一 visible 控制；夜晚 / 黄昏后期可见，白天隐藏
- **HDRI cross-fade**：MVP 的硬切升级为双纹理渐变（避免视觉跳变）

### 关键设计点

- `TodKeyframe` 扩展 `pointLight?: { intensityScale?, visibleHours? }`（为后续做更复杂的开关时段做准备）
- `hdriModule` 新增 `setEnvironmentBlend(textureA, textureB, t)` API，内部需扩展 shader 或在材质 onBeforeCompile 注入混合 chunk
- todModule 在 phase 跨界期间持有 `prevHdriTexture` 与 `currentHdriTexture` 两个引用，每帧推 t 给 hdriModule
- HDRI 缓存策略升级：跨界期间双 phase 都不可淘汰

### 风险

- HDRI cross-fade 可能需要修改 hdriModule 内部 shader 注入，与现有 Three.js scene.environment 机制有兼容性约束
- 需评估能否退而求其次：用 ambient.intensity 渐变 + scene.background.opacity 渐变近似 cross-fade

---

## Phase 4 — 物理近似曲线 + 调试编辑器

### 范围

- **PhysicalCurve（实现 TodCurve 接口）**：基于经纬度 + 日期 + 太阳天文学算法（Solar Position Algorithm, SPA）计算太阳真实方位
- **关键帧调试编辑器**：DebugPanel 内嵌时间轴 UI，可拖拽各 phase 的 keyframe 字段并实时预览
- **多曲线切换**：`setCurve(ctx, curveImpl)` 运行时切换 KeyframeCurve ↔ PhysicalCurve

### 关键设计点

- 引入小型 SPA 库（如 `suncalc`，~10KB，MIT 许可）或自实现核心公式
- TodConfig 追加 `physical?: { latitude, longitude, dateISO, useRealSky? }`
- DebugPanel 时间轴 UI 复用现有 lil-gui 或新建专用组件
- 与 manualOverride 互锁：编辑器拖拽时自动 lock，松手后 unlock

---

## Phase 5（可选） — 高级氛围

### 范围

- **月相**：根据日期推算月相，影响夜间环境光强度与方向（月光替代太阳光）
- **shadowModule 自适应**：太阳 elevation 大变化时，自动重算 shadow camera bbox（追踪可见对象 AABB）
- **雾色 / 天空盒色调联动**：fog color 跟随 sky 色调过渡；HDR tone mapping 曝光 EV 跟随时段
- **天气联动**：与未来的 weather 模块协作（雨天压低 turbidity、雾天提升 mie 等）

### 关键设计点

- 月相曲线需独立于 5 段制 phase（按朔望月 ~29.5 天周期）
- shadowModule.recomputeCameraBounds 是否触发 shader 重编需测量
- 雾色联动可能需要 SceneManager 暴露统一的 fog setter

---

## 设计决策记录（DEC）

### DEC-TOD-001：TOD 作为 sky/hdri 的唯一真相源（Phase 1，v1.7.0 落地）

**背景**：`timeOfDay` 与 `lighting.sky` / `lighting.hdri` 两套配置并存时语义模糊，用户需重复配置且两者可能打架。

**决策**：`lighting.timeOfDay` 存在时，TOD 成为被接管子模块的唯一真相源，用户无需再写对应子模块配置。

**LightModule 注册决策模式**（Phase 2+ 接入新子模块时**沿用此模式**）：

| 子模块 | 非 TOD 模式 | TOD 模式 |
|--------|------------|----------|
| `sky` | `lighting.sky` 存在才注册 | **强制注册**（TOD 依赖其实例 API） |
| `hdri` | `lighting.hdri` 存在才注册 | 改由 **`timeOfDay.hdriUrls` 非空** 决策（忽略 `lighting.hdri`） |
| `ambient` | 永远注册（BUG-002 兜底） | 永远注册，被 TOD 首帧覆盖 |

**实现要点**：
- register 条件用三元 `todEnabled ? <TOD 决策> : <原条件>`，保证未配 timeOfDay 时零行为变化
- 子模块保持零感知：被接管的初始配置值由 TOD `init` 末尾首帧 `applyTime` 同步覆盖（首次渲染前完成，用户不可见中间值）
- 「以 TOD 为准」对 sky/ambient 靠覆盖天然满足；对 hdri 靠「忽略 `lighting.hdri` 注册决策」满足

**Phase 2 待沿用此模式的子模块**：
- `shadow`：当前**无条件注册**（总存在，`setShadowAppearance` 可安全调用）。接入 TOD 时无需新增注册决策，仅在 `applyTime` 末尾追加调用即可（`tod-module` 顶部 import `shadowModule`）
- `spark`（高斯）：SparkRenderer 由 `GaussianComponent.ensureSparkRenderer` 创建并挂载，按 `scene.uuid:type` 缓存。TOD **不直接 import spark**，染色经 SparkComponent 暴露的 setter + 事件总线驱动，避免反向耦合
- `hdri` envMap 互斥：2.2 引入 `timeOfDay.envMapMode='renderEnvMap'` 时，沿用 DEC-TOD-001 的「忽略 hdriUrls 注册分支」思路，使 renderEnvMap 通道与配置式 hdriUrls 二选一
- ~~`directional`~~：directional 兜底问题已在前序 commit 处理，不纳入本阶段
- ~~`cloud`（旧 Sprite 假云）~~：已删除，云能力并入 vendored Sky 的 fbm 程序化云，经 `skyModule.setCloudCoverage/setCloudDensity` 调整

---

## 共通事项

- **API 兼容性**：每个 Phase 仅向 TodConfig / TodKeyframe **追加**可选字段，不删除/改名既有字段；保证已有用户配置不破坏
- **测试约束**：每个 Phase 必须补齐对应单元测试，沿用 node:test + .test.mjs 风格
- **文档**：每个 Phase 启动前在 `light/tod/plan/tod-phase-N-xxx.md` 写详细 plan；完成后 `@changelog` 同步

## 不打算做的事（明确 YAGNI）

- 多个 TOD 实例并存（场景内独占一个 todModule，多场景隔离由 GameContext 隔离机制保证）
- 实时网络时间同步（与抽象时间模型冲突，业务方可在 setTime 外层包装）
- 跨 viewer-sdk 边界的 TOD 状态序列化（业务方可自行存储 currentHour 并在重新加载时 setTime 恢复）
