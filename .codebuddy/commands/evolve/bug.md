---
description: "Bug 驱动进化分析（纯分析，不修代码）。日常使用中发现 Bug 或架构缺陷时，触发系统性根因分析，产出四章式进化记录。如需同时修复代码，请使用 /evolve:bugfix。"
---

# /evolve:bug — Bug 驱动进化分析（纯分析）

> **注意**: 本命令只做根因分析和进化记录，**不修改代码**。
> 如果你需要**分析+修复+测试+进化**的一站式闭环，请使用 `/evolve:bugfix`。
>
> | 场景 | 命令 |
> |------|------|
> | 只想分析根因，不修代码 | `/evolve:bug` |
> | 分析+修复+测试+进化 | `/evolve:bugfix` |

加载 `evolve` Skill（`.codebuddy/skills/evolve/SKILL.md`），执行 **Procedure C: Bug 驱动进化分析**。

## 参数

```
/evolve:bug {Bug 描述或现象}
```

- 支持自然语言描述 Bug 现象
- 支持粘贴错误日志/堆栈
- 支持 `@{文件路径}` 引用涉及的文件

## 执行流程

```
Step 1: 加载 evolve Skill
Step 2: 执行 Procedure C
    - Bug 信息收集（如不足则通过 ask_followup_question 补充）
    - 因果链追溯（定位直接原因 → 追溯根本原因）
    - Agent 责任审计（分析哪个 Agent 应改进）
    - 生成改进建议（目标文件 + 具体内容）
Step 3: 保存四章式进化记录到 docs/evolve-log/pending/{EVOL-ID}.md
Step 4: 展示分析摘要，提示 /evolve:apply 审阅
```

## 约束

1. **不自动修改 Rules**: 只生成进化记录到 pending/，需 Owner 通过 `/evolve:apply` 审阅
2. **四章结构不可省略**: 必须产出完整四章（Bug 复盘/根因分析/Agent 责任审计/改进建议）
3. **因果链必须完整**: 不能只描述表面现象，必须层层追溯到根本原因
