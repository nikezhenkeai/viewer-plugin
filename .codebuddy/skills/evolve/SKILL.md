---
name: evolve
description: >
  进化分析 Skill。支持四种进化路径：
  1. 流水线内：分析已完成需求的进化点（纠正/回退/经验）
  2. 流水线外（纯分析）：日常发现 Bug 或架构缺陷时的系统性根因分析
  3. 流水线外（修复闭环）：Bug 诊断→修复→测试→进化的一站式 BugFix 流水线
  4. 全局报告：汇总进化指标
  产出结构化的四章式进化记录，沉淀到 evolve-log 目录，经 Owner 审阅后应用到 Rules。
  触发词: evolve:analyze, evolve:bug, evolve:bugfix, evolve:apply, evolve:list, evolve:report, 进化分析, 经验总结, 复盘, 故障修复
---

# evolve — 进化分析 Skill

> **版本**: v3.0 | **状态**: 完整实现
>
> **v3.0 变更**:
> - **新增 Procedure E: BugFix 全流程**（`/evolve:bugfix`）— 7 步轻量级 Bugfix 流水线，一站式完成诊断→修复→测试→进化
> - 复用 IMPLEMENT Agent 和 TEST Agent 的能力，跳过 INIT/CLARIFY/DESIGN 等不必要阶段
> - 新增来源 PRD 追溯：通过归档需求的 changed-files.md 反向定位引入 Bug 的需求
> - 新增 hotfix 分支管理：可选创建/合并 hotfix 分支
> - `/evolve:bug` 保留为纯分析工具（只分析不修），`/evolve:bugfix` 为分析+修复一站式闭环
> - 四章式记录新增 `fixedFiles` 和 `sourceReqId` 字段
>
> **v2.1 变更**:
> - **记忆优先分级策略**: 进化产出不再一律推向 Rules，默认先沉淀为记忆，仅"二次触发"时才升级为 Rules
> - `/evolve:apply` 新增 **「沉淀为记忆」** 选项，Owner 可以选择只写记忆不写 Rules
> - `/evolve:bug` 分析时自动检索历史是否有同类问题，若有则自动标记为「建议升级 Rules」
> - 四章式记录第四章新增 `target` 字段：`memory`（默认）或 `rules`（二次触发/安全类）
>
> **v2.0 变更**:
> - 新增 **Procedure C: Bug 驱动进化分析**（`/evolve:bug`）— 流水线外的日常 Bug/缺陷根因分析
> - 新增 **Procedure D: 进化日志管理**（`/evolve:apply` + `/evolve:list`）— 审阅与应用进化建议
> - 新增 `docs/evolve-log/` 四分类目录体系（applied / pending / deferred / rejected）
> - 进化记录升级为**四章式结构**（Bug 复盘 → 根因分析 → Agent 责任审计 → 改进建议）
> - Procedure A 产出也统一归档到 `docs/evolve-log/`

---

## 🎯 职责

分析工作流执行中和日常使用中发现的问题（纠正、回退、Bug、架构缺陷），
通过系统性根因分析产出结构化进化记录，**按分级策略决定沉淀到记忆还是 Rules**，
推动 AI 自我进化，形成 **"发现问题 → 分析根因 → 沉淀记忆 → 二次触发升级 Rules"** 的渐进闭环。

### 进化分级策略（v2.1 核心）

```
┌─────────────────────────────────────────────────────────────┐
│                    进化分级决策树                               │
│                                                               │
│  经验产出                                                     │
│    ├── 首次出现？                                             │
│    │   ├── YES → 沉淀为记忆（默认）                           │
│    │   │         写入 evolve/corrections.md + index.json      │
│    │   │         等待飞轮检索验证                              │
│    │   │                                                      │
│    │   └── NO（同类问题 ≥ 2 次）→ 建议升级为 Rules           │
│    │         生成 EVOL 记录到 pending/，标记 target: rules     │
│    │                                                          │
│    ├── 安全/数据完整性类？                                     │
│    │   └── YES → 直接建议升级为 Rules（不等二次触发）         │
│    │                                                          │
│    └── Owner 通过 /evolve:apply 最终决策                      │
│        ├── 应用到 Rules     ← 写入 .codebuddy/rules/          │
│        ├── 沉淀为记忆       ← 仅写 memory/（默认推荐）        │
│        ├── 修改后应用                                         │
│        ├── 暂缓                                               │
│        └── 拒绝                                               │
└─────────────────────────────────────────────────────────────┘
```

