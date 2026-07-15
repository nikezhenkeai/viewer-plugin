# Phase 04 — CLARIFY_DIALOG 澄清对话日志

- **需求**: REQ-20260427-light-ecs-module
- **轮次**: 1（一轮收敛，未触发下一轮）
- **完成时间**: 2026-04-27 11:36
- **未决问题**: 0

---

## 1. 决议总览

| # | 等级 | 主题 | 选择 | 决议要点 |
|---|---|---|---|---|
| Q1 | P1 | SkyConfig.sun 默认值 | A | sun 字段缺失时用默认值创建（color=white, intensity=1, position 自动跟随 sky.elevation/azimuth），**不支持 shadow** |
| Q2 | P1 | CloudConfig.enabled 字段 | A | **删除** `enabled` 字段，统一走「字段存在 → register；字段不存在 → 不 register」 |
| Q3 | P1 | DirectionalLight name 重复 | B | 后者覆盖前者 + `console.warn`（最终配置数组中保留最后一个 name 出现位置） |
| Q4 | P1 | 子模块未 register 时静态 API 行为 | A | **Throw Error**（`Module not registered: <ModuleName>`），调用方需先判断是否 registered |
| Q5 | P1 | 大模块按需注册机制 | A | 链式 `engine.use(rendererModule).use(lightModule).start()` |

---

## 2. 决议详细描述

### Q1 — SkyConfig.sun 字段语义（决议：A）

**原始问题**: 当 `lighting.sky` 启用但未配置 `sun` 子字段时，如何处理？

**决议**:

- 当 `SkyConfig` 存在但 `sun` 字段缺失时，`SkyModule.register` 内部使用默认值创建 sun:
  - `color = 0xffffff`（white）
  - `intensity = 1`
  - `position` 自动由 `sky.elevation` / `sky.azimuth` 计算（球面坐标转笛卡尔）
- **不支持** `castShadow` / `shadowMapSize` 等阴影配置（本轮 Out of Scope）
- 当 `SkyConfig.sun` 存在时使用配置值覆盖默认值；`position` 仍跟随 sky，**不支持** sun.position 独立配置

**类型定义建议**:

```typescript
type SkyConfig = {
  turbidity?: number;          // 默认 10
  rayleigh?: number;            // 默认 2
  elevation?: number;           // 默认 60
  azimuth?: number;             // 默认 180
  sun?: {
    color?: number;             // 默认 0xffffff
    intensity?: number;         // 默认 1
    // 注意：不允许 position（强制跟随 sky）
    // 注意：不支持 castShadow（Out of Scope）
  };
};
```

**影响范围**: §3.1.1 SkyState 结构、§3.1.2 SkyModule 静态 API、§3.1.8 SkyConfig 类型；Phase 07 DESIGN 时 sun 创建逻辑必须实现默认值兜底。

---

### Q2 — CloudConfig.enabled 字段（决议：A）

**原始问题**: 现有配置示例中 `cloud.enabled` 字段是否保留？

**决议**:

- **删除** `enabled` 字段。
- 配置存在性即注册条件:
  - `lighting.cloud` 字段存在 → CloudModule 被 register
  - `lighting.cloud` 字段不存在（或显式为 `undefined`）→ CloudModule **不** register（零开销）
- 现有 demo / 测试配置中的 `cloud.enabled: true/false` 写法**需要在迁移时清理**（写法已破坏，由 Phase 12 IMPLEMENT 阶段在迁移配置时完成）
- 不支持运行时切换显隐（如需切换，需 destroy CloudModule）

**类型定义建议**:

```typescript
type CloudConfig = {
  // 不再有 enabled 字段
  density?: number;
  speed?: number;
  // ... 其他云参数
};
```

**影响范围**: §3.1.5 CloudConfig、§5.3 子模块按需注册逻辑伪代码（修正：`if (lightingConfig?.cloud) await ctx.engine.register(cloudModule)`）；Phase 12 IMPLEMENT 需扫描全工程 `cloud.enabled` 引用并清理。

---

### Q3 — DirectionalLight name 重复处理（决议：B）

**原始问题**: 配置数组中 2 个 directional 元素 `name` 相同时如何处理？

**决议**:

