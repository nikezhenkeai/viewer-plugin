# DebugSceneViewer（五）常见问题与附录

> 📖 本文是 [DebugSceneViewer 使用说明](DebugSceneViewer使用说明.md) 系列的第五篇，涵盖 NPC 交互对话框、常见问题和关键配置项附录。

---

## 1. 常见问题

### Q: 页面打开后一片黑屏？

**A**: 确保 URL 中包含了 `sceneUrl` 参数。例如：
```
https://res.cymini.qq.com/team6-base/gs-viewer2/index.html#/debug-viewer?sceneUrl=https://example.com/scene.json
```

### Q: 高斯泼溅场景看不到？

**A**: DebugSceneViewer 默认**禁用高斯泼溅自动加载**。你需要：
1. 等待场景加载完成
2. 打开 Debug 面板
3. 在模块列表中手动点击加载需要查看的模块

> 💡 详细操作步骤请参阅 [高斯泼溅替换模块](DebugSceneViewer-04-高斯泼溅替换模块.md)

### Q: 如何快速查看角色当前位置？

**A**: 两种方式：
1. 打开 Debug 面板 → 物理世界区域查看「角色位置」
2. 点击「📋 复制角色 Transform」复制到剪贴板


### Q: 移动端和 PC 端有什么区别？

**A**:
- **移动端**: 使用虚拟摇杆 + 触摸滑动操作，UI 元素会适配移动端尺寸
- **PC 端**: 使用键盘 WASD + 鼠标操作，左下角显示操作指引面板

---

📑 **系列导航**：[← 上一篇：高斯泼溅替换模块](DebugSceneViewer-04-高斯泼溅替换模块.md) | [返回总目录](DebugSceneViewer使用说明.md)

*文档最后更新: 2026-03-17*
