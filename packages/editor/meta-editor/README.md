# Meta Editor

`@viewer-plugin/meta-editor` 是 monorepo 内的 meta.json 可视化编辑器。Vue 3 + TypeScript + Vite 构建，提供以 `ProjectConfig` 类型为白名单的字段编辑、实时预览、本地/远程导入、ZIP 打包导出等能力。

## 功能

- 通用 Schema 驱动渲染（基础控件 12 种 + auto-object / array / group 自动推断）。
- 占位行 + 添加 / 移除：未配置字段不静默写默认值，避免污染导入配置。
- 本地导入（File System Access API 授权目录读相对路径素材）+ 远程 URL 导入。
- 实时预览（接入 `@tencent/viewer-sdk` 的 ViewerSDK，支持 spark / gaussian-splats-3d / playcanvas / gracia 多后端）。
- 必填字段校验（导出前提示性弹窗，不强制阻断）。
- ZIP 打包导出（meta.json + 本地素材）。

## 开发

```bash
npm install
npm run dev:meta
```

或进入子包目录：

```bash
cd packages/editor/meta-editor
npm run dev
```

默认端口 `5174`。

## 构建

```bash
npm run build:meta
```

输出到 `packages/editor/meta-editor/dist/`。

## 依赖说明

- `@tencent/viewer-sdk`（工作区内部包，提供 `ViewerSDK` 渲染能力）
- `jszip`（ZIP 打包/解包）
- `lucide-vue-next`（图标）
