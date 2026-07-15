# 技术设计 — SDK 创造模式（Creative Mode）

## 1. 需求摘要

在 viewer-sdk 中新增 **创造模式（Creative Mode）**，与现有"浏览模式"并行：

| 维度 | 浏览模式（现有） | 创造模式（新增） |
|------|----------------|----------------|
| 场景加载 | 全量加载（GS + 碰撞 + 地形 + 角色 + NPC） | 部分加载（GS + 碰撞 + 地形，跳过角色/NPC） |
| 相机 | 第三人称弹簧臂跟随 + OrbitControls | 自由飞行相机（FlyCamera）+ 轨道控制相机（OrbitCamera） |
| 交互 | 角色 WASD 移动、跳跃、NPC 交互 | Gizmo 变换工具（平移/旋转/缩放高斯泼溅模块） |
| 物理 | Rapier3D 角色控制器 + 碰撞 | 仅场景碰撞体（无角色物理） |

**核心约束**：
- 初始化时通过 `mode` 参数选择，不支持运行时切换
- 完全向后兼容，默认仍为浏览模式
- 本迭代不含编辑结果保存/导出

## 2. 现有代码分析

### 2.1 相关类和模块

| 类 | 文件 | 职责 | 创造模式影响 |
|---|------|------|------------|
| `ViewerSDK` | `sdk/index.ts` | 顶层入口，初始化所有管理器 | 新增 `mode` 配置传递 |
| `SceneManager` | `scene-viewer/scene-manager.ts` | 场景编排核心，`loadScene()` 按步骤加载 | 根据 mode 跳过步骤 5（角色）/8（NPC） |
| `CharacterManager` | `scene-viewer/character-manager.ts` | 角色生命周期管理 | 创造模式不初始化 |
| `NPCManager` | `scene-viewer/npc-manager.ts` | NPC 管理 | 创造模式不初始化 |
| `PhysicsWorldManager` | `scene-viewer/physics-world-manager.ts` | Rapier3D 物理世界 | 创造模式仅初始化世界，不创建角色控制器 |
| `GaussianSplattingManager` | `scene-viewer/gaussian-splatting-manager.ts` | 高斯泼溅场景管理 | 创造模式需要暴露 module transform 操作接口 |
| `OrbitControlManager` | `scene-viewer/orbit-control-manager.ts` | 轨道控制（Three.js OrbitControls 封装） | 创造模式复用并增强 |
| `EventManager` | `scene-viewer/event-manager.ts` | 输入事件分发 | 创造模式新增快捷键映射 |
| `CollisionManager` | `scene-viewer/collision-manager.ts` | 碰撞体加载 | 正常加载不变 |
| `TerrainManager` | `scene-viewer/terrain-manager.ts` | 地形加载 | 正常加载不变 |
| `ConfigManager` | `scene-viewer/config-manager.ts` | 场景配置加载 | 正常加载不变 |

### 2.2 现有模式识别

1. **管理器模式（Facade）**：ViewerSDK → SceneManager → 各子 Manager，职责清晰
2. **策略模式**：高斯泼溅加载（SingleSceneStrategy / RegionReplaceStrategy）
3. **场景加载流水线**：`loadScene()` 按 0→8 步骤顺序执行
4. **OrbitControls 已存在**：`OrbitControlManager` 封装了 Three.js `OrbitControls`，但当前仅用于浏览模式的第三人称视角旋转
5. **Three.js TransformControls 未使用**：代码库中没有 `TransformControls` 的引用
6. **键盘输入已有**：ViewerSDK 中 `setupEventListeners()` 已处理 keydown/keyup 并维护 `keysPressed` Map

## 3. 技术方案

### 3.1 整体方案

采用 **策略分支 + 新增管理器** 方案：

```
ViewerSDK.init(config)
  ├─ mode='viewer' → 现有流程不变
  └─ mode='creative' → SceneManager.loadScene() 跳过角色/NPC
                      → 初始化 CreativeModeManager
                        ├─ FlyCameraController（自由飞行相机）
                        ├─ OrbitCameraController（轨道控制相机，复用 OrbitControls）
                        └─ GizmoManager（TransformControls 封装）
```

