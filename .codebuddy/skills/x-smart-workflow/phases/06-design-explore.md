# Phase 06: DESIGN_EXPLORE — 代码库探索

> **Agent**: 03-design-agent.md | **搜索预算**: 50 | **Teams**: 否

## 执行清单

1. **强制自主检索进化经验**（v2.4 新增 → v3.6 升级为自主三层检索）
   > ⚠️ **双保险机制**: 即使编排器已通过 Step 4.5 注入记忆上下文，本 Phase 仍必须自主执行三层检索（详见 `modules/memory-recall.md`），取并集去重后使用。
   
   ```
   // 1. 读取 modules/memory-recall.md，执行 recallMemory(state, "DESIGN_EXPLORE")
   
   // Layer 1: 飞轮内部记忆
   读取 .codebuddy/memory/index.json
   提取关键词: state.metadata.keywords + 项目名 + "架构" + "设计" + "依赖管理"
   匹配 Score >= 3 的记忆条目 → 加载文件片段
   ⚠️ 特别关注: 依赖管理约定、项目架构模式、历史设计经验
   
   // Layer 2: 进化经验
   扫描 .codebuddy/memory/evolve/*.md
   按关键词匹配相关进化条目（纠正记录、踩坑经验）
   
   // Layer 3: 归档需求经验（DESIGN 阶段同样检索）
   扫描 docs/x-flow/completed/*/12_archive_summary.md（最近 3 个）
   提取与当前需求相关的设计经验、技术决策、架构约定
   
   // 强制落盘: 检索结果记录在内部上下文中供 Phase 07/08 使用
   // 如果检索结果为空，记录: "⚠️ 设计阶段未命中进化经验"
   ```

2. **读取精化 PRD** — 优先 `03_clarify_prd-refined.md`，CLARIFY 跳过则用 `01_init_prd.md`

2. **提取功能点** — 为每个功能点识别技术领域和预期复杂度

3. **按优先级递进搜索**
   ```
   FOR each 功能点 (P0 → P1 → P2):
       
       第 1 轮 — 精确关键词 (Grep, ≤5 次):
           - grep 关键类名、接口名、注解
           - grep API 路径、表名
           - grep @changelog 中的相关 REQ-ID
       
       第 2 轮 — 模式匹配 (Grep + Glob, ≤5 次):
           - glob 相关目录下的文件
           - grep 同义词和变体命名
       
       第 3 轮 — 语义搜索 (codebase_search, ≤3 次):
           - 仅在前两轮未找到足够信息时
           - 搜索架构模式、业务流程
   ```

4. **预算监控**
   ```
   每次搜索后更新 state.json:
     searchBudget.byPhase.DESIGN_EXPLORE.used += 1
     searchBudget.totalUsed += 1
   
   IF used >= 45:
       P0: 保证完整 3 轮
       P1: 跳过第 3 轮
       P2: 标记为"未评估"
   
   IF used >= 40 (80%):
       → 记录风险到 risks.json (budget_exceeded)
   ```

## 完成条件

- ✅ 所有 P0 功能点已完成探索
- ✅ 搜索预算已更新到 state.json
- ✅ 探索结果可供 Phase 07 使用

## 约束

- 搜索预算上限 50 次
- 能用 Grep 就不用 codebase_search
