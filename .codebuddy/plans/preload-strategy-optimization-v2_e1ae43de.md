---
name: preload-strategy-optimization-v2
overview: 优化高斯泼溅地块预加载策略，新增四个核心能力：1) 基于角色移动方向/速度的预测加载 2) 方向加权优先级排序 3) 类TCP拥塞窗口的自适应预加载数量控制（AIMD策略）4) 基于物理碰撞体射线检测的地块可达性过滤
todos:
  - id: add-raycast-filter
    content: 在 physics-world-manager.ts 中新增 raycastWithFilter 和 getColliderParentId 方法，支持带过滤谓词的射线检测
    status: completed
  - id: create-preload-scheduler
    content: 创建 preload-scheduler.ts，实现 VelocityTracker、DirectionScorer、AIMDWindow、ReachabilityChecker 四个类
    status: completed
  - id: integrate-scheduler
    content: 修改 region-replace-strategy.ts，集成速度采样、可达性过滤、方向加权评分和 AIMD 窗口控制，替代原有的固定距离排序逻辑
    status: completed
    dependencies:
      - add-raycast-filter
      - create-preload-scheduler
  - id: add-dispose-cleanup
    content: 在 dispose 方法中清理预加载调度器状态，确保资源正确释放
    status: completed
    dependencies:
      - integrate-scheduler
---

## 产品概述

优化高斯泼溅地块预加载策略，从当前的纯距离排序固定数量预加载升级为智能预加载系统，提高用户在3D场景中移动时的加载体验流畅度，避免预加载不可达区域造成的带宽浪费。

## 核心功能

1. **移动方向预测加载** - 通过跟踪角色位置历史（每300ms采样），计算移动速度向量，预测未来1-2秒的位置，将预测位置纳入预加载决策
2. **方向加权优先级** - 对候选预加载地块按距离和移动方向综合评分排序，正在朝向的地块获得更高加载优先级
3. **类TCP拥塞窗口的自适应预加载窗口（AIMD）** - 预加载窗口初始值为2，每次预加载成功则线性增加窗口(+1，上限8)，一旦预加载失败/超时则乘法减少窗口(除以2，下限为1)
4. **基于碰撞体射线检测的地块可达性过滤** - 利用场景初始化时加载的碰撞体（GLB碰撞模型），从角色位置向目标地块中心发射射线，剔除被实体墙壁隔开的不可达地块

## 技术栈

- 语言: TypeScript
- 框架: Three.js（3D场景）+ Rapier（物理引擎射线检测）
- 模式: 策略模式（已有 GaussianSplatLoadStrategy 基类）
- 运行环境: 浏览器端

## 实现方案

### 整体策略

在现有 `RegionReplaceStrategy` 类中新增一个独立的预加载调度模块 `preload-scheduler.ts`，封装四个子模块：速度追踪器、方向加权评分器、AIMD 窗口控制器、可达性检测器。四者协同工作，在每300ms的 `checkRegionsWithPosition` 周期中完成"采样位置 -> 计算速度 -> 可达性过滤 -> 方向加权评分 -> 按窗口大小截取 -> 发起预加载"的完整链路。

### 关键技术决策

**1. 速度追踪（VelocityTracker）**

在 `checkRegionsWithPosition()` 每次调用时记录角色的世界坐标，通过最近2个采样点的差分计算瞬时速度，再用指数移动平均(EMA)平滑。

- EMA alpha=0.4，兼顾响应速度和抗抖动
- 角色静止时(速度 < 0.1m/s)，退化为纯距离评分（向后兼容）
- 不修改 PhysicsWorldManager 代码，完全在策略层实现

**2. 方向加权评分（DirectionScorer）**

评分公式：

```
score = (1 / (distance + EPSILON)) * (1 + DIRECTION_WEIGHT * max(0, dot(normalize(velocity), normalize(tileDirection))))
```

- EPSILON = 0.1 防除零
- DIRECTION_WEIGHT = 2.0 方向加权系数（移动正前方地块得分可提升至3倍）
- tileDirection = tileCenter - characterWorldPosition

