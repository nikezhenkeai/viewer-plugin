# 任务拆分 — SDK 创造模式（Creative Mode）

> 来源：`04_design_tech-design.md` | 需求：`20260422-创造模式`

## 架构任务（Phase 09: IMPL_ARCHITECT_BACKEND）

| # | 任务 | 优先级 | 复杂度 | 涉及文件 | 技术栈 | 状态 |
|---|------|--------|--------|---------|--------|------|
| A1 | 新增 `ViewerMode` 类型定义和 `ViewerPluginConfig.mode` 字段 | P0 | 低 | `types/gs.ts`, `sdk/index.ts` | TypeScript | ✅ DONE |
| A2 | SceneManager 构造函数接收 `mode` 参数 | P0 | 低 | `scene-manager.ts` | TypeScript | ✅ DONE |
| A3 | 创建 `creative/` 目录结构和 `index.ts` 导出 | P0 | 低 | `scene-viewer/creative/index.ts` | TypeScript | ✅ DONE |
| A4 | 定义 CreativeModeManager 接口骨架 | P0 | 低 | `creative/creative-mode-manager.ts` | TypeScript | ✅ DONE |
| A5 | 定义 FlyCameraController 接口骨架 | P0 | 低 | `creative/fly-camera-controller.ts` | TypeScript | ✅ DONE |
| A6 | 定义 OrbitCameraController 接口骨架 | P0 | 低 | `creative/orbit-camera-controller.ts` | TypeScript | ✅ DONE |
| A7 | 定义 GizmoManager 接口骨架 | P0 | 低 | `creative/gizmo-manager.ts` | TypeScript | ✅ DONE |
| A8 | 定义 ModuleSelectionManager 接口骨架 | P0 | 低 | `creative/module-selection-manager.ts` | TypeScript | ✅ DONE |

## 业务任务（Phase 10: IMPL_CODE）

> 本需求为纯前端 TypeScript/Three.js 项目，单端，无需多端分组。

| # | 任务 | 优先级 | 复杂度 | 涉及文件 | 依赖 | 状态 |
|---|------|--------|--------|---------|------|------|
| B1 | ViewerSDK 初始化传递 mode 到 SceneManager | P0 | 低 | `sdk/index.ts` | A1, A2 | ✅ DONE |
| B2 | SceneManager.loadScene() 添加创造模式分支（跳过角色/NPC） | P0 | 中 | `scene-manager.ts` | A2 | ✅ DONE |
| B3 | SceneManager.animate() 添加创造模式更新分支 | P0 | 中 | `scene-manager.ts` | B2 | ✅ DONE |
| B4 | 实现 FlyCameraController（WASD/QE移动 + 鼠标旋转 + Shift加速 + 滚轮调速） | P0 | 高 | `creative/fly-camera-controller.ts` | A5 | ✅ DONE |
| B5 | 实现 OrbitCameraController（OrbitControls 封装，无限制，支持 pan） | P0 | 中 | `creative/orbit-camera-controller.ts` | A6 | ✅ DONE |
| B6 | 实现相机模式切换（fly ↔ orbit）+ 平滑过渡 | P0 | 高 | `creative/creative-mode-manager.ts` | B4, B5 | ✅ DONE |
| B7 | 实现 ModuleSelectionManager（Raycast 选中高斯泼溅模块） | P0 | 高 | `creative/module-selection-manager.ts` | A8 | ✅ DONE |
| B8 | 实现 GizmoManager（TransformControls 封装，平移/旋转/缩放） | P0 | 高 | `creative/gizmo-manager.ts` | A7 | ✅ DONE |
| B9 | Gizmo transform 同步到高斯泼溅渲染器 | P0 | 中 | `creative/gizmo-manager.ts`, `gaussian-splatting-manager.ts` | B8, B7 | ✅ DONE |
| B10 | 实现 CreativeModeManager 编排逻辑（初始化/更新/销毁所有子系统） | P0 | 中 | `creative/creative-mode-manager.ts` | B4~B9 | ✅ DONE |
| B11 | 创造模式键盘快捷键绑定（W/E/R=Gizmo模式, Tab=相机切换, Esc=取消选中） | P0 | 中 | `creative/creative-mode-manager.ts` | B10 | ✅ DONE |
| B12 | SceneManager 中 characterManager/npcManager null 安全防护 | P1 | 低 | `scene-manager.ts` | B2 | ✅ DONE |

## 任务依赖图

```
A1 ─→ A2 ─→ B1 ─→ B2 ─→ B3
                    ↓
              B12 (null safety)

A3 ─→ A4~A8（骨架并行）
       ↓
B4 (FlyCamera)    ─→ B6 (Camera Switch)
B5 (OrbitCamera)  ─→ B6
B7 (Selection)    ─→ B9 (Transform Sync)
B8 (Gizmo)        ─→ B9
       ↓
B10 (CreativeModeManager) ─→ B11 (Keybindings)
```

## 复杂度说明

| 复杂度 | 任务数 | 说明 |
|--------|--------|------|
| 低 | A1~A8 + B1 + B12 = 10 个 | 类型/接口定义、参数传递、null 防护 |
| 中 | B2 + B3 + B5 + B6 + B9 + B10 + B11 = 7 个 | 条件分支、OrbitControls 配置、编排逻辑 |
| 高 | B4 + B7 + B8 = 3 个 | 自由飞行相机实现、Raycast 选中、TransformControls 集成 |

**总计**: 架构任务 8 个 + 业务任务 12 个 = **20 个任务**
