# Phase 15: ARCHIVE_COMPLETE — 归档 + 经验萃取 + 飞轮进化

> **Agent**: 06-archive-agent.md | **搜索预算**: 0 | **Teams**: 否

## 前置条件

- ✅ TEST_VERDICT 已完成，用户已确认 ACCEPT
- ✅ `state.json` 中 `currentPhase` 已流转到 `ARCHIVE_COMPLETE`
- ✅ 所有上游产物（01-11）已就绪

---

## 执行清单

### Step 1: 全链路回顾 — 提取关键指标

**读取文件**:
- `state.json` — 状态机 + evolution + searchBudget + metadata
- `risks.json` — 风险记录

**提取指标**:
```
指标采集清单:
  □ 总耗时 = 当前时间 - state.createdAt
  □ 阶段耗时分布 = 每个 phase 的 (completedAt - startedAt)
  □ 搜索预算消耗 = searchBudget.totalUsed / totalLimit
  □ 各阶段搜索消耗 = searchBudget.byPhase.{phase}.used
  □ 澄清轮次 = phases.CLARIFY_DIALOG.clarifyRounds
  □ Teams 使用 = 各阶段 teamsMode（single/parallel）
  □ 回退次数 = evolution.retries.length
  □ 用户纠正次数 = evolution.corrections.length
  □ 缺陷数量 = phases.TEST_EXECUTE.defectsFound / defectsClosed
  □ 风险总数 = risks.summary.total
  □ 风险分布 = risks.summary.{open/mitigated/resolved/accepted}
  □ 实际执行阶段数 = phases 中 status != PENDING && status != SKIPPED 的数量
```

---

### Step 2: 经验萃取 — 三维度提炼

#### 维度 A: evolution 显式记录

**读取**: `state.json` 中的 `evolution` 字段

```
IF evolution.corrections 非空:
  FOR EACH correction:
    1. 记录: 阶段 + 原始做法 + 正确做法 + 根因
    2. 判断普遍性:
       - 是否涉及项目架构约定？ → 高普遍性
       - 是否涉及特定业务逻辑？ → 低普遍性
       - 是否涉及工具/框架使用？ → 中普遍性
    3. 普遍性 ≥ 中 → 标记为 Rules 候选

IF evolution.retries 非空:
  FOR EACH retry:
    1. 记录: 回退源阶段 + 目标阶段 + 缺陷描述 + 修复方案
    2. 分析根因类别:
       - design_gap: 设计遗漏导致实现偏差
       - impl_bug: 实现逻辑错误
       - test_gap: 测试未覆盖导致遗漏
       - requirement_ambiguity: 需求不清晰导致误解
    3. 生成防御性规则建议（如: "处理 X 场景时必须检查 Y"）

IF evolution.learnings 非空:
  FOR EACH learning:
    1. 记录: 信息内容 + 来源 + 影响范围
    2. 分类:
       - project_convention → 写入 long-term/project-conventions.md
       - tech_limitation → 写入 long-term/decision-records.md
       - env_config → 写入 short-term/task-contexts.md（带 TTL）
```

#### 维度 B: 风险回顾

**读取**: `risks.json`

```
FOR EACH risk IN risks.risks:
  对比预测 vs 实际结果:
  
  CASE 1: severity=high 但未实际发生
    → 记录: "过度评估 — {risk.description}"
    → 经验: 该类风险在当前项目上下文中可降级为 medium
  
  CASE 2: severity=low 但实际发生（在 TEST 中暴露或导致回退）
    → 记录: "低估风险 — {risk.description}"
    → 经验: 该类风险应升级评估，生成警示规则
    → 标记为 Rules 候选（高优先级）
  
  CASE 3: 预测准确且 mitigation 有效
    → 记录: "最佳实践 — {risk.mitigation}"
    → 经验: 该缓解策略可复用
  
  CASE 4: status=open（未解决的风险）
    → 记录: "开放风险 — 需在后续需求中关注"
    → 写入归档摘要的「遗留风险」章节

风险预测准确率 = (CASE 3 数量) / (总风险数)
```

#### 维度 C: 隐性经验

**读取**: 全部上游产物（按需）

```
隐性经验检查清单:
  □ 搜索预算分配是否合理？
    - DESIGN 消耗 > 80% 预算 → 建议增加 DESIGN 预算或优化搜索策略
    - IMPLEMENT 消耗 > 预算 → 建议增加 IMPLEMENT 预算
    - 某阶段消耗为 0 → 该阶段可能不需要搜索预算
  
  □ CLARIFY 阶段是否有效？
    - clarifyRounds == 0 → PRD 质量高，或 CLARIFY 未充分发挥作用
    - clarifyRounds == 3（上限）→ 需求复杂度高，或 PRD 初始质量低
    - 后续阶段是否因需求不清晰而返工？ → CLARIFY 效果不足
  
  □ DESIGN 决策是否在 IMPLEMENT 中被验证？
    - 读取 06_impl_log.md，检查是否有"偏离设计"的记录
    - 读取 11_test_defects.md，检查缺陷是否源于设计缺陷
  
  □ 代码变更范围是否符合预期？
    - 读取 07_impl_changed-files.md，对比 05_design_task-breakdown.md
    - 实际变更文件数 vs 预期任务数的比例
```

