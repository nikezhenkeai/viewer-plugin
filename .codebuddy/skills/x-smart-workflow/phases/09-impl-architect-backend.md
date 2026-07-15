# Phase 09: IMPL_ARCHITECT_BACKEND — 架构骨架搭建 ★ 检查点

> **Agent**: 04-implement-agent.md | **搜索预算**: 10 | **Teams**: 否

## ★ 检查点说明

Phase 09 是 IMPLEMENT 阶段的检查点。完成后：
- state.json 记录检查点快照
- TEST 回退时可精准判断回退粒度（架构 vs 业务）
- 避免重复搭建骨架代码

## 执行清单

1. **检索项目经验**（v2.4 新增）
   ```
   读取 .codebuddy/memory/index.json
   提取关键词: state.metadata.keywords + 涉及项目名 + "依赖管理" + "实现"
   匹配 Score >= 3 的记忆条目 → 加载为实现约束上下文
   ⚠️ 特别关注: 依赖管理经验（如哪些依赖不应引入）、配置约定、项目规范
   ```

2. **读取架构类任务** — 从 task-breakdown.md 的「架构任务」部分

2. **按顺序搭建骨架**
   ```
   优先级:
   1. DDL / 数据库变更（其他代码依赖）
   2. 接口定义（实现类依赖）
   3. 配置文件变更
   4. 项目依赖更新（pom.xml 等）
   ```

5. **代码规范检查**（骨架代码也需要）
   ```
   □ 包名符合项目规范
   □ 接口/核心骨架类有 Javadoc
   □ 每个新增/重度修改的代码文件，必须按 references/code-indexing-spec.md 模板
     在类级别 Javadoc 中写入 @changelog HTML 表格索引，包含:
     - <!-- @changelog --> / <!-- /@changelog --> 标记对
     - 版本 | 变更说明 | 关联（REQ + TECH）三列
     - REQ: {当前 REQ-ID}
     - TECH: 04_design_tech-design.md §{对应章节}
    - @author {git用户名}（通过对应子目录下 `git config user.name` 获取）
   □ DDL 字段有注释
   □ 配置项有说明
   ```

6. **保存检查点到 state.json**
   ```json
   {
     "checkpoint": {
       "phase": "IMPL_ARCHITECT_BACKEND",
       "timestamp": "{ISO 8601}",
       "completedTasks": ["DDL", "interfaces", "config"],
       "snapshot": {
         "changedFiles": [...],
         "searchBudgetUsed": N
       }
     }
   }
   ```

5. **更新 task-breakdown.md** — 架构任务标记为 DONE

## 完成条件

- ✅ 所有架构类任务已完成
- ✅ 检查点已保存到 state.json
- ✅ task-breakdown.md 已更新

## 约束

- 搜索预算 10 次（从 IMPLEMENT 的 30 次中划拨）
- 遵循编码规范
- 不实现业务逻辑（留给 Phase 10）
