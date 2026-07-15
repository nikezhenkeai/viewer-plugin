# Phase 11: IMPL_SELF_CHECK — 实现自检

> **Agent**: 04-implement-agent.md | **搜索预算**: 0 | **Teams**: 否

## 执行清单

1. **汇总所有变更文件**
   - 从 impl-log.md 中提取所有 ADD/MODIFY/DELETE 记录
   - 对比 Phase 09 骨架变更和 Phase 10 业务变更
   - ★ **多轮恢复合并（v4.1 新增）**: 如果 Phase 10 经历过主动 HALT 后恢复（`state.phases.IMPL_CODE.implProgress` 存在），需合并所有恢复轮次的变更记录，确保 changed-files.md 包含全部变更文件（去重）

3. **编码规范全量检查**（v4.2 多端适配）

   > 根据变更文件所属端分组，选择对应规范检查:

   **后端文件**:
   ```
   FOR each 后端变更文件:
       □ 编译语法合理性
       □ 包名符合项目规范
       □ `@changelog` 标注完整 — 逐项检查:
         ├─ 是否存在 <!-- @changelog --> / <!-- /@changelog --> 标记对
         ├─ 是否为 HTML <table> 格式（版本 | 变更说明 | 关联 三列）
         ├─ `关联` 列是否同时包含 REQ: {当前 REQ-ID} 和 TECH: {tech-design 章节}
         └─ 缺失任一项 → 标记为「@changelog 不合规」，在 Step 4 就地修复
       □ `@author {git用户名}` 标注正确（必须与 `git config user.name` 一致，禁止使用固定值）
       □ SQL 无拼接（参数化查询）
       □ Controller 有 @Valid 入参校验
       □ 异常处理符合项目约定
       □ 无硬编码敏感信息
       □ 外部输入有空值/边界检查
   ```
   
   **前端文件**:
   ```
   FOR each 前端变更文件:
       □ 文件头部 @changelog 注释完整（JS/TS 格式）
       □ 组件/文件命名符合项目规范
       □ ESLint / Prettier 规范通过（无 lint error）
       □ 组件 props 有类型定义
       □ API 调用通过统一 service 层
       □ 样式作用域隔离
       □ 异步操作有 loading/error 处理
       □ 无硬编码敏感信息
   ```
   
   **小程序文件**:
   ```
   FOR each 小程序变更文件:
       □ 文件头部 @changelog 注释完整（JS 格式）
       □ 页面/组件命名符合项目规范
       □ app.json / 分包配置正确
       □ setData 调用最小化
       □ API 调用通过统一 service 层
       □ 样式使用 rpx 适配
       □ 接口请求有 loading 和错误处理
       □ 无硬编码敏感信息
   ```

4. **前端运行验证（h5 项目自动检查）**（v4.3.2 新增）

   > 仅当变更文件涉及前端/h5 项目时执行。目的是在进入 TEST 之前，提前发现页面级别的致命错误。

   ```
   IF 变更文件包含前端文件（.vue/.tsx/.jsx/.ts/.js/.css/.html）:
   
       Step 4.1: 识别前端项目入口
           - 从 changed-files / impl-log 中定位 h5 项目目录（如 packages/scene-operator-template/h5）
           - 检查是否存在 package.json 和开发服务器配置（vite.config / webpack.config）
   
       Step 4.2: 启动开发服务器
           - 确认依赖已安装（如需要则执行 npm install）
           - 执行 npm run dev / npx vite 等启动命令（后台运行）
           - 等待服务器就绪（监控终端输出中的 localhost URL）
           - 如果启动失败 → 记录错误到 impl-log.md，标记为待修复问题
   
       Step 4.3: 打开浏览器验证
           - 使用 preview_url 工具打开目标页面 URL
           - 如果涉及特定路由页面，打开对应路由（如 /#/ecs-viewer）
           - 路由信息可从 src/router/ 目录下的路由配置文件中获取
   
       Step 4.4: 检查页面状态
           - 观察 Vite/Webpack 终端输出是否有编译错误
           - 检查页面是否正常加载（非空白页、非报错页）
           - 如果页面有 Vite overlay 错误（红色错误弹窗）→ 分析错误原因并修复
           - 如果有控制台报错 → 记录到 impl-log.md
   
       Step 4.5: 修复发现的问题
           - 编译错误 → 立即修复代码
           - 运行时报错 → 分析根因并修复
           - 修复后重新验证（reload 页面或重启服务器）
           - 最终关闭开发服务器（kill 后台进程）
   
       Step 4.6: 记录验证结果到 impl-log.md
           ```markdown
           ## 前端运行验证
           - 项目: {h5 项目路径}
           - 开发服务器: {vite/webpack} @ {URL}
           - 页面: {验证的页面路由}
           - 编译状态: PASS / FAIL（已修复）
           - 页面渲染: 正常 / 异常（已修复）
           - 控制台错误: 无 / 有（已修复 / 遗留）
           ```
   
   ELSE:
       → 跳过前端运行验证
   ```

