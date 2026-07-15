---
name: multi-sample-reachability
overview: 当目标地块中心不可达时，额外对地块四周（前/后/左/右）进行采样点检测，任意一点可达即认为该地块可达。
todos:
  - id: add-edge-sampling
    content: 修改 ReachabilityChecker 的 isReachable 增加 moduleBounds 可选参数，新增 checkWithEdgeSamples 方法实现四周采样逻辑
    status: completed
  - id: update-caller
    content: 修改 region-replace-strategy.ts 调用方传入 getModuleBounds 的 halfWidth/halfDepth
    status: completed
    dependencies:
      - add-edge-sampling
  - id: verify-lint
    content: 验证两个文件 lint 无新增错误，确保 prettier 格式正确
    status: completed
    dependencies:
      - update-caller
---

## 用户需求

当前可达性检测仅对目标地块的**中心点**进行射线检测，但实际场景中地块中心可能被墙壁遮挡而判定不可达，而地块的四周边缘是可以绕过去进入的。

## 核心功能

- 在目标地块中心不可达时，额外对地块四周（前/后/左/右）的采样点进行可达性检测
- 只要任意一个采样点可达，则判定该地块整体可达
- 采样点取地块边缘 80% 半径处（避免正好在边界上导致误判）
- 需要从调用方传入地块的尺寸信息（halfWidth、halfDepth）以计算采样点坐标

## 技术栈

- TypeScript
- Three.js (Vector3)
- Rapier 物理引擎（射线检测）
- 现有 `ReachabilityChecker` 类和 `PhysicsWorldManager`

## 实现方案

### 策略

在 `isReachable` 接口中增加可选的地块尺寸参数 `moduleBounds`。当中心点检测返回不可达时，自动生成4个边缘采样点进行补充检测，任一可达即判定为整体可达。

### 关键技术决策

1. **接口扩展而非新增方法**：保持向后兼容，`moduleBounds` 为可选参数，不传时行为与之前一致
2. **采样点取 80% 半径**：避免边界上的碰撞精度问题，同时足够靠近边缘
3. **短路求值（Short-circuit）**：4个边缘点逐个检测，首个可达即返回 true，避免不必要的射线计算
4. **缓存粒度不变**：缓存仍以 `${currentModuleId}_${targetModuleId}` 为 key，因为地块位置和尺寸固定

### 性能考量

- 最坏情况多发射 4 组射线（中心 + 4边缘都不可达），但实际大多数地块中心就可达，不会进入边缘检测
- 步进地面探测阶段对边缘采样点同样有效，无需额外处理

## 实现备注

### 修改文件

1. **`preload-scheduler.ts`**：

- `isReachable` 方法签名增加 `moduleBounds?: { halfWidth: number; halfDepth: number }` 参数
- 新增 `private checkWithEdgeSamples()` 方法：中心不可达时生成4个边缘采样点，逐个调用 `checkReachability`
- 修改 `isReachable` 方法体：中心不可达 + 有 bounds 时调用 `checkWithEdgeSamples`

2. **`region-replace-strategy.ts`**：

- 调用 `isReachable` 时额外传入 `{ halfWidth, halfDepth }` 参数（通过 `getModuleBounds` 获取）

## 架构设计

```mermaid
flowchart TD
    A[isReachable 入口] --> B{中心点可达?}
    B -->|是| C[返回 true]
    B -->|否| D{有 moduleBounds?}
    D -->|否| E[返回 false]
    D -->|是| F[生成4个边缘采样点]
    F --> G[逐个调用 checkReachability]
    G --> H{任一可达?}
    H -->|是| C
    H -->|否| E
```

## 目录结构

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/
├── preload-scheduler.ts         # [MODIFY] ReachabilityChecker 增加边缘采样逻辑
└── region-replace-strategy.ts   # [MODIFY] 调用方传入 moduleBounds 参数
```

### preload-scheduler.ts [MODIFY]

- 在 `isReachable` 方法中增加可选参数 `moduleBounds?: { halfWidth: number; halfDepth: number }`
- 新增 `checkWithEdgeSamples` 私有方法：以中心为基准生成4个方向的边缘点（80%半径），逐个执行 `checkReachability`
- 采用短路求值，任一边缘点可达即返回 true

### region-replace-strategy.ts [MODIFY]

- 在可达性过滤处调用 `isReachable` 时，额外通过 `getModuleBounds(item.module)` 获取 `halfWidth` 和 `halfDepth` 传入

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 在实现前验证 `ReachabilityChecker` 和调用方的完整代码上下文，确保接口修改的兼容性
- Expected outcome: 确认所有 `isReachable` 的调用点都已被覆盖修改