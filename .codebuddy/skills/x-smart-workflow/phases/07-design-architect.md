# Phase 07: DESIGN_ARCHITECT — 技术设计 + 风险评估 ★ 支持 Agent Teams

> **Agent**: 03-design-agent.md（资深架构师） | **搜索预算**: 0（使用 Phase 06 结果） | **Teams**: ★ 条件触发

## Agent Teams 触发条件

```
IF 任务涉及 ≥3 个独立模块 OR 跨服务需求:
    → Teams 模式: 每个 Team Member 负责一个服务/模块的设计
ELSE:
    → 单 Agent 模式
```

## 执行清单

1. **强制自主检索进化经验**（v2.4 新增 → v3.6 升级为自主三层检索）
   > ⚠️ **双保险机制**: 即使编排器已注入记忆上下文，本 Phase 仍必须自主执行三层检索（详见 `modules/memory-recall.md`），取并集去重后使用。
   
   ```
   // 执行 recallMemory(state, "DESIGN_ARCHITECT")
   
   // Layer 1: 飞轮内部记忆
   读取 .codebuddy/memory/index.json
   提取关键词: state.metadata.keywords + 涉及项目名 + "架构" + "设计" + "技术方案"
   匹配 Score >= 3 的记忆条目 → 加载为设计约束上下文
   ⚠️ 特别关注: 依赖管理经验、架构约定、历史技术决策
   
   // Layer 2: 进化经验
   扫描 .codebuddy/memory/evolve/*.md
   按关键词匹配相关纠正记录和踩坑经验
   ⚠️ 重点: 设计决策类纠正、接口设计约定、性能相关经验
   
   // Layer 3: 归档需求经验
   扫描 docs/x-flow/completed/*/12_archive_summary.md（最近 3 个）
   提取与当前需求相关的技术方案、风险处理经验
   
   // 强制落盘: 检索结果写入 04_design_tech-design.md 的「经验记忆参考」章节
   ```

2. **读取全局 Rules** — `.codebuddy/rules/global/RULE.mdc`

3. **读取 Agent Rules** — `.codebuddy/rules/design-agent/RULE.mdc`（如有）

4. **基于探索结果生成技术设计文档**（v4.2 升级 — 多端架构支持）
   ```markdown
   # 技术设计 — {需求标题}
   
   ## 1. 需求摘要
   ## 2. 现有代码分析
   ### 2.1 相关类和模块
   ### 2.2 现有模式识别
   ## 3. 技术方案
   ### 3.1 整体方案
   ### 3.2 数据库设计（如需要）
   ### 3.3 接口设计
   ### 3.4 核心逻辑
   ### 3.5 多端架构设计（v4.2 新增 — 涉及多端时必须输出）
   #### 3.5.1 涉及端清单
   | 端 | 技术栈 | 项目目录 | 主要改动 |
   #### 3.5.2 前后端接口契约
   > API Path / Method / Request / Response / 错误码约定
   #### 3.5.3 各端技术方案
   > 按端分别描述核心实现方案（后端 DDD 分层、前端组件化、小程序页面结构等）
   #### 3.5.4 跨端数据流
   > 描述数据从后端到各前端的流转路径和转换逻辑
   ## 4. 影响评估
   ## 5. 技术决策记录 (ADR)
   ## 6. 风险评估（v2.5 新增）
   ### 6.1 风险清单
   ### 6.2 风险矩阵
   ### 6.3 应对措施
   ```
   
   > ⚠️ **§3.5 多端架构设计**: 仅当需求涉及 ≥2 个端（后端+前端/小程序等）时才输出此章节。单端需求跳过。

