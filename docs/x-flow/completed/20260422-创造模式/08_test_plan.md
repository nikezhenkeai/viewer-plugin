# 测试计划 — SDK 创造模式（Creative Mode）

> 需求: `20260422-创造模式` | Phase 12 产物 | 关联: `03_clarify_prd-refined.md`（跳过，使用 `01_init_prd.md`）、`07_impl_changed-files.md`

## 测试范围

- **变更文件数**: 9（6 新增 + 3 修改）
- **验收标准数**: 28（提取自 PRD §2 所有 `[ ]` checklist）
- **测试用例数**: 24（TC-001 ~ TC-024）
- **E2E 场景数**: 5（E2E-001 ~ E2E-005）

## 命中的经验记忆

| 来源 | 记忆 ID | 摘要 | 映射的测试点 |
|------|---------|------|-------------|
| 飞轮内部 | INIT-002 | viewer-sdk 管理器架构 | TC-001（mode 参数传递链路）|
| 飞轮内部 | INIT-003 | 高斯泼溅策略模式（SingleScene / RegionReplace） | TC-017（Raycast 兼容两种策略）|
| 飞轮内部 | INIT-004 | 角色与 NPC 系统 | TC-004（创造模式跳过角色）、TC-005（创造模式跳过 NPC）|
| 飞轮内部 | INIT-006 | 数据流 ConfigManager → 各 Manager | TC-002（meta.json 共用），TC-003（creative 仍加载配置）|
| 进化记忆 | — | 记忆库为空（首次完整流水线）| 无命中 |
| 归档需求 | — | `docs/x-flow/completed/` 不存在 | 无命中 |

## 验收追踪设计

| 验收项 | PRD 来源 | 对应 TC | 对应 E2E | 证据要求 |
|--------|---------|---------|----------|---------|
| AC-1.1 `ViewerPluginConfig.mode` 字段默认 `'viewer'` | §2.1 | TC-001, TC-002 | — | 类型定义 + 运行时配置打印 |
| AC-1.2 传 `mode: 'creative'` 进入创造模式 | §2.1 | TC-001, TC-003 | E2E-001 | SceneManager.getMode() === 'creative' |
| AC-1.3 不传或传 `'viewer'` 向后兼容 | §2.1 | TC-002 | E2E-002 | 现有 h5 ModelList/SceneViewer 行为不变 |
| AC-2.1 creative 高斯泼溅场景正常加载 | §2.2 | TC-006 | E2E-001 | 场景渲染日志 + GaussianSplattingManager.getModules() 非空 |
| AC-2.2 creative 碰撞体正常加载 | §2.2 | TC-007 | E2E-001 | CollisionManager 实例化日志 |
| AC-2.3 creative 地形正常加载 | §2.2 | TC-008 | E2E-001 | TerrainManager 日志 |
| AC-2.4 creative 不加载 Character | §2.2 | TC-004 | E2E-001 | scene-manager getActiveCharacter() 为空 |
| AC-2.5 creative 不加载 NPC | §2.2 | TC-005 | E2E-001 | npcManager.update 不被调用（animate 分流） |
| AC-2.6 creative 不初始化角色物理控制器 | §2.2 | TC-009 | — | createCharacterController 未被调用 |
| AC-2.7 viewer 模式行为完全不变 | §2.2 | TC-010 | E2E-002 | 对比 git diff 以外的行为差异 |
| AC-3.1~3.6 FlyCamera WASD/QE/鼠标/Shift/速度/平滑 | §2.3 | TC-011~TC-013 | E2E-003 | 单元级代码审查 + 浏览器手动验证 |
| AC-4.1~4.5 OrbitCamera 左键/滚轮/中键/切换/过渡 | §2.4 | TC-014, TC-015 | E2E-004 | OrbitControls 配置检查 + 切换日志 |
| AC-5.1~5.7 Gizmo 平移/旋转/缩放/快捷键/选中/同步/自适应 | §2.5 | TC-016~TC-022 | E2E-005 | TransformControls 封装 + 变换回调链路 |
| NFR 性能（creative 无角色物理） | §3 | TC-023 | — | animate 分流跳过 npcManager/characterManager |
| NFR 向后兼容 | §3 | TC-002 | E2E-002 | 编译通过 + 现有测试页面不崩 |

