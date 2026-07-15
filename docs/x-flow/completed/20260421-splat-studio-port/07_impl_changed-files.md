# 变更文件清单 — SplatStudio 编辑器移植

> REQ: 20260421-splat-studio-port

## 新增文件 (28 个)

### 配置文件
- `packages/scene-operator-template/h5/tailwind.config.js` — Tailwind CSS 配置（仅扫描 splat-studio 目录）
- `packages/scene-operator-template/h5/postcss.config.js` — PostCSS 配置

### 页面入口
- `src/pages/splat-studio/SplatStudio.vue` — 编辑器页面入口组件

### 引擎
- `src/pages/splat-studio/engine/SceneEngine.ts` — Three.js 场景引擎

### 组件 (14 个)
- `src/pages/splat-studio/components/inspector/NumberInput.vue`
- `src/pages/splat-studio/components/inspector/PropertyGroup.vue`
- `src/pages/splat-studio/components/inspector/Vector3Input.vue`
- `src/pages/splat-studio/components/layout/MenuBar.vue`
- `src/pages/splat-studio/components/layout/StatusBar.vue`
- `src/pages/splat-studio/components/panels/FloatingPanel.vue`
- `src/pages/splat-studio/components/panels/HierarchyPanel.vue`
- `src/pages/splat-studio/components/panels/AssetsPanel.vue`
- `src/pages/splat-studio/components/panels/InspectorPanel.vue`
- `src/pages/splat-studio/components/panels/Toolbar.vue`
- `src/pages/splat-studio/components/ui/IconButton.vue`
- `src/pages/splat-studio/components/ui/SearchInput.vue`
- `src/pages/splat-studio/components/viewport/Viewport.vue`
- `src/pages/splat-studio/components/viewport/ViewportOverlay.vue`

### 状态管理 (3 个)
- `src/pages/splat-studio/stores/editor.ts`
- `src/pages/splat-studio/stores/panels.ts`
- `src/pages/splat-studio/stores/scene.ts`

### 类型定义 (2 个)
- `src/pages/splat-studio/types/editor.ts`
- `src/pages/splat-studio/types/scene.ts`

### Mock 数据 (2 个)
- `src/pages/splat-studio/mocks/assets.mock.ts`
- `src/pages/splat-studio/mocks/scene.mock.ts`

### 工具 & 样式 (2 个)
- `src/pages/splat-studio/utils/icons.ts`
- `src/pages/splat-studio/styles/tokens.css`

## 修改文件 (2 个)

- `packages/scene-operator-template/h5/package.json` — 新增 lucide-vue-next、tailwindcss、postcss、autoprefixer 依赖
- `src/router/index.ts` — 新增 `/splat-studio` 路由

## 移植适配说明

- 所有 `@/` 导入路径已改为相对路径（因为文件位于 `src/pages/splat-studio/` 子目录下）
- Tailwind CSS 配置的 `content` 仅扫描 `src/pages/splat-studio/**` 目录，不影响其他页面
- Store ID 保持原名（editor/panels/scene），因为 H5 项目现有 Store 只有 `app`，不冲突
- Three.js 复用 viewer-sdk 提供的 `^0.180.0`
- Linter 检查: 0 错误
