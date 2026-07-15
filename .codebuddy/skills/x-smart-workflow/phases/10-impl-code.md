# Phase 10: IMPL_CODE — 业务代码实现 ★ 支持 Agent Teams

> **Agent**: 04-implement-agent.md | **搜索预算**: 20 | **Teams**: ★ 条件触发

## Agent Teams 触发条件（v4.1 升级）

```
IF 待实现的业务任务 >= 3 AND 存在独立模块:
    → Teams 模式: 每个 Team Member 负责一组无依赖的任务
    → 通信: 通过 send_message 同步接口变更
ELIF 待实现的业务任务 < 3 BUT 预估总代码量 >= 200 行:
    → Teams 模式: 按文件分组分配给不同 Member
ELSE:
    → 单 Agent 模式

降级: Teams 创建失败 → Task 串行模式
```

## 执行清单

1. **强制自主检索进化经验**（v2.4 新增 → v3.6 升级为自主三层检索）
   > ⚠️ **双保险机制**: 即使编排器已注入记忆上下文，本 Phase 仍必须自主执行三层检索（详见 `modules/memory-recall.md`），取并集去重后使用。
   
   ```
   // 执行 recallMemory(state, "IMPL_CODE")
   
   // Layer 1: 飞轮内部记忆
   读取 .codebuddy/memory/index.json
   提取关键词: state.metadata.keywords + 涉及项目名 + "编码" + "实现"
   匹配 Score >= 3 的记忆条目 → 加载为编码约束上下文
   ⚠️ 特别关注: 依赖管理（如 proxy 项目不引入源业务依赖）、编码风格、踩坑经验
   
   // Layer 2: 进化经验
   扫描 .codebuddy/memory/evolve/*.md
   按关键词匹配相关纠正记录（如 DTO 字段对齐、必传参数、NPE 防护等）
   
   // Layer 3: 归档需求经验
   扫描 docs/x-flow/completed/*/12_archive_summary.md（最近 3 个）
   提取与当前需求相关的实现经验、缺陷修复教训
   
   // 强制落盘: 检索结果记录在 06_impl_log.md 的「经验记忆参考」章节
   // 如果检索结果为空，记录: "⚠️ 实现阶段未命中进化经验"
   ```

2. **加载编码索引原则并准备写入上下文**（v2.6 → v2.6.1 强化）
   ```
   读取 references/code-indexing-spec.md
   记住当前 REQ-ID 和 tech-design 对应章节
   
   ⚠️ 搜索时: 在大代码库中优先扫描 `@changelog` / `REQ` / `TECH` / `@author` 头部索引，再决定是否深入读取文件正文
   ⚠️ 写入时: 每个新增/重度修改的代码文件，必须在类级别 Javadoc 中按以下模板写入 @changelog:
   
   /**
    * {类说明}
    *
    * <!-- @changelog -->
    * <table>
    *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
    *   <tr>
    *     <td>{版本号}</td>
    *     <td>{一句话变更说明}</td>
    *     <td>REQ: {当前 REQ-ID}<br/>TECH: 04_design_tech-design.md §{章节}</td>
    *   </tr>
    * </table>
    * <!-- /@changelog -->
    *
    * @author {git用户名，通过对应子目录下 git config user.name 获取}
    */
   ```

   > ⚠️ **@author 获取方式**: 进入 IMPL_CODE 阶段时，必须先执行 `git config user.name`（在涉及改动的子目录下）获取 git 用户名，后续所有新增/修改文件统一使用该用户名作为 @author 值。

3. **读取业务任务** — 从 task-breakdown.md 的「业务任务」部分

4. **检查回退上下文**
   ```
  IF 从 Phase 14 (TEST_VERDICT) 回退:
      读取 11_test_defects.md
      优先修复缺陷 → 再处理新任务

   ```

3. **按依赖顺序逐任务实现**
   ```
   FOR each task (按依赖排序):
       3.1 读取任务详情和涉及文件
       3.2 参考 tech-design.md 中的设计
       3.3 搜索相关代码（受预算限制）
       3.4 编写代码:
           - 新增文件: 按分层模式创建，**必须写入 @changelog Javadoc（见 Step 2 模板）**
           - 修改文件: replace_in_file 精确修改，**重度修改须追加 @changelog 行**
       3.5 更新 task-breakdown.md 状态为 DONE
       3.6 记录到 impl-log.md
   ```

4. **编码规范检查**（v4.2 多端适配）
   
   > 根据当前任务所属端分组，选择对应规范检查:
   
   **后端（Backend）**:
   ```
   □ 包名符合项目规范
   □ 每个新增/重度修改文件已按 Step 2 模板写入 @changelog HTML 表格索引
     （含 <!-- @changelog --> 标记对、版本/变更说明/关联三列、REQ + TECH 双引用）
   □ @author {git用户名} 标注（禁止使用固定值，必须通过 git config user.name 获取）
   □ SQL 参数化查询
   □ Controller @Valid
   □ 空值/边界检查
   □ 遵循项目已有的分层架构（如 DDD: domain → service → restapi → starter）
   ```
   
   **前端（Frontend）**:
   ```
   □ 组件/文件命名符合项目规范（PascalCase / camelCase）
   □ 文件头部包含 @changelog 注释（JS/TS 格式）
   □ ESLint / Prettier 规范通过
   □ 组件 props 有类型定义
   □ API 调用通过统一 service 层
   □ 样式作用域隔离
   □ 异步操作有 loading/error 处理
   □ 用户输入有前端校验
   ```
   
   **小程序（MiniProgram）**:
   ```
   □ 页面/组件命名符合项目规范（kebab-case 目录名）
   □ 文件头部包含 @changelog 注释（JS 格式）
   □ app.json / 分包配置正确（新页面需注册路由）
   □ setData 最小化
   □ API 调用通过统一 service 层
   □ 样式使用 rpx 适配
   □ 接口请求有 loading 和错误处理
   ```

5. **记录到 impl-log.md**

## 完成条件

- ✅ 所有业务任务已完成（或缺陷已修复）
- ✅ impl-log.md 已更新
- ✅ task-breakdown.md 所有任务为 DONE

## 约束

- 搜索预算 20 次
- 严格按设计实现，不自行做架构决策
- 增量修改（replace_in_file），不重写整个文件
- 缺陷修复优先于新任务