**分级判断标准**:

| 条件 | 默认 target | 说明 |
|------|-----------|------|
| 首次出现、普遍性未知 | `memory` | 先观察，让飞轮检索机制验证是否有效 |
| 同类问题出现 ≥ 2 次 | `rules` | 记忆检索没防住，需要升级为强制规则 |
| 安全类（SQL 注入/XSS/权限） | `rules` | 后果严重，不能赌检索命中率 |
| 数据完整性类（字段校验/事务） | `rules` | 后果严重，不能赌检索命中率 |
| 环境/配置类 | `memory` | 项目特定，不适合写通用规则 |
| 一次性调试经验 | `memory` | 复用价值低 |

**为什么记忆优先？**
- Rules 加载确定性 100%，但规则膨胀会稀释 AI 注意力
- 记忆按关键词检索，命中时效果等同 Rules，未命中时零噪声
- "先记忆、再验证、后升级"比"一律写 Rules"更可持续

### 三条进化路径

```
路径 A: 流水线内进化（自动）
  ARCHIVE Agent → state.json evolution 记录 → evolve:analyze → 进化建议

路径 B: 流水线外纯分析（手动）★ v2.0
  日常使用发现 Bug → /evolve:bug {描述} → 四章式根因分析 → 进化建议
                                                                    ↓
                                              Owner 审阅 ← /evolve:list
                                                    ↓
                                    /evolve:apply → 写入 Rules / Agent 定义

路径 C: 流水线外修复闭环（手动）★ v3.0 新增
  发现 Bug 需要修复 → /evolve:bugfix {描述}
                          ↓
            ┌── DIAGNOSE: 根因分析 + 来源 PRD 追溯
            ├── LOCATE:   定位修复范围 + 影响评估
            ├── BRANCH:   🛑 HALT（可选创建 hotfix 分支）
            ├── FIX:      复用 IMPLEMENT Agent 修复代码
            ├── VERIFY:   复用 TEST Agent E2E 验证
            ├── MERGE:    🛑 HALT（可选合并分支）
            └── EVOLVE:   四章式进化记录 + 记忆沉淀
                              ↓
                /evolve:apply → 审阅 → 飞轮越转越聪明
```

---

## 📂 进化日志目录（v2.0 新增）

```
docs/evolve-log/
├── pending/                    # 待审阅：新产出的进化记录
│   └── EVOL-20260401-001.md
├── applied/                    # 已应用：改进方案已写入 Rules/Agent
│   └── EVOL-20260330-002.md
├── deferred/                   # 暂缓：有价值但暂不应用
│   └── EVOL-20260329-001.md
└── rejected/                   # 已拒绝：不适用或不正确
    └── EVOL-20260328-001.md
```

### 进化记录 ID 规范

格式: `EVOL-{YYYYMMDD}-{三位序号}`

示例: `EVOL-20260401-001`

---

## 📥 触发方式

### 方式 1: 需求进化分析（流水线内）

```
/evolve:analyze {REQ-ID}
```

### 方式 2: Bug 驱动进化分析（纯分析，不修代码）★ v2.0 新增

```
/evolve:bug {Bug 描述或现象}
```

或自然语言：
- "这里有个 Bug，分析一下根因"
- "这个设计有缺陷，需要进化"
- "刚发现一个问题，帮我做根因分析"

### 方式 3: Bug 修复全流程（分析+修复+测试+进化）★ v3.0 新增

```
/evolve:bugfix {Bug 描述或现象} [@文件路径...]
```

或自然语言：
- "这个 Bug 帮我修一下"
- "修复这个问题并积累经验"
- "故障排查并修复"

> **`/evolve:bug` vs `/evolve:bugfix`**: 前者只分析不修代码，后者是分析+修复+测试+进化的一站式闭环。

### 方式 3: 审阅并应用进化建议 ★ v2.0 新增

```
/evolve:apply {EVOL-ID}
/evolve:apply                   # 交互式选择待审阅的进化记录
```