---

### Step 3: 记忆写入 — 结构化持久化

#### 3.1 读取现有记忆索引

```
读取 .codebuddy/memory/index.json:
  - 获取 stats.totalEntries（用于计算新 id）
  - 获取现有 entries 的 id 列表（避免重复）
  - 计算下一个 LT-{NNN} 和 EV-{NNN} 编号
```

#### 3.2 生成新记忆条目

```
FOR EACH 萃取的经验:
  生成 index entry:
  {
    "id": "{type}-{NNN}",           // LT-011 或 EV-009
    "type": "{long-term|evolve}",
    "subType": "{分类}",             // project-convention / correction / key-info / lesson-learned
    "keywords": ["{5-8个关键词}"],   // 业务概念 + 技术概念 + 项目名
    "summary": "{一句话摘要}",
    "file": "{对应的记忆文件路径}",
    "anchor": "{id}",
    "createdAt": "{YYYY-MM-DD}",
    "priority": "{high|medium|low}",
    "context": {                     // 进化记忆必填
      "trigger": "{触发类型}",
      "detail": "{详细说明}"
    },
    "relatedFiles": ["{关联文件}"]   // 可选
  }
```

#### 3.3 写入记忆文件

```
写入顺序（保证一致性）:
  1. 先写入分类文件（corrections.md / project-conventions.md / lessons-learned.md）
  2. 再更新 index.json（追加 entries + 更新 stats）
  3. 最后写入 daily log

幂等检查:
  - 写入前检查 index.json 中是否已存在相同 id
  - 写入前检查目标文件中是否已存在相同锚点 {#ID}
  - 如已存在 → 跳过，记录日志
```

#### 3.4 进化记忆条目格式

写入 `evolve/corrections.md` 时使用标准格式:

```markdown
## {ID} | {标题} {#{ID}}

- **触发**: {user-correction | retry-success | key-info | defect-trace}
- **日期**: {YYYY-MM-DD}
- **优先级**: {high | medium | low}
- **关键词**: {逗号分隔}
- **来源需求**: {REQ-ID}

### 原始做法/认知
{之前的做法或理解}

### 正确做法/新认知
{纠正后的内容}

### 原因
{为什么原始做法有问题}

### 适用场景
{什么情况下应用}

---
```

---

### Step 4: 进化候选沉淀 — 生成待审阅 EVOL 记录

#### 4.1 筛选进化候选 + 分级决策（v2.1）

```
从 Step 2 萃取的经验中筛选:
  条件 = 普遍性 ≥ 中 AND (
    用户纠正 OR 
    回退教训 OR 
    风险低估 OR 
    反复出现的模式
  )

FOR EACH candidate:
  ★ 分级决策:
  1. 检索 .codebuddy/memory/index.json 是否有同类条目（关键词匹配 ≥ 3）
  2. 检索 docs/evolve-log/ 是否有同类历史 EVOL 记录
  
  IF 同类问题已存在（记忆或 EVOL 中有匹配）:
      target = "rules"
      reason = "二次触发 — 同类经验已存在但未能防住"
  ELIF 涉及安全/数据完整性:
      target = "rules"
      reason = "安全/数据完整性类 — 不依赖检索命中率"
  ELSE:
      target = "memory"
      reason = "首次出现 — 先沉淀记忆，观察飞轮检索效果"
  
  额外过滤:
    - 检查现有 Rules 中是否已有类似规则 → 如有则在建议中标注"建议合并"
    - 检查该经验是否只适用于当前需求 → 如是则标记 target = "memory"
```

#### 4.2 确定建议目标文件

```
建议路由表:
  需求理解/PRD 质量类     → .codebuddy/rules/init-agent/RULE.mdc
                           或 .codebuddy/rules/clarify-agent/RULE.mdc
  设计/架构/风险评估类     → .codebuddy/rules/design-agent/RULE.mdc
  编码/实现/依赖管理类     → .codebuddy/rules/implement-agent/RULE.mdc
  测试/质量/缺陷预防类     → .codebuddy/rules/test-agent/RULE.mdc
  跨阶段通用/项目约定类    → .codebuddy/rules/global/RULE.mdc
  Phase 执行细则类         → .codebuddy/skills/x-smart-workflow/phases/*.md
```

