# 飞轮记忆检索机制（v4.0 升级）

> **所属**: x-smart-workflow 模块
> **关联文件**: `SKILL.md`（全局约束第 13/17/24/25 条）、`references/test-memory-e2e-spec.md`、`agents/05-test-agent.md`
> **加载时机**: DESIGN/IMPLEMENT/TEST 关键阶段执行时
>
> **v4.0 变更**:
> - **Layer 4 迭代上下文检索**: 当 `state.metadata.iteratesFrom` 存在时，自动读取旧需求的完整产物（tech-design/changed-files/defects），按阶段提取不同维度的上下文
> - 迭代上下文优先级为 HIGHEST，确保 DESIGN/IMPLEMENT/TEST 阶段充分了解旧实现
>
> **v3.6 变更**: 
> - **全阶段双保险升级**: DESIGN/IMPLEMENT 阶段从"编排器单保险"升级为"Phase 自主检索 + 编排器注入双保险"，与 TEST 阶段对齐
> - **Layer 3 归档经验扩展到 DESIGN/IMPLEMENT**: 不再限于 TEST 阶段，DESIGN/IMPLEMENT 同样检索归档需求经验
> - **检索结果强制落盘到所有阶段产物**: DESIGN → tech-design.md、IMPLEMENT → impl-log.md、TEST → test-plan/report/checklist
>
> **v3.5 变更**: 
> - **测试阶段强制自主检索**: Phase 自主检索 + 编排器注入双保险，解决跨会话编排器遗忘注入的问题
> - **应用级经验检索**: 新增从 `update_memory` 系统记忆和 `.codebuddy/memory/evolve/` 中检索应用/项目特定经验
> - **检索结果强制落盘**: 检索到的经验必须写入测试计划和测试报告，确保可追溯

---

## 1. 记忆检索阶段配置

```
MEMORY_RECALL_PHASES = [
    "DESIGN_EXPLORE",           // 设计探索前检索：项目架构约定、依赖管理经验
    "DESIGN_ARCHITECT",         // 技术设计时检索：设计模式、技术决策经验
    "IMPL_ARCHITECT_BACKEND",   // 骨架搭建前检索：依赖管理、配置约定
    "IMPL_CODE",                // 编码时检索：实现经验、踩坑记录
    "TEST_PLAN",                // 测试计划时检索：历史缺陷模式、E2E 经验
    "TEST_EXECUTE",             // ★ v3.5 新增：测试执行时检索：启动/部署/环境经验
    "TEST_VERDICT",             // ★ v3.5 新增：测试判定时检索：历史回退模式
]
```

## 2. 核心检索逻辑

