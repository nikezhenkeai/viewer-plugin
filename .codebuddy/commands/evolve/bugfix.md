---
description: "故障排查修复全流程。发现 Bug 后一站式完成：根因分析→关联 PRD→拉分支→修复代码→测试验证→合流→进化沉淀。替代 /evolve:bug（纯分析）+ /x-flow:run（全流程）的组合。"
argument-hint: "<Bug 描述或现象> [@文件路径...]"
---

# /evolve:bugfix — 故障排查修复全流程

加载 `evolve` Skill（`.codebuddy/skills/evolve/SKILL.md`），执行 **Procedure E: BugFix 全流程**。

## 定位

| 场景 | 推荐命令 | 说明 |
|------|---------|------|
| 只想分析 Bug 根因，不修代码 | `/evolve:bug` | 纯分析，产出四章式进化记录 |
| 发现 Bug，需要修复+进化 | **`/evolve:bugfix`** | 分析→修复→测试→进化，一站式闭环 |
| 新需求开发 | `/x-flow:run` | 完整 15 阶段流水线 |

## 参数

```
/evolve:bugfix {Bug 描述或现象} [@文件路径...]
```

- 支持自然语言描述 Bug 现象
- 支持粘贴错误日志/堆栈
- 支持 `@{文件路径}` 引用涉及的文件
- 支持附带关联的需求 ID（如 `REQ:20260401-商品搜索`）

## 执行流程（7 步轻量级 Bugfix 流水线）

```
                    ┌─────────────────────────────────────────────┐
                    │         /evolve:bugfix 轻量流水线              │
                    │                                               │
  Step 1: DIAGNOSE  │  Bug 信息收集 + 因果链追溯 + 历史检索          │
                    │  (/evolve:bug 的 Procedure C Step 1-2)        │
                    │                                               │
  Step 2: LOCATE    │  定位来源 PRD + 关联归档需求                   │
                    │  确定修复范围和影响面                          │
                    │                                               │
  Step 3: BRANCH    │  🛑 HALT: 展示诊断报告，询问用户:              │
                    │  ① 继续修复（可选创建 hotfix 分支）            │
                    │  ② 仅保存分析（等同 /evolve:bug）              │
                    │  ③ 取消                                       │
                    │                                               │
  Step 4: FIX       │  复用 IMPLEMENT Agent 修复代码                 │
                    │  （搜索预算 20 次，遵循编码规范）               │
                    │                                               │
  Step 5: VERIFY    │  复用 TEST Agent 验证修复                      │
                    │  （编译→启动→E2E 验证→回归检查）               │
                    │                                               │
  Step 6: MERGE     │  🛑 HALT: 展示验证报告，询问用户:              │
                    │  ① 确认完成（可选合并分支）                    │
                    │  ② 继续修复（回到 Step 4）                     │
                    │  ③ 放弃修复                                    │
                    │                                               │
  Step 7: EVOLVE    │  四章式进化记录 + 记忆沉淀 + 经验积累          │
                    │  (复用 Procedure C Step 3-5 的进化机制)        │
                    └─────────────────────────────────────────────┘
```

### 各步骤详细说明

**Step 1: DIAGNOSE — 故障诊断**
```
1.1 解析用户输入（Bug 描述 + 文件引用 + 错误日志）
1.2 如果信息不足，通过 ask_followup_question 补充:
    - 在哪个环节发现的？（编码/测试/代码审查/线上/其他）
    - 涉及哪个服务/模块？
    - 是否有关联的需求 ID？
1.3 读取涉及的源码文件，定位直接原因
1.4 因果链追溯（直接原因 → 根本原因）
1.5 三层记忆检索:
    Layer 1 — 飞轮内部记忆（.codebuddy/memory/index.json）
    Layer 2 — 进化经验（.codebuddy/memory/evolve/*.md）
    Layer 3 — 归档需求经验（docs/x-flow/completed/*/12_archive_summary.md）
    → 检查历史是否有同类问题
```

**Step 2: LOCATE — 定位来源 PRD 与修复范围**
```
2.1 搜索 docs/x-flow/completed/ 归档需求:
    - 用 Bug 涉及的文件路径匹配 07_impl_changed-files.md
    - 用关键词匹配 12_archive_summary.md 的 keywords
    → 找到引入此 Bug 的来源需求 (Source REQ-ID)

2.2 如果找到来源 PRD:
    - 读取来源需求的 tech-design.md 了解设计上下文
    - 读取来源需求的 defects.md 了解历史缺陷
    
2.3 如果未找到（非飞轮产出的代码）:
    - 通过代码探索确定修复范围
    - 搜索预算上限 10 次

2.4 确定修复范围:
    - 预估影响文件列表
    - 预估修复复杂度（simple/medium/complex）
    - 如果 complex → 建议用户改走 /x-flow:run 新需求
```

