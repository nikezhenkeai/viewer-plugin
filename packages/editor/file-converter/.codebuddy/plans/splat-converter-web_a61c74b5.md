---
name: splat-converter-web
overview: 基于 Vite + 原生 TS 搭建纯前端在线转换网页，集成 splat-transform（NPM 库）和 build-lod（编译为 WASM），支持本地文件和 URL 输入，转换后浏览器直接下载。
design:
  architecture:
    framework: html
  styleKeywords:
    - 极简
    - 玻璃拟态
    - 开发者工具
    - 紫蓝渐变
    - 深色主题
    - 微动画
  fontSystem:
    fontFamily: Inter, PingFang SC, system-ui
    heading:
      size: 28px
      weight: 700
    subheading:
      size: 18px
      weight: 600
    body:
      size: 14px
      weight: 400
  colorSystem:
    primary:
      - "#6366F1"
      - "#8B5CF6"
      - "#3B82F6"
    background:
      - "#0B0F1A"
      - "#111827"
      - "#1F2937"
      - "#F8FAFC"
    text:
      - "#F9FAFB"
      - "#9CA3AF"
      - "#111827"
    functional:
      - "#10B981"
      - "#F59E0B"
      - "#EF4444"
      - "#3B82F6"
todos:
  - id: scaffold-web-app
    content: 在 `web-converter/` 初始化 Vite + TS 项目，配置 worker/wasm，搭建主页面骨架、Tab 切换、主题、全局样式
    status: completed
  - id: core-utils
    content: 实现 `core/types.ts`、`inputResolver.ts`、`download.ts`(含 fflate ZIP)、`jobManager.ts` 与通用组件 FileInput/ParamPanel/ProgressBar/LogPanel/ResultCard
    status: completed
    dependencies:
      - scaffold-web-app
  - id: transform-feature
    content: 实现 `transform.worker.ts` 和 `ConvertView.ts`，接入 `@playcanvas/splat-transform` 完成本地/URL 输入到所有支持输出格式的转换、Actions 参数、日志桥接
    status: completed
    dependencies:
      - core-utils
  - id: build-lod-wasm-crate
    content: 使用 [subagent:code-explorer] 调研 build-lod 源码，新建 `spark/rust/build-lod-wasm` crate，导出 `build_lod` 函数支持 rad/rad-chunked/spz/spz-chunked，关闭 GPU feature
    status: completed
  - id: wasm-build-script
    content: 编写 `scripts/build-wasm-for-web.ps1`，跑通 wasm-pack 输出到 `web-converter/src/wasm/build-lod/`，并补充 README 构建说明
    status: completed
    dependencies:
      - build-lod-wasm-crate
  - id: lod-feature
    content: 实现 `buildLod.worker.ts` 和 `LodView.ts`，加载 WASM、参数面板（算法/base/输出格式）、多文件 ZIP 下载、WASM 失败降级提示
    status: completed
    dependencies:
      - core-utils
      - wasm-build-script
  - id: self-test
    content: 发布前自测：跑通 splat-transform 全部输入/输出格式矩阵冒烟用例（用 model/sanyapo_v3 真实文件 + 公网 URL 各一组），跑通 build-lod 四种输出格式（rad/rad-chunked/spz/spz-chunked）与 3 个 base 值（1.5/3.0/8.0）；验证本地+URL 两种输入、ZIP 多文件下载、取消按钮、Worker 错误捕获、大文件警告、CORS 失败提示；在 Chrome 与 Edge 各跑一遍冒烟；产出 `web-converter/SELF_TEST.md` 自测报告（含每条用例的输入/参数/期望/实际/截图占位），修复发现的 P0/P1 问题
    status: completed
    dependencies:
      - transform-feature
      - lod-feature
  - id: polish-deploy
    content: 完善大文件警告、CORS 错误处理、错误模态、响应式适配；配置 `vite build` 产物，编写部署说明（Nginx/Vercel/Netlify）
    status: completed
    dependencies:
      - self-test
---

## 产品概述

搭建一个公网可访问的在线 3D 高斯泼溅（3DGS）文件转换网站，将 `spark` 的 LOD 构建能力与 `@playcanvas/splat-transform` 的多格式转换能力封装成统一的 Web 工具，用户在浏览器内即可完成转换并下载结果。整体纯前端，无后端依赖。

