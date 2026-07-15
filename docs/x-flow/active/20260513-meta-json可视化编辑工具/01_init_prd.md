---
req_id: 20260513-meta-json-visual-editor
title: meta.json 可视化可编辑工具
priority: P0
created_at: 2026-05-13T14:55:00+08:00
author: v_weiqinlin
keywords:
  - meta-editor
  - visual-editor
  - meta.json
  - scene-config
  - h5-page
  - raw-mode
  - zip-export
  - drag-drop-import
related_archives:
  - INIT-005 (H5 演示应用 — Vue3+Vite+Pinia, 多路由)
  - INIT-006 (配置流转 — meta.json → ConfigManager → 各 Manager)
  - ARCH-001 (高斯泼溅四层架构 — 用于预览驱动)
---

# meta.json 可视化可编辑工具

## 1. 背景与目标

### 1.1 背景

当前项目使用 `meta.json`（即 `ProjectConfig`）作为场景的核心配置入口，描述了高斯泼溅场景、碰撞体、玩家初始化、相机、灯光、NPC、互动区域等所有运行时参数。该配置文件目前只能通过手写 JSON 的方式维护，存在以下问题：

- 字段众多（参见 `packages/viewer-sdk/src/types/gs.ts` 的 `ProjectConfig`），手写易出错
- 对非开发同学（运营、内容编辑、TA）几乎不可用
- 调试时要在「编辑器手改 JSON → 保存 → 刷新页面」之间反复切换，效率低下
- 涉及本地资源（splat、collision 网格）时，发布/分享时容易遗漏

### 1.2 目标

新增一个内置在 `scene-operator-template/h5` 中的页面（路由），提供 meta.json 的「可视化编辑 + Raw JSON 编辑 + 实时 3D 预览 + 资源打包」一体化工具，让运营 / TA / 开发都能高效维护场景配置。

### 1.3 核心价值

- **降低配置门槛**：把所有 `ProjectConfig` 字段以表单控件形式可视化呈现
- **所见即所得**：右侧实时驱动 ViewerSDK 渲染当前编辑的场景，blur/Enter 触发刷新
- **双模式协同**：场景编辑 ↔ Raw JSON 模式手动同步，专家用户可直接改 JSON
- **完整可分享**：导出 zip 包含 meta.json + 本地资源（splat / collision），开箱即用

---

## 2. 用户角色与使用场景

| 角色 | 使用场景 | 关注点 |
|------|---------|-------|
| 内容运营 / TA | 调整地图、放置 NPC、改相机参数 | 表单可视化、所见即所得 |
| 开发 | 快速调试场景、Mock 互动区域 | Raw 模式直接改 JSON |
| 项目交付 | 把场景配置和资源打包给客户/合作方 | zip 一键导出 |

---

## 3. 功能需求

### 3.1 整体页面布局

页面以三栏式 + 顶部菜单栏布局，对齐用户提供的截图：

```
┌────────────────────────────────────────────────────────────────────┐
│  [3D]  文件 ▼   编辑 ▼                项目管理菜单 / 未命名项目     │
│         └ 新建                                                      │
│         └ 导入文件                                                  │
│         └ 导出文件                                                  │
├──────┬──────────────────────┬──────────────────────────────────────┤
│ 操作 │  场景层级（控件树）    │                                      │
│ 菜单 │  + 添加 ▼             │                                      │
│      │  ☐ name                                                     │
│ 场景 │  ☐ rendererScale     │      右侧：高斯泼溅 3D 预览           │
│ 编辑 │  ☐ debugger           │      （ViewerSDK 渲染）              │
│ ─── │  ☐ meterScale         │                                      │
│ Raw  │  ☐ gaussianSplatting │                                      │
│ 模式 │  ☐ player             │                                      │
│      │  ☐ camera             │                                      │
│      ├──────────────────────┤                                      │
│      │  控件属性面板         │                                      │
│      │  （选中控件显示其属性） │                                      │
└──────┴──────────────────────┴──────────────────────────────────────┘
```

#### 3.1.1 顶部菜单栏

顶部分左中右三个区域：

- **左侧**：[3D] Logo + 文件下拉 + 编辑下拉
- **中间**：项目管理菜单 / 项目名（双击可编辑，绑定 `ProjectConfig.name`，默认「未命名项目」）
- **右侧**：保留视觉占位（可放置标题、版本号或后续扩展，v1 不放功能按钮）

