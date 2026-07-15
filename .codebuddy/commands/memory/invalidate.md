---
description: "使指定记忆失效并从索引中移除。"
argument-hint: "[记忆ID，如 LT-001]"
---

请按照以下流程使记忆失效：

用户输入: `/memory:invalidate $1`

**Step 1**: 读取 `.codebuddy/memory/index.json`，查找 ID 为 `$1` 的条目。

**Step 2**: 如果未找到，提示 "未找到 ID 为 {$1} 的记忆。使用 `/memory:list` 查看所有记忆。"

**Step 3**: 找到后，确认操作：
```
即将删除记忆:
- ID: {id}
- 摘要: {summary}
- 类型: {type}/{subType}
```

**Step 4**: 从 `index.json` 中移除该条目。

**Step 5**: 从对应记忆文件中删除该条目（通过 anchor `{#ID}` 定位段落，删除从 `## {ID}` 到下一个 `---` 分隔符之间的内容）。

**Step 6**: 更新 `index.json` 的 `stats` 统计数字。

**Step 7**: 输出确认：
```
✅ 记忆已失效
- ID: {id}
- 摘要: {summary}
- 已从索引和存储中移除
```