4.7. **Lint 自检（强制两步流程）**（v4.4 新增 — EVOL-20260428-001）

   > 仅当变更文件涉及 ESLint 管辖范围（.ts/.tsx/.js/.jsx/.vue）时执行。

   **强制两步流程**：

   ```
   Step 4.7.1: 自动修复（必须先执行）
       ```bash
       npx eslint --fix '<changed-files-glob>'
       ```
       目的：消除 prettier 行宽 / import 排序 / quote-style 等可机械修复规则
   
   Step 4.7.2: 严格验证（修复后必须执行）
       ```bash
       npx eslint '<changed-files-glob>' --max-warnings=0
       ```
       目的：保证零残留，业务代码 0 ERROR 才放行进入 Phase 12
   
   Step 4.7.3: 记录到 impl-log.md
       ```markdown
       ## Lint 自检
       - eslint --fix 自动修复: {N} 处 (prettier/import/quote-style)
       - eslint --check 残留: 0 ERROR
       ```
   ```

   ⚠️ **禁止**仅跑 `--check` 而不跑 `--fix` —— prettier 类确定性问题应在 self-check 内消除，避免流到 Phase 13 被记为 AUTO-FIX 缺陷（污染缺陷分级，淹没真业务缺陷信号）。

   ⚠️ **背景**: 该规则源自 EVOL-20260428-001（REQ-20260427-light-ecs-module Phase 13 连续触发 AUTO-FIX-001/002 行宽缺陷）。

5. **自检修复**（⚠️ @changelog 缺失是高优先级修复项）
   ```
   IF 发现规范问题:
       → 就地修复（不另起阶段）
       → @changelog 缺失/不合规时，按 references/code-indexing-spec.md 模板补写:
         /**
          * {类说明}
          *
          * <!-- @changelog -->
          * <table>
          *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
          *   <tr>
          *     <td>{版本号}</td>
          *     <td>{变更说明}</td>
          *     <td>REQ: {REQ-ID}<br/>TECH: 04_design_tech-design.md §{章节}</td>
          *   </tr>
          * </table>
          * <!-- /@changelog -->
          *
          * @author {git用户名，通过 git config user.name 获取}
          */
       → 记录修复内容到 impl-log.md
   ```

6. **生成最终 `07_impl_changed-files.md`**
   ```markdown
   # 变更文件清单 — {REQ-ID}
   
   | 操作 | 文件路径 | 说明 | 阶段 |
   |------|---------|------|------|
   | ADD | {路径} | {说明} | Phase 09 |
   | MODIFY | {路径} | {说明} | Phase 10 |
   ```

7. **企微通知**（加载 `modules/notify-dispatch.md`）
   - 事件类型: `halt`
   - 读取 `.codebuddy/config/notify-config.json`
   - 如未配置或未启用或未订阅 `halt` 事件 → 静默跳过
   - 如已配置 → 构造 HALT 通知消息（需求 ID、当前阶段 IMPL_SELF_CHECK Phase 11、Agent 04-implement-agent、产物清单含 impl-log 和 changed-files）
   - 执行 `curl -s -m 10 -X POST '{webhookUrl}' -H 'Content-Type: application/json' -d '{"msgtype":"markdown","markdown":{"content":"{消息内容}"}}'`
   - 发送失败 → 记录到 `.codebuddy/memory/daily/{YYYY-MM-DD}.md`，不中断流水线

8. **展示阶段完成摘要**
   ```markdown
   ## ✅ 阶段完成: IMPLEMENT (Phase 11/15)
   
   ### 📦 本阶段产物
   - 实现日志: `06_impl_log.md`
   - 变更清单: `07_impl_changed-files.md`
   - 新增文件: {N} 个
   - 修改文件: {M} 个
   
   ### 📊 关键指标
   - 搜索预算使用: {used}/30（IMPLEMENT 阶段）
   - 自检修复: {K} 处规范问题已修复
   
   ### ⏭️ 下一阶段预览
   - 下一阶段: **TEST_PLAN** — 生成测试计划并执行代码审查
   - 预计操作: 从 PRD 提取验收标准，对变更文件进行静态+逻辑审查
   
   ---
   **请确认是否继续:**
   1. 🟢 **继续** — 进入 TEST 阶段
   2. 📝 **修订** — 我想检查/修改代码（请说明修改意见）
   3. ⏸️ **暂停** — 暂停工作流，稍后通过 `/x-flow:resume` 恢复
   ```
   
   🛑 HALT: 展示摘要后必须等待用户确认，不得自动进入 TEST

## 完成条件

- ✅ 所有变更文件已通过规范检查
- ✅ 前端运行验证已执行（如涉及前端文件）：页面正常渲染、无编译错误、无致命运行时错误
- ✅ Lint 自检已执行两步流程：先 `eslint --fix` 再 `eslint --check`，业务代码 0 ERROR（v4.4 / EVOL-20260428-001）
- ✅ changed-files.md 已生成（最终版）
- ✅ 自检问题已就地修复

## 约束

- 搜索预算为 0（只读取已有变更文件）
- 自检修复不改变架构设计
