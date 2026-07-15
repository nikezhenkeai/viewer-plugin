---
name: target-tile-load-strategy
overview: 改造 region-replace-strategy 的当前地块加载流程：已加载地块直接切换显隐+卸载旧场景；未加载地块异步进入"目标加载队列"（容量=1，最高优先级），加载期间用户视野保留旧场景；用户进入新未加载地块时抢占取消正在加载的目标，已加载的不取消而是继续后台完成。
todos:
  - id: add-task-state
    content: 在 RegionReplaceStrategy 新增 targetLoadTask 字段与 isCheckRunning，重命名原 isLoading 语义
    status: completed
  - id: impl-switch-loaded
    content: 实现 switchToLoadedModule 方法：dispose 旧 viewer + abortBatch 旧 url + 更新 currentModuleIds + invalidateCache
    status: completed
    dependencies:
      - add-task-state
  - id: impl-target-load
    content: 实现 startTargetLoad 与 abortTargetLoad：异步后台加载、抢占取消、半成品 viewer 清理、与预加载 promise 复用
    status: completed
    dependencies:
      - add-task-state
  - id: rewrite-check-flow
    content: 改写 checkRegionsWithPosition 决策段为新状态机：已加载秒切 / 未加载入队 / 同地块跳过 / 异目标抢占；保留首场景同步路径
    status: completed
    dependencies:
      - impl-switch-loaded
      - impl-target-load
  - id: harden-on-enter
    content: 改造 onEnterModule 的 onProgress(Done) 回调：用户位置二次校验、Rebase 前二次校验、按 targetLoadTask 一致性决定是否切换显示
    status: completed
    dependencies:
      - rewrite-check-flow
  - id: dispose-and-verify
    content: dispose 中追加 abortTargetLoad 清理；本地 ESLint 自检（先 --fix 再 --max-warnings=0）；按验收标准 6 个场景手动回归
    status: completed
    dependencies:
      - harden-on-enter
---

## 产品概述

重构 `RegionReplaceStrategy` 中的"目标地块"加载与切换策略，让用户在地块间移动时获得更流畅的视觉与操控体验：已加载地块秒切，未加载地块后台异步加载（不阻塞当前可见画面），并支持加载任务的实时抢占与取消。

## 核心特性

- **已加载即秒切**：用户进入已加载地块时，立即切换显示并 dispose 旧场景的 viewer（释放显存）。
- **未加载异步后台加载**：用户进入未加载地块时，旧场景继续可见，新地块加入"目标加载队列"（容量=1，最高优先级）。
- **抢占式队列**：再次进入另一未加载地块 → abort 旧任务（沿用 `fileLoaderManager.abortBatch`），重新加载新目标；进入已加载地块 → 旧加载任务**不取消**（继续后台完成）。
- **加载完成时机判定**：后台加载完成时若用户仍在该目标地块上 → 切换显示并 dispose 旧场景；否则仅标记 `isLoaded=true`，不切换。
- **保持兼容**：首场景兜底、`firstModuleUsedRad`、手动加载模式（`autoLoadEnabled=false`）、World Origin Rebase、空气墙 `updateAirWalls`、预加载 `preloadNearestModules` 与可达性评分等既有机制完全保留。

## 技术栈

- 沿用 TypeScript / Three.js / `@tencent/spark` / 现有 `RegionReplaceStrategy` 架构。
- 复用 `fileLoaderManager.abortBatch(urls)` 做下载取消；复用 `onEnterModule` / `onLeaveModule` / `viewers` Map / `moduleInfos` 等既有组件。
- 不引入第三方依赖。

## 实现思路

将原"`await onEnterModule` 串行阻塞 + 加载完才卸载旧场景"的耦合流程，拆分为两条独立通道：

1. **显示通道（同步）**：`switchToLoadedModule(targetId)` —— 仅在目标已加载时调用，dispose 旧 viewer + 更新 `currentModuleIds`，开销 O(1)。
2. **加载通道（异步、单任务）**：`targetLoadTask` 持有当前唯一的后台加载任务（`{ moduleId, promise, aborted }`）。新目标到达时按状态机判定（已加载 / 已在加载该地块 / 加载其他地块 / 空闲）执行抢占或入队。

