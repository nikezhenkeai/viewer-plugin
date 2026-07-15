---
description: "工作空间初始化与经验萃取。自动识别项目类型，分层探索项目结构/模块关系/核心接口/业务规则，将项目知识萃取为结构化记忆，弥补飞轮冷启动经验缺口。支持增量更新和交互式业务知识补充。"
argument-hint: "[--depth=L1|L2|L3|L4] [--interactive] [--reset]"
---

# x-flow:init — 工作空间初始化与经验萃取

> **本指令用于飞轮冷启动阶段，系统性学习工作空间的项目知识，将探索结果萃取为结构化记忆，
> 为后续 `/x-flow:run` 的 PRD 创建、设计和实现阶段提供基础认知。**

## 🎯 核心原则

1. **分层递进**: 从宏观到微观逐层深入，用户可控探索深度
2. **记忆沉淀**: 探索结果不只是一次性报告，而是写入飞轮记忆系统持久化
3. **增量更新**: 非首次执行时只探索变化部分，避免重复工作
4. **安全敏感**: 不读取 `.env`、`secrets/` 等敏感文件内容，只记录其存在

---

## Step 1: 解析参数

收到用户的 `/x-flow:init` 指令后，解析参数 `$ARGUMENTS`：

### 参数定义

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `目录路径` | 路径 | 整个工作空间 | 指定只初始化某个子项目/目录（相对路径或绝对路径）。可一次指定多个，空格分隔 |
| `--depth` | 枚举 | 弹窗选择 | 探索深度级别（L1/L2/L3/L4）。未指定时弹窗让用户选择 |
| `--interactive` | 开关 | 关闭 | 开启交互式业务知识补充环节 |
| `--reset` | 开关 | 关闭 | 清空已有初始化记忆，全量重新探索 |

### 解析逻辑

```
用户输入 = /x-flow:init $ARGUMENTS

targetPaths = []   // 探索范围（空 = 整个工作空间）
depth = null       // null 表示未指定，需弹窗选择
interactive = false
reset = false

// 1. 提取开关参数
IF $ARGUMENTS 包含 "--depth=L1|L2|L3|L4":
    depth = 提取的值
IF $ARGUMENTS 包含 "--interactive":
    interactive = true
IF $ARGUMENTS 包含 "--reset":
    reset = true

// 2. 剩余的非 -- 开头的参数视为目录路径
FOR EACH arg IN $ARGUMENTS（排除已提取的开关参数）:
    IF arg 不以 "--" 开头:
        resolvedPath = 解析为绝对路径（相对于工作空间根目录）
        IF resolvedPath 是有效目录:
            targetPaths.append(resolvedPath)
        ELSE:
            输出警告: "⚠️ 目录不存在: {arg}，已跳过"

// 3. 设置探索范围
IF targetPaths 为空:
    scope = "workspace"       // 整个工作空间
    explorePaths = [工作空间根目录]
ELSE:
    scope = "scoped"          // 指定目录
    explorePaths = targetPaths
```

### 使用示例

| 输入 | 效果 |
|------|------|
| `/x-flow:init` | 弹窗选择深度 → 初始化整个工作空间 |
| `/x-flow:init rmall-interface-proxy` | 弹窗选择深度 → 仅初始化该子项目 |
| `/x-flow:init rmall-goods-portal rmall-interface-proxy` | 弹窗选择深度 → 初始化指定的两个子项目 |
| `/x-flow:init rmall-interface-proxy --depth=L3` | L3 深度初始化该子项目（不弹窗） |
| `/x-flow:init --depth=L4 --interactive` | 深度探索整个工作空间 + 交互补充 |
| `/x-flow:init --reset` | 清空旧记忆，全量重新探索 |

---

## Step 1.5: 弹窗选择探索深度（用户未指定 `--depth` 时）

> **当用户未通过 `--depth` 参数指定深度时，必须弹窗让用户选择。**

