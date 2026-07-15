# 任务拆分 — 创造模式相机驱动场景动态加载

## 架构任务（Phase 09）

| ID | 任务 | 文件 | 说明 |
|----|------|------|------|
| A1 | RegionReplaceStrategy 新增 positionProvider | `strategies/region-replace-strategy.ts` | 新增 `positionProvider` 字段 + `setPositionProvider()` 方法 + 修改 `checkRegionsWithPosition()` 位置获取逻辑 |
| A2 | GaussianSplatStrategyManager 透传 positionProvider | `strategies/gaussian-splat-strategy-manager.ts` | 新增 `setPositionProvider()` 透传方法 |
| A3 | GaussianSplattingManager 新增 positionProvider | `gaussian-splatting-manager.ts` | 新增 `positionProvider` 字段 + `setPositionProvider()` + 修改 `detectCurrentModule()` 和 `updateBoundsHighlight()` 的位置获取 |

## 业务任务（Phase 10）

| ID | 任务 | 文件 | 说明 | 依赖 |
|----|------|------|------|------|
| B1 | SceneManager 创造模式设置 positionProvider | `scene-manager.ts` | 在 loadScene() 创造模式分支中调用 `setPositionProvider(() => this.camera.position.clone())` + 设置 `setEnablePreloadNearest(true)` | A1-A3 |

## 任务依赖关系

```
A1 ─┐
A2 ─┼─→ B1
A3 ─┘
```

## 预估

- 架构任务: 3 个文件的接口扩展，约 30 行代码
- 业务任务: 1 个文件 2 行核心修改
- 总变更量: 约 40 行新增/修改代码，涉及 4 个文件
- 预计实现时间: 极短（改动量小、逻辑清晰）