**FR-3.1.1.1 文件下拉菜单**

| 菜单项 | 行为 |
|-------|------|
| 新建 | 用「空白模板」覆盖当前编辑内容（含默认控件的默认值），覆盖前若有未保存改动需弹窗确认 |
| 导入文件 | 弹出文件选择器（也支持拖拽到页面任意位置），加载 zip 或 meta.json，详见 §3.4.2 |
| 导出文件 | 触发 zip 打包下载，详见 §3.4.3 |

> 导入/导出统一收纳到文件下拉菜单中，右上角不再单独展示按钮。

**FR-3.1.1.2 编辑下拉菜单**（v1 占位即可，挂空 handler）

仅保留菜单结构（如撤销/重做），具体功能不在本期实现。

**FR-3.1.1.3 项目名编辑**：中间标题区显示「未命名项目」或当前 `name` 字段，双击可改名（绑定 `ProjectConfig.name`）

#### 3.1.2 左侧操作菜单

底部 Tab 切换两个模式（**v1 不实现 ProjectSetting**）：

| Tab | 内容 |
|-----|------|
| 场景编辑 | §3.2 描述的可视化编辑界面 |
| Raw 模式 | §3.3 描述的 JSON 文本编辑器 |

#### 3.1.3 右侧 3D 预览

- 实例化一个 `ViewerSDK`，以当前编辑中的 `ProjectConfig` 作为入参驱动场景
- 触发刷新时机：表单控件 **blur / Enter** 后，重建场景（重建策略详见 §3.5）
- 编辑期间不刷新，避免拖动滑块/输入数字时频繁重建造成卡顿
- 右上角保留 TOP / FRONT / SIDE / PERSP 四个相机视角切换按钮（参考截图，可选 P1）

---

### 3.2 场景编辑模式（左中区域）

#### 3.2.1 控件树（场景层级面板）

**FR-3.2.1.1 默认控件清单**（不可删除，对应 `ProjectConfig` 必填字段）

| 控件名 | 字段 | 类型 | 默认值 |
|-------|------|------|-------|
| name | `name` | string | "未命名项目" |
| rendererScale | `rendererScale` | number | 1（保留历史，不可改） |
| debugger | `debugger` | boolean | false |
| meterScale | `meterScale` | number | 1 |
| gaussianSplatting | `gaussianSplatting` | object（SplatConfig） | 见模板 |
| player | `initial.player` | object | 见模板 |
| camera | `initial.camera` + `camera[]` | object | 见模板 |

> 注：`rendererScale` 默认 1 不可改，但仍展示在面板中（历史原因保留）。

**FR-3.2.1.2 可添加控件清单**（点击「+ 添加」按钮弹出下拉）

| 控件名 | 字段 | 备注 |
|-------|------|------|
| collision | `collision` | 碰撞体（v1 可选添加） |
| interactionZones | `interactionZones[]` | 互动区域，可多个 |
| npc | `npcs` | NPC 剧情配置 |
| lighting | `lighting` | 光照配置（含 ambient/directional/points/sky/cloud/hdri） |

> 已添加的控件在「+ 添加」下拉中应隐藏（避免重复添加）；从树上删除后再次出现在下拉中。

**FR-3.2.1.3 控件树交互**

- 单击控件 → 选中并加亮，下方属性面板显示该控件的所有可编辑字段
- 控件名前显示对应类型图标（与截图一致）
- 非默认控件右侧出现删除图标（hover 时显示）
- 默认控件**完全不可删除**（无删除图标）

#### 3.2.2 控件属性面板

**FR-3.2.2.1 属性渲染规则**

属性描述统一从 `gs.ts` 的 TypeScript 类型派生（每个 interface 字段的 JSDoc 注释作为 label / placeholder）。具体字段类型与控件映射：