5. **风险评估**（v2.5 升级 — 完整评估框架）

   ### 5.1 风险识别 — 八维度扫描
   
   对每个技术方案要素执行以下维度扫描：
   
   | # | 维度 | 检查内容 | 典型风险 |
   |---|------|---------|---------|
   | 1 | 技术可行性 | 方案是否依赖未验证的技术/框架版本 | `technical` |
   | 2 | 性能与资源 | 数据量、并发、内存、超时 | `performance` |
   | 3 | 外部依赖 | 第三方服务可用性、接口稳定性、版本兼容 | `dependency` |
   | 4 | 数据一致性 | 跨服务数据同步、事务边界、幂等性 | `technical` |
   | 5 | 安全合规 | 敏感数据暴露、权限控制、SQL 注入 | `security` |
   | 6 | 集成风险 | 与现有系统的兼容性、接口契约变更 | `integration` |
   | 7 | 需求模糊 | PRD 中未明确的设计点、多种理解的业务规则 | `requirement` |
   | 8 | 架构决策 | 存在多种方案且影响深远的技术选型 | `design` |
   
   ### 5.2 风险分类与评级
   
   **风险分类（8 类）**:
   ```
   technical     — 技术风险（可行性、兼容性、数据一致性）
   performance   — 性能风险（并发、内存、超时、数据量）
   design        — 设计风险（架构决策不确定性、方案权衡）
   dependency    — 依赖风险（外部服务、第三方库、版本）
   integration   — 集成风险（与现有系统的兼容性、接口契约）
   security      — 安全风险（敏感数据、权限、注入）
   requirement   — 需求风险（PRD 模糊点、业务规则不明确）
   resource      — 资源风险（团队能力、时间、基础设施）
   ```
   
   **严重度评级**:
   ```
   high   — 可能导致方案不可行或重大返工（必须处理才能继续）
   medium — 可能增加工作量或引入已知缺陷（建议处理，可延迟）
   low    — 影响有限，有明确的简单应对方案（记录即可）
   ```
   
   **概率评级**:
   ```
   likely    — 很可能发生（>70%）
   possible  — 可能发生（30%~70%）
   unlikely  — 不太可能发生（<30%）
   ```
   
   ### 5.3 风险处理策略
   
   每个风险必须选择一种处理策略并给出具体措施：
   
   | 策略 | 说明 | 适用场景 |
   |------|------|---------|
   | **规避** (avoid) | 修改方案消除风险 | 方案可替换，high 风险 |
   | **缓解** (mitigate) | 降低发生概率或影响 | 有具体技术手段 |
   | **转移** (transfer) | 转移给用户/其他团队处理 | 超出 AI 能力范围 |
   | **接受** (accept) | 记录风险，暂不处理 | low 风险，成本过高 |
   | **待定** (pending) | 需要用户决策 | 需求模糊，多种选择 |
   
   ### 5.4 风险记录到 risks.json
   
   ```json
   {
     "id": "RISK-DA{序号}",
     "phase": "DESIGN_ARCHITECT",
     "severity": "high|medium|low",
     "probability": "likely|possible|unlikely",
     "category": "technical|performance|design|dependency|integration|security|requirement|resource",
     "description": "风险描述",
     "impact": "如果发生，对项目的具体影响",
     "mitigation": "应对措施详述",
     "strategy": "avoid|mitigate|transfer|accept|pending",
     "status": "open|mitigated|resolved|accepted|pending_decision",
     "needsUserDecision": true/false,
     "userQuestion": "需要用户回答的问题（如果 needsUserDecision=true）",
     "alternatives": ["备选方案1", "备选方案2"],
     "reportedAt": "首次向用户报备时间（ISO-8601）",
     "discussionStatus": "not_needed|pending|in_progress|closed",
     "discussionSummary": "风险讨论结论摘要",
     "userDecision": "用户最终选择或确认意见",
     "createdAt": "ISO-8601"
   }
   ```
   
   ### 5.5 即时报备 — 设计完成后立刻发起技术澄清（CRITICAL）
   
   **风险不是等到 Phase 08 才统一展示，而是 Phase 07 一完成就立刻报备**：
   
   ```
   FOR each risk IN 当前设计识别出的风险:
       → 立即追加到 risks.json
       
       IF severity == "high"
          OR needsUserDecision == true
          OR strategy IN ["pending", "transfer"]:
           risk.reportedAt = now()
           risk.discussionStatus = "pending"
           → 立刻向用户发起「设计风险报备 + 技术澄清」
       ELSE:
           risk.discussionStatus = "not_needed"
   
   IF 存在 discussionStatus == "pending" 的风险:
       → 在 Phase 07 结束后立即 HALT
       → 暂停在 DESIGN_ARCHITECT，不进入 Phase 08
       → 等待用户确认处理措施/备选方案/接受方式
   ELSE:
       → 自动流转到 Phase 08
   ```
   
   **报备格式**：
   
   ```markdown
   ## ⚠️ 设计风险报备 — {需求标题}
   
   以下风险已写入 `risks.json`，需要您参与技术澄清：
   
   **{RISK-ID}** | {category} | {severity}
   - **描述**: {description}
   - **影响**: {impact}
   - **建议方案**: {recommendedOption}
   - **备选方案**:
     1. {方案 A} — {优缺点}
     2. {方案 B} — {优缺点}
   - **我建议**: {推荐动作}
   - **请确认**: 采纳建议 / 选择备选 / 提供其他处理方式
   ```
   
   ### 5.6 技术澄清结果回写
   
   ```
   IF 用户完成风险讨论:
       → 更新 risks.json.userDecision
       → 更新 risks.json.discussionSummary
       → 更新 risks.json.discussionStatus = "closed"
       → 根据用户意见更新 tech-design.md §6 和对应设计章节
       
       IF 用户要求修改方案:
           → 回到当前设计上下文修订技术方案
           → 重新评估新增/变更风险
   ```

