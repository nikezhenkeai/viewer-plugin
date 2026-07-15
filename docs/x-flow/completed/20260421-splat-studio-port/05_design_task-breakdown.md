# 任务拆分清单 — SplatStudio 编辑器移植

> REQ: 20260421-splat-studio-port | 技术设计: 04_design_tech-design.md

## 任务总览

| # | 任务 | 优先级 | 预估复杂度 | 依赖 |
|---|------|--------|-----------|------|
| T1 | 安装依赖 + 创建目录结构 | P0 | 低 | 无 |
| T2 | 移植基础层（types + mocks + utils + styles） | P0 | 低 | T1 |
| T3 | 移植 Three.js 引擎 (SceneEngine) | P0 | 中 | T1 |
| T4 | 移植 Pinia Stores | P0 | 低 | T2 |
| T5 | 移植 UI 基础组件 (ui/) | P0 | 中 | T2 |
| T6 | 移植 Inspector 子组件 (inspector/) | P0 | 中 | T5 |
| T7 | 移植 Viewport 组件 (viewport/) | P0 | 中 | T3, T4 |
| T8 | 移植 Panel 组件 (panels/) | P0 | 高 | T4, T5, T6 |
| T9 | 移植 Layout 组件 (layout/) | P0 | 中 | T4, T5 |
| T10 | 创建页面入口 + 路由配置 | P0 | 低 | T7, T8, T9 |

---

## T1: 安装依赖 + 创建目录结构

**目标**: 准备基础设施

**步骤**:
1. 在 `packages/scene-operator-template/h5/` 下安装 `lucide-vue-next`
2. 创建目录结构:
   ```
   src/pages/splat-studio/
   ├── engine/
   ├── components/{inspector,layout,panels,ui,viewport}/
   ├── stores/
   ├── types/
   ├── mocks/
   ├── utils/
   └── styles/
   ```

**产出文件**: `package.json`（更新）

---

## T2: 移植基础层（types + mocks + utils + styles）

**目标**: 移植不依赖 Vue 组件的纯 TS/CSS 文件

**源文件 → 目标文件**:
- `types/editor.ts` → `src/pages/splat-studio/types/editor.ts`（原样复制）
- `types/scene.ts` → `src/pages/splat-studio/types/scene.ts`（原样复制）
- `mocks/assets.mock.ts` → `src/pages/splat-studio/mocks/assets.mock.ts`（适配类型导入路径）
- `mocks/scene.mock.ts` → `src/pages/splat-studio/mocks/scene.mock.ts`（适配类型导入路径）
- `utils/icons.ts` → `src/pages/splat-studio/utils/icons.ts`（原样复制）
- `assets/styles/tokens.css` → `src/pages/splat-studio/styles/tokens.css`（原样复制）

**适配**:
- Mock 文件中的 `@/types/scene` → `../types/scene`

---

## T3: 移植 Three.js 引擎 (SceneEngine)

**目标**: 移植核心 3D 引擎

**源文件 → 目标文件**:
- `engine/SceneEngine.ts` → `src/pages/splat-studio/engine/SceneEngine.ts`

**适配**:
- Three.js 版本从 0.170 到 0.180，检查 `mergeGeometries` 导入路径是否变化
- `import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'` — 确认在 0.180 中仍有效
- `import { OrbitControls } from 'three/addons/controls/OrbitControls.js'` — 确认路径

---

## T4: 移植 Pinia Stores

**目标**: 移植 3 个状态管理 Store

**源文件 → 目标文件**:
- `stores/editor.ts` → `src/pages/splat-studio/stores/editor.ts`
- `stores/panels.ts` → `src/pages/splat-studio/stores/panels.ts`
- `stores/scene.ts` → `src/pages/splat-studio/stores/scene.ts`

**适配**:
- Store ID 添加前缀: `editor` → `splat-editor`, `panels` → `splat-panels`, `scene` → `splat-scene`
- 导入路径: `@/types/editor` → `../types/editor`, `@/types/scene` → `../types/scene`
- Mock 导入: `@/mocks/xxx` → `../mocks/xxx`

---