### 方式 4: 查看进化日志 ★ v2.0 新增

```
/evolve:list                    # 列出所有进化记录（按状态分组）
/evolve:list --pending          # 只看待审阅
/evolve:list --applied          # 只看已应用
```

### 方式 5: 全局进化报告

```
/evolve:report
```

---

## 📋 Procedure A: 需求进化分析（evolve:analyze）

### 输入

- `docs/x-flow/completed/{REQ-ID}/state.json` — 工作流状态
- `docs/x-flow/completed/{REQ-ID}/` — 所有阶段产物

### 分析流程

```
Step 1: 读取 state.json
Step 2: 提取 evolution 记录
    - evolution.corrections[]  — 用户纠正
    - evolution.retries[]      — 回退重试
    - evolution.learnings[]    — 关键信息

Step 3: 读取各阶段产物，交叉分析
    - CLARIFY 阶段: 用户修改了哪些 PRD 内容？→ INIT/PRD 的问题
    - DESIGN 阶段: 用户修改了哪些设计？→ DESIGN Agent 的经验不足
    - TEST 阶段: 发现了哪些缺陷？→ IMPLEMENT Agent 的规则缺失
    - 整体: 哪些阶段耗时最长？→ 流程瓶颈

Step 4: 对每个进化项生成四章式分析（见 §四章式进化记录格式）

Step 5: 保存到 docs/evolve-log/pending/EVOL-{date}-{seq}.md

Step 6: 展示分析摘要，提示 Owner 通过 /evolve:apply 审阅
```

---

## 📋 Procedure C: Bug 驱动进化分析（evolve:bug）★ v2.0 新增

### 输入

用户描述的 Bug 现象、错误日志、问题文件等。

### 分析流程

```
Step 1: Bug 信息收集
    1.1 解析用户输入，提取:
        - Bug 现象描述
        - 错误日志/堆栈（如有）
        - 涉及的文件/模块（如有）
        - 重现步骤（如有）
    
    1.2 如果信息不足，通过 ask_followup_question 补充:
        - "这个 Bug 是在哪个环节发现的？"（选项: 编码/测试/代码审查/线上/其他）
        - "涉及哪个服务/模块？"
        - "是否有关联的需求 ID？"

Step 2: 因果链追溯
    2.1 定位直接原因（What）
        - 读取涉及的源码文件
        - 分析错误发生的直接代码位置
    
    2.2 追溯根本原因（Why）
        - 是编码疏忽？（缺少校验/边界处理/异常处理）
        - 是设计缺陷？（架构不合理/接口约定不清）
        - 是需求遗漏？（PRD 未覆盖此场景）
        - 是规则缺失？（现有 Rules 未约束此类问题）
    
    2.3 构建因果链
        需求/设计层缺失 → 编码层遗漏 → 测试层未覆盖 → Bug 暴露
    
    2.4 检索历史记忆
        - 搜索 .codebuddy/memory/index.json 匹配关键词
        - 搜索 docs/evolve-log/ 是否有同类历史问题
        - 搜索 docs/x-flow/completed/ 归档需求中的类似缺陷

Step 3: Agent 责任审计
    3.1 判定哪个 Agent 应该避免此 Bug:
        - 02-clarify-agent: PRD 审阅时应识别此场景？
        - 03-design-agent: 技术设计时应考虑此边界？
        - 04-implement-agent: 编码时应遵守的规范？
        - 05-test-agent: 测试计划应覆盖此场景？
    
    3.2 评估现有 Rules 覆盖度:
        - 检查 .codebuddy/rules/global/RULE.mdc
        - 检查 agents/{agent}.md 中的约束列表
        - 检查 phases/{phase}.md 中的检查清单
        - 结论: 规则缺失 / 规则存在但不够具体 / 规则被忽略

Step 4: 生成改进建议
    4.1 针对每个责任 Agent 生成具体改进方案:
        - 目标文件（Rules / Agent 定义 / Phase SOP）
        - 改进内容（新增规则 / 强化约束 / 补充检查项）
        - 预期效果（下次遇到同类问题时如何避免）
    
    4.2 ★ 分级决策（v2.1 核心）:
        IF 历史检索发现同类问题（Step 2.4 命中）:
            target = "rules"       // 二次触发 → 建议升级
            reason = "同类问题已出现 {N} 次，记忆检索未能防住"
        ELIF 涉及安全/数据完整性:
            target = "rules"       // 后果严重 → 直接建议
            reason = "安全/数据完整性类问题，不能依赖检索命中率"
        ELSE:
            target = "memory"      // 默认 → 先沉淀记忆
            reason = "首次出现，建议先沉淀为记忆观察效果"
    
    4.3 评估改进的普遍性和优先级:
        - 普遍性: universal / project-specific / one-off
        - 优先级: P0(必须) / P1(建议) / P2(可选)
        - 影响面: 影响哪些阶段/Agent

Step 5: 保存进化记录
    5.1 生成 EVOL-ID: EVOL-{YYYYMMDD}-{三位序号}
    5.2 写入 docs/evolve-log/pending/{EVOL-ID}.md（四章式格式）
    5.3 更新 .codebuddy/memory/index.json（添加进化记忆条目）
    5.4 追加到 .codebuddy/memory/evolve/corrections.md

Step 6: 展示分析报告
    展示四章式进化记录摘要
    提示: "请通过 /evolve:apply {EVOL-ID} 审阅并应用改进建议"
```

