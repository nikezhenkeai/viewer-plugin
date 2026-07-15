---
req_id: REQ-20260427-light-ecs-module
title: Light ECS 模块化改造（含 sky/cloud/ambient/directional/hdri/point-light 6 子模块）
slug: 20260427-light-ecs模块化
priority: P0
owner: fancylin
created_at: 2026-04-27T10:57:00+08:00
completed_at: 2026-04-28T15:42:00+08:00
duration_calendar: 2 个工作日（实际工时累计约 8h）
keywords:
  - light
  - ecs
  - module
  - sub-module
  - sky
  - cloud
  - ambient
  - directional
  - hdri
  - point-light
  - webengine
  - 按需注册
  - 父子模块
  - module-state
  - launch-chain
agents_involved:
  - init-agent
  - clarify-agent
  - design-architect-agent
  - 03-design-agent
  - impl-architect-agent
  - impl-code-agent
  - implement-agent
  - test-agent
phases_completed:
  - 01-init-setup
  - 02-init-archive-scan
  - 03-clarify-analyze
  - 04-clarify-dialog
  - 05-clarify-refine
  - 06-design-explore (×2 含 v2 增量摸底)
  - 07-design-architect (×2 含 v2 HdriModule/PointLightModule)
  - 08-design-task-split (×2 含 v2 增量任务)
  - 09-impl-architect-backend
  - 10-impl-code (×2 含 v2 HDRI/PointLight)
  - 11-impl-self-check (×2)
  - 12-test-plan
  - 13-test-execute
  - 14-test-verdict
  - 15-archive-complete
metrics:
  files_created: 13
  files_modified: 11
  files_deleted: 1
  lines_net_delta: -622
  scene_manager_lines_before: 3224
  scene_manager_lines_after: 2261
  scene_manager_lines_reduction_pct: "29.9%"
  ac_total: 22
  ac_pass: 21
  ac_warn_accepted: 1
  ac_fail: 0
  test_cases_total: 37
  test_cases_pass: 36
  test_cases_warn: 1
  pass_rate: "97.3%"
  defects_blocker: 0
  defects_severe_accepted: 1
  defects_minor_fixed: 2
  bugs_caught_in_test: 1
  evol_records_added: 4
  evol_pending_for_rules: 2
  modules_added: 6
  static_apis_added: 48
  search_budget_used: 35
  search_budget_limit: 50
risks_total: 17
risks_resolved_or_mitigated: 16
risks_open_accepted: 1
supersedes:
  - reqId: 20260424-sky-ecs模块化
    archivedTo: docs/x-flow/completed/20260424-sky-ecs模块化-superseded-by-20260427-light-ecs
    reason: Sky 模块被纳入 Light 大模块作为子模块统一规划
related_archives:
  - 20260422-渲染视口ECS模块（基线 IEngineModule 架构）
  - 20260424-resource机制移除（确认 lightGroup → Module.state）
---

# 归档摘要 — Light ECS 模块化改造

> Phase 15 ARCHIVE_COMPLETE 自动汇编。整合 PRD / tech-design / impl-log / test-report / acceptance-checklist / defects 全链路产物。

---

## 1. 需求概述

将 `scene-manager.ts` 内臃肿的光照体系（sky / cloud / ambient / directional / hdri / point-light）按 ECS **父子模块**模式抽取重组为独立的 `LightModule` 父模块 + 6 个子模块。

```
LightModule (priority 60，持 lightGroup 共享 state)
├── HdriModule        (priority 59) — HDRI 环境贴图（KTX2/UltraHDR/RGBE）
├── AmbientModule     (priority 61) — THREE.AmbientLight
├── SkyModule         (priority 62) — Sky shader + Sun
├── DirectionalModule (priority 63) — Map<name, DirectionalLight> 多盏
├── PointLightModule  (priority 64) — Map<name, PointLight> 多盏
└── CloudModule       (priority 65) — 粒子云 + 动画 system
```

**核心设计原则**:
1. **按需注册**：`LightModule.init` 内按 `lighting.{xxx}` 子字段存在性主动 register；缺失即零开销
2. **必需模块兜底**：`ambient` / `directional` 永远 register（人物可见性必需），无配置时使用内置默认值
3. **API 形态**：`Module.state` 唯一通道 + 静态方法首参 `ctx`；删除 `scene-manager` 30+ 方法 + 8+ 字段
4. **链式启动**：`WebEngine.use(lightModule).launch()`（避开与已有 `start()` 冲突）

