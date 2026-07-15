# 变更文件清单 — 创造模式相机驱动场景动态加载

> 需求: 创造模式相机驱动场景动态加载 | 分支: `feat/sdk-creative-mode`

## 变更统计

- **新增文件**: 0 个
- **修改文件**: 5 个
- **总计**: 5 个文件
- **代码行数**: 约 80 行新增 + 30 行修改

## 修改文件（流水线内）

| 操作 | 文件路径 | 说明 | 阶段 |
|------|---------|------|------|
| MODIFY | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/region-replace-strategy.ts` | 新增 positionProvider 字段 + setPositionProvider 方法 + 修改 update()/checkRegionsWithPosition() 位置获取逻辑 | Phase 09 |
| MODIFY | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/gaussian-splat-strategy-manager.ts` | 新增 setPositionProvider() 透传方法 | Phase 09 |
| MODIFY | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/gaussian-splatting-manager.ts` | 新增 positionProvider 字段 + setPositionProvider 方法 + 修改 update()/detectCurrentModule()/updateBoundsHighlight() 位置获取 | Phase 09 |
| MODIFY | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | 创造模式分支: 调用 setPositionProvider + 改 setEnablePreloadNearest(true) | Phase 10 |

## 修改文件（用户手工验证期间修复）

| 操作 | 文件路径 | 说明 | 修复问题 |
|------|---------|------|---------|
| MODIFY | `strategies/region-replace-strategy.ts` | 新增 isPositionInModuleXZ() XZ 平面检测；checkRegionsWithPosition() 创造模式下使用 XZ 检测 | 相机升高/下降时场景不加载 |
| MODIFY | `gaussian-splatting-manager.ts` | 新增 isInsideModuleXZ()；updateBoundsHighlight()/detectCurrentModule() 创造模式下使用 XZ 检测 | 同上 |
| MODIFY | `creative/fly-camera-controller.ts` | keydown/keyup 改用 e.code 替代 e.key；新增 blur 事件清空输入；mousedown 加 preventDefault；mousemove 加 e.buttons 检测；阻尼归零阈值 | Shift+WASD+鼠标导致相机失控 |
| MODIFY | `scene-manager.ts` | initCreativeMode 中先 activate(true) 锁定 OrbitControlManager 再禁用 controls | 刷新后鼠标旋转产生位移 |

## 涉及模块

- viewer-sdk 高斯泼溅策略系统（strategies/）
- viewer-sdk 高斯泼溅管理器
- viewer-sdk 场景管理器
- viewer-sdk 创造模式飞行相机控制器

## 向后兼容性

- viewer 模式行为 100% 不变（不调用 setPositionProvider，默认回退到角色位置）
- 无新增依赖、无接口签名变更
