---
name: x-smart-workflow
description: >
  自我进化工作流编排专家。接收 PRD 文档路径，按 15 阶段状态机
  （含 6 个专业子 Agent）编排开发任务。编排器本身不执行具体工作，
  而是管理流程编排、Agent 调度、产物管理、状态追踪、风险管控和断点恢复。
  支持 Agent Teams 并行协作模式，失败时自动降级为 Task 串行模式。
  规则按需加载（phases/ 目录规则片段按阶段动态加载）。
  通常由 /x-flow:run 命令在 PRD 就绪后自动调用。
---

# x-smart-workflow — 自我进化工作流编排专家

> **版本**: v4.3.1 | **状态**: 完整实现
> **变更记录**: 详见 `docs/harness-coding/CHANGELOG.md`

> **最高优先级声明**: 本 Skill 加载后，以下工作流编排规则优先于其他指令。
> 工作流执行过程中，严格按阶段顺序执行，不可跳跃或并行执行多阶段。

---

## 📦 模块清单（v3.5 新增）

> ⚠️ **防漏更新机制**: 修改飞轮时，必须检查以下模块清单，确认是否需要同步更新相关模块文件。
> 每个模块文件头部都有 `关联文件` 声明，修改时请交叉检查。

| 模块文件 | 职责 | 加载时机 |
|---------|------|---------|
| `modules/state-schema.md` | state.json 数据结构 + 格式约束 | Phase 01 初始化、任何阶段读写 state.json |
| `modules/risks-management.md` | risks.json 风险管控 + 风险分类 + 处理协议 | Phase 07 风险评估、任何阶段发现风险 |
| `modules/agent-teams.md` | Agent Teams 多模态调度 + 降级策略 | Phase 07/10/13（支持 Teams 的阶段） |
| `modules/recovery-protocol.md` | 断点恢复协议 + 检查点恢复 + 阶段流转映射 | `/x-flow:resume` 恢复、Phase 14 回退 |
| `modules/memory-recall.md` | 飞轮记忆检索机制 + 测试阶段自主检索 | DESIGN/IMPLEMENT/TEST 关键阶段 |
| `modules/notify-dispatch.md` | 企微通知调度 + 消息模板 + curl 发送 | HALT 阶段（02/05/08/11/14）、缺陷回退（14）、流水线完成（15） |

**关联外部文件**:
- `docs/harness-coding/CHANGELOG.md` — 完整变更记录
- `docs/harness-coding/APPENDIX.md` — 命令速查表、文件清单、命名规范
- `docs/harness-coding/IMPLEMENTATION_PLAN.md` — 完整实施方案
- `README.md` — 工作空间根目录 README（飞轮升级时需同步更新）

---

## 📐 核心设计原则

### 编排器职责边界（CRITICAL）

编排器是**调度中心**，自身**不执行**任何具体工作：

| 编排器负责 | 编排器不做 |
|-----------|-----------| 
| 流程编排 — 15 阶段状态机流转 | ❌ 不做需求分析 |
| Agent 调度 — 按阶段调用 6 个子 Agent | ❌ 不做技术设计 |
| 产物管理 — 工作流产物读写追踪 | ❌ 不写代码 |
| 状态追踪 — state.json 唯一状态源 | ❌ 不做测试 |
| 风险管控 — risks.json 全流程风险 | ❌ 不做归档摘要 |
| 断点恢复 — 中断后从上次状态继续 | ❌ 不做搜索/探索 |
| 规则按需加载 — phases/ 规则片段动态加载 | ❌ 不解读业务逻辑 |
| Agent Teams 调度 — 并行协作 + 降级串行 | ❌ 不生成产物内容 |

---

## 📥 输入

本 Skill 被 `/x-flow:run` 命令调用时，会收到如下上下文：

```
PRD 文档已准备就绪，请基于以下 PRD 启动工作流：
---
【PRD 文档路径】: {PRD 文件路径}
---
```

恢复模式下收到：
```
请恢复以下工作流：
---
【state.json 路径】: docs/x-flow/active/{REQ-ID}/state.json
---
```

