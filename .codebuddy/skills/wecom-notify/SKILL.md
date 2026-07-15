---
name: wecom-notify
description: >
  企微群机器人通知 Skill。封装企业微信 Webhook 调用逻辑，
  在流水线关键节点（HALT/阶段完成/缺陷回退/异常等）推送 Markdown 格式的群消息。
  由 x-smart-workflow 编排器在关键节点自动调用，未配置 Webhook 时静默跳过。
---

# wecom-notify — 企微群机器人通知 Skill

> **版本**: v1.0 | **状态**: 完整实现

---

## 🎯 职责

封装企业微信群机器人 Webhook 的调用逻辑，为飞轮编排器提供统一的通知发送接口。

**核心原则**:
- **非阻塞**: 通知发送失败绝不中断流水线
- **静默降级**: 未配置/已关闭时零开销跳过
- **按需通知**: 只在关键节点发送，避免消息轰炸

---

## 🔌 调用方式

本 Skill **不由用户直接调用**，由编排器（x-smart-workflow）在关键节点自动调用。

```
编排器 → notifyWecom(event) → wecom-notify Skill → 企微群
```

---

## 📋 核心函数: notifyWecom(event)

### 执行流程

```
function notifyWecom(event):

    // ═══ Step 1: 读取配置 ═══
    configPath = ".codebuddy/config/notify-config.json"
    
    IF configPath 不存在:
        return  // 静默跳过，未配置通知
    
    config = JSON.parse(readFile(configPath))
    
    IF config.wecom.enabled == false:
        return  // 静默跳过，通知已关闭
    
    IF config.wecom.webhookUrl 为空:
        return  // 静默跳过，无 Webhook 地址

    // ═══ Step 2: 事件订阅过滤 ═══
    IF event.type NOT IN config.wecom.events:
        return  // 未订阅此事件类型

    // ═══ Step 3: 格式化消息 ═══
    message = formatMessage(event)

    // ═══ Step 4: 发送 Webhook ═══
    response = curl -s -X POST config.wecom.webhookUrl \
        -H "Content-Type: application/json" \
        -d '{"msgtype":"markdown","markdown":{"content":"${message}"}}'

    // ═══ Step 5: 结果处理（静默） ═══
    IF response.errcode != 0:
        // 仅记录到 daily 日志，不中断流水线
        appendToDaily("⚠️ 企微通知发送失败: event=${event.type}, error=${response.errmsg}")
    
    // 无论成功失败，都正常返回
    return
```

---

## 📨 事件类型与消息模板

### 事件数据结构（编排器传入）

```json
{
  "type": "halt | phase_complete | defect_rollback | pipeline_complete | pipeline_cancelled | error",
  "reqId": "20260401-商品搜索接口",
  "title": "商品搜索接口",
  "phase": "CLARIFY_REFINE",
  "phaseNumber": "05",
  "agent": "02-clarify-agent",
  "agentRole": "需求分析师",
  "summary": {},
  "timestamp": "2026-04-01T14:30:00+08:00"
}
```

### 6 种消息模板

#### 1. `halt` — HALT 阻断通知（🟡 需要行动）

**触发时机**: 编排器到达 5 个 HALT 阻断点之一

```markdown
## 🛑 流水线等待决策

**需求**: {reqId}
**当前阶段**: {phase} (Phase {phaseNumber})
**Agent**: {agent}（{agentRole}）

### 产物就绪
{根据 summary.outputs 列出产物清单}

### ⏳ 等待您的决策
> 1. **采纳** (ACCEPT) — 进入下一阶段
> 2. **修正** (MODIFY) — 补充修改意见
> 3. **跳过** (SKIP) — 跳过当前阶段

请回到 IDE 输入 `/x-flow:resume` 继续。
```

#### 2. `phase_complete` — 阶段完成通知（🟢 信息）

**触发时机**: Agent 组全部阶段完成（非 HALT 的正常流转）

```markdown
## ✅ 阶段完成

**需求**: {reqId}
**完成阶段**: {agentGroup} (Phase {phaseRange})
**Agent**: {agent}（{agentRole}）

### 产出摘要
{根据 summary 列出关键产出信息}

下一阶段: {nextPhase} → 自动继续执行
```

#### 3. `defect_rollback` — 缺陷回退通知（🔴 警告）

**触发时机**: TEST_VERDICT 发现阻断级缺陷，触发自动回退

```markdown
## 🔴 缺陷回退

**需求**: {reqId}
**触发阶段**: TEST_VERDICT (Phase 14)

### 缺陷详情
- **级别**: {severity}
- **数量**: {defectCount} 个缺陷
- **回退目标**: {rollbackTarget}

### 缺陷列表
{逐条列出 summary.defects}

已自动回退到编码阶段进行修复。
```

#### 4. `pipeline_complete` — 流水线完成通知（🟢 信息）

**触发时机**: ARCHIVE_COMPLETE 完成，整条流水线结束

```markdown
## 🎉 流水线完成

**需求**: {reqId}
**总耗时**: {duration}

### 交付摘要
- 新增文件: {summary.newFiles} 个
- 修改文件: {summary.modifiedFiles} 个
- 测试通过: {summary.testsPassed}/{summary.testsTotal}
- 进化经验: {summary.evolutionCount} 条

### 归档位置
`docs/x-flow/completed/{reqId}/`

所有产物已归档，Rules 已更新。
```

#### 5. `pipeline_cancelled` — 需求取消通知（⚪ 信息）

**触发时机**: `/x-flow:clean` 执行完成