---

## 📋 Procedure E: BugFix 全流程（evolve:bugfix）★ v3.0 新增

> **定位**: 发现 Bug 后的一站式修复闭环。复用飞轮的 IMPLEMENT Agent 和 TEST Agent 能力，
> 跳过 INIT/CLARIFY/DESIGN 等不必要阶段，直达修复核心。
> 详细 SOP 见 `.codebuddy/commands/evolve/bugfix.md`

### 输入

用户描述的 Bug 现象、错误日志、问题文件等。

### 7 步轻量级 Bugfix 流水线

```
Step 1: DIAGNOSE — 故障诊断
    1.1 解析用户输入（Bug 描述 + 文件引用 + 错误日志）
    1.2 如果信息不足，通过 ask_followup_question 补充
    1.3 读取涉及的源码文件，定位直接原因
    1.4 因果链追溯（直接原因 → 根本原因）
    1.5 三层记忆检索（与 Procedure C Step 2.4 一致）:
        Layer 1 — 飞轮内部记忆
        Layer 2 — 进化经验
        Layer 3 — 归档需求经验
        → 检查历史是否有同类问题

Step 2: LOCATE — 定位来源 PRD 与修复范围
    2.1 搜索 docs/x-flow/completed/ 归档需求:
        - 用 Bug 涉及的文件路径匹配 07_impl_changed-files.md
        - 用关键词匹配 12_archive_summary.md 的 keywords
        → 找到引入此 Bug 的来源需求 (Source REQ-ID)
    2.2 如果找到来源 PRD → 读取 tech-design.md 了解设计上下文
    2.3 如果未找到 → 通过代码探索确定修复范围（搜索预算 10 次）
    2.4 确定修复范围 + 复杂度评估:
        - simple: 单文件小修改 → 继续 bugfix 流程
        - medium: 多文件联动修改 → 继续 bugfix 流程
        - complex: 涉及架构变更 → 建议用户改走 /x-flow:run

Step 3: BRANCH — 展示诊断报告 + 用户决策
    → 🛑 HALT: 展示 Bug 诊断报告（现象/因果链/来源追溯/修复评估）
    → 用户选择:
      1. 🔧 继续修复（可选创建 hotfix 分支）
      2. 📝 仅保存分析（等同 /evolve:bug，跳到 Step 7）
      3. ❌ 取消

Step 4: FIX — 代码修复（复用 IMPLEMENT Agent）
    4.1 加载编码规范（references/code-indexing-spec.md）
    4.2 检索进化经验（三层检索）
    4.3 按诊断报告中的修复方案修复代码
    4.4 遵循项目编码规范（@changelog 标注 BUGFIX:{EVOL-ID}）
    4.5 增量修改（replace_in_file），不重写整个文件
    4.6 搜索预算上限: 20 次

Step 5: VERIFY — 修复验证（复用 TEST Agent）
    5.1 编译验证（必须通过，失败→回到 Step 4）
    5.2 服务启动验证（必须成功，失败→回到 Step 4）
    5.3 针对修复的 Bug 场景发送真实请求验证（PASS/FAIL）
    5.4 回归检查（读取来源需求的 test-plan.md 重新验证关键场景）
    5.5 生成简要验证报告
    ⚠️ E2E 禁止静态推演，编译/启动失败视为阻断

Step 6: MERGE — 验证报告 + 用户确认
    → 🛑 HALT: 展示验证报告（修复内容/验证结果/变更清单）
    → 用户选择:
      1. ✅ 确认完成（可选合并 hotfix 分支）→ Step 7
      2. 🔧 继续修复（→ 回到 Step 4）
      3. ❌ 放弃修复

Step 7: EVOLVE — 进化沉淀
    7.1 Agent 责任审计（与 Procedure C Step 3 一致）
    7.2 生成四章式 EVOL 记录 → docs/evolve-log/pending/{EVOL-ID}.md
    7.3 分级决策（target: memory / rules）
    7.4 写入记忆系统（evolve/corrections.md + index.json）
    7.5 如果有来源 PRD → 更新归档摘要的「后续缺陷修复」章节
    7.6 追加 daily 日志
    7.7 展示完成信息 + 提示 /evolve:apply
```

