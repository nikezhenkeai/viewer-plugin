---
description: "查看进化日志。列出所有进化记录，按状态分组展示（pending/applied/deferred/rejected）。"
---

# /evolve:list — 查看进化日志

加载 `evolve` Skill（`.codebuddy/skills/evolve/SKILL.md`），执行 **Procedure D.1: evolve:list**。

## 参数

```
/evolve:list                      # 列出所有进化记录（按状态分组）
/evolve:list --pending            # 只看待审阅
/evolve:list --applied            # 只看已应用
/evolve:list --deferred           # 只看暂缓
/evolve:list --rejected           # 只看已拒绝
```

## 执行流程

```
Step 1: 扫描 docs/evolve-log/ 四个子目录
Step 2: 读取每个 .md 文件的 YAML front-matter
Step 3: 按状态分组展示

输出表格包含: EVOL-ID / 日期 / 类型 / 标题 / 优先级 / 责任 Agent / 状态
```

## 空状态

如果 `docs/evolve-log/` 不存在或为空，提示：

```
📭 暂无进化记录。使用 /evolve:bug {描述} 提交第一个 Bug 分析。
```