| TS 类型 | 渲染控件 |
|---------|---------|
| `string` | 文本输入框 |
| `string`（url 字段） | 按 §3.2.3 控件分级：双模式（远程+本地）或仅远程 |
| `number` | 数字输入框（可选 step） |
| `number`（带范围注释） | 滑块 + 数字输入框（如 `turbidity` 0-20） |
| `boolean` | Switch 开关 / Checkbox |
| `[number, number, number]` | 3 个数字输入框（X/Y/Z 横排） |
| `Vector3D` | 3 个数字输入框（X/Y/Z 横排） |
| `enum` / 联合字符串 | 下拉选择器（如 `gaussianComponentType`） |
| `ColorValue` | 颜色选择器 + 文本输入 |
| 嵌套对象 | 可展开/折叠的子分组 |
| 数组 | 列表 + 「+ 添加项」/「− 删除项」 |

**FR-3.2.2.2 未选中控件时**

显示空状态：「选择物体查看属性」（与截图一致）。

**FR-3.2.2.3 字段校验**

- 必填字段：用户清空后高亮报错，但不阻断编辑
- 数字范围：超出范围时提示但不强制（如 `rayleigh` 0-4），允许用户超界（高级用户场景）

#### 3.2.3 资源加载策略（按控件分别约束）

不同控件的 url 类型字段，**支持的资源来源不同**。这是 v2 的关键修订（用户明确要求）。

| 控件 / 字段 | 远程 URL | 本地文件（拖拽/上传） | 备注 |
|------------|---------|--------------------|------|
| `gaussianSplatting.singleSceneConfigPath` | ✅ | ✅ | 双模式，UI 提供「URL / 上传」二选一切换器 |
| `gaussianSplatting.regionReplaceConfigPath` | ✅ | ✅ | 同上 |
| `collision.url` | ✅ | ✅ | 双模式，UI 提供「URL / 上传」二选一切换器 |
| `terrain.url` | ✅ | ✅ | 双模式（沿用同样规则） |
| `interactionZones[].model` | ✅ | ✅ | 双模式 |
| `npcs.*` 中的所有 url 字段 | ✅ | ❌ | **仅支持远程 URL**，UI 不显示上传按钮 |

**FR-3.2.3.1 双模式 url 字段的 UI**

```
┌──────────────────────────────────────────────────┐
│  ○ 远程 URL    ● 本地文件                         │
│  ┌────────────────────────────────────┐ ┌──────┐ │
│  │ ./single-scene/xxx.splat (已上传)   │ │ 上传 │ │
│  └────────────────────────────────────┘ └──────┘ │
│  💡 拖拽文件到此区域也可上传                       │
└──────────────────────────────────────────────────┘
```

- 切到「远程 URL」时显示纯文本输入框（粘贴 https URL）
- 切到「本地文件」时显示文件名 + 上传按钮 + 拖拽区
- 本地文件上传后，url 字段值自动改为 `./{目录}/xxx.ext`（相对路径），文件缓存在内存资源 Map
- 资源 Map 在导出 zip 时按 §3.4 目录结构打包
- 右侧预览驱动时，相对路径通过 `URL.createObjectURL` 转为 blob URL 注入 viewer-sdk

**FR-3.2.3.2 npc 字段的 UI（仅远程）**

```
┌──────────────────────────────────────────────────┐
│  https://xxx.cdn.com/npc-config.json             │
└──────────────────────────────────────────────────┘
```

- 仅文本输入框，不显示模式切换器，不显示上传按钮，不响应拖拽
- 用户在 NPC 字段上拖拽文件 → 拖拽蒙层提示「该字段不支持本地文件，请填写远程 URL」

#### 3.2.4 lighting 控件 UI 规范（按截图设计）

`lighting` 控件添加后，下方属性面板按以下分组展示（与用户提供的天空/云截图一致）：

```
☀ 天空                              ━━━━━━━━━━━━━━━━━━
☑ 启用天空              （子控件存在性 = 启用，对应 sky 字段）
天空预设：[正午（清澈蓝天） ▼]   （预设下拉，详见 FR-3.2.4.1）
太阳高度：80.0°            ●━━━━━━━━━━━━ （滑块 + 数值，elevation 0-90）
太阳方位：180.0°           ━━━━━━━━━━━●  （滑块，azimuth -180~180）
浑浊度：2.0                ●━━━━━━━━━━━━ （滑块，turbidity 0-20）
瑞利散射：1.00             ━●━━━━━━━━━━━ （滑块，rayleigh 0-4）
米氏系数：0.0050           ━●━━━━━━━━━━━ （滑块，mieCoefficient 0-0.1）
米氏方向：0.80             ━━━━━━━━●━━━━ （滑块，mieDirectionalG 0-1）

☁ 云                                ━━━━━━━━━━━━━━━━━━
☑ 启用云
云数量：150                ━━━●━━━━━━━━━ （count 10-500）
云高度：300                ━━●━━━━━━━━━━ （height 0-1000）
高度变化：80               ━━━●━━━━━━━━━ （heightVariation 0-200）
分布范围：2000             ━━━━━●━━━━━━━ （spread 100-5000）
透明度：0.70               ━━━━━━━●━━━━━ （opacity 0-1）
☑ 动画启用                 （animate）
```

