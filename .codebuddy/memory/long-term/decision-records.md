# 技术决策记录 — 长期记忆

> 本文件由 AI 记忆系统自动维护。

---

## INIT-007 | 技术选型与设计决策 {#INIT-007}

- **来源**: x-flow:init（L2层探索）
- **日期**: 2026-04-16
- **优先级**: medium
- **关键词**: 技术决策, Three.js, Rapier3D, Spark, 策略模式, 管理器模式

### 核心技术决策

1. **3D 渲染引擎**: Three.js (^0.181.2)
   - 成熟生态，支持 GLB/FBX 模型加载
   - 集成 Sky Shader、CSS2DRenderer 等扩展

2. **物理引擎**: Rapier3D-compat (^0.19.3)
   - WASM 运行，性能优秀
   - 使用 KinematicCharacterController 实现角色物理

3. **高斯泼溅渲染**: 多后端策略
   - 支持 @tencent/spark（自研）、spark2.0（新版）、gaussian-splats-3d（第三方）
   - 通过 `GaussianComponentType` 枚举切换

4. **SDK 设计模式**: Manager 管理器模式 + 策略模式
   - ViewerSDK 作为 Facade 暴露公共 API
   - SceneManager 作为核心协调器管理所有子 Manager
   - 高斯泼溅加载使用策略模式（SingleScene / RegionReplace）

5. **H5 框架**: Vue 3 + Vite + Pinia
   - SDK 与 UI 框架解耦（ViewerSDK 纯 JS，不依赖 Vue）
   - H5 作为演示/集成层，通过回调和监听器与 SDK 通信

6. **小程序**: 原生微信小程序 + TypeScript
   - mini-plugin 使用微信小程序插件机制
   - RxJS@6（v7 在小程序有兼容性问题）

### 项目特殊约束
- SharedArrayBuffer 依赖：部署需配置 COEP/COOP 响应头
- 高斯泼溅区域替换支持按需加载/卸载（内存优化）
- 悬崖检测：三种行为模式（block/slide/slow）

---

## ECS-001 | ECS 架构改造决策 {#ECS-001}

- **来源**: x-flow:run（PRD 阶段）
- **日期**: 2026-04-16
- **优先级**: high
- **关键词**: ECS, bitECS, 架构改造, ThirdRoom, 多线程, System Pipeline

### 决策概要

将 viewer-sdk 从 Manager/Facade 模式改造为 ECS (Entity Component System) 架构，参照 ThirdRoom 项目设计。

### 关键技术选型

1. **ECS 框架**: bitECS — 零依赖、SoA 内存布局、与 ThirdRoom 一致
2. **多线程策略**: 渐进式 — Phase 1-3 单线程验证，Phase 4+ 逐步引入 Worker
3. **跨模块通信**: 消息队列 — 替代 Manager 间直接引用
4. **引擎入口**: Engine 类 + 固定 60Hz 帧率循环
5. **System Pipeline**: config.engine.ts 声明式配置执行顺序
6. **高斯泼溅**: 保留策略模式和后端抽象，以 ECS Component 包装

### 改造范围
- 允许 Breaking Change，重新设计 API
- 8 个 Phase 分阶段实施，预计 16 周
- PRD 文档: `docs/prd/ecs-architecture-refactor.md`

---