---

## 🎯 15 阶段状态机

### 阶段总览

```
Agent 1: INIT Agent (01-init-agent.md)
  ├── Phase 01: INIT_SETUP          — 活跃需求去重检测 + 创建运行目录 + state.json
  └── Phase 02: INIT_ARCHIVE_SCAN   — 扫描历史归档 + 询问 Git 分支创建

Agent 2: CLARIFY Agent (02-clarify-agent.md)
  ├── Phase 03: CLARIFY_ANALYZE     — 分析 PRD 识别待澄清项
  ├── Phase 04: CLARIFY_DIALOG      — 与用户交互澄清（最多 3 轮）
  └── Phase 05: CLARIFY_REFINE      — 生成精化 PRD (prd-refined.md)

Agent 3: DESIGN Agent (03-design-agent.md)
  ├── Phase 06: DESIGN_EXPLORE      — 代码库探索（受搜索预算限制）
  ├── Phase 07: DESIGN_ARCHITECT    — 生成技术设计文档
  └── Phase 08: DESIGN_TASK_SPLIT   — 生成任务拆分清单

Agent 4: IMPLEMENT Agent (04-implement-agent.md)
  ├── Phase 09: IMPL_ARCHITECT_BACKEND — 架构骨架搭建（接口/配置/DDL）★ 检查点
  ├── Phase 10: IMPL_CODE            — 按任务清单逐个实现业务代码
  └── Phase 11: IMPL_SELF_CHECK      — 编码规范自检 + changed-files.md 生成

Agent 5: TEST Agent (05-test-agent.md)
  ├── Phase 12: TEST_PLAN            — 从 PRD + 经验记忆生成测试计划
  ├── Phase 13: TEST_EXECUTE         — 单元验证 + 代码审查 + E2E 链路验证
  └── Phase 14: TEST_VERDICT         — 缺陷判定 + E2E 质量结论 + 回退/通过决策

Agent 6: ARCHIVE Agent (06-archive-agent.md)
  └── Phase 15: ARCHIVE_COMPLETE     — 归档摘要 + 待审阅进化记录沉淀 + 物理归档
```

### 编排总表

