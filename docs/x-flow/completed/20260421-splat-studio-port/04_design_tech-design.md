# 技术设计文档 — SplatStudio 编辑器移植

> REQ: 20260421-splat-studio-port

## §1 概述

将独立项目 `splat-editor`（SplatStudio）的完整编辑器 UI 移植到 `packages/scene-operator-template/h5` 项目中，作为新路由页面 `/splat-studio`。

## §2 技术决策

### §2.1 Three.js 版本兼容性

| 项目 | Three.js 版本 |
|------|-------------|
| SplatStudio 源项目 | `0.170.0` |
| H5 项目（via viewer-sdk） | `^0.180.0` |

**决策**: 直接使用 H5 项目已有的 `three ^0.180.0`，不额外安装。SceneEngine 中使用的 API（Scene/PerspectiveCamera/WebGLRenderer/OrbitControls/MeshBasicMaterial/PlaneGeometry/mergeGeometries）在 0.170→0.180 之间无 Breaking Change。

### §2.2 Tailwind CSS 引入策略

H5 项目当前使用原生 CSS + scoped styles，**不使用 Tailwind CSS**。

**决策**: **不引入 Tailwind CSS**。将 SplatStudio 中所有 Tailwind 工具类转换为等效的原生 CSS（scoped styles），原因：
1. 避免对现有页面产生样式副作用
2. 减少构建依赖和复杂度
3. SplatStudio 的 CSS Design Tokens（CSS 变量）可直接复用，只需将 Tailwind 类替换为等价 CSS

### §2.3 图标方案

**决策**: 安装 `lucide-vue-next` 作为依赖。SplatStudio 使用了 30+ 个 lucide 图标，转换为内联 SVG 工作量大且不划算。

### §2.4 Store 隔离策略

**决策**: SplatStudio 的 3 个 Store（editor/scene/panels）独立于 H5 现有 Store，放在 `src/pages/splat-studio/stores/` 下。不与现有 `src/store/app.ts` 合并。

### §2.5 文件组织

所有 SplatStudio 相关文件集中在 `src/pages/splat-studio/` 目录下，与现有页面隔离：

```
src/pages/splat-studio/
├── SplatStudio.vue              # 页面入口（原 App.vue 的内容）
├── engine/
│   └── SceneEngine.ts           # Three.js 场景引擎
├── components/
│   ├── inspector/
│   │   ├── NumberInput.vue
│   │   ├── PropertyGroup.vue
│   │   └── Vector3Input.vue
│   ├── layout/
│   │   ├── MenuBar.vue
│   │   └── StatusBar.vue
│   ├── panels/
│   │   ├── FloatingPanel.vue
│   │   ├── HierarchyPanel.vue
│   │   ├── AssetsPanel.vue
│   │   ├── InspectorPanel.vue
│   │   └── Toolbar.vue
│   ├── ui/
│   │   ├── IconButton.vue
│   │   └── SearchInput.vue
│   └── viewport/
│       ├── Viewport.vue
│       └── ViewportOverlay.vue
├── stores/
│   ├── editor.ts
│   ├── panels.ts
│   └── scene.ts
├── types/
│   ├── editor.ts
│   └── scene.ts
├── mocks/
│   ├── assets.mock.ts
│   └── scene.mock.ts
├── utils/
│   └── icons.ts
└── styles/
    └── tokens.css               # CSS Design Tokens
```

## §3 移植适配要点

### §3.1 路径别名适配

源项目使用 `@/` → `src/`，H5 项目也使用 `@/` → `src/`。但 SplatStudio 组件内的 `@/` 引用需改为页面内部的相对路径引用（因为文件都在 `src/pages/splat-studio/` 下，不在 `src/` 根下）。

**策略**: 所有组件内的 `@/xxx` 导入改为相对路径 `./xxx` 或 `../xxx`。

### §3.2 Tailwind → 原生 CSS 转换

将 Tailwind 工具类转换为 scoped CSS。核心转换映射：
- 布局类: `flex`, `flex-col`, `items-center` → flexbox CSS
- 间距类: `px-3`, `py-1.5`, `gap-2` → padding/gap CSS
- 尺寸类: `w-8`, `h-8`, `h-screen` → width/height CSS
- 颜色类: `bg-bg-base`, `text-accent` → CSS 变量引用
- 过渡类: `transition-all`, `duration-100` → transition CSS
- 自定义 Tailwind 扩展（`text-2xs`, `shadow-panel` 等）→ 直接用 CSS 变量值

CSS Design Tokens（`tokens.css`）中的 CSS 变量保持不变，作为页面级样式导入。

### §3.3 路由配置

在 `src/router/index.ts` 中新增：
```ts
{
  path: '/splat-studio',
  name: 'splatStudio',
  component: () => import('../pages/splat-studio/SplatStudio.vue'),
  meta: { title: 'SplatStudio Editor' }
}
```

### §3.4 全局样式隔离

SplatStudio 的全局样式（body 背景色、滚动条、字体等）不能影响其他页面。策略：
- `tokens.css` 中的 CSS 变量以 `:root` 定义，仅在编辑器组件内通过 `var()` 引用
- 全局样式（body/滚动条）改为 scoped 到编辑器容器内
- SplatStudio 页面容器设置 `height: 100vh; width: 100vw; overflow: hidden`

## §4 依赖变更

### 需要安装
- `lucide-vue-next`: `^0.468.0`

### 无需安装
- `three`: 已有（via viewer-sdk `^0.180.0`）
- `pinia`: 已有（`^3.0.3`）
- `tailwindcss`: 不引入

## §5 风险评估

| 风险 | 级别 | 缓解措施 |
|------|------|---------|
| Three.js 0.170→0.180 API 差异 | 🟢 低 | SceneEngine 使用的均为稳定 API |
| Tailwind→原生 CSS 转换遗漏 | 🟡 中 | 逐组件对比视觉效果 |
| CSS 变量名与现有样式冲突 | 🟢 低 | SplatStudio 使用独特前缀命名 |
| Pinia Store 命名冲突 | 🟢 低 | 使用唯一的 store id 前缀 |