**3. AIMD 预加载窗口控制（AIMDWindow）**

| 状态 | 动作 | 说明 |
| --- | --- | --- |
| 预加载成功 | window = min(window + 1, MAX_WINDOW) | 加性增 |
| 预加载失败/超时 | window = max(floor(window / 2), MIN_WINDOW) | 乘性减 |
| 初始值 | window = INITIAL_WINDOW (2) | 保守起步 |


参数：MIN_WINDOW=1, MAX_WINDOW=8, INITIAL_WINDOW=2

与 FileLoaderManager 的自适应并发控制正交互补：应用层窗口决定"想加载几个地块"，网络层并发决定"能同时下几个HTTP请求"。

**4. 可达性检测（ReachabilityChecker）**

利用场景初始化时已创建的碰撞体进行射线检测：

- 射线起点：角色世界坐标 + (0, 1, 0) 抬高1米，避免被地形起伏截断
- 射线方向：角色位置指向目标地块中心的水平方向（Y分量置零后归一化）
- 射线长度：角色到目标地块中心的水平距离
- 过滤逻辑：使用 Rapier `world.castRay` 的 `filterPredicate` 参数，排除空气墙(`region_replace-airwall`)、地面(`ground`)和角色碰撞体
- 缓存策略：可达性结果使用 `Map<string, boolean>` 缓存（键为 `${currentModuleId}_${targetModuleId}`），当角色进入新地块时清空缓存

关键实现细节：

```typescript
// PhysicsWorldManager.raycast 当前签名：
public raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance = 100)
// 底层调用：this.world.castRay(ray, maxDistance, true)

// 需要新增带过滤的射线检测方法：
public raycastWithFilter(
  origin: THREE.Vector3, 
  direction: THREE.Vector3, 
  maxDistance: number,
  filterPredicate: (collider: RAPIER.Collider) => boolean
)
```

### 实现备注

**性能考量**

- 速度计算：O(1)，每300ms一次，开销可忽略
- 方向评分：O(N)，N为模块数（通常<50），无瓶颈
- 可达性检测：Rapier单次castRay<0.1ms，但有缓存机制避免重复检测，仅在角色切换地块或首次评估时执行
- 无新增定时器/RAF，完全复用现有300ms周期

**向后兼容**

- 角色静止时行为与优化前一致（纯距离排序）
- 窗口上限 MAX_WINDOW=8 涵盖旧的固定值5
- 不修改 FileLoaderManager 任何接口
- 无碰撞体时（physicsWorldManager为null或world为null），可达性检测跳过，所有地块视为可达

**错误处理**

- 射线检测异常时降级为"视为可达"（不阻塞预加载）
- 预加载 Promise reject 触发窗口收缩，不影响主场景加载
- 速度计算首帧返回零向量，退化为纯距离排序

## 架构设计

```mermaid
graph TD
    A[checkRegionsWithPosition 每300ms] --> B[VelocityTracker: 记录位置, 计算EMA平滑速度]
    B --> C[ReachabilityChecker: 射线检测过滤不可达地块]
    C --> D[DirectionScorer: 对可达地块方向加权评分]
    D --> E[按评分降序排序]
    E --> F[AIMDWindow: 获取当前窗口大小N]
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
├── region-replace-strategy.ts          # [MODIFY] 主策略文件：集成预加载调度器，修改 checkRegionsWithPosition 和 preloadNearestModules
└── preload-scheduler.ts                # [NEW] 预加载调度器模块：封装 VelocityTracker、DirectionScorer、AIMDWindow、ReachabilityChecker 四个类

packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/
└── physics-world-manager.ts            # [MODIFY] 新增 raycastWithFilter 方法，支持自定义碰撞体过滤谓词
```

### 文件详细说明

**preload-scheduler.ts [NEW]**

