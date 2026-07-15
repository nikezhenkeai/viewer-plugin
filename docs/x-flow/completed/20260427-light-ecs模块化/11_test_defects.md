# 缺陷记录 — REQ-20260427-light-ecs-module

> **REQ-ID**: `REQ-20260427-light-ecs-module`
> **Phase**: 14 TEST_VERDICT
> **Agent**: 05-test-agent
> **执行日期**: 2026-04-28
> **依据**: `09_test_report.md` v1.1.0 + `10_test_acceptance-checklist.md` v1.0.0

<!-- @changelog -->
| 版本 | 变更说明 | 关联 |
| ---- | ------- | ---- |
| v1.0.0 | 初始缺陷记录：0 阻断 + 1 严重待签字 (WARN-001) + 2 一般已修复 (AUTO-FIX-001/002) | REQ: 20260427-light-ecs-module PHASE: 14-test-verdict |
<!-- /@changelog -->

**@author** fancylin

---

## 0. 缺陷统计

| 严重度 | 数量 | 状态 |
|-------|------|------|
| 🔴 阻断 | **0** | — |
| 🟡 严重 | **1** | WARN-001 待用户签字（推荐方案 A） |
| 🟢 一般 | **2** | 自动化阶段已即时修复（AUTO-FIX-001/002） |
| **合计** | **3** | 0 阻断 / 0 待修复 / 1 待决策 / 2 已修复 |

---

## 1. 缺陷明细

| # | 严重度 | 类别 | 描述 | 来源 | 关联 AC/E2E | 文件 | 根因 | 责任 Agent | 状态 | 处理方案 |
|---|--------|------|------|------|-------------|------|------|-----------|------|---------|
| **WARN-001** | 🟡 严重 | 度量阈值 | scene-manager.ts 实际 **2261 行** > AC-10 v2 阈值 **2150**（差 111 行，全部为 @changelog v2.5.0 大段注释 + 删除项的迁移说明性注释，业务实现 grep 0 命中） | Phase 13 静态 TC-006 | AC-10 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | v2.5.0 重构后保留了大量「已迁移到 XxxModule」的迁移痕迹注释（lines 53~130 + 980-1003 + 1118-1135 + 2145-2259），承担「迁移文档」功能。AC-10 度量未区分「业务行」vs「注释行」 | impl-architect-backend / impl-code | ⏸️ **待用户签字** | **推荐方案 A**: PRD AC-10 阈值由 ≤2150 调整为 ≤2280；详见 `10_test_acceptance-checklist.md` §3 |
| **AUTO-FIX-001** | 🟢 一般 | 代码风格 | console.log template literal 跨行未折叠（prettier 错误） | Phase 13 自动化 lint | AC-Δ4 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/point-light/point-light-module.ts:89` | Phase 11 自检遗漏 — 仅跑 `eslint --check` 未跑 `--fix`，prettier 行宽规则未应用 | impl-code（Phase 10） / impl-self-check（Phase 11） | ✅ **已修复** | `npx eslint --fix`；属事后清理，@changelog 不新增条目 |
| **AUTO-FIX-002** | 🟢 一般 | 代码风格 | `static updateUniforms(...)` 函数签名跨行未折叠（prettier 错误） | Phase 13 自动化 lint | AC-Δ4 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/sky/sky-module.ts:243` | 同 AUTO-FIX-001 | impl-code / impl-self-check | ✅ **已修复** | 同上 |

---

## 2. 阻断缺陷处理（无）

- **0 项** — 无 🔴 阻断级缺陷，无需回退 Phase 09 / Phase 10。

---

## 3. 严重缺陷决策（WARN-001）

### 3.1 决策选项（详见 `10_test_acceptance-checklist.md` §3.2）

| 方案 | 操作 | 路由 |
|------|------|------|
| **方案 A（推荐）** | PRD AC-10 阈值由 ≤2150 调整为 ≤2280 | 直接进入 Phase 15 ARCHIVE（PRD 修订纳入归档动作） |
| 方案 B | 清理 200+ 行迁移注释将行数压到 ≤2150 | 回退 Phase 10 IMPL_CODE |
| 方案 C | 新增 `light/MIGRATION.md` 蒸馏迁移注释后清理源文件 | 扩展 Phase 14 范围（增加 1 项交付物 + 0.5h） |

### 3.2 推荐路由：**方案 A → ACCEPT 进入 Phase 15**

---

## 4. 已修复缺陷追溯（AUTO-FIX-001 / 002）

### 4.1 修复时间线
- **2026-04-28 14:30** Phase 11 自检完成（遗漏 2 处 prettier 错误，未在 self-check 阶段捕获）
- **2026-04-28 15:01** Phase 13 ESLint 验证发现 2 处 prettier 错误
- **2026-04-28 15:02** 即时执行 `npx eslint --fix --rule 'prettier/prettier: error'` 修复
- **2026-04-28 15:03** 复跑 ESLint → 0 errors 确认

### 4.2 EVOL 候选（待 Phase 15 ARCHIVE 沉淀）
- **EVOL-候选-001**: Phase 11 自检脚本应在保存前强制 `eslint --fix` 而非仅 `eslint --check`，避免遗漏样式错误流到 Phase 13

---

## 5. 进化候选汇总（来自 Phase 14 缺陷分析 + 测试报告）

| 候选 ID | 触发 | 概要 | 优先级 | Phase 15 沉淀目标 |
|---------|------|------|-------|-------------------|
| **EVOL-候选-001** | retry-success | Phase 11 自检脚本应强制 `eslint --fix` | medium | `.codebuddy/memory/evolve/corrections.md` + Rules（self-check 规则） |
| **EVOL-候选-002** | key-info | scene-manager 大型重构后行数验证应区分业务行/注释行（引入 `grep -cE "^\s*(//\|\*\|$)"` 计算注释比例） | medium | `.codebuddy/memory/evolve/corrections.md` + 测试计划模板 |
| **EVOL-候选-003** | retry-success | 测试计划阶段应基于实际代码字段命名而非通用术语（如 TC-008 用 `inflight/cache` vs 实际 `loadingPromise`） | low | `.codebuddy/memory/evolve/corrections.md` + Phase 12 测试计划规则 |

---

## 6. 完成 Checklist

- [x] 缺陷统计已生成（0 阻断 / 1 严重 / 2 一般）
- [x] 每个缺陷已标注严重度 + 类别 + 来源 + 关联 AC + 文件 + 根因 + 责任 Agent
- [x] WARN-001 决策方案 A/B/C 已说明 + 推荐方案 A 路由
- [x] AUTO-FIX-001/002 修复时间线已追溯
- [x] 3 项 EVOL 候选已识别（待 Phase 15 沉淀）
- [ ] 用户对 WARN-001 签字（待 HALT 后填入）

---

**Phase 14 缺陷记录完成 — ✅ 0 阻断 + 1 严重待签字 + 2 已修复，HALT 等待用户对 WARN-001 决策。**