### 与 /evolve:bug 的关系

```
/evolve:bug    = Step 1 + Step 7（纯分析，只做诊断和进化记录）
/evolve:bugfix = Step 1-7 全部（诊断 + 修复 + 测试 + 进化，完整闭环）

Step 3 中用户选择「仅保存分析」→ 自动降级为 /evolve:bug 模式（跳过 Step 4-6）
```

### 搜索预算

```
DIAGNOSE (Step 1-2): 10 次
FIX      (Step 4):   20 次
VERIFY   (Step 5):    0 次（不搜索代码，只做编译/启动/请求验证）
─────────────────────────────
总计:                 30 次
```

### 约束

1. **复用已有 Agent**: 修复用 IMPLEMENT Agent 能力，验证用 TEST Agent 能力，不新建 Agent
2. **E2E 禁止静态推演**: 验证阶段必须实际运行
3. **complex 建议转需求**: 修复复杂度为 complex 时，建议改走 `/x-flow:run`
4. **分支操作为可选**: 创建/合并 hotfix 分支需用户确认
5. **不自动写入 Rules**: 进化记录产出到 pending/，需 `/evolve:apply` 审阅

---

## 📋 Procedure D: 进化日志管理（evolve:apply / evolve:list）★ v2.0 新增

### D.1 evolve:list — 查看进化日志

```
Step 1: 扫描 docs/evolve-log/ 四个子目录
Step 2: 读取每个 .md 文件的 YAML front-matter
Step 3: 按状态分组展示
```

**输出格式**:

```markdown
## 🧬 进化日志

### 📋 待审阅 (pending) — {N} 条
| EVOL-ID | 日期 | 类型 | 标题 | 优先级 | 责任 Agent |
|---------|------|------|------|--------|-----------|
| EVOL-20260401-001 | 04-01 | bug | 分页参数未校验 NPE | P0 | implement-agent |

### ✅ 已应用 (applied) — {N} 条
| EVOL-ID | 日期 | 标题 | 应用到 |
|---------|------|------|--------|
| EVOL-20260330-002 | 03-30 | 异步调用同类内 | rules/global/RULE.mdc |

### ⏸️ 暂缓 (deferred) — {N} 条
### ❌ 已拒绝 (rejected) — {N} 条
```

### D.2 evolve:apply — 审阅并应用改进

