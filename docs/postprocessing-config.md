# 后处理（PostProcessing）配置说明

> 基于 [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) 库实现，**不依赖** Three.js 自带的后处理管线。
> 第一期支持四种效果：**Antialiasing（SMAA）**、**Bloom（泛光）**、**SSAO（环境光遮蔽）**、**pmndrsToneMapping（色调映射）**。

---

## 1. 快速开始

后处理配置挂在场景配置的 `renderer` 节点下，与 `toneMapping` **同级**。只需在场景 JSON 中加入 `renderer.postProcessing` 字段即可启用：

```jsonc
{
  // ... 其他场景配置（lighting 等）
  "renderer": {
    "postProcessing": {
      "enabled": true,
      "antialiasing": { "enabled": true, "preset": "high" },
      "bloom": { "enabled": true, "intensity": 1.0 },
      "ssao": { "enabled": true, "intensity": 1.0 },
      "pmndrsToneMapping": { "enabled": true, "mode": "ACESFilmic" }
    }
  }
}
```

加载后即可在 Debug 调试面板看到「🎬 后处理 (PostProcessing)」分区，实时调参。

---

## 2. 启用机制（重要）

后处理总开关默认开启，但**视觉特效（AA/Bloom/SSAO）默认全部关闭、需显式开启**；色调映射作为颜色基础项默认接管。未配置时零额外性能开销：

| 配置状态 | 行为 |
|---------|------|
| **省略** `renderer.postProcessing` 字段 | 完全不创建 `EffectComposer`，主渲染循环走原生 `renderer.render`，**零开销** |
| `postProcessing.enabled = false` | 注册模块但不构建 composer，同样回退原生渲染 |
| `postProcessing.enabled = true`（或省略，默认 true） | 构建 `EffectComposer`，主循环改用 `composer.render` |
| `antialiasing` / `bloom` / `ssao` | **默认 `enabled=false`**，需显式 `enabled: true` 才开启 |
| `pmndrsToneMapping` | **默认 `enabled=true`**（颜色基础项，接管被后处理旁路的原生色调映射，见第 3 节） |

> 启用语义：总开关 `enabled` 默认 `true`（写了 `postProcessing` 即开启管线）；AA/Bloom/SSAO 是视觉特效，默认关、按需开；`pmndrsToneMapping` 默认开。要彻底关闭后处理，请直接**移除** `postProcessing` 字段（推荐）或设 `enabled: false`。

---

## 3. 适用范围与限制

- **仅在纯 Three.js 渲染分支生效**。当场景包含 PlayCanvas / 高斯泼溅混合渲染组件时，主循环走「Three.js 渲染 + PlayCanvas 叠加」的混合分支，第一期**不应用后处理**，保持原生 `renderer.render`。
- 窗口尺寸变化时，`composer` 会自动跟随 renderer 尺寸同步（自包含 resize），无需额外处理。

### ⚠️ 原理：后处理旁路原生 `renderer.toneMapping`（模块已自动接管）

务必理解这条底层机制（模块已自动处理，通常无需手动干预）：

- 项目默认 `renderer.toneMapping = ACESFilmicToneMapping`（见 `renderer-init-system.ts`），提供高光滚降、浓郁对比的观感。
- **但 Three.js 的色调映射只在「直接渲染到屏幕」时应用**（源码 `WebGLProgram`：仅当 `currentRenderTarget === null` 才用 `renderer.toneMapping`）。一旦后处理链产生 `EffectPass`，场景会先渲染到离屏 HDR buffer，此时 Three.js 强制 `NoToneMapping`，原生 ACES **被旁路失效**。若无人接管色调映射，画面会**整体偏亮、对比塌陷**（mesh 和高斯泼溅一视同仁）。
- **模块的处理方式**：`pmndrsToneMapping` 默认开启（ACESFilmic），在效果链末尾接管色调映射；同时模块在检测到存在 `EffectPass` 时，自动把 `renderer.toneMapping` 置为 `NoToneMapping`（关闭后处理 / 移除全部特效时自动还原）。这与 pmndrs/postprocessing 官方推荐的线性 HDR 工作流一致。

> 因此你**无需手动配置**即可获得正确观感。唯一例外：当你显式设 `pmndrsToneMapping.enabled = false` 且同时开启了其它特效（AA/Bloom/SSAO）时，会出现「有 EffectPass 但无人接管 tone mapping」→ 画面偏亮。除非你明确不需要色调映射，否则不要关闭它。
>
> 实现细节：`pmndrsToneMapping` 复用 Three.js 同一段 ACES 实现（`#include <tonemapping_pars_fragment>`），曝光也由渲染器同步，理论上与原生等价；若仍察觉细微差异可再微调 `mode`。