## 核心功能

### 1. 文件输入

- 本地文件：拖拽 + 点击选择，支持单个/多个文件（SOG/meta.json 这类多文件输入用文件夹/多选）
- 网络 URL：粘贴 URL，前端 `fetch` 拉取（提示 CORS 要求，给出常见可用镜像示例）
- 输入格式校验：根据后缀自动识别，给出可用的输出选项

### 2. 两类转换功能（Tab 切换）

**Tab A：格式转换（splat-transform）**

- 输入格式：`.ply` / `.compressed.ply` / `.sog` / `meta.json` / `.spz` / `.splat` / `.ksplat` / `.lcc`
- 输出格式：`.ply` / `.compressed.ply` / `.sog` / `meta.json` / `.spz` / `.glb` / `.csv` / `.html`
- 可选 Actions（按需开启）：translate / rotate / scale / filter-harmonics / filter-nan / decimate / morton-order / summary
- SPZ 选项：`--spz-version` (3/4)
- SOG 选项：`--iterations` 迭代次数

**Tab B：LOD 构建（build-lod，WASM）**

- 输入：`.ply` / `.spz`（先解析为内部表示再喂给 build-lod WASM）
- 输出格式：`.rad` / `.rad-chunked`（含 `.radc` 多分块） / `.spz` / `.spz-chunked`（多个 `.spz`）
- 参数：`--quality` / `--quick` / `--bhatt-lod=<n>` / `--tiny-lod=<n>`（base 滑块，1.1 ~ 16.0）

### 3. 转换执行与下载

- 转换在 Web Worker 中运行，主线程展示进度条 + 日志（捕获原 logger 输出）
- 单文件输出：`Blob` + `<a download>` 直接下载
- 多文件输出（chunked、SOG 解包、unbundled HTML）：自动打包为 ZIP（用 `fflate`）后下载
- 取消按钮：终止当前 Worker

### 4. 视觉与体验

- 顶部：站点 Logo + Tab（格式转换 / LOD 构建）
- 主区：左侧"输入区"（拖拽框 + URL 输入框 + 文件列表卡片），右侧"参数面板 + 输出格式选择"
- 底部：执行按钮、进度条、运行日志（折叠抽屉）、下载结果卡片
- 深色/浅色主题，移动端响应式（最小可用，主要面向桌面）

## 技术栈

- 构建：Vite 6 + 原生 TypeScript（不引入 React/Vue）
- 样式：原生 CSS Modules（轻量），或单文件 CSS + CSS 变量主题
- 转换库：
- `@playcanvas/splat-transform`（npm 直接依赖，`MemoryReadFileSystem` / `MemoryFileSystem` / `UrlReadFileSystem` 已就绪）
- 自研 `build-lod-wasm`（基于 `spark/rust/build-lod` 改造为 `cdylib`，wasm-pack `--target web` 产物）
- 打包工具：`fflate`（spark 已用，复用同款）做 ZIP 输出
- 并发：Web Worker（`new Worker(new URL(...), { type: 'module' })`）+ `Transferable` ArrayBuffer
- 部署：纯静态产物（dist/），可丢到 Nginx / Vercel / Netlify 任意 CDN

## 实现思路

### 整体策略

单页 SPA（无路由库，用本地状态切 Tab）。所有重活全部进 Worker，主线程只做 UI 与文件 IO 调度。两类转换共用 "Job" 抽象（输入文件集 → 参数 → 结果文件集），UI 渲染只读 Job 状态机。

### build-lod 的 WASM 化（最大风险点，重点说明）

1. **新建 wasm crate**：`spark/rust/build-lod-wasm/`（不修改原 `build-lod/` 目录），`Cargo.toml` 设置 `crate-type = ["cdylib", "rlib"]`，依赖 `spark-lib`（复用全部 LOD 核心算法）
2. **关闭 GPU feature**：`default-features = false`（去掉 `wgpu`/`pollster`/`bytemuck`/`half` 的 GPU 路径），LOD 构建本身是 CPU 算法，不需要 GPU
3. **抽取 main.rs 的 IO 逻辑**：把 `std::fs::read` 替换为 `Uint8Array` 入参；把 `std::fs::write` 替换为 `Vec<{filename, Uint8Array}>` 出参；保留 LOD 树构建与编码逻辑
4. **导出函数**：

