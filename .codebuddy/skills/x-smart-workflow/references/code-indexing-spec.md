# 编码索引规范（`@changelog`）

> **版本**: v1.0 | **适用阶段**: `IMPL_ARCHITECT_BACKEND` / `IMPL_CODE` / `IMPL_SELF_CHECK`
> **目标**: 通过结构化代码头部索引压缩 AI 检索上下文，降低在大代码库中的搜索成本。

---

## 1. 设计目标

在新增或重度修改的代码文件头部维护结构化索引，让 Agent 在进入正文前先判断：

1. 这个文件是否与当前需求相关
2. 它关联哪个需求 ID（`REQ`）
3. 它对应技术设计文档的哪个章节（`TECH`）
4. 它由哪个 Agent / Team Member 产生（`@author`）

---

## 2. 标准模板（Java 示例）

```java
/**
 * xxxx
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.2.0</td>
 *     <td>新增导出任务管理、EasyExcel 生成、COS 上传</td>
 *     <td>REQ: 20260322-运营端会员列表<br/>TECH: 04_design_tech-design.md §3.5.3</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author {git用户名}
 */
```

> ⚠️ **必须包含 `<!-- @changelog -->` / `<!-- /@changelog -->` 标记对**，用于 Agent 自动检索和校验。
> 
> ⚠️ **`@author` 必须使用 git 用户名**（通过对应子目录下 `git config user.name` 获取），不得使用固定值如 `agent:implement-agent`。

---

## 3. IMPLEMENT 阶段使用协议

### 3.1 搜索顺序

1. **先扫索引**：优先搜索 `@changelog`、`REQ:`、`TECH:`、`@author`
2. **再判相关性**：若 `REQ` 或 `TECH` 命中当前需求，再读取正文
3. **最后深读逻辑**：只有确认相关后才展开逐行理解

### 3.2 写入规则

- **新增文件**：**必须**初始化一条 `@changelog` 记录（含完整 HTML 表格 + `<!-- @changelog -->` 标记对）
- **重度修改文件**：**必须**追加一行 changelog，写明本轮变更
- **轻微改动**：可只更新现有行，但必须保证 `REQ` / `TECH` 仍然正确
- **`@author`**：必须使用 git 用户名（通过对应子目录下 `git config user.name` 获取），例如 `tenkye`、`zhangsan`

> ⚠️ **强制约束**: 编写代码时（Phase 10 Step 3.4）必须同步写入 @changelog，不得留到自检阶段补写。自检阶段（Phase 11）仅做合规性校验和修复遗漏。

### 3.3 必填字段

- **版本**：建议使用语义化版本或按需求递增的小版本
- **变更说明**：一句话说明本次改了什么
- **关联**：必须同时包含
  - `REQ: {REQ-ID}`
  - `TECH: {04_design_tech-design.md 对应章节}`
  - `ITERATES: {来源需求 ID}`（仅当 `state.metadata.iteratesFrom` 存在时，v4.0 新增）
  - `BUGFIX: {EVOL-ID}`（仅当通过 `/evolve:bugfix` 修复时，v3.9 新增）

### 3.4 迭代溯源规则（v4.0 新增）

当需求是对已归档需求的功能调整时（`state.metadata.iteratesFrom` 存在），@changelog 需体现迭代关系：

```java
/**
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v2.0.0</td>
 *     <td>新增多条件组合筛选</td>
 *     <td>
 *       REQ: 20260401-商品搜索V2<br/>
 *       ITERATES: 20260301-商品搜索<br/>
 *       TECH: 04_design_tech-design.md §3.2
 *     </td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 */
```

BugFix 场景：

```java
/**
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.1</td>
 *     <td>修复分页参数未校验导致 NPE</td>
 *     <td>
 *       BUGFIX: EVOL-20260401-001<br/>
 *       REQ: 20260301-商品搜索（来源需求）
 *     </td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 */
```

---

## 4. 适用范围

优先用于以下文件：

- Java 类 / 接口
- Go / JS / TS 等支持块注释的核心代码文件
- 需求实现过程中新建的关键模块文件

若某类文件不适合放置该索引（如纯 SQL、极小配置文件），需在 `06_impl_log.md` 里说明原因，并在 `07_impl_changed-files.md` 保留关联信息。

---

## 5. 预期收益

- **检索加速**: 先看表头即可判断是否相关
- **上下文压缩**: 通过 `REQ` / `TECH` 直接跳转关联需求和技术设计章节
- **责任溯源**: `@author {git用户名}` 让后续 `/evolve` 能精准追溯产出来源，与 Git 提交记录保持一致
