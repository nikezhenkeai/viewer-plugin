# risks.json 风险管控

> **所属**: x-smart-workflow 模块
> **关联文件**: `SKILL.md`（全局约束第 7/14/15 条）、`phases/07-design-architect.md`、`references/risks-schema.json`
> **加载时机**: Phase 07 风险评估时、任何阶段发现风险时

---

## 数据结构（v2.5 升级）

```json
{
  "reqId": "20260326-商品批量导入",
  "risks": [
    {
      "id": "RISK-DA001",
      "phase": "DESIGN_ARCHITECT",
      "severity": "high",
      "probability": "possible",
      "category": "performance",
      "description": "EasyExcel 大文件内存占用可能超过 JVM 堆限制",
      "impact": "导入 10w+ 行 Excel 时可能 OOM，服务不可用",
      "mitigation": "采用流式读取模式（SAX），设置 JVM -Xmx 参数，分批处理",
      "strategy": "mitigate",
      "status": "mitigated",
      "needsUserDecision": false,
      "reportedAt": "2026-03-26T11:05:00+08:00",
      "discussionStatus": "closed",
      "discussionSummary": "确认按流式读取 + 分批处理落地，允许进入任务拆分",
      "createdAt": "2026-03-26T11:00:00+08:00",
      "resolvedAt": "2026-03-26T14:00:00+08:00"
    },
    {
      "id": "RISK-DA002",
      "phase": "DESIGN_ARCHITECT",
      "severity": "high",
      "probability": "likely",
      "category": "requirement",
      "description": "批量导入失败时的重试策略未明确：全量重试还是断点续传",
      "impact": "影响用户体验和系统资源消耗，两种方案实现复杂度差异大",
      "mitigation": "V1 先采用全量重试，并预留断点续传扩展点",
      "strategy": "pending",
      "status": "accepted",
      "needsUserDecision": true,
      "userQuestion": "批量导入失败后，希望全量重试还是支持断点续传？",
      "alternatives": ["全量重试（实现简单，但大文件浪费资源）", "断点续传（复杂度高，但用户体验好）", "先全量重试 v1，后续迭代断点续传"],
      "reportedAt": "2026-03-26T11:10:00+08:00",
      "discussionStatus": "closed",
      "discussionSummary": "用户接受先全量重试 v1，后续按需求演进断点续传",
      "userDecision": "采用方案 3：先全量重试 v1，后续再迭代断点续传",
      "createdAt": "2026-03-26T11:00:00+08:00"
    },
    {
      "id": "RISK-IC001",
      "phase": "IMPL_CODE",
      "severity": "low",
      "probability": "possible",
      "category": "teams_degraded",
      "description": "Agent Teams 创建失败，降级为 Task 串行模式",
      "impact": "实现速度略降低，但功能不受影响",
      "mitigation": "串行模式正常完成",
      "strategy": "accept",
      "status": "resolved",
      "needsUserDecision": false,
      "discussionStatus": "not_needed",
      "createdAt": "2026-03-26T13:00:00+08:00"
    }
  ],
  "summary": {
    "total": 3,
    "open": 0,
    "mitigated": 1,
    "resolved": 1,
    "accepted": 1,
    "pending_decision": 0
  }
}
```

## 风险分类（v2.5 升级 — 8 类）

| 类别 | 说明 | 严重度范围 | 主要来源阶段 |
|------|------|-----------|-------------|
| `technical` | 技术风险（可行性、兼容性、数据一致性） | high / medium / low | DESIGN_ARCHITECT |
| `performance` | 性能风险（并发、内存、超时、数据量） | high / medium / low | DESIGN_ARCHITECT |
| `design` | 设计风险（架构决策不确定性、方案权衡） | high / medium | DESIGN_ARCHITECT |
| `dependency` | 依赖风险（外部系统、第三方库、版本） | high / medium / low | 任何阶段 |
| `integration` | 集成风险（与现有系统兼容性、接口契约变更） | high / medium | DESIGN_ARCHITECT / IMPL |
| `security` | 安全风险（敏感数据暴露、权限控制、注入） | high / medium | DESIGN_ARCHITECT / TEST |
| `requirement` | 需求风险（PRD 模糊点、业务规则不明确） | high / medium | CLARIFY / DESIGN |
| `resource` | 资源风险（团队能力、时间、基础设施） | medium / low | 任何阶段 |
| `teams_degraded` | Teams 降级风险（Agent Teams 执行失败） | low | IMPL_CODE / TEST_EXECUTE |
| `budget_exceeded` | 搜索预算接近上限 | medium | DESIGN_EXPLORE |
| `retry` | 回退重试风险 | high | TEST_VERDICT |

## 风险记录时机（v2.5 升级）

| 阶段 | 记录条件 | 风险类别 |
|------|---------|---------| 
| CLARIFY_ANALYZE | PRD 中发现模糊/歧义的业务规则 | `requirement` |
| DESIGN_ARCHITECT | **八维度风险扫描**（完整评估） | `technical` / `performance` / `design` / `dependency` / `integration` / `security` / `requirement` / `resource` |
| IMPL_CODE | Agent Teams 降级 → `teams_degraded` | `teams_degraded` |
| IMPL_CODE | 搜索预算用量 > 80% | `budget_exceeded` |
| IMPL_CODE | 集成联调发现接口不兼容 | `integration` |
| TEST_VERDICT | 发现阻断缺陷 → `retry` | `retry` |
| 任何阶段 | 外部依赖不可用 | `dependency` |

## 风险处理协议（v2.5 新增）

```
风险发现后的处理流程:

1. 评估: 确定 category + severity + probability
2. 记录: 追加到 risks.json，设置 status: "open"
3. 策略: 选择处理策略（avoid/mitigate/transfer/accept/pending）
4. 沟通:
   IF severity == "high" OR strategy == "pending":
       needsUserDecision = true
       → 在 Phase 08 HALT 时向用户展示并征求处理意见
   ELSE:
       needsUserDecision = false
       → 记录应对措施，在 HALT 摘要中简要提及
5. 闭环: 用户确认后更新 status → mitigated/accepted/resolved

风险状态流转:
  open → mitigated (有应对措施)
  open → resolved (已消除)
  open → accepted (用户确认接受)
  open → pending_decision (等待用户决策)
  pending_decision → mitigated/accepted (用户决策后)
```