**设计原则**：
- **最小侵入**：在 `SceneManager.loadScene()` 中用 mode 条件分支跳过步骤，不改变现有方法签名
- **新增模块封装**：创造模式特有逻辑封装在 `CreativeModeManager` 中，避免污染现有管理器
- **复用已有基础设施**：复用 Three.js scene/camera/renderer、OrbitControls 基础、EventManager 事件分发

### 3.2 接口设计

#### 3.2.1 配置接口扩展

```typescript
// types/gs.ts 或 sdk/index.ts
export type ViewerMode = 'viewer' | 'creative';

export interface ViewerPluginConfig {
  // ...existing fields...
  /** 运行模式：viewer=浏览模式（默认），creative=创造模式 */
  mode?: ViewerMode;
}
```

#### 3.2.2 CreativeModeManager 接口

```typescript
// scene-viewer/creative/creative-mode-manager.ts
export interface CreativeModeManagerOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  domElement: HTMLElement;
  gaussianSplattingManager: GaussianSplattingManager;
}

export class CreativeModeManager {
  private flyCameraController: FlyCameraController;
  private orbitCameraController: OrbitCameraController;
  private gizmoManager: GizmoManager;
  private activeCameraType: 'fly' | 'orbit' = 'fly';

  constructor(options: CreativeModeManagerOptions);
  
  /** 初始化创造模式所有子系统 */
  public init(): void;
  /** 每帧更新 */
  public update(delta: number): void;
  /** 切换相机模式 */
  public switchCameraMode(mode: 'fly' | 'orbit'): void;
  /** 切换 Gizmo 操作模式 */
  public setGizmoMode(mode: 'translate' | 'rotate' | 'scale'): void;
  /** 销毁 */
  public dispose(): void;
}
```

#### 3.2.3 FlyCameraController 接口

```typescript
// scene-viewer/creative/fly-camera-controller.ts
export interface FlyCameraConfig {
  moveSpeed?: number;        // 默认 10
  fastMoveSpeed?: number;    // Shift加速，默认 30
  lookSpeed?: number;        // 鼠标灵敏度，默认 0.002
  dampingFactor?: number;    // 阻尼系数，默认 0.1
}

export class FlyCameraController {
  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement, config?: FlyCameraConfig);
  
  /** 启用/禁用 */
  public setEnabled(enabled: boolean): void;
  /** 每帧更新（处理 WASD/QE 移动 + 鼠标旋转） */
  public update(delta: number): void;
  /** 设置移动速度（滚轮调节） */
  public setMoveSpeed(speed: number): void;
  /** 获取当前位置和朝向（用于切换时的平滑过渡） */
  public getCameraState(): { position: THREE.Vector3; quaternion: THREE.Quaternion };
  public dispose(): void;
}
```

#### 3.2.4 OrbitCameraController 接口

```typescript
// scene-viewer/creative/orbit-camera-controller.ts
export class OrbitCameraController {
  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement);
  
  /** 启用/禁用 */
  public setEnabled(enabled: boolean): void;
  /** 每帧更新 */
  public update(): void;
  /** 设置焦点位置（聚焦到选中物体） */
  public setTarget(target: THREE.Vector3): void;
  /** 获取当前相机状态 */
  public getCameraState(): { position: THREE.Vector3; target: THREE.Vector3 };
  public dispose(): void;
}
```

#### 3.2.5 GizmoManager 接口

```typescript
// scene-viewer/creative/gizmo-manager.ts
export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface GizmoTransformEvent {
  moduleId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export class GizmoManager {
  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    domElement: HTMLElement,
  );

  /** 设置 Gizmo 操作模式 */
  public setMode(mode: GizmoMode): void;
  /** 附加到目标对象（选中时调用） */
  public attach(object: THREE.Object3D): void;
  /** 分离（取消选中时调用） */
  public detach(): void;
  /** 是否正在拖拽 */
  public isDragging(): boolean;
  /** 变换完成回调 */
  public onTransformChange(callback: (event: GizmoTransformEvent) => void): void;
  public dispose(): void;
}
```