#### 4.3 按 target 分别处理

```
FOR EACH candidate:
  IF target == "memory":
    → 确认 Step 3 已写入记忆系统（evolve/corrections.md + index.json）
    → 在归档摘要 §7 中标注为「已沉淀记忆，待飞轮验证」
    → 不生成 EVOL 记录（减少审阅负担）

  IF target == "rules":
    → 生成四章式 EVOL 记录:
```

```markdown
### EVOL-20260401-001: {标题}
> 来源: {REQ-ID} | 阶段: {phase} | 根因: {why}
> 建议目标: {target Rules / Agent / Phase 文件}
> 建议 target: rules
> 分级原因: {二次触发 / 安全类 / ...}

- 写入 `docs/evolve-log/pending/EVOL-20260401-001.md`
- 使用 evolve Skill 的四章式结构
- 在「第四章: 改进建议」中写明目标文件、建议内容、优先级、预期效果

---
### EVOL-20260401-002: ...
```

#### 4.4 交接给 `/evolve:apply`

```
ARCHIVE 完成后:
  1. 展示本次生成的 EVOL-ID 列表
  2. 提示用户使用 /evolve:list 查看
  3. 提示用户使用 /evolve:apply {EVOL-ID} 审阅并应用
  4. ARCHIVE 本阶段不直接写入 Rules
```

---

### Step 5: 飞轮效率度量

```
计算指标:
  搜索效率 = 1 - (searchBudget.totalUsed / searchBudget.totalLimit)
  一次通过率 = (evolution.retries.length == 0) ? "100%" : "0%"
  澄清效率 = 1 - (clarifyRounds / 3)
  缺陷密度 = defectsFound / changedFiles数量  （如 changedFiles 为 0 则标记 N/A）
  风险预测准确率 = 准确预测数 / 总风险数
  
  新增记忆条目数 = Step 3 中实际写入的条目数
  新增/更新 Rules 数 = Step 4 中用户 ACCEPT 的规则数
```

---

### Step 6: 生成归档摘要

**输出文件**: `docs/x-flow/active/{REQ-ID}/12_archive_summary.md`

```markdown
---
req_id: {REQ-ID}
title: {需求标题}
created_at: {ISO 8601}
completed_at: {ISO 8601}
keywords:
  - {业务关键词1}
  - {业务关键词2}
  - {技术关键词1}
  - {技术关键词2}
  - {项目名}
  - ...（5-12个）
agents_involved:
  - init-agent
  - clarify-agent
  - design-agent
  - implement-agent
  - test-agent
  - archive-agent
phases_completed: {实际执行的阶段数}/15
total_duration: {总耗时}
retries: {回退次数}
corrections: {用户纠正次数}
defects_found: {缺陷数}
defects_closed: {已修复缺陷数}
search_budget_used: {搜索预算消耗}/{总预算}
risks_total: {风险总数}
risks_accuracy: {风险预测准确率}
teams_used: {是否使用 Agent Teams}
memory_entries_added: {新增记忆条目数}
rules_evolved: {新增/更新 Rules 数}
---

# 归档摘要 — {REQ-ID}

## 1. 需求概述
{从 PRD 提取的一段话摘要，包含核心功能和验收标准}

## 2. 关键决策
{从 04_design_tech-design.md 提取的关键技术决策，每个决策一行}
- 决策 1: {内容} — 原因: {why}
- 决策 2: {内容} — 原因: {why}

## 3. 实现统计
- 变更文件数: {N}
- 新增文件: {列表}
- 修改文件: {列表}
- 涉及模块: {列表}

## 4. 质量回顾
- 测试结论: {ACCEPT}
- 验收通过率: {passed}/{total}
- E2E 覆盖: 通过 {EP} / 失败 {EF}（全部通过实际运行验证）
- 缺陷: 发现 {F} / 修复 {C} / 遗留 {O}

## 5. 风险回顾
### 预测准确的风险
{列表}

### 过度评估的风险
{列表，如有}

### 低估的风险
{列表，如有}

### 遗留风险
{列表，如有}

## 6. 踩坑经验
{从 evolution 记录和隐性经验中提取的踩坑记录}
- 踩坑 1: {描述} → 解决: {方案}
- 踩坑 2: {描述} → 解决: {方案}

## 7. 进化成果
- 新增记忆条目: {N} 条
- 新增/更新 Rules: {M} 条
- 飞轮效率指标:
  - 搜索效率: {value}
  - 一次通过率: {value}
  - 澄清效率: {value}
  - 缺陷密度: {value}

## 8. 后续建议
{基于本次经验，对后续类似需求的建议}
```

---

### Step 7: 写入每日日志

