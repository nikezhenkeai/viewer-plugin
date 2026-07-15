---
req_id: 20260422-creative-camera-scene-loading
title: 创造模式相机驱动场景动态加载
priority: P0
created_at: 2026-04-22T15:37:00+08:00
keywords: [创造模式, creative-mode, 相机移动, 场景加载, RegionReplace, 高斯泼溅, 动态加载, FlyCamera]
related_archives: [20260422-创造模式]
---

# 创造模式相机驱动场景动态加载

## 1. 背景与目标

### 1.1 背景

在当前的创造模式（Creative Mode）下，场景中没有人物角色，用户通过 FlyCamera（WASDQE 键盘 + 鼠标）自由移动相机来浏览和编辑场景。

现有的高斯泼溅场景动态加载机制（如 RegionReplace 分区域策略）是以**人物角色的位置**作为触发源，当人物移动到新区域时自动加载/卸载附近的场景块。但在创造模式下没有人物角色，导致相机移动到新位置时场景不会被动态加载，用户看到的是空白区域。

### 1.2 目标

将场景动态加载的触发源从"仅人物位置"扩展为"人物位置 **或** 相机位置"，使创造模式下相机移动时也能触发与人物模式完全一致的场景加载逻辑。

### 1.3 预期效果

- 创造模式下，用户通过 FlyCamera 移动到新区域时，高斯泼溅场景自动加载
- 离开区域时，远处场景按策略自动卸载
- 加载/卸载的触发逻辑、距离阈值、优先级等与人物模式保持一致

## 2. 功能需求

### 2.1 相机位置作为场景加载触发源

- **描述**: 在创造模式下，将相机位置（camera.position）作为场景动态加载策略的位置输入源，替代人物角色位置
- **用户故事**: 作为创造模式的使用者，我希望移动相机时周围的场景能自动加载出来，以便我能正常浏览和编辑完整场景
- **优先级**: P0
- **验收标准**:
  - [ ] 创造模式下，相机从初始位置移动到其他区域时，目标区域的高斯泼溅场景正确加载
  - [ ] 远离某区域后，该区域的场景按策略正确卸载
  - [ ] 加载/卸载的距离阈值与人物模式一致
  - [ ] 场景加载过程中无明显卡顿或闪烁

### 2.2 模式自动切换触发源

- **描述**: 系统根据当前模式自动选择位置触发源 — 人物模式使用角色位置，创造模式使用相机位置，无需用户手动切换
- **用户故事**: 作为使用者，我希望在不同模式之间切换时，场景加载行为自动适配，无需额外配置
- **优先级**: P0
- **验收标准**:
  - [ ] 人物模式下，场景加载仍以人物位置为触发源（无回归）
  - [ ] 创造模式下，场景加载以相机位置为触发源
  - [ ] 模式切换时，触发源平滑切换，不产生场景闪烁或重复加载

## 3. 非功能需求

- **性能**: 相机位置检测的频率应合理（如每帧或节流），不应显著增加 CPU 开销
- **兼容性**: 不影响现有人物模式的场景加载行为（零回归）
- **可维护性**: 触发源的抽象应便于未来扩展其他位置源

## 4. 约束与假设

- 触发逻辑与人物模式完全一致，仅替换位置输入源
- 当前场景的具体加载策略（SingleScene / RegionReplace）需在 DESIGN 阶段通过代码确认 [AI 推断]
- 假设创造模式的 FlyCamera 每帧更新 camera.position，可作为实时位置源 [AI 推断]

## 5. 影响范围

- **涉及模块**: viewer-sdk 的高斯泼溅加载策略系统（gaussian-splatting-manager / strategy-manager）
- **涉及模块**: 创造模式管理器（creative-mode-manager）
- **数据库变更**: 否

## 6. 开放问题

- [ ] 当前实际使用的是哪种加载策略（SingleScene 还是 RegionReplace）？— 需 DESIGN 阶段确认
- [ ] 人物模式下触发加载的具体位置检测逻辑在哪个模块中实现？— 需 DESIGN 阶段定位

## 7. 知识库参考

### 相关历史需求
- **20260422-创造模式**: 创造模式的初始实现，包含 FlyCamera、模式分流等基础架构

### 相关项目约定
- **INIT-003**: 高斯泼溅加载策略系统 — 策略模式，SingleScene / RegionReplace，支持多种渲染后端
- **INIT-002**: viewer-sdk 核心架构 — 管理器模式，SceneManager 为核心协调者

### 历史踩坑经验
- **EV-002**: 多模式需求的分流设计必须覆盖加载阶段、每帧循环、全局监听三组问题
- **EV-001**: viewer-sdk 的 sdk.init() 不会自动启动渲染循环，必须显式调用 sdk.animate()

## 迭代上下文（由飞轮自动注入）

> ⚠️ 本需求是对归档需求 20260422-创造模式 的功能调整。

### 旧需求关键决策

- **决策 1**: mode 字段加在 ViewerPluginConfig 顶层而非嵌套对象
- **决策 2**: creative 专属逻辑全部放入 `scene-viewer/creative/` 目录
- **决策 3**: FlyCamera 旋转使用左键而非右键
- **决策 4**: 滚轮行为 = 沿相机前方位移（zoom）
- **决策 5**: 暂不实现 Orbit / Gizmo / ModuleSelection

### 旧需求变更文件

**新增文件（6）**:
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/index.ts`
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts`
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/fly-camera-controller.ts`
- `packages/scene-operator-template/h5/src/pages/creative-viewer/CreativeViewer.vue`

**修改文件（4）**:
- `packages/viewer-sdk/src/types/gs.ts`
- `packages/viewer-sdk/src/sdk/index.ts`
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`
- `packages/scene-operator-template/h5/src/router/index.ts`

### 旧需求踩坑经验

| # | 踩坑 | 现象 | 解决 |
|---|------|------|------|
| 1 | 漏调 sdk.animate() | 场景加载成功但画面黑屏 | 显式调用 sdk.animate() |
| 2 | OrbitControls 每帧干扰 FlyCamera | WASDQE 变成绕圈 | animate() 末尾按 mode 分流 |
| 3 | 相机初始朝向错误 | FlyCamera 背对场景 | 构造前 camera.lookAt(sceneCenter) |
