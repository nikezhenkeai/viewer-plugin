---
name: fix-reachability-raycast-coordinate-space
overview: 修复可达性射线检测的坐标空间不一致问题：射线使用真实世界坐标，但物理碰撞体在渲染坐标系中（差了 worldOffset），导致射线打不中墙壁，所有地块被错误判定为可达。
todos:
  - id: fix-reachability-coords
    content: 修复可达性检测坐标空间：在调用 isReachable 前将 worldPosition 和 moduleCenter 转换为渲染坐标系（减去 worldOffset）
    status: completed
  - id: add-debug-log
    content: 在可达性过滤处添加调试日志，输出坐标转换前后值和命中结果，便于验证修复效果
    status: completed
    dependencies:
      - fix-reachability-coords
---

## 用户需求

修复预加载可达性检测在 World Origin Rebase 场景下失效的 Bug：当启用世界原点重置后，射线检测使用的坐标（真实世界坐标）与物理碰撞体所在的坐标系（渲染坐标系，已经过 offsetAllBodies 偏移）不一致，导致射线完全打不中实体墙壁，所有地块都被错误判定为"可达"。

## 产品概述

角色在地块 rome_Nav19_500k 时，预加载候选列表中出现了被实体墙壁隔开的不可达地块 rome_Nav47_500k。原因是可达性射线检测的坐标空间与物理世界不匹配。修复后射线检测应在正确的坐标空间（渲染坐标系）工作，正确拦截被墙壁隔开的地块。

## 核心功能

- 修复可达性射线检测坐标空间不匹配问题
- 当启用 World Origin Rebase 时，将传入 ReachabilityChecker 的坐标从真实世界坐标转换为渲染坐标（减去 worldOffset）
- 未启用 Rebase 时保持原有行为（坐标一致，无需转换）

## 技术栈

- TypeScript + THREE.js + Rapier 物理引擎
- 现有预加载调度器架构

## 实现方案

### 问题根因

在 `region-replace-strategy.ts` 的可达性过滤中：

1. `worldPosition` = `characterPosition + worldOffset`（真实世界坐标）
2. `moduleCenter` = `module.transform.position`（原始世界坐标，等同于真实世界坐标）
3. 物理碰撞体经过 `physicsWorldManager.offsetAllBodies(deltaOffset)` 后位于**渲染坐标系**（= 真实世界坐标 - worldOffset）

射线 origin 和 direction 在真实世界坐标系中计算，但 Rapier 物理世界中的碰撞体已被偏移到渲染坐标系，坐标差了一个 `worldOffset`，射线打不中任何碰撞体。

### 修复策略

在调用 `reachabilityChecker.isReachable` 之前，将 `worldPosition` 和 `moduleCenter` 转换为渲染坐标系（减去 `worldOffset`）。这是最小改动方案，只修改调用点而不改变 `ReachabilityChecker` 的接口。

**方案选择理由**：

- 方案 A（修改调用点）：只需在 `region-replace-strategy.ts` 第 722-724 行做坐标转换，改动最小，不影响 ReachabilityChecker 的通用性。
- 方案 B（ReachabilityChecker 接收 worldOffset）：需要修改接口签名，增加耦合。

选择**方案 A**，因为坐标系转换是调用方的职责，ReachabilityChecker 只需要保证传入的坐标和物理世界在同一坐标空间即可。

### 关键点

- 只有 `enableWorldRebase = true` 时才存在坐标偏移，需要做条件判断
- 射线方向（direction）只取 XZ 分量做减法，由于 worldOffset 对两端同时减去相同值，方向向量不变——但 origin 必须转换，否则射线起点在错误位置
- 缓存 key 不需要改动（仍按 moduleId 对缓存）

### 性能考量

- 坐标转换只是 `Vector3.sub()` 操作，性能无感知
- 不影响缓存机制

## 实现备注

- 射线方向实际不受影响（`moduleCenter - characterWorldPos` 的差值不变），但 origin 位置错误会导致射线从错误位置出发，遇不到碰撞体
- 修复后还需要在有 rebase 的场景中验证射线确实能命中实体墙壁
- 增加日志辅助验证坐标转换正确性（可选）

## 目录结构

```
packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/
└── region-replace-strategy.ts    # [MODIFY] checkRegionsWithPosition 方法（第 721-725 行）：
                                  #   在调用 isReachable 前，将 worldPosition 和 moduleCenter
                                  #   转换为渲染坐标系（减去 worldOffset），确保与物理碰撞体坐标空间一致
```

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 若需进一步确认 offsetAllBodies 的偏移方向或 characterPosition 的坐标系
- Expected outcome: 确认坐标转换方向正确（真实世界坐标 - worldOffset = 渲染坐标）