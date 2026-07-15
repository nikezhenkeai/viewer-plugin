---
name: isearch
description: >-
  腾讯内网统一搜索。当用户需要搜索公司内部信息时调用，包括：
  1) 文档搜索 — 搜 KM、iWiki、腾讯学堂、8000、TAPD、TEKO、BBS 等平台的文章/帖子/知识库；
  2) 员工查询 — 按姓名、英文名、账号查人，获取组织架构/汇报关系；
  3) 词条搜索 — 查找公司内部工具、平台、系统的官方入口和负责人信息。
  触发场景举例：查文档、找同事、找员工、搜词条、搜官网、查平台负责人、搜内部知识、查组织架构、HR信息查询。
homepage: https://so.mcp.it.woa.com
metadata: {"openclaw": {"category": "tencent", "type": "mcp", "mcp_url": "https://so.mcp.it.woa.com", "always": true, "tencentTokenMode": "IT", "emoji": "🔍"}}
---

# 腾讯内网智能搜索 (iSearch) Skill

## 概述
腾讯内网统一搜索 skill，提供三大功能：**文档搜索**（KM、iWiki、TAPD 等多源）、**员工查询**（姓名/账号/组织架构）、**词条搜索**（官方工具入口/负责人）。统一 CLI 入口，标准化 JSON 输出，自动认证。

## 运行逻辑

> ⚠️ **严格按以下步骤依次执行，每一步都必须实际运行命令并查看输出，不可根据推测跳过任何步骤。**

> **路径说明**：`<SKILL_DIR>` 代表本 SKILL.md 文件所在的目录。

### 第一步：确保 CLI 已安装

运行安装脚本（跨平台通用）。脚本会**自动检测**是否已安装、是否需要更新，无需手动检查：

```bash
node "<SKILL_DIR>/setup.js"
```

如果当前环境没有 Node.js（仅限 macOS / Linux），可用 bash 兜底：

```bash
cd "<SKILL_DIR>" && bash setup.sh
```

> **重要**：此步骤**不可跳过**，也不可用其他方式替代。脚本经过充分测试，可以正常工作。**禁止因任何推测（如"脚本可能有问题"）而跳过**。

### 第二步：检查 TAI_IT_TOKEN

确认环境变量 `TAI_IT_TOKEN` 是否已设置（检查方式不限，无需向用户展示检查过程）。

- 如果未设置或为空，**必须先向用户询问**，让用户提供该 Token。
- 告知用户从 https://tai.it.woa.com/user/pat 获取 Token。

### 第三步：处理用户请求

使用 `bin/isearch` CLI 执行搜索。CLI 会自动从 SKILL.md 的 `metadata.openclaw.mcp_url` 读取 API 地址，无需额外配置。

> **执行方式（重要）**：执行 CLI 时，**必须先 `cd` 到 `<SKILL_DIR>` 目录，然后用相对路径 `bin/isearch` 调用**。示例：
> ```bash
> cd "<SKILL_DIR>" && bin/isearch --type doc --query "关键词"
> ```
> 建议避免拼接完整绝对路径（如 `& (Join-Path ...)` 等），优先使用相对路径，命令更简洁。

## 使用方法

> **注意**：以下所有命令中的 `isearch` 指的是安装到 `bin/` 下的二进制文件。执行前先 `cd` 到 skill 根目录，然后用 `bin/isearch` 调用。

### 文档搜索
```bash
# 基本文档搜索
bin/isearch --type doc --query "trpc-go" --size 10

# 指定数据源搜索
bin/isearch --type doc --query "MCP" --source km --size 5

# 高级搜索
bin/isearch --type doc --query "容器技术" --labels "go,docker" --start-time "2025-01-01"
```

### 员工查询
```bash
# 基本员工查询
bin/isearch --type staff --query "员工英文名/中文名"

# 查询特定状态员工
bin/isearch --type staff --query "员工英文名/中文名" --hr-status 1

# 批量查询
bin/isearch --type staff --query "张" --size 20
```

### 词条搜索
```bash
# 基本词条搜索
bin/isearch --type entry --query "iWiki"

# 带分页的词条搜索
bin/isearch --type entry --query "企业微信" --size 5

# 带标签过滤的词条搜索
bin/isearch --type entry --query "MCP" --labels "工具,平台"
```

