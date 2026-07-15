---
name: preload-camera-direction-weight
overview: 将预加载方向评分从纯移动方向改为「移动方向 + 摄像头朝向」混合权重策略，解决第三人称视角下角色背对摄像头移动时预加载方向不正确的问题。
todos:
  - id: update-direction-scorer
    content: 修改 DirectionScorer 类：新增 moveWeight/cameraWeight 构造参数，scoreModules 方法新增 cameraForward 可选参数，实现混合方向评分公式
    status: completed
  - id: pass-camera-forward
    content: 在 region-replace-strategy.ts 的 checkRegionsWithPosition 中获取 camera world direction 并传入 scoreModules
    status: completed
    dependencies:
      - update-direction-scorer
  - id: update-log-output
    content: 更新预加载候选日志，补充摄像头方向和混合权重信息用于调试验证
    status: completed
    dependencies:
      - pass-camera-forward
---

## 用户需求

在第三人称视角下，角色移动方向和摄像头朝向可能不一致（如人物朝东走，摄像头看西）。当前预加载方向评分仅基于角色移动方向（velocity），导致玩家视野内的地块可能未被优先预加载，产生视觉空白。

## 产品概述

将高斯泼溅地块预加载的方向评分策略从"纯移动方向"升级为"移动方向 + 摄像头朝向"的混合权重策略，使预加载能同时照顾角色即将到达的区域和玩家当前视野内的区域。

## 核心功能

- 混合方向评分：`directionBonus = alpha * dot(moveDir, tileDir) + beta * dot(cameraDir, tileDir)`，权重可配置
- 角色静止时：完全由摄像头朝向决定方向加权（而非退化为纯距离排序），让玩家转动视角时也能触发方向性预加载
- 角色移动时：移动方向和摄像头方向各占一定权重（默认各 50%），兼顾运动预测和视觉优先
- 权重可配置：alpha/beta 比例通过构造函数参数设定，便于后续调优

## 技术栈

- TypeScript + THREE.js
- 现有预加载调度器架构（`preload-scheduler.ts` 中的 `DirectionScorer` 类）

## 实现方案

### 策略

采用**混合权重评分**方案：在现有 `DirectionScorer.scoreModules` 方法的签名中新增 `cameraForward` 参数，将方向加权从单一 velocity 扩展为 velocity + camera forward 的加权混合。

### 核心公式变更

原公式：

```
directionBonus = max(0, dot(moveDir_XZ, tileDir_XZ))
// 角色静止时 directionBonus = 0
```

新公式：

```
moveBonus = isMoving ? max(0, dot(moveDir_XZ, tileDir_XZ)) : 0
cameraBonus = hasCameraDir ? max(0, dot(cameraDir_XZ, tileDir_XZ)) : 0

if (isMoving && hasCameraDir):
    directionBonus = alpha * moveBonus + beta * cameraBonus
elif (isMoving):
    directionBonus = moveBonus  // 无 camera 时退化为纯移动方向
elif (hasCameraDir):
    directionBonus = cameraBonus  // 静止时完全由摄像头决定
else:
    directionBonus = 0  // 无任何方向信息，纯距离排序
```

### 关键技术决策

1. **权重配比**：默认 `alpha=0.5, beta=0.5`（移动方向和摄像头各占一半）。第三人称场景下摄像头方向代表玩家注意力，移动方向代表运动预测，各有价值。
2. **camera forward 获取方式**：使用 `THREE.Camera.getWorldDirection()` 获取摄像头在世界坐标系中的朝向，只取 XZ 分量做水平方向计算。
3. **camera forward 传递路径**：`region-replace-strategy.ts` 已持有 `this.camera` 引用，在调用 `scoreModules` 时将 `camera.getWorldDirection()` 的结果传入。
4. **向后兼容**：`cameraForward` 参数设为可选（`THREE.Vector3 | null`），不传时退化为原有行为。

### 性能考量

- `camera.getWorldDirection()` 每帧计算一次，成本极低（矩阵第三列取反），无性能瓶颈
- 评分循环中仅多一次 dot product + 加权运算，对候选地块数量（通常 < 20 个）无感知

## 实现备注

- 只取水平分量（XZ 平面）做方向比较，与现有 moveDir 处理保持一致，避免垂直视角（俯仰）对方向评分的干扰
- 角色静止时 cameraForward 生效，意味着玩家原地转动摄像头会改变预加载优先级——这是期望行为，让玩家看向哪里就优先加载哪里
- 日志输出中补充 camera 方向信息，便于调试

## 架构设计

```mermaid
graph TD
    A[checkRegionsWithPosition] --> B[VelocityTracker.getSmoothedVelocity]
    A --> C[camera.getWorldDirection]
    B --> D[DirectionScorer.scoreModules]
    C --> D
    D --> E[混合方向评分]
    E --> F[AIMD 窗口截取]
    F --> G[预加载候选地块]
```

数据流：`region-replace-strategy` 从 `VelocityTracker` 获取移动方向、从 `this.camera` 获取摄像头朝向，一同传入 `DirectionScorer.scoreModules` 完成混合评分。

## 目录结构

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/
├── preload-scheduler.ts          # [MODIFY] DirectionScorer 类：
│                                 #   - 构造函数新增 moveWeight/cameraWeight 参数（默认各 0.5）
│                                 #   - scoreModules 方法新增 cameraForward 可选参数
│                                 #   - 评分公式改为混合权重计算
│                                 #   - 角色静止时使用 cameraForward 做方向加权
└── region-replace-strategy.ts    # [MODIFY] checkRegionsWithPosition 方法：
                                  #   - 在调用 scoreModules 前获取 camera world direction
                                  #   - 将 cameraForward 传入 scoreModules
                                  #   - 日志中补充 camera 方向信息
```

## 关键代码结构

```typescript
// preload-scheduler.ts - DirectionScorer 新签名
export class DirectionScorer {
  private readonly directionWeight: number;
  private readonly epsilon: number;
  private readonly moveWeight: number;    // 移动方向权重，默认 0.5
  private readonly cameraWeight: number;  // 摄像头方向权重，默认 0.5

  constructor(directionWeight?: number, epsilon?: number, moveWeight?: number, cameraWeight?: number);

  scoreModules(
    characterPosition: THREE.Vector3,
    velocity: THREE.Vector3,
    modules: Array<{ moduleId: string; module: RegionModule; distance: number }>,
    cameraForward?: THREE.Vector3 | null,  // 新增：摄像头世界朝向
  ): Array<{ moduleId: string; module: RegionModule; distance: number; score: number }>;
}
```

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 在实现阶段如需确认 camera.getWorldDirection 的调用方式或验证 THREE.Camera 类型定义
- Expected outcome: 确认 THREE.Camera 接口可用性，避免类型错误