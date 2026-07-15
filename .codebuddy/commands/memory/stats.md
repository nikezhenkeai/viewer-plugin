---
description: "显示 AI 记忆系统的统计信息和健康状态。"
---

请按照以下流程输出记忆系统统计信息：

**Step 1**: 读取 `.codebuddy/memory/index.json`。

**Step 2**: 统计以下指标：
- 各类型记忆数量（长期/短期/进化）
- 各优先级的数量分布（high/medium/low）
- 各 subType 的数量分布
- 最近更新时间
- 即将过期的记忆数量（7 天内）
- 已过期但未清理的记忆数量

**Step 3**: 按以下格式输出：

```
## 📊 记忆系统统计

### 总览
| 指标 | 值 |
|------|-----|
| 总记忆数 | {total} |
| 长期记忆 | {longTerm} |
| 短期记忆 | {shortTerm} |
| 进化记忆 | {evolve} |

### 优先级分布
| 优先级 | 数量 |
|--------|------|
| ⭐ high | {high} |
| medium | {medium} |
| low | {low} |

### 健康状态
| 检查项 | 状态 |
|--------|------|
| 最近更新 | {lastUpdated} |
| 即将过期（7天内） | {expiringSoon} 条 |
| 已过期未清理 | {expired} 条 |
| 建议操作 | {如有过期记忆，建议执行 /memory:cleanup} |
```
