# 通知调度模块 — notify-dispatch

> **版本**: v1.1 | **关联文件**: `SKILL.md`（模块清单）、`skills/wecom-notify/SKILL.md`（Skill 定义）、各 HALT Phase 文件
>
> **v1.1 变更**: 修复通知调用位置 — 从"展示摘要之后"改为"展示摘要之前"，确保 HALT 阻断前通知已发出
>
> **加载时机**: 所有 HALT 阶段（Phase 02/05/08/11/14）、缺陷回退（Phase 14）、流水线完成（Phase 15）、异常场景

---

## 🎯 职责

将 `wecom-notify` Skill 的通知能力嵌入到编排器的 Phase 执行流程中。本模块提供**可执行的通知调度步骤**，Phase 规则文件通过引用本模块的步骤来触发通知。

**核心原则**:
- **可执行**: 不是伪代码描述，而是 AI 可直接按步骤执行的操作指令
- **非阻塞**: 通知失败不影响流水线，所有步骤包裹在静默容错中
- **按需加载**: 仅在需要通知的 Phase 加载本模块

---

## 📋 通知调度步骤（dispatchNotify）

> **以下步骤由 Phase 规则在指定位置直接执行**（不是函数调用，而是内联步骤）。

### Step N: 企微通知（在 Phase 执行清单中作为具体步骤编号引用）

```
// ═══ 通知调度 — 读取配置 ═══
configPath = ".codebuddy/config/notify-config.json"

IF configPath 不存在:
    → 跳过通知（未配置）
    → 继续后续步骤

config = 读取并解析 configPath

IF config.wecom.enabled != true:
    → 跳过通知（已关闭）
    → 继续后续步骤

IF config.wecom.webhookUrl 为空:
    → 跳过通知（无 Webhook 地址）
    → 继续后续步骤

// ═══ 通知调度 — 事件过滤 ═══
IF "{eventType}" NOT IN config.wecom.events:
    → 跳过通知（未订阅此事件）
    → 继续后续步骤

// ═══ 通知调度 — 构造消息 ═══
message = 按下方「消息模板」章节构造 Markdown 消息

// ═══ 通知调度 — 发送 ═══
执行 curl 命令:

curl -s -m 10 -X POST '{config.wecom.webhookUrl}' \
  -H 'Content-Type: application/json' \
  -d '{"msgtype":"markdown","markdown":{"content":"{message}"}}'

// ═══ 通知调度 — 结果处理 ═══
IF curl 返回 errcode != 0 或命令执行失败:
    → 追加到 .codebuddy/memory/daily/{YYYY-MM-DD}.md:
      "⚠️ 企微通知发送失败: event={eventType}, error={错误信息}"
    → 不中断流水线，继续后续步骤

IF curl 返回 errcode == 0:
    → 通知发送成功，继续后续步骤
```

### 消息体转义规则

构造 curl -d 的 JSON 字符串时，**必须**对消息内容进行转义：
- `"` → `\"`
- 换行 → `\n`
- 反斜杠 → `\\`
- 消息总长度不超过 4096 字节，超过时截断 summary 部分

---

## 📨 6 种事件的消息模板

### 1. `halt` — HALT 阻断通知

**触发位置**: Phase 02/05/08/11/14 展示完成摘要**之前**（确保 HALT 阻断前通知已发出）

```markdown
## 🛑 流水线等待决策

**需求**: {state.reqId}
**当前阶段**: {phaseName} (Phase {phaseNumber}/15)
**Agent**: {agentName}（{agentRole}）

### 产物就绪
{列出本阶段产物文件路径，每行一个 "- `文件路径`"}

### ⏳ 等待您的决策
> 1. **采纳** (ACCEPT) — 进入下一阶段
> 2. **修正** (MODIFY) — 补充修改意见
> 3. **跳过** (SKIP) — 跳过当前阶段

请回到 IDE 输入 `/x-flow:resume` 继续。
```

**eventType**: `halt`

---

### 2. `phase_complete` — 阶段完成通知

**触发位置**: Agent 组内非 HALT 阶段完成时（如 Phase 01/03/04/06/07/09/10/12/13）

> ⚠️ 注意：Agent 组内部阶段流转通常不发送通知（避免消息轰炸）。仅在以下场景发送：
> - Agent 组切换（从一个 Agent 切换到另一个 Agent）
> - Phase 15 流水线完成（使用 `pipeline_complete` 事件）

```markdown
## ✅ 阶段完成

**需求**: {state.reqId}
**完成阶段**: {agentGroupName} (Phase {phaseRange})
**Agent**: {agentName}（{agentRole}）

### 产出摘要
{关键产出信息，2-3 行}

下一阶段: {nextPhaseName} → 自动继续执行
```

**eventType**: `phase_complete`

---

### 3. `defect_rollback` — 缺陷回退通知