```
IF depth == null:
    调用 ask_followup_question:
    {
        "title": "x-flow:init — 选择探索深度",
        "questions": [{
            "id": "depth",
            "question": "请选择探索深度级别",
            "options": [
                "L1 — 宏观结构（目录树 + 技术栈 + README，~1-2 分钟）",
                "L2 — 模块关系（+ 依赖分析 + 服务调用链，~3-5 分钟）【推荐】",
                "L3 — 核心接口（+ API 索引 + 数据模型，~5-8 分钟）",
                "L4 — 业务规则（+ 枚举/错误码 + 代码模式，~8-12 分钟）"
            ],
            "multiSelect": false
        }]
    }
    
    🛑 HALT — 等待用户选择
    
    depth = 从用户选择中提取（L1/L2/L3/L4）
```

---

## Step 2: 确保记忆基础设施

在开始探索之前，确保记忆系统目录和文件就绪：

```
调用 ensureMemoryInfrastructure()
  — 参见 rules/memory-evolve-capture.mdc 中的定义
  — 确保 .codebuddy/memory/ 下所有必要目录和文件存在
```

---

## Step 3: 判断执行模式（增量 vs 全量）

### 3.1 `--reset` 模式

```
IF reset == true:
    Step 3.1.1: 读取 .codebuddy/memory/index.json
    Step 3.1.2: 过滤所有 source == "x-flow:init" 的条目
    Step 3.1.3: 从 index.json 中移除这些条目
    Step 3.1.4: 从对应的记忆文件中移除相关段落（按 anchor 定位）
    Step 3.1.5: 更新 index.json 的 stats
    Step 3.1.6: 输出: "🔄 已清空 {N} 条初始化记忆，开始全量探索"
    → 进入 Step 4（全量探索模式）
```

### 3.2 增量检测

```
IF reset == false:
    Step 3.2.1: 读取 .codebuddy/memory/index.json
    Step 3.2.2: 过滤所有 source == "x-flow:init" 的条目
    
    IF 无初始化记忆条目:
        → 输出: "📦 首次初始化，开始全量探索"
        → 进入 Step 4（全量探索模式）
    
    IF 有初始化记忆条目:
        Step 3.2.3: 检测项目变化
            FOR EACH 初始化记忆条目:
                检查 relatedFiles 中的文件:
                    - 文件已删除 → 标记条目为"失效"
                    - 文件 mtime > 条目 updatedAt → 标记为"需更新"
                    - 文件未变化 → 标记为"跳过"
        
        Step 3.2.4: 检测新增模块
            扫描项目根目录（深度 1 层），对比已有记忆:
            - 新出现的子目录/模块 → 标记为"新增"
        
        Step 3.2.5: 汇总变化
            输出: "🔄 增量更新: {N} 条待更新, {M} 条失效, {K} 个新增模块, {J} 条跳过"
            
        → 进入 Step 4（增量探索模式，仅探索变化部分）
```

---

## Step 4: 工作空间类型识别

### 4.0 探索范围确认

```
IF scope == "scoped":
    // 指定目录模式: 跳过工作空间级别的类型识别，直接对每个目标目录单独识别
    输出: "📁 指定目录初始化模式，探索范围:"
    FOR EACH path IN explorePaths:
        输出: "  - {path}"
    
    // 对每个目标目录独立执行 detectProjectType(path)
    FOR EACH path IN explorePaths:
        type = detectProjectType(path)
        → 记录 {path: type} 映射
    
    → 跳过 4.1 的工作空间级检测，直接进入 Step 5

IF scope == "workspace":
    → 执行 4.1 工作空间级别类型检测
```

### 4.1 检测逻辑

按优先级逐条检测，首个匹配即确定类型：

```
function detectProjectType(rootPath):
    
    // 检测单项目类型
    IF exists(rootPath + "/pom.xml") OR exists(rootPath + "/build.gradle"):
        IF 多模块 Maven/Gradle 项目:
            return "java-microservice"
        ELSE:
            return "java-single"
    
    IF exists(rootPath + "/package.json"):
        IF exists(rootPath + "/src/") AND (有 React/Vue/Angular 依赖):
            return "frontend"
        ELSE:
            return "nodejs"
    
    IF exists(rootPath + "/go.mod"):
        return "golang"
    
    IF exists(rootPath + "/requirements.txt") OR exists(rootPath + "/pyproject.toml"):
        return "python"
    
    return "generic"

function detectWorkspaceType():
    
    // 1. 检测飞轮项目本身
    IF exists(".codebuddy/skills/x-smart-workflow/SKILL.md"):
        return "flywheel"
    
    // 2. 检测 Monorepo（多个子项目）
    subDirs = listDir(".", depth=1, dirsOnly=true)
    projectSubDirs = subDirs.filter(dir => 
        exists(dir + "/pom.xml") OR
        exists(dir + "/package.json") OR
        exists(dir + "/go.mod") OR
        exists(dir + "/pyproject.toml") OR
        exists(dir + "/build.gradle")
    )
    IF projectSubDirs.length >= 2:
        return "monorepo"
    
    // 3. 检测单项目（委托给 detectProjectType）
    return detectProjectType(".")
```