```
function recallMemory(state, phaseName):
    // ═══════════════════════════════════
    // Layer 1: 飞轮内部记忆（.codebuddy/memory/）
    // ═══════════════════════════════════
    
    // 1. 读取 .codebuddy/memory/index.json
    index = tryReadJSON(".codebuddy/memory/index.json")
    
    // 2. 从当前需求上下文提取关键词
    keywords = extractKeywords(state.metadata.keywords, state.title)
    
    // 补充阶段相关关键词:
    IF phaseName CONTAINS "IMPL":
        keywords += ["依赖管理", "编码规范", "实现", state所涉项目名]
    IF phaseName CONTAINS "DESIGN":
        keywords += ["架构", "设计", "技术方案", state所涉项目名]
    IF phaseName CONTAINS "TEST":
        keywords += ["测试", "缺陷", "验收", "E2E", "启动", "编译", 
                     "Nacos", "环境", "部署", "踩坑", state所涉项目名]
    
    // 3. 匹配 index 条目
    matches = []
    FOR each entry IN index.entries:
        score = countMatchingKeywords(entry.keywords, keywords)
                × priorityWeight(entry.priority)
                + recencyBonus(entry.createdAt)
        IF score >= 3:
            matches.push(entry)
    
    // 4. 加载命中条目的具体内容
    memoryContext = []
    FOR each match IN matches (最多 5 条):
        content = readFileAnchor(match.file, match.anchor)
        memoryContext.push({
            id: match.id,
            source: "flywheel-memory",
            summary: match.summary,
            content: content
        })
    
    // ═══════════════════════════════════
    // Layer 2: 进化经验（.codebuddy/memory/evolve/）★ v3.5 新增
    // ═══════════════════════════════════
    
    // 5. 扫描进化经验目录
    evolveFiles = glob(".codebuddy/memory/evolve/*.md")
    FOR each file IN evolveFiles:
        content = readFile(file)
        // 按 ## 分割为独立经验条目
        FOR each entry IN splitByHeading(content):
            IF containsAnyKeyword(entry, keywords):
                memoryContext.push({
                    id: extractId(entry),
                    source: "evolve-memory",
                    summary: extractTitle(entry),
                    content: entry
                })
    
    // ═══════════════════════════════════
    // Layer 3: 应用级经验（归档需求中的经验）★ v3.5 新增 → v3.6 扩展到全阶段
    // ═══════════════════════════════════
    
    // 6. 扫描已归档需求中的相关经验（不再限于 TEST 阶段）
    archiveSummaries = glob("docs/x-flow/completed/*/12_archive_summary.md")
    FOR each summary IN archiveSummaries (最多 3 个最近的):
        content = readFile(summary)
        
        IF phaseName CONTAINS "TEST":
            // TEST 阶段: 提取测试/缺陷/运维类经验
            relevantSections = extractSections(content, 
                ["经验", "踩坑", "测试", "缺陷", "回退", "教训"])
        ELIF phaseName CONTAINS "DESIGN":
            // DESIGN 阶段: 提取设计/架构/技术决策类经验
            relevantSections = extractSections(content,
                ["经验", "技术方案", "设计", "风险", "架构", "依赖"])
        ELIF phaseName CONTAINS "IMPL":
            // IMPLEMENT 阶段: 提取实现/编码/缺陷修复类经验
            relevantSections = extractSections(content,
                ["经验", "实现", "缺陷", "修复", "编码", "踩坑"])
        
        IF relevantSections NOT EMPTY:
            memoryContext.push({
                id: extractReqId(summary),
                source: "archive-experience",
                summary: "归档需求经验: " + extractReqId(summary),
                content: relevantSections
            })
    
    // ═══════════════════════════════════
    // Layer 4: 迭代上下文（仅当 iteratesFrom 存在时）★ v4.0 新增
    // ═══════════════════════════════════
    
    // 7. 如果当前需求是对旧需求的迭代，读取旧需求的完整产物
    IF state.metadata.iteratesFrom:
        iteratedReq = state.metadata.iteratesFrom
        archivePath = "docs/x-flow/completed/{iteratedReq}/"
        
        techDesign = tryReadFile(archivePath + "04_design_tech-design.md")
        changedFiles = tryReadFile(archivePath + "07_impl_changed-files.md")
        defects = tryReadFile(archivePath + "11_test_defects.md")
        
        // 按阶段提取不同维度
        IF phaseName CONTAINS "DESIGN":
            content = extractKeyDecisions(techDesign) + extractArchitecture(techDesign)
        ELIF phaseName CONTAINS "IMPL":
            content = changedFiles + extractImplPatterns(techDesign)
        ELIF phaseName CONTAINS "TEST":
            content = defects + extractTestLessons(techDesign)
        ELSE:
            content = extractSummary(techDesign)
        
        memoryContext.push({
            id: iteratedReq,
            source: "iterated-requirement",
            summary: "迭代来源需求: " + iteratedReq,
            content: content,
            priority: "HIGHEST"  // 迭代上下文优先级最高
        })
    
    RETURN memoryContext
    // → 作为额外上下文传递给 Agent
```

## 3. 全阶段强制自主检索协议（v3.5 新增 → v3.6 全阶段覆盖）

> ⚠️ **核心约束**: DESIGN/IMPLEMENT/TEST 阶段的关键 Phase **不依赖编排器注入**，必须自主执行记忆检索。
> 即使编排器未注入记忆上下文（如跨会话恢复时），Phase 也必须自行检索。
> 这是"双保险"机制：编排器注入 + Phase 自主检索，取并集。