**FR-3.2.4.1 天空预设**

提供常用预设的快捷选择（无需手动调 6 个参数）：

| 预设 | turbidity | rayleigh | mieCoefficient | mieDirectionalG | elevation | azimuth |
|------|-----------|----------|----------------|-----------------|-----------|---------|
| 正午（清澈蓝天） | 2 | 1 | 0.005 | 0.8 | 80 | 180 |
| 黄昏（橙红） | 10 | 3 | 0.005 | 0.8 | 5 | 180 |
| 阴天 | 15 | 1 | 0.02 | 0.7 | 45 | 180 |
| 自定义 | （保留用户当前值） | | | | | |

选预设后，下方滑块联动更新；用户改任意滑块自动切到「自定义」。

**FR-3.2.4.2 lighting 子分组清单**

按 `LightingConfig` 接口（见 `gs.ts`），lighting 控件下分以下子分组（默认折叠，点击展开）：

| 子分组 | 字段 | 类型 | UI 形式 |
|-------|------|------|---------|
| ☀ 天空（sky） | `sky` | `SkyConfig?` | §3.2.4 截图样式，含子控件 sun |
| ☁ 云（cloud） | `cloud` | `CloudConfig?` | §3.2.4 截图样式 |
| 💡 环境光（ambient） | `ambient` | `AmbientLightConfig?` | 颜色选择器 + 强度滑块 |
| 🔆 方向光（directional） | `directional` | `DirectionalLightConfig[]?` | 数组，每项可展开 |
| 💎 点光源（points） | `points` | `PointLightConfig[]?` | 数组，每项可展开 |
| 🌅 HDRI | `hdri` | `HDRIConfig?` | url + 强度等 |

**FR-3.2.4.3 「字段存在 = 启用」语义**

参考记忆 EVOL-20260427-002：

- 子分组前有「☑ 启用」复选框（如「☑ 启用天空」「☑ 启用云」）
- 取消勾选 → 直接从 `lighting` 中删除该子字段（不保留 `enabled: false`）
- 重新勾选 → 用默认值重建该子字段
- 这样导出的 meta.json 与 viewer-sdk 的 LightModule.init 语义保持一致

---

### 3.3 Raw 模式

**FR-3.3.1 JSON 文本编辑器**

- 全屏左中区域显示当前 `ProjectConfig` 的 JSON 文本
- 使用代码编辑器组件（推荐 `monaco-editor` 或 `codemirror`，二选一由 DESIGN 阶段决定）
- 语法高亮、行号、自动缩进
- 顶部显示「应用」按钮（手动同步）

**FR-3.3.2 双向同步策略（手动触发）**

- 用户在场景编辑模式下修改 → 切到 Raw 模式时**自动**用最新的 `ProjectConfig` 序列化更新文本（因为 Raw 文本未被用户编辑过，无冲突）
- 用户在 Raw 模式下修改文本 → 必须**点击「应用」按钮**才同步到内存的 `ProjectConfig`，并触发场景编辑模式 / 右侧预览刷新
- 未应用前切到场景编辑 → 弹窗提示「Raw 模式有未应用的改动，是否应用？」（应用 / 丢弃 / 取消）

**FR-3.3.3 校验策略**（v1 实现）

点击「应用」时执行：

1. **JSON 语法校验**：解析失败 → 在编辑器对应行高亮报错，应用失败
2. **关键字段类型校验**（轻量 schema，TypeScript 类型派生）：
   - `name` 必须为非空 string
   - `rendererScale` / `meterScale` 必须为 number
   - `debugger` 必须为 boolean
   - `gaussianSplatting.gaussianComponentType` 必须为枚举值之一（spark / spark2.0 / gaussian-splats-3d / playcanvas）
   - 其他字段做存在性 + 类型检查，但不强制
