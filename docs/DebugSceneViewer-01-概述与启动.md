# DebugSceneViewer（一）概述与启动

> 📖 本文是 [DebugSceneViewer 使用说明](DebugSceneViewer使用说明.md) 系列的第一篇，涵盖概述、启动方式和 URL 参数说明。

---

## 1. 概述

**DebugSceneViewer** 是 3D 高斯泼溅场景的专用调试页面，主要面向开发和测试人员。相较于普通的 `SceneViewer`，它额外提供了：

- 完整的 **Debug Panel（调试面板）**，可实时控制可视化选项、物理参数、光照后处理等
- **高斯泼溅区域模块**的手动加载/卸载管理（默认关闭自动加载）
- **NPC 创建与管理**功能
- **悬崖检测**参数调节
- **模块位置浮层**，实时显示角色当前所在的高斯模块区域

---

## 2. 启动方式

在浏览器中访问：

```
https://res.cymini.qq.com/team6-base/gs-viewer2/index.html#/debug-viewer?sceneUrl=<场景URL>
```

> ⚠️ **必须传入 `sceneUrl` 参数**才能加载实际的 3D 场景。不传 `sceneUrl` 时页面会显示黑屏（仅有 UI 控件可用）。

---

## 3. URL 参数说明

通过 URL Hash 参数传递配置，格式为：

```
https://res.cymini.qq.com/team6-base/gs-viewer2/index.html#/debug-viewer?sceneUrl=xxx&avatarUrl=xxx&height=1.7
```

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `sceneUrl` | string | ✅ | 3D 场景的 URL 地址 |
| `avatarUrl` | string | ❌ | 角色模型的 URL 地址 |
| `height` | number | ❌ | 角色高度 |
| `characterId` | string | ❌ | 预设角色 ID（优先于 avatarUrl） |
| `aniList` | JSON string | ❌ | 动画列表，如 `[{"name":"walk","url":"..."}]` |
| `modelTexture` | JSON string | ❌ | 模型贴图列表 |

> 💡 如果同时传了 `characterId` 和 `avatarUrl`，系统会优先从预设角色列表中匹配 `characterId`，找不到时才回退使用 `avatarUrl`。

---

📑 **系列导航**：[返回总目录](DebugSceneViewer使用说明.md) | [下一篇：页面布局与操作 →](DebugSceneViewer-02-页面布局与操作.md)

*文档最后更新: 2026-03-17*
