# 小程序示例 - 3D 场景查看器

## 📖 功能介绍

本小程序示例展示了如何在微信小程序中嵌入 3D 高斯点云场景查看器。通过 `web-view` 组件加载 H5 页面，实现在小程序中展示高质量的 3D 场景渲染效果。

### 核心功能

- **3D 场景渲染**：基于高斯点云技术的实时 3D 场景渲染
- **WebView 嵌入**：通过 `web-view` 组件无缝嵌入 H5 页面
- **场景参数传递**：支持通过 URL 参数动态加载不同的 3D 场景
- **全屏模式支持**：支持横竖屏切换和全屏显示
- **Skyline 渲染**：采用 Skyline 渲染引擎，提升渲染性能

### 技术特性

| 特性 | 说明 |
|------|------|
| 渲染引擎 | Skyline |
| 组件框架 | glass-easel |
| 开发语言 | TypeScript + Less |
| 构建工具 | Webpack 5 |
| 基础库版本 | 3.10.0+ |

---

## 🔗 sceneUrl 参数使用说明

### 什么是 sceneUrl

`sceneUrl` 是用于指定 3D 场景模型配置文件地址的参数。通过传递不同的 `sceneUrl`，可以在同一个查看器中加载不同的 3D 场景。

### 示例 sceneUrl

```
https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/timi-activity/gs-viewer/models/showcase/proj_rome/model.meta.region_replace_spark.json
```

### 使用方式

#### 通过小程序启动参数传递

可以通过小程序码或分享链接携带 `sceneUrl` 参数：

```
pages/index/index?sceneUrl=https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/timi-activity/gs-viewer/models/showcase/proj_rome/model.meta.region_replace_spark.json
```

#### 方式三：扫描带参数的小程序码

生成小程序码时，配置 `scene` 参数包含 `sceneUrl` 信息。

### sceneUrl 格式说明

| 字段 | 说明 |
|------|------|
| 协议 | 必须使用 `https://` |
| 域名 | 需要在小程序后台配置为业务域名 |
| 文件类型 | 通常为 `.json` 格式的模型配置文件 |

---

## ⚙️ 小程序配置说明

### 域名白名单配置

使用 `web-view` 组件加载外部页面，需要在小程序管理后台配置业务域名。

#### 配置步骤

