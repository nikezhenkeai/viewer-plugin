---
description: "恢复指定需求 ID 的工作流，从上次中断的阶段继续执行。"
argument-hint: "<REQ-ID>"
---

根据用户提供的 `$ARGUMENTS`（即 REQ-ID），执行以下流程：

1. **定位 state.json**: 查找 `docs/x-flow/active/$ARGUMENTS/state.json`
2. **检查文件存在性**:
   - 如果不存在，提示用户可用的活跃工作流（扫描 `docs/x-flow/active/` 目录）
   - 如果存在，继续下一步
3. **读取 state.json** 获取 `currentPhase` 和 `phaseStatus`
4. **调用 x-smart-workflow Skill**: 使用 `use_skill('x-smart-workflow')` 加载工作流编排 Skill，传入 state.json 路径，由 x-smart-workflow 从断点恢复执行