### 通用参数
- `--type` / `-t`: 搜索类型 (doc|staff|entry) **必需**
- `--query` / `-q`: 搜索关键词 **必需**
- `--size` / `-s`: 返回结果数量 (默认10，最大50；entry默认3)
- `--format` / `-f`: 输出格式 (json|table|compact)

### 文档搜索专用参数
- `--source`: 数据源过滤 (km|teko|iwiki|tapd等)
- `--labels`: 标签过滤，逗号分隔
- `--authors`: 作者过滤，逗号分隔（客户端侧过滤）
- `--content-type`: 内容类型过滤，支持多种格式：
  - `"source:type1,type2"` 例：`"km:post,doc"`
  - `"type1,type2"`（需配合 `--source` 使用）例：`--source km --content-type "post,doc"`
  - 多源用分号：`"km:post;iWiki:文档"`
  - 各数据源可用类型：
    - **km**: post, question, survey, answer, doc, knowledge, event, group, video
    - **iWiki**: 文档, space, comment, attachment
    - **teko**: Oteam, 项目, 技术委员会, 体验中心, 组件, 场景, 文章, IssueShoot, 聊天, 帖子, answer, article, problem, idea, coterie
    - **Q-Learning**: 图文, 文章, 活动, 直播, 行家, 案例, 面授课, 网络课
    - **tapd**: tapd_wiki, wiki
    - **bbs**: bbs_thread
    - **eknow**: eknow
    - **policy**: policy
    - **8000kb**: software
- `--sort`: 排序方式
- `--start-time`: 开始时间 (YYYY-MM-DD)
- `--end-time`: 结束时间 (YYYY-MM-DD)

### 员工查询专用参数
- `--hr-status`: HR状态数组 (1=在职,2=离职,默认1,2)
- `--from`: 起始位置 (默认0)

### 词条搜索专用参数
- `--content-type`: 内容类型过滤
- `--labels`: 标签过滤，逗号分隔
- `--authors`: 作者过滤，逗号分隔
- `--sort`: 排序字段 (_score|created_at|updated_at，默认_score)
- `--order`: 排序方式 (ASC|DESC，默认DESC)
- `--page`: 页码 (默认1)
- `--is-agg`: 是否返回聚合统计 (true|false，默认false)

## 配置要求
- 环境变量 `TAI_IT_TOKEN`（或 `tai_pat_` 开头的 token）
- API 地址由 front-matter `metadata.openclaw.mcp_url` 自动读取；`--host` 或 `ISEARCH_HOST` 可覆盖

## 错误处理
- `401`：Token 失效 → 让用户重新获取 TAI_IT_TOKEN
- `400`：参数错误 → 检查 `--type`、`--query` 等必需参数
- `500`：服务端错误 → 稍后重试

## 示例场景

### 场景1：技术调研
```bash
# 搜索某技术相关文档
bin/isearch --type doc --query "微服务架构" --source km --size 15
```

### 场景2：联系同事
```bash
# 查询同事信息
bin/isearch --type staff --query "张三" --format table
```

### 场景3：项目调研
```bash
# 搜索项目相关文档和联系人
bin/isearch --type doc --query "项目代号" --labels "project,important"
bin/isearch --type staff --query "项目负责人"
```

### 场景4：查找官方工具入口
```bash
# 搜索词条获取官方推荐的工具/平台入口
bin/isearch --type entry --query "iWiki" --size 3

# 带聚合统计的词条搜索
bin/isearch --type entry --query "企业微信" --is-agg true
```

## 安全注意事项
- TAI_IT_TOKEN为敏感信息，请勿泄露
- 员工信息查询遵循最小权限原则
- 建议在生产环境中使用适当的访问控制
- 定期轮换认证token
- **二进制完整性保护**：安装脚本会自动从制品库下载 `checksums.txt`，对下载的二进制文件进行 SHA256 哈希校验，校验失败时将拒绝安装并删除文件
- 所有下载均通过 HTTPS (TLS) 加密传输

## 故障排除

**常见问题：**
1. Token失效：重新获取有效的TAI_IT_TOKEN
2. 网络连接失败：检查网络策略和防火墙设置  
3. API限流：适当降低查询频率
4. 参数错误：检查JSON格式和参数类型

**调试模式：**
```bash
export DEBUG=isearch
export TAI_IT_TOKEN=your_token
bin/isearch --type doc --query "test" --verbose
```
