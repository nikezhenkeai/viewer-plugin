# Phase 02: INIT_ARCHIVE_SCAN — 历史归档扫描

> **Agent**: 01-init-agent.md | **搜索预算**: 0 | **Teams**: 否
> 
> **v2.2 变更**: 新增 Git feature 分支创建询问（步骤 5），完成摘要增加分支信息
> **v2.3 变更**: 分支创建升级为 monorepo 多子目录工程感知，根据 PRD 分析涉及改动的子目录工程，向用户确认后在对应子目录中分别创建分支

## 执行清单

1. **检查归档目录**
   ```
   IF docs/x-flow/completed/ 不存在或为空:
       → 跳过扫描，直接完成
   ```

2. **提取关键词** — 从当前 PRD 的 `keywords` 字段

3. **扫描历史归档**
   ```
   FOR each dir IN docs/x-flow/completed/*/
       读取 `12_archive_summary.md` 的 YAML front-matter
       提取 keywords 字段
       计算与当前 PRD keywords 的交集
       IF 交集 >= 2:
           加入 relatedArchives
   ```

4. **更新 state.json**
   - `metadata.relatedArchives` = 匹配的历史需求 ID 列表
   - 在 `01_init_prd.md` 末尾追加「相关历史」章节（如有匹配）

5. **询问是否创建 Git feature 分支**（v2.2 新增，v2.3 升级为多子目录感知）
   ```
   // Step 5.1: 扫描工作空间一级子目录，识别独立 Git 仓库
   allGitProjects = []
   FOR each dir IN workspace 一级子目录:
       IF dir/.git 存在（目录或文件）:
           allGitProjects.append(dir.name)
   
   // Step 5.2: 根据 PRD 内容分析涉及改动的子目录工程
   // 分析依据:
   //   - PRD 中明确提到的服务/模块名称
   //   - PRD 关键词与子目录名称的匹配
   //   - 业务架构关系推断（如 interface-proxy 依赖 goods-portal 的接口协议）
   affectedProjects = 从 PRD 内容推断涉及改动的子目录列表
   
   // Step 5.3: 获取分支命名所需信息
   currentDate = 当前日期（yyyyMMdd 格式）
   featureName = PRD 标题翻译为英文 → 转 kebab-case（如: "商品详情代理" → "product-detail-proxy"）
   
   // Step 5.4: 为每个涉及的子目录获取 Git 用户信息并组装分支名
   branchPlan = []
   FOR each project IN affectedProjects:
       gitUser = 在 project 目录下执行 `git config user.name`
       branchName = "feature/{gitUser}/{currentDate}/{featureName}"
       branchPlan.append({ project, branchName })
   
   // Step 5.5: 向用户展示分支创建计划并确认（嵌入到完成摘要中）
   ```

6. **企微通知**（加载 `modules/notify-dispatch.md`）
   - 事件类型: `halt`
   - 读取 `.codebuddy/config/notify-config.json`
   - 如未配置或未启用或未订阅 `halt` 事件 → 静默跳过
   - 如已配置 → 构造 HALT 通知消息（需求 ID、当前阶段 INIT_ARCHIVE_SCAN Phase 02、Agent 01-init-agent、产物清单）
   - 执行 `curl -s -m 10 -X POST '{webhookUrl}' -H 'Content-Type: application/json' -d '{"msgtype":"markdown","markdown":{"content":"{消息内容}"}}'`
   - 发送失败 → 记录到 `.codebuddy/memory/daily/{YYYY-MM-DD}.md`，不中断流水线