- **VelocityTracker 类**: 每300ms采样角色世界坐标，位置差分计算瞬时速度，EMA(alpha=0.4)平滑。暴露 `recordPosition(pos, timestamp)` 和 `getSmoothedVelocity()` / `isMoving()` 方法。
- **DirectionScorer 类**: 给定角色位置、平滑速度、候选地块列表，按评分公式计算优先级得分并返回排序结果。暴露 `scoreModules(position, velocity, modules)` 方法。
- **AIMDWindow 类**: 维护预加载窗口大小的状态机。暴露 `getWindowSize()` / `onSuccess()` / `onFailure()` / `reset()` 方法。
- **ReachabilityChecker 类**: 接收 PhysicsWorldManager 引用，利用带过滤谓词的射线检测判断目标地块是否可达。内部维护缓存Map。暴露 `isReachable(characterPos, moduleCenter, currentModuleId, targetModuleId)` / `invalidateCache()` 方法。

**physics-world-manager.ts [MODIFY]**

- 新增公有方法 `raycastWithFilter(origin, direction, maxDistance, filterPredicate)`：在现有 `raycast` 基础上增加 Rapier `castRay` 的 filterPredicate 参数支持。
- 新增公有方法 `getColliderParentId(collider): string | null`：根据 collider 的 parentRigidBody handle 查找对应的碰撞体 ID，供 filterPredicate 使用。

**region-replace-strategy.ts [MODIFY]**

- 新增实例属性：导入并实例化 VelocityTracker、DirectionScorer、AIMDWindow、ReachabilityChecker
- 修改 `checkRegionsWithPosition()`：在获取角色世界坐标后调用 velocityTracker.recordPosition；用 reachabilityChecker 过滤候选地块；用 directionScorer.scoreModules 替代纯距离排序；用 aimdWindow.getWindowSize() 替代硬编码 `.slice(0, 5)`
- 修改 `preloadNearestModules()`：在 load Promise 的 then/catch 中调用 aimdWindow.onSuccess()/onFailure()
- 修改 `dispose()`：重置所有调度器状态

## 关键代码结构

```typescript
/** 速度追踪器 */
export class VelocityTracker {
  private lastPosition: THREE.Vector3 | null;
  private lastTimestamp: number;
  private smoothedVelocity: THREE.Vector3;
  private readonly emaAlpha: number;
  private readonly minSpeedThreshold: number;

  recordPosition(worldPosition: THREE.Vector3, timestamp: number): void;
  getSmoothedVelocity(): THREE.Vector3;
  isMoving(): boolean;
  reset(): void;
}

/** 方向加权评分器 */
export class DirectionScorer {
  private readonly directionWeight: number;
  private readonly epsilon: number;

  scoreModules(
    characterPosition: THREE.Vector3,
    velocity: THREE.Vector3,
    modules: Array<{ moduleId: string; module: RegionModule; distance: number }>,
  ): Array<{ moduleId: string; module: RegionModule; distance: number; score: number }>;
}

/** AIMD 拥塞窗口 */
export class AIMDWindow {
  private currentWindow: number;
  private readonly minWindow: number;
  private readonly maxWindow: number;
  private readonly initialWindow: number;

  getWindowSize(): number;
  onSuccess(): void;
  onFailure(): void;
  reset(): void;
}

/** 可达性检测器 */
export class ReachabilityChecker {
  private physicsWorldManager: PhysicsWorldManager | null;
  private cache: Map<string, boolean>;
  private readonly rayHeightOffset: number;

  isReachable(
    characterWorldPos: THREE.Vector3,
    moduleCenter: THREE.Vector3,
    currentModuleId: string,
    targetModuleId: string,
  ): boolean;
  invalidateCache(): void;
  setPhysicsWorldManager(pm: PhysicsWorldManager | null): void;
}
```

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 在实现过程中确认 PhysicsWorldManager 的 Rapier 类型定义、castRay 完整签名以及 collider/rigidBody 的关联关系
- Expected outcome: 获取准确的 Rapier API 签名和碰撞体查询方法，确保 raycastWithFilter 和 getColliderParentId 实现正确