```
Step 1: 定位进化记录
    IF 参数提供了 EVOL-ID:
        读取 docs/evolve-log/pending/{EVOL-ID}.md
    ELIF 参数为空:
        列出所有 pending/ 下的记录，让用户选择

Step 2: 展示完整四章式报告
    展示完整的进化记录内容（四个章节全部展示）

Step 3: 等待 Owner 决策
    对于每条改进建议，Owner 可以选择:
    
    1. ✅ **应用到 Rules** — 将改进写入目标 Rules / Agent / Phase 文件
    2. 💾 **沉淀为记忆** — 仅写入记忆系统，不改 Rules（v2.1 新增，首次出现时推荐）
    3. ✏️ **修改后应用** — 修改内容后写入
    4. ⏸️ **暂缓** — 有价值但暂不应用（移到 deferred/）
    5. ❌ **拒绝** — 不适用（移到 rejected/，附带拒绝原因）
    6. 🔀 **全部应用** — 一次性应用所有建议（按各建议的 target 分别处理）
    
    ★ 如果建议的 target 为 memory，默认推荐选择「💾 沉淀为记忆」
    ★ 如果建议的 target 为 rules，默认推荐选择「✅ 应用到 Rules」

Step 4: 执行应用（对每个被采纳的建议）
    IF 选择「✅ 应用到 Rules」:
        4.1 读取目标文件（Rules / Agent 定义 / Phase SOP）
        4.2 追加或修改规则内容
        4.3 标注来源: "> 来源: {EVOL-ID} | 日期: {date}"
        4.4 保存文件
    
    IF 选择「💾 沉淀为记忆」:
        4.1 确保经验已写入 evolve/corrections.md（标准格式）
        4.2 确保 index.json 中有对应条目（高优先级 + 精准关键词）
        4.3 如果是项目约定 → 同步到 long-term/project-conventions.md
        4.4 标记 EVOL 记录: appliedAs = "memory"（区别于 appliedAs = "rules"）

Step 5: 更新进化记录状态
    5.1 在记录 front-matter 中更新:
        - status: applied
        - appliedAt: {ISO 时间}
        - appliedTo: [{目标文件列表}]
    5.2 移动文件: pending/{EVOL-ID}.md → applied/{EVOL-ID}.md

Step 6: 同步记忆系统
    6.1 更新 .codebuddy/memory/index.json
    6.2 如果是通用规则 → 同步到 long-term/lessons-learned.md
    6.3 追加到 daily 日志

Step 7: 反馈
    展示应用结果摘要（改了哪些文件、新增了哪些规则）
```

---

## 📝 四章式进化记录格式（v2.0）

```markdown
---
id: EVOL-20260401-001
title: "分页参数未校验导致 NPE"
date: 2026-04-01
type: bug                          # bug | design-flaw | rule-gap | regression
source: daily                      # daily | pipeline:{REQ-ID}
status: pending                    # pending | applied | deferred | rejected
priority: P0                       # P0 | P1 | P2
severity: high                     # high | medium | low
relatedReqId: ""                   # 关联的需求 ID（如有）
responsibleAgents:                 # 责任 Agent 列表
  - implement-agent
  - test-agent
appliedAt: ""                      # 应用时间（applied 后填写）
appliedTo: []                      # 应用到的文件列表
appliedAs: ""                      # memory | rules（v2.1 新增：实际沉淀方式）
rejectedReason: ""                 # 拒绝原因（rejected 后填写）
keywords:                          # 用于记忆检索
  - 分页
  - 参数校验
  - NPE
---

# EVOL-20260401-001: 分页参数未校验导致 NPE

## 第一章: Bug 复盘

### 现象描述
{Bug 的具体表现、错误日志、重现步骤}

### 影响范围
- **涉及服务**: {服务名}
- **涉及文件**: {文件路径列表}
- **影响用户/功能**: {影响描述}

### 发现方式
{在什么场景下发现的: 日常使用 / 代码审查 / 测试 / 线上告警}

---

## 第二章: 根因分析

### 因果链
```
{层层追溯的因果链}
例:
Controller 层缺少 @Valid 校验
  → Service 层未对 pageSize 做范围检查
    → Repository 层 SQL LIMIT 接收负数
      → 数据库查询异常 → NPE