### 4.2 展示识别结果

```markdown
## 🔍 工作空间识别

{如果 scope == "scoped"}
> 📁 **指定目录模式** — 仅探索用户指定的 {N} 个目录

| 目录 | 项目类型 | 技术栈 |
|------|---------|--------|
| {path} | {type} | {tech} |

{如果 scope == "workspace"}
| 项目 | 值 |
|------|---|
| **工作空间类型** | {type} |
| **根目录** | {workspace root} |
| **子项目数** | {N}（仅 monorepo） |
| **技术栈** | {识别到的技术栈列表} |

{如果是 monorepo，列出子项目表格}
| 子项目 | 技术栈 | 构建工具 |
|--------|--------|---------|
| {dir} | {tech} | {tool} |
```

---

## Step 5: 分层探索引擎

### 🚨 搜索预算管理

初始化有独立的搜索预算，不占用 `/x-flow:run` 的 100 次需求预算：

| 深度 | 搜索预算（全量） | 搜索预算（指定目录，每个目录） | 预估耗时 |
|------|---------|---------|---------|
| L1 | 30 次 | 15 次 | 1-2 分钟 |
| L2 | 60 次 | 30 次 | 3-5 分钟 |
| L3 | 100 次 | 50 次 | 5-8 分钟 |
| L4 | 150 次 | 80 次 | 8-12 分钟 |

> **指定目录模式**: 搜索预算按目录独立分配，总预算 = 单目录预算 × 目录数（上限不超过全量预算的 2 倍）。

### 🚫 敏感文件排除

以下文件/目录**只记录存在，不读取内容**：

```
SENSITIVE_PATTERNS = [
    ".env", ".env.*",
    "secrets/", "secret/",
    "**/credentials*",
    "**/private_key*",
    "**/token*",
    "**/*.pem", "**/*.key",
    ".git/",
    "node_modules/", "vendor/", "target/", "build/", "dist/",
    "__pycache__/", ".venv/", "venv/"
]
```

### 5.1 L1 — 宏观结构

**目标**: 快速建立项目全局认知

```
// 以下所有步骤基于 explorePaths 执行（整个工作空间或指定目录）

Step 5.1.1: 目录结构扫描
    FOR EACH path IN explorePaths:
        使用 list_dir 递归扫描 path（深度 3 层）
        排除 SENSITIVE_PATTERNS 中的目录
    产出: 目录树概览

Step 5.1.2: 技术栈识别
    FOR EACH path IN explorePaths:
        检测构建文件: pom.xml / package.json / go.mod / Cargo.toml / pyproject.toml 等
        检测框架配置: application.yml / next.config.js / vue.config.js 等
        检测 CI/CD: Jenkinsfile / .gitlab-ci.yml / .github/workflows/ 等
    产出: 技术栈清单

Step 5.1.3: README 分析
    FOR EACH path IN explorePaths:
        读取 path/README.md（如存在，限制最多 200 行）
        提取: 项目简介、核心功能说明、启动方式
    产出: 项目简介摘要

Step 5.1.4: 配置文件扫描
    FOR EACH path IN explorePaths:
        读取关键配置文件（只读不改，只提取结构信息）:
          - Java: application.yml / bootstrap.yml（提取 server.port、spring 配置结构）
          - Node: package.json（提取 dependencies 和 scripts）
          - Go: go.mod（提取 module 名和依赖）
          - Python: requirements.txt / pyproject.toml（提取依赖）
    产出: 环境与配置概览
```

**L1 记忆萃取**:

```
记忆条目模板（每个 monorepo 子项目一条，或单项目一条总览）:

{
    "id": "INIT-{NNN}",
    "type": "long-term",
    "subType": "project-convention",
    "source": "x-flow:init",
    "scope": "{explorePath}",   // 探索的目录路径，"workspace" 表示全量
    "keywords": [提取的关键词],
    "summary": "项目 {name} 基本信息: {tech-stack}, {description}",
    "file": "long-term/project-conventions.md",
    "anchor": "INIT-{NNN}",
    "createdAt": "{YYYY-MM-DD}",
    "priority": "high"
}
```

### 5.2 L2 — 模块关系（默认深度）

在 L1 基础上增加：

```
Step 5.2.1: 模块依赖分析
    Java:
        解析 pom.xml 的 <modules> 和 <dependencies>
        识别内部模块间依赖（groupId 相同）
        识别外部关键依赖（Spring Boot、MyBatis、Feign 等）
    Node:
        解析 package.json 的 dependencies / devDependencies
        识别 monorepo workspace 引用（"workspace:*"）
    Go:
        解析 go.mod 的 require 和 replace
    产出: 模块依赖图（文本描述）

Step 5.2.2: 服务间调用关系
    Java 微服务:
        搜索 @FeignClient 注解 → 提取 name/url/path
        搜索 RestTemplate / WebClient 调用 → 提取目标 URL
        搜索 gRPC stub 引用
    Node:
        搜索 axios / fetch / http.request 调用
    Go:
        搜索 HTTP client 调用
    产出: 服务调用关系图

Step 5.2.3: 数据流向分析
    识别入口点:
        Java: @Controller / @RestController → 公开 API 端点
        Node: router.get/post 等路由注册
        Go: http.HandleFunc / gin.GET 等路由
    追踪入口 → Service → Repository/Client 调用链（最多 3 层）
    产出: 数据流转概览

Step 5.2.4: 公共模块识别
    识别被 2+ 模块依赖的公共模块（common / shared / utils）
    分析公共模块的主要功能（通过目录名和 README）
    产出: 公共模块清单
```

**L2 记忆萃取**:

```
新增记忆条目:
- "INIT-{NNN}": 模块依赖关系（哪些模块依赖哪些）
- "INIT-{NNN}": 服务调用关系（服务 A → 服务 B 的调用方式）
- "INIT-{NNN}": 关键入口点清单（对外暴露的 API 汇总）
```

### 5.3 L3 — 核心接口

在 L2 基础上增加：

```
Step 5.3.1: API 接口索引
    Java:
        搜索 @RequestMapping / @GetMapping / @PostMapping 等注解
        提取: 路径、HTTP 方法、参数类型、返回类型
    Node:
        搜索 router 注册 / Express/Koa 路由定义
    Go:
        搜索 http.HandleFunc / gin 路由注册
    产出: API 接口清单表格

Step 5.3.2: DTO/Model 结构
    识别请求/响应数据模型:
        Java: 搜索 *Request.java / *Response.java / *DTO.java / *VO.java
        Node: 搜索 type/interface 定义（.ts 文件）
        Go: 搜索 struct 定义
    提取: 类名、关键字段（不深入每个字段的注释）
    产出: 核心数据模型概览

Step 5.3.3: 中间件/拦截器
    Java: 搜索 @Component + Filter / HandlerInterceptor / @Aspect
    Node: 搜索 app.use() / middleware 注册
    Go: 搜索 middleware 函数
    产出: 横切关注点清单（认证、日志、限流等）
```

**L3 记忆萃取**:

```
新增记忆条目:
- "INIT-{NNN}": 各模块 API 接口清单
- "INIT-{NNN}": 核心数据模型结构
- "INIT-{NNN}": 全局中间件/拦截器清单
```

### 5.4 L4 — 业务规则

在 L3 基础上增加：