### 3.3 核心逻辑

#### 3.3.1 SceneManager 加载流程分支

在 `SceneManager` 中新增 `mode` 属性，`loadScene()` 方法根据 mode 条件跳过：

```typescript
// scene-manager.ts 修改
private mode: ViewerMode = 'viewer';

constructor(/* existing params */, mode: ViewerMode = 'viewer') {
  // ...existing init...
  this.mode = mode;
}

private async loadScene() {
  // 0~4步：配置、光照、相机、高斯泼溅、碰撞、地形 → 所有模式都执行
  await this.loadConfig();
  this.setupLights();
  this.setupToneMapping();
  this.setupInitialCamera();
  await this.loadGaussianSplatsStep();
  await this.loadSceneCollision();
  await this.loadTerrain();

  if (this.mode === 'viewer') {
    // 浏览模式：完整流程
    await this.loadCharacter();
    this.gaussianSplattingManager?.setEnablePreloadNearest(true);
    this.setupSpringArmCollision();
    await this.loadNPCs();
  } else if (this.mode === 'creative') {
    // 创造模式：初始化 CreativeModeManager
    this.initCreativeMode();
  }

  this.triggerSceneReady();
}
```

#### 3.3.2 自由飞行相机实现

基于 requestAnimationFrame 帧驱动的 FPS 风格相机控制：

```
输入映射:
  W/S → camera.translateZ(-/+speed)
  A/D → camera.translateX(-/+speed)  
  Q/E → camera.position.y -= / += speed
  Shift → speed = fastMoveSpeed
  鼠标右键拖拽 → euler.x/y 旋转
  滚轮 → 调节 moveSpeed

实现要点:
  - 维护 euler angles (pitch/yaw)，每帧从 keysPressed 读取输入
  - 应用阻尼 (lerp) 实现平滑移动/停止
  - 鼠标右键 pointerlock 或 delta 追踪
  - pitch 限制在 [-89°, 89°] 防止翻转
```

#### 3.3.3 轨道控制相机

复用 Three.js `OrbitControls`（已有 `OrbitControlManager`），但配置不同：

```
与浏览模式的差异:
  - enablePan = true          // 允许中键平移
  - enableDamping = true      // 阻尼
  - 无距离限制（移除 min/maxDistance） 
  - 无极角限制（移除 maxPolarAngle）
  - 焦点可通过 setTarget() 动态设置（聚焦选中模块）
```

#### 3.3.4 相机切换平滑过渡

```
switchCameraMode(targetMode):
  1. 获取当前相机的 position + quaternion/target
  2. 禁用当前 controller
  3. 启用目标 controller
  4. 用 gsap 或手动 lerp 在 ~300ms 内过渡:
     - fly → orbit: position 不变，计算 target = position + forward * 10
     - orbit → fly: position 不变，从 target 计算 euler angles
```

#### 3.3.5 Gizmo 工具实现

使用 Three.js 内置 `TransformControls`：

```
选中流程:
  1. 用户点击场景 → Raycaster 检测
  2. 命中高斯泼溅模块的包围盒 → 获取对应 THREE.Object3D
  3. gizmoManager.attach(object)
  4. 用户拖拽 Gizmo → TransformControls 'change' 事件
  5. 实时更新 module 的 transform

快捷键:
  W → setMode('translate')
  E → setMode('rotate')  
  R → setMode('scale')
  Esc → detach()

Gizmo 自适应:
  TransformControls 内置了 size 属性，可设置固定大小
  或在 update 中根据 camera.position 到 object.position 距离动态调整
```

#### 3.3.6 Raycast 选中高斯泼溅模块

