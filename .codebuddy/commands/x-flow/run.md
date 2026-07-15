---
description: "自我进化工作流入口指令。支持三种启动模式：1) 附带需求文档路径 2) 附带文字描述 3) 无任何输入。所有分支在启动工作流前都必须确保有 PRD 文档（已有或新建）。"
argument-hint: "[@文件路径 | 需求描述文字 | 空]"
---

# x-flow:run — 自我进化工作流入口指令

> **本指令是 Command（用户触发入口），通过调用 prd-creator / x-smart-workflow 等 Skill 完成工作流编排。**

## 🎯 核心原则

**所有分支在启动工作流前都必须确保有 PRD 文档（已有或新建）。**

---

## Step 1: 判断用户输入类型

收到用户的 `/x-flow:run` 指令后，解析参数 `$ARGUMENTS`，按以下优先级判断输入类型：

### 判断逻辑

```
用户输入 = /x-flow:run $ARGUMENTS

IF $ARGUMENTS 中包含文件路径（.md / .txt / .doc / .pdf 等文件引用，或 @ 开头的文件引用）:
    → 进入 Step 2A（有需求文档）

ELIF $ARGUMENTS 非空（自然语言文本）:
    → 进入 Step 2B（有文字描述）

ELIF $ARGUMENTS 为空:
    → 进入 Step 2C（无任何输入）
```

### 判断标准

| 输入模式 | 示例 | 路由 |
|---------|------|------|
| 文件路径 | `/x-flow:run @docs/prd/my-feature.md` | Step 2A |
| 文件路径 | `/x-flow:run 请看这个需求文档 requirements.md` | Step 2A |
| 文字描述 | `/x-flow:run 我要做一个商品收藏功能` | Step 2B |
| 文字描述 | `/x-flow:run 实现商品批量导入，支持Excel上传` | Step 2B |
| 空输入 | `/x-flow:run` | Step 2C |

---

## Step 2A: 有需求文档 → 解析文档并创建 PRD

当检测到用户提供了需求文档时，执行以下步骤：

### 🚨 CRITICAL 约束（Step 2A 专用）

> **本步骤仅做两件事：解析用户提供的文档 + 调用 prd-creator Skill**
>
> ⛔ 禁止在加载 prd-creator 之前做任何项目探索行为：
> - 不读 README.md
> - 不扫描项目结构
> - 不探索源码
> - 不执行任何 search/grep/codebase_search
> - 不读取任何非用户指定的文件

### 执行流程

1. **读取用户提供的需求文档**（仅读取用户指定的文件）
2. **立即调用** `use_skill('prd-creator')` 加载 prd-creator Skill
3. 将文档内容作为上下文传递给 prd-creator
4. prd-creator 接管后续所有交互

### 传递格式

```
用户提供了需求文档，请基于以下文档内容创建 PRD：

---
【源文档路径】: {文件路径}
【源文档内容】:
{文档内容}
---

请解析文档内容，按 PRD 模板创建结构化的产品需求文档。
```

---

## Step 2B: 有文字描述 → 创建 PRD

当用户在指令后附带了文字描述但未提供文档时：

### 🚨 CRITICAL 约束（Step 2B 专用）

> ⛔ 禁止在加载 prd-creator 之前做任何项目探索行为：
> - 不读 README.md
> - 不扫描项目结构
> - 不探索源码
> - 不执行任何 search/grep/codebase_search
>
> ✅ **立即调用 `use_skill('prd-creator')`** — 这是本步骤的第一个也是唯一一个操作
>
> prd-creator 加载后会接管全部交互，通过苏格拉底式提问与用户对话
>
> ⛔ 即使用户的描述中包含了具体的技术实现细节（如"初始化前端工程"、"实现登录功能"），
> 也**必须先走 PRD 创建流程**，不可直接进入开发模式
>
> ⛔ prd-creator 加载后的每一轮对话中，AI 必须遵守 prd-creator SKILL.md 中的最高优先级声明，
> 该声明的优先级高于 always_applied 规则 — 收到用户回答后，
> AI 必须先做意图自检（参见 prd-creator SKILL.md），禁止将用户回答解读为开发任务

### 执行流程

1. **立即调用** `use_skill('prd-creator')` 加载 prd-creator Skill
2. 将用户的文字描述传递给 prd-creator
3. prd-creator 接管后续所有交互

### 传递格式

```
用户描述了一个需求，请通过苏格拉底式提问帮助用户完善需求并创建 PRD：

---
【用户需求描述】: {$ARGUMENTS 的文字描述内容}
---

请开始需求澄清对话。
```

---

## Step 2C: 无任何输入 → 从 PRD 需求库选择或新建

当用户仅输入 `/x-flow:run` 且没有附带任何文档或文字描述时：

### 执行流程

1. **扫描活跃 PRD 列表**: 读取 `docs/prd/` 目录下的所有 `.md` 文件（排除 `archived/` 子目录）
2. **扫描未完成工作流**: 读取 `docs/x-flow/active/` 目录下所有 `state.json` 文件

3. **生成选择菜单**:

```markdown
## 🚀 x-flow 工作流启动器

### 📋 未完成的工作流（可恢复）
{如果 docs/x-flow/active/ 下有未完成的 state.json，按更新时间倒序列出}
| # | 需求 ID | 标题 | 当前阶段 | 最后更新 |
|---|---------|------|---------|---------|
| 1 | {reqId} | {title} | {currentPhase} | {updatedAt} |

### 📝 待开发的 PRD（可启动）
{如果 docs/prd/ 下有 .md 文件}
| # | PRD 文件 | 标题 | 创建时间 |
|---|---------|------|---------|
| 1 | {文件名} | {从文件提取标题} | {文件修改时间} |

### ✨ 新建需求
输入 `N` 创建新的需求

---
请选择操作（输入编号或 N）：
```

4. **处理用户选择**:
   - **选择未完成工作流**: 恢复该工作流 → 直接进入 Step 3（传入已有 state.json 路径）
   - **选择待开发 PRD**: 使用该 PRD → 直接进入 Step 3（传入 PRD 文件路径）
   - **输入 N**: 调用 `use_skill('prd-creator')` 加载 prd-creator Skill 创建新 PRD

---

## Step 3: 启动工作流编排专家

**所有分支在 PRD 确认/创建完成后，统一执行以下步骤：**

### 执行流程

1. **调用 x-smart-workflow Skill**:

```
使用 use_skill('x-smart-workflow') 加载工作流编排 Skill
```

2. **传递上下文**:

```markdown
PRD 文档已准备就绪，请基于以下 PRD 启动工作流：

---
【PRD 文档路径】: {PRD 文件路径}
---

请读取 PRD 文档内容并启动开发工作流。
```

3. **工作流编排专家接管**: `x-smart-workflow` 读取 PRD 文档，按固定流程编排 6 个专业子 Agent 执行开发任务。