主调度入口仍是 `checkRegionsWithPosition`（每 300ms 触发），原 `isLoading` 被语义拆分为：

- `isCheckRunning`：`checkRegionsWithPosition` 重入保护（同步段）。
- `targetLoadTask`：异步加载任务句柄（不阻塞 check 主循环）。

每次 check 在确定 `targetModuleId` 后：

- 若 `viewers.has(target)` 且 `info.isLoaded` → 立即 `switchToLoadedModule(target)`（不取消正在进行的 targetLoadTask，让它在后台跑完）。
- 若未加载 → 比较 `targetLoadTask?.moduleId`：相等则跳过；不等则 `abortTargetLoad()` + `startTargetLoad(target)`。

后台加载 `startTargetLoad` 通过闭包内的 `aborted` 标志 + `fileLoaderManager.abortBatch` 双重保险中止；完成回调里再次校验"用户当前所在地块是否仍是 moduleId"，决定是否触发 `switchToLoadedModule`。

## 关键技术决策

| 决策 | 选择 | 权衡 |
| --- | --- | --- |
| 旧场景处理 | **立即 dispose** | 用户确认；省显存，代价是来回切换重新加载 |
| 加载期间显示 | **保留旧场景**（不切空场景） | 视觉无空窗，符合用户体感预期 |
| 加载队列容量 | **1（抢占）** | 移动端显存敏感 + 简化状态机；多任务并发收益不显著 |
| abort 数据 | **完全丢弃** | 沿用 `abortBatch` 现有行为，避免扩展 fileLoader 缓存层 |
| 首场景路径 | **保持原 await 阻塞** | 首场景无旧场景可保留，且涉及 `onFirstSceneProgress` 进度回调，强行异步化收益小 |
| 抢占触发条件 | 仅"目标 `targetLoadTask.moduleId !== newTarget` 且 newTarget 未加载" | 进入已加载地块不取消旧任务，让其后台完成（避免反复重传） |


## 实现注意事项

- **Race 防御**：`startTargetLoad` 完成回调里必须二次校验当前 `targetModuleId`（用户实时位置），不能直接依据闭包变量切换显示，防止"加载过程中用户已离开 → 加载完瞬间错切回去"。
- **isFirstScene 兼容**：`currentModuleIds.size === 0` 时仍走原 `await onEnterModule` 路径（同步），保留 `onFirstSceneProgress`、首场景空气墙、`firstModuleUsedRad` 等逻辑。
- **预加载冲突避免**：`startTargetLoad` 启动前检查 `preloadingPromises.has(moduleId)`：若已在预加载中，复用其 promise（等其完成后判定是否仍需切换显示），不重新发起请求；同时清理预加载相关簿记（`prepareToPreloadedModuleIds`）。
- **abort 与可达性缓存**：`abortTargetLoad` 仅 `abortBatch(module.url)` + 标记 aborted，不调用 `reachabilityChecker.invalidateCache()`（角色未真正切地块）。
- **viewer 半成品清理**：被 abort 的目标地块若已 createViewer 但未 addScene 完成 → 在 catch/aborted 分支调用 `viewer.dispose()` + `viewers.delete(id)` + 重置 `info.isLoaded=false`，避免内存泄漏。
- **World Origin Rebase 时机**：原在 `onEnterModule` 的 `onProgress(Done)` 回调中触发；改造后 `onEnterModule` 仍由 `startTargetLoad` 调用，rebase 仍在加载完成时触发；但 rebase 期间若用户已离开该地块，rebase 仍会执行（会偏移所有刚体到该地块为中心）—— 需在 rebase 前再次校验"该地块是否将成为当前显示地块"，避免无效偏移。
- **日志**：复用现有 `console.log` 模式，关键状态切换打印 tag（`🎯 startTargetLoad` / `🛑 abortTargetLoad` / `⚡ switchToLoadedModule` / `✅ targetLoad done`），不引入新日志框架。
- **影响半径控制**：所有改造集中在 `region-replace-strategy.ts` 单文件内，不改其他文件签名；保持 `manualLoadModule` / `manualUnloadModule` / `getCurrentModuleIds` 等公开 API 行为不变。

