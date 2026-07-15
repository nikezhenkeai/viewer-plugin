# Phase 01: INIT_SETUP — 初始化设置

> **Agent**: 01-init-agent.md | **搜索预算**: 0 | **Teams**: 否
> 
> **v2.2 变更**: 新增活跃需求去重检测（步骤 2），确保 PRD 需求不会重复

## 执行清单

1. **读取 PRD 文档**
   - 解析 YAML front-matter 提取: `req_id`, `title`, `priority`, `keywords`
   - 如果 `req_id` 缺失 → 根据标题生成

2. **活跃需求去重检测**（v2.2 新增）
   ```
   扫描 docs/x-flow/active/ 目录下所有活跃需求:
   
   FOR each dir IN docs/x-flow/active/*/
       IF exists state.json:
           读取 state.json 的 title, metadata.keywords
       ELIF exists 01_init_prd.md:
           读取 01_init_prd.md 的标题和关键词
       
       // 相似度匹配
       keywordOverlap = 当前 PRD keywords ∩ 活跃需求 keywords
       titleSimilarity = 计算标题相似度（关键词重叠比例）
       
       IF keywordOverlap.size >= 2 OR titleSimilarity >= 60%:
           标记为疑似重复需求
   
   IF 存在疑似重复需求:
       🛑 HALT — 向用户展示重复告警:
       
       ---
       ## ⚠️ 发现疑似重复需求
       
       当前 PRD: {当前 PRD 标题}
       关键词: {当前 PRD keywords}
       
       ### 疑似重复的活跃需求:
       | # | 需求 ID | 标题 | 重叠关键词 | 当前状态 |
       |---|---------|------|-----------|---------|
       | 1 | {REQ-ID} | {title} | {overlapping keywords} | {currentPhase} |
       | ... | ... | ... | ... | ... |
       
       ### 请选择操作:
       1. 🟢 **继续创建** — 确认这是不同的需求，继续初始化
       2. 🔄 **查看已有需求** — 先查看已有需求详情再决定
       3. ❌ **取消** — 取消本次创建
       ---
       
       等待用户确认后再继续
   ```

3. **已归档需求迭代检测**（v4.0 新增）
   ```
   // 检查 PRD YAML front-matter 中是否已声明 iterates 字段
   IF PRD.frontmatter.iterates 存在:
       iteratesFrom = PRD.frontmatter.iterates
       → 跳过自动扫描，直接标记为迭代需求
       → 进入迭代初始化（见 Step 7）

   // 否则自动扫描已归档需求
   ELSE:
       扫描 docs/x-flow/completed/ 目录下所有已归档需求:
       
       FOR each dir IN docs/x-flow/completed/*/
           IF exists 12_archive_summary.md:
               读取 YAML front-matter 的 title, keywords
           
           keywordOverlap = 当前 PRD keywords ∩ 归档需求 keywords
           titleSimilarity = 计算标题相似度
           
           IF keywordOverlap.size >= 3 OR titleSimilarity >= 70%:
               标记为疑似迭代需求
       
       IF 存在疑似迭代需求:
           🛑 HALT — 向用户展示迭代告警:
           
           ---
           ## 🔄 发现相似的已归档需求
           
           当前 PRD: {当前 PRD 标题}
           关键词: {当前 PRD keywords}
           
           ### 疑似关联的归档需求:
           | # | 归档需求 ID | 标题 | 重叠关键词 | 归档时间 |
           |---|-----------|------|-----------|---------|
           | 1 | {REQ-ID} | {title} | {keywords} | {completed_at} |
           
           ### 请确认需求关系:
           1. 🔄 **迭代旧需求** — 这是对已归档需求的功能调整
           2. 🆕 **全新需求** — 虽然关键词相似，但这是独立的新功能
           3. ❌ **取消** — 取消本次创建
           ---
           
           IF 用户选择「迭代旧需求」:
               iteratesFrom = 用户选择的归档需求 ID
               → 进入迭代初始化（见 Step 7）
   ```

3. **生成 REQ-ID**
   ```
   格式: YYYYMMDD-{中文简称}
   规则:
   - 日期取当前日期
   - 简称从 PRD 标题提取核心词（最多 6 个汉字）
   - 确保 docs/x-flow/active/ 下不存在同名目录（冲突时追加 `-2`）
   ```

4. **创建运行目录**
   ```
   docs/x-flow/active/{REQ-ID}/
   ├── state.json
   ├── risks.json
   └── 01_init_prd.md
   ```

5. **复制 PRD** 到 `01_init_prd.md`

