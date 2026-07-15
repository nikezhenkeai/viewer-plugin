---
req_id: 20260421-splat-studio-port
title: SplatStudio 场景编辑器移植到 H5 项目
priority: P0
created_at: 2026-04-21T15:27:00+08:00
keywords: [SplatStudio, 场景编辑器, Three.js, 高斯泼溅, 移植, Vue3, scene-operator-template, h5]
related_archives: []
---

# SplatStudio 场景编辑器移植到 H5 项目

## 1. 背景与目标

### 1.1 背景

`splat-editor`（项目名 SplatStudio）是一个独立的高斯泼溅场景编辑器前端项目（Vue3 + Vite + Pinia + Three.js + Tailwind CSS），位于 `D:\Work\2026\splat-editor\`。当前处于 Phase 1 阶段（UI 原型 + Mock 数据），提供了完整的编辑器 UI Shell，包括 3D 视口、浮动面板系统、场景树、素材库、属性检查器、工具栏等专业编辑器功能。

为统一管理和复用，需要将 SplatStudio 的完整功能移植到本 monorepo 的 `packages/scene-operator-template/h5` 前端项目中，作为一个新页面。

### 1.2 目标

- 在 `packages/scene-operator-template/h5` 项目中新增一个路由页面，完整承载 SplatStudio 的所有编辑器功能
- 保持原有 UI/UX 设计（暗色主题、浮动面板布局、专业编辑器风格）
- 确保与 H5 项目现有架构（Vue3 + Vite + Pinia）兼容
- 移植后功能和视觉表现与原独立项目一致

## 2. 源项目功能分析

### 2.1 项目技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| Vue 3 | ^3.4.0 | 前端框架 (Composition API + `<script setup>`) |
| Pinia | ^2.1.7 | 状态管理 (3 个 Store) |
| Three.js | 0.170.0 | 3D 渲染引擎 |
| lucide-vue-next | ^0.468.0 | 图标库 (30+ 语义化图标) |
| Tailwind CSS | ^3.4.0 | 原子化 CSS 框架 |
| Vite | ^6.0.0 | 构建工具 |

### 2.2 源项目目录结构

```
splat-editor/src/
├── engine/
│   └── SceneEngine.ts          # Three.js 场景引擎（核心）
├── components/
│   ├── inspector/               # 属性检查器子组件
│   │   ├── NumberInput.vue      # 数值输入控件
│   │   ├── PropertyGroup.vue    # 属性分组折叠组件
│   │   └── Vector3Input.vue     # 三维向量输入组件
│   ├── layout/                  # 布局组件
│   │   ├── MenuBar.vue          # 顶部菜单栏
│   │   └── StatusBar.vue        # 底部状态栏
│   ├── panels/                  # 面板组件
│   │   ├── FloatingPanel.vue    # 通用浮动面板容器
│   │   ├── HierarchyPanel.vue   # 场景树面板
│   │   ├── AssetsPanel.vue      # 素材库面板
│   │   ├── InspectorPanel.vue   # 属性检查器面板
│   │   └── Toolbar.vue          # 底部工具栏
│   ├── ui/                      # 通用 UI 组件
│   │   ├── IconButton.vue       # 图标按钮
│   │   └── SearchInput.vue      # 搜索输入框
│   └── viewport/                # 视口组件
│       ├── Viewport.vue         # 3D 视口容器
│       └── ViewportOverlay.vue  # 视口 HUD 覆盖层
├── stores/                      # 状态管理
│   ├── editor.ts                # 编辑器全局状态
│   ├── panels.ts                # 面板可见性状态
│   └── scene.ts                 # 场景数据状态
├── types/                       # 类型定义
│   ├── editor.ts                # 编辑器类型（ToolType/CameraMode/PanelId）
│   └── scene.ts                 # 场景数据模型（SceneObject/FloorObject/PropObject 等）
├── mocks/                       # Mock 数据
│   ├── assets.mock.ts           # 素材模拟数据 (12 个)
│   └── scene.mock.ts            # 场景对象模拟数据 (5 个)
├── utils/
│   └── icons.ts                 # 图标统一导出（lucide-vue-next 语义别名）
└── assets/styles/
    ├── main.css                 # 全局样式入口
    └── tokens.css               # CSS 设计令牌（暗色主题色板）
