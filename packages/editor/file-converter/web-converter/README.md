# Splat Studio Web Converter

纯前端 3DGS 文件转换工具，集成：

- `@playcanvas/splat-transform`：`.ply` / `.spz` / `.splat` / `.sog` / `.ksplat` / `.lcc` 到 `.ply` / `.sog` / `.spz` / `.glb` / `.csv` / `.html` 等格式
- `build-lod-wasm`：将 Spark `build-lod` 封装成浏览器 WASM，输出 `.rad` / `.radc` / `.spz` 分块

## 安装

```powershell
cd D:\Project\CodeBuddy\sparkLOD\web-converter
npm install
```

## 构建 build-lod WASM

首次使用 LOD 功能前运行：

```powershell
cd D:\Project\CodeBuddy\sparkLOD
powershell.exe -ExecutionPolicy Bypass -File .\scripts\build-wasm-for-web.ps1
```

产物会生成到：

```text
web-converter/src/wasm/build-lod/pkg/
```

## 开发

```powershell
cd D:\Project\CodeBuddy\sparkLOD\web-converter
npm run dev
```

## 生产构建

```powershell
npm run build
```

构建结果在 `web-converter/dist/`，可以直接部署到 Nginx / Vercel / Netlify / 任意静态 CDN。

## URL 输入限制

网络 URL 输入由浏览器 `fetch` 完成，目标服务器必须允许跨域：

```http
Access-Control-Allow-Origin: *
```

如果 URL 不允许 CORS，页面会提示下载失败，但不会影响本地文件转换。

## 注意事项

- 所有转换在浏览器内运行，文件不会上传服务器。
- 大文件（>500 MB）会触发风险提示，WASM 受浏览器内存限制。
- 多文件输出会自动打包 ZIP 下载。
