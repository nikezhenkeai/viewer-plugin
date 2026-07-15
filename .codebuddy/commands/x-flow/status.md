---
description: "查看所有活跃工作流的状态，包括当前阶段、进度和搜索预算使用情况。"
---

读取 `docs/x-flow/active/` 下所有子目录中的 `state.json`，生成汇总表格：

```markdown
## 📊 x-flow 工作流状态

| 需求 ID | 标题 | 当前阶段 | 阶段状态 | 搜索预算使用 | 最后更新 |
|---------|------|---------|---------|------------|---------|
| {reqId} | {title} | {currentPhase} | {phaseStatus} | {used}/{limit} | {updatedAt} |
```

如果 `docs/x-flow/active/` 目录不存在或为空，提示：

```
📭 当前没有活跃的工作流。使用 `/x-flow:run` 启动新的工作流。
```