```

### 2.3 核心功能模块

| 模块 | 说明 |
|------|------|
| **3D 视口 (Viewport)** | Three.js 场景引擎：Scene/Camera/Renderer/OrbitControls + 四层网格系统（辅网格→主网格→红蓝坐标轴→白色原点十字）+ 灯光 + 自适应尺寸 |
| **菜单栏 (MenuBar)** | 文件/编辑/视图/帮助 四个下拉菜单，含快捷键提示 |
| **场景树 (HierarchyPanel)** | 场景管理器（加载/卸载 meta.json）+ 对象树形列表（搜索/选中/可见性/锁定） |
| **素材库 (AssetsPanel)** | 分类过滤（全部/Floor/Prop）+ 搜索 + 网格卡片展示 |
| **属性检查器 (InspectorPanel)** | 选中对象属性编辑：名称/备注/位置/旋转/尺寸/PropId |
| **工具栏 (Toolbar)** | 变换工具（选择/移动/旋转/缩放）+ 添加对象 + 网格/吸附切换 + 撤销/重做 |
| **状态栏 (StatusBar)** | 选中对象信息 + 对象统计 + 网格/吸附切换 + FPS + 版本号 |
| **视口覆盖层 (ViewportOverlay)** | 相机模式徽章 + XYZ 坐标轴 Gizmo（SVG）+ 光标坐标实时显示 |

### 2.4 UI 布局

```
┌──────────────────────────────────────────────────┐
│                  MenuBar (h=36px)                  │
├──────────────────────────────────────────────────┤
│  ┌──────────┐                  ┌──────────────┐  │
│  │ Hierarchy│   3D Viewport    │  Inspector   │  │
│  │  Panel   │   (Full Area)    │    Panel     │  │
│  │  (左上)   │                  │   (右侧)     │  │
│  │  280px   │  ┌─ Overlay ─┐  │   320px      │  │
│  └──────────┘  │ CamMode   │  └──────────────┘  │
│  ┌──────────┐  │ Gizmo     │                     │
│  │  Assets  │  │ Cursor    │                     │
│  │  Panel   │  └───────────┘                     │
│  │  (左下)   │                                    │
│  │  280px   │  ┌─ Toolbar(居中悬浮) ─┐           │
│  └──────────┘  └─────────────────────┘           │
├──────────────────────────────────────────────────┤
│                 StatusBar (h=28px)                 │
└──────────────────────────────────────────────────┘
```

### 2.5 状态管理架构

- **editorStore**: 工具类型 / 网格显隐 / 吸附开关 / 相机模式 / 光标坐标 / FPS
- **sceneStore**: 场景元信息 / 对象列表 / 选中对象 / 加载状态 / 对象 CRUD
- **panelsStore**: 4 个面板的可见性 / 折叠状态

## 5. 功能需求

### 5.1 新增 SplatStudio 编辑器页面

- **描述**: 在 H5 项目中新增路由页面 `/splat-studio`，承载完整的 SplatStudio 编辑器 UI
- **用户故事**: 作为任意角色用户，我希望在 H5 应用中访问 SplatStudio 编辑器，以便在统一平台中使用场景编辑功能
- **优先级**: P0
- **验收标准**:
  - [ ] 访问 `http://localhost:5173/splat-studio` 可进入编辑器页面
  - [ ] 页面布局与原 SplatStudio 一致（菜单栏/3D视口/浮动面板/状态栏）
  - [ ] 3D 视口正常渲染四层网格系统（辅网格/主网格/红蓝轴/白十字）
  - [ ] OrbitControls 交互正常（旋转/缩放/平移）
  - [ ] 所有浮动面板可折叠/关闭
  - [ ] 场景树可加载/卸载场景、搜索/选中/切换可见性和锁定
  - [ ] 素材库可分类过滤和搜索
  - [ ] 属性检查器可编辑选中对象的所有属性
  - [ ] 工具栏变换工具互斥切换、网格/吸附开关正常
  - [ ] 状态栏信息实时更新
  - [ ] 视口覆盖层 Gizmo 和坐标信息正常显示

### 5.2 依赖安装与配置

- **描述**: 确保 H5 项目具备 SplatStudio 所需的全部依赖和构建配置
- **优先级**: P0
- **验收标准**:
  - [ ] `three` (0.170.0) 和 `@types/three` (0.170.0) 已安装
  - [ ] `lucide-vue-next` (^0.468.0) 已安装
  - [ ] Tailwind CSS 配置中包含 SplatStudio 的自定义设计令牌
  - [ ] 路径别名 `@/` 正常工作（或适配到 H5 项目的别名方案）

### 5.3 样式系统集成

- **描述**: 将 SplatStudio 的暗色主题设计令牌和全局样式集成到 H5 项目中
- **优先级**: P0
- **验收标准**:
  - [ ] CSS Design Tokens 可在编辑器页面中生效
  - [ ] 不影响 H5 项目其他页面的样式
  - [ ] 暗色滚动条、字体系列等全局样式在编辑器页面中正确应用

## 6. 非功能需求

- **性能**: 3D 视口渲染帧率 ≥ 30fps
- **兼容性**: 与 H5 项目现有路由页面（ModelList / SceneViewer / DebugSceneViewer）共存，互不影响
- **可维护性**: 移植后的代码结构清晰，便于后续在 monorepo 中迭代

## 7. 约束与假设

- 源项目当前为 Phase 1 阶段（UI 原型 + Mock 数据），移植的也是 Mock 阶段的功能
- H5 项目已有 Vue3 + Vite + Pinia 基础设施
- 需要评估 Tailwind CSS 是否已在 H5 项目中配置，如未配置需新增
- 需要评估 `three` 版本是否与 H5 项目中 `viewer-sdk` 使用的版本兼容
- 编辑器页面采用全屏独占布局，与 H5 其他页面的路由切换互不干扰

## 8. 影响范围

- **涉及子项目**: `packages/scene-operator-template/h5`
- **涉及模块**: 路由配置、页面组件、状态管理、样式系统
- **新增依赖**: lucide-vue-next、可能需要升级 three.js 版本
- **数据库变更**: 否

## 9. 开放问题

- [ ] H5 项目当前使用的 `three` 版本是否与 SplatStudio 的 0.170.0 兼容？
- [ ] H5 项目是否已配置 Tailwind CSS？如未配置，是否可以引入？
- [ ] 移植后是否需要将 SplatStudio 的 Store 与 H5 现有 Store 整合？
- [ ] 编辑器页面的路由路径最终确定为 `/splat-studio` 还是其他？

## 10. 知识库参考

### 相关项目约定

- **INIT-001**: Monorepo 项目总览，含 viewer-sdk/h5/mp/mini-plugin 四个子项目
- **INIT-005**: H5 演示应用结构：Vue3+Vite+Pinia，3 个路由页面（ModelList/SceneViewer/DebugSceneViewer）
- **INIT-007**: 技术选型决策：Three.js 渲染 + Vue3+Vite 与 SDK 解耦