## 架构设计

```mermaid
flowchart TD
    A[checkRegionsWithPosition 每300ms] --> B{计算 targetModuleId}
    B -->|null + 首场景| Z[onFirstSceneProgress 兜底]
    B -->|isFirstScene=true| C[同步 await onEnterModule 首场景]
    B -->|非首场景| D{target 是否已加载?}
    D -->|是| E[switchToLoadedModule]
    E --> F[dispose 旧viewer + abortBatch 旧url + currentModuleIds=新]
    E --> G{targetLoadTask 在跑?}
    G -->|moduleId == target| H[task 已无意义, 标记完成不切换]
    G -->|moduleId != target| I[保留 task 后台继续]
    D -->|否| J{targetLoadTask 状态}
    J -->|null| K[startTargetLoad target]
    J -->|moduleId == target| L[skip, 等待原任务完成]
    J -->|moduleId != target| M[abortTargetLoad + startTargetLoad target]
    K --> N[后台 onEnterModule]
    M --> N
    N --> O[onProgress Done]
    O --> P{用户仍在target?}
    P -->|是| E
    P -->|否| Q[仅标记 isLoaded=true 不切换]
```

## 目录结构

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/
└── region-replace-strategy.ts   # [MODIFY] 主改造文件
```

### 文件改动详情

- **`region-replace-strategy.ts`** [MODIFY]
- **职责**：区域替换加载策略主类，本次改造调度逻辑。
- **新增字段**：
    - `targetLoadTask: { moduleId: string; promise: Promise<void>; aborted: boolean } | null`
    - `isCheckRunning: boolean`（替代原 `isLoading` 语义，仅作 check 重入保护）
- **新增方法**：
    - `private startTargetLoad(moduleId: string, module: RegionModule): void` —— 启动后台异步加载，不 await
    - `private abortTargetLoad(): void` —— abort 当前任务（abortBatch + dispose 半成品 viewer + 清理 task）
    - `private switchToLoadedModule(targetModuleId: string): void` —— 同步切换显示（dispose 旧 viewer + abortBatch 旧 url + 更新 currentModuleIds + invalidateCache）
- **改写方法**：
    - `checkRegionsWithPosition()` 第 644-865 行的"加载/卸载"决策段（约 781-848 行）：按新状态机分流到 `switchToLoadedModule` / `startTargetLoad` / `abortTargetLoad`
    - `onEnterModule()` 内部 `onProgress(Done)` 回调：增加"用户当前位置二次校验"逻辑，根据 `targetLoadTask` 一致性决定是否触发显示切换；World Origin Rebase 触发前同样二次校验
- **保持不变**：
    - `loadRegionReplaceConfig` / `pickModuleUrl` / `pickSparkOptionForScene` / `createViewer` / `initializeModuleInfos`
    - `updateAirWalls` / `findUserModule` / `hasUnloadedAdjacentModule`（空气墙独立通道）
    - `preloadNearestModules` / `velocityTracker` / `directionScorer` / `aimdWindow` / `reachabilityChecker`（预加载独立通道）
    - `manualLoadModule` / `manualUnloadModule` / `onEnterModuleRebaseOnly` / `performWorldOriginRebase`
    - `dispose` 方法新增 `abortTargetLoad()` 调用确保清理

## 关键代码结构

仅列出新增任务句柄类型与三个核心私有方法的签名，作为状态机契约：

```typescript
// 后台加载任务句柄（同时刻最多 1 个）
interface TargetLoadTask {
  moduleId: string;          // 正在加载的目标地块
  promise: Promise<void>;    // 加载 promise（finally 中清理 task）
  aborted: boolean;          // 是否已被抢占取消
}

// 同步切换显示到一个已加载的地块
private switchToLoadedModule(targetModuleId: string): void;

// 启动后台异步加载（不 await，写入 targetLoadTask）
private startTargetLoad(moduleId: string, module: RegionModule): void;

// 抢占式取消当前后台任务（abortBatch + 半成品 viewer 清理）
private abortTargetLoad(): void;
```