6. **初始化 state.json** — ⚠️ **必须严格使用以下模板**，禁止自由发挥

   **格式强制约束**:
   - 所有字段必须使用 **camelCase** 命名（如 `reqId`、`currentPhase`），**禁止 snake_case**（如 `req_id`、`current_phase`）
   - 必须包含 15 个阶段（与编排总表完全一致），**禁止合并或简化阶段**
   - 产物列表字段统一使用 `outputs`，**禁止使用 `artifacts`**
   - **禁止添加模板中不存在的顶层字段**（如 `current_step`、`status`）

   ```json
   {
     "version": "2.0",
     "reqId": "{REQ-ID}",
     "title": "{PRD 标题}",
     "createdAt": "{ISO 8601 时间，如 2026-03-31T15:03:00+08:00}",
     "updatedAt": "{同 createdAt}",
     "currentPhase": "INIT_ARCHIVE_SCAN",
     "phases": {
       "INIT_SETUP":              { "status": "COMPLETED", "startedAt": "{ISO 8601}", "completedAt": "{ISO 8601}", "agent": "01-init-agent", "outputs": ["01_init_prd.md"] },
       "INIT_ARCHIVE_SCAN":       { "status": "PENDING" },
       "CLARIFY_ANALYZE":         { "status": "PENDING" },
       "CLARIFY_DIALOG":          { "status": "PENDING" },
       "CLARIFY_REFINE":          { "status": "PENDING" },
       "DESIGN_EXPLORE":          { "status": "PENDING" },
       "DESIGN_ARCHITECT":        { "status": "PENDING" },
       "DESIGN_TASK_SPLIT":       { "status": "PENDING" },
       "IMPL_ARCHITECT_BACKEND":  { "status": "PENDING" },
       "IMPL_CODE":               { "status": "PENDING" },
       "IMPL_SELF_CHECK":         { "status": "PENDING" },
       "TEST_PLAN":               { "status": "PENDING" },
       "TEST_EXECUTE":            { "status": "PENDING" },
       "TEST_VERDICT":            { "status": "PENDING" },
       "ARCHIVE_COMPLETE":        { "status": "PENDING" }
     },
     "evolution": { "corrections": [], "retries": [], "learnings": [] },
     "searchBudget": {
       "totalUsed": 0,
       "totalLimit": 100,
       "byPhase": {
         "DESIGN_EXPLORE": { "used": 0, "limit": 50 },
         "IMPL_ARCHITECT_BACKEND": { "used": 0, "limit": 10 },
         "IMPL_CODE": { "used": 0, "limit": 20 },
         "TEST_EXECUTE": { "used": 0, "limit": 20 }
       }
     },
     "context": {},
    "metadata": {
      "priority": "{P0/P1/P2，从 PRD front-matter 提取}",
      "keywords": ["{从 PRD front-matter 提取的关键词列表}"],
      "relatedArchives": [],
      "prdSource": "{PRD 原始路径，如 docs/prd/xxx.md}",
      "iteratesFrom": null
    }
   }
   ```

7. **初始化 risks.json**（空风险列表）

8. **迭代初始化**（v4.0 新增 — 仅当 Step 3 标记为迭代需求时执行）
   ```
   IF iteratesFrom 存在:
       1. 设置 state.json: metadata.iteratesFrom = "{归档需求 ID}"
       2. 读取旧归档的关键产物:
          - docs/x-flow/completed/{iteratesFrom}/12_archive_summary.md（关键决策+踩坑）
          - docs/x-flow/completed/{iteratesFrom}/04_design_tech-design.md（旧技术设计）
          - docs/x-flow/completed/{iteratesFrom}/07_impl_changed-files.md（旧变更文件）
       3. 在 01_init_prd.md 末尾追加「迭代上下文」章节:
          ## 迭代上下文（由飞轮自动注入）
          > ⚠️ 本需求是对归档需求 {iteratesFrom} 的功能调整。
          ### 旧需求关键决策
          {从 12_archive_summary.md §2 提取}
          ### 旧需求变更文件
          {从 07_impl_changed-files.md 提取文件清单}
          ### 旧需求踩坑经验
          {从 12_archive_summary.md §6 提取}
   ```

## 完成条件

- ✅ 活跃需求去重检测已执行（无重复 或 用户确认继续）
- ✅ 已归档需求迭代检测已执行（v4.0 新增）
- ✅ 运行目录已创建
- ✅ state.json 已初始化（currentPhase = "INIT_ARCHIVE_SCAN"）
- ✅ risks.json 已初始化
- ✅ PRD 已复制
- ✅ 迭代初始化已完成（如适用，v4.0 新增）

## 约束

- 不修改原始 PRD 文件
- 搜索预算为 0
- 去重检测必须在创建运行目录之前执行，发现疑似重复时必须等待用户确认
- 归档迭代检测阈值（keywords ∩ >= 3 OR 标题相似度 >= 70%）高于活跃去重（>= 2 OR 60%），避免误报（v4.0）