```

### 直接原因
{代码层面的直接问题}

### 根本原因
{设计/规范/流程层面的根本问题}

### 历史关联
{是否在历史进化记录或归档需求中出现过同类问题}

---

## 第三章: Agent 责任审计

### 责任分配

| Agent | 应承担的责任 | 现有规则覆盖 | 差距 |
|-------|------------|------------|------|
| clarify-agent | PRD 应明确分页参数约束 | ❌ 无相关规则 | 需补充 |
| design-agent | 技术设计应包含参数校验方案 | ⚠️ 部分覆盖 | 需强化 |
| implement-agent | 编码时应添加 @Valid 校验 | ✅ 规则存在 | 被忽略 |
| test-agent | 测试应覆盖边界值场景 | ❌ 无相关用例模板 | 需补充 |

### 现有 Rules 审计
{列出相关的现有规则，分析为何未能防止此 Bug}

---

## 第四章: 改进建议

### 建议 1: {标题}
- **目标文件**: `.codebuddy/rules/global/RULE.mdc`
- **改进类型**: 新增规则 / 强化约束 / 补充检查项
- **优先级**: P0
- **普遍性**: universal
- **建议 target**: `rules` / `memory`（v2.1 新增）
- **分级原因**: {为什么建议写 Rules 或仅写记忆}
- **具体内容**:
  ```markdown
  ## 规则 #{N}: {标题}
  > 来源: EVOL-20260401-001 | 日期: 2026-04-01
  > 根因: {根本原因}
  
  {规则正文}
  ```
- **预期效果**: {应用后如何避免同类问题}

### 建议 2: ...

---
```

---

## 📋 Procedure B: 全局进化报告（evolve:report）

### 分析流程

```
Step 1: 扫描 docs/x-flow/completed/ 下所有已完成需求
Step 2: 扫描 docs/evolve-log/ 下所有进化记录（v2.0: 含 Bug 驱动记录）
Step 3: 汇总所有 state.json 中的 evolution 记录
Step 4: 读取 .codebuddy/memory/evolve/corrections.md
Step 5: 交叉分析，生成全局报告
```

### 输出格式

```markdown
---
## 📊 AI 进化全局报告

> 生成时间: {now}

### 📈 进化指标总览

| 指标 | 值 |
|------|-----|
| 已完成需求数 | {N} |
| 总纠正次数 | {totalCorrections} |
| 总回退次数 | {totalRetries} |
| 已沉淀 Rules | {rulesCount} |
| 进化记忆条目 | {evolveEntries} |
| 进化日志总数（v2.0） | {totalEvolLogs} |
| ├─ 待审阅 | {pending} |
| ├─ 已应用 | {applied} |
| ├─ 暂缓 | {deferred} |
| └─ 已拒绝 | {rejected} |

### 🐛 Bug 驱动进化统计（v2.0）

| 类型 | 数量 | 已应用 | 待审阅 |
|------|------|--------|--------|
| bug | {n} | {applied} | {pending} |
| design-flaw | {n} | {applied} | {pending} |
| rule-gap | {n} | {applied} | {pending} |
| regression | {n} | {applied} | {pending} |

### 📉 Agent 表现分析

| Agent | 被纠正次数 | 回退次数 | Bug 责任次数 | 主要问题类型 |
|-------|----------|---------|------------|------------|
| init-agent | {n} | — | {b} | {issues} |
| clarify-agent | {n} | — | {b} | {issues} |
| design-agent | {n} | — | {b} | {issues} |
| implement-agent | {n} | {m} | {b} | {issues} |
| test-agent | {n} | — | {b} | {issues} |

### 🔍 Rules 覆盖分析

| Rules 文件 | 规则数 | 最近更新 | 来源分布 |
|-----------|--------|---------|---------|
| global/RULE.mdc | {n} | {date} | pipeline:{x} / bug:{y} |

### 💡 未沉淀的高频经验

以下经验出现 ≥ 2 次但尚未沉淀到 Rules：

| # | 经验 | 出现次数 | 建议目标 Rules |
|---|------|---------|--------------|
| 1 | {lesson} | {count} | {target} |

---
### 建议操作

1. 审阅 {pending} 条待处理进化记录: `/evolve:list --pending`
2. 关注 Agent 表现分析中 Bug 责任较多的 Agent
3. 定期运行 `/evolve:report` 跟踪进化趋势
---
```

---

## 🧬 进化沉淀协议

### Rules 写入标准格式

```markdown
## 规则 #{N}: {规则标题}
> 来源: {EVOL-ID 或 REQ-ID} | 阶段: {phase 或 "daily"} | 日期: {date}
> 根因: {为什么需要这条规则}

{规则内容}
```

### 沉淀判断标准

