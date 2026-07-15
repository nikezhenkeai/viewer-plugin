# 技术设计 — 创造模式相机驱动场景动态加载

## 1. 需求摘要

创造模式下无人物角色，相机移动时高斯泼溅场景不会动态加载。需将场景加载触发源从"仅人物位置"扩展为"人物位置 或 相机位置"，使创造模式下也能触发区域加载/卸载。

## 2. 现有代码分析

### 2.1 位置传递链路（拉模式）

当前位置信息的获取是"拉模式" — 策略内部主动调用 `physicsWorldManager.getCharacterPosition()` 获取角色位置：

```
SceneManager.animate()
  └─ GaussianSplattingManager.update()
      ├─ GaussianSplatStrategyManager.update()
      │     └─ RegionReplaceStrategy.update()           (300ms 节流)
      │           └─ checkRegionsWithPosition()
      │                 └─ physicsWorldManager.getCharacterPosition()  ← 拉取角色位置
      ├─ detectCurrentModule()
      │     └─ physicsWorldManager.getCharacterPosition()
      └─ updateBoundsHighlight()
            └─ physicsWorldManager.getCharacterPosition()
```

### 2.2 关键代码位置

| 模块 | 文件 | 关键方法/行号 |
|------|------|-------------|
| RegionReplaceStrategy | `strategies/region-replace-strategy.ts` | `checkRegionsWithPosition()` L441: 调用 `physicsWorldManager.getCharacterPosition()` |
| RegionReplaceStrategy | 同上 | `update()` L238: 300ms 节流入口 |
| GaussianSplattingManager | `gaussian-splatting-manager.ts` | `detectCurrentModule()` L688: 调用 `getCharacterPosition()` |
| GaussianSplattingManager | 同上 | `updateBoundsHighlight()` L924: 调用 `getCharacterPosition()` |
| PhysicsWorldManager | `physics-world-manager.ts` | `getCharacterPosition()` L416: 返回角色刚体位置 |
| SceneManager | `scene-manager.ts` | `loadScene()` L1822: 创造模式设置 `setEnablePreloadNearest(false)` |

### 2.3 创造模式现状

- `loadScene()` 中创造模式设置 `setEnablePreloadNearest(false)`
- 创造模式不创建角色刚体，`getCharacterPosition()` 返回 `(0,0,0)`
- `gaussianSplattingManager.update()` 在创造模式 animate 循环中**已被调用**（L242），但因为位置始终是 `(0,0,0)` 所以不会触发区域切换

### 2.4 SingleSceneStrategy 不受影响

`SingleSceneStrategy.update()` 是空方法，不参与动态加载，本次改动对其无影响。

## 3. 技术方案

### 3.1 整体方案

采用 **位置提供者抽象** 方案 — 在 `RegionReplaceStrategy` 和 `GaussianSplattingManager` 中，将"获取位置"的来源从硬编码的 `physicsWorldManager.getCharacterPosition()` 改为可切换的位置提供者：

```
位置提供者 = () => THREE.Vector3

viewer 模式: () => physicsWorldManager.getCharacterPosition()
creative 模式: () => camera.position.clone()
```

**设计原则**：
- **最小侵入**: 不改变 `PhysicsWorldManager` 的接口，不改变 `RegionReplaceStrategy` 的核心检测逻辑
- **统一抽象**: 通过位置提供者函数统一 3 个消费点的位置来源
- **向后兼容**: 默认行为不变，只有明确传入相机位置提供者时才切换

### 3.2 接口设计

#### 3.2.1 位置提供者类型

```typescript
// 位置提供者函数类型
type PositionProvider = () => THREE.Vector3;
```

#### 3.2.2 GaussianSplattingManager 扩展

```typescript
// gaussian-splatting-manager.ts
class GaussianSplattingManager {
  private positionProvider: PositionProvider | null = null;

  /** 设置位置提供者（覆盖默认的 physicsWorldManager.getCharacterPosition） */
  setPositionProvider(provider: PositionProvider): void;

  /** 获取当前位置（内部统一使用此方法） */
  private getCurrentPosition(): THREE.Vector3;
}
```

#### 3.2.3 RegionReplaceStrategy 扩展

```typescript
// region-replace-strategy.ts
class RegionReplaceStrategy {
  private positionProvider: PositionProvider | null = null;

  /** 设置位置提供者 */
  setPositionProvider(provider: PositionProvider): void;
}
```

### 3.3 核心逻辑

#### 3.3.1 位置获取统一化

在 `RegionReplaceStrategy.checkRegionsWithPosition()` 中：

```typescript
// 修改前:
let characterPosition = this.physicsWorldManager.getCharacterPosition();

// 修改后:
let characterPosition = this.positionProvider
  ? this.positionProvider()
  : this.physicsWorldManager.getCharacterPosition();
```

在 `GaussianSplattingManager.detectCurrentModule()` 和 `updateBoundsHighlight()` 中同理。

#### 3.3.2 SceneManager 创造模式初始化