- `#[wasm_bindgen] pub fn build_lod(input_bytes: Uint8Array, input_ext: &str, opts: JsValue) -> Result<JsValue, JsValue>`
- opts 通过 `serde-wasm-bindgen` 反序列化，结构对应 CLI 参数（`output_format`、`base`、`algorithm` 等）
- 返回 `[{ filename: string, data: Uint8Array }]`

5. **构建脚本**：复用 `build_rust_wasm.ps1` 模式，新增条目执行 `wasm-pack build --target web --release` 输出到 `web-converter/src/wasm/build-lod/pkg/`
6. **风险兜底**：若 `spark-lib` 某些依赖（如 `wgpu`/`half`）在 `wasm32-unknown-unknown` 上无法编译，先在 spark-lib 加 `#[cfg(not(target_arch = "wasm32"))]` 屏蔽 GPU 路径；若仍卡住，提供 fallback 提示（保留 splat-transform 自身的 `--lod` action 作为简化替代）

### splat-transform 的浏览器接入

- 直接 `import { readFile, writeFile, processDataTable, MemoryReadFileSystem, MemoryFileSystem, UrlReadFileSystem, getInputFormat, getOutputFormat, logger } from '@playcanvas/splat-transform'`
- 本地文件 → `MemoryReadFileSystem`（把 `File.arrayBuffer()` 喂进去）
- 网络 URL → `UrlReadFileSystem`（库内置 `fetch`）
- 输出统一写到 `MemoryFileSystem`，遍历 `memFs.files` Map，单文件直接下载，多文件打 ZIP
- 进度/日志：用 `logger.setLogger({ ... })` 把库日志桥接到 Worker `postMessage`，主线程渲染

### 性能与可靠性

- 转换全部在 Worker：主线程零阻塞
- 内存：`File` → `ArrayBuffer` 用 `transferable` 转移所有权进 Worker，避免拷贝
- 大文件（>500MB）警告提示：wasm32 内存上限约 4GB，给出风险弹窗
- 取消：`worker.terminate()` 直接销毁，UI 状态回滚
- 失败：catch 全部 throw，UI 弹出错误详情 + 复制按钮（含 stack）

### 避免技术债

- 完全复用 `spark/rust/build-lod` 与 `spark-lib` 的算法实现，新 crate 只做"接口层"，不复制业务代码
- splat-transform 直接 npm 引入，不 fork 不重写
- 通用 UI 组件（拖拽框、参数面板、进度条）单独封装，两个 Tab 复用

## 实现执行要点

- **日志桥接**：调用 `logger.setLogger({ log, warn, error, progress })`，所有回调 `self.postMessage({ type: 'log', level, text })`；进度类消息单独走 `type: 'progress'`，主线程节流（rAF）渲染避免狂刷
- **CORS 提示**：URL 输入框旁边放小问号气泡，说明"目标服务器需返回 `Access-Control-Allow-Origin`"，并预置 2-3 个常见公共 demo URL 作为占位符
- **WASM 加载**：异步 `init()` 一次性加载，后续每次任务复用同一个 WASM 实例；加载失败回退到"格式转换"Tab 并禁用 LOD Tab，给出"WASM 初始化失败"的提示
- **下载文件命名**：保留原文件名（不带后缀） + 输出后缀；chunked 输出用原名加 `-0`/`-1` 后缀；ZIP 包名为 `<basename>-lod.zip`
- **不污染原仓库**：所有改动集中在 `web-converter/` 和 `spark/rust/build-lod-wasm/`（新增目录），原 `build-lod/` 一行不改
- **包体积**：splat-transform 的 `dist/index.mjs` 较大，依赖 `playcanvas`（peer dep）必须装；WASM 文件用 Vite `?url` 引用避免被 inline

## 架构设计