```
点击选中逻辑:
  1. 鼠标点击时，如果 Gizmo 没有在拖拽:
     - 创建 Raycaster，从相机射出
     - 遍历 GaussianSplattingManager 中所有模块的 bounds
     - 取最近的命中模块
     - 调用 gizmoManager.attach(moduleGroup)
  2. 点击空白处:
     - gizmoManager.detach()

实现要点:
  - 高斯泼溅本身不是标准 Mesh，不能直接 raycast
  - 需要利用 GaussianSplattingManager 中已有的 bounds 数据构建隐形包围盒 Mesh 用于 raycast
  - 或使用 GaussianSplattingManager.cachedBoundsData 进行 Box3.containsPoint 检测
```

### 3.4 动画循环修改

```typescript
// SceneManager.animate() 修改
private animate() {
  // ...existing frame setup...
  
  if (this.mode === 'viewer') {
    // 现有逻辑不变
    this.physicsWorldManager.update(delta);
    this.characterManager?.update(delta, this.keysPressed, ...);
    this.npcManager.update(delta);
    // ...
  } else if (this.mode === 'creative') {
    // 创造模式更新
    this.creativeModeManager?.update(delta);
    // 物理世界仍需 step（碰撞体调试可视化需要）
    this.physicsWorldManager.update(delta);
  }
  
  // 共用逻辑
  this.gaussianSplattingManager?.update();
  this.renderer.render(this.scene, this.camera);
}
```

## 4. 影响评估

### 4.1 变更文件清单

| 文件 | 变更类型 | 说明 |
|------|---------|------|
| `packages/viewer-sdk/src/sdk/index.ts` | **修改** | `ViewerPluginConfig` 新增 `mode` 字段，`initManagers()` 传递 mode |
| `packages/viewer-sdk/src/types/gs.ts` | **修改** | 新增 `ViewerMode` 类型 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | **修改** | 构造函数接收 mode，`loadScene()` 分支，`animate()` 分支 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts` | **新增** | 创造模式编排管理器 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/fly-camera-controller.ts` | **新增** | 自由飞行相机控制器 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/orbit-camera-controller.ts` | **新增** | 轨道控制相机（对 OrbitControls 的创造模式封装） |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/gizmo-manager.ts` | **新增** | Gizmo 变换工具管理器 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/module-selection-manager.ts` | **新增** | 模块 Raycast 选中管理 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/index.ts` | **新增** | 导出聚合 |

### 4.2 向后兼容性

- `ViewerPluginConfig.mode` 为可选字段，默认值 `'viewer'`
- 未传 mode 时，所有加载路径与现有逻辑 100% 一致
- 新增文件不影响 tree-shaking（创造模式代码仅在 `mode='creative'` 时加载）

### 4.3 依赖影响

- `three` 已有依赖，`TransformControls` 来自 `three/examples/jsm/controls/TransformControls.js`，无需新增包
- `OrbitControls` 已有使用，复用
- **无新增第三方依赖**

## 5. 技术决策记录 (ADR)

### ADR-001: Gizmo 选型 — 使用 Three.js 内置 TransformControls

**背景**: PRD 开放问题提到 TransformControls vs 第三方 Gizmo 库

**决策**: 使用 `three/examples/jsm/controls/TransformControls.js`

**理由**:
1. 项目已依赖 Three.js，无需额外包
2. TransformControls 是 Three.js 官方维护，稳定性好
3. 内置支持 translate/rotate/scale 三种模式、Snap、大小自适应
4. 社区文档丰富，后续扩展方便

**替代方案**: 未选择的方案
- `three-gizmo` / `react-three-gizmo`：引入额外依赖，与现有架构不匹配
- 自实现 Gizmo：工作量大，且 TransformControls 已满足需求

### ADR-002: 创造模式管理器独立封装

**决策**: 将创造模式逻辑封装在 `creative/` 子目录的 `CreativeModeManager` 中

**理由**:
1. 遵循单一职责原则，不污染现有 SceneManager
2. 便于后续迭代（如增加保存/导出功能）
3. 如果未来需要运行时切换模式，只需在 SceneManager 层面切换 Manager

### ADR-003: 相机系统 — FlyCamera 新建 + OrbitCamera 新建

**决策**: 不修改现有 `OrbitControlManager`，新建两个相机控制器