```
应该直接沉淀到 Rules（target: rules）:
✅ 同类错误已出现 ≥ 2 次（记忆检索未能防住）
✅ 安全类问题（SQL 注入/XSS/权限/认证）
✅ 数据完整性类问题（字段校验/事务一致性）
✅ 飞轮自身流程约束（如 "E2E 禁止静态推演"）

应该先沉淀到记忆（target: memory，默认）:
💾 首次出现，普遍性未经验证
💾 环境/配置类信息（项目特定）
💾 一次性调试经验（复用价值低）
💾 特定业务逻辑相关的边界条件

不应该沉淀:
❌ 仅适用于单一需求/文件的临时上下文
❌ 已在 Rules 中存在且覆盖充分的经验
```

### 改进可应用到的目标文件

| 目标类型 | 路径 | 适用场景 |
|---------|------|---------|
| 全局 Rules | `.codebuddy/rules/global/RULE.mdc` | 跨 Agent 通用规范 |
| Agent 定义 | `skills/x-smart-workflow/agents/{agent}.md` | Agent 能力/约束增强 |
| Phase SOP | `skills/x-smart-workflow/phases/{phase}.md` | 阶段检查清单补充 |
| Agent Rules | `.codebuddy/rules/{agent}/RULE.mdc` | Agent 专属进化规则 |
| 参考规范 | `skills/x-smart-workflow/references/*.md` | 编码/测试参考文档 |

### 记忆系统同步

每次沉淀 Rule 后，同步更新记忆系统：

```
1. 生成进化记忆条目 → evolve/corrections.md
2. 更新 index.json（添加新条目或更新已有条目）
3. 如果是新的项目约定 → 同步到 long-term/project-conventions.md
4. 如果是踩坑经验 → 同步到 long-term/lessons-learned.md
```

---

## 🔌 与其他组件的协作

### 被 ARCHIVE Agent 调用（流水线内）

ARCHIVE 阶段完成后，会触发进化分析：
```
ARCHIVE Agent → 生成 SUMMARY.md → evolve:analyze → 进化记录 → pending/
```

### 被用户手动调用（流水线外）

日常使用中发现 Bug（纯分析）：
```
用户 → /evolve:bug {描述} → 四章式分析 → 进化记录 → pending/
Owner → /evolve:apply → 审阅决策 → 写入 Rules/Agent/Phase
```

日常使用中发现 Bug（修复+进化）★ v3.0 新增：
```
用户 → /evolve:bugfix {描述}
    → DIAGNOSE（根因分析+来源追溯）
    → 🛑 HALT（用户确认修复）
    → FIX（复用 IMPLEMENT Agent 修复代码）
    → VERIFY（复用 TEST Agent E2E 验证）
    → 🛑 HALT（用户确认完成）
    → EVOLVE（四章式进化记录 + 记忆沉淀）
    → /evolve:apply 审阅
```

### 与记忆系统联动

```
evolve Skill 写入 → evolve/corrections.md + index.json
memory 检索 → DESIGN/IMPLEMENT/TEST 阶段自动命中进化经验
```

### 与 wecom-notify 联动

进化记录产出时，可通过 wecom-notify 通知 Owner：
```
/evolve:bug 完成分析 → notifyWecom({ type: "evolve_pending", ... })
```

---

## ⚠️ 约束

1. **不自动写入 Rules**: 所有 Rules 写入必须经过 Owner 通过 `/evolve:apply` 确认
2. **Procedure A/B/C 不修改代码**: evolve:analyze / evolve:bug 只分析和沉淀经验，不做代码变更
3. **Procedure E 可修改代码**: evolve:bugfix 复用 IMPLEMENT Agent 能力修复代码，但遵循编码规范
4. **不删除进化记录**: 进化记录只增不删，状态变更通过移动目录实现
4. **标注来源**: 所有沉淀的 Rules 必须标注来源 EVOL-ID 和根因
5. **因果链必须完整**: Bug 分析必须包含因果链追溯，不能只描述表面现象
6. **Agent 责任审计必须客观**: 审计是为了改进而非追责，必须基于现有规则分析差距
7. **四章结构不可省略**: 进化记录必须包含完整四章，不可省略任何章节
