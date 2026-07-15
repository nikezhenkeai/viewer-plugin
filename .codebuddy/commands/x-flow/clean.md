---
description: "清理/删除活跃需求工作流。当需求被取消或不再需要时，清理该需求的全部阶段产物、回滚代码变更、清除相关记忆条目。支持两种模式：完全清理（删除一切）和软清理（仅归档标记为 CANCELLED，保留产物供参考）。"
argument-hint: "<REQ-ID> [--soft | --hard]"
---

# x-flow:clean — 需求清理/删除指令

> **当需求被取消、暂停或不再需要时，使用本指令清理工作空间。**
> 确保代码库、产物目录和记忆系统恢复到需求开始前的干净状态。

## 🎯 核心原则

1. **安全第一**: 清理前必须向用户确认，展示将要清理的内容清单
2. **可追溯**: 即使是完全清理，也会在日志中记录清理行为
3. **代码回滚需谨慎**: 代码变更的回滚需要用户逐项确认，避免误删手动修改

---

## Step 1: 解析参数并定位需求

收到用户的 `/x-flow:clean` 指令后，解析参数 `$ARGUMENTS`：

### 判断逻辑

```
用户输入 = /x-flow:clean $ARGUMENTS

IF $ARGUMENTS 为空:
    → 扫描 docs/x-flow/active/ 目录，列出所有活跃需求供用户选择

ELIF $ARGUMENTS 包含 REQ-ID:
    → 定位 docs/x-flow/active/{REQ-ID}/state.json
    → 如果不存在，提示错误并列出可用的活跃需求
```

### 模式选择

| 模式 | 参数 | 说明 |
|------|------|------|
| **硬清理**（默认） | `--hard` 或无标志 | 删除产物目录 + 回滚代码 + 清除记忆 + 删除 PRD |
| **软清理** | `--soft` | 将需求移入 `docs/x-flow/cancelled/` 目录，标记为 CANCELLED，不回滚代码 |

### 无参数时的交互

```markdown
## 🧹 x-flow 需求清理

### 活跃需求列表
| # | 需求 ID | 标题 | 当前阶段 | 最后更新 |
|---|---------|------|---------|---------|
| 1 | {reqId} | {title} | {currentPhase} | {updatedAt} |

---
请选择要清理的需求（输入编号），或输入 `Q` 取消：
```

---

## Step 2: 收集清理范围

定位到目标需求后，读取 `state.json` 和相关产物，生成清理范围报告：

### 2.1 读取 state.json

```
state = readFile("docs/x-flow/active/{REQ-ID}/state.json")
```

### 2.2 读取变更文件清单

```
IF 文件存在 "docs/x-flow/active/{REQ-ID}/07_impl_changed-files.md":
    changedFiles = 解析变更文件清单（提取 ADD/MODIFY 文件列表）
ELSE:
    changedFiles = []（需求尚未进入 IMPLEMENT 阶段，无代码变更）
```

### 2.3 检索相关记忆

```
IF 文件存在 ".codebuddy/memory/index.json":
    index = readFile(".codebuddy/memory/index.json")
    relatedMemories = index.entries.filter(entry =>
        entry.keywords 与 state.metadata.keywords 有交集
        OR entry.source 包含 REQ-ID
    )
ELSE:
    relatedMemories = []
```

### 2.4 检查 PRD 源文件

```
prdSource = state.metadata.prdSource
IF prdSource 存在且文件存在:
    prdFile = prdSource
ELSE:
    prdFile = null
```

---

## Step 3: 展示清理计划并确认

向用户展示完整的清理计划，等待确认：

### 展示格式

```markdown
## 🧹 需求清理计划: {REQ-ID}

> **需求标题**: {title}
> **当前阶段**: {currentPhase}
> **清理模式**: {硬清理 / 软清理}

### 📁 产物目录（将被{删除/移动}）
- `docs/x-flow/active/{REQ-ID}/` — 共 {N} 个文件
  {列出所有产物文件}

### 💻 代码变更（将被回滚）
{仅硬清理模式显示}

| 操作 | 文件路径 | 回滚动作 |
|------|---------|---------|
| ADD | `{path}` | 🗑️ 删除文件 |
| MODIFY | `{path}` | ⚠️ 需要手动检查（可能包含其他修改） |

> ⚠️ **注意**: MODIFY 类型的文件可能包含非本需求的修改，建议使用 `git diff` 确认后手动回滚。

### 🧠 相关记忆（将被清除）
{如果有相关记忆}
| 记忆 ID | 类型 | 关键词 | 来源 |
|---------|------|--------|------|
| {id} | {type} | {keywords} | {source} |

{如果没有相关记忆}
> 无相关记忆条目。

### 📄 PRD 源文件
{如果存在}
- `{prdSource}` — 将被{删除/保留}

---

### ⚠️ 请确认清理操作

> 此操作**不可逆**（硬清理模式）。建议先执行 `git stash` 或 `git commit` 保存当前工作。

请选择：
1. **确认清理** — 执行上述所有清理操作
2. **仅清理产物** — 只删除 x-flow 产物目录，不回滚代码
3. **取消** — 放弃清理
```

---

## Step 4: 执行清理

根据用户确认的选项执行清理操作：

### 4.1 硬清理模式（--hard，默认）

按以下顺序执行：