**理由**:
1. 现有 `OrbitControlManager` 深度耦合浏览模式（touchId、joystick 区域判断、手动/自动激活逻辑等）
2. 创造模式的 OrbitCamera 需求更简单（标准 OrbitControls + 无限制 + setPan）
3. 分开实现避免互相干扰，代码更清晰

### ADR-004: 暂不添加 Grid Helper

**决策**: 本迭代不添加网格地面

**理由**:
1. PRD 作为开放问题提出，非必需功能
2. 场景中有地形和碰撞体提供空间参考
3. 可在后续迭代中轻松添加（`new THREE.GridHelper()`）

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | technical | medium | possible | 高斯泼溅模块不是标准 Mesh，Raycast 选中需要额外包围盒 | mitigate | 使用 GaussianSplattingManager 已有的 bounds 数据构建隐形 Box3 用于射线检测 | open |
| RISK-DA002 | technical | medium | possible | TransformControls 操作的是 THREE.Object3D，但高斯泼溅的 transform 可能通过 shader uniform 而非 Object3D.matrix | mitigate | 在 GizmoManager 的 'change' 回调中，同步将 Object3D.matrix 写回高斯泼溅渲染器的 transform 参数 | open |
| RISK-DA003 | integration | low | unlikely | 创造模式跳过角色/NPC 加载后，SceneManager 中某些依赖 characterManager 的代码可能 null 报错 | mitigate | 在所有使用 characterManager/npcManager 的地方加 null 判断（可选链 `?.`） | open |
| RISK-DA004 | design | low | possible | 自由飞行相机和轨道相机切换时可能出现跳变 | mitigate | 实现平滑 lerp 过渡动画（~300ms），记录切换时刻的相机状态 | open |
| RISK-DA005 | performance | low | unlikely | Gizmo 实时拖拽时频繁更新高斯泼溅 transform 可能影响帧率 | accept | TransformControls 的 'change' 事件频率有限，高斯泼溅 transform 更新是轻量操作 | accepted |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |  🔴🔴   |   🔴     |   🟡
medium  |  🔴     |   🟡     |   🟢
low     |  🟡     |   🟢     |   🟢

当前分布:
  🟡 = RISK-DA001 (medium/possible), RISK-DA002 (medium/possible)
  🟢 = RISK-DA003 (low/unlikely), RISK-DA004 (low/possible), RISK-DA005 (low/unlikely)
  
无 🔴 级风险
```

### 6.3 已缓解的风险

所有风险均为 medium/low 且有明确应对措施，无需用户决策。

## 7. 经验记忆参考

### 命中的记忆条目

| ID | 来源 | 摘要 | 对设计的影响 |
|----|------|------|------------|
| INIT-002 | flywheel-memory | viewer-sdk 管理器模式架构 | 确认新增 CreativeModeManager 符合管理器模式 |
| INIT-003 | flywheel-memory | 高斯泼溅策略模式 | 确认 GizmoManager 需同时兼容 SingleScene 和 RegionReplace 两种策略的模块 |
| INIT-004 | flywheel-memory | 角色与NPC系统 | 确认需跳过 Character/NPC/PhysicsCharacterController 的初始化 |
| INIT-006 | flywheel-memory | 数据流架构 | 确认创造模式需融入 EventManager → ViewerSDK → SceneManager 事件链 |

### 无进化经验/归档经验命中

进化经验库（`evolve/corrections.md`）为空，无历史归档需求经验。

## 8. 文件结构预览

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/
├── creative/                          # 新增目录：创造模式
│   ├── index.ts                       # 导出聚合
│   ├── creative-mode-manager.ts       # 创造模式编排管理器
│   ├── fly-camera-controller.ts       # 自由飞行相机
│   ├── orbit-camera-controller.ts     # 轨道控制相机
│   ├── gizmo-manager.ts              # Gizmo 变换工具
│   └── module-selection-manager.ts    # 模块选中管理
├── scene-manager.ts                   # 修改：mode 分支
├── orbit-control-manager.ts           # 不修改
├── character-manager.ts               # 不修改
├── npc-manager.ts                     # 不修改
└── ...
```
