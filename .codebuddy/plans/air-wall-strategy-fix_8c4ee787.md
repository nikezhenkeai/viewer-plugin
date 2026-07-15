---
name: air-wall-strategy-fix
overview: 修改空气墙的创建/移除策略：目标地块已加载完成时移除空气墙，未加载完成时保留空气墙，确保用户回到已加载地块时能正常通行。
todos:
  - id: fix-airwall-removal
    content: 修改 region-replace-strategy.ts 第 836 行空气墙移除条件，去掉 firstModuleId 排除限制，使回到已加载地块时能正确移除空气墙
    status: completed
---

## 用户需求

修改空气墙的创建和移除策略，使其遵循以下规则：

## 核心特性

1. 用户从 A 地块进入 B 地块时，B 正在加载中，建立空气墙围住 B（防止用户走出边界）
2. 用户从 B 地块到 C 地块时，B 与 C 都还未加载好，不移除空气墙（保持围墙限制）
3. 用户从 B 地块回到 A 地块时，A 已经加载好，此时需要移除空气墙（允许用户自由行走）

## 规则总结

- 空气墙的移除条件：目标地块已加载好（数据已预加载完成），无论该地块是否为首场景
- 空气墙的保留条件：目标地块尚未加载好时，保持空气墙存在

## 技术栈

- TypeScript
- THREE.js（3D 渲染）
- Rapier（物理引擎，用于碰撞体/空气墙）

## 实现方案

修改 `region-replace-strategy.ts` 中空气墙移除条件，去掉 `targetModuleId !== this.firstModuleId` 的限制。

当前代码第 836 行：

```typescript
if (this.preloadedModuleIds.has(targetModuleId) && targetModuleId !== this.firstModuleId) {
  this.removeAirWalls([targetModuleId]);
}
```

问题分析：`targetModuleId !== this.firstModuleId` 这个条件会导致当用户从 B 回到 A（若 A 是首场景）时，即使 A 已经加载好，也不会移除空气墙。这与用户需求"回到已加载好的地块应移除空气墙"矛盾。

修改方案：去掉 `firstModuleId` 排除条件，只要目标地块已预加载完成就移除空气墙。

## 实现说明

### 流程分析

完整时序验证三个场景：

**场景 1：A 到 B（B 未加载好）**

- 第 792 行：`info && !info.isLoaded` 为 true，调用 `onEnterModule`
- 第 1350 行：`!this.preloadedModuleIds.has(moduleId)` 为 true（B 未预加载），创建 B 的空气墙
- 第 836 行：`preloadedModuleIds.has(B)` 为 false，不移除空气墙
- 结果：空气墙保留，正确

**场景 2：B 到 C（B 和 C 都未加载好）**

- `onEnterModule(C)` 被调用 → 创建 C 的新空气墙
- `createAirWallsForCurrentScenes([C])` 末尾第 1571 行调用 `removeAirWalls([C])` → 移除 B 的旧墙，保留 C 的新墙
- 第 836 行：`preloadedModuleIds.has(C)` 为 false，不会移除 C 的墙
- 结果：用户被 C 的空气墙围住，正确

**场景 3：B 到 A（A 已加载好）**

- A 在 `preloadedModuleIds` 中（之前加载过就会被加入）
- 第 792 行：`info.isLoaded` 为 false（被 `onLeaveModule` 重置了），所以会调用 `onEnterModule(A)`
- 第 1350 行：`!this.preloadedModuleIds.has(A)` 为 false（A 已预加载），跳过空气墙创建
- 第 836 行：`preloadedModuleIds.has(A)` 为 true → 移除空气墙
- 修改前：因为 `targetModuleId !== this.firstModuleId` 可能为 false（A 是首场景），导致不移除
- 修改后：去掉此限制，直接移除空气墙
- 结果：空气墙被移除，正确

### 执行要点

- 仅修改一行条件判断，去掉 `&& targetModuleId !== this.firstModuleId`
- 不影响空气墙的创建逻辑（创建条件保持不变）
- 不影响 `createAirWallsForCurrentScenes` 内部的新旧墙替换逻辑
- 首场景进入时仍然会创建空气墙（第 1352~1353 行逻辑不变）

## 架构设计

本次修改仅涉及一个条件判断的调整，不改变系统架构。

## 目录结构

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/
└── region-replace-strategy.ts  # [MODIFY] 修改空气墙移除条件，去掉 firstModuleId 排除限制
```

## Agent Extensions

### SubAgent

- **code-explorer**
- 用途：验证修改点的上下游依赖，确认 firstModuleId 在其他位置没有与空气墙相关的联动逻辑
- 预期结果：确认修改范围仅限第 836 行条件判断