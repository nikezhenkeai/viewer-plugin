---
name: postprocessing-pmndrs-integration
overview: 在 feat/postprocessing 分支接入 pmndrs/postprocessing 库，新增可选 PostProcessingModule（EffectComposer），第一期支持 Antialiasing、Bloom、SSAO、pmndrsToneMapping 四种效果，配置挂在 renderer.postProcessing 节点下，并在 DebugPanel 新增调试分区。
todos:
  - id: setup-branch-types
    content: 切到/创建 feat/postprocessing 分支，安装 postprocessing 依赖；在 gs.ts 定义 PostProcessingConfig 及四效果子类型并挂到 RendererConfig；config-manager 新增 getPostProcessingConfig()
    status: completed
  - id: pp-module
    content: 实现 renderer/post-processing 模块：post-processing-module.ts（单例+EffectComposer/RenderPass/NormalPass/EffectPass 构建+业务API+handleResize+dispose）、effects 工厂、types 默认值映射
    status: completed
    dependencies:
      - setup-branch-types
  - id: integrate-loop-export
    content: scene-manager.animate 纯Three分支接入 composer.render（就绪缓存+零开销兜底）、handleResize 联动 composer.setSize、新增 PostProcessing 转发 API；用 [subagent:code-explorer] 核实 camera state 入口与 resize 链路；scene-viewer/index.ts 导出 postProcessingModule 与配置类型
    status: completed
    dependencies:
      - pp-module
  - id: register-extramodules
    content: 在 SDK 调用入口（SceneViewer.vue/DebugSceneViewer.vue 或 sdk init）按 renderer.postProcessing 存在时把 postProcessingModule 加入 extraModules，必装模块之后注入；用 [subagent:code-explorer] 确认 extraModules 传入链路
    status: completed
    dependencies:
      - integrate-loop-export
  - id: debug-panel
    content: 新建 usePostProcessingParams composable（参照 useHdriParams）；DebugPanel.vue 新增「后处理」分区（总开关+四效果开关/滑块）并接入 initPostProcessingFromConfig
    status: completed
    dependencies:
      - integrate-loop-export
  - id: sample-verify
    content: 补充含 renderer.postProcessing 的示例场景配置；联调验证三条验收：配置缺失零开销、配置存在四效果可实时调参、混合渲染分支行为不变；eslint --fix 后零告警
    status: completed
    dependencies:
      - register-extramodules
      - debug-panel
---

## 产品概述

为 viewer-sdk 接入 pmndrs/postprocessing 后处理能力，在场景配置 `renderer` 节点下新增 `postProcessing` 配置（与 `toneMapping` 同级），并在调试面板新增「后处理」分区用于实时调参。第一期接入四项能力：抗锯齿（Antialiasing）、泛光（Bloom）、环境光遮蔽（SSAO）、色调映射（命名为 pmndrsToneMapping，与 three.js 原生 toneMapping 区分）。

## 核心功能

- **配置驱动后处理管线**：当场景配置存在 `renderer.postProcessing` 时，纯 Three.js 渲染分支用 EffectComposer 输出画面；四项效果各自可独立开关与配参。
- **零开销兜底**：未配置 `postProcessing` 时完全不创建 EffectComposer，主渲染循环维持原 `renderer.render`，无任何额外性能开销。
- **混合渲染分支不变**：高斯泼溅/PlayCanvas 混合渲染场景第一期保持原渲染流程，不应用后处理。
- **ToneMapping 独立共存**：pmndrsToneMapping 与 three.js 原生 toneMapping 相互独立，互不自动干预。
- **调试面板分区**：在现有 DebugPanel 新增「后处理」分区，提供总开关与四项效果的开关/参数滑块（如 Bloom 强度/阈值、SSAO 半径/强度、抗锯齿模式、色调映射模式/曝光），实时生效。
- **窗口自适应**：窗口尺寸变化时 EffectComposer 同步 resize，画面不变形。

## 交付范围（第一期）

- 分支：在 `feat/postprocessing` 上开发。
- 配置缺失零开销、配置存在四效果可调、混合渲染行为不变 —— 三条均需验证通过。

## 技术栈选择