```mermaid
graph TB
    subgraph Browser[浏览器主线程]
        UI[Vite + TS SPA<br/>Tab + 参数面板 + 文件管理]
        Download[Blob 下载 / fflate ZIP]
    end

    subgraph WorkerA[Worker: 格式转换]
        ST[splat-transform 库<br/>readFile/processDataTable/writeFile]
        MemFS[MemoryFileSystem]
        UrlFS[UrlReadFileSystem]
    end

    subgraph WorkerB[Worker: LOD 构建]
        WASM[build-lod-wasm<br/>wasm-bindgen 导出]
        SparkLib[复用 spark-lib<br/>LOD 算法]
    end

    UI -- 本地File/URL + 参数 --> WorkerA
    UI -- 本地File/URL + 参数 --> WorkerB
    WorkerA -- {filename, Uint8Array}[] --> Download
    WorkerB -- {filename, Uint8Array}[] --> Download
    WASM --> SparkLib
    ST --> MemFS
    ST --> UrlFS
```

## 目录结构

新增独立 `web-converter/` 项目；`spark/rust/` 下新增一个 WASM 包装 crate。**完全不修改 `spark/` 与 `splat-transform/` 现有源码**。

```
sparkLOD/
├── web-converter/                            # [NEW] 独立 Vite + TS 项目
│   ├── index.html                            # [NEW] SPA 入口，挂载 #app
│   ├── package.json                          # [NEW] 依赖 vite, typescript, @playcanvas/splat-transform, fflate, playcanvas (peer)
│   ├── vite.config.ts                        # [NEW] Vite 配置：worker.format=es, 处理 .wasm 资源, 配置 base 路径
│   ├── tsconfig.json                         # [NEW] strict TS 配置
│   ├── public/
│   │   └── favicon.svg                       # [NEW] 站点图标
│   └── src/
│       ├── main.ts                           # [NEW] 入口：初始化 App、挂载到 #app、注册 Tab 路由（hash 路由）
│       ├── app.ts                            # [NEW] App 类：管理 Tab 状态、全局错误处理、主题切换
│       ├── styles/
│       │   ├── global.css                    # [NEW] 全局变量、深浅主题、reset
│       │   └── components.css                # [NEW] 通用组件样式（按钮、卡片、进度条）
│       ├── components/
│       │   ├── FileInput.ts                  # [NEW] 拖拽 + 多选 + URL 输入组件，emit 'files' 事件，输出统一 InputFile[] 结构
│       │   ├── ParamPanel.ts                 # [NEW] 通用参数面板渲染器，按 Schema 渲染 number/select/checkbox/text/slider
│       │   ├── ProgressBar.ts                # [NEW] 进度条 + 百分比 + 当前阶段文字
│       │   ├── LogPanel.ts                   # [NEW] 折叠日志抽屉，支持 info/warn/error 着色 + 复制
│       │   ├── ResultCard.ts                 # [NEW] 转换结果展示（文件列表 + 下载按钮 + 重新转换）
│       │   └── TabBar.ts                     # [NEW] 顶部 Tab 切换
│       ├── views/
│       │   ├── ConvertView.ts                # [NEW] 格式转换 Tab：组合 FileInput + 输出格式下拉 + Actions 面板 + 运行按钮
│       │   └── LodView.ts                    # [NEW] LOD 构建 Tab：组合 FileInput + 算法选择 + base 滑块 + 输出格式选择 + 运行按钮
│       ├── workers/
│       │   ├── transform.worker.ts           # [NEW] splat-transform 转换 Worker：接收 InputFile[] + 参数，调用 readFile/processDataTable/writeFile，回传 OutputFile[]
│       │   └── buildLod.worker.ts            # [NEW] LOD 构建 Worker：动态 import WASM pkg、init、调用 build_lod 导出函数，回传 OutputFile[]
│       ├── core/
│       │   ├── types.ts                      # [NEW] 公共类型：InputFile、OutputFile、JobStatus、TransformParams、LodParams
│       │   ├── jobManager.ts                 # [NEW] Job 抽象：start/cancel/onProgress/onLog/onResult，封装 Worker 通信
│       │   ├── download.ts                   # [NEW] 单文件 Blob 下载 + 多文件 ZIP 打包（用 fflate）
│       │   ├── inputResolver.ts              # [NEW] URL/File 统一为 InputFile（含 filename + ArrayBuffer），处理 URL fetch + CORS 错误
│       │   ├── transformSchema.ts            # [NEW] splat-transform 的输入/输出格式映射 + Actions 参数 Schema 定义
│       │   └── lodSchema.ts                  # [NEW] build-lod 参数 Schema 定义（algorithm/base/outputFormat）
│       └── wasm/
│           └── build-lod/                    # [NEW] wasm-pack 输出目录（git 忽略 .wasm，构建脚本生成）
│               ├── build_lod_wasm.js         # [GEN] wasm-bindgen 胶水
│               ├── build_lod_wasm_bg.wasm    # [GEN] WASM 二进制
│               └── build_lod_wasm.d.ts       # [GEN] 类型声明
├── spark/
│   └── rust/
│       ├── Cargo.toml                        # [MODIFY] workspace.members 新增 "build-lod-wasm"
│       └── build-lod-wasm/                   # [NEW] WASM 包装 crate
│           ├── Cargo.toml                    # [NEW] crate-type = ["cdylib","rlib"], 依赖 spark-lib (no GPU), wasm-bindgen, js-sys, serde-wasm-bindgen, serde
│           └── src/
│               └── lib.rs                    # [NEW] 导出 #[wasm_bindgen] build_lod(input, ext, opts) -> Result<JsValue,JsValue>；内部调用 spark-lib 完成 LOD 树构建并按 opts.output_format 编码为 rad/spz/chunked，返回 [{filename, data}]
└── scripts/
    └── build-wasm-for-web.ps1                # [NEW] 一键脚本：cd spark/rust/build-lod-wasm; wasm-pack build --target web --release --out-dir ../../../web-converter/src/wasm/build-lod
```