3. 校验失败 → 顶部红条提示具体错误，应用失败
4. 校验通过 → 应用，触发预览刷新

> 完整 schema 校验（含所有字段）作为 P1 后续优化，本期不做。

---

### 3.4 导入 / 导出（zip 打包）

#### 3.4.1 zip 目录结构

```
{项目名}.zip
├── meta.json                      # 主配置文件
├── single-scene/                  # 高斯泼溅场景文件
│   └── *.splat | *.ply | *.ksplat | *.json (regionReplaceConfig)
└── collision/                     # 碰撞体文件
    └── *.glb | *.fbx | ...
```

#### 3.4.2 导入逻辑

**FR-3.4.2.1 导入入口**

- 顶部「文件 → 导入文件」菜单点击
- 拖拽文件到页面任意位置（拖拽时显示半透明蒙层提示「释放以导入」）

**FR-3.4.2.2 支持的文件类型**

| 文件类型 | 行为 |
|---------|------|
| `.zip` | 解压 → 读取 `meta.json` → 把 `single-scene/` 和 `collision/` 下的文件加入资源 Map → meta.json 中的相对路径保持不变（运行时 blob URL 重定向） |
| `.json` | 直接读取为 `ProjectConfig`（无随附资源），相对路径如有引用本地资源会显示为「资源缺失」警告 |

**FR-3.4.2.3 导入冲突处理**

- 当前编辑内容非空 → 弹窗确认「确定导入？将覆盖当前未保存的内容」（覆盖 / 取消）

#### 3.4.3 导出逻辑

**FR-3.4.3.1 触发**

顶部「文件 → 导出文件」菜单点击。

**FR-3.4.3.2 打包流程**

1. 序列化当前 `ProjectConfig` 为 `meta.json`
2. 遍历资源 Map：
   - 高斯泼溅相关文件 → `single-scene/` 目录
   - 碰撞体文件 → `collision/` 目录
3. 生成 zip（使用 `jszip` 库），文件名 = `{ProjectConfig.name}.zip`（默认「未命名项目.zip」）
4. 触发浏览器下载

**FR-3.4.3.3 路径规范化**

- meta.json 中的 url 字段：本地资源用相对路径（`./single-scene/xxx.splat`），远程资源（`http://` / `https://` / 已知 CDN）保持原样
- 导入时反向：相对路径 → blob URL 用于运行时；导出时 → 保留相对路径

---

### 3.5 右侧预览刷新策略

**FR-3.5.1 刷新粒度**

所有表单控件采用 **on-blur / on-Enter 提交**：

- 输入框失焦 / Enter 键 → 提交修改到内存 `ProjectConfig` → 触发预览刷新
- Switch / 下拉 / 颜色选择器 → 选择即提交
- 数组项的「+/−」操作 → 立即提交

**FR-3.5.2 刷新方式**

- v1 实现：每次刷新销毁 ViewerSDK 实例并重建（最简单可靠）
- 后续 P1 优化：根据 diff 决定调用 SDK 的细粒度 API（如仅改 player.position 不重建场景）

**FR-3.5.3 错误隔离**

预览渲染失败（如 splat 文件加载失败）不应阻断编辑：

- 预览区显示错误提示（黑底红字 toast）
- 编辑器仍可继续操作

---

## 4. 非功能需求

### 4.1 性能

- 控件树渲染：≤ 200ms（控件总数 ≤ 50）
- Raw 模式 JSON 编辑器：百行 JSON 滚动流畅（≥ 30fps）
- 预览刷新：从 blur 到画面更新 ≤ 2s（splat 已加载场景）；冷启动场景 ≤ 8s（取决于 splat 文件大小）
- zip 导出：100MB splat 资源打包 ≤ 10s

### 4.2 兼容性

- 浏览器：Chrome / Edge 最新版（与 viewer-sdk 一致，需要 SharedArrayBuffer）
- 移动端：v1 不做适配，仅 PC 桌面端

### 4.3 可访问性

- 所有按钮有 hover tooltip
- 键盘 Tab 焦点流转合理
- 无国际化要求（中文 UI）

---

## 5. 约束与假设

### 5.1 技术约束