- 启动时遇到重复 name → `console.warn(\`[DirectionalModule] Duplicate light name "<name>", later config overrides earlier\`)` + **后者覆盖前者**
- 内部数据结构使用 `Map<string, DirectionalLightEntry>`（key=name），覆盖即调用 `map.set(name, newEntry)` 自然覆盖
- 不 throw（避免单个配置错误导致全局启动失败）
- 不自动加索引后缀（避免静态 API `setIntensity(name, v)` 找不到原始 name）

**伪代码**:

```typescript
const lightMap = new Map<string, DirectionalLightEntry>();
for (const cfg of directionalConfigs) {
  if (lightMap.has(cfg.name)) {
    console.warn(`[DirectionalModule] Duplicate light name "${cfg.name}", later config overrides earlier`);
  }
  lightMap.set(cfg.name, createDirectionalLight(cfg));
}
```

**影响范围**: §3.1.4 DirectionalState 结构（key=name 的 Map）、§3.1.4 DirectionalModule.register 实现；Phase 11 SELF_CHECK 用例必须覆盖「name 重复 + 覆盖语义」。

---

### Q4 — 未 register 时静态 API 行为（决议：A）

**原始问题**: `lighting.sky` 缺失但调用方仍调用 `SkyModule.setTurbidity(ctx, v)` 时如何反应？

**决议**:

- 静态 API 入口处统一执行守卫:
  ```typescript
  static setTurbidity(ctx: ECSContext, value: number) {
    const module = ctx.engine.getModule(SkyModule);
    if (!module) {
      throw new Error('[SkyModule] Module not registered. Ensure lighting.sky is configured before calling SkyModule.setTurbidity()');
    }
    // ... 业务逻辑
  }
  ```
- 错误信息须包含**模块名 + 必要的配置位置提示**，便于调用方快速定位
- 抽象到通用守卫函数 `assertModuleRegistered(ctx, ModuleClass, configHintPath)` 减少重复

**理由**: 严格模式可在最早期暴露「调用方未感知模块按需注册」的错误，避免 silent no-op 导致 UI 状态与数据不一致难以排查。

**影响范围**: §3.1.2 / §3.1.3 / §3.1.4 / §3.1.5 所有子模块的静态 API 入口；Phase 07 DESIGN 抽象通用守卫；Phase 11 SELF_CHECK 用例必须包含「未 register 时调用静态 API throws」。

---

### Q5 — 大模块按需注册机制（决议：A）

**原始问题**: PRD §5.2 ABC 三方案中是否有偏好？

**决议**:

- 采用 **A 链式 API**:
  ```typescript
  WebEngine.create(canvas)
    .use(rendererModule)
    .use(lightModule)
    .use(/* ... 其他主模块 */)
    .start(config);
  ```
- `engine.use(module)` 返回 `engine` 自身（流式），register 在 `start()` 内集中执行
- `start(config)` 内部按 `use` 顺序遍历 modules 调用 `module.register(ctx, config)`
- 子模块 register 仍在父模块 register 内完成（按 PRD §5.3 伪代码）

**理由**:
- 流式 API 直观，配置驱动 + 代码控制兼顾
- 避免 C 方案的 `MODULE_REGISTRY` 全局白名单耦合
- 比 B 方案的 `{ modules: [...] }` 配置项更易扩展（可链式插入条件分支）

**影响范围**: WebEngine 主入口（`packages/viewer-sdk/.../web-engine.ts` 或同等位置）需要新增 / 改造 `use()` 方法；Phase 07 DESIGN_ARCHITECT 必须输出 WebEngine.use 接口契约 + 调用顺序保证；Phase 12 IMPLEMENT 改造 `scene-manager.ts` 中 WebEngine 创建调用。

---

## 3. 未决问题

无。所有 P0 / P1 项均已收敛。

---

## 4. 后续阶段输入

以下决议**必须**作为以下阶段的强约束输入：

| 决议 | 强约束阶段 | 约束内容 |
|---|---|---|
| Q1 | Phase 06 RESEARCH / Phase 07 DESIGN | sun 默认值 + position 跟随 sky 的算法实现 |
| Q2 | Phase 12 IMPLEMENT | 删除 `cloud.enabled` 字段 + 全工程引用清理 |
| Q3 | Phase 07 DESIGN / Phase 11 SELF_CHECK | DirectionalState 用 Map<name>；测试用例覆盖重复 name |
| Q4 | Phase 07 DESIGN | 抽象 `assertModuleRegistered` 守卫；所有静态 API 入口统一接入 |
| Q5 | Phase 07 DESIGN | WebEngine.use 链式 API 契约 + register 顺序保证 |
