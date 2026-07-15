# Phase 05: CLARIFY_REFINE — PRD 精化

> **Agent**: 02-clarify-agent.md | **搜索预算**: 0 | **Teams**: 否

## 执行清单

1. **合并澄清结论** 到 PRD
   - 复制原始 `01_init_prd.md` 全部内容
   - 在对应章节合并澄清结论（标注 `[澄清]` 前缀）
   - 补充具体的字段定义、计算公式、边界条件
   - 更新开放问题，将已解决的打勾
   - 如有新增功能点，追加到功能需求章节

2. **生成 `03_clarify_prd-refined.md`**

3. **企微通知**（加载 `modules/notify-dispatch.md`）
   - 事件类型: `halt`
   - 读取 `.codebuddy/config/notify-config.json`
   - 如未配置或未启用或未订阅 `halt` 事件 → 静默跳过
   - 如已配置 → 构造 HALT 通知消息（需求 ID、当前阶段 CLARIFY_REFINE Phase 05、Agent 02-clarify-agent、产物清单）
   - 执行 `curl -s -m 10 -X POST '{webhookUrl}' -H 'Content-Type: application/json' -d '{"msgtype":"markdown","markdown":{"content":"{消息内容}"}}'`
   - 发送失败 → 记录到 `.codebuddy/memory/daily/{YYYY-MM-DD}.md`，不中断流水线

4. **展示产物摘要**
   ```markdown
   ## ✅ 阶段完成: CLARIFY (Phase 05/15)

   ### 📦 本阶段产物
   - 澄清记录: `02_clarify_log.md` — 共 {N} 轮，{M} 个问题
   - 精化 PRD: `03_clarify_prd-refined.md` — 变更 {K} 处

   ### 📋 关键澄清结论
   {列出 3-5 处最重要的澄清结论，以「字段/规则: 明确结论」格式}

   ### ⏭️ 下一阶段预览
   - 下一阶段: **DESIGN_EXPLORE** — 代码库探索，分析现有代码结构
   - 预计操作: 搜索相关代码文件，分析架构模式，准备技术设计

   ---
   **请确认是否继续:**
   1. 🟢 **继续** — 进入 DESIGN 阶段
   2. 📝 **修订** — 我想修改精化后的 PRD（请说明修改意见）
   3. ⏸️ **暂停** — 暂停工作流，稍后通过 `/x-flow:resume` 恢复
   ```

   🛑 HALT: 展示摘要后必须等待用户确认

5. **处理用户决策**
   - 继续/ACCEPT → 流转到 Phase 06
   - 修订/MODIFY → 记录到 evolution.corrections，按修改意见更新 prd-refined.md 后重新确认
   - 暂停/SKIP → state.phaseStatus = "AWAITING_DECISION"，工作流暂停

## 完成条件

- ✅ prd-refined.md 已生成
- ✅ 用户决策已记录

## 约束

- 不修改原始 `01_init_prd.md`
- 用户纠正必须记录到 evolution.corrections
- 展示产物摘要后必须 HALT，等待用户确认