---

## 测试用例

### TC-001: ViewerPluginConfig.mode 字段类型定义正确

- **关联验收**: AC-1.1, AC-1.2
- **类型**: 静态检查
- **前置条件**: 无
- **步骤**:
  1. 检查 `packages/viewer-sdk/src/types/gs.ts` 中存在 `ViewerMode` 类型
  2. 检查 `packages/viewer-sdk/src/sdk/index.ts` 中 `ViewerPluginConfig.mode?: ViewerMode`
  3. 运行 `npx tsc --noEmit` 无编译错误
- **预期**: 类型定义正确，编译通过

### TC-002: mode 参数默认值回退到 'viewer'

- **关联验收**: AC-1.1, AC-1.3
- **类型**: 正常
- **前置条件**: SceneManager 构造函数
- **步骤**:
  1. 审查 `scene-manager.ts` 构造函数：`this.mode = mode ?? 'viewer'`
  2. 不传 mode 构造 SceneManager → `getMode()` 返回 `'viewer'`
- **预期**: 默认值生效，行为与改动前完全一致

### TC-003: 传入 mode='creative' 进入创造模式

- **关联验收**: AC-1.2
- **类型**: 正常
- **前置条件**: 完整初始化链路
- **步骤**:
  1. 审查 `ViewerSDK.initManagers()` 中 `new SceneManager(...config?.mode)` 传递
  2. 创建 ViewerSDK 时传入 `mode: 'creative'` → SceneManager.getMode() === 'creative'
- **预期**: mode 参数沿配置链完整传递

### TC-004: creative 模式不加载 Character

- **关联验收**: AC-2.4
- **类型**: 正常
- **前置条件**: loadScene() 按 mode 分流
- **步骤**:
  1. 审查 `scene-manager.ts` `loadScene()` 中 `if (this.mode === 'viewer')` 分支包裹 `loadCharacter()`
  2. creative 分支不调用 `loadCharacter()`
  3. SceneManager.characterManager 保持 null
- **预期**: characterManager 在 creative 模式下为 null，loadCharacter 不被执行

### TC-005: creative 模式不加载 NPC

- **关联验收**: AC-2.5
- **类型**: 正常
- **步骤**:
  1. 审查 `loadScene()` creative 分支未调用 `loadNPCs()`
  2. 审查 `animate()` creative 分支不调用 `npcManager?.update()`
- **预期**: npcManager.update 在 creative 模式下被跳过

### TC-006: creative 模式高斯泼溅正常加载

- **关联验收**: AC-2.1
- **类型**: 正常
- **步骤**:
  1. 审查 `loadScene()` 中 `loadGaussianSplatsStep()` 位于 mode 分支之外（共用）
  2. creative 模式下 `gaussianSplattingManager` 非 null
- **预期**: 高斯泼溅加载逻辑复用，两种策略均支持

### TC-007: creative 模式碰撞体加载

- **关联验收**: AC-2.2
- **类型**: 正常
- **步骤**: 审查 `loadScene()` 中 `loadSceneCollision()` 位于共用段
- **预期**: collisionManager 在 creative 模式下正常初始化

### TC-008: creative 模式地形加载

- **关联验收**: AC-2.3
- **类型**: 正常
- **步骤**: 审查 `loadScene()` 中 `loadTerrain()` 位于共用段
- **预期**: terrainManager.loadTerrain 被调用

### TC-009: creative 模式不创建角色物理控制器

- **关联验收**: AC-2.6
- **类型**: 正常
- **步骤**:
  1. `createCharacterController` 仅在 `loadCharacter()` 内被间接调用
  2. creative 分支跳过 `loadCharacter()`
- **预期**: physicsWorldManager.characterController 保持 null

### TC-010: viewer 模式行为不变（向后兼容）