- **package 位置**：`packages/scene-operator-template/h5`，新增路由 `/meta-editor`
- **技术栈**：Vue 3 + Vite + Pinia（与现有 H5 一致），UI 组件库可选 Element Plus 或 Naive UI（DESIGN 阶段确定）
- **代码编辑器**：`monaco-editor` 或 `codemirror`（DESIGN 阶段决定）
- **zip 库**：`jszip`
- **类型来源**：所有字段定义直接来自 `packages/viewer-sdk/src/types/gs.ts`（不复制粘贴，import 引用）

### 5.2 假设

- 假设 viewer-sdk 已存在公开的 API 用于「以 ProjectConfig 启动场景」（已知存在，参见 INIT-006）
- 假设浏览器允许 SharedArrayBuffer（现有 H5 部署已配 COEP/COOP 头）
- 假设上传的本地资源不超过浏览器单页内存上限（约 2-4GB）

### 5.3 不在本期范围

- ❌ ProjectSetting Tab（左侧菜单第 3 个 Tab，明确不做）
- ❌ 编辑菜单（撤销/重做/复制/粘贴等）
- ❌ 远端服务器保存
- ❌ 多项目管理（项目列表、切换）
- ❌ 协同编辑
- ❌ 历史记录 / 时间线
- ❌ 移动端适配
- ❌ Raw 模式完整 schema 校验（仅做关键字段校验）
- ❌ 智能区分轻量/重型字段刷新（v1 统一 blur 触发）

---

## 6. 影响范围

### 6.1 涉及的 package / 模块

| package | 改动类型 | 描述 |
|---------|---------|------|
| `packages/scene-operator-template/h5` | 新增 | 新增 `/meta-editor` 路由及全部页面代码 |
| `packages/viewer-sdk` | 评估 | 评估是否需要新增「以 ProjectConfig 直接驱动 + 资源 blob URL 注入」公开 API；如已有则直接使用 |

### 6.2 数据库变更

无。

### 6.3 部署变更

无（沿用现有 H5 部署链路）。

---

## 7. 验收标准（Acceptance Criteria）

| AC ID | 描述 | 验证方式 |
|-------|------|---------|
| AC-01 | 路由 `/meta-editor` 可正常访问，无控制台报错 | 手动浏览 |
| AC-02 | 「新建」可创建空白模板，含全部 7 个默认控件且属性为默认值 | 手动操作 + 控件树截图比对 |
| AC-03 | 默认控件无删除按钮，无法被删除 | 手动尝试 |
| AC-04 | 「+ 添加」可添加 collision / interactionZones / npc / lighting 四类控件，且已添加的不重复出现在下拉中 | 手动操作 |
| AC-05 | 控件属性面板能正确展示所有 `ProjectConfig` 嵌套字段（含 Vector3D、数组、枚举、布尔等） | 手动覆盖每个控件 |
| AC-06 | 输入框 blur / Enter 后右侧预览刷新，画面变化与配置一致 | 手动改 player.position 等可视字段 |
| AC-07 | Raw 模式可显示当前 JSON，编辑后点击「应用」同步到场景编辑模式和预览 | 手动操作 |
| AC-08 | Raw 模式 JSON 语法错误时，应用失败并提示错误位置；类型错误（如 rendererScale 改为字符串）时也提示 | 手动构造错误 |
| AC-09 | Raw 模式有未应用改动时切到场景编辑会弹窗提示 | 手动操作 |
| AC-10 | 拖拽 zip 到页面 → 加载成功，meta.json 内容显示在场景编辑，splat 资源在预览中正常渲染 | 手动测试 |
| AC-11 | 拖拽 .json 文件 → 加载成功，相对路径资源缺失时给出警告 | 手动测试 |
| AC-12 | 「文件 → 导出文件」生成 zip，目录结构为 `meta.json + single-scene/ + collision/`，本地上传的资源被正确放入对应目录 | 手动解压 zip 验证 |
| AC-13 | 导出的 zip 重新导入应能完整还原编辑状态，预览正常 | 手动闭环测试 |
| AC-14 | 导入有未保存改动时弹窗确认；新建有未保存改动时同样确认 | 手动操作 |
| AC-15 | 控件树和属性面板的字段说明（label / 提示）与 `gs.ts` 中 ProjectConfig 的 JSDoc 注释一致 | 代码 review + 抽样人工核对 |
| AC-16 | collision 控件的 url 字段支持「远程 URL / 本地文件」双模切换；本地文件可拖拽上传 | 手动操作 |
| AC-17 | npc 控件的所有 url 字段**只显示远程 URL 输入框**，不显示上传按钮，拖拽到该字段会提示「不支持本地文件」 | 手动操作 |
| AC-18 | gaussianSplatting 的 singleSceneConfigPath / regionReplaceConfigPath 字段支持双模切换 | 手动操作 |
| AC-19 | 添加 lighting 控件 → 显示 sky/cloud/ambient/directional/points/hdri 6 个子分组；UI 与天空/云截图一致（启用复选框、预设下拉、滑块） | 手动操作 + 截图比对 |
| AC-20 | lighting 子分组的「启用」复选框取消勾选 → 导出的 meta.json 中该子字段被删除（不保留 enabled:false） | 取消后导出 → 检查 JSON |
| AC-21 | 天空预设选择「正午/黄昏/阴天」后，下方 6 个滑块联动更新；改任意滑块自动切到「自定义」 | 手动操作 |