**Step 3: BRANCH — 展示诊断报告 + 用户决策**
```markdown
---
## 🔍 Bug 诊断报告

### Bug 信息
- **现象**: {Bug 描述}
- **直接原因**: {代码层面的直接问题}
- **根本原因**: {设计/规范层面的根本问题}

### 因果链
{层层追溯的因果链}

### 来源追溯
- **引入需求**: {Source REQ-ID}（如找到）
- **涉及文件**: {文件列表}
- **历史同类**: {同类问题出现次数}

### 修复评估
- **修复复杂度**: {simple / medium / complex}
- **预估影响文件**: {N} 个
- **建议修复方案**: {方案描述}

---
**请选择操作:**
1. 🔧 **继续修复** — 进入代码修复流程（可选创建 hotfix 分支）
2. 📝 **仅保存分析** — 保存诊断结果为进化记录，不修代码（等同 /evolve:bug）
3. ❌ **取消** — 不做任何操作
---
```

🛑 HALT: 等待用户决策

**如果用户选择「继续修复」:**
```
询问用户是否创建 hotfix 分支:
  IF 用户需要:
    分支命名: hotfix/{git用户}/{yyyyMMdd}/{bug简述}
    在涉及的子目录中创建分支
```

**Step 4: FIX — 代码修复**
```
复用 IMPLEMENT Agent (04-implement-agent.md) 的能力:

4.1 加载编码规范（references/code-indexing-spec.md）
4.2 检索进化经验（三层检索）
4.3 读取 Bug 诊断报告中的修复方案
4.4 按方案修复代码:
    - 遵循项目编码规范
    - 新增/修改文件写入 @changelog（REQ 引用 BUGFIX:{EVOL-ID}）
    - 增量修改（replace_in_file），不重写整个文件
4.5 记录修复内容到 bugfix-log
4.6 搜索预算上限: 20 次
```

**Step 5: VERIFY — 修复验证**
```
复用 TEST Agent (05-test-agent.md) 的能力:

5.1 编译验证（必须通过）
5.2 服务启动验证（必须成功）
5.3 针对修复的 Bug 场景发送真实请求验证（PASS/FAIL）
5.4 回归检查:
    - 读取来源需求的 test-plan.md（如有），重新验证关键场景
    - 检查修复是否引入新问题
5.5 生成简要验证报告

⚠️ E2E 禁止静态推演，必须实际运行
⚠️ 编译失败/启动失败 → 回到 Step 4 继续修复
```

**Step 6: MERGE — 验证报告 + 用户确认**
```markdown
---
## ✅ BugFix 验证报告

### 修复内容
| 文件 | 操作 | 说明 |
|------|------|------|
| {路径} | MODIFY | {修复说明} |

### 验证结果
- 编译: PASS
- 服务启动: PASS
- Bug 修复验证: {PASS/FAIL}
- 回归检查: {PASS/FAIL}（{N} 个场景）

### 变更清单
{修复涉及的所有文件}

---
**请确认:**
1. ✅ **确认完成** — 进入进化沉淀（可选合并分支到主分支）
2. 🔧 **继续修复** — 验证未通过，回到修复步骤
3. ❌ **放弃修复** — 回滚所有修改
---
```

🛑 HALT: 等待用户确认

**如果用户选择「确认完成」且有 hotfix 分支:**
```
询问用户是否合并分支:
  IF 用户确认:
    git merge hotfix/{分支名} 到原分支
    删除 hotfix 分支（可选）
```

**Step 7: EVOLVE — 进化沉淀**
```
复用 evolve Skill 的进化机制:

7.1 Agent 责任审计（哪个 Agent 应该避免此 Bug）
7.2 生成四章式 EVOL 记录 → docs/evolve-log/pending/{EVOL-ID}.md
7.3 分级决策:
    IF 历史有同类问题 → target: rules
    ELIF 安全/数据完整性 → target: rules  
    ELSE → target: memory（默认）
7.4 写入记忆系统:
    - evolve/corrections.md + index.json
    - 如果有来源 PRD → 更新归档摘要的「后续缺陷修复」章节
7.5 追加 daily 日志
7.6 展示进化成果:
    - EVOL-ID
    - 提示: /evolve:apply {EVOL-ID} 审阅
```

## 完成信息展示

```markdown
## 🎯 BugFix 完成: {EVOL-ID}

### 修复摘要
- Bug: {Bug 简述}
- 根因: {根本原因}
- 修复文件: {N} 个
- 验证结果: 全部 PASS

### 进化成果
- 新增进化记录: {EVOL-ID}
- 建议 target: {memory / rules}
- 来源需求: {Source REQ-ID}（如有）

### 后续操作
- `/evolve:apply {EVOL-ID}` — 审阅并应用进化建议
- `/evolve:list --pending` — 查看所有待审阅记录

🔧 Bug 已修复，经验已沉淀，下次飞轮将自动避免此类问题。
```

## 约束

1. **复用已有 Agent**: 修复用 IMPLEMENT Agent，验证用 TEST Agent，不新建 Agent
2. **不自动修改 Rules**: 进化记录产出到 pending/，需 Owner 通过 `/evolve:apply` 审阅
3. **四章结构不可省略**: 必须产出完整四章（Bug 复盘/根因分析/Agent 责任审计/改进建议）
4. **E2E 禁止静态推演**: 验证阶段必须实际运行，不允许降级
5. **搜索预算**: DIAGNOSE 10 次 + FIX 20 次 = 总计 30 次
6. **complex 建议转需求**: 修复复杂度为 complex 时，建议用户改走 `/x-flow:run`
7. **分支操作为可选**: 创建/合并 hotfix 分支需用户确认，不强制
8. **因果链必须完整**: 不能只修表面代码，必须层层追溯到根本原因