## T5: 移植 UI 基础组件 (ui/)

**目标**: 移植 IconButton 和 SearchInput

**源文件 → 目标文件**:
- `components/ui/IconButton.vue` → `src/pages/splat-studio/components/ui/IconButton.vue`
- `components/ui/SearchInput.vue` → `src/pages/splat-studio/components/ui/SearchInput.vue`

**适配**:
- `@/utils/icons` → `../../utils/icons`
- Tailwind 类 → scoped CSS（这两个组件的 Tailwind 使用量较大）

---

## T6: 移植 Inspector 子组件 (inspector/)

**目标**: 移植数值输入、属性分组、向量输入组件

**源文件 → 目标文件**:
- `components/inspector/NumberInput.vue` → `src/pages/splat-studio/components/inspector/NumberInput.vue`
- `components/inspector/PropertyGroup.vue` → `src/pages/splat-studio/components/inspector/PropertyGroup.vue`
- `components/inspector/Vector3Input.vue` → `src/pages/splat-studio/components/inspector/Vector3Input.vue`

**适配**:
- 导入路径适配
- Tailwind → scoped CSS

---

## T7: 移植 Viewport 组件 (viewport/)

**目标**: 移植 3D 视口和 HUD 覆盖层

**源文件 → 目标文件**:
- `components/viewport/Viewport.vue` → `src/pages/splat-studio/components/viewport/Viewport.vue`
- `components/viewport/ViewportOverlay.vue` → `src/pages/splat-studio/components/viewport/ViewportOverlay.vue`

**适配**:
- `@/engine/SceneEngine` → `../../engine/SceneEngine`
- `@/stores/editor` → `../../stores/editor`
- Tailwind → scoped CSS

---

## T8: 移植 Panel 组件 (panels/)

**目标**: 移植 5 个面板组件（工作量最大）

**源文件 → 目标文件**:
- `components/panels/FloatingPanel.vue` → `src/pages/splat-studio/components/panels/FloatingPanel.vue`
- `components/panels/HierarchyPanel.vue` → `src/pages/splat-studio/components/panels/HierarchyPanel.vue`
- `components/panels/AssetsPanel.vue` → `src/pages/splat-studio/components/panels/AssetsPanel.vue`
- `components/panels/InspectorPanel.vue` → `src/pages/splat-studio/components/panels/InspectorPanel.vue`
- `components/panels/Toolbar.vue` → `src/pages/splat-studio/components/panels/Toolbar.vue`

**适配**:
- 所有 `@/stores/xxx` → `../../stores/xxx`
- 所有 `@/utils/icons` → `../../utils/icons`
- 所有 `@/types/xxx` → `../../types/xxx`
- 所有 `@/components/xxx` → 相对路径
- Tailwind → scoped CSS（HierarchyPanel 最复杂，约 227 行模板）

---

## T9: 移植 Layout 组件 (layout/)

**目标**: 移植菜单栏和状态栏

**源文件 → 目标文件**:
- `components/layout/MenuBar.vue` → `src/pages/splat-studio/components/layout/MenuBar.vue`
- `components/layout/StatusBar.vue` → `src/pages/splat-studio/components/layout/StatusBar.vue`

**适配**:
- 导入路径适配
- Tailwind → scoped CSS

---

## T10: 创建页面入口 + 路由配置

**目标**: 整合所有组件为完整页面

**新建文件**:
- `src/pages/splat-studio/SplatStudio.vue` — 页面入口组件

**修改文件**:
- `src/router/index.ts` — 新增 `/splat-studio` 路由

**SplatStudio.vue 内容**:
- 从源项目 `App.vue` 移植布局结构
- 导入所有子组件（MenuBar/StatusBar/Viewport/HierarchyPanel/AssetsPanel/InspectorPanel/Toolbar）
- 导入 `tokens.css`
- 添加全屏容器样式（scoped）

---

## 执行顺序

```
T1 → T2 → T3 (并行: T2+T3)
     ↓
     T4 → T5 → T6 (并行: T5+T6)
              ↓
              T7 + T8 + T9 (并行)
                    ↓
                    T10
```
