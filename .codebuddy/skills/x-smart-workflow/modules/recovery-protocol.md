# 断点恢复协议（v2.0）

> **所属**: x-smart-workflow 模块
> **关联文件**: `SKILL.md`（全局约束第 9 条）、`phases/09-impl-architect-backend.md`（检查点）、`phases/14-test-verdict.md`（回退判定）
> **加载时机**: `/x-flow:resume` 恢复工作流时、Phase 14 缺陷回退时

---

## 标准恢复

```
恢复流程:
1. 读取 docs/x-flow/active/{REQ-ID}/state.json
2. 检查 currentPhase 和对应阶段的 status:

   IF status == "PENDING":
       → 从该阶段开头执行
   
   IF status == "IN_PROGRESS":
       → 检查已有产物，从中断点继续
       → 特殊: IMPL_CODE 细粒度恢复（v4.1 升级）:
         1. 优先读取 state.phases.IMPL_CODE.implProgress（任务级进度快照）
         2. IF implProgress 存在:
              → 跳过 implProgress.completedTasks 中已完成的任务
              → 从 currentTaskIndex + 1 开始执行
              → 已完成文件列表用于避免重复修改
         3. ELSE（无 implProgress，兼容旧模式）:
              → 回退到检查 task-breakdown.md 中哪些任务已 DONE
   
   IF status == "AWAITING_DECISION":
       → 重新展示产物摘要，等待用户决策
   
   IF status == "FAILED":
       → 读取失败原因，重新执行
   
   IF status == "COMPLETED":
       → 流转到 nextPhase

3. 恢复时向用户展示:
   ---
   ## 🔄 工作流恢复: {REQ-ID}
   
   ### 恢复信息
   - 需求: {title}
   - 当前阶段: {currentPhase} ({phaseNumber}/15)
   - 阶段状态: {status}
   - 搜索预算: {used}/{limit}
   - 风险数: {risks.summary.open} 个开放风险
   
   继续执行中...
   ---
```

## ARCHITECT_BACKEND 检查点恢复

```
当需要从 TEST 回退到 IMPLEMENT 时:

IF state.checkpoint 存在 AND checkpoint.phase == "IMPL_ARCHITECT_BACKEND":
    
    IF 缺陷是架构级问题（需要修改接口/DDL/配置）:
        → 回退到 Phase 09 (IMPL_ARCHITECT_BACKEND)
        → 重新搭建骨架
    
    ELSE（业务逻辑缺陷）:
        → 回退到 Phase 10 (IMPL_CODE)
        → 骨架代码不动，只修复业务逻辑
        → 利用检查点中的 snapshot.changedFiles 判断哪些是骨架文件

检查点恢复的价值:
  - 避免重复搭建骨架（DDL、接口定义等）
  - 精准定位回退粒度（架构 vs 业务）
  - 减少不必要的搜索预算消耗
```

## 阶段流转映射

```
nextPhase 映射:
  INIT_SETUP             → INIT_ARCHIVE_SCAN
  INIT_ARCHIVE_SCAN      → CLARIFY_ANALYZE
  CLARIFY_ANALYZE        → CLARIFY_DIALOG       (有待澄清项时)
  CLARIFY_ANALYZE        → CLARIFY_REFINE        (无待澄清项时，SKIP)
  CLARIFY_DIALOG         → CLARIFY_REFINE
  CLARIFY_REFINE         → DESIGN_EXPLORE
  DESIGN_EXPLORE         → DESIGN_ARCHITECT
  DESIGN_ARCHITECT       → DESIGN_TASK_SPLIT
  DESIGN_TASK_SPLIT      → IMPL_ARCHITECT_BACKEND
  IMPL_ARCHITECT_BACKEND → IMPL_CODE
  IMPL_CODE              → IMPL_SELF_CHECK
  IMPL_SELF_CHECK        → TEST_PLAN
  TEST_PLAN              → TEST_EXECUTE
  TEST_EXECUTE           → TEST_VERDICT
  TEST_VERDICT           → ARCHIVE_COMPLETE      (无阻断缺陷)
  TEST_VERDICT           → IMPL_CODE             (普通缺陷回退)
  TEST_VERDICT           → IMPL_ARCHITECT_BACKEND (架构级缺陷回退)
  ARCHIVE_COMPLETE       → COMPLETED

Agent 文件映射（相对于 .codebuddy/skills/x-smart-workflow/）:
  INIT_SETUP / INIT_ARCHIVE_SCAN
    → agents/01-init-agent.md
  CLARIFY_ANALYZE / CLARIFY_DIALOG / CLARIFY_REFINE
    → agents/02-clarify-agent.md
  DESIGN_EXPLORE / DESIGN_ARCHITECT / DESIGN_TASK_SPLIT
    → agents/03-design-agent.md
  IMPL_ARCHITECT_BACKEND / IMPL_CODE / IMPL_SELF_CHECK
    → agents/04-implement-agent.md
  TEST_PLAN / TEST_EXECUTE / TEST_VERDICT
    → agents/05-test-agent.md
  ARCHIVE_COMPLETE
    → agents/06-archive-agent.md
```