- **关联验收**: AC-1.3, AC-2.7
- **类型**: 回归
- **步骤**:
  1. 审查 `loadScene()`：mode === 'viewer' 分支包含原先步骤 5~8（loadCharacter、setEnablePreloadNearest、setupSpringArmCollision、loadNPCs）顺序不变
  2. 审查 `animate()`：mode !== 'creative' 分支保留原先所有更新逻辑（npc/character/4DGS/AudioListener）
  3. `new SceneManager(...)` 未传 mode 时默认 viewer
- **预期**: viewer 模式执行路径与改动前 100% 一致

### TC-011: FlyCameraController 输入映射正确

- **关联验收**: AC-3.1, AC-3.2, AC-3.3, AC-3.4
- **类型**: 正常
- **步骤**:
  1. 审查 `fly-camera-controller.ts` `update()` 中 WASD 映射到 `forward/right`
  2. QE 映射到 Y 轴世界方向（不受 pitch 影响）
  3. Shift 键切换到 `fastMoveSpeed`
  4. 鼠标右键 (`e.button === 2`) 激活旋转
- **预期**: 所有按键映射与 PRD 一致

### TC-012: FlyCameraController 滚轮调速

- **关联验收**: AC-3.5
- **类型**: 正常
- **步骤**:
  1. 审查 `onWheel()`：deltaY < 0 增速、> 0 减速
  2. 步长 = max(1, moveSpeed * 0.1)
  3. 速度钳位在 [minMoveSpeed=1, maxMoveSpeed=100]
- **预期**: 滚轮调速符合预期范围

### TC-013: FlyCameraController 阻尼平滑

- **关联验收**: AC-3.6
- **类型**: 正常
- **步骤**:
  1. 审查 `update()` 中 `currentVelocity.lerp(targetVelocity, dampingFactor)`
  2. dampingFactor 默认 0.15
  3. 松开按键时 targetVelocity 归零，currentVelocity 平滑衰减
- **预期**: 相机启停无突兀

### TC-014: OrbitCameraController 配置差异化

- **关联验收**: AC-4.1, AC-4.2, AC-4.3
- **类型**: 正常
- **步骤**:
  1. 审查 `orbit-camera-controller.ts` `initControls()`：
     - `enablePan = true`（中键平移）
     - `minDistance = 0.1, maxDistance = 10000`（无限制）
     - `minPolarAngle=0, maxPolarAngle=π`（无限制）
     - 鼠标按键映射：LEFT=ROTATE, MIDDLE=PAN, RIGHT=-1（禁用）
- **预期**: 与浏览模式 OrbitControlManager 差异化配置正确

### TC-015: 相机模式切换 + 平滑过渡

- **关联验收**: AC-4.4, AC-4.5
- **类型**: 正常
- **步骤**:
  1. 审查 `creative-mode-manager.ts` `switchCameraMode()`：
     - fly→orbit 计算前方 10m 为 target
     - orbit→fly 保持 position/quaternion
  2. 审查 `update()` 中 cameraTransition 插值：lerp + slerp，300ms，ease-out-cubic
  3. Tab 快捷键触发切换
- **预期**: 切换无跳变

### TC-016: Gizmo 平移/旋转/缩放三模式

- **关联验收**: AC-5.1, AC-5.2, AC-5.3
- **类型**: 正常
- **步骤**:
  1. 审查 `gizmo-manager.ts` `setMode()` 接受 `'translate' | 'rotate' | 'scale'`
  2. 内部调用 `TransformControls.setMode(mode)`
- **预期**: 三模式切换正确

### TC-017: Raycast 兼容两种高斯泼溅策略

- **关联验收**: AC-5.5（选中功能）
- **类型**: 回归（命中 INIT-003）
- **步骤**:
  1. 审查 `module-selection-manager.ts` `buildProxies()`：调用 `gaussianSplattingManager.getModules()`
  2. `getModules()` 底层对 `SingleSceneStrategy` 返回空数组，对 `RegionReplaceStrategy` 返回 modules
  3. 日志 warning 在单场景策略下明确提示「当前场景无可选中的高斯泼溅模块」
