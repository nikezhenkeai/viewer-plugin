# Phase 03 — CLARIFY_ANALYZE 产物：待澄清项清单

> **Agent**: clarify-agent  
> **生成时间**: 2026-04-27 11:30  
> **PRD 基线**: `prd.md`（383 行）  
> **审阅原则**: 精准提问、不过度提问；需求层歧义提问、技术实现细节交给 DESIGN

---

## 1. 审阅总结

| 维度 | 状态 |
|------|------|
| 已清晰的章节 | §1 背景目标 / §2 角色 / §3.1.7 删除清单 / §3.2 OOS / §4.1-4.4 DoD / §5.3 子模块按需注册逻辑 / §9 已澄清决策 |
| 待澄清项总数 | 5 项（0 个 P0、5 个 P1、0 个 P2 进入对话） |
| 是否需进入 DIALOG | ✅ 是（P1 ≥ 1） |

**已澄清决策（PRD §9 锁定，CLARIFY 不重复）**：父子型架构 / 大模块按需注册 / 子模块按子字段存在性 register / 配置缺失零开销 / directional 单次 register 多盏 / 完全 Breaking / P0 一轮全交付。

---

## 2. 待澄清项清单

### Q1 — SkyConfig.sun 字段语义 [P1]

**位置**: PRD §3.1.8、§3.1.2

**疑点**:
- PRD 新增 `SkyConfig.sun?: { color?, intensity? }`，但未明确：
  - **(a)** 当 `sky` 启用但 `sun` 字段未配置时，`SkyState.sun` 是否仍创建（用默认值），还是为 `null`/`undefined`？
  - **(b)** Sun 的 **position** 完全由 `sky.elevation/azimuth` 自动计算（跟随 sky），还是允许 `sun.position` 独立覆盖？
  - **(c)** Sun 是否需要 `castShadow` / `shadow.mapSize` 等阴影配置？

**影响**: SkyModule.state 类型定义、register 创建逻辑、静态 API 表面

**待用户决策**:
- 默认值方案 vs 必须显式配置
- Sun 始终跟随 sky 还是允许解耦
- Shadow 字段本轮是否纳入

---

### Q2 — Cloud `enabled` 字段是否保留 [P1]

**位置**: PRD §1.1（cloud 配置示例含 `enabled`）、§5.3 伪代码

**疑点**:
- PRD §5.3 的 register 判断：`lightingConfig?.cloud?.enabled !== false && lightingConfig?.cloud`
- 这意味着 `cloud: { enabled: false, ... }` 与 `cloud` 字段不存在 **等价**（都不 register）
- 与 PRD §1.3「按需加载、字段缺失零开销」语义重叠
- **`enabled` 字段是否还有存在意义？**

**3 个候选**:
- **A** 删除 `enabled` 字段，统一走「字段存在 = register」（最干净，但是 Breaking 配置）
- **B** 保留 `enabled` 字段，`enabled: false` = 不 register（与字段缺失等价，仅多一种写法）
- **C** 保留 `enabled` 字段，`enabled: false` = register 但隐藏（CloudModule.state 存在但 cloudGroup.visible = false，支持运行时切换）

**影响**: CloudConfig 类型、CloudModule.register 逻辑、配置兼容性（A 会破坏现有 demo 配置）

---

### Q3 — DirectionalModule `name` 重复处理 [P1]

**位置**: PRD §3.1.5、§6.3 风险表（已识别但未决议）

**疑点**:
- `DirectionalState.lights: Map<string, THREE.DirectionalLight>` 以 `name` 为 key
- 配置数组中 2 个元素 `name` 相同时的行为未定

**3 个候选**:
- **A** 启动时 throw（严格校验，强制配置作者修正）
- **B** 后者覆盖前者（warn 但继续，最终只剩 1 盏）
- **C** 自动加索引后缀（`mainLight`、`mainLight#1`、`mainLight#2`）

**影响**: DirectionalModule.register 校验逻辑、配置作者使用体验

---

### Q4 — 子模块未 register 时静态 API 行为 [P1]

**位置**: PRD §3.1.2~3.1.5（所有静态 API）

**疑点**:
- 例如 `lighting.sky` 未配置 → SkyModule 未 register
- 此时调用 `SkyModule.setTurbidity(ctx, v)` 应该如何反应？

**3 个候选**:
- **A** Throw `Error('SkyModule not registered, check lighting.sky config')`（严格，强制调用方判断）
- **B** Warn + silent no-op（宽松，避免崩溃）
- **C** Silent no-op（最宽松，但调试困难）

**影响**: 所有 4 个子模块的所有静态 setter API 实现模板

---

### Q5 — 大模块按需注册机制 ABC 是否有用户偏好 [P1, optional]

**位置**: PRD §5.2

**疑点**:
- PRD 明确把方案选型交给 Phase 07 DESIGN_ARCHITECT
- 但若用户已有强偏好（如「就要链式 use()」），可在 CLARIFY 锁定，省去 DESIGN 阶段的探索

**3 候选 + 1 选项**:
- **A** 链式 `engine.use(rendererModule).use(lightModule).start()`
- **B** 声明式 `WebEngine.create(canvas, config, { modules: [...] })`
- **C** ConfigManager 白名单驱动
- **D** 无偏好，交 Phase 07 DESIGN_ARCHITECT 评审定型

**影响**: WebEngine 入口 API 形态、所有大模块的注册声明位置

---

## 3. 不进入 DIALOG 的疑点（自决/交 DESIGN）

| # | 疑点 | 处理 |
|---|---|---|
| N1 | 「register 内嵌套 register」ECS 引擎是否支持 | 技术约束，DESIGN 阶段验证（属于 Phase 07 范畴） |
| N2 | CloudModule system 主循环时机 | 技术实现，DESIGN 阶段决议（PRD §6.3 已列风险） |
| N3 | AC-10 行数指标 ≤ 2400 是否过严 | 数值估算，IMPLEMENT 阶段实测后可微调 |
| N4 | `cloud-animation-module-adapter.ts` 废弃 vs 合并 | 需 RESEARCH 扫描后定，DESIGN 阶段决议 |
| N5 | 单测基础设施是否完备 | 实施细节，TEST_PLAN 阶段评估 |

---

## 4. 流转决议

- ✅ **进入 Phase 04 CLARIFY_DIALOG**
- 5 个待澄清项中 Q5 标记为 optional（用户可选 D 跳过）
- DIALOG 完成后由 Phase 05 CLARIFY_REFINE 将答案回写 PRD §9
