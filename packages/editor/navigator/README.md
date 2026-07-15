# Editor Navigator

`@viewer-plugin/editor-navigator` 是 monorepo 内的编辑器导航页。它用 Vue 3 + TypeScript + Vite 构建，左侧展示编辑器入口，右侧通过 iframe 打开目标编辑器页面。

## 功能

- 左侧编辑器卡片列表，右侧 iframe 工作区。
- 支持新增、编辑、删除/隐藏编辑器入口。
- 支持 `openMode`（`iframe | external`）两种打开方式。
- 支持“恢复默认”按钮（二次确认后清空自定义层并回到默认配置）。
- 左侧展示“可用/已打开”数量，并对已激活 iframe 显示状态色块。
- 内置入口默认顺序：`Web Wide World` → `高斯格式转换和LOD生成` → `SuperSplat Editor`。
- 自定义配置保存在浏览器 `localStorage`。
- 支持导出 `editors.json`，也可以导入后按 ID 覆盖或跳过冲突项。
- iframe 默认启用 sandbox，并提供刷新、复制链接、新标签打开等工具。

## 开发

```bash
npm install
npm run dev:navigator
```

或进入子包目录：

```bash
cd packages/editor/navigator
npm run dev
```

## 构建与测试

```bash
npm run build:navigator
npm test -w packages/editor/navigator
```

根目录 `npm run build` 会通过 npm workspaces 自动执行本子包的 `build` 脚本。

## 配置格式

导出的 JSON 结构：

```json
{
  "version": 1,
  "entries": [
    {
      "id": "shared-editor",
      "name": "Shared Layout Builder",
      "url": "https://example.com/layout-builder",
      "openMode": "iframe",
      "icon": "🏗️",
      "description": "用于搭建活动页布局的共享编辑器。",
      "sandbox": true,
      "allow": "clipboard-read; clipboard-write; fullscreen",
      "createdAt": 1760000000000,
      "updatedAt": 1760000000000
    }
  ],
  "hiddenBuiltinIds": []
}
```

> 如果目标站点设置了 `X-Frame-Options` 或严格 CSP，浏览器会阻止 iframe 内嵌。此时请使用“新标签打开”。