- **预期**: 两种策略下均不崩溃；RegionReplace 策略下可选中

### TC-018: Gizmo 快捷键绑定

- **关联验收**: AC-5.4
- **类型**: 正常
- **步骤**:
  1. 审查 `creative-mode-manager.ts` `onKeyDown()`：
     - Tab → switchCameraMode
     - Esc → clearSelection
     - W/E/R → setGizmoMode（仅在 activeCameraMode === 'orbit' 时）
- **预期**: 快捷键与 FlyCamera WASD 无冲突（仅 Orbit 模式触发 Gizmo 切换）

### TC-019: 点击选中高斯泼溅模块

- **关联验收**: AC-5.5
- **类型**: 正常
- **步骤**:
  1. 审查 `module-selection-manager.ts` `onClick()`：区分点击和拖拽（<5px 且 <300ms）
  2. `performRaycast()` 对所有 boundsMesh 射线检测
  3. 命中后触发 selectionCallback
  4. 联动 `gizmoManager.attach(proxy, moduleId)`
- **预期**: 点击模块触发 Gizmo 附加

### TC-020: Gizmo 变换实时同步到高斯泼溅

- **关联验收**: AC-5.6
- **类型**: 正常（命中 RISK-DA002 应对）
- **步骤**:
  1. 审查 `gizmo-manager.ts` `addEventListener('objectChange')` → `emitTransformEvent()` → transformCallback
  2. 审查 `creative-mode-manager.ts` 回调中 `gaussianSplattingManager.updateModuleTransform(...)`
  3. 审查 `gaussian-splatting-manager.ts` `updateModuleTransform()`：
     - 更新模块配置 `target.transform.position/rotation/scale`
     - 遍历场景图同步 name 匹配的 Object3D
- **预期**: 拖拽 Gizmo 实时生效

### TC-021: Gizmo 大小自适应（TransformControls 内置）

- **关联验收**: AC-5.7
- **类型**: 正常
- **步骤**: 审查 `gizmo-manager.ts` `setSize(0.8)` + TransformControls 本身随相机距离自适应
- **预期**: Gizmo 视觉尺寸稳定

### TC-022: Gizmo 拖拽禁用相机控制

- **关联验收**: AC-5.6（拖拽手感）
- **类型**: 正常
- **步骤**:
  1. 审查 `gizmo-manager.ts` `addEventListener('dragging-changed')` → draggingCallback
  2. 审查 `creative-mode-manager.ts` 回调中根据 activeCameraMode 临时禁用对应 controller
  3. 拖拽结束时恢复
- **预期**: 拖拽期间 WASD/鼠标不误触相机

### TC-023: 创造模式性能优化（跳过无关更新）

- **关联验收**: NFR 性能
- **类型**: 回归
- **步骤**: 审查 `animate()` creative 分支不调用 npcManager/characterManager/gracia4DGS 相关 update
- **预期**: creative 模式 CPU 开销低于 viewer 模式

### TC-024: @changelog 与编码规范

- **关联验收**: 代码质量基线
- **类型**: 静态检查
- **步骤**:
  1. 所有新增/修改文件含 `<!-- @changelog -->` 标记对
  2. 关联列同时包含 `REQ: 20260422-创造模式` 和 `TECH:` 章节引用
  3. `@author v_djlzhou`
- **预期**: 全部通过

---

## 端到端场景

### E2E-001: creative 模式完整加载流程

- **来源**: PRD §2.1, §2.2 关键路径
- **链路**: 
  ```
  h5 消费方 new ViewerSDK({ mode: 'creative', container, sceneUrl })
  → init() → initManagers()
  → new SceneManager(container, configUrl, ..., 'creative')
  → loadScene() → loadConfig → setupLights → setupInitialCamera
  → loadGaussianSplatsStep → loadSceneCollision → loadTerrain
  → 【分支】mode==='creative' → initCreativeMode()
  → CreativeModeManager.init() → FlyCamera/OrbitCamera/Gizmo/ModuleSelection
  → triggerSceneReady
  → animate() 循环驱动 → creativeModeManager.update(delta)
  ```
