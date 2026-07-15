# Phase 08: DESIGN_TASK_SPLIT — 任务拆分

> **Agent**: 03-design-agent.md | **搜索预算**: 0 | **Teams**: 否

## 执行清单

1. **检查风险澄清前置条件**（v2.6 新增）
   ```
   读取 risks.json
   IF 存在 severity=high / needsUserDecision=true / strategy in [pending, transfer]
      且 discussionStatus IN ["pending", "in_progress"]:
       → 不得进入任务拆分
       → 返回 DESIGN_ARCHITECT 继续风险讨论/修订设计
   ```

2. **从技术设计中提取任务**
   - 按功能模块拆分
   - 识别依赖关系
   - 估算复杂度
   - 参考已完成的风险澄清结论，避免把未确认方案直接拆成实现任务

3. **区分架构任务和业务任务，业务任务按端分组**（v4.2 升级）
   ```
   架构类任务（Phase 09 执行）:
     - DDL/数据库变更
     - 接口定义（Java Interface / TypeScript Interface / API 契约）
     - 配置文件变更
     - 项目依赖更新（pom.xml / package.json / project.config.json 等）
   
   业务类任务（Phase 10 执行）— 按端分组:
     后端任务（Backend）:
       - 服务实现（Service / Repository）
       - Controller / API 实现
       - 工具类实现
       - 单元测试
     前端任务（Frontend）:
       - 页面/组件实现（Vue/React/Angular 等）
       - 状态管理（Store/Redux 等）
       - API 调用层（Service/Request）
       - 样式/交互实现
     小程序任务（MiniProgram）:
       - 页面实现（WXML/WXSS/JS）
       - 自定义组件
       - API 调用与数据处理
       - 小程序配置（app.json / 分包等）
   
   ⚠️ 分组规则:
     - 需求仅涉及单端 → 只输出对应端分组，无需标注端类型
     - 需求涉及多端 → 必须按端分组，每组独立标注技术栈
     - 前后端有接口依赖时，后端任务优先级高于前端/小程序
   ```

3. **生成 `05_design_task-breakdown.md`**（v4.2 升级 — 多端分组）
   ```markdown
   ## 架构任务（Phase 09: IMPL_ARCHITECT_BACKEND）
   | # | 任务 | 优先级 | 复杂度 | 涉及模块 | 技术栈 | 状态 |
   
   ## 业务任务（Phase 10: IMPL_CODE）
   
   ### 后端任务（Backend）
   | # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
   
   ### 前端任务（Frontend）  ← 仅涉及前端时输出
   | # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
   
   ### 小程序任务（MiniProgram）  ← 仅涉及小程序时输出
   | # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
   ```
   
   > ⚠️ 仅输出需求涉及的端分组。单端需求无需强制拆分多端。

4. **企微通知**（加载 `modules/notify-dispatch.md`）
   - 事件类型: `halt`
   - 读取 `.codebuddy/config/notify-config.json`
   - 如未配置或未启用或未订阅 `halt` 事件 → 静默跳过
   - 如已配置 → 构造 HALT 通知消息（需求 ID、当前阶段 DESIGN_TASK_SPLIT Phase 08、Agent 03-design-agent、产物清单含技术设计和任务拆分）
   - 执行 `curl -s -m 10 -X POST '{webhookUrl}' -H 'Content-Type: application/json' -d '{"msgtype":"markdown","markdown":{"content":"{消息内容}"}}'`
   - 发送失败 → 记录到 `.codebuddy/memory/daily/{YYYY-MM-DD}.md`，不中断流水线

5. **展示产物摘要**（v2.5 升级 — 增加风险报告）
   ```markdown
   ## ✅ 阶段完成: DESIGN (Phase 08/15)
   
   ### 📦 本阶段产物
   - 技术设计: `04_design_tech-design.md`
   - 任务拆分: `05_design_task-breakdown.md`
     - 架构任务: {A} 个（Phase 09 执行）
     - 业务任务: {B} 个（Phase 10 执行）
   
   ### 📊 关键指标
   - 搜索预算使用: {used}/50（DESIGN 阶段）
   - 技术决策: {N} 个 ADR 记录
   - 风险统计: {total} 个风险（🔴 {high} high / 🟡 {medium} medium / 🟢 {low} low）
   
   ### ⚠️ 风险报告（v2.5 新增）
   
   #### 🔴 需要您决策的风险（{count} 个）
   
   > 以下风险需要您确认处理方式后才能进入实现阶段：
   
   **{RISK-ID}** | {category} | {severity}
   - **描述**: {description}
   - **影响**: {impact}
   - **建议方案**: {推荐方案}
   - **备选方案**:
     1. {方案 A} — {说明}
     2. {方案 B} — {说明}
   - **请选择**: 采纳建议 / 选择备选 / 提供其他方案
   
   #### 🟡 已缓解但建议关注的风险（{count} 个）
   
   | ID | 类别 | 严重度 | 描述 | 应对措施 |
   |----|------|--------|------|---------|
   | {RISK-ID} | {category} | {severity} | {description} | {mitigation} |
   
   #### 🟢 已处理的低风险（{count} 个）
   
   {简要列表或"无低风险"}
   
   ### ⏭️ 下一阶段预览
   - 下一阶段: **IMPL_ARCHITECT_BACKEND** — 架构骨架搭建（DDL/接口/配置）
   - 预计操作: 先搭建骨架代码，再逐任务实现业务逻辑
   
   ---
   **请确认是否继续:**
   1. 🟢 **继续** — 进入 IMPLEMENT 阶段（需先处理所有 🔴 风险）
   2. 📝 **修订** — 我想修改技术设计或任务拆分（请说明修改意见）
   3. ⏸️ **暂停** — 暂停工作流，稍后通过 `/x-flow:resume` 恢复
   ```

   🛑 HALT: 展示摘要后必须等待用户确认，不得自动进入 IMPLEMENT
   
   ⚠️ **风险决策约束**: Phase 08 只允许展示已完成报备/澄清的风险回顾。如果存在 `needsUserDecision=true` 且 `discussionStatus != "closed"` 的风险，必须回到 Phase 07 完成技术澄清。编排器根据用户意见更新 risks.json 中对应风险的 `userDecision`、`discussionSummary`、`status` 和 `mitigation`。

## 完成条件

- ✅ task-breakdown.md 已生成
- ✅ 架构/业务任务已区分
- ✅ 用户决策已记录

## 约束

- 不写代码
- 任务必须有明确的依赖关系
