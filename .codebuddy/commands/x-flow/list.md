---
description: "列出所有活跃和已完成的需求工作流。"
---

扫描以下两个目录，生成需求列表：

1. **活跃需求**: 读取 `docs/x-flow/active/` 下所有子目录的 `state.json`
2. **已完成需求**: 读取 `docs/x-flow/completed/` 下所有子目录的 `11_archive_summary.md`

输出格式：

```markdown
## 📋 x-flow 需求列表

### 活跃需求 (docs/x-flow/active/)
| 需求 ID | 标题 | 阶段 | 状态 |
|---------|------|------|------|
| {reqId} | {title} | {currentPhase} | {phaseStatus} |

### 已完成需求 (docs/x-flow/completed/)
| 需求 ID | 标题 | 完成时间 | Keywords |
|---------|------|---------|---------|
| {reqId} | {title} | {completedAt} | {keywords} |
```

如果两个目录都不存在或为空，提示：

```
📭 还没有任何工作流记录。使用 `/x-flow:run` 启动第一个工作流。
```