- **关键断言**:
  - 控制台无 error 日志，有 `🎨 创造模式` 和 `🎨 CreativeModeManager 初始化完成` 字样
  - scene 中不存在 Character Group、不存在 NPC model
  - scene 中存在高斯泼溅 mesh、CollisionManager 碰撞体、terrain mesh
  - `sdk.getSceneManager().getCreativeModeManager()` 返回非 null
- **风险关注点**: GaussianSplattingManager 在无 characterPosition 时某些检测函数可能 NPE（需检查 updateModuleLocation）

### E2E-002: viewer 模式向后兼容

- **来源**: 向后兼容保证
- **链路**: `new ViewerSDK({ /* 不传 mode */ })` → 现有 SceneViewer.vue 页面
- **关键断言**:
  - 默认 `mode = 'viewer'`
  - loadCharacter / loadNPCs / setupSpringArmCollision 全部执行
  - 控制台无与 creative 相关日志
  - TypeScript 编译通过
- **风险关注点**: npcManager.update 改为 `?.` 可选链后，运行时 npcManager 应始终存在（因为构造函数中已实例化）

### E2E-003: 自由飞行相机浏览场景

- **来源**: PRD §2.3 用户故事
- **链路**: 创造模式就绪 → 按住 WASD 移动、Shift 加速、滚轮调速、鼠标右键拖拽旋转
- **关键断言**:
  - 相机 position 沿 WASD 方向连续变化
  - pitch 被限制在 [-89°, 89°]
  - moveSpeed 在 [1, 100] 间调节
  - 松开按键后相机平滑减速到静止
- **风险关注点**: 浏览器 key 事件大小写（W vs w）已在实现中双重检查

### E2E-004: 轨道相机切换 + 操作

- **来源**: PRD §2.4 用户故事
- **链路**: Fly 模式 → 按 Tab → 过渡动画 → Orbit 模式 → 左键拖拽旋转、滚轮缩放、中键平移
- **关键断言**:
  - Tab 触发 switchCameraMode('orbit')
  - 300ms ease-out-cubic 过渡
  - OrbitControls.enabled = true, target = 相机前方 10m
  - 左键旋转、中键平移可用，右键不响应（留给 FlyCamera）
- **风险关注点**: 过渡期间 FlyCamera 事件监听是否已解绑（setEnabled(false) 保证）

### E2E-005: Gizmo 编辑高斯泼溅模块

- **来源**: PRD §2.5 用户故事
- **链路**: Orbit 模式 → 点击模块 → Gizmo 显示 → 按 W/E/R 切换模式 → 拖拽 → 高斯泼溅渲染实时更新
- **关键断言**:
  - 点击（<5px 移动，<300ms 时长）触发 onSelect
  - GizmoManager.attach 后 TransformControls.enabled=true 且 helper.visible=true
  - W=translate / E=rotate / R=scale 生效
  - 拖拽过程中 FlyCamera/OrbitCamera 被禁用
  - 拖拽结束后模块 transform 持久化到 `RegionModule.transform`
- **风险关注点**:
  - 高斯泼溅 mesh 的 name 与 moduleId 是否完全一致（updateModuleTransform 依赖 name 匹配）
  - SingleScene 策略下 getModules 返回空数组，ModuleSelectionManager 会 warn 但不崩溃

---

## 通用检查项

- [ ] TypeScript 编译：针对 creative/ 目录和修改文件无错误
- [ ] ESLint：新增文件通过项目 lint 配置
- [ ] 代码规范：
  - @changelog 完整（IDE diagnostics 不显示 @changelog 缺失警告）
  - @author 一致为 `v_djlzhou`
  - 无硬编码敏感信息
  - 关键方法有 JSDoc
- [ ] 空值/边界：所有 Manager 调用 `?.` 可选链；creative 模式下不触及 Character/NPC 相关 null 访问
- [ ] 向后兼容回归：现有 viewer 模式测试页面（h5 的 SceneViewer.vue）行为不变
