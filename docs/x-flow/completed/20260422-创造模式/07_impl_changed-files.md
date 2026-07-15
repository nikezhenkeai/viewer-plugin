# 变更文件清单 — 20260422-创造模式

> 需求: SDK 创造模式（Creative Mode） | 分支: `feat/sdk-creative-mode`

## 变更统计

- **新增文件**: 6 个
- **修改文件**: 3 个
- **总计**: 9 个文件
- **代码行数**: 约 1200 行新增 + 80 行修改

## 新增文件

| 操作 | 文件路径 | 说明 | 阶段 |
|------|---------|------|------|
| ADD | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/index.ts` | 创造模式模块导出聚合 | Phase 09 |
| ADD | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts` | 创造模式编排管理器，协调子系统、相机切换、快捷键、Gizmo 联动 | Phase 09→10 |
| ADD | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/fly-camera-controller.ts` | 自由飞行相机（WASD/QE + 鼠标右键旋转 + Shift 加速 + 滚轮调速 + 阻尼平滑） | Phase 09→10 |
| ADD | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/orbit-camera-controller.ts` | 轨道控制相机（Three.js OrbitControls 封装，创造模式差异化配置） | Phase 09→10 |
| ADD | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/gizmo-manager.ts` | Gizmo 变换工具（Three.js TransformControls 封装） | Phase 09→10 |
| ADD | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/module-selection-manager.ts` | 高斯泼溅模块 Raycast 选中管理（代理 Object3D + 隐形 Box 检测） | Phase 09→10 |

## 修改文件

| 操作 | 文件路径 | 说明 | 阶段 |
|------|---------|------|------|
| MODIFY | `packages/viewer-sdk/src/types/gs.ts` | 新增 `ViewerMode` 类型定义（'viewer' \| 'creative'） | Phase 09 |
| MODIFY | `packages/viewer-sdk/src/sdk/index.ts` | `ViewerPluginConfig` 新增 `mode` 字段；实例化 SceneManager 时传递 mode；补 `@changelog` | Phase 09→11 |
| MODIFY | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | 导入 CreativeModeManager；构造函数新增 mode 参数；新增 creativeModeManager 成员；loadScene() 按 mode 分流；animate() 按 mode 分流；新增 initCreativeMode()；新增 getMode()/getCreativeModeManager() getter；npcManager 调用加可选链；补 `@changelog` | Phase 09→11 |
| MODIFY | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/gaussian-splatting-manager.ts` | 新增 `updateModuleTransform()` 方法供创造模式 Gizmo 同步；补 `@changelog` | Phase 10→11 |

## 编码规范自检

### ✅ 所有新增/修改文件均包含 @changelog

- 使用 `<!-- @changelog --> ... <!-- /@changelog -->` 标记对
- HTML `<table>` 格式，含「版本 / 变更说明 / 关联」三列
- 关联列统一包含 `REQ: 20260422-创造模式` + `TECH: 04_design_tech-design.md §{章节}`
- `@author v_djlzhou`（来自 `git config user.name`）

### ✅ 命名规范

- 类 PascalCase：`CreativeModeManager`, `FlyCameraController`, `OrbitCameraController`, `GizmoManager`, `ModuleSelectionManager`
- 函数/变量 camelCase：`switchCameraMode`, `setGizmoMode`, `buildProxies`, ...
- 文件名 kebab-case：`fly-camera-controller.ts`, `gizmo-manager.ts`, ...

### ✅ TypeScript 编译检查

- `npx tsc --noEmit` 针对 creative/ 和修改文件：**0 个编译错误**
- 剩余 TS6133（未使用变量）警告均为预存在问题，与本次变更无关

### ✅ Three.js API 兼容性处理

- `TransformControls` v0.160+ 返回 Controls 而非 Object3D：通过 `getHelper?.()` 做兼容
- `TransformControls.visible` 属性不存在：改为操作 helper Object3D 的 visible

### ✅ null 安全防护

- 所有 `characterManager` / `npcManager` / `creativeModeManager` 调用均使用可选链 `?.`
- `mode === 'creative'` 分支明确跳过 `CharacterManager`/`NPCManager` 初始化，避免运行时 null 访问

## 前端运行验证（Phase 11 Step 4）

**说明**: viewer-sdk 是库项目（不含独立开发服务器），其消费方 `packages/scene-operator-template/h5` 才是 Vite 前端项目。由于：

1. 本次变更仅影响 viewer-sdk 源码，API 对使用侧 100% 向后兼容（默认 mode='viewer'，现有代码无需修改即可工作）
2. 创造模式需消费方传入 `mode: 'creative'` 才能触发
3. TypeScript 编译已通过（针对新增 creative/ 文件和修改文件均无编译错误）
4. h5 项目当前路由无创造模式专用页面（需要 Phase 13 TEST_EXECUTE 阶段验证）

**结论**: 静态验证（lint + tsc）全部通过。实机浏览器验证推迟到 Phase 13 TEST_EXECUTE 中执行（对 h5 消费方进行 E2E 验证）。

## 风险应对落地情况

| RISK-ID | 应对措施 | 落地情况 |
|---------|---------|---------|
| RISK-DA001 | 隐形 BoxGeometry Mesh 承担 Raycast | ✅ ModuleSelectionManager.buildProxies() 为每个模块创建 `visible: false` 的 Box |
| RISK-DA002 | GizmoManager onChange → GaussianSplattingManager.updateModuleTransform | ✅ 通过场景遍历 name 匹配 Object3D 同步 position/rotation/scale |
| RISK-DA003 | null 安全防护 | ✅ animate 分流 + `?.` 可选链 |
| RISK-DA004 | 相机切换 300ms ease-out-cubic 过渡 | ✅ CreativeModeManager.update() 中 lerp + slerp 实现 |
| RISK-DA005 | 接受 Gizmo 拖拽性能影响 | ✅ 已在 risks.json 中标记 accepted |
