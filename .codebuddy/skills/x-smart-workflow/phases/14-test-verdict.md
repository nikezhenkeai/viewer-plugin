# Phase 14: TEST_VERDICT — 验收清单 + 缺陷判定 + E2E 质量结论

> **Agent**: 05-test-agent.md | **搜索预算**: 0 | **Teams**: 否
> **v3.5 升级**: 新增自主检索步骤，确保经验记忆覆盖回顾完整

## 执行清单

1. **自主检索进化经验 + 汇总测试报告**（v3.5 升级）
   ```
   Step 1.1: 执行三层记忆检索（详见 modules/memory-recall.md）
       → 确保经验记忆覆盖回顾的完整性
       → 与 Phase 12/13 的检索结果交叉验证
   Step 1.2: 从 09_test_report.md 提取所有 FAIL / WARN / BLOCKED 项
   Step 1.3: 单独汇总单元测试、静态验证、E2E 测试、经验记忆命中项
   Step 1.4: 读取 03_clarify_prd-refined.md 中的验收标准，准备逐条回填
   ```

2. **生成 `10_test_acceptance-checklist.md`**
   ```markdown
   # 验收清单 — {REQ-ID}
   
   ## 总体结论
   - 结论: ACCEPT / MODIFY / BLOCKED
   - 通过验收项: {passed}/{total}
   - 关键用户路径覆盖: {covered}/{expected}
   
   ## 验收项逐条回填
   | 验收项 | 测试用例/场景 | 状态 | 证据 | 遗留风险 |
   |-------|--------------|------|------|--------|
   | AC-001 | TC-001 / E2E-001 | PASS | {请求/响应日志} | 无 |
   | AC-002 | TC-003 / E2E-002 | FAIL | {请求/响应日志 + 错误信息} | 需修复 |   
   ## 经验记忆覆盖回顾
   - 命中记忆: {memoryHits}
   - 已覆盖: {covered}
   - 未覆盖: {uncovered}
   
   ## 质量结论
   - E2E 验证统计: 全部通过实际运行验证（PASS {P} 个 / FAIL {F} 个）
   - 哪些问题是单元测试未暴露、但 E2E 暴露的: ...
   - 哪些链路仍需补测或修复: ...   ```

3. **生成缺陷记录**（如有缺陷）
   ```markdown
   # 缺陷记录 — {REQ-ID}
   
   | # | 严重度 | 类别 | 描述 | 来源 | 关联 AC/E2E | 文件 | 根因 |
   |---|--------|------|------|------|-------------|------|------|
   ```
   - 缺陷文件路径固定为 `11_test_defects.md`

4. **缺陷判定和路由**
   ```
   IF 有 🔴 阻断级缺陷:
       判断缺陷类型:
       
       IF 架构级缺陷（接口设计错误/DDL 问题/配置错误）:
           → 回退到 Phase 09 (IMPL_ARCHITECT_BACKEND)
           → 从检查点恢复（重新搭建骨架）
       
       ELSE（业务逻辑缺陷 / E2E 链路断裂 / 回归问题）:
           → 回退到 Phase 10 (IMPL_CODE)
           → 检查点不动，只修复业务代码
       
       记录到:
         - state.evolution.retries
         - risks.json (category: "retry")
       
       // ★ v4.3 新增: 缺陷回退企微通知
       企微通知（加载 modules/notify-dispatch.md）:
         - 事件类型: defect_rollback
         - 读取 .codebuddy/config/notify-config.json
         - 如未配置/未启用/未订阅 → 静默跳过
         - 如已配置 → 构造缺陷回退消息（需求 ID、缺陷级别、缺陷数量、回退目标、缺陷列表）
         - 执行 curl 发送
         - 失败 → 记录 daily 日志，不中断
   
   ELIF 有 🟡 严重级缺陷:
       → 向用户展示缺陷，等待决策:
         1. MODIFY — 回退到 Phase 10 修复
         2. ACCEPT — 标注为已知问题
         3. SKIP — 忽略
   
   ELSE (全部通过或仅 🟢 一般):
       → 向用户展示验收清单和测试报告:
         1. ACCEPT — 进入 Phase 15 (ARCHIVE)
         2. MODIFY — 补充测试或指出问题
   ```

5. **企微通知**（加载 `modules/notify-dispatch.md`）
   - 事件类型: `halt`
   - 读取 `.codebuddy/config/notify-config.json`
   - 如未配置或未启用或未订阅 `halt` 事件 → 静默跳过
   - 如已配置 → 构造 HALT 通知消息（需求 ID、当前阶段 TEST_VERDICT Phase 14、Agent 05-test-agent、产物清单含测试报告和验收清单、测试结果摘要）
   - 执行 `curl -s -m 10 -X POST '{webhookUrl}' -H 'Content-Type: application/json' -d '{"msgtype":"markdown","markdown":{"content":"{消息内容}"}}'`
   - 发送失败 → 记录到 `.codebuddy/memory/daily/{YYYY-MM-DD}.md`，不中断流水线

6. **展示产物摘要**
   ```markdown
   ## ✅ 阶段完成: TEST (Phase 14/15)
   
   ### 📦 本阶段产物
   - 测试计划: `08_test_plan.md`
   - 测试报告: `09_test_report.md`
   - 验收清单: `10_test_acceptance-checklist.md`
   - 缺陷记录: `11_test_defects.md`（如有缺陷）
   
   ### 📊 测试结果
   - 单元测试/脚本: {unitStatus}
   - E2E 场景: 通过 {EP} / 失败 {EF} / 警告 {EW}
   - 验收项: 通过 {AP} / 失败 {AF} / 风险 {AW}
   
   ### 经验记忆命中回顾
   - 命中数: {memoryHits}
   - 已覆盖: {covered}
   - 未覆盖: {uncovered}
   
   ### 缺陷摘要（如有）
   {缺陷列表}
   
   ### ⏭️ 下一阶段预览
   - 下一阶段: **ARCHIVE_COMPLETE** — 归档 + Rules 进化 + 物理归档
   - 预计操作: 生成归档摘要，提取进化经验，更新 Rules
   
   ---
   **请确认是否继续:**
   1. 🟢 **继续** — 进入 ARCHIVE 阶段
   2. 📝 **修订** — 我想修复缺陷或补充测试
   3. ⏸️ **暂停** — 暂停工作流，稍后通过 `/x-flow:resume` 恢复
   ```
   
   🛑 HALT: 展示摘要后必须等待用户确认，不得自动进入 ARCHIVE

## 完成条件

- ✅ `10_test_acceptance-checklist.md` 已生成
- ✅ 缺陷记录已生成（如有）
- ✅ 回退/通过决策已执行
- ✅ `state.evolution.retries` 和 `risks.json` 已更新（如有回退）
- ✅ 测试结论已明确说明 E2E 覆盖情况和验收项覆盖情况

## 约束

- 不修改代码
- 🔴 阻断缺陷强制回退，不允许 SKIP
- 每个缺陷必须标注责任 Agent、根因分类和来源（PRD / 单元测试 / E2E / 经验记忆）
- 验收清单中的每一行都必须能回溯到 `09_test_report.md` 的证据
- **所有 E2E 场景必须实际运行验证（v3.1 升级）**: 验收清单中不允许出现 `INFERRED` 标记。所有 E2E 场景必须通过实际运行验证，结论只有 `PASS` 和 `FAIL`。
- **编译/启动失败视为阻断（v3.1 升级）**: 如果编译验证失败或服务无法启动，视为 🔴 阻断级缺陷，必须回退修复。