```markdown
## ⚪ 需求已取消

**需求**: {reqId}
**取消方式**: {summary.cleanMode}（硬清理/软清理）
**取消时间**: {timestamp}

{如为软清理: 产物已移入 cancelled/ 目录}
{如为硬清理: 产物已删除，代码已回滚}
```

#### 6. `error` — 异常通知（🔴 警告）

**触发时机**: 流水线执行过程中遇到异常（编译失败、服务不可达等）

```markdown
## ⚠️ 流水线异常

**需求**: {reqId}
**异常阶段**: {phase} (Phase {phaseNumber})

### 异常信息
- **类型**: {summary.errorType}
- **详情**: {summary.errorDetail}

需要您回到 IDE 排查处理。
输入 `/x-flow:resume` 可在修复后继续。
```

---

## 🔧 formatMessage(event) 实现

```
function formatMessage(event):
    SWITCH event.type:
        CASE "halt":
            // 构造 HALT 阻断模板
            outputs = event.summary.outputs ?? []
            outputList = outputs.map(f => "- `" + f + "`").join("\n")
            return HALT_TEMPLATE
                .replace("{reqId}", event.reqId)
                .replace("{phase}", event.phase)
                .replace("{phaseNumber}", event.phaseNumber)
                .replace("{agent}", event.agent)
                .replace("{agentRole}", event.agentRole)
                .replace("{outputList}", outputList)
        
        CASE "phase_complete":
            return PHASE_COMPLETE_TEMPLATE.fill(event)
        
        CASE "defect_rollback":
            defectList = event.summary.defects
                .map((d, i) => (i+1) + ". `" + d.id + "`: " + d.description)
                .join("\n")
            return DEFECT_ROLLBACK_TEMPLATE.fill(event, defectList)
        
        CASE "pipeline_complete":
            return PIPELINE_COMPLETE_TEMPLATE.fill(event)
        
        CASE "pipeline_cancelled":
            return PIPELINE_CANCELLED_TEMPLATE.fill(event)
        
        CASE "error":
            return ERROR_TEMPLATE.fill(event)
```

---

## 📡 Webhook 调用

### 发送方式

使用 `curl` 命令发送 HTTP POST 请求：

```bash
curl -s -X POST '{webhookUrl}' \
  -H 'Content-Type: application/json' \
  -d '{
    "msgtype": "markdown",
    "markdown": {
      "content": "{formatted_message}"
    }
  }'
```

### 注意事项

1. **消息长度限制**: 企微 Markdown 消息最大 4096 字节，超长时截断 summary 部分
2. **特殊字符转义**: 消息内容中的 `"` 需转义为 `\"`，换行使用 `\n`
3. **超时控制**: curl 设置 `-m 10`（10 秒超时），避免长时间阻塞
4. **静默处理**: 任何网络错误、HTTP 错误、业务错误都只记录日志不抛异常

### 完整 curl 命令

```bash
curl -s -m 10 -X POST '{webhookUrl}' \
  -H 'Content-Type: application/json' \
  -d '{"msgtype":"markdown","markdown":{"content":"{message}"}}'
```

---

## 🔗 编排器集成协议

### 编排器调用时机

x-smart-workflow 编排器在以下 5 个位置调用 `notifyWecom()`：

```
orchestrate(reqId):
    ...
    while currentPhase != "COMPLETED":
        result = agent.execute(...)

        // ✅ 位置 1: HALT 阻断点
        IF phase IN HALT_PHASES:
            notifyWecom({
                type: "halt",
                reqId, phase, phaseNumber, agent, agentRole,
                summary: { outputs: result.outputs }
            })
            decision = awaitDecision(...)

        // ✅ 位置 2: Agent 组切换（非 HALT 的阶段完成）
        ELIF isLastPhaseInAgentGroup(phase) AND phase NOT IN HALT_PHASES:
            notifyWecom({
                type: "phase_complete",
                reqId, phase, agent, agentRole,
                summary: result.summary
            })

        // ✅ 位置 3: 缺陷回退
        IF phase == "TEST_VERDICT" AND result.hasBlockingDefects:
            notifyWecom({
                type: "defect_rollback",
                reqId, phase: "TEST_VERDICT",
                summary: { defects: result.defects, severity: result.defectSeverity, rollbackTarget: ... }
            })

        // ✅ 位置 4: 异常
        IF result.error:
            notifyWecom({
                type: "error",
                reqId, phase,
                summary: { errorType: result.error.type, errorDetail: result.error.message }
            })

    // ✅ 位置 5: 流水线完成
    notifyWecom({
        type: "pipeline_complete",
        reqId,
        summary: { newFiles, modifiedFiles, testsPassed, testsTotal, evolutionCount, duration }
    })
```

### 关键约束

1. `notifyWecom()` 调用**必须包裹在 try-catch 中**（概念上），任何异常静默吞掉
2. 通知逻辑与编排逻辑**完全解耦**，编排器只传递事件数据
3. 每次调用前 Skill 自行检查配置，编排器无需预判通知是否启用

---

## ⚠️ 约束

1. **非阻塞**: 通知发送失败绝不影响流水线运行，只记录到 daily 日志
2. **静默降级**: 未配置 Webhook / enabled=false / 事件未订阅 → 直接 return
3. **不存储消息**: 不缓存未发送的消息，不做重试队列
4. **密度控制**: 同一 reqId 的同一事件类型在 30 秒内不重复发送
5. **URL 不硬编码**: Webhook URL 只从 `notify-config.json` 读取，不在 Skill 中硬编码
6. **消息截断**: 超过 4096 字节时截断 summary 部分，保留标题和关键信息
7. **日志记录**: 发送失败时追加到 `.codebuddy/memory/daily/{YYYY-MM-DD}.md`
