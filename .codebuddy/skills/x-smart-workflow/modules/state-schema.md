# state.json 数据结构（v2.0）

> **所属**: x-smart-workflow 模块
> **关联文件**: `SKILL.md`（全局约束第 22 条）、`phases/01-init-setup.md`（初始化模板）
> **加载时机**: Phase 01 初始化时、任何阶段读写 state.json 时

---

> ⚠️ **格式强制约束**: 所有字段必须使用 **camelCase** 命名，禁止 snake_case。
> 必须包含 15 个阶段（与编排总表一致），禁止合并或简化。
> 产物字段统一使用 `outputs`，禁止 `artifacts`。
> 更新时必须先读取现有内容再增量更新，禁止凭记忆全量重写。
> 初始化模板见 `phases/01-init-setup.md` 步骤 6。
> 详见全局约束第 22 条。

```json
{
  "version": "2.0",
  "reqId": "20260326-商品批量导入",
  "title": "商品批量导入功能",
  "createdAt": "2026-03-26T10:30:00+08:00",
  "updatedAt": "2026-03-26T14:20:00+08:00",
  "currentPhase": "IMPL_CODE",
  "phases": {
    "INIT_SETUP":          { "status": "COMPLETED", "startedAt": "...", "completedAt": "...", "agent": "init-agent", "outputs": ["01_init_prd.md"] },
    "INIT_ARCHIVE_SCAN":   { "status": "COMPLETED", "startedAt": "...", "completedAt": "..." },
    "CLARIFY_ANALYZE":     { "status": "COMPLETED" },
    "CLARIFY_DIALOG":      { "status": "COMPLETED", "clarifyRounds": 2 },
    "CLARIFY_REFINE":      { "status": "COMPLETED", "decision": "ACCEPT", "outputs": ["03_clarify_prd-refined.md", "02_clarify_log.md"] },
    "DESIGN_EXPLORE":      { "status": "COMPLETED" },
    "DESIGN_ARCHITECT":    { "status": "COMPLETED", "teamsMode": "single", "outputs": ["04_design_tech-design.md"] },
    "DESIGN_TASK_SPLIT":   { "status": "COMPLETED", "decision": "ACCEPT", "outputs": ["05_design_task-breakdown.md"] },
    "IMPL_ARCHITECT_BACKEND": { "status": "COMPLETED", "checkpoint": true },
    "IMPL_CODE":           { "status": "IN_PROGRESS", "teamsMode": "parallel", "teamMembers": ["impl-service", "impl-controller"], "implProgress": { "currentTaskIndex": 2, "completedTasks": ["task-1", "task-2"], "completedFiles": ["src/service/FooService.java", "src/controller/FooController.java"], "lastCompletedAt": "2026-03-26T13:45:00+08:00" } },
    "IMPL_SELF_CHECK":     { "status": "PENDING" },
    "TEST_PLAN":           { "status": "PENDING" },
    "TEST_EXECUTE":        { "status": "PENDING" },
    "TEST_VERDICT":        { "status": "PENDING" },
    "ARCHIVE_COMPLETE":    { "status": "PENDING" }
  },
  "checkpoint": {
    "phase": "IMPL_ARCHITECT_BACKEND",
    "timestamp": "2026-03-26T12:00:00+08:00",
    "completedTasks": ["DDL", "interfaces", "config"],
    "snapshot": {
      "changedFiles": ["_db/ddl.sql", "service/ImportTaskService.java"],
      "searchBudgetUsed": 23
    }
  },
  "evolution": {
    "corrections": [],
    "retries": [],
    "learnings": []
  },
  "searchBudget": {
    "totalUsed": 23,
    "totalLimit": 100,
    "byPhase": {
      "DESIGN_EXPLORE": { "used": 23, "limit": 50 },
      "IMPL_ARCHITECT_BACKEND": { "used": 0, "limit": 10 },
      "IMPL_CODE": { "used": 0, "limit": 20 },
      "TEST_EXECUTE": { "used": 0, "limit": 20 }
    }
  },
  "metadata": {
    "priority": "P1",
    "keywords": ["商品管理", "批量导入", "Excel", "异步任务"],
    "relatedArchives": ["20260320-商品列表优化"],
    "prdSource": "docs/prd/商品批量导入.md"
  }
}
```