- **渲染**：复用项目现有 three `^0.180.0`，新增 `postprocessing`（pmndrs/postprocessing，npm 包名 `postprocessing`）依赖到 `packages/viewer-sdk/package.json`，选用与 three 0.180 兼容版本（如 `^6.36.x`，安装时按 peerDependencies 校验版本）。
- **架构**：复用现有 bitECS + IEngineModule 模块化体系（参照 `lightModule`/`audioModule`/`rendererModule` 单例模块范式）。
- **调试面板**：复用 `scene-operator-template/h5` 的 Vue3 自绘 DebugPanel + composable 范式（参照 `useHdriParams.ts`）。

## 实现策略

新增一个**可选 ECS 模块 `postProcessingModule`**，仅当 `renderer.postProcessing` 配置存在时由调用方通过 `init({ extraModules: [...] })` 注入（与 `lightModule` 完全一致）。模块在 `create/init` 阶段读取配置，基于 postprocessing 库构建 `EffectComposer`（注意使用 postprocessing 自带的 EffectComposer，而非 three/examples 版本）：`RenderPass(scene, camera)` → 按需追加 `NormalPass`（SSAO 依赖）→ `EffectPass(camera, ...effects)`，effects 包含 `SMAAEffect`（抗锯齿）、`BloomEffect`、`SSAOEffect`、`ToneMappingEffect`（pmndrsToneMapping）。模块持有 composer 并通过 `getModule(ctx, postProcessingModule).state` 暴露给主循环与业务 API。

**主循环集成点**：`scene-manager.ts` 的 `animate()` 在**纯 Three.js 渲染分支**（无 PlayCanvas，L374-379）判断——若 `postProcessingModule` 已注册且 composer 存在则调用 `composer.render(delta)` 替代 `renderer.render`；否则维持 `renderer.render`。混合渲染分支（L321-373）不改动。

### 关键技术决策

- **零开销兜底**：模块不注册 = composer 不存在 = 主循环走原生 render。主循环用一个轻量的「composer 是否就绪」判断（通过 try/读取模块 state，参照 `tryReadState` 模式），避免每帧异常开销；首次解析结果可缓存到 SceneManager 字段。
- **跨模块依赖**：composer 需要 camera（来自 `cameraModule`/`viewportModule` state）与 scene（来自 `rendererModule` state）。`postProcessingModule` 的 `priority` 必须排在 renderer/camera/viewport 之后（取较大值，如 1000，确保其 create/init 时上述 state 已就绪），在 `extraModules` 链中位于必装模块之后注入。
- **resize 联动**：现有 resize 由 `viewportModule.handleResize`（renderer.setSize，L230/L270）与 `SceneManager.handleResize`（eventManager 'resize'，sdk/index.ts L991）驱动。新增 `postProcessingModule.handleResize(ctx, width, height)` 调 `composer.setSize`，在 `SceneManager.handleResize` 内联动调用（沿用现有 resize 链，不新建监听）。
- **ToneMapping 独立**：按用户确认，pmndrsToneMapping 的 `ToneMappingEffect` 与 three.js `renderer.toneMapping` 完全独立，模块不自动改写 `renderer.toneMapping`，由使用者自行保证不重复。
- **SSAO 依赖**：`SSAOEffect` 需要 `NormalPass` 与深度纹理，create 时按 SSAO 是否启用条件性创建 NormalPass，注意 pass 顺序与 camera 传入。

### 性能与可靠性

- 配置缺失路径：零额外对象、零额外 GPU pass，主循环判断为常量时间。
- 配置存在路径：单 `EffectPass` 合并多个 effect（postprocessing 库的核心优化，避免多次全屏 blit）；SSAO 的 NormalPass 仅在启用 SSAO 时创建。
- 复用现有 `console.log`/`console.warn` 日志风格（带模块前缀如 `[PostProcessingModule]`），不打印大对象。

## 架构设计

复用现有渲染模块目录结构，在 `renderer/` 下新建 `post-processing/` 子目录，模块单例风格、业务 API 转发（SceneManager → module）、composable 探测（DebugPanel → usePostProcessingParams → module 单例）三层与现有 HDRI/Sky/ToneMapping 完全对齐。

```mermaid
flowchart TD
    Cfg[renderer.postProcessing 配置] -->|存在才注入| Init[sdk/index.ts initManagers<br/>extraModules]
    Init --> PPM[postProcessingModule<br/>create: EffectComposer+Passes]
    PPM -->|getModule state.composer| Loop[SceneManager.animate<br/>纯Three分支]
    Loop -->|composer 就绪| Render[composer.render]
    Loop -->|否则| Native[renderer.render 原生]
    DebugPanel[DebugPanel.vue 后处理分区] --> Comp[usePostProcessingParams]
    Comp -->|单例实例方法| PPM
    Resize[SceneManager.handleResize] --> PPM
```

