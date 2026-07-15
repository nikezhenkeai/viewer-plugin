---
name: preload-strategy-optimization
overview: 优化高斯泼溅地块预加载策略，新增三个核心能力：1) 基于角色移动方向/速度的预测加载 2) 方向加权优先级排序 3) 类TCP拥塞窗口的自适应预加载数量控制（AIMD策略）
todos:
  - id: create-preload-scheduler
    content: 创建 preload-scheduler.ts，实现 VelocityTracker、DirectionScorer、AIMDWindow 三个类
    status: pending
  - id: integrate-velocity-tracking
    content: 修改 region-replace-strategy.ts 的 checkRegionsWithPosition，集成速度采样和方向加权评分排序
    status: pending
    dependencies:
      - create-preload-scheduler
  - id: integrate-aimd-window
    content: 修改 preloadNearestModules 方法，用 AIMD 窗口替代固定数量5，并在成功/失败回调中更新窗口
    status: pending
    dependencies:
      - integrate-velocity-tracking
  - id: add-dispose-cleanup
    content: 在 dispose 方法中清理 preloadScheduler 状态，确保资源正确释放
    status: pending
    dependencies:
      - integrate-aimd-window
---

## 产品概述

优化高斯泼溅地块预加载策略，从当前的纯距离排序固定数量预加载升级为智能预加载系统，提高用户在3D场景中移动时的加载体验流畅度。

## 核心功能

1. **移动方向预测加载** - 通过跟踪角色位置历史（每300ms采样），计算移动速度向量，预测未来1-2秒的位置，将预测位置纳入预加载决策
2. **方向加权优先级** - 对候选预加载地块按距离和移动方向综合评分排序，正在朝向的地块获得更高加载优先级，Score = 1/(distance+epsilon) * (1 + alpha * max(0, dot(moveDir, tileDir)))
3. **类TCP拥塞窗口的自适应预加载窗口** - 预加载窗口初始值较小(如2)，每次预加载成功则线性增加窗口(+1，上限如8)，一旦预加载失败/超时则乘法减少窗口(除以2，下限为1)，实现快速探测网络能力并在网络恶化时快速收敛

## 技术栈

- 语言: TypeScript
- 框架: Three.js（3D场景）
- 模式: 策略模式（已有 GaussianSplatLoadStrategy 基类）
- 运行环境: 浏览器端

## 实现方案

### 整体策略

在现有 `RegionReplaceStrategy` 类中新增三个子模块：速度追踪器、方向加权评分器、AIMD 窗口控制器。三者协同工作，在每300ms的 `checkRegionsWithPosition` 周期中完成"采样位置 -> 计算速度 -> 预测位置 -> 方向加权评分 -> 按窗口大小截取 -> 发起预加载"的完整链路。

### 关键技术决策

**1. 速度追踪（Velocity Tracker）**

在 `checkRegionsWithPosition()` 每次调用时记录角色的世界坐标，通过最近2-3个采样点的差分计算平滑速度向量。选择在策略层而非 PhysicsWorldManager 中实现，因为：

- PhysicsWorldManager 的 `characterVelocity` 仅包含垂直(Y)分量，水平移动由外部 movement 直接传入，没有持久化水平速度
- 策略层已有每300ms的采样循环，可以零成本获取位置差分
- 不需要修改物理层代码，降低变更风险

速度计算采用指数移动平均(EMA)平滑：`smoothVelocity = alpha * instantVelocity + (1-alpha) * prevSmoothVelocity`，alpha=0.4，兼顾响应速度和抗抖动。

**2. 方向加权评分**

评分公式：

```
score = (1 / (distance + EPSILON)) * (1 + DIRECTION_WEIGHT * max(0, dot(normalize(velocity), normalize(tileDirection))))
```

- `EPSILON = 0.1` 防除零
- `DIRECTION_WEIGHT = 2.0` 方向加权系数（移动正前方地块得分可提升至3倍）
- `tileDirection = tileCenter - characterWorldPosition` 即角色指向地块中心的方向
- 当角色静止时(速度 < 阈值)，退化为纯距离评分（与当前行为一致，向后兼容）

**3. AIMD 预加载窗口控制**

借鉴 TCP 拥塞控制的 AIMD（Additive Increase / Multiplicative Decrease）思想：

| 状态 | 动作 | 说明 |
| --- | --- | --- |
| 预加载成功 | `window = min(window + 1, MAX_WINDOW)` | 加性增：网络好时逐步扩大预加载数量 |
| 预加载失败/超时 | `window = max(floor(window / 2), MIN_WINDOW)` | 乘性减：网络恶化时快速收缩 |
| 初始值 | `window = INITIAL_WINDOW (2)` | 保守起步 |


参数配置：

- `MIN_WINDOW = 1` 最小窗口（至少预加载1个）
- `MAX_WINDOW = 8` 最大窗口上限
- `INITIAL_WINDOW = 2` 初始窗口
- 失败判定：fileLoaderManager.load 的 Promise reject（含超时、网络错误）

与现有 `fileLoaderManager` 的自适应并发控制的关系：