```
Step 5.4.1: 业务常量/枚举
    搜索 Enum / Constants 定义
    提取: 枚举名称、枚举值、注释说明
    产出: 业务枚举清单

Step 5.4.2: 异常处理模式
    搜索全局异常处理器:
        Java: @ControllerAdvice / @ExceptionHandler
        Node: error middleware
        Go: recover() / error handling
    搜索错误码定义
    产出: 错误码与异常处理规范

Step 5.4.3: 代码模式识别
    识别项目中的设计模式和编码约定:
        分层架构: Controller → Service → Repository
        配置管理: 集中式 vs 分布式配置
        日志规范: 日志框架和级别约定
        测试组织: 测试文件命名和目录结构
    产出: 编码约定清单

Step 5.4.4: 测试策略分析
    扫描测试目录结构（src/test/ / __tests__/ / *_test.go）
    识别测试框架（JUnit / Jest / Go testing / pytest）
    统计测试覆盖概况（有测试的模块 vs 无测试的模块）
    产出: 测试策略概览
```

**L4 记忆萃取（写入 short-term/code-patterns.md）**:

```
新增记忆条目（短期记忆）:
- "INIT-{NNN}": 业务枚举清单
- "INIT-{NNN}": 错误码与异常处理模式
- "INIT-{NNN}": 编码约定和设计模式
- "INIT-{NNN}": 测试策略概览
```

---

## Step 6: 记忆持久化

### 6.1 记忆条目写入

探索完成后，将所有萃取的知识写入记忆系统：

```
Step 6.1: 为每个探索发现生成记忆条目:
    - id: "INIT-{三位序号}"（如 INIT-001, INIT-002）
    - type: "long-term"（L1/L2/L3）或 "short-term"（L4）
    - subType: "project-convention"
    - source: "x-flow:init"  ← 关键字段，用于增量更新识别
    - keywords: [从探索结果提取 3-8 个关键词]
    - summary: [一句话摘要]
    - file: 对应的记忆文件路径
    - anchor: 与 id 相同
    - priority: "high"（L1/L2）或 "medium"（L3/L4）
    - relatedFiles: [探索时涉及的关键文件路径]

Step 6.2: 将记忆条目写入对应的记忆文件:
    - L1/L2/L3 → long-term/project-conventions.md
    - L4 代码模式 → short-term/code-patterns.md
    - 技术决策类 → long-term/decision-records.md
    
    写入格式:
    ## INIT-{NNN} | {标题} {#INIT-{NNN}}
    
    - **来源**: x-flow:init（{depth}层探索）
    - **日期**: {YYYY-MM-DD}
    - **优先级**: {high | medium}
    - **关键词**: {逗号分隔}
    
    {探索发现的详细内容}
    
    ---

Step 6.3: 更新 index.json:
    - 追加所有新记忆条目到 entries 数组
    - 更新 stats 计数
    - 更新 lastUpdated 时间戳
```

### 6.2 增量更新时的记忆处理

```
对于"需更新"的条目:
    - 保持原 id 不变
    - 更新 summary、keywords、relatedFiles
    - 在记忆文件中替换对应段落
    - 更新 index.json 中的 updatedAt

对于"失效"的条目:
    - 从 index.json 中移除
    - 从记忆文件中移除对应段落

对于"新增"的模块:
    - 生成新 id（INIT-{NNN}，序号递增）
    - 按标准流程写入记忆
```

---

## Step 7: 交互式业务知识补充（`--interactive` 模式）

> **仅在 `--interactive` 开启时执行本步骤，否则跳过。**

### 7.1 信息缺口检测

基于自动探索的结果，识别 AI 无法从代码中获取的信息：

```
缺口类型:
1. 模块用途不明确 — 目录/代码存在但功能不清晰
2. 业务流程缺失 — 代码中看到数据流但不知道业务含义
3. 隐含约束 — 可能存在未在代码中体现的业务规则
4. 部署/运维信息 — 服务如何启动、依赖什么外部系统
5. 团队分工 — 哪些模块由谁维护
```

### 7.2 生成交互问题

使用 `ask_followup_question` 进行结构化提问（最多 4 个问题）：

```
每个问题基于具体的信息缺口生成，而非泛泛而问。

示例:
- "模块 rmall-goods-portal 的核心职责是什么？"
  选项: ["商品服务的对外 API 网关", "商品数据管理后台", "商品搜索服务", "其他（后续补充）"]

- "服务 A 调用服务 B 的业务场景是什么？"
  选项: ["下单时查询商品库存", "展示商品详情时聚合评论", "定时同步商品数据", "其他（后续补充）"]
```

### 7.3 用户回答处理

