# 实现日志 — SDK 创造模式（Creative Mode）

> 需求: `20260422-创造模式` | Phase 10 实现日志

## 经验记忆参考

### Layer 1: 飞轮内部记忆（命中）

| ID | 摘要 | 对实现的影响 |
|----|------|-------------|
| INIT-002 | viewer-sdk 管理器模式架构 | CreativeModeManager 遵循 Facade 模式，与现有 Manager 并列 |
| INIT-003 | 高斯泼溅策略模式 | Raycast 选中需兼容 SingleScene/RegionReplace 两种策略 |
| INIT-004 | 角色与 NPC 系统 | 创造模式下完全跳过 CharacterManager/NPCManager/PhysicsCharacterController 初始化 |
| INIT-006 | 数据流架构 | 复用 ViewerPluginConfig → SceneManager → 各子 Manager 链路 |

### Layer 2: 进化经验

进化记忆库（`evolve/corrections.md`）为空，无命中条目。

### Layer 3: 归档需求经验

`docs/x-flow/completed/` 目录不存在（项目首次运行完整流水线），无归档经验。

## 实现记录

### B1: ViewerSDK 传递 mode 到 SceneManager ✅

**文件**: `packages/viewer-sdk/src/sdk/index.ts`

- 在 `new SceneManager(...)` 调用中追加第 6 个参数 `this.config?.mode`
- 由 A1 阶段的 `ViewerPluginConfig.mode?: ViewerMode` 字段支撑
- 默认值回退由 SceneManager 构造函数层处理（`mode ?? 'viewer'`）

### B2: loadScene 创造模式分支 ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`

- 新增 `import { CreativeModeManager } from './creative'`
- 新增私有成员 `private creativeModeManager: CreativeModeManager | null = null`
- 重构 `loadScene()`：步骤 0-4（配置/光照/相机/GS/碰撞/地形）所有模式共用
- `mode === 'viewer'`: 执行步骤 5~8（角色/弹簧臂/NPC）
- `mode === 'creative'`: 跳过上述步骤，调用新增的 `initCreativeMode()`
- 新增 `initCreativeMode()` 私有方法，创建并启动 `CreativeModeManager`

### B3: animate 创造模式分支 ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`

- animate() 按 mode 分流：
  - `creative`: 只更新 `creativeModeManager.update(delta)` + `gaussianSplattingManager.update()`
  - `viewer`: 保留原有 NPC/Character/4DGS 等更新逻辑
- 物理世界 `physicsWorldManager.update` 保留在两种模式（碰撞体调试可视化需要）

### B4: FlyCameraController ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/fly-camera-controller.ts`

实现核心功能：
- **输入映射**：WASD 前后左右、QE 上下（Y 轴世界方向）、Shift 加速、鼠标右键按住旋转、滚轮调节基础速度
- **欧拉角管理**：使用 YXZ 顺序避免万向锁，pitch 限制在 [-89°, 89°]
- **阻尼平滑**：`currentVelocity.lerp(targetVelocity, dampingFactor)` 实现启停平滑
- **速度控制**：`minMoveSpeed=1, maxMoveSpeed=100`，滚轮每次调整 10%
- **生命周期**：`setEnabled()` 控制事件监听的绑定/解绑，dispose 时清理所有输入状态

### B5: OrbitCameraController ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/orbit-camera-controller.ts`

- 封装 Three.js `OrbitControls`（独立于浏览模式的 OrbitControlManager）
- 创造模式差异化配置：
  - `enablePan = true`（中键平移）
  - `screenSpacePanning = true`
  - 无极角限制（0~π）、无距离限制（0.1~10000）
  - 鼠标按键映射：左键旋转、中键平移、右键禁用（留给 FlyCamera）
- 提供 `setTarget()` / `setCameraState()` 供模式切换使用

### B6: 相机模式切换 + 平滑过渡 ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts` `switchCameraMode()`

- **fly → orbit**：以相机前方 10m 为 target，计算朝向四元数
- **orbit → fly**：保持 position 和 quaternion
- **过渡动画**：300ms，使用 ease-out-cubic 曲线（`1 - (1-t)^3`）
- 过渡期间 `update()` 接管相机插值，过渡结束后移交给对应控制器