6. **输出** `04_design_tech-design.md` + 更新 `risks.json` +（必要时）发起即时技术澄清

## tech-design.md 风险评估章节模板（v2.5）

```markdown
## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | technical | medium | possible | 描述 | mitigate | 措施 | open |
| RISK-DA002 | requirement | high | likely | 描述 | pending | 需用户确认 | pending_decision |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |  🔴🔴   |   🔴     |   🟡
medium  |  🔴     |   🟡     |   🟢
low     |  🟡     |   🟢     |   🟢

🔴 = 必须处理（avoid/mitigate）
🟡 = 建议处理（mitigate/accept with monitoring）
🟢 = 记录即可（accept）
```

### 6.3 需要用户决策的风险

> ⚠️ 以下风险需要您的确认才能确定最终方案：

**RISK-DA002** — {风险描述}
- **影响**: {具体影响}
- **建议**: {推荐方案}
- **备选**: 
  1. {方案 A} — {优缺点}
  2. {方案 B} — {优缺点}
- **请选择处理方式**: 采纳建议 / 选择备选 / 提供其他方案

### 6.4 已缓解的风险

{已有明确应对措施的风险列表}
```

## 完成条件

- ✅ tech-design.md 已生成（含 §6 风险评估章节）
- ✅ 所有风险已评估（八维度扫描）并分类
- ✅ high 风险已标注需用户决策（needsUserDecision: true）
- ✅ risks.json 已更新（追加本阶段发现的所有风险）
- ✅ 每个风险都有应对策略和具体措施

## 约束

- 不写代码
- 遵循全局 Rules 中的项目架构约定
- 标注不确定的设计点为「待确认」
- **风险不可遗漏**: 八维度扫描必须逐一检查
- **风险必须即时入库**: 识别后立即写入 `risks.json`，不可滞后到 Phase 08
- **high / pending 风险必须沟通**: 不可静默接受 high 级别风险，也不可把待决策风险留到任务拆分后再问
- **Phase 08 前置条件**: 所有 `discussionStatus=pending|in_progress` 的风险必须先完成讨论或明确接受方式
- **风险 ID 格式**: `RISK-DA{三位序号}`（DA = Design Architect）
