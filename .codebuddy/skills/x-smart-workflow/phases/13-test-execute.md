# Phase 13: TEST_EXECUTE — 编译验证 + 服务启动 + E2E 实际运行 ★ 支持 Agent Teams

> **Agent**: 05-test-agent.md | **搜索预算**: 20 | **Teams**: ★ 条件触发
> **v3.5 升级**: 新增强制自主检索步骤，特别关注启动/部署/环境类经验

## Agent Teams 触发条件

```
IF 变更文件数 >= 8 OR 关键端到端链路数 >= 3:
    → Teams 模式: 每个 Team Member 负责一组变更文件或一条关键链路的验证
ELSE:
    → 单 Agent 模式

降级: Teams 创建失败 → Task 串行模式
```

## 执行清单

1. **强制自主检索进化经验**（v3.5 升级 — 双保险机制）
   ```
   ⚠️ 核心约束: 不依赖编排器注入，Phase 必须自主执行记忆检索
   ⚠️ 特别关注: 启动方式、环境配置、依赖服务等运维类经验
   
   Step 1.1: 读取 references/test-memory-e2e-spec.md（测试原则）
   Step 1.2: 读取 TEST_PLAN 中的经验记忆映射、验收追踪设计与 E2E 场景
   Step 1.3: 执行三层记忆检索（详见 modules/memory-recall.md）:
       Layer 1 — 飞轮内部记忆（.codebuddy/memory/index.json）
       Layer 2 — 进化经验（.codebuddy/memory/evolve/*.md）
       Layer 3 — 归档需求经验（docs/x-flow/completed/*/12_archive_summary.md）
       
       ★ 重点检索关键词（运维/部署类）:
       "启动", "spring-boot:run", "Nacos", "bootstrap", "配置中心",
       "环境", "端口", "数据库", "依赖", "RPC", "编译", "Maven"
   
   Step 1.4: 合并编排器注入的记忆（如有）+ 自主检索结果，去重
   Step 1.5: 将命中的运维/部署类经验应用到 Step 3（服务启动）
       例如: 如果经验记忆指出某项目需要远程 Nacos 启动，
             则 Step 3.1 必须使用对应的启动方式
   ```

2. **编译验证（必须执行 — 失败即阻断）**
   ```
   Step 2.1: 识别项目构建工具（Maven / Gradle / npm 等）
   Step 2.2: 执行编译命令:
       - Java/Maven: mvn compile -f {pom.xml路径}
       - Java/Gradle: gradle compileJava
       - Node: npm run build
       - 其他: 根据项目类型选择
   Step 2.3: 记录编译结果:
       IF 编译成功:
           → 记录 PASS + 编译日志摘要
           → 继续 Step 3
       IF 编译失败:
           → 记录 FAIL + 完整错误日志
           → 编译失败视为 🔴 阻断级缺陷，回退到 IMPL 阶段修复
           → ❌ 不允许跳过编译失败继续后续步骤
   ```

3. **服务启动 + E2E 实际运行（必须执行 — 禁止降级为静态推演）**
   ```
   ⚠️ 核心约束: 必须启动服务并发送真实请求。禁止降级为静态链路推演。
   ⚠️ 启动失败视为 🔴 阻断级缺陷，必须回退到 IMPL 阶段修复。

   Step 3.1: 识别服务启动方式:
       - Spring Boot: mvn spring-boot:run 或 java -jar
       - Node: npm start / npm run dev
       - 前端 h5 项目（Vite/Webpack）: npx vite / npm run dev
       - 其他: 根据项目类型选择
   
   Step 3.2: 启动服务（后台运行）:
       - 设置合理超时（如 60s）
       - 监控启动日志，等待 "Started" 或类似成功标志
   
   Step 3.3: 判断启动结果:
       IF 启动成功:
           → 进入 Step 3.4（后端）或 Step 3.4b（前端 h5）
       IF 启动失败（端口冲突/依赖缺失/配置错误等）:
           → 记录具体失败原因和错误日志
           → 视为 🔴 阻断级缺陷，回退到 IMPL 阶段修复
           → ❌ 禁止降级为静态链路推演
       IF 需要外部依赖（如 Nacos/数据库/下游服务不可用）:
           → 记录依赖缺失原因
           → 视为 🔴 阻断级缺陷（环境/配置类），回退到 IMPL 阶段修复
           → ❌ 禁止降级为静态链路推演
   
   Step 3.4: 发送真实 HTTP 请求（后端 API 项目）:
       FOR each E2E 场景 IN test-plan.md:
           - 构造请求（URL、Headers、Body）
           - 发送请求（curl / httpie / 终端命令）
           - 记录完整请求和响应
           - 验证响应是否符合预期
           - 标记 PASS / FAIL
       
       完成后关闭服务进程
   
   Step 3.4b: 前端 h5 项目的浏览器验证（v4.3.2 新增）:
       IF 项目为前端 h5/SPA 项目:
           - 使用 preview_url 工具打开目标页面 URL
           - 如涉及特定路由页面，打开对应路由（从 src/router/ 获取路由信息）
           - 检查 Vite/Webpack 终端输出是否有编译错误
           - 检查页面是否正常渲染（非白屏、非报错页）
           - 如有 Vite overlay 错误弹窗 → 记录为 FAIL，截取错误信息
           - 如有控制台报错 → 记录为 FAIL，截取错误信息
           - 记录验证证据（服务器启动日志 + 页面状态 + 错误信息）
           - 验证结果写入测试报告的「前端浏览器验证」章节
           
       完成后关闭开发服务器进程
   ```

