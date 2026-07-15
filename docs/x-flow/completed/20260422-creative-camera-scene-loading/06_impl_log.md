# 实现日志 — 创造模式相机驱动场景动态加载

## 实现概要

按技术设计方案，通过"位置提供者抽象"将场景动态加载的位置触发源从硬编码的角色位置扩展为可切换的位置提供者函数。

## 任务执行记录

### A1: RegionReplaceStrategy 新增 positionProvider ✅
- 新增 `positionProvider` 字段（`(() => THREE.Vector3) | null`）
- 新增 `setPositionProvider()` 公开方法
- 修改 `update()` 前置检查：`positionProvider` 存在时也允许运行
- 修改 `checkRegionsWithPosition()`: 优先使用 `positionProvider()`，否则回退到 `physicsWorldManager.getCharacterPosition()`
- 修改 `checkRegionsWithPosition()` 前置检查：兼容无 physicsWorldManager 但有 positionProvider 的场景

### A2: GaussianSplatStrategyManager 透传 positionProvider ✅
- 新增 `setPositionProvider()` 透传方法，委托给 `RegionReplaceStrategy`

### A3: GaussianSplattingManager 新增 positionProvider ✅
- 新增 `positionProvider` 字段
- 新增 `setPositionProvider()` 方法，同时透传给 `strategyManager`
- 修改 `update()`: `positionProvider` 存在时也调用 `detectCurrentModule` 和 `updateBoundsHighlight`
- 修改 `detectCurrentModule()`: 优先使用 `positionProvider()`
- 修改 `updateBoundsHighlight()`: 优先使用 `positionProvider()`

### B1: SceneManager 创造模式设置 positionProvider ✅
- 在 `loadScene()` 创造模式分支中调用 `setPositionProvider(() => this.camera.position.clone())`
- 将 `setEnablePreloadNearest(false)` 改为 `setEnablePreloadNearest(true)`

## Lint 修复

- 修复 2 个 TS2531 错误: `physicsWorldManager` 可能为 null，使用非空断言 `!` 和可选链 `?.` 修复

## 经验记忆参考

| ID | 摘要 | 应用情况 |
|----|------|---------|
| EV-002 | 模式分流必须覆盖每帧循环 | ✅ 确认 animate() 中创造模式已调用 gaussianSplattingManager.update()，本次仅修改位置获取来源 |
| EV-001 | sdk.init() 后必须调用 sdk.animate() | ✅ 不涉及 |