| Phase | 名称 | Agent | 阶段规则 | 搜索预算 | 用户决策 | Teams | 核心输入 | 核心输出 |
|-------|------|-------|---------|---------|---------|-------|---------|---------| 
| 01 | INIT_SETUP | `agents/01-init-agent.md` | `phases/01-init-setup.md` | 0 | 条件 HALT（去重） | 否 | PRD 文档路径 + `docs/x-flow/active/` | `01_init_prd.md`, `state.json`, `risks.json` |
| 02 | INIT_ARCHIVE_SCAN | `agents/01-init-agent.md` | `phases/02-init-archive-scan.md` | 0 | 🛑 HALT | 否 | `state.json`, `docs/x-flow/completed/` | 更新 `relatedArchives` + Git 分支（可选） |
| 03 | CLARIFY_ANALYZE | `agents/02-clarify-agent.md` | `phases/03-clarify-analyze.md` | 0 | 否 | 否 | `01_init_prd.md` | 待澄清项列表（P0/P1/P2） |
| 04 | CLARIFY_DIALOG | `agents/02-clarify-agent.md` | `phases/04-clarify-dialog.md` | 0 | 对话交互 | 否 | 待澄清项列表 | `02_clarify_log.md` |
| 05 | CLARIFY_REFINE | `agents/02-clarify-agent.md` | `phases/05-clarify-refine.md` | 0 | 🛑 HALT | 否 | prd + clarify-log | `03_clarify_prd-refined.md` |
| 06 | DESIGN_EXPLORE | `agents/03-design-agent.md` | `phases/06-design-explore.md` | 50 | 否 | 否 | `03_clarify_prd-refined.md` | 代码探索结果（内部） |
| 07 | DESIGN_ARCHITECT | `agents/03-design-agent.md` | `phases/07-design-architect.md` | 0 | 否 | ★ | PRD + 探索结果 | `04_design_tech-design.md` + `risks.json` 更新 |
| 08 | DESIGN_TASK_SPLIT | `agents/03-design-agent.md` | `phases/08-design-task-split.md` | 0 | 🛑 HALT | 否 | `04_design_tech-design.md` | `05_design_task-breakdown.md` |
| 09 | IMPL_ARCHITECT_BACKEND | `agents/04-implement-agent.md` | `phases/09-impl-architect-backend.md` | 10 | 否 | 否 | tech-design + task-breakdown | 骨架代码 + ★检查点 |
| 10 | IMPL_CODE | `agents/04-implement-agent.md` | `phases/10-impl-code.md` | 20 | 否 | ★ | task-breakdown + defects? | `06_impl_log.md` + 代码 |
| 11 | IMPL_SELF_CHECK | `agents/04-implement-agent.md` | `phases/11-impl-self-check.md` | 0 | 🛑 HALT | 否 | impl-log + 变更文件 | `07_impl_changed-files.md` |
| 12 | TEST_PLAN | `agents/05-test-agent.md` | `phases/12-test-plan.md` | 0 | 否 | 否 | prd-refined + changed-files | `08_test_plan.md` |
| 13 | TEST_EXECUTE | `agents/05-test-agent.md` | `phases/13-test-execute.md` | 20 | 否 | ★ | test-plan + changed-files | `09_test_report.md` |
| 14 | TEST_VERDICT | `agents/05-test-agent.md` | `phases/14-test-verdict.md` | 0 | 🛑 HALT | 否 | test-report + prd-refined | `10_test_acceptance-checklist.md` + `11_test_defects.md`（如有） |
| 15 | ARCHIVE_COMPLETE | `agents/06-archive-agent.md` | `phases/15-archive-complete.md` | 0 | 否 | 否 | 全部产物 + state + risks | `12_archive_summary.md` + `docs/evolve-log/pending/*.md` + 记忆更新 |

### 特殊编排逻辑

**Phase 09 检查点机制**: 详见 `modules/recovery-protocol.md`

**Phase 14 缺陷判定逻辑**:
```
🔴 阻断级缺陷 → 自动回退（Phase 09 或 10）+ 记录 evolution.retries + risks.json
🟡 严重级缺陷 → 用户决策: MODIFY(回退) / ACCEPT(已知问题) / SKIP(忽略)
全部通过 → 用户确认后 → Phase 15
```

**Agent Teams 触发条件**: 详见 `modules/agent-teams.md`

---

## 🎯 核心编排逻辑

### 主循环伪代码

```
function orchestrate(input):
    
    // Phase 0: 判断 新建 还是 恢复
    IF input 是 state.json 路径（恢复模式）:
        state = readJSON(state.json路径)
        reqId = state.reqId
        GOTO Recovery_Check  // 详见 modules/recovery-protocol.md
    
    IF input 是 PRD 路径（新建模式）:
        GOTO Phase_01
    
    // Phase 01-02: INIT Agent
    Phase_01:
    state = executePhase("INIT_SETUP", {
        agent: "01-init-agent.md",
        phaseRule: "phases/01-init-setup.md",
        input: { prdPath },
        teams: false
    })
    
    Phase_02:
    executePhase("INIT_ARCHIVE_SCAN", { ... })
    
    // Phase 03-05: CLARIFY Agent
    Phase_03 → Phase_04 → Phase_05:
    // 🛑 HALT: CLARIFY 组完成 → 展示精化 PRD，等待用户确认
    
    // Phase 06-08: DESIGN Agent
    Phase_06 → Phase_07 → Phase_08:
    // 🛑 HALT: DESIGN 组完成 → 展示技术设计+任务拆分
    
    // Phase 09-11: IMPLEMENT Agent ★ 检查点
    Phase_09 → Phase_10 → Phase_11:
    // 🛑 HALT: IMPLEMENT 组完成 → 展示代码变更清单
    
    // Phase 12-14: TEST Agent
    Phase_12 → Phase_13 → Phase_14:
    // 🛑 HALT: TEST 组完成 → 展示测试报告与验收清单
    
    // Phase 15: ARCHIVE Agent
    Phase_15:
    展示完成信息
```