## 关键接口定义

```typescript
// web-converter/src/core/types.ts
export interface InputFile {
  name: string;            // 文件名（含扩展名）
  data: ArrayBuffer;       // 二进制内容
  source: 'local' | 'url';
  sourceUrl?: string;
}

export interface OutputFile {
  name: string;
  data: Uint8Array;
  mimeType?: string;
}

export type JobStatus = 'idle' | 'running' | 'done' | 'error' | 'cancelled';

export interface JobMessage {
  type: 'progress' | 'log' | 'done' | 'error';
  payload: any;
}
```

```rust
// spark/rust/build-lod-wasm/src/lib.rs (签名)
#[derive(serde::Deserialize)]
pub struct BuildLodOptions {
    pub algorithm: String,      // "quick" | "quality" | "tiny" | "bhatt"
    pub base: f32,              // 1.1 ~ 16.0
    pub output_format: String,  // "rad" | "rad-chunked" | "spz" | "spz-chunked"
}

#[wasm_bindgen]
pub fn build_lod(
    input_bytes: &[u8],
    input_ext: &str,
    opts: JsValue,
) -> Result<JsValue, JsValue>;  // 返回 [{ filename: string, data: Uint8Array }]
```

## 设计风格

采用现代极简 + 玻璃拟态混搭风格，深色为主、可切换浅色。整体气质偏开发者工具站（类似 Vercel、Bun、Vite 官方站），强调"工具感"与高级感，避免花哨。核心配色使用紫蓝渐变作为主色，玻璃面板做信息分区。

## 整体布局

- **顶部导航条**（60px 高）：左侧 Logo + 站点名 "Splat Studio"；中部 Tab 切换（格式转换 / LOD 构建）；右侧主题切换 + GitHub 链接
- **主工作区**（两栏，max-width 1280px 居中）：
- 左栏（约 40%）：输入区。大型拖拽框（虚线边框 + 渐变 hover 效果）→ URL 输入框 → 文件列表卡片（每个文件显示名/大小/来源 + 移除按钮）
- 右栏（约 60%）：参数面板。顶部"输出格式"大型下拉选择，下方按分组折叠的参数（基础参数始终展开，高级参数默认折叠）
- **底部执行区**（吸底卡片）：运行按钮（主色渐变，loading 时变为环形进度）+ 进度条 + 当前阶段文字 + 取消按钮
- **结果区**（运行完成后从底部滑入）：成功 toast + 文件列表卡片 + 一键下载按钮（单文件直下，多文件 ZIP）
- **日志抽屉**：右下角悬浮按钮，点击从右侧滑入，等宽字体显示日志，支持复制全部

## 视觉细节