```
Step 7.3.1: 将用户回答萃取为记忆条目
Step 7.3.2: 写入 long-term/project-conventions.md
Step 7.3.3: 更新 index.json
```

### 7.4 追加 Markdown 开放式问题（如有）

对于无法用选项覆盖的问题，在提问后用 Markdown 追问：

```markdown
**Q: 项目的业务流转是怎样的？**

自动探索发现了 {N} 个服务和 {M} 条调用链，但业务上下文不明确。
请简要描述核心业务流程（如：用户下单 → 库存校验 → 支付 → 发货）。

> 💡 不需要面面俱到，描述核心场景即可，AI 会记住并在后续需求中利用。
```

🛑 **HALT** — 等待用户回复后，萃取为记忆条目。

---

## Step 8: 生成初始化报告

### 8.1 报告格式

```markdown
## 🏗️ x-flow:init 初始化报告

### 📋 基本信息
| 项目 | 值 |
|------|---|
| **探索范围** | {整个工作空间 / 指定目录: path1, path2, ...} |
| **工作空间类型** | {识别结果} |
| **探索深度** | L{N} |
| **探索模式** | {首次初始化 / 增量更新 / 全量重置} |
| **搜索预算** | {已用}/{上限} |

### 🗺️ 项目架构概览

{根据探索深度输出不同详细程度的架构描述}

#### 技术栈
{技术栈列表}

#### 模块关系（L2+）
{模块依赖和调用关系的文本描述}

#### 核心接口（L3+）
{API 接口汇总}

### 📊 记忆萃取统计

| 类型 | 新增 | 更新 | 失效 |
|------|------|------|------|
| 项目约定 (long-term) | {N} | {N} | {N} |
| 技术决策 (long-term) | {N} | {N} | {N} |
| 代码模式 (short-term) | {N} | {N} | {N} |
| **合计** | **{N}** | **{N}** | **{N}** |

### 🧠 已萃取的关键知识

{按重要性排序，列出核心记忆条目的摘要，每条一行}

1. **INIT-001**: {摘要}
2. **INIT-002**: {摘要}
3. ...

### ⚠️ 信息缺口

{列出自动探索未能解答的问题}

> 💡 使用 `/x-flow:init --interactive` 可通过交互式对话补充这些信息。

### ✅ 后续建议

- 使用 `/x-flow:run` 启动需求开发（初始化记忆将自动被 PRD 创建和设计阶段利用）
- 使用 `/memory:list` 查看已萃取的记忆条目
- 使用 `/memory:recall {关键词}` 检索特定知识
- 项目结构变化后，再次运行 `/x-flow:init` 增量更新知识
```

### 8.2 记录到每日日志

```
追加到 .codebuddy/memory/daily/{YYYY-MM-DD}.md:

## {HH:MM} 工作空间初始化

- **探索深度**: L{N}
- **执行模式**: {首次/增量/重置}
- **工作空间类型**: {type}
- **萃取记忆**: {N} 条新增, {M} 条更新, {K} 条失效
- **搜索预算**: {已用}/{上限}
```

---

## 🚨 约束

1. **搜索预算独立**: 初始化搜索预算与 `/x-flow:run` 的 100 次需求预算互不干扰
2. **不修改项目代码**: 本命令只读取和分析，绝不修改任何项目源码
3. **敏感文件排除**: `.env`、密钥文件等只记录存在性，不读取内容
4. **记忆幂等性**: 多次运行增量更新不会产生重复记忆条目（通过 source + scope + anchor 去重）
5. **搜索工具优先级**: 与飞轮一致 — Grep(P0) > Glob(P1) > codebase_search(P2)
6. **不启动服务**: 初始化只做静态分析，不编译、不启动、不执行任何项目命令
7. **记忆格式兼容**: 所有萃取的记忆条目严格遵循飞轮记忆系统标准格式
8. **source 字段强制**: 所有初始化记忆条目的 `source` 必须为 `"x-flow:init"`
9. **scope 隔离**: 指定目录模式的记忆条目标记 `scope` 为目录路径，增量更新时仅影响同 scope 的条目，不干扰其他目录或全量初始化的记忆
10. **探索范围严格限定**: 指定目录模式下，所有搜索和读取操作只在 explorePaths 范围内执行，不越界访问其他目录