---

## 2. 关键决策（Decision Records）

### 2.1 PRD 阶段澄清决议（Phase 04 / 05）

| ID | 主题 | 决议 |
|----|------|------|
| D-5 | sun 默认值 | 提供 SkySunConfig 默认值，sky 启用时自动应用 |
| D-6 | cloud.enabled 字段 | 删除（与 sky.enabled 对称） |
| D-7 | 重复 name | 后者覆盖前者 |
| D-8 | 未注册子模块的静态 API 调用 | `assertModuleRegistered` throw（fail-fast） |
| D-9 | 大模块注册形态 | 方案 A：`WebEngine.use(lightModule).launch()` 链式 |

### 2.2 ADR 锁定（共 9 项）

ADR-1 ~ ADR-7（v1.1.0 tech-design）+ ADR-8（HdriModule Debug 双路径）+ ADR-9（PointLightModule YAGNI 无 static API）。

### 2.3 范围扩张（DEC-20260427-001）

Phase 11 ACK 后用户提出"setupLights 是否应合并入 LightModule"。决策：**回退到 Phase 06 增量设计**，理由：
- HDRI/PointLight 本属 lighting 配置分支，天然应在 LightModule 下
- 当前未闭环，回退成本低于起独立 REQ
- 避免"半 ECS 半 facade"混态

带来 5 个增量任务（B8/B9/B10/D6/D7）+ scene-manager 额外清理 22 项 + DebugPanel 12 处 HDRI 迁移。

### 2.4 用户签字决策

| 决策点 | 选择 | 理由 |
|-------|------|------|
| RISK-DA001 (DA-3) | B 立即 Breaking | 改造干净彻底，避免遗留 @deprecated 技术债 |
| RISK-DA002 (DA-4) | A 同步删 SkyConfig.enabled | 与 D-6 对称；demo 0 影响 |
| WARN-001 决策 | A 放宽 v2 阈值至 2280 | 超出 111 行 100% 为注释/迁移说明，业务清理 grep 0 命中 |

---

## 3. 实现统计

### 3.1 文件变更

| 类别 | 数量 | 关键文件 |
|------|------|---------|
| 新增 | 13 | `light/{hdri,ambient,sky,directional,point-light,cloud}/*-module.ts`、`light-module.ts`、`light/types.ts`、`light/index.ts`、`sky-uniforms.ts`、`cloud-texture.ts` |
| 修改 | 11 | `scene-manager.ts` (v2.5.0)、`types/gs.ts`、`config-manager.ts` (v1.1.0)、`sdk/index.ts`、`scene-viewer/index.ts`、`adapters/index.ts`、`DebugPanel.vue` (v1.2.0)、3 个 demo JSON、`light/types.ts`/`light/index.ts` |
| 删除 | 1 | `cloud-animation-module-adapter.ts`（职责吸收入 CloudModule） |
| **净行数** | **−622** | scene-manager 减少 963 行（3224 → 2261），新增模块累计 ~1100 行（含 v2 HdriModule ~400 + PointLightModule ~150） |

### 3.2 静态 API 增量

| 模块 | 静态 API 数 | 备注 |
|------|------------|------|
| SkyModule | 6 | time/brightness/exposure/contrast/saturation/atmosphere setter |
| CloudModule | 9 | 9 项 setter（speed/density/coverage/opacity/threshold 等） |
| AmbientModule | 2 | setIntensity / setColor |
| DirectionalModule | 7 | addLight / removeLight / setIntensity / setColor / setPosition / setShadow / clear |
| HdriModule | 12 | loadHDRI/loadKTX2/loadRGBE/loadUltraHDR/setEnvironmentIntensity/setBackgroundIntensity 等 |
| PointLightModule | 0 | YAGNI，仅暴露 createPointLight 纯函数 + lights Map |
| **合计** | **48** | 全部走 `assertModuleRegistered` 护栏 |

### 3.3 scene-manager.ts 清理