- FileLoaderManager 的 AIMD 控制的是"同时有多少个 HTTP 请求在飞"（网络层并发）
- 新增的 AIMD 控制的是"同时允许多少个地块处于预加载队列中"（应用层窗口）
- 两者正交互补：应用层窗口决定"想加载几个"，网络层并发决定"能同时下几个"

## 实现备注

### 性能考量

- 速度计算仅用2个 Vector3 差分+EMA，O(1)时间复杂度，每300ms一次开销可忽略
- 方向加权评分需要对所有模块计算 dot product，模块数通常 < 50，O(N)无瓶颈
- 没有引入新的定时器/RAF回调，完全复用现有300ms检查周期

### 向后兼容

- 角色静止时行为与优化前一致（纯距离排序）
- 窗口上限 MAX_WINDOW=8 涵盖旧的固定值5，网络好时表现只会更好
- 不修改 FileLoaderManager 的任何接口，仅在策略层控制调用次数

### 错误处理

- 预加载 Promise reject 时触发窗口收缩，不影响主场景加载逻辑
- 速度计算的第一帧因无历史数据返回零向量，退化为纯距离排序，无异常

## 架构设计

```mermaid
graph TD
    A[checkRegionsWithPosition 每300ms] --> B[VelocityTracker: 记录位置, 计算平滑速度]
    B --> C[计算预测位置: pos + velocity * predictionTime]
    C --> D[DirectionScorer: 对所有候选地块评分]
    D --> E[按评分降序排序]
    E --> F[AIMDWindowController: 获取当前窗口大小]
    F --> G[截取 top-N 个地块发起预加载]
    G --> H{预加载结果}
    H -->|成功| I[窗口 +1]
    H -->|失败/超时| J[窗口 /2]
    I --> K[下次 checkRegionsWithPosition]
    J --> K
```

## 目录结构

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/
├── region-replace-strategy.ts          # [MODIFY] 主策略文件：集成速度追踪、方向评分、AIMD窗口三个模块，修改 checkRegionsWithPosition 和 preloadNearestModules 方法
└── preload-scheduler.ts                # [NEW] 预加载调度器：封装 VelocityTracker（位置采样+EMA速度计算）、DirectionScorer（方向加权评分）、AIMDWindow（拥塞窗口状态机）三个内聚类，供 region-replace-strategy 调用
```

### 文件详细说明

**preload-scheduler.ts [NEW]**

- **VelocityTracker 类**: 负责每300ms采样角色世界坐标，通过位置差分计算瞬时速度，再用EMA平滑得到稳定的移动方向向量。对外暴露 `recordPosition(pos)` 和 `getSmoothedVelocity()` 方法。
- **DirectionScorer 类**: 给定角色位置、平滑速度、候选地块列表，按 `1/(dist+eps) * (1 + alpha * max(0, dot))` 公式计算每个地块的优先级得分并排序。对外暴露 `scoreModules(position, velocity, modules)` 方法。
- **AIMDWindow 类**: 维护预加载窗口大小的状态机。对外暴露 `getWindowSize()`、`onSuccess()`、`onFailure()` 三个方法。内部维护 currentWindow 和 MIN/MAX/INITIAL 三个参数。

**region-replace-strategy.ts [MODIFY]**

- 新增实例属性：`private preloadScheduler: PreloadScheduler`
- 修改 `checkRegionsWithPosition()`: 在获取角色世界坐标后调用 velocityTracker.recordPosition；用 directionScorer.scoreModules 替代原来的纯距离排序；用 aimdWindow.getWindowSize() 替代硬编码的 `.slice(0, 5)`
- 修改 `preloadNearestModules()`: 在 load Promise 的 then/catch 中调用 aimdWindow.onSuccess()/onFailure()

## 关键代码结构

```typescript
/** 速度追踪器：采样角色位置，EMA平滑计算移动速度向量 */
export class VelocityTracker {
  private lastPosition: THREE.Vector3 | null;
  private lastTimestamp: number;
  private smoothedVelocity: THREE.Vector3;
  private readonly emaAlpha: number;
  private readonly minSpeedThreshold: number;

  recordPosition(worldPosition: THREE.Vector3, timestamp: number): void;
  getSmoothedVelocity(): THREE.Vector3;
  isMoving(): boolean;
}

/** 方向加权评分器：结合距离和移动方向为地块评分 */
export class DirectionScorer {
  private readonly directionWeight: number;
  private readonly epsilon: number;

  scoreModules(
    characterPosition: THREE.Vector3,
    velocity: THREE.Vector3,
    modules: Array<{ moduleId: string; module: RegionModule; distance: number }>,
  ): Array<{ moduleId: string; module: RegionModule; distance: number; score: number }>;
}

/** AIMD 拥塞窗口：控制预加载地块数量的上限 */
export class AIMDWindow {
  private currentWindow: number;
  private readonly minWindow: number;
  private readonly maxWindow: number;

  getWindowSize(): number;
  onSuccess(): void;
  onFailure(): void;
  reset(): void;
}
```

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 在实现过程中如需确认 PhysicsWorldManager 或其他模块的具体接口签名，使用 code-explorer 进行精确代码定位
- Expected outcome: 获取准确的类型定义和方法签名，确保集成代码正确