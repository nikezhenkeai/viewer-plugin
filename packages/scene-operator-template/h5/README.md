# H5 场景查看器示例

基于 Vue 3 + Vite 构建的 3D 场景查看器 H5 应用，用于在移动端和 PC 端浏览器中展示和交互 3D 场景。

## ✨ 功能介绍

### 核心功能
- **场景列表展示**：从远程接口获取场景配置，以卡片形式展示可用的 3D 场景
- **3D 场景渲染**：支持加载和渲染多种 3D 模型格式（GLB/FBX 等）
- **虚拟摇杆控制**：在移动端提供虚拟摇杆，支持角色移动和视角控制
- **角色控制系统**：支持行走、跑步、跳跃等角色动作
- **相机控制**：支持轨道控制（Orbit Control）和第三人称视角切换
- **调试面板**：内置 VConsole 和自定义调试面板，方便开发调试
- **全屏模式**：支持全屏浏览体验

### 技术特性
- 基于 **Three.js** 的 3D 渲染引擎
- 集成 **@tencent/viewer-sdk** 场景操作插件
- 支持**高斯点云**（Gaussian Splatting）渲染
- 响应式设计，适配移动端和 PC 端

## 🛠️ 开发环境配置

### 环境要求

| 依赖项 | 版本要求 |
|--------|----------|
| Node.js | >= 20.0.0 |
| npm | >= 8.0.0 |

### 安装依赖

```bash
# 在项目根目录安装项目依赖
npm install
```

### IDE 配置建议

推荐使用 **VS Code** 并安装以下插件：
- Vue - Official（Vue 语言支持）
- ESLint（代码检查）
- Prettier（代码格式化）

## 📦 开发命令

### 启动开发服务器

```bash
npm run dev
```

开发服务器默认配置：
- 访问地址：`http://localhost:8080`
- 自动打开浏览器
- 支持热模块替换（HMR）
- 已配置 API 代理，解决跨域问题

### 构建生产版本

```bash
npm run build
```

构建输出目录：`../dist/h5/`

构建特性：
- 启用 Source Map
- 自动代码分割（按模块拆分 vendor）
- 目标兼容 ES2015

### 预览构建产物

```bash
npm run preview
```

在本地预览构建后的生产版本。

## 📂 项目目录结构

```
h5/
├── public/                    # 静态资源目录
│   ├── config/               # 配置文件
│   │   ├── region-replace-config.json  # 区域替换配置
│   │   └── single-scene-example.json   # 单场景示例配置
│   ├── img/                  # 图片资源
│   ├── models/               # 3D 模型文件
│   │   ├── *.glb            # GLB 格式模型
│   │   └── character/       # 角色模型
│   ├── jweixin.js           # 微信 JSSDK
│   └── vconsole.js          # VConsole 调试工具
│
├── src/                      # 源代码目录
│   ├── assets/              # 资源文件
│   ├── pages/               # 页面组件
│   │   ├── ModelList.vue    # 场景列表页面（首页）
│   │   └── scene-viewer/    # 场景查看器模块
│   │       ├── SceneViewer.vue      # 主场景查看器组件
│   │       ├── VirtualJoystick.vue  # 虚拟摇杆组件
│   │       └── DebugPanel.vue       # 调试面板组件
│   ├── router/              # 路由配置
│   │   └── index.ts         # Vue Router 配置
│   ├── store/               # 状态管理
│   │   └── app.ts           # Pinia store
│   ├── types/               # TypeScript 类型定义
│   ├── utils/               # 工具函数
│   ├── App.vue              # 根组件
│   ├── main.ts              # 应用入口
│   └── style.css            # 全局样式
│
├── index.html               # HTML 入口文件
├── vite.config.js           # Vite 配置文件
├── tsconfig.json            # TypeScript 配置
├── package.json             # 项目配置
└── README.md                # 项目文档
```

### 关键文件说明

| 文件/目录 | 说明 |
|-----------|------|
| `src/pages/ModelList.vue` | 场景列表首页，展示可用的 3D 场景卡片 |
| `src/pages/scene-viewer/SceneViewer.vue` | 核心场景查看器，负责 3D 渲染和交互 |
| `src/pages/scene-viewer/VirtualJoystick.vue` | 移动端虚拟摇杆控件 |
| `vite.config.js` | Vite 构建配置，包含代理、分包等设置 |
| `public/models/` | 本地 3D 模型资源 |

## 🚀 部署指南

### 方式一：静态文件部署

1. **构建项目**
   ```bash
   npm run build
   ```

2. **获取构建产物**
   
   构建完成后，产物位于 `../dist/h5/` 目录

3. **部署到 Web 服务器**
   
   将 `dist/h5/` 目录下的所有文件上传到你的 Web 服务器（如 Nginx、Apache、CDN 等）

4. **配置服务器（重要）**
   
   由于项目使用了 SharedArrayBuffer 等特性，需要配置以下 HTTP 响应头：
   ```nginx
   # Nginx 配置示例
   add_header Cross-Origin-Embedder-Policy "require-corp";
   add_header Cross-Origin-Opener-Policy "same-origin";
   ```

### 方式二：使用云开发部署

支持部署到腾讯云 CloudBase、EdgeOne Pages 等平台，通过 IDE 集成功能一键部署。

### 环境变量配置

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `MODE` | 运行模式 | `development` |

在生产环境中，API 请求会直接访问 `https://api.wuji.qq.com`，开发环境则通过 Vite 代理转发。

### 部署检查清单

- [ ] 确保所有依赖已正确安装
- [ ] 构建产物已生成到 `dist/h5/`
- [ ] 服务器已配置 CORS 相关响应头
- [ ] 3D 模型资源可正常访问
- [ ] API 接口地址配置正确

## 🔧 常见问题

### 1. 模型加载失败
检查模型文件路径是否正确，以及服务器是否支持对应的 MIME 类型。

### 2. 跨域问题
开发环境已配置代理，生产环境需确保 API 服务支持 CORS 或使用同源部署。

### 3. SharedArrayBuffer 不可用
需要配置服务器响应头 `Cross-Origin-Embedder-Policy` 和 `Cross-Origin-Opener-Policy`。

## 📚 相关链接

- [Vue 3 文档](https://cn.vuejs.org/)
- [Vite 文档](https://cn.vitejs.dev/)
- [Three.js 文档](https://threejs.org/docs/)
- [Pinia 文档](https://pinia.vuejs.org/zh/)
