---
description: "按关键词检索 AI 记忆系统中的相关记忆，支持长期/短期/进化记忆的按需检索。"
argument-hint: "[关键词...]"
---

请按照以下流程检索记忆：

1. 读取 `.codebuddy/memory/index.json` 文件
2. 从用户提供的关键词 `$ARGUMENTS` 中提取搜索词
3. 用关键词匹配 `entries[].keywords`（模糊匹配，不区分大小写）
4. 对匹配结果计算相关性分数：
   - Score = 匹配关键词数 × priority_weight + recency_bonus
   - priority_weight: high=3, medium=2, low=1
   - recency_bonus: 7天内=2, 30天内=1, 其他=0
5. 过滤 Score >= 3 的条目，按 Score 降序取前 5 条
6. 对短期记忆检查有效性（TTL 过期、绑定文件是否存在）
7. 只读取命中条目的对应文件片段（通过 anchor 定位到具体段落）
8. 按以下格式输出结果：

```
## 🔍 记忆检索结果

检索关键词: `{keywords}`
命中 {N} 条记忆（按相关性排序）：

### 1. [{ID}] {summary} ⭐{priority}
- 类型: {type}/{subType}
- 相关度: {score}
- 创建时间: {createdAt}
> {记忆详细内容}
```

如果没有命中任何记忆，提示用户可以使用 `/memory:save` 保存新记忆。