### B7: ModuleSelectionManager ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/module-selection-manager.ts`

核心策略（应对 RISK-DA001：高斯泼溅非标准 Mesh）：
- **代理模式**：为每个模块构建两个对象：
  1. `boundsMesh`（不可见 BoxGeometry）：承担 Raycast 检测
  2. `proxy`（纯 Object3D）：承担 Gizmo 附加与 transform 来源
- **点击/拖拽识别**：mousedown 记录位置和时间，click 时若移动 >5px 或时间 >300ms 视为拖拽并忽略
- **Raycast 流程**：归一化鼠标坐标 → 从相机射出 → 仅检测所有 boundsMesh → 取最近命中 → 触发 onSelect 回调
- 点击空白处触发取消选中

### B8: GizmoManager ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/gizmo-manager.ts`

- 封装 Three.js `TransformControls`（支持 translate/rotate/scale 三模式）
- **拖拽状态广播**：监听 `dragging-changed` 事件，通过 `onDraggingChange` 回调通知外部
- **变换广播**：监听 `objectChange` 事件，提取代理 Object3D 的 position/rotation/scale，通过 `onTransformChange` 回调
- **兼容性**：通过 `getHelper?.()` 兼容 three.js 新旧版本的 TransformControls API
- `attach()`/`detach()` 同时控制 visible 和 enabled 状态

### B9: Gizmo transform 同步到高斯泼溅渲染器 ✅

**文件**:
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/gaussian-splatting-manager.ts`（新增 @changelog）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts`

- 在 `GaussianSplattingManager` 新增 `updateModuleTransform(moduleId, position, rotation, scale): boolean`
  1. 更新模块配置对象 `transform` 字段（持久化）
  2. 遍历场景图查找与 moduleId 匹配的 Object3D 并同步 transform（视觉同步，应对 RISK-DA002）
- 在 `CreativeModeManager.init()` 中通过 `gizmoManager.onTransformChange` 回调调用该 API

### B10: CreativeModeManager 编排逻辑 ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts`

编排内容：
1. 实例化四个子系统（FlyCamera / OrbitCamera / GizmoManager / ModuleSelectionManager）
2. 三个联动关系：
   - 选中 → 附加 Gizmo（moduleSelectionManager.onSelect 回调）
   - Gizmo 变换 → 同步到 GaussianSplattingManager（onTransformChange）
   - Gizmo 拖拽 → 禁用当前相机控制器，避免 WASD/鼠标冲突（onDraggingChange）
3. 默认启用 FlyCamera 和 ModuleSelection
4. dispose() 反向清理所有子系统

### B11: 键盘快捷键绑定 ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts` `onKeyDown()`

- **Tab**：切换相机模式（fly ↔ orbit）
- **Esc**：取消选中
- **W/E/R**：切换 Gizmo 模式（translate/rotate/scale）
- **关键设计**：W/E/R 仅在 `activeCameraMode === 'orbit'` 时切换 Gizmo 模式，避免与 FlyCamera 的 WASD 移动冲突；只有 Orbit 模式下按 W 才会切换到平移模式

### B12: null 安全防护 ✅

**文件**: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`

- 在 animate() 中将 `this.npcManager.update(...)` 改为 `this.npcManager?.update(...)`
- characterManager 已有 `if (this.characterManager)` 判空，无需修改
- 通过 mode 分支已避免了大部分未定义状态

## 风险响应记录

| 风险 ID | 应对实现 |
|---------|---------|
| RISK-DA001 | ModuleSelectionManager 使用隐形 BoxGeometry Mesh 承担 Raycast，与实际高斯 mesh 解耦 |
| RISK-DA002 | updateModuleTransform 通过场景遍历查找 name 匹配的 Object3D 双向同步 |
| RISK-DA003 | animate 分流 + `?.` 可选链，避免创造模式下 null 访问 |
| RISK-DA004 | CreativeModeManager.update() 中 ease-out-cubic 曲线实现 300ms 过渡 |
| RISK-DA005 | 已接受，TransformControls change 事件频率有限 |