| Round | 删除范围 | 行数 |
|-------|---------|------|
| v2.3.0 (D1) | sky 13 方法 + cloud 14 方法 + setupAmbientLight + createDirectionalLight + createDefaultDirectionalLights + setupSky + setupCloud | -680 行 |
| v2.5.0 (D7) | 12 public HDRI API + 4 private loader + createPointLight + parseColor + setupLights + 3 字段 + 4 import | -283 行 |
| **合计** | **35+ 方法 + 8+ 字段 + setupLights 入口** | **-963 行 (29.9%)** |

---

## 4. 质量回顾

### 4.1 验收清单（22 项）

- ✅ **PASS**: 21 项
- 🟡 **WARN-Accept (方案 A)**: 1 项 — AC-10 行数从 v2 内部目标 ≤2150 放宽至 ≤2280（实测 2261）
- ❌ **FAIL**: 0
- ⛔ **BLOCKER**: 0

### 4.2 测试统计

| 维度 | 数据 |
|------|------|
| TC 总数 | 37（9 静态/grep + 24 手动回归 + 4 E2E） |
| PASS | 36（含 BUG-002 强制回归 PASS） |
| WARN | 1（行数超 v2 阈值，方案 A 接受） |
| FAIL | 0 |
| 通过率 | **97.3%** |

### 4.3 编译/Lint 状态

- `tsc` 业务代码 type error: **0**
- `eslint` 业务代码 errors: **0**（18 warnings 全部预存）
- `prettier` 自检遗漏 2 处（sky-module.ts:243 / point-light-module.ts:89），Phase 13 即时修复
- vite dev @ 8081 启动成功，HMR 通过

### 4.4 关键质量门禁

| 门禁 | 结果 |
|-----|------|
| E2E-004 BUG-002 强制回归（无 lighting 字段时人物可见） | ✅ PASS — 浏览器验证 fallback 日志 + 视觉一致 |
| Module.state 唯一通道（grep `private ctx` = 0） | ✅ PASS |
| use().launch() 链式入口落地 | ✅ PASS |
| 所有 6 子模块 barrel 导出 | ✅ PASS |

---

## 5. 风险回顾

共登记 **17 项风险**：5 项 PRD 期 (R-001~005) + 12 项 DESIGN 期 (RISK-DA001~012)。

| 状态 | 数量 | 备注 |
|------|------|------|
| resolved / mitigated | 16 | 全部通过 ADR / hotfix / 任务清单消化 |
| accepted | 1 | RISK-DA007（scene-manager 仍保留 physics/debug/npc 等非 light Manager 调用，下轮按需开 REQ） |
| open（结题时） | 0 | RISK-DA005/006/008/009 已通过实测验证关闭 |

**最高严重度风险（RISK-DA001 / R-001 / R-002）** 全部 mitigated；**衍生回归风险（RISK-DA008 DebugPanel 26 处 + RISK-DA009 HDRI 12 处）** 通过 24 项手动回归全 PASS 关闭。

---

## 6. 踩坑经验（Lessons Learned）

### 6.1 BUG-002 — 字段决策语义陷阱（high）

**现象**：D1 Breaking 删除 `createDefaultDirectionalLights` 兜底后，配置无 `lighting` 字段时 0 子模块被 register → 人物全黑

**根因**："字段存在即启用"语义只适用于装饰性模块（sky/cloud），不适用于人物可见性必需的 ambient/directional

**修复**：light-module.ts (v1.1.0) + directional-module.ts (v1.1.0)：ambient/directional 永远 register；DirectionalModule 增 `DEFAULT_DIRECTIONAL_CONFIGS` 内置 3 灯（主/补/背）

**沉淀**：EVOL-20260427-002 → 后续模块化改造必须区分"装饰性 vs 必需性"

### 6.2 EVOL-20260427-001 — Vue SFC 编译陷阱（high）

**现象**：DebugPanel.vue 自检阶段补 `@changelog` 后 vite 编译 `Missing semicolon`

**根因**：babel parser 把 markdown table 的 `|` 当位运算符；`setSky*` / `setCloud*` 中的 `*/` 提前关闭 JSDoc