### executePhase 核心函数

```
function executePhase(phaseName, options):
    
    // 1. 强制读取最新 state.json（唯一真相源）
    state = readJSON(state.json)
    
    // 2. 前置检查
    IF state.currentPhase != phaseName:
        → 跳到正确的阶段
    
    // 3. 更新阶段状态为 IN_PROGRESS
    state.phases[phaseName].status = "IN_PROGRESS"
    state.phases[phaseName].startedAt = now()
    writeJSON(state)
    
    // 4. 加载规则片段（按需加载）
    agentDef = readFile(options.agent)
    phaseRule = tryReadFile(options.phaseRule)
    agentRule = tryReadFile(agentRulePath)
    globalRule = tryReadFile(".codebuddy/rules/global/RULE.mdc")
    
    // 4.5 记忆检索（按需加载进化经验）★ 详见 modules/memory-recall.md
    IF phaseName IN MEMORY_RECALL_PHASES:
        memoryContext = recallMemory(state, phaseName)
    
    // 5. 收集上游产物作为上下文
    context = collectUpstreamOutputs(state, phaseName)
    
    // 6. 判断执行模式（详见 modules/agent-teams.md）
    IF options.teams == TEAMS_MODE AND meetsTeamsCriteria(state):
        TRY:
            result = executeWithTeams(...)
        CATCH TeamsFailed:
            result = executeWithTask(...)  // 降级
    ELSE:
        result = executeDirectly(...)
    
    // 7. 持久化产物
    saveArtifacts(result.artifacts)
    
    // 8. 更新 state.json
    state.phases[phaseName].status = "COMPLETED"
    state.currentPhase = nextPhase(phaseName)
    writeJSON(state)
    
    // 9. 检查点保存（Phase 09 特殊处理）
    IF options.checkpoint:
        state.checkpoint = { phase, timestamp, snapshot }
    
    // 10. 风险追踪
    IF result.risks:
        appendRisks(result.risks)
    
    // 11. 阶段间 HALT 阻断
    IF shouldHaltAfterPhase(phaseName):
        
        // 11.1 企微通知调度（在展示摘要前执行）★ v4.3.1 修复
        // 加载 modules/notify-dispatch.md，按其步骤执行:
        // - 读取 .codebuddy/config/notify-config.json
        // - 未配置/未启用/未订阅 → 静默跳过
        // - 已配置 → 构造 halt 事件消息 → curl 发送到 Webhook
        // - 失败 → 记录 daily 日志，不中断
        dispatchNotify(event: "halt", state, phaseName)
        
        // 11.2 展示阶段完成摘要 + 产物清单
        展示阶段完成摘要 + 产物清单
        询问用户: "是否继续下一阶段？"
        🛑 HALT — 等待用户确认
    
    return result
```

### shouldHaltAfterPhase 判定逻辑

```
ALWAYS_HALT_PHASES = [
    "INIT_ARCHIVE_SCAN",       // INIT 完成
    "CLARIFY_REFINE",          // CLARIFY 完成
    "DESIGN_TASK_SPLIT",       // DESIGN 完成
    "IMPL_SELF_CHECK",         // IMPLEMENT 完成
    "TEST_VERDICT",            // TEST 完成
]
// 其他阶段为 Agent 组内部流转，不 HALT
```

### 阶段间 HALT 交互格式