1. 登录 [微信公众平台](https://mp.weixin.qq.com/)
2. 进入 **开发管理** → **开发设置**
3. 找到 **业务域名** 配置项
4. 添加以下域名（根据实际使用情况配置）：

```
res.cymini.qq.com
mogs-1300354879.cos.ap-shanghai.myqcloud.com
```

> ⚠️ **注意**：配置业务域名时需要下载校验文件并上传到对应域名的根目录。

#### 开发阶段临时配置

在开发阶段，可以在 `project.private.config.json` 中关闭域名校验：

```json
{
  "setting": {
    "urlCheck": false
  }
}
```

> ⚠️ **警告**：此配置仅用于开发调试，发布正式版本前必须配置正确的业务域名。

### 项目配置文件说明

#### project.config.json

```json
{
  "appid": "wx1aec1d10700eb10c",        // 小程序 AppID
  "miniprogramRoot": "miniprogram/",     // 小程序代码根目录
  "setting": {
    "skylineRenderEnable": true,         // 启用 Skyline 渲染
    "es6": true,                         // ES6 转 ES5
    "useCompilerPlugins": [
      "typescript",                       // TypeScript 支持
      "less"                              // Less 支持
    ]
  },
  "libVersion": "3.10.0"                 // 基础库版本
}
```

#### app.json

```json
{
  "pages": ["pages/index/index"],
  "window": {
    "navigationBarTextStyle": "white",
    "navigationStyle": "custom"          // 自定义导航栏
  },
  "rendererOptions": {
    "skyline": {
      "defaultDisplayBlock": true,
      "disableABTest": true,
      "sdkVersionBegin": "3.0.0",
      "sdkVersionEnd": "15.255.255"
    }
  },
  "componentFramework": "glass-easel",   // 组件框架
  "lazyCodeLoading": "requiredComponents" // 懒加载
}
```

---

## 📁 项目目录结构

```
mp/
├── miniprogram/                    # 小程序源代码目录
│   ├── app.ts                      # 小程序入口文件
│   ├── app.json                    # 小程序全局配置
│   ├── app.less                    # 全局样式
│   ├── sitemap.json                # 搜索配置
│   ├── pages/                      # 页面目录
│   │   └── index/                  # 首页
│   │       ├── index.ts            # 页面逻辑
│   │       ├── index.wxml          # 页面模板
│   │       ├── index.less          # 页面样式
│   │       └── index.json          # 页面配置
│   └── types/                      # TypeScript 类型定义
│       └── wx.d.ts                 # 微信 API 类型声明
├── typings/                        # 类型声明文件目录
│   └── types/wx/                   # 微信小程序类型定义
├── project.config.json             # 项目配置文件
├── project.private.config.json     # 私有配置文件（不提交到 Git）
├── package.json                    # 项目依赖配置
├── tsconfig.json                   # TypeScript 配置
├── webpack.config.js               # Webpack 构建配置
└── README.md                       # 项目说明文档
```

### 关键文件说明

| 文件 | 说明 |
|------|------|
| `miniprogram/pages/index/index.ts` | 主页面逻辑，配置 web-view 的 URL |
| `miniprogram/pages/index/index.wxml` | 页面模板，包含 web-view 组件 |
| `project.config.json` | 小程序项目配置，包含 AppID 和编译设置 |
| `webpack.config.js` | Webpack 构建配置，用于生产环境打包 |

---

## 🛠️ 开发环境配置

### 环境要求

| 工具 | 版本要求 |
|------|----------|
| Node.js | >= 16.0.0 |
| 微信开发者工具 | 最新稳定版 |
| npm / yarn | 最新稳定版 |

### 安装步骤

#### 1. 安装依赖

```bash
# 在项目根目录安装项目依赖
npm install
```

#### 2. 导入到微信开发者工具

1. 打开微信开发者工具
2. 选择 **导入项目**
3. 选择项目目录：`viewer-plugin/packages/scene-operator-template/mp`
4. 填入 AppID（或使用测试号）
5. 点击 **确定**


#### 2. 真机调试

1. 在微信开发者工具中点击 **真机调试**
2. 使用手机微信扫描二维码
3. 在真机上进行调试测试

#### 3. 上传代码

1. 确保已完成所有测试
2. 在微信开发者工具中点击 **上传**
3. 填写版本号和项目备注
4. 点击 **上传**

#### 4. 提交审核

1. 登录 [微信公众平台](https://mp.weixin.qq.com/)
2. 进入 **版本管理**
3. 在开发版本中找到刚上传的版本
4. 点击 **提交审核**
5. 填写审核相关信息
6. 等待审核通过后发布

### 部署检查清单

- [ ] 业务域名已正确配置
- [ ] 域名校验文件已上传
- [ ] `urlCheck` 已设置为 `true`（生产环境）
- [ ] 3D 场景资源可正常访问
- [ ] 真机测试通过
- [ ] 不同机型兼容性测试通过
- [ ] 横竖屏切换正常

---

## ❓ 常见问题

### 1. web-view 白屏或加载失败

**原因**：业务域名未配置或配置错误

**解决方案**：
1. 检查业务域名是否已添加
2. 确认域名校验文件已正确部署
3. 检查 HTTPS 证书是否有效

### 2. 场景加载缓慢

**原因**：3D 模型资源较大或网络环境不佳

**解决方案**：
1. 优化模型资源大小
2. 使用 CDN 加速资源加载
3. 添加加载进度提示

### 3. 开发工具中可以预览，真机无法显示

**原因**：开发环境关闭了域名校验

**解决方案**：
1. 确保业务域名已正确配置
2. 将 `urlCheck` 设置为 `true` 进行测试

### 4. TypeScript 编译错误

**原因**：类型定义缺失或版本不兼容

**解决方案**：
1. 检查 `typings` 目录下的类型定义文件
2. 确保 `tsconfig.json` 配置正确
3. 重新安装依赖：`npm install`

---

## 📚 相关文档

- [微信小程序官方文档](https://developers.weixin.qq.com/miniprogram/dev/framework/)
- [web-view 组件文档](https://developers.weixin.qq.com/miniprogram/dev/component/web-view.html)
- [Skyline 渲染引擎](https://developers.weixin.qq.com/miniprogram/dev/framework/runtime/skyline/introduction.html)
- [glass-easel 组件框架](https://developers.weixin.qq.com/miniprogram/dev/framework/custom-component/glass-easel/introduction.html)

---

## 📄 License

MIT License