7. **展示阶段完成摘要**
   ```markdown
   ## ✅ 阶段完成: INIT (Phase 02/15)
   
   ### 📦 本阶段产物
   - PRD 副本: `01_init_prd.md`
   - 状态文件: `state.json`（15 阶段已初始化）
   - 风险记录: `risks.json`（已初始化）
   - 相关历史: {relatedArchives 数量} 个关联需求
   
   ### 📊 需求概要
   - 需求 ID: {REQ-ID}
   - 标题: {title}
   - 优先级: {priority}
   - 关键词: {keywords}
   
   ### 🌿 Git 分支（v2.3 多子目录感知）
   
   **工作空间 Git 仓库扫描结果**:
   | # | 子目录工程 | 是否涉及改动 | 建议分支名 |
   |---|----------|------------|----------|
   | 1 | {project1} | ✅ 是 | `feature/{gitUser}/{yyyyMMdd}/{featureName}` |
   | 2 | {project2} | ✅ 是 | `feature/{gitUser}/{yyyyMMdd}/{featureName}` |
   | 3 | {project3} | ➖ 否 | — |
   | ... | ... | ... | ... |
   
   **请选择分支创建方式**:
   - ✅ **全部创建** — 为所有涉及改动的子目录创建分支
   - 📝 **部分创建** — 选择需要创建分支的子目录（请输入编号，如: 1,2）
   - 🔧 **自定义分支名** — 使用自定义分支名（请输入）
   - ❌ **不创建** — 不创建任何分支，继续工作流
   
   ### ⏭️ 下一阶段预览
   - 下一阶段: **CLARIFY_ANALYZE** — 需求深度审阅
   - 预计操作: 以资深需求分析师视角精读 PRD，识别待澄清项
   
   ---
   **请确认是否继续:**
   1. 🟢 **继续** — 进入 CLARIFY 阶段
   2. 📝 **修订** — 我想先修改 PRD 文档
   3. ⏸️ **暂停** — 暂停工作流，稍后通过 `/x-flow:resume` 恢复
   ```
   
   🛑 HALT: 展示摘要后必须等待用户确认，不得自动进入 CLARIFY

   **分支创建执行逻辑**:
   ```
   // 根据用户选择确定最终需要创建分支的子目录列表
   finalProjects = 用户确认后的子目录列表
   
   IF finalProjects 不为空:
       createdBranches = {}
       FOR each project IN finalProjects:
           // 在对应子目录中创建分支
           在 {workspace}/{project}/ 目录下执行 `git checkout -b {branchName}`
           createdBranches[project] = branchName
           向用户确认: "✅ [{project}] 已创建并切换到分支: {branchName}"
       
       // 在 state.json 中记录所有分支信息
       在 state.json 中记录: metadata.branches = createdBranches
       // 格式示例: { "rmall-interface-proxy": "feature/user/20260330/xxx", "rmall-goods-portal": "feature/user/20260330/xxx" }
   
   IF 用户选择自定义分支名:
       // 同上逻辑，但使用用户输入的分支名
       在对应子目录下执行 `git checkout -b {用户输入的分支名}`
       在 state.json 中记录: metadata.branches = { project: 用户输入的分支名, ... }
   
   IF 用户选择不创建:
       在 state.json 中记录: metadata.branches = null
       继续工作流
   ```

## 完成条件

- ✅ 归档扫描完成（或无归档可扫）
- ✅ relatedArchives 已更新
- ✅ Git 分支创建已询问用户（创建/跳过均可）

## 约束

- 仅扫描 `12_archive_summary.md` 的 YAML front-matter，不读取完整归档内容
- 搜索预算为 0（不做代码搜索）
- Git 分支创建为可选操作，必须询问用户意愿，不得自动创建
- 工作空间为 monorepo 结构，每个一级子目录可能是独立 Git 仓库，需根据 PRD 分析涉及改动的子目录工程，向用户展示并确认
- 用户可以选择全部创建、部分创建或不创建分支
- 分支命名规则: `feature/{git用户}/{yyyyMMdd}/{需求英文名称}`，git 用户通过对应子目录下 `git config user.name` 获取
- state.json 中使用 `metadata.branches`（对象类型）记录各子目录的分支信息，而非 `metadata.branch`（字符串类型）