```markdown
---
## ✅ 阶段完成: {PHASE_GROUP_NAME} ({phaseNumber}/15)

### 📦 本阶段产物
{列出本阶段生成的所有产物文件，带相对路径}

### 📊 关键指标
{搜索预算使用 / 风险数 / 澄清轮次 等阶段相关指标}

### ⚠️ 风险摘要
- 总风险: {total} 个（🔴 {high} / 🟡 {medium} / 🟢 {low}）
- 需您决策: {pending_decision} 个

### ⏭️ 下一阶段预览
- 下一阶段: **{nextPhaseName}** — {阶段简述}

---
**请确认是否继续:**
1. 🟢 **继续** — 进入下一阶段
2. 📝 **修订** — 我想修改当前阶段的产物
3. ⏸️ **暂停** — 暂停工作流，稍后通过 `/x-flow:resume` 恢复
---
```

---

## 📂 规则按需加载

### 目录结构

```
.codebuddy/skills/x-smart-workflow/
├── SKILL.md                           # 本文件（编排器核心逻辑）
├── modules/                           # 模块文件（v3.5 拆分）
│   ├── state-schema.md                # state.json 数据结构 + 格式约束
│   ├── risks-management.md            # risks.json 风险管控
│   ├── agent-teams.md                 # Agent Teams 多模态调度
│   ├── recovery-protocol.md           # 断点恢复协议
│   └── memory-recall.md               # 飞轮记忆检索机制
├── agents/                            # 子 Agent 角色定义（飞轮内置齿轮）
│   ├── 01-init-agent.md
│   ├── 02-clarify-agent.md
│   ├── 03-design-agent.md
│   ├── 04-implement-agent.md
│   ├── 05-test-agent.md
│   └── 06-archive-agent.md
├── phases/                            # 阶段规则片段（按需加载）
│   ├── 01-init-setup.md ~ 15-archive-complete.md
└── references/                        # 参考文件
    ├── code-indexing-spec.md
    ├── risks-schema.json
    └── test-memory-e2e-spec.md
```

### 加载策略

```
每次 executePhase 时:

1. 必须加载: Agent 定义文件（agents/{agent}.md）— 飞轮内置
2. 按需加载: 阶段规则片段（phases/{phase}.md）— 仅当前阶段
3. 按需加载: 模块文件（modules/*.md）— 仅当前阶段需要的模块
4. 按需加载: Agent 级别 Rules（.codebuddy/rules/{agent}/RULE.mdc）— 如果存在
5. 按需加载: 全局 Rules（.codebuddy/rules/global/RULE.mdc）— 仅 DESIGN/IMPLEMENT/TEST

模块加载映射:
  Phase 01 (INIT_SETUP)           → modules/state-schema.md
  Phase 02 (INIT_ARCHIVE_SCAN)    → modules/notify-dispatch.md            ★ v4.3 新增（HALT 通知）
  Phase 05 (CLARIFY_REFINE)       → modules/notify-dispatch.md            ★ v4.3 新增（HALT 通知）
  Phase 06 (DESIGN_EXPLORE)       → modules/memory-recall.md              ★ v3.6 新增
  Phase 07 (DESIGN_ARCHITECT)     → modules/risks-management.md, modules/agent-teams.md, modules/memory-recall.md ★ v3.6 新增
  Phase 08 (DESIGN_TASK_SPLIT)    → modules/notify-dispatch.md            ★ v4.3 新增（HALT 通知）
  Phase 09 (IMPL_ARCHITECT_BACKEND) → modules/recovery-protocol.md (检查点), modules/memory-recall.md ★ v3.6 新增
  Phase 10 (IMPL_CODE)            → modules/agent-teams.md, modules/memory-recall.md ★ v3.6 新增
  Phase 11 (IMPL_SELF_CHECK)      → modules/notify-dispatch.md            ★ v4.3 新增（HALT 通知）
  Phase 12-14 (TEST_*)            → modules/memory-recall.md
  Phase 13 (TEST_EXECUTE)         → modules/agent-teams.md
  Phase 14 (TEST_VERDICT)         → modules/notify-dispatch.md            ★ v4.3 新增（HALT + 缺陷回退通知）
  Phase 15 (ARCHIVE_COMPLETE)     → modules/notify-dispatch.md            ★ v4.3 新增（流水线完成通知）
  恢复模式                         → modules/recovery-protocol.md
```

---

## 🔄 上下文传递矩阵

