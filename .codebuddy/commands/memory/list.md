---
description: "列出 AI 记忆系统中的记忆索引，支持按类型过滤。"
argument-hint: "[all|long-term|short-term|evolve]"
---

请按照以下流程列出记忆：

用户输入: `/memory:list $ARGUMENTS`

**Step 1**: 解析类型过滤参数。$1 可选值：`all`（默认）、`long-term`、`short-term`、`evolve`。

**Step 2**: 读取 `.codebuddy/memory/index.json`。

**Step 3**: 按类型过滤条目（仅展示索引信息，**不读取**具体记忆文件内容）。

**Step 4**: 对短期记忆标注有效性状态：
- TTL 未过期 → "有效"
- 7 天内过期 → "即将过期"
- 已过期 → "已过期 ⚠️"

**Step 5**: 按以下格式输出：

```
## 📋 记忆列表（{类型}）

| ID | 类型 | 摘要 | 优先级 | 创建时间 | 状态 |
|----|------|------|--------|---------|------|
| LT-001 | project-convention | Harness Coding 飞轮工作流 | ⭐high | 2026-03-26 | 有效 |
| ... | ... | ... | ... | ... | ... |

共 {N} 条记忆 | 长期: {n1} | 短期: {n2} | 进化: {n3}
```