在 `SceneManager.loadScene()` 的创造模式分支中：

```typescript
} else if (this.mode === 'creative') {
  // 设置相机位置作为场景加载触发源
  this.gaussianSplattingManager?.setPositionProvider(() => this.camera.position.clone());
  // 开启预加载（创造模式也需要基于相机位置的区域加载）
  this.gaussianSplattingManager?.setEnablePreloadNearest(true);
  this.initCreativeMode();
}
```

#### 3.3.3 传递链路

```
GaussianSplattingManager.setPositionProvider(provider)
  ├─ 自身保存 provider（供 detectCurrentModule / updateBoundsHighlight 使用）
  └─ strategyManager.setPositionProvider(provider)
        └─ RegionReplaceStrategy.setPositionProvider(provider)
              → checkRegionsWithPosition() 中优先使用 provider
```

### 3.4 动画循环无需修改

`SceneManager.animate()` 中，创造模式已调用 `this.gaussianSplattingManager?.update()`，无需修改。改变的仅是 `update()` 内部获取位置的来源。

## 4. 影响评估

### 4.1 变更文件清单

| 文件 | 变更类型 | 说明 |
|------|---------|------|
| `scene-manager.ts` | **修改** | 创造模式分支: 设置 positionProvider + 开启 preloadNearest |
| `gaussian-splatting-manager.ts` | **修改** | 新增 positionProvider 字段 + setPositionProvider 方法 + getCurrentPosition 内部方法 |
| `strategies/gaussian-splat-strategy-manager.ts` | **修改** | 新增 setPositionProvider 透传方法 |
| `strategies/region-replace-strategy.ts` | **修改** | 新增 positionProvider 字段 + setPositionProvider 方法 + checkRegionsWithPosition 修改位置获取 |

### 4.2 向后兼容性

- `positionProvider` 默认为 `null`，此时行为回退到 `physicsWorldManager.getCharacterPosition()`
- viewer 模式不调用 `setPositionProvider()`，行为 100% 不变
- 无新增依赖、无接口签名变更

## 5. 技术决策记录 (ADR)

### ADR-001: 位置提供者函数 vs 直接传 camera 引用

**决策**: 使用 `() => THREE.Vector3` 函数而非直接传入 `camera` 对象

**理由**:
1. 解耦 — 策略层不需要知道 THREE.Camera 类型
2. 灵活 — 未来可扩展为任意位置源（如 VR 控制器位置）
3. 一致 — 所有消费点统一使用同一个获取接口

### ADR-002: 创造模式也开启 preloadNearest

**决策**: 创造模式设置 `setEnablePreloadNearest(true)`

**理由**:
1. 相机可自由飞行，移动速度可能比人物更快，预加载更重要
2. 预加载逻辑已有 300ms 节流 + 最近 5 个模块限制，性能可控
3. 复用完全一致的加载逻辑，不需要为创造模式做特殊处理

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | integration | low | possible | 创造模式下 `camera.position.clone()` 每 300ms 调用一次，频繁克隆 Vector3 | accept | 300ms 节流已存在，Vector3 克隆开销极小（3 个 float 拷贝），无需优化 | accepted |
| RISK-DA002 | integration | low | unlikely | 创造模式初始相机位置在 (0,0,0) 附近时，与 `startPoint` 兜底逻辑的交互 | mitigate | `positionProvider` 返回的是实际相机位置而非 (0,0,0)，初始相机位置由 `setupInitialCamera()` 设置，不会触发 startPoint 兜底 | open |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |  🔴🔴   |   🔴     |   🟡
medium  |  🔴     |   🟡     |   🟢
low     |  🟡     |   🟢     |   🟢

当前分布:
  🟢 = RISK-DA001 (low/possible), RISK-DA002 (low/unlikely)
  
无 🔴/🟡 级风险
```

### 6.3 已缓解的风险

所有风险均为 low 级别，无需用户决策。

## 7. 经验记忆参考

### 命中的记忆条目

| ID | 来源 | 摘要 | 对设计的影响 |
|----|------|------|------------|
| INIT-003 | flywheel-memory | 高斯泼溅策略模式: SingleScene / RegionReplace | 确认只需修改 RegionReplaceStrategy，SingleScene 不受影响 |
| EV-002 | evolve | 模式分流必须覆盖每帧循环 | 确认 animate() 中创造模式已调用 gaussianSplattingManager.update()，无需额外修改 |
| EV-001 | evolve | sdk.init() 后必须调用 sdk.animate() | 创造模式已正确调用，无影响 |
| EV-003 | evolve | 自定义相机需显式 lookAt | camera.position 在 setupInitialCamera 后已有正确值，可作为位置源 |

### 归档需求经验

| ID | 标题 | 相关经验 |
|----|------|---------|
| 20260422-创造模式 | SDK 创造模式 | 盲区 2: 既有系统干扰 — 本次改动仅在 loadScene 阶段增加 positionProvider 设置，不涉及 animate 循环修改，规避了上次的盲区 |