## 目录结构

```
packages/viewer-sdk/
├── package.json                          # [MODIFY] 新增 dependencies: "postprocessing"（与 three 0.180 兼容版本）
├── src/
│   ├── types/
│   │   └── gs.ts                         # [MODIFY] 新增 PostProcessingConfig 及子配置类型（AntialiasingConfig/BloomConfig/SSAOConfig/PmndrsToneMappingConfig）；在 RendererConfig 增加 postProcessing?: PostProcessingConfig 字段（与 toneMapping 同级）
│   └── infranstructure/viewers/scene-viewer/
│       ├── config-manager.ts             # [MODIFY] 新增 getPostProcessingConfig() 读取 ProjectConfig.renderer.postProcessing（参照 getToneMappingConfig）
│       ├── scene-manager.ts              # [MODIFY] animate() 纯Three分支接入 composer.render（就绪判断+缓存）；handleResize 联动 composer.setSize；新增 PostProcessing 转发 API（开关/参数 setter，转发到 postProcessingModule，参照 setToneMappingType）
│       ├── index.ts                      # [MODIFY] barrel 导出 postProcessingModule（供 h5 composable import；现有 src/index.ts 已 export * 此目录）
│       └── renderer/
│           └── post-processing/
│               ├── post-processing-module.ts   # [NEW] IEngineModule 实现+单例 export const postProcessingModule。create: 读 config + 构建 EffectComposer/RenderPass/NormalPass/EffectPass(SMAA/Bloom/SSAO/ToneMapping)；state 持有 composer 与各 effect 引用；priority=1000。业务 API：getConfig/各效果 enable+setter/handleResize/dispose
│               ├── post-processing-effects.ts   # [NEW] 各 effect 工厂函数（按子配置创建 SMAAEffect/BloomEffect/SSAOEffect/ToneMappingEffect），集中默认值与参数映射
│               └── types.ts                      # [NEW] 模块内部类型/默认值常量/ToneMappingMode 映射表（参照 renderer/types.ts 的 TONE_MAPPING_MAP 风格）
packages/scene-operator-template/h5/
└── src/
    ├── composables/
    │   └── usePostProcessingParams.ts    # [NEW] 参照 useHdriParams：getCtx 工厂 + reactive params + refreshFromConfig + 各 applyXxx setter，全部 try/catch 探测 postProcessingModule 是否注册，内部走 postProcessingModule 单例实例方法
    └── components/
        └── DebugPanel.vue                # [MODIFY] 新增「后处理(PostProcessing)」分区（总开关 + Antialiasing/Bloom/SSAO/pmndrsToneMapping 各效果开关与参数滑块）；script 内 import+解构 usePostProcessingParams；onMounted/onSceneReady 内 initPostProcessingFromConfig()
```

## 注意事项（执行细节）

- **依赖版本**：安装 postprocessing 后务必确认其对 three 的 peer 版本兼容 0.180，避免类型/运行时不匹配。
- **EffectComposer 来源**：必须 `import { EffectComposer } from 'postprocessing'`，不要混用 `three/examples/jsm/postprocessing`。
- **camera 时序**：postProcessingModule.create 内通过 `getModule(ctx, cameraModule|viewportModule).state.camera` 与 `getModule(ctx, rendererModule).state.{renderer,scene}` 获取，确保 priority 与 extraModules 注入顺序保证依赖就绪。
- **零开销**：禁止在未配置时创建 composer；主循环就绪判断结果缓存，避免每帧 try/catch 抖动。
- **@changelog**：所有新增/重度修改 TS/Vue 文件头部按项目规范补 JSDoc 块 `@changelog`（版本/变更说明/REQ/TECH 关联/@author 取 git user.name）。
- **不改混合分支**：严禁改动 L321-373 的 PlayCanvas 渲染路径与 ToneMapping 现有逻辑，控制爆炸半径。

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 在实现阶段进一步精确定位 cameraModule/viewportModule 的 camera state 访问方式、extraModules 在 SceneViewer.vue/DebugSceneViewer.vue 的实际传入链路，以及 resize 事件完整调用链，避免接口签名臆测。
- Expected outcome: 确认 composer 所需 camera 的准确 getModule 入口、postProcessingModule 在 extraModules 中的注入位置与条件、resize 联动点，确保模块依赖与注册时序无误。