### ⚠️ 高斯泼溅（spark）场景必读：`sparkOption.encodeLinear`

如果场景使用了 **spark 高斯泼溅**，开启后处理时**必须**设置：

```jsonc
"gaussianSplatting": {
  "sparkOption": { "encodeLinear": true }
}
```

**原因**：`SparkRenderer` 默认输出 **sRGB 显示颜色**（不走 Three.js 颜色管理）。而后处理是 linear HDR 工作流——场景渲染到 linear 中间 buffer、末尾统一做一次 sRGB 编码。若 spark 仍输出 sRGB，就会被**二次 sRGB 编码（double 编码）**，导致高斯椭球**发白褪色**（与 tone mapping 无关，关掉 tonemapping 也救不了）。

- `encodeLinear: true` → spark 输出 linear，匹配后处理 buffer，颜色正确；
- 不开后处理时保持 `false`（默认）→ spark 直接输出 sRGB 上屏，颜色正确。

> 模块会在「后处理已启用，但 `gaussianSplatting.sparkOption.encodeLinear ≠ true`」时打印 `console.warn` 提醒。

---

## 4. 配置项详解

### 4.1 顶层 `postProcessing`

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `enabled` | `boolean` | `true` | 后处理总开关。`false` 等价于不创建 composer |
| `multisampling` | `number` | `0` | MSAA 多重采样数（需 WebGL2）。`0` 关闭 |
| `antialiasing` | `object` | — | 抗锯齿（SMAA）子配置，见 4.2 |
| `bloom` | `object` | — | 泛光子配置，见 4.3 |
| `ssao` | `object` | — | 环境光遮蔽子配置，见 4.4 |
| `pmndrsToneMapping` | `object` | — | 后处理色调映射子配置，见 4.5 |

### 4.2 `antialiasing`（抗锯齿 / SMAA）

| 字段 | 类型 | 默认值 | 取值范围 | 说明 |
|------|------|--------|---------|------|
| `enabled` | `boolean` | `false` | — | 是否启用（视觉特效，需显式开启） |
| `preset` | `string` | `"high"` | `low` \| `medium` \| `high` \| `ultra` | SMAA 质量预设，越高越清晰但开销越大 |

### 4.3 `bloom`（泛光）

| 字段 | 类型 | 默认值 | 取值范围 | 说明 |
|------|------|--------|---------|------|
| `enabled` | `boolean` | `false` | — | 是否启用（视觉特效，需显式开启） |
| `intensity` | `number` | `1.0` | `0` ~ `5`（建议） | 泛光强度 |
| `luminanceThreshold` | `number` | `0.9` | `0` ~ `1` | 亮度阈值，越高越只有高亮区域泛光 |
| `luminanceSmoothing` | `number` | `0.025` | `0` ~ `1` | 亮度阈值过渡的平滑度 |
| `radius` | `number` | `0.85` | `0` ~ `1` | 模糊半径（仅 `mipmapBlur = true` 时生效） |
| `mipmapBlur` | `boolean` | `true` | — | 是否启用 mipmap 模糊（更柔和的泛光） |

### 4.4 `ssao`（屏幕空间环境光遮蔽）

> SSAO 启用时会额外构建一个 `NormalPass`（法线通道）以采样深度/法线信息，开销相对较高。

| 字段 | 类型 | 默认值 | 取值范围 | 说明 |
|------|------|--------|---------|------|
| `enabled` | `boolean` | `false` | — | 是否启用（视觉特效，需显式开启） |
| `samples` | `number` | `9` | 正整数 | 每像素采样数，越高越精细越慢 |
| `rings` | `number` | `7` | 正整数（建议质数） | 采样螺旋圈数 |
| `radius` | `number` | `0.1825` | `1e-6` ~ `1.0` | 采样半径（相对分辨率的比例） |
| `intensity` | `number` | `1.0` | `0` ~ `5`（建议） | 遮蔽强度 |
| `bias` | `number` | `0.025` | — | 遮蔽偏置，消除深度不连续伪影 |
| `fade` | `number` | `0.01` | — | 阴影平滑度，越低对比越强 |
| `resolutionScale` | `number` | `1.0` | `0` ~ `1` | 渲染分辨率缩放，降低可提升性能 |

### 4.5 `pmndrsToneMapping`（后处理色调映射）