4. **代码审查（静态检查）**
   ```
   FOR each 变更文件 IN changed-files.md:
       □ 编译语法正确性
       □ 包名/类名符合规范
       □ @changelog 和 @author 标注
       □ SQL 无拼接
       □ Controller 有 @Valid
       □ 异常处理符合约定
       □ 无硬编码敏感信息
   ```

5. **逻辑审查（对照设计）**
   ```
   FOR each 功能点 IN PRD:
       □ 是否有对应实现代码
       □ 核心逻辑是否与 tech-design.md 一致
       □ 接口签名是否与设计一致
       □ 数据库操作是否与 DDL 一致
   ```

6. **经验记忆驱动的端到端验证补充**
   ```
   ⚠️ Step 3 已通过实际运行验证了 E2E 场景，此步骤仅补充 Step 3 未覆盖的场景
   ⚠️ 所有 E2E 场景必须通过实际运行验证，不允许静态推演

   FOR each E2E 场景 IN test-plan.md:
       IF 已在 Step 3.4 中实际运行验证:
           → 使用 Step 3.4 的结果（PASS/FAIL）
       ELSE:
           → 补充构造请求并发送真实 HTTP 请求
           → 记录完整请求和响应
           → 标记 PASS / FAIL
           → ❌ 禁止使用静态链路推演替代实际运行
   ```

7. **生成 `09_test_report.md`**
   ```markdown
   # 测试报告 — {REQ-ID}
   
   ## 执行摘要
   - 总体结论: PASS / FAIL / WARN / BLOCKED
   - 覆盖的验收项: {passed}/{total}
   - E2E 场景: 通过 {EP} / 失败 {EF} / 警告 {EW}
   
   ## 编译验证
   - 编译工具: {Maven/Gradle/npm}
   - 编译命令: {实际执行的命令}
   - 编译结果: PASS / FAIL
   - 编译日志摘要: {关键输出}
   
   ## 服务启动验证
   - 启动命令: {实际执行的命令}
   - 启动结果: SUCCESS / FAILED
   - 失败原因: {如果失败，记录具体原因}
   
   ## 单元测试 / 测试脚本执行
   - 状态: PASS / FAIL / BLOCKED / WARN
   - 说明: ...
   
   ## 静态与逻辑验证
   - ...
   
   ## 端到端测试结果
   ### E2E-001: {标题}
   - 来源记忆: {LT/EV/ST ID 或 "PRD关键路径"}
   - 验证方式: ACTUAL_RUN
   - 结论: PASS / FAIL / WARN
   - 关键证据: {请求/响应截取、编译日志、启动日志}
   - 问题: ...
   - 建议: ...
   
   ## 验收项证据索引
   | 验收项 | 对应用例/场景 | 结果 | 证据 |
   |-------|--------------|------|------|
   | AC-001 | TC-001 / E2E-001 | PASS | {请求/响应日志} |
   | AC-002 | TC-003 / E2E-002 | FAIL | {请求/响应日志 + 错误信息} |
   
   ## 缺陷与风险摘要
   - 缺陷数: {D}
   - 遗留风险: ...
   ```

## 完成条件

- ✅ 编译验证已执行且通过
- ✅ 服务已成功启动
- ✅ 所有 E2E 场景已通过实际运行验证（PASS/FAIL）
- ✅ 所有变更文件已审查
- ✅ 所有测试用例已执行或说明阻塞原因
- ✅ `09_test_report.md` 已生成
- ✅ 测试报告已包含验收项证据索引（含请求/响应日志）

## 约束

- 搜索预算 20 次
- 不修改代码（只做验证）
- 单元测试通过不能直接判定整体通过，必须结合 E2E 结果给出结论
- 测试报告必须能支撑后续 Phase 14 回填验收清单
- **E2E 禁止静态推演（v3.1 升级）**: 不允许跳过编译和服务启动步骤。不允许降级为静态链路推演。编译失败或服务无法启动视为 🔴 阻断级缺陷，必须回退到 IMPL 阶段修复。
- **E2E 只有 PASS 和 FAIL（v3.1 升级）**: 不再使用 `INFERRED` 标记。所有 E2E 场景必须通过实际运行验证，结论只有 `PASS` 和 `FAIL` 两种。
- **启动失败即阻断（v3.1 升级）**: 编译失败、服务启动失败、依赖缺失等均视为 🔴 阻断级缺陷，不允许绕过。