```
function phaseMemoryRecall(state, phaseName):
    
    // Step 1: 检查编排器是否已注入记忆上下文
    injectedMemory = getInjectedMemoryContext()
    
    // Step 2: 无论是否已注入，都执行自主检索
    selfRecalledMemory = recallMemory(state, phaseName)
    
    // Step 3: 合并去重（以 id 为 key）
    allMemory = mergeAndDeduplicate(injectedMemory, selfRecalledMemory)
    
    // Step 4: 强制落盘 — 检索结果必须写入产物
    IF phaseName == "DESIGN_EXPLORE":
        → 检索结果作为内部上下文传递给 Phase 07/08
        → 如果命中依赖管理/架构约定类经验，标记为设计约束
    
    IF phaseName == "DESIGN_ARCHITECT":
        → 写入 04_design_tech-design.md 的「经验记忆参考」章节
        → 每条记忆评估是否影响当前技术方案
    
    IF phaseName == "IMPL_CODE":
        → 写入 06_impl_log.md 的「经验记忆参考」章节
        → 特别关注：依赖管理、DTO 字段对齐、必传参数、NPE 防护等编码经验
    
    IF phaseName == "TEST_PLAN":
        → 写入 08_test_plan.md 的「命中的经验记忆」章节
        → 每条记忆必须映射到至少 1 个测试场景
    
    IF phaseName == "TEST_EXECUTE":
        → 写入 09_test_report.md 的「经验记忆驱动验证」章节
        → 特别关注：启动方式、环境配置、依赖服务等运维类经验
    
    IF phaseName == "TEST_VERDICT":
        → 写入 10_test_acceptance-checklist.md 的「经验记忆覆盖回顾」章节
        → 逐条确认每个命中记忆是否已被测试覆盖
    
    // Step 5: 如果检索结果为空，记录日志
    IF allMemory IS EMPTY:
        LOG "⚠️ {phaseName} 未命中任何进化经验，仅基于上游产物执行"
    
    RETURN allMemory
```

## 4. 应用级经验检索关键词扩展（v3.5 新增）

TEST 阶段除了通用关键词外，还需要检索以下应用/项目特定经验：

| 经验类别 | 检索关键词 | 典型场景 |
|---------|-----------|---------|
| 服务启动 | `启动`, `spring-boot:run`, `Nacos`, `bootstrap`, `配置中心` | 服务依赖 Nacos 注册中心，需要远程启动 |
| 环境配置 | `环境`, `配置`, `profile`, `端口`, `数据库连接` | 测试环境特殊配置要求 |
| 依赖服务 | `依赖`, `下游服务`, `RPC`, `Dubbo`, `Feign` | 外部依赖不可用时的处理方式 |
| 编译构建 | `编译`, `Maven`, `Gradle`, `依赖冲突`, `版本` | 特定模块的编译注意事项 |
| 历史缺陷 | `缺陷`, `回退`, `阻断`, `回归`, `修复` | 同类需求的历史缺陷模式 |
| 测试方法 | `E2E`, `curl`, `测试脚本`, `mock`, `测试数据` | 项目特定的测试方法和工具 |

## 5. 记忆流转闭环

```
用户纠正/告知经验 → 保存到 memory/ → index.json 索引
        ↓
飞轮 executePhase → Step 4.5 recallMemory() → 匹配关键词
        ↓                                        ↓
        ↓                    ┌── DESIGN Phase 自主检索 → 设计约束 → tech-design.md
        ↓                    ├── IMPLEMENT Phase 自主检索 → 编码约束 → impl-log.md  
        ↓                    └── TEST Phase 自主检索 → 测试场景 → test-plan/report
        ↓
Agent 执行时获得相关经验上下文 → 避免重复犯错 → 更好的产出
        ↓
ARCHIVE 阶段沉淀新经验 → 记忆库持续增长 → 飞轮越转越聪明 🔄
        ↑
全阶段双保险 → 编排器注入 + Phase 自主检索 → 跨会话不丢失 ★ v3.6
        ↑
Layer 4 迭代上下文 → 旧需求产物注入 → 迭代不偏差 ★ v4.0
```