```
Step 4.1.1: 记录清理日志
    → 追加到 .codebuddy/memory/daily/{YYYY-MM-DD}.md:
      "## {HH:MM} 需求清理: {REQ-ID}
       - 原因: 需求取消
       - 阶段: {currentPhase}
       - 清理模式: 硬清理
       - 变更文件数: {N}"

Step 4.1.2: 回滚代码变更（如果用户确认）
    FOR each file in changedFiles:
        IF 操作 == "ADD":
            → 使用终端命令删除文件: rm {filePath}
        ELIF 操作 == "MODIFY":
            → 提示用户手动检查，或使用 git checkout -- {filePath} 回滚
    
    → 清理可能产生的空目录

Step 4.1.3: 清除相关记忆
    FOR each memory in relatedMemories:
        → 从 index.json 中移除该条目
        → 如果对应的记忆文件中只有该条目，删除文件
        → 如果记忆文件中有多个条目，仅移除相关段落

Step 4.1.4: 删除产物目录
    → 使用终端命令: rm -rf docs/x-flow/active/{REQ-ID}/

Step 4.1.5: 处理 PRD 源文件
    IF prdSource 存在且在 docs/prd/ 下:
        → 删除 PRD 文件
    ELIF prdSource 在 active/{REQ-ID}/ 下:
        → 已在 Step 4.1.4 中删除，无需额外操作

Step 4.1.6: 更新 state.json（清理前的最终状态快照）
    → 此步骤在 Step 4.1.4 之前执行（如果需要保留审计记录）
    → 或者直接跳过（目录已删除）
```

### 4.2 软清理模式（--soft）

```
Step 4.2.1: 更新 state.json
    → state.currentPhase = "CANCELLED"
    → state.cancelledAt = 当前时间
    → state.cancelReason = 用户提供的原因（如有）

Step 4.2.2: 移动产物目录
    → mkdir -p docs/x-flow/cancelled/
    → mv docs/x-flow/active/{REQ-ID}/ docs/x-flow/cancelled/{REQ-ID}/

Step 4.2.3: 记录清理日志
    → 追加到 .codebuddy/memory/daily/{YYYY-MM-DD}.md

Step 4.2.4: 不回滚代码，不清除记忆
    → 代码变更保留在工作空间中
    → 记忆条目保留（可能对未来需求有参考价值）
```

### 4.3 仅清理产物模式（用户在 Step 3 选择选项 2）

```
Step 4.3.1: 记录清理日志
Step 4.3.2: 删除产物目录: rm -rf docs/x-flow/active/{REQ-ID}/
Step 4.3.3: 不回滚代码，不清除记忆
```

---

## Step 5: 清理完成报告

```markdown
## ✅ 需求清理完成: {REQ-ID}

| 清理项 | 状态 |
|--------|------|
| 产物目录 | ✅ 已{删除/移动到 cancelled/} |
| 代码变更（ADD） | ✅ 已删除 {N} 个文件 / ⏭️ 跳过 |
| 代码变更（MODIFY） | ⚠️ {N} 个文件需手动检查 / ⏭️ 跳过 |
| 相关记忆 | ✅ 已清除 {N} 条 / ⏭️ 跳过 |
| PRD 源文件 | ✅ 已删除 / ⏭️ 保留 |
| 清理日志 | ✅ 已记录 |

{如果有 MODIFY 文件需要手动处理}
### ⚠️ 待手动处理

以下文件包含本需求的修改，但可能混合了其他修改，建议手动检查：

| 文件 | 建议操作 |
|------|---------|
| `{path}` | `git diff {path}` 查看差异后决定 |

> 💡 提示: 可以使用 `git stash` 暂存当前修改，或 `git checkout -- {file}` 回滚单个文件。
```

---

## Step 6: 企微通知 — 需求取消（v4.3 新增）

清理完成后，发送 `pipeline_cancelled` 事件通知：

```
configPath = ".codebuddy/config/notify-config.json"

IF configPath 不存在 OR config.wecom.enabled != true OR "pipeline_cancelled" NOT IN config.wecom.events:
    → 静默跳过

// 构造 pipeline_cancelled 消息
message = "## ⚪ 需求已取消\n\n**需求**: {REQ-ID}\n**取消方式**: {cleanMode}\n**取消时间**: {timestamp}\n\n{清理结果摘要}"

// 发送
curl -s -m 10 -X POST '{config.wecom.webhookUrl}' \
  -H 'Content-Type: application/json' \
  -d '{"msgtype":"markdown","markdown":{"content":"{message}"}}'

IF 发送失败:
    → 记录到 .codebuddy/memory/daily/{YYYY-MM-DD}.md
    → 不影响清理结果
```

---

## 🚨 安全约束

1. **禁止静默删除**: 任何删除操作前必须向用户展示清理计划并获得确认
2. **MODIFY 文件不自动回滚**: 只有 ADD 类型的文件可以安全删除，MODIFY 类型必须提示用户手动处理
3. **记忆清理需精准**: 只清除与当前 REQ-ID 直接相关的记忆条目，不误删其他需求的记忆
4. **日志必须保留**: 即使是硬清理，也必须在 daily log 中记录清理行为（审计追溯）
5. **Git 友好**: 建议用户在清理前先 commit 或 stash，清理后可通过 git 恢复