**沉淀**：`.vue` 文件的 `@changelog` 必须用缩进列表 + 通配符替代 `*/`，已写入 EVOL-20260427-001 + 建议补到 `code-indexing-spec.md`

### 6.3 CORR-009 — 命名冲突（low）

设计文档 `start()` → 实现 `launch()`，因 WebEngine 已存在 `public start(): void` 主循环启动方法。已同步登记到所有相关 changelog。

### 6.4 CORR-010 — 并发幂等（medium）

config-manager.ts `getLightingConfig` 改为 Promise 缓存幂等，避免 LightModule.init 期间多个子模块并发触发抛错。

---

## 7. 进化成果（Evolve）

### 7.1 本轮新增 EVOL 记忆（共 4 条）

| ID | 触发 | 优先级 | 摘要 | target |
|----|------|--------|------|--------|
| EVOL-20260427-001 | self-introduced defect | high | Vue SFC `<script>` @changelog 禁 markdown table + `*/` | memory + rules（建议） |
| EVOL-20260427-002 | user-reported regression | high | 必需模块（ambient/directional）必须永远 register + 内置默认值 | memory |
| EVOL-20260428-001 | retry-success | medium | Phase 11 self-check 必须强制 `eslint --fix` 两步流程 | **rules**（已生成 pending） |
| EVOL-20260428-002 | key-info | medium | 行数类 AC 必须区分业务行/注释行（主指标业务行 + 副指标总行） | **rules**（已生成 pending） |
| EVOL-20260428-003 | retry-success | low | TEST_PLAN TC 必须基于实际字段命名 | memory（首次出现） |

### 7.2 待审阅的 Rules 进化（pending）

`docs/evolve-log/pending/` 下 2 个 EVOL 记录待 Owner 审阅：

1. **EVOL-20260428-001** → 目标：`.codebuddy/skills/x-smart-workflow/phases/11-impl-self-check.md` 追加"强制两步流程：先 --fix 再 --check"
2. **EVOL-20260428-002** → 目标：`phases/12-test-plan.md` 新增"行数类 TC 编写规范"章节 + `.codebuddy/rules/test-agent/RULE.mdc` 追加重构类 AC 度量原则

### 7.3 经验记忆命中复用（共 8 条）

Phase 12 TEST_PLAN 三层记忆检索命中 8 条历史经验全部映射到测试点：EVOL-20260427-001/002、EVOL-20260423-005/007/008、EVOL-20260424-003、CORR-009/010。证明记忆系统在跨需求知识传递中起到了实际效用。

---

## 8. 后续建议

### 8.1 短期（下一个迭代）

- **审阅 pending EVOL**：Owner 审阅 `docs/evolve-log/pending/EVOL-20260428-001/002.md`，决定是否 apply 到 Rules
- **scene-manager 持续清理**：RISK-DA007 accepted — 下轮按需开 REQ 拆 physics / debug / npc / character / orbitControl
- **WARN-001 后续观察**：scene-manager 2261 行包含大量 `@changelog v2.5.0` 迁移注释，建议未来稳定后启动一次"注释归档"清理（迁移到独立 CHANGELOG.md），届时可恢复严格阈值 ≤2150

### 8.2 中长期

- **复用 Light 模块化范式**：本次确立的"父子模块 + 字段决策注册 + 必需模块兜底"范式可推广到 Audio / Physics / Animation 等大模块
- **补充 code-indexing-spec.md**：将 EVOL-20260427-001（Vue SFC `@changelog` 写法）固化到规范，避免后续踩坑
- **DebugPanel ECS 化**：本次 38 处 (26 + 12) 调用迁移虽全 PASS，但 DebugPanel 仍直接依赖各 Module 的静态 API；可考虑后续抽象 DebugBridge 层进一步解耦

### 8.3 已 superseded

`20260424-sky-ecs模块化` 已被本需求取代，归档至 `docs/x-flow/completed/20260424-sky-ecs模块化-superseded-by-20260427-light-ecs/`。

---

<!-- @changelog -->
| 版本   | 变更说明                                  | 关联                                                     |
| v1.0.0 | Phase 15 ARCHIVE_COMPLETE 初版归档摘要     | REQ: REQ-20260427-light-ecs-module Phase: 15-archive    |
<!-- /@changelog -->

@author fancylin
