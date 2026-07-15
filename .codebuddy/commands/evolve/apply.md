---
description: "审阅并应用进化改进建议。读取 pending 状态的进化记录，Owner 决策后将改进方案写入 Rules / Agent 定义 / Phase SOP。"
---

# /evolve:apply — 审阅并应用进化建议

加载 `evolve` Skill（`.codebuddy/skills/evolve/SKILL.md`），执行 **Procedure D.2: evolve:apply**。

## 参数

```
/evolve:apply {EVOL-ID}           # 审阅指定记录
/evolve:apply                     # 交互式选择待审阅记录
```

## 执行流程

```
Step 1: 定位进化记录
    - 有 EVOL-ID → 读取 docs/evolve-log/pending/{EVOL-ID}.md
    - 无参数 → 列出所有 pending/ 记录供选择

Step 2: 展示完整四章式报告

Step 3: 对每条改进建议，Owner 选择:
    ✅ 应用 — 写入目标文件
    ✏️ 修改后应用 — 调整内容后写入
    ⏸️ 暂缓 — 移到 deferred/
    ❌ 拒绝 — 移到 rejected/（附带原因）
    🔀 全部应用 — 一次性应用所有建议

Step 4: 执行写入（读取目标文件 → 追加规则 → 保存）

Step 5: 移动进化记录到 applied/（或 deferred/ / rejected/）

Step 6: 同步记忆系统 + 追加 daily 日志
```

## 约束

1. **只处理 pending/ 目录下的记录**: 不可直接应用 deferred/ 或 rejected/ 的记录
2. **写入必须标注来源**: 追加规则时必须包含 `> 来源: {EVOL-ID}` 标注
3. **不删除记录**: 状态变更通过移动目录实现，原始记录永久保留