| 当前阶段 | 读取的上游产物 |
|---------|--------------| 
| INIT_SETUP | PRD 文档 + `docs/x-flow/active/*/state.json`（去重检测） |
| INIT_ARCHIVE_SCAN | state.json + Git 配置（分支创建） |
| CLARIFY_ANALYZE | `01_init_prd.md` |
| CLARIFY_DIALOG | prd + 待澄清项 |
| CLARIFY_REFINE | prd + clarify-log |
| DESIGN_EXPLORE | `03_clarify_prd-refined.md`（或 `01_init_prd.md`） + **进化经验（自主检索）** |
| DESIGN_ARCHITECT | PRD + 代码探索结果 + **进化经验（自主检索）** |
| DESIGN_TASK_SPLIT | `04_design_tech-design.md` |
| IMPL_ARCHITECT_BACKEND | tech-design + task-breakdown + **进化经验（自主检索）** |
| IMPL_CODE | tech-design + task-breakdown + 骨架代码 + defects（如回退）+ **进化经验（自主检索）** |
| IMPL_SELF_CHECK | impl-log + 所有变更 |
| TEST_PLAN | prd-refined + changed-files + **进化经验（自主检索）** |
| TEST_EXECUTE | test-plan + changed-files + tech-design + **进化经验（自主检索）** |
| TEST_VERDICT | test-results + **进化经验（自主检索）** |
| ARCHIVE_COMPLETE | 所有产物 + state.json + risks.json |

---

## 📊 搜索预算管理

```
搜索工具优先级:
  P0: grep (search_content) — 精确关键词
  P1: glob (search_file)   — 文件模式匹配
  P2: codebase_search      — 语义搜索

预算分配（按阶段细化）:
  DESIGN_EXPLORE:         50 次
  IMPL_ARCHITECT_BACKEND: 10 次
  IMPL_CODE:              20 次
  TEST_EXECUTE:           20 次
  ─────────────────────────────
  总预算:                  100 次/需求

降级策略 (预算接近上限时):
  超过 80% → 记录风险到 risks.json
```

---

## 🔄 用户决策协议

| 阶段 | 需要用户决策 | 决策选项 |
|------|------------|---------|
| Phase 05 (CLARIFY_REFINE) | 是 | ACCEPT / MODIFY / SKIP |
| Phase 08 (DESIGN_TASK_SPLIT) | 是 | ACCEPT / MODIFY / SKIP |
| Phase 14 (TEST_VERDICT) | 有🟡缺陷时 | MODIFY / ACCEPT / SKIP |
| 其他阶段 | 否 | 自动流转 |

---

## 📂 产物路径标准（v2.3）

所有产物保存在 `docs/x-flow/active/{REQ-ID}/` 下，**扁平化无子目录**，采用三段式命名：`{序号}_{阶段}_{产物名}.md`

```
docs/x-flow/active/{REQ-ID}/
├── state.json                         # 状态机（编排器管理）
├── risks.json                         # 风险记录（编排器管理）
│── 01_init_prd.md                     # Phase 01: 原始 PRD 副本
│── 02_clarify_log.md                  # Phase 04: 澄清对话记录
│── 03_clarify_prd-refined.md          # Phase 05: 精化后的 PRD
│── 04_design_tech-design.md           # Phase 07: 技术设计文档
│── 05_design_task-breakdown.md        # Phase 08: 任务拆分清单
│── 06_impl_log.md                     # Phase 10: 实现日志
│── 07_impl_changed-files.md           # Phase 11: 变更文件清单
│── 08_test_plan.md                    # Phase 12: 测试计划
│── 09_test_report.md                  # Phase 13: 测试报告
│── 10_test_acceptance-checklist.md    # Phase 14: 验收清单
│── 11_test_defects.md                 # Phase 14: 缺陷记录（如有）
└── 12_archive_summary.md              # Phase 15: 归档摘要
```

### 跨阶段引用速查