**触发位置**: Phase 14 缺陷判定触发自动回退**时**

```markdown
## 🔴 缺陷回退

**需求**: {state.reqId}
**触发阶段**: TEST_VERDICT (Phase 14)

### 缺陷详情
- **级别**: {severity}
- **数量**: {defectCount} 个缺陷
- **回退目标**: Phase {targetPhase}

### 缺陷列表
{逐条列出缺陷: "1. `缺陷ID`: 描述"}

已自动回退到编码阶段进行修复。
```

**eventType**: `defect_rollback`

---

### 4. `pipeline_complete` — 流水线完成通知

**触发位置**: Phase 15 归档完成**后**

```markdown
## 🎉 流水线完成

**需求**: {state.reqId}
**总耗时**: {duration}

### 交付摘要
- 新增文件: {newFiles} 个
- 修改文件: {modifiedFiles} 个
- 测试通过: {testsPassed}/{testsTotal}
- 进化经验: {evolutionCount} 条

### 归档位置
`docs/x-flow/completed/{reqId}/`

所有产物已归档，Rules 已更新。
```

**eventType**: `pipeline_complete`

---

### 5. `pipeline_cancelled` — 需求取消通知

**触发位置**: `/x-flow:clean` 执行完成后

```markdown
## ⚪ 需求已取消

**需求**: {reqId}
**取消方式**: {cleanMode}（硬清理/软清理）
**取消时间**: {timestamp}

{如为软清理: 产物已移入 cancelled/ 目录}
{如为硬清理: 产物已删除，代码已回滚}
```

**eventType**: `pipeline_cancelled`

---

### 6. `error` — 异常通知

**触发位置**: 流水线执行中遇到异常（编译失败/服务不可达等）

```markdown
## ⚠️ 流水线异常

**需求**: {state.reqId}
**异常阶段**: {phaseName} (Phase {phaseNumber})

### 异常信息
- **类型**: {errorType}
- **详情**: {errorDetail}

需要您回到 IDE 排查处理。
输入 `/x-flow:resume` 可在修复后继续。
```

**eventType**: `error`

---

## 🔗 Phase 集成指引

### 各 Phase 通知调用位置

| Phase | 事件类型 | 调用位置 | 说明 |
|-------|---------|---------|------|
| 02 INIT_ARCHIVE_SCAN | `halt` | 展示完成摘要**之前**（确保 HALT 阻断前通知已发出）| INIT 组完成 |
| 05 CLARIFY_REFINE | `halt` | 展示产物摘要**之前**（确保 HALT 阻断前通知已发出）| CLARIFY 组完成 |
| 08 DESIGN_TASK_SPLIT | `halt` | 展示产物摘要**之前**（确保 HALT 阻断前通知已发出）| DESIGN 组完成 |
| 11 IMPL_SELF_CHECK | `halt` | 展示阶段完成摘要**之前**（确保 HALT 阻断前通知已发出）| IMPLEMENT 组完成 |
| 14 TEST_VERDICT | `halt` | 展示产物摘要**之前**（确保 HALT 阻断前通知已发出）| TEST 组完成 |
| 14 TEST_VERDICT | `defect_rollback` | 判定有 🔴 阻断缺陷并执行回退**时** | 缺陷回退 |
| 15 ARCHIVE_COMPLETE | `pipeline_complete` | Step 9 展示完成信息**之后** | 流水线完成 |

### Phase 文件中的通知步骤写法

在 Phase 的执行清单中，通知步骤应写为：

```markdown
N. **企微通知**（加载 `modules/notify-dispatch.md`）
   - 事件类型: `{eventType}`
   - 读取 `.codebuddy/config/notify-config.json`
   - 如未配置或未启用 → 静默跳过
   - 如已配置 → 按 notify-dispatch 模块的消息模板构造消息
   - 执行 `curl -s -m 10 -X POST '{webhookUrl}' -H 'Content-Type: application/json' -d '{消息体}'`
   - 发送失败 → 记录到 daily 日志，不中断流水线
```

---

## ⚠️ 约束

1. **非阻塞**: 通知步骤中的任何错误（配置文件不存在/curl 失败/返回错误码）都不得中断流水线
2. **静默降级**: 配置不存在、enabled=false、事件未订阅时直接跳过，不输出任何警告
3. **密度控制**: 同一 reqId 的同一事件类型在 30 秒内不重复发送
4. **消息截断**: 超过 4096 字节时截断 summary/产物列表部分，保留标题和关键信息
5. **URL 安全**: Webhook URL 只从 `notify-config.json` 读取，不在模块中硬编码
6. **日志记录**: 发送失败时追加到 `.codebuddy/memory/daily/{YYYY-MM-DD}.md`
7. **Agent 组内部不通知**: 非 HALT 的 Agent 组内部阶段流转（如 Phase 03→04→05 中的 03→04）不发送通知，避免消息轰炸