---

## 8. 开放问题

| ID | 问题 | 处理建议 |
|----|------|---------|
| OQ-1 | UI 组件库选型（Element Plus / Naive UI / 自研）？ | DESIGN 阶段确定，建议参考现有 H5 已有依赖 |
| OQ-2 | 代码编辑器选型（monaco / codemirror）？monaco 体积大但功能全，codemirror 轻量 | DESIGN 阶段确定 |
| OQ-3 | 是否需要把 meta-editor 单独打包为可以独立部署的产物（不混在 H5 主路由中）？ | [AI 推断] v1 不需要，作为 H5 子路由即可；后期如有需要可独立 vite project |
| OQ-4 | 多 collision（数组）是否支持？目前 `ProjectConfig.collision` 为单对象 | [AI 推断] v1 按 gs.ts 定义即单个；如需多个由后续 PRD 演进 |
| OQ-5 | 顶部"项目管理菜单"截图中右上角的入口具体功能？ | 截图中是占位，v1 仅展示文本不做交互 |

---

## 9. 知识库参考

### 9.1 相关项目约定

- **INIT-005**：H5 应用基于 Vue3+Vite+Pinia，已有 3 个路由（ModelList / SceneViewer / DebugSceneViewer）。本需求新增第 4 个路由 `/meta-editor`
- **INIT-006**：meta.json 通过 `ConfigManager` 流转到各 Manager。本工具直接使用同一份 `ProjectConfig` 类型定义
- **ARCH-001**：高斯泼溅四层架构 — 预览驱动时通过 `GaussianSplattingManager` 门面入口

### 9.2 相关源码位置

- `packages/viewer-sdk/src/types/gs.ts` — `ProjectConfig` 类型定义（控件描述源）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/config-manager.ts` — 配置加载参考实现
- `packages/scene-operator-template/h5/src/router/index.ts` — 路由注册
- `packages/scene-operator-template/h5/src/pages/scene-viewer/SceneViewer.vue` — 现有 ViewerSDK 集成参考
- `packages/scene-operator-template/h5/src/pages/scene-viewer/DebugSceneViewer.vue` — Debug 面板参考

### 9.3 相关历史经验

- **EVOL-20260427-002**：默认值兜底语义 — 注意：如果用户新建时没添加 lighting，预览端的 viewer-sdk 应自动 fallback 默认光照（已在 light-module 修复），本工具无需特殊处理

---

<!-- @changelog
| 版本   | 变更说明                                              | 关联                                  |
| v1.0.0 | 初始 PRD：meta.json 可视化编辑工具，含场景编辑/Raw模式/zip导入导出/实时预览 | REQ: 20260513-meta-json-visual-editor |
| v1.1.0 | 新增 lighting 控件 UI 规范（天空/云截图样式 + 6 子分组）；导入导出按钮独立到右上角；按控件细化资源加载策略（collision 双模/npc 仅远程） | REQ: 20260513-meta-json-visual-editor 用户截图 image.cac09de67d.png |
| v1.2.0 | 修订：导入/导出从右上角按钮收回到「文件」下拉菜单中，文件下拉菜单包含「新建/导入文件/导出文件」 | REQ: 20260513-meta-json-visual-editor 用户反馈 |
/@changelog

@author v_weiqinlin -->
