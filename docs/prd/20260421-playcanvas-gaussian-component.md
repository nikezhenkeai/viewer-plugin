# PRD：新增 PlayCanvas 高斯泼溅组件

> **文档编号**: 20260421-playcanvas-gaussian-component  
> **版本**: v1.0  
> **创建日期**: 2026-04-21  
> **状态**: 待确认

---

## 1. 背景与目标

### 1.1 背景

当前高斯泼溅（Gaussian Splatting）渲染架构支持三种后端：
- **Spark** (`@tencent/spark`) — 腾讯自研 1.0 渲染器
- **Spark2** (`@sparkjsdev/spark2.0`) — 腾讯自研 2.0 渲染器，支持 Streaming LOD
- **GaussianSplats3D** (`@mkkellogg/gaussian-splats-3d`) — 开源渲染器

项目 dist 类型声明中已存在 `PlayCanvasGaussianComponent` 的类型定义（`playcanvas-gaussian-component.d.ts`），使用 PlayCanvas 引擎和 `@gracia/web-sdk` 渲染高斯场景，但 `src` 目录下尚无对应的源码实现。现需补齐 PlayCanvas 渲染后端，使其成为完整的第四种高斯组件。

### 1.2 目标

在现有四层高斯架构中新增 **PlayCanvasComponent**，使 `GaussianComponentType` 标记为 `PlayCanvas` 时，系统能够使用 PlayCanvas 引擎创建和渲染高斯场景，并确保与 `SingleSceneStrategy` 和 `RegionReplaceStrategy` 两种加载策略完全兼容。

---

## 2. 需求详述

### 2.1 功能需求

#### F1：新增 `PlayCanvas` 枚举值
- 在 `GaussianComponentType` 枚举中新增 `PlayCanvas = 'playcanvas'`
- 在 `GaussianComponentClass` 接口中新增 `[GaussianComponentType.PlayCanvas]: PlayCanvasGaussianComponent` 映射

#### F2：在 `SplatConfig` 中新增 `playCanvasOption` 配置项
- 新增 `playCanvasOption` 可选字段，类型结构参考已有 `gracia4dgsOption`
- 字段应包含：`splatScale`、`mortonConfig`、`container`（可选）、其他 PlayCanvas 特有配置

#### F3：实现 `PlayCanvasGaussianComponent` 源码
- 继承 `GaussianAbstractComponent<any>`
- 参考 dist 类型定义 `playcanvas-gaussian-component.d.ts` 的完整接口设计
- 核心方法：
  - `constructor(options?, globalScene?)` — 保存配置
  - `init(container?)` — 异步初始化 PlayCanvas 引擎、创建 App、Camera、Lights
  - `addScene(url, config?, id?)` — 实现抽象方法，加载高斯场景文件
  - `removeScene(sceneId)` — 移除场景
  - `updateCamera(position, target)` — 同步 Three.js 相机
  - `dispose()` — 清理 PlayCanvas 资源
- 使用 `dynamic import()` 延迟加载 `playcanvas` 和 `@gracia/web-sdk`
- 文件位置：`packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/components/playcanvas-gaussian-component.ts`

#### F4：在工厂类 `GaussianComponent` 中注册 PlayCanvas
- `create()` 方法新增 `case GaussianComponentType.PlayCanvas` 分支
- `getViewerOptions()` 方法新增对 `playCanvasOption` 的提取
- 与 `GaussianSplats3DComponent` 模式类似：创建实例 → 调用 `init()` → 返回

#### F5：更新桶导出
- 在 `components/index.ts` 中导出新增的类型

### 2.2 非功能需求

#### NF1：与现有策略兼容
- **SingleSceneStrategy**: 能通过 `GaussianComponent.create('playcanvas', ...)` 创建并正常加载单场景
- **RegionReplaceStrategy**: 能通过相同工厂创建并正常进行区域替换加载（多场景动态加载/卸载）

