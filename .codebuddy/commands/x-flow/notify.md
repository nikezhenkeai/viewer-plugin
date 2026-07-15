---
description: "管理企微机器人通知配置。设置/查看/开关/测试 Webhook，控制流水线关键节点的企微群消息推送。"
---

# /x-flow:notify — 企微通知配置管理

## 参数解析

```
IF 参数为企微 Webhook URL（包含 qyapi.weixin.qq.com）:
    → 设置模式: 保存配置 + 发送测试消息

ELIF 参数 == "--off":
    → 关闭通知（enabled=false，保留配置）

ELIF 参数 == "--on":
    → 开启通知（enabled=true）

ELIF 参数 == "--test":
    → 发送测试消息验证 Webhook 可用性

ELIF 参数以 "--events" 开头:
    → 更新事件订阅列表（逗号分隔）
    → 可选事件: halt, phase_complete, defect_rollback, pipeline_complete, pipeline_cancelled, error

ELIF 参数为空:
    → 查看模式: 展示当前配置状态
```

## 配置文件

路径: `.codebuddy/config/notify-config.json`

如果目录不存在，自动创建 `.codebuddy/config/`。

## 设置模式

### Step 1: URL 校验

```
URL 必须满足:
- 以 https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key= 开头
- key 参数为 UUID 格式（36 位，含连字符）

校验失败 → 提示正确格式并终止
```

### Step 2: 获取 git 用户名

```bash
git config user.name
```

### Step 3: 写入配置

```json
{
  "wecom": {
    "webhookUrl": "{用户提供的 URL}",
    "enabled": true,
    "events": ["halt", "phase_complete", "defect_rollback", "pipeline_complete", "pipeline_cancelled", "error"],
    "configuredAt": "{ISO 8601 时间}",
    "configuredBy": "{git 用户名}"
  }
}
```

### Step 4: 发送测试消息

使用 curl 发送测试消息（调用 wecom-notify Skill 的测试模板）：

```bash
curl -s -X POST '{webhookUrl}' \
  -H 'Content-Type: application/json' \
  -d '{"msgtype":"markdown","markdown":{"content":"## 🔔 飞轮通知测试\n\n**来源**: x-smart-workflow\n**时间**: {当前时间}\n**状态**: ✅ 通知功能正常\n\n> 这是一条测试消息，确认企微 Webhook 连通性。\n> 如果您看到此消息，说明 `/x-flow:notify` 配置成功！"}}'
```

检查返回值：
- `{"errcode":0,"errmsg":"ok"}` → 成功
- 其他 → 提示错误信息

### Step 5: 反馈

```markdown
✅ 企微通知已配置

| 项目 | 值 |
|------|-----|
| Webhook | `{URL 脱敏显示，只显示 key 前4位}***` |
| 状态 | 已启用 |
| 订阅事件 | {事件列表} |

📤 测试消息发送{成功/失败}！{失败时附带错误信息}
```

## 查看模式

读取 `.codebuddy/config/notify-config.json`：

- 文件存在 → 展示配置表格（URL 脱敏）
- 文件不存在 → 提示未配置

```markdown
📋 当前通知配置

| 项目 | 值 |
|------|-----|
| Webhook | `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxxx***` |
| 状态 | ✅ 已启用 / ❌ 已关闭 |
| 订阅事件 | {事件列表} |
| 配置时间 | {configuredAt} |
| 配置人 | {configuredBy} |
```

## 开关模式

- `--off`: 读取配置 → 设置 `enabled=false` → 保存 → 反馈 "已关闭，配置已保留"
- `--on`: 读取配置 → 设置 `enabled=true` → 保存 → 反馈 "已开启"
- 配置不存在时提示先设置 Webhook URL

## 事件订阅模式

```
/x-flow:notify --events halt,error,defect_rollback
```

校验每个事件名是否在允许列表中，更新 `events` 字段。

## 约束

1. **URL 脱敏**: 展示时 Webhook key 只显示前 4 位 + `***`，防止泄露
2. **配置文件安全**: `notify-config.json` 位于 `.codebuddy/config/`，不应提交到公开仓库
3. **不阻断流水线**: 通知配置的任何问题都不影响工作流正常运行
