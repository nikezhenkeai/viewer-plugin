---
req_id: 20260422-creative-camera-scene-loading
title: 创造模式相机驱动场景动态加载
created_at: 2026-04-22T15:45:00+08:00
completed_at: 2026-04-22T16:48:00+08:00
keywords:
  - 创造模式
  - creative-mode
  - 相机移动
  - 场景加载
  - RegionReplace
  - 高斯泼溅
  - 动态加载
  - FlyCamera
  - positionProvider
  - XZ平面检测
  - e.code
  - OrbitControlManager
agents_involved:
  - init-agent
  - design-agent
  - implement-agent
  - test-agent
  - archive-agent
phases_completed: 12/15
total_duration: 1h 03min
retries: 0
corrections: 3
defects_found: 3
defects_closed: 3
post_test_fixes: 3
search_budget_used: 8/100
risks_total: 2
risks_accuracy: 0/2 (0%)
teams_used: false
memory_entries_added: 3
iterates_from: 20260422-创造模式
---

# 归档摘要 — 20260422-creative-camera-scene-loading

## 1. 需求概述

为创造模式（Creative Mode）新增相机驱动的场景动态加载。创造模式没有人物角色，现有的高斯泼溅区域加载策略（RegionReplace）以人物位置为触发源，导致相机移动时场景不加载。

**核心改动**: 引入"位置提供者"抽象（`PositionProvider = () => THREE.Vector3`），将触发源从硬编码的角色位置扩展为可切换的位置函数。

**核心验收**:
- 创造模式下相机移动触发场景加载/卸载
- 浏览模式零回归
- 相机在任意 Y 高度仍能触发加载（XZ 平面检测）

## 2. 关键决策

- **决策 1: 位置提供者函数而非直接传 camera 引用** — 解耦策略层与 Three.js Camera 类型，便于未来扩展
- **决策 2: 创造模式也开启 preloadNearest** — 相机飞行速度可能比人物更快，预加载更重要
- **决策 3: XZ 平面检测（创造模式专用）** — 自由飞行相机不受模块 Y 范围限制
- **决策 4: e.code 替代 e.key** — 物理键位不受 Shift/CapsLock 影响，避免组合键大小写不一致
- **决策 5: OrbitControlManager.activate(true) 锁定** — 阻止 mousedown 事件重新激活 OrbitControls

## 3. 实现统计

### 变更文件数: 5

**修改文件（5）**:
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/region-replace-strategy.ts` — positionProvider + XZ 检测
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/gaussian-splat-strategy-manager.ts` — 透传 setPositionProvider
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/gaussian-splatting-manager.ts` — positionProvider + XZ 检测
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` — 创造模式设置 + OrbitControlManager 锁定
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/fly-camera-controller.ts` — e.code + blur + 阻尼归零

**涉及模块**: viewer-sdk 策略系统、高斯管理器、场景管理器、飞行相机控制器

## 4. 质量回顾

- **测试结论**: ACCEPT
- **编译验证**: ✅ 无新增编译错误
- **流水线内缺陷**: 0
- **流水线外修复（手工验证阶段）**: 3 项

## 5. 风险回顾

### 5.1 预测的风险
| ID | 描述 | 实际表现 |
|----|------|---------|
| RISK-DA001 | camera.position.clone() 性能 | 未发生，300ms 节流下开销可忽略 |
| RISK-DA002 | 初始相机位置与 startPoint 兜底交互 | 未发生，setupInitialCamera 已设置正确位置 |

### 5.2 未预测但实际爆发的问题 ★ 飞轮盲区

| 实际问题 | 对应维度 | 为何未被扫描到 |
|---------|---------|--------------|
| Y 轴超范围不加载 | design-completeness-gap | 设计只考虑了 XZ 平面移动，未考虑自由飞行相机的 Y 轴自由度 |
| e.key 大小写残留 | existing-api-contract | FlyCamera 是上一个需求实现的，本次需求未重新审查其输入处理 |
| OrbitControlManager 重新激活 | existing-system-interference | 与 EV-002 相同盲区 — 全局事件监听干扰模式分流 |

### 5.3 风险预测准确率: **0/2 + 3 个盲区**

## 6. 踩坑经验

| # | 踩坑 | 现象 | 解决 | 普遍性 |
|---|------|------|------|-------|
| 1 | 3D AABB 检测含 Y 轴 | 相机升高/下降后场景不加载 | 创造模式使用 XZ 平面检测 | **中** — 所有自由相机场景 |
| 2 | `e.key` 受修饰键影响 | Shift+W 的 keydown 是 `W`，松 Shift 后 keyup 是 `w`，状态残留 | 改用 `e.code`（物理键位） | **高** — 所有键盘输入组合键 |
| 3 | OrbitControlManager.handleMouseDown 全局生效 | 刷新后鼠标旋转产生位移 | initCreativeMode 中先 activate(true) 锁定再禁用 | **高** — 所有模式分流 |

## 7. 进化成果

### 7.1 新增记忆条目: 3 条

| ID | 类型 | 摘要 |
|----|------|------|
| EV-005 | user-correction | 自由相机场景的区域检测应使用 XZ 平面（忽略 Y 轴） |
| EV-006 | user-correction | 键盘输入必须用 e.code 而非 e.key，避免 Shift 组合键大小写不一致 |
| EV-007 | user-correction | 模式分流必须检查全局事件管理器的 handler 是否会重新激活被禁用的子系统 |

### 7.2 与现有经验的关系

- **EV-007 是 EV-002 的具象化延续**: EV-002 指出"模式分流必须覆盖每帧循环和全局监听"，EV-007 进一步明确"全局事件管理器的 mousedown handler 也属于全局监听范畴"
- **EV-006 是全新经验**: `e.key` vs `e.code` 是浏览器键盘 API 的经典坑，首次在本项目中遇到
