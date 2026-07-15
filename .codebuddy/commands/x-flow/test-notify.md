---
description: "一键测试企微通知系统。模拟发送 6 种事件类型的通知到企微群，验证端到端可用性。支持全部测试或单事件测试。"
argument-hint: "[事件类型: halt|phase_complete|defect_rollback|pipeline_complete|pipeline_cancelled|error]"
---

# /x-flow:test-notify — 企微通知系统测试

## 参数解析

```
validEvents = ["halt", "phase_complete", "defect_rollback", "pipeline_complete", "pipeline_cancelled", "error"]

IF $1 存在:
    IF $1 IN validEvents:
        testEvents = [$1]
    ELSE:
        → 提示: "无效事件类型: {$1}。可选值: halt, phase_complete, defect_rollback, pipeline_complete, pipeline_cancelled, error"
        → 终止
ELSE:
    testEvents = validEvents  // 全部 6 种
```

## 执行流程

### Step 1: 配置健康检查

```
configPath = ".codebuddy/config/notify-config.json"

IF configPath 不存在:
    → 提示: "❌ 未找到通知配置文件。请先执行 `/x-flow:notify {webhook_url}` 配置企微通知。"
    → 终止

config = 读取并解析 configPath

IF config.wecom.enabled != true:
    → 提示: "❌ 通知已关闭（enabled=false）。请执行 `/x-flow:notify --on` 开启。"
    → 终止

IF config.wecom.webhookUrl 为空:
    → 提示: "❌ Webhook URL 为空。请执行 `/x-flow:notify {webhook_url}` 配置。"
    → 终止

→ 展示: "✅ 配置检查通过（Webhook: {URL前4位key}***, enabled=true）"
```

### Step 2: 逐一模拟发送

```
currentTime = 当前 ISO 8601 时间
results = []

FOR EACH eventType IN testEvents:

    // 2.1 检查订阅状态
    IF eventType NOT IN config.wecom.events:
        results.append({ event: eventType, subscribed: false, result: "⏭️ 未订阅", detail: "未在 events 列表中" })
        CONTINUE

    // 2.2 构造模拟消息（按事件类型）
    message = 按下方「消息模板」构造

    // 2.3 发送
    执行 curl:
    curl -s -m 10 -X POST '{config.wecom.webhookUrl}' \
      -H 'Content-Type: application/json' \
      -d '{"msgtype":"markdown","markdown":{"content":"{message}"}}'

    // 2.4 记录结果
    IF curl 返回 errcode == 0:
        results.append({ event: eventType, subscribed: true, result: "✅ 成功", detail: "errcode=0" })
    ELSE:
        results.append({ event: eventType, subscribed: true, result: "❌ 失败", detail: "{错误信息}" })
```

### Step 3: 汇总展示

```markdown
## 🧪 通知系统测试报告

### 配置状态
- Webhook: `{URL 前4位 key}***`
- 状态: ✅ 已启用
- 订阅事件: {config.wecom.events 列表}

### 测试结果

| # | 事件类型 | 订阅状态 | 发送结果 | 说明 |
|---|---------|---------|---------|------|
| 1 | {event} | {subscribed} | {result} | {detail} |
| ... | ... | ... | ... | ... |

**总计**: {成功数}/{总数} 成功 | {失败数}/{总数} 失败 | {未订阅数}/{总数} 未订阅

{如全部成功: "✅ 通知系统端到端验证通过！企微群应已收到 {N} 条带 [测试消息] 标记的通知。"}
{如有失败: "⚠️ 部分事件发送失败，请检查 Webhook 配置或网络连通性。"}
```

---

## 6 种事件的测试消息模板

> 所有测试消息的标题行后追加 `[测试消息]` 标记，与真实通知区分。

### 1. `halt` — HALT 阻断通知

```markdown
## 🛑 流水线等待决策 [测试消息]\n\n**需求**: TEST-通知系统测试\n**当前阶段**: INIT_ARCHIVE_SCAN (Phase 02/15)\n**Agent**: 01-init-agent（需求初始化专员）\n\n### 产物就绪\n- `01_init_prd.md`\n- `state.json`\n\n### ⏳ 等待您的决策\n> 这是一条测试消息，用于验证 halt 事件通知。
```

### 2. `phase_complete` — 阶段完成通知

```markdown
## ✅ 阶段完成 [测试消息]\n\n**需求**: TEST-通知系统测试\n**完成阶段**: INIT (Phase 01-02)\n**Agent**: 01-init-agent（需求初始化专员）\n\n### 产出摘要\n- PRD 副本已就位\n- 状态文件已初始化\n\n下一阶段: CLARIFY_ANALYZE → 自动继续执行
```

### 3. `defect_rollback` — 缺陷回退通知

```markdown
## 🔴 缺陷回退 [测试消息]\n\n**需求**: TEST-通知系统测试\n**触发阶段**: TEST_VERDICT (Phase 14)\n\n### 缺陷详情\n- **级别**: 🔴 阻断级\n- **数量**: 2 个缺陷\n- **回退目标**: Phase 10\n\n### 缺陷列表\n1. `DEF-TEST-001`: 测试缺陷示例 1\n2. `DEF-TEST-002`: 测试缺陷示例 2\n\n已自动回退到编码阶段进行修复。
```

### 4. `pipeline_complete` — 流水线完成通知

```markdown
## 🎉 流水线完成 [测试消息]\n\n**需求**: TEST-通知系统测试\n**总耗时**: 2h30m\n\n### 交付摘要\n- 新增文件: 3 个\n- 修改文件: 5 个\n- 测试通过: 12/12\n- 进化经验: 2 条\n\n### 归档位置\n`docs/x-flow/completed/TEST-通知系统测试/`\n\n所有产物已归档，Rules 已更新。
```

### 5. `pipeline_cancelled` — 需求取消通知

```markdown
## ⚪ 需求已取消 [测试消息]\n\n**需求**: TEST-通知系统测试\n**取消方式**: 软清理\n**取消时间**: {当前时间}\n\n产物已移入 cancelled/ 目录
```

### 6. `error` — 异常通知

```markdown
## ⚠️ 流水线异常 [测试消息]\n\n**需求**: TEST-通知系统测试\n**异常阶段**: IMPL_CODE (Phase 10)\n\n### 异常信息\n- **类型**: 编译失败\n- **详情**: 这是一条测试异常消息，用于验证异常通知模板。\n\n需要您回到 IDE 排查处理。
```

---

## 约束

1. **非阻塞**: 单条发送失败不影响后续事件测试
2. **标记区分**: 每条消息必须包含 `[测试消息]` 标记
3. **配置安全**: Webhook URL 只从 `notify-config.json` 读取
4. **超时控制**: curl 设置 `-m 10` 避免长时间阻塞
5. **消息长度**: 每条消息不超过 4096 字节
