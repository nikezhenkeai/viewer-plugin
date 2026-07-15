# Splat Studio 发布前自测报告

测试时间：2026-05-18  
测试环境：Windows / Node.js / Vite Dev Server / Chrome DevTools MCP

## 1. 构建检查

| 用例 | 命令/操作 | 结果 |
| :--- | :--- | :--- |
| TypeScript + Vite 生产构建 | `npm run build` | 通过 |
| Rust WASM 类型检查 | `cargo check -p build-lod-wasm --target wasm32-unknown-unknown` | 通过 |
| WASM 构建 | `scripts/build-wasm-for-web.ps1` | 通过，产物在 `src/wasm/build-lod/pkg/` |

备注：Vite 构建存在 `@playcanvas/splat-transform` 内部 `webp.wasm` 和 `module` externalized 警告，当前构建成功；后续如果 SOG 浏览器压缩遇到 WebP wasm 运行时路径问题，按 P1 处理。

## 2. 首屏与交互冒烟

| 用例 | 操作 | 期望 | 实际 |
| :--- | :--- | :--- | :--- |
| 首页加载 | 打开 `http://127.0.0.1:5174` | 首屏展示 Logo、Tab、输入区、参数区、日志区 | 通过 |
| 控制台检查 | Chrome DevTools `error/warn/issue` | 无错误 | 通过 |
| Tab 切换 | 点击 `LOD 构建` | LOD 参数面板展示 | 通过 |
| 可访问性基础检查 | 表单控件 id/name issue | 无 issue | 通过 |
| favicon | 浏览器不再请求 404 favicon.ico | 无 404 | 通过 |

## 3. splat-transform 冒烟

真实输入：`model/testspark/grid_115_point_cloud_translated.splat`

| 输入 | 输出 | Actions | 实际输出 | 结果 |
| :--- | :--- | :--- | :--- | :--- |
| `.splat` | `.ply` | `scale=0.5 + translate=0,0,10 + filterNaN` | `sample.ply: 58,304,987 bytes` | 通过 |
| `.splat` | `.spz` | 同上 | `sample.spz: 16,916,840 bytes` | 通过 |
| `.splat` | `.csv` | 同上 | `sample.csv: 277,596,107 bytes` | 通过 |

待人工补充：浏览器 UI 内本地拖拽/下载保存截图。

## 4. build-lod WASM 冒烟

真实输入：`model/testspark/stream/grid_115_point_cloud_translated-lod-22.spz`

| 输出格式 | 参数 | 实际输出 | 结果 |
| :--- | :--- | :--- | :--- |
| `rad` | `algorithm=quick, base=1.5` | `smoke-lod.rad: 940,896 bytes` | 通过 |
| `rad-chunked` | `algorithm=quick, base=1.5` | `smoke-lod.rad: 624 bytes`, `smoke-lod-0.radc: 940,312 bytes` | 通过 |
| `spz` | `algorithm=quick, base=1.5` | `smoke-lod.spz: 895,518 bytes` | 通过 |
| `spz-chunked` | `algorithm=quick, base=1.5` | `smoke-lod-0.spz: 895,518 bytes` | 通过 |

发现并修复：

- P1：SPZ 解码后 `max_sh_degree` 可能大于实际 SH 数组长度，LOD 合并访问 `sh1[index]` 越界。
- 修复：`build-lod-wasm` 解码后执行 `normalize_sh_degree()`，并在 `maxSh` 参数设置后再次归一化；同时 `clear_children()` 后重建 LOD。

## 5. 输入来源与错误处理

| 用例 | 状态 | 说明 |
| :--- | :--- | :--- |
| 本地文件选择 | 待人工浏览器补充 | UI 已实现拖拽/点击选择/多选 |
| URL 输入允许 CORS | 待人工补充 | UI 已实现 `fetch` + CORS 错误提示 |
| URL 输入不允许 CORS | 待人工补充 | 代码已捕获 TypeError 并提示 CORS |
| 大文件 > 500MB | 代码路径完成 | `inputResolver.getLargeFileWarnings()` 已实现 |
| 取消任务 | 代码路径完成 | `JobManager.cancel()` 通过 `worker.terminate()` 实现 |
| 多文件 ZIP | 代码路径完成 | `downloadOutput()` 使用 `fflate.zipSync` |

## 6. 跨浏览器

| 浏览器 | 状态 |
| :--- | :--- |
| Chrome | 首屏 + LOD Tab + 控制台检查通过 |
| Edge | 待人工补充 |
| Firefox | 待人工补充 |

## 7. 当前验收结论

- P0：未发现。
- P1：已发现 1 个 WASM 越界问题并修复。
- P2：仍建议后续人工补充 UI 端真实下载、Edge/Firefox、CORS URL 用例截图。
- 当前代码已通过：`npm run build`、`cargo check`、`wasm-pack build`、核心 WASM/转换库 Node 冒烟。