> 命名为 `pmndrsToneMapping` 以区别于 Three.js 原生的 `renderer.toneMapping`。开启后处理后原生色调映射会被旁路，由本效果接管（默认开启），二者为**互斥接管**关系。

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `enabled` | `boolean` | `true` | 是否启用（**颜色基础项**，默认开启以接管被旁路的原生 ACES） |
| `mode` | `string` | `"ACESFilmic"` | 色调映射模式，见下表 |
| `exposure` | `number` | `1.0` | 曝光（对齐原生 `renderer.toneMappingExposure`）。ToneMappingEffect 无独立 exposure 参数，经全局 `renderer.toneMappingExposure` 生效，接管期间由本模块写入、`dispose` 时还原 |

**`mode` 可选值**：

| 值 | 说明 |
|----|------|
| `Linear` | 线性（无色调映射） |
| `Reinhard` | 经典 Reinhard |
| `Reinhard2` | 改进版 Reinhard |
| `Reinhard2Adaptive` | 自适应 Reinhard2 |
| `Uncharted2` | Uncharted 2 滤镜曲线 |
| `OptimizedCineon` | 优化版 Cineon |
| `Cineon` | 电影胶片风格 |
| `ACESFilmic` | ACES 电影级（默认，通用推荐） |
| `AgX` | AgX 色调映射 |
| `Neutral` | 中性映射 |

---

## 5. 完整配置示例

以下为 `acg_v2-shadow-phase3-test.json` 中的完整示例（显式开启全部效果用于演示，可直接复制裁剪）：

```jsonc
{
  "renderer": {
    "postProcessing": {
      "enabled": true,
      "multisampling": 0,
      "antialiasing": { "enabled": true, "preset": "high" },
      "bloom": {
        "enabled": true,
        "intensity": 1.0,
        "luminanceThreshold": 0.9,
        "luminanceSmoothing": 0.025,
        "radius": 0.85,
        "mipmapBlur": true
      },
      "ssao": {
        "enabled": true,
        "samples": 9,
        "rings": 7,
        "radius": 0.1825,
        "intensity": 1.0,
        "bias": 0.025,
        "fade": 0.01,
        "resolutionScale": 1.0
      },
      "pmndrsToneMapping": { "enabled": true, "mode": "ACESFilmic", "exposure": 1.0 }
    }
  }
}
```

最简启用（其余全部走默认值）：

```jsonc
{
  "renderer": {
    "postProcessing": {}
  }
}
```

---

## 6. 调试面板使用

当场景加载了含 `renderer.postProcessing` 的配置后，Debug 调试面板（默认 `F1` 唤出）会出现「🎬 后处理 (PostProcessing)」分区：

- **总览**：仅当配置存在时显示该分区，否则隐藏。
- **抗锯齿 (SMAA)**：开关 + 质量预设下拉（low/medium/high/ultra）。
- **泛光 (Bloom)**：开关 + 强度 / 亮度阈值 / 模糊半径 滑块。
- **环境光遮蔽 (SSAO)**：开关 + 强度 / 采样半径 滑块。
- **色调映射 (pmndrsToneMapping)**：开关 + 映射模式下拉。

> 实时调参说明：强度/阈值/半径等参数为实时生效；**切换效果开关**或**变更 SMAA 预设**会触发效果链局部重建，亦为实时生效。

---

## 7. 编程方式接入（进阶）

后处理作为可选 ECS 模块 `postProcessingModule` 实现：

- **自动注入**：SDK 在 `launch()` 前检测到 `renderer.postProcessing` 配置存在时，自动 `use(postProcessingModule)`，无需手动注册。
- **手动注册**（如需强制启用）：可通过 `init({ extraModules: [postProcessingModule] })` 传入。
- **业务 API**：`postProcessingModule` 暴露 `hasComposer / getConfigSnapshot / setEffectEnabled / setBloomIntensity / setSsaoRadius / setToneMappingMode / setAntialiasingPreset` 等实例方法（首参为 `EngineContext`），H5 侧通过 `usePostProcessingParams` composable 封装调用。

相关源码：

| 模块 | 路径 |
|------|------|
| 配置类型 | `packages/viewer-sdk/src/types/gs.ts`（`PostProcessingConfig` 等） |
| 效果工厂 / 默认值 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/renderer/post-processing/effects.ts` |
| 模块实现 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/renderer/post-processing/post-processing-module.ts` |
| 渲染循环集成 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`（`animate` 纯 Three.js 分支） |
| 调试面板 composable | `packages/scene-operator-template/h5/src/composables/usePostProcessingParams.ts` |
| 调试面板 UI | `packages/scene-operator-template/h5/src/components/DebugPanel.vue` |