| 下游阶段 | 引用的产物文件 |
|---------|--------------|
| CLARIFY_ANALYZE | `01_init_prd.md` |
| DESIGN_EXPLORE | `03_clarify_prd-refined.md`（CLARIFY 跳过时用 `01_init_prd.md`） |
| DESIGN_TASK_SPLIT | `04_design_tech-design.md` |
| IMPL_ARCHITECT_BACKEND | `04_design_tech-design.md` + `05_design_task-breakdown.md` |
| IMPL_CODE | `05_design_task-breakdown.md` + `11_test_defects.md`（回退时） |
| IMPL_SELF_CHECK | `06_impl_log.md` |
| TEST_PLAN | `03_clarify_prd-refined.md` + `07_impl_changed-files.md` |
| TEST_EXECUTE | `08_test_plan.md` + `07_impl_changed-files.md` |
| TEST_VERDICT | `09_test_report.md` + `03_clarify_prd-refined.md` |
| ARCHIVE_COMPLETE | 所有 `01_*` ~ `11_*` + `state.json` + `risks.json` |

---

## ⚠️ 全局约束

1. **严格顺序执行**: 不可并行执行多阶段，不可跳阶段（SKIP 除外）
2. **state.json 是唯一真相源**: 每次 executePhase 前强制读取最新 state.json
3. **产物即上下文**: 下游 Agent 通过读取上游产物获取信息，不依赖会话记忆
4. **搜索预算强制执行**: 超预算时必须降级，不可透支
5. **用户决策不可伪造**: 在需要用户决策的节点必须真正等待
6. **进化记录完整性**: 所有纠正、回退、关键信息都必须记录到 evolution
7. **risks.json 实时更新**: 发现风险立即记录，不延迟。详见 `modules/risks-management.md`
8. **编排器不执行具体工作**: 编排器只调度 Agent，不自己分析/设计/编码/测试
9. **检查点不可跳过**: Phase 09 完成后必须保存检查点。详见 `modules/recovery-protocol.md`
10. **Teams 降级必须记录**: Agent Teams 失败降级必须记录到 risks.json。详见 `modules/agent-teams.md`
11. **阶段间 HALT 强制执行（v2.1）**: 每个 Agent 组完成后（Phase 02/05/08/11/14），编排器必须暂停并询问用户是否继续，不得自动跨组流转。
12. **产物路径标准化（v2.3）**: 所有产物采用扁平化 `{序号}_{阶段}_{产物名}.md` 命名，保存在 `docs/x-flow/active/{REQ-ID}/` 同一层级。
13. **记忆检索强制执行（v2.4）**: DESIGN/IMPLEMENT/TEST 阶段的 `executePhase` 必须执行 Step 4.5 记忆检索。详见 `modules/memory-recall.md`
14. **风险评估强制执行（v2.6）**: Phase 07 必须执行八维度风险扫描。详见 `modules/risks-management.md`
15. **风险 ID 命名规范（v2.5）**: 风险 ID 格式为 `RISK-{阶段前缀}{三位序号}`。
16. **编码索引原则强制加载（v2.6）**: IMPLEMENT 阶段必须加载 `references/code-indexing-spec.md`。
17. **测试记忆驱动 E2E 强制执行（v2.7）**: TEST 阶段必须加载 `references/test-memory-e2e-spec.md`。
18. **E2E 禁止静态推演（v3.1）**: TEST_EXECUTE 必须编译并启动服务，发送真实请求。不允许降级为静态链路推演。
19. **编译/启动失败视为阻断缺陷（v3.1）**: 编译失败或服务无法启动视为 🔴 阻断级缺陷，必须回退。
20. **活跃需求去重检测强制执行（v3.0）**: Phase 01 必须扫描 `docs/x-flow/active/` 进行去重。
21. **Git 分支创建为可选操作（v3.0）**: Phase 02 完成后询问用户是否创建 feature 分支。
22. **state.json 格式强制约束（v3.2）**: 详见 `modules/state-schema.md`。camelCase 命名、15 阶段完整性、outputs 统一、禁止添加定义外字段、增量更新。
23. **模块文件完整性约束（v3.5 新增）**: 修改飞轮时，必须检查 `📦 模块清单` 中列出的所有模块文件，确认是否需要同步更新。每次变更必须在 `docs/harness-coding/CHANGELOG.md` 中记录涉及的所有文件（包括模块文件）。禁止只修改 SKILL.md 而遗漏关联模块文件的同步更新。
24. **测试阶段自主检索进化经验（v3.5 新增）**: TEST 阶段的 Phase 12/13/14 **必须自主执行记忆检索**（不依赖编排器注入），采用 Phase 自主检索 + 编排器注入双保险机制。检索范围包括三层：飞轮内部记忆（`.codebuddy/memory/`）、进化经验（`evolve/`）、归档需求经验。检索结果必须落盘到测试产物中。详见 `modules/memory-recall.md`。
25. **DESIGN/IMPLEMENT 阶段自主检索进化经验（v3.6 新增）**: DESIGN 阶段的 Phase 06/07 和 IMPLEMENT 阶段的 Phase 09/10 **必须自主执行记忆检索**（不依赖编排器注入），采用与 TEST 阶段相同的"Phase 自主检索 + 编排器注入双保险"机制。检索范围包括三层：飞轮内部记忆、进化经验、归档需求经验。DESIGN 阶段检索结果写入 `04_design_tech-design.md`「经验记忆参考」章节，IMPLEMENT 阶段写入 `06_impl_log.md`「经验记忆参考」章节。详见 `modules/memory-recall.md`。
26. **ARCHIVE 不得绕过审阅直接写 Rules（v3.7 新增）**: Phase 15 只能生成待审阅的进化记录（`docs/evolve-log/pending/`）和记忆沉淀，不得直接落地 Rules / Agent / Phase 变更；所有改进必须通过 `/evolve:apply` 经 Owner 审阅后应用。
27. **流水线内/外进化统一归档（v3.7 新增）**: 流水线内的 evolution 萃取结果与流水线外的 Bug 分析结果必须统一使用 EVOL-ID 和四章式结构，归档到 `docs/evolve-log/` 四分类目录。
28. **任务级进度追踪强制执行（v4.1 新增）**: IMPL_CODE 每完成一个任务必须立即保存进度快照到 `state.json.phases.IMPL_CODE.implProgress`，包含 `completedTasks`、`completedFiles`、`currentTaskIndex`、`lastCompletedAt`。
29. **上下文预算感知强制执行（v4.1 新增）**: IMPL_CODE 每完成一个任务后必须评估上下文窗口消耗，超过 70% 时主动 HALT 保存进度，提示用户通过 `/x-flow:resume` 恢复。
30. **多端项目支持（v4.2 新增）**: 需求涉及多端（后端+前端/小程序等）时，Phase 07 技术设计必须输出 §3.5 多端架构设计章节；Phase 08 业务任务必须按端分组；Phase 10 的 Agent Teams 优先按端分工；Phase 09/10/11 的编码规范检查按端类型选择对应规范。单端需求不受影响。
31. **企微通知调度强制执行（v4.3 新增）**: HALT 阶段（Phase 02/05/08/11/14）展示完成摘要后、等待用户决策前，**必须执行企微通知调度步骤**（加载 `modules/notify-dispatch.md`）。Phase 14 缺陷回退时发送 `defect_rollback` 事件，Phase 15 完成后发送 `pipeline_complete` 事件。未配置/未启用时静默跳过，发送失败不中断流水线。
32. **前端运行验证强制执行（v4.3.2 新增）**: Phase 11（IMPL_SELF_CHECK）当变更文件涉及前端文件（.vue/.tsx/.jsx/.ts/.js/.css/.html）时，**必须启动开发服务器并使用 preview_url 打开浏览器验证页面渲染状态**，发现编译/运行时错误即时修复。Phase 13（TEST_EXECUTE）对前端 h5 项目增加浏览器可视化验证步骤（Step 3.4b），检查页面渲染和控制台错误，验证结果写入测试报告。