**追加到**: `.codebuddy/memory/daily/{YYYY-MM-DD}.md`

```markdown
## {HH:MM} 归档完成 — {REQ-ID}
- 需求: {title}
- 耗时: {总耗时}
- 进化: 新增 {N} 条记忆，{M} 条 Rules
- 质量: 验收通过率 {passed}/{total}，缺陷 {found}/{closed}
- 归档: docs/x-flow/completed/{REQ-ID}/
```

---

### Step 8: 物理归档

```
执行顺序（保证安全性）:
  1. 更新 state.json: currentPhase = "COMPLETED", 
     phases.ARCHIVE_COMPLETE.status = "COMPLETED"
  2. 移动 PRD: docs/prd/{filename}.md → docs/prd/archived/{filename}.md
     - 如果 PRD 源文件路径在 state.metadata.prdSource 中
     - 如果源文件不在 docs/prd/ 下（如直接在 active/ 中），跳过此步
  3. 移动运行目录: docs/x-flow/active/{REQ-ID}/ → docs/x-flow/completed/{REQ-ID}/
     - 使用 mv 命令（原子操作）
     - 如果 completed/{REQ-ID}/ 已存在，追加时间戳后缀

幂等保护:
  - 移动前检查源目录是否存在
  - 移动前检查目标目录是否已存在
  - state.json 已是 COMPLETED 状态时跳过移动
```

---

### Step 9: 展示完成信息

```markdown
## ✅ 需求完成: {REQ-ID}

### 📦 归档位置
- 归档摘要: `docs/x-flow/completed/{REQ-ID}/12_archive_summary.md`
- 全部产物: `docs/x-flow/completed/{REQ-ID}/`

### 📊 流水线统计
- 总耗时: {duration}
- 执行阶段: {N}/15
- 搜索预算: {used}/{limit}

### 🧠 进化成果
- 新增记忆: {N} 条（长期 {LT} + 进化 {EV}）
- 待审阅 EVOL: {E} 条
- Rules 更新: 0 条（待 `/evolve:apply` 审阅）
- 风险预测准确率: {accuracy}

### 📈 飞轮效率
- 搜索效率: {value}
- 一次通过率: {value}
- 澄清效率: {value}
- 缺陷密度: {value}

🎉 工作流已完成！飞轮已沉淀 {N} 条新经验，下一个需求将更聪明。
```

---

### Step 10: 企微通知 — 流水线完成（v4.3 新增）

> 加载 `modules/notify-dispatch.md`

```
// ═══ 流水线完成通知 ═══
configPath = ".codebuddy/config/notify-config.json"

IF configPath 不存在:
    → 跳过通知（未配置）

config = 读取并解析 configPath

IF config.wecom.enabled != true:
    → 跳过通知（已关闭）

IF "pipeline_complete" NOT IN config.wecom.events:
    → 跳过通知（未订阅）

// 构造 pipeline_complete 消息
message = 按 notify-dispatch 模块的「pipeline_complete」模板构造:
  - 需求 ID: {state.reqId}
  - 总耗时: {duration}
  - 新增文件数、修改文件数
  - 测试通过数
  - 进化经验数
  - 归档位置

// 发送
执行 curl -s -m 10 -X POST '{config.wecom.webhookUrl}' \
  -H 'Content-Type: application/json' \
  -d '{"msgtype":"markdown","markdown":{"content":"{message}"}}'

IF 发送失败:
    → 追加到 .codebuddy/memory/daily/{YYYY-MM-DD}.md
    → 不影响流水线完成状态
```

---

## 完成条件

- ✅ 全链路回顾已完成，关键指标已提取
- ✅ 经验萃取已完成（evolution + 风险 + 隐性经验三维度）
- ✅ 记忆写入已完成（index.json + 分类文件已更新）
- ✅ 待审阅 EVOL 记录已生成（候选规则已整理到 `docs/evolve-log/pending/`，等待 `/evolve:apply` 审阅）
- ✅ `12_archive_summary.md` 已生成（含 YAML front-matter keywords）
- ✅ 每日日志已写入
- ✅ 物理归档已完成（active → completed）
- ✅ `state.json` 已更新为 COMPLETED

## 约束

- 搜索预算为 0，不做任何代码搜索
- ARCHIVE 阶段不得直接更新 Rules，必须生成待审阅 EVOL 记录并交由 `/evolve:apply` 审阅
- 不删除任何文件，只做移动和追加
- 保持幂等（重新执行不会重复创建记忆条目或移动已归档的目录）
- 记忆条目 id 必须全局唯一且递增
- keywords 必须 5-12 个，覆盖业务+技术+项目维度
- 进化记忆格式必须遵循标准模板（含锚点 `{#ID}`）
- 风险回顾必须诚实，不美化预测准确度