#### NF2：按需加载
- PlayCanvas 引擎和 Gracia SDK 必须通过 `dynamic import()` 按需加载
- 不使用 PlayCanvas 时零开销

#### NF3：代码组织
- 文件结构与 `spark-component.ts`、`gaussian-splats-3d-component.ts` 保持一致
- 遵循项目既有的命名和注释规范

---

## 3. 技术要点

### 3.1 四层架构定位

```
Layer 0 (Types)     : gs.ts — 新增 PlayCanvas 枚举、接口映射、配置项
Layer 1 (Components): playcanvas-gaussian-component.ts — 新建组件实现
Layer 1 (Factory)   : gaussian-component.ts — 工厂注册新类型
Layer 2 (Strategies): 无需修改 — 通过工厂间接支持
Layer 3 (Manager)   : 无需修改 — 通过策略间接支持
```

### 3.2 关键依赖
- `playcanvas` — PlayCanvas 游戏引擎
- `@gracia/web-sdk` — Gracia 4DGS 渲染 SDK
- 类型声明已在 `packages/viewer-sdk/src/types/gracia.d.ts` 中定义

### 3.3 参考实现
- **简单参考**: `gaussian-splats-3d-component.ts`（137 行，结构清晰）
- **完整接口参考**: `dist/types/.../playcanvas-gaussian-component.d.ts`（253 行类型定义）
- **4DGS 独立播放器参考**: `dist/types/.../playcanvas-4dgs-viewer.d.ts`

### 3.4 与 Three.js 的协作
PlayCanvas 使用独立的渲染管线（非 Three.js），需要：
- 创建独立 Canvas 元素覆盖在 Three.js 渲染画面之上
- 通过 `updateCamera()` 方法同步 Three.js 相机状态
- 在 `dispose()` 时彻底清理 PlayCanvas App 和 Canvas 元素

---

## 4. 影响范围

### 需要修改的文件
| 文件 | 修改类型 | 说明 |
|------|---------|------|
| `packages/viewer-sdk/src/types/gs.ts` | 修改 | 新增枚举值、接口映射、配置项 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/components/playcanvas-gaussian-component.ts` | **新建** | PlayCanvas 组件实现 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/components/gaussian-component.ts` | 修改 | 工厂新增 case 分支 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/components/index.ts` | 修改 | 新增导出 |

### 不需要修改的文件
| 文件 | 原因 |
|------|------|
| `gaussian-abstract-component.ts` | 抽象基类不变 |
| `single-scene-strategy.ts` | 通过 `GaussianComponent.create()` 间接支持 |
| `region-replace-strategy.ts` | 通过 `GaussianComponent.create()` 间接支持 |
| `gaussian-splatting-manager.ts` | 通过策略管理器间接支持 |
| `gaussian-splat-strategy-manager.ts` | 策略选择不关心具体组件类型 |

---

## 5. 测试策略

### T1：SingleScene 策略测试
- 配置 `gaussianComponentType: 'playcanvas'` + `singleSceneConfigPath`
- 验证场景正常加载和渲染
- 验证进度回调正常触发

### T2：RegionReplace 策略测试
- 配置 `gaussianComponentType: 'playcanvas'` + `regionReplaceConfigPath`
- 验证多场景动态加载/卸载
- 验证区域切换时场景替换正常

### T3：资源管理测试
- 验证 `dispose()` 正确释放 PlayCanvas App 和 Canvas
- 验证切换组件类型时无内存泄漏

---

## 6. 里程碑

| 阶段 | 内容 | 
|------|------|
| M1 | 类型层修改：枚举、接口映射、配置项 |
| M2 | 组件实现：`PlayCanvasGaussianComponent` 核心逻辑 |
| M3 | 工厂注册：`GaussianComponent.create()` + `getViewerOptions()` |
| M4 | 导出与集成：`index.ts` 导出 + 策略兼容性验证 |