- 卡片：8px 圆角 + 1px 边框 + 微弱毛玻璃背景（`backdrop-filter: blur(12px)`）
- 主按钮：紫蓝渐变 + hover 微微上浮 + box-shadow 加深
- 进度条：渐变填充 + 流动光带动画
- 拖拽 hover 状态：边框变实线 + 内部渐变光晕呼吸动画
- 文件卡片：左侧文件类型小图标（ply/spz/sog/...）+ 名字 + 灰色小字大小/来源 + 右侧删除按钮
- 微动画：所有状态切换 200~250ms 过渡；运行按钮点击有 ripple 反馈

## 响应式

- 桌面（≥1024px）：双栏布局
- 平板（768~1024px）：单栏堆叠，输入区在上，参数在下
- 移动（<768px）：基本可用即可，不重点优化

## 发布前自测（必做，作为独立 todo `self-test`）

在 `polish-deploy` 之前插入一个完整的自测环节，必须全部通过才能进入部署。产出 `web-converter/SELF_TEST.md` 自测报告（含每条用例的输入/参数/期望/实际/截图占位）。

### 1. 功能矩阵冒烟（splat-transform）

用本仓库 `model/sanyapo_v3/` 下的真实 `.splat` 与 `.sog` 文件，以及一组公网 demo URL，覆盖以下转换矩阵（每格至少 1 例）：

| 输入 \ 输出 | ply | compressed.ply | sog | spz | glb | csv | html |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ply | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| spz | ✓ |  | ✓ |  |  |  |  |
| splat | ✓ |  | ✓ | ✓ |  |  |  |
| sog | ✓ |  |  | ✓ |  |  |  |


并验证 Actions 至少 3 条链路：`-s 0.5 -t 0,0,10`、`--filter-harmonics 2`、`--decimate 50%`。

### 2. LOD 构建（build-lod WASM）

- 输出格式 4 种：`rad`、`rad-chunked`、`spz`、`spz-chunked` 各跑 1 例
- base 值 3 个：`1.5`（quick 等价）、`3.0`、`8.0` 各跑 1 例，对比输出文件大小与"渐进感"
- 输入文件至少 2 个量级：约 16 MB 的 `.spz` 和约 100 MB 的 `.ply`

### 3. 输入来源

- 本地：拖拽 1 个、点击选 1 个、多选 3 个（验证文件列表）
- URL：1 个允许 CORS 的、1 个不允许 CORS 的（验证错误提示友好）
- 大文件：> 500 MB 触发警告弹窗

### 4. 交互与稳定性

- 取消按钮：转换中点击 → Worker 立即终止、UI 回到 idle
- 错误捕获：故意传错文件后缀 → 错误模态弹出、可复制 stack
- 多文件下载：chunked 输出自动打 ZIP、ZIP 包名正确（`<basename>-lod.zip`）
- 日志桥接：抽屉里能看到 splat-transform / build-lod 的实时日志，颜色分级正确
- 主题切换：深色 ↔ 浅色 无样式断裂
- WASM 失败降级：故意删除 WASM 文件 → LOD Tab 禁用并显示初始化失败提示，格式转换 Tab 正常可用

### 5. 跨浏览器冒烟

- Chrome 最新版：完整跑一遍
- Edge 最新版：完整跑一遍
- Firefox：基本功能跑通即可（WebAssembly 兼容性确认）

### 6. 验收标准

- 所有矩阵冒烟用例 100% 通过
- 没有 P0（崩溃/数据损坏）、P1（核心功能不可用）问题
- P2（体验问题）允许进入 `polish-deploy` 阶段一并修复
- `SELF_TEST.md` 报告完整，可作为后续回归基线

## 页面规划（共 1 个主页 + 模态层）

1. **主页**（一站式）：含两个 Tab，所有功能都在一个页面切换，无需路由跳转
2. **设置抽屉**：主题切换、默认参数预设、关于
3. **错误模态**：转换失败时弹出，含错误信息 + 复制按钮 + 帮助链接

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 深入探索 `spark/rust/build-lod/src/main.rs` 与 `spark-lib`，识别 LOD 树构建、IO、编码模块的边界，确认哪些函数可直接复用、哪些需要在 WASM 包装层重新封装；同时枚举 `spark-lib` 对 `wgpu`/`std::fs` 的引用点以便条件编译屏蔽
- Expected outcome: 产出可直接照搬到 `build-lod-wasm/src/lib.rs` 的函数调用清单与必要的 `cfg` 屏蔽列表，确保 WASM 编译一次通过