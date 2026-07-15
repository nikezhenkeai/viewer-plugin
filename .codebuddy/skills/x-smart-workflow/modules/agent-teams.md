# Agent Teams 多模态调度

> **所属**: x-smart-workflow 模块
> **关联文件**: `SKILL.md`（全局约束第 10 条）、`phases/07-design-architect.md`、`phases/10-impl-code.md`、`phases/13-test-execute.md`
> **加载时机**: Phase 07/10/13 执行时（支持 Teams 的阶段）

---

## 调度策略（v4.2 升级 — 多端分工）

```
function decideTeamsMode(phaseName, state):
    
    // 1. 检查阶段是否支持 Teams
    IF phaseName NOT IN [DESIGN_ARCHITECT, IMPL_CODE, TEST_EXECUTE]:
        RETURN "single"
    
    // 2. 检查复杂度阈值
    SWITCH phaseName:
        CASE DESIGN_ARCHITECT:
            IF state.metadata.keywords.length >= 5
               OR state中涉及 >= 3 个独立模块:
                RETURN "teams"
            
        CASE IMPL_CODE:
            taskCount = countPendingTasks(state)
            platformCount = countPlatforms(state)  // v4.2: 统计涉及的端数
            IF platformCount >= 2:
                RETURN "teams"  // v4.2: 多端需求优先按端分组
            IF taskCount >= 5:
                RETURN "teams"
            
        CASE TEST_EXECUTE:
            changedFileCount = countChangedFiles(state)
            IF changedFileCount >= 8:
                RETURN "teams"
    
    RETURN "single"
```

## Agent Teams 触发条件（v4.2 升级）

| Phase | 触发条件 | 分工策略 | 降级 |
|-------|---------|---------|------|
| 07 DESIGN_ARCHITECT | 涉及 ≥3 个独立模块或跨服务 | 每个 Member 负责一个模块设计 | → 单 Agent 串行 |
| 10 IMPL_CODE | **多端需求（≥2 端）**，或任务 ≥3 且存在独立模块，或预估代码量 ≥200 行（v4.1） | **多端: 每个 Member 负责一个端的任务组**；单端: 按模块分组（或按文件分组） | → Task 串行 |
| 13 TEST_EXECUTE | 变更文件 ≥8 个 | 每个 Member 负责一组文件审查 | → 单 Agent 串行 |

## splitWork 分工策略（v4.2 新增 — 多端分组）

```
function splitWork(phaseName, context):
    
    IF phaseName == IMPL_CODE:
        // v4.2: 优先按端分组
        taskBreakdown = readFile("05_design_task-breakdown.md")
        platforms = extractPlatforms(taskBreakdown)  // ["Backend", "Frontend", "MiniProgram"]
        
        IF platforms.length >= 2:
            // 多端模式: 每个端一个 Team Member
            workPackages = []
            FOR each platform IN platforms:
                tasks = filterTasksByPlatform(taskBreakdown, platform)
                workPackages.append({
                    memberName: "impl-{platform.lowercase}",
                    platform: platform,
                    tasks: tasks,
                    codingStandards: getCodingStandards(platform)  // 按端获取对应规范
                })
            RETURN workPackages
        ELSE:
            // 单端模式: 回退到按模块/文件分组（原有逻辑）
            RETURN splitByModule(context)
    
    // 其他阶段保持原有逻辑
    RETURN splitByDefault(phaseName, context)
```

## Teams 执行流程

```
function executeWithTeams(phaseName, agentDef, phaseRule, context):
    
    // 1. 创建 Team
    teamName = "{reqId}-{phaseName}"
    team_create(teamName)
    
    TRY:
        // 2. 拆分工作包
        workPackages = splitWork(phaseName, context)
        
        // 3. 为每个工作包创建 Team Member
        FOR each package IN workPackages:
            task(
                name: package.memberName,
                team_name: teamName,
                prompt: buildMemberPrompt(agentDef, phaseRule, package),
                mode: "acceptEdits"
            )
        
        // 4. 等待所有 Member 完成
        results = waitForCompletion(teamName)
        
        // 5. 合并结果
        mergedResult = mergeResults(results)
        
        // 6. 清理 Team
        team_delete(teamName)
        
        RETURN mergedResult
    
    CATCH error:
        // 降级处理
        team_delete(teamName)  // 清理残留
        THROW TeamsFailed(error)
```

## Teams 降级策略

```
Agent Teams 失败自动降级:

1. Teams 创建失败 → 直接降级为 Task 串行
2. Team Member 超时 → 关闭 Team → 降级为 Task 串行
3. 结果合并冲突 → 关闭 Team → 降级为 Task 串行

降级后:
  - 记录风险到 risks.json（category: "teams_degraded"）
  - 使用 Task 工具（code-explorer subagent）串行执行
  - 执行结果与 Teams 模式等价
```
