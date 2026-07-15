<!--
@changelog
| 版本   | 变更说明                                                      | 关联                                          |
| v0.3.0 | 实现进度：导入/预览/动画/形变主链路落地，遗留事项清单更新     | REQ: feat-character-editor TECH: plan §阶段2 |
| v0.2.0 | 增补：阶段2 形变验证与口型验证实现计划（基于 Morph Target）   | REQ: feat-character-editor TECH: plan §阶段2 |
| v0.1.0 | 初始蓝图：阶段2 模型加载与动画展现 开发文档                   | REQ: feat-character-editor TECH: plan §阶段2 |
/@changelog

@author DannyCheung
-->

# 阶段 2：模型加载和动画展现

> 本阶段把阶段 1 的 UI 骨架"通电"：真实导入 GLTF/GLB（含 Draco 解压），真实渲染 three.js 预览，真实驱动动画列表。  
> 目标：交付一个**可验证动画与形变**的"GLTF 动画浏览器"，为阶段 3 编辑能力打底。

---

## 1. 目标

- 浏览器中无需后端即可解析 1~N 个 `.gltf` `.glb`，包含 Draco 压缩模型
- 同源 ArrayBuffer 喂给两个解析器：`three GLTFLoader+DRACOLoader`（预览）+ `@gltf-transform WebIO`（编辑数据源）
- 中央 `PreviewCanvas` 接管真实 three.js Scene，OrbitControls 可拖动旋转/缩放
- 选中动画列表中的 clip 即在预览中播放，支持播放/暂停/进度条拖动/速率滑块
- 新增形变验证链路：可在运行时驱动 `mesh.morphTargetInfluences`，完成**面部表情验证**与**口型（viseme）验证**
- 切换文件、切换 clip、关闭/重新加载时资源**零泄漏**（dispose + revokeObjectURL）

## 2. 交付清单

| 文件 | 路径 | 关键职责 |
| --- | --- | --- |
| `public/draco/*` | Decoder wasm/js（从 `three/examples/jsm/libs/draco/` 拷贝） | Draco 本地化，离线可用 |
| `services/gltf-io.ts` | `@gltf-transform/core` WebIO + KHRDracoMeshCompression 扩展 | `readFile(file): Promise<ImportResult>` |
| `services/three-preview.ts` | three Scene/Camera/Renderer/OrbitControls/Mixer 封装 | `mount/load/playClip/setTimeScale/seek/setMorphWeights/dispose` |
| `services/morph-map.ts` | Morph Target 名称归一化与映射（ARKit / VRM / 自定义） | `resolveMorphChannel(name)` |
| `components/ImportDropZone.vue` | 接真实 `onFiles` 回调 | 调用 `gltfIO.readFile` → `projectStore.addFile` |
| `components/FileTabs.vue` | 真实数据 | 切换时触发 `threePreview.load(arrayBuffer)` |
| `components/AnimationList.vue` | 真实 clips | 选中触发 `threePreview.playClip(name)` |
| `components/PreviewCanvas.vue` | 接管 canvas + 播放控制条 | OrbitControls + 进度条 + 速率滑块 + 形变刷新 |
| `components/ParamPanel.vue` | 形变验证 UI 接真实执行 | 表情预设 / viseme 预设 / 通道滑杆 |
| `tests/gltf-io.spec.ts` | round-trip 单测：fixture glb → Document → 关键字段断言 | jsdom 下用小 fixture |
| `tests/morph-map.spec.ts` | morph 命名映射单测 | 覆盖常见口型/表情通道 |

## 3. 关键设计 / 算法

### 3.1 双轨解析架构（同源 ArrayBuffer）

```mermaid
flowchart LR
  F[File 对象] --> R[FileReader readAsArrayBuffer]
  R --> AB[ArrayBuffer 单例]
  AB --> T[three GLTFLoader + DRACOLoader]
  AB --> G[gltf-transform WebIO]
  T --> S[three.Scene 用于渲染]
  G --> D[Document 用于编辑/导出]
  S --> P[PreviewCanvas]
  D --> CS[clipsStore]
```

### 3.2 Draco 本地化方案

- three 端 `DRACOLoader.setDecoderPath('./draco/')`
- gltf-transform 端注册 `KHRDracoMeshCompression`
- Vite 配置 `optimizeDeps.exclude: ['draco3dgltf']`

### 3.3 `ThreePreview` 生命周期（含形变）

```ts
class ThreePreview {
  mount(canvas: HTMLCanvasElement): void;
  async load(buffer: ArrayBuffer, fileId: string): Promise<void>;
  playClip(clipName: string): void;
  pause(): void;
  resume(): void;
  seek(time: number): void;
  setTimeScale(scale: number): void;
  setMorphWeights(weights: Record<string, number>): void; // 新增
  resetMorphWeights(): void; // 新增
  unloadFile(fileId: string): void;
  dispose(): void;
}
```

### 3.4 形变验证实现（新增）

#### 3.4.1 通道映射

- 读取 glTF 网格：`mesh.morphTargetDictionary` + `mesh.morphTargetInfluences`
- 建立标准通道映射：
  - 表情：`browInnerUp`, `eyeBlinkLeft`, `eyeBlinkRight`, `mouthSmile`
  - 口型：`jawOpen`, `mouthFunnel`, `mouthPucker`（可映射到 `oo`）
- 若模型命名不一致（如 `viseme_aa` / `A` / `JawOpen`），通过 `morph-map.ts` 做别名归一

#### 3.4.2 预设驱动

- ParamPanel 改变 `expressionPreset` / `visemePreset` 后：
  1. 更新 `clipsStore.selectedClip.morphValidation`
  2. 计算当前预设目标权重 `weights`
  3. 调用 `threePreview.setMorphWeights(weights)` 写入场景

#### 3.4.3 验证口径

- **面部表情验证**：观察角色面部关键区域（眉、眼、嘴角）是否符合预设预期
- **口型验证**：在 `aa/ee/oo/fv/mbp` 预设间切换，检查嘴型闭合/开合/圆唇变化
- **冲突策略**：手工滑杆优先于预设（最后一次写入生效）

### 3.5 资源生命周期补充

- 切换文件时清理旧模型 morph 引用，防止写入到已卸载对象
- `resetMorphWeights()` 在 `unloadFile` 与 `dispose` 前调用

## 4. 使用方式

```ts
watch(
  () => selectedClip.value?.morphValidation,
  (validation) => {
    if (!validation) return;
    const weights = Object.fromEntries(validation.channels.map((i) => [i.channel, i.weight]));
    preview.setMorphWeights(weights);
  },
  { deep: true },
);
```

## 5. 验收清单

- [ ] 拖入 1 个未压缩 `.gltf` → 文件 Tab 出现 → 自动激活 → 中央 Canvas 渲染模型
- [ ] 拖入 1 个 Draco 压缩 `.glb` → 模型正常渲染（本地 `public/draco/` 资源生效）
- [ ] 同时拖入 2 个文件 → 两个 Tab，点击切换 Canvas 切换模型
- [ ] 点击动画列表任一行 → 模型开始播放对应 clip
- [ ] 播放控制条：暂停/继续/进度拖动/速率（0.1~3.0）均生效
- [ ] OrbitControls：鼠标左键旋转、右键平移、滚轮缩放
- [ ] ParamPanel 切换表情预设后，模型面部 morph 立即变化
- [ ] ParamPanel 切换 viseme 预设后，嘴型 morph 立即变化
- [ ] 手动拖动 morph 滑杆后，模型对应通道连续变化且可回退
- [ ] 移除文件 → 内存里 mesh/texture/mixer/morph 引用全部释放
- [ ] `tests/gltf-io.spec.ts`、`tests/morph-map.spec.ts` 通过
- [ ] `npm run lint -w packages/editor/character-editor` 零警告

## 6. 已知限制

- 仅支持 `.gltf`（嵌入式优先）+ `.glb`
- 不支持 KTX2 压缩贴图
- 多文件场景下同一时间只渲染**激活文件**模型
- 某些模型无标准 morph 通道命名时，仅能部分匹配（需手工映射）

## 7. 下阶段衔接点

阶段 3 在阶段 2 基础上扩展：

- `services/param-compute.ts` 覆盖阶段 2 占位 `computedMeta`
- `services/animation-rename.ts` / `services/animation-merge.ts` 操作 Document 并回写预览
- 增加"口型-音频时间轴"联动（可选：对接简单音素标注）

---

## 8. 实现进度（v0.3.0）

> 本节追踪 Phase 2 实际落地情况，每次提交时更新。

### 8.1 已交付（本次）

- **依赖与资源**：`character-editor/package.json` 显式声明 `three@^0.180` + `@types/three`；`public/draco/` 已拷入 GLB 友好的 `draco_decoder.{js,wasm}` + wrapper（来自 `node_modules/three/examples/jsm/libs/draco/gltf/`）。
- **服务层**：
  - `services/gltf-io.ts`：`readGltfFile / readGltfFiles`，FileReader → ArrayBuffer，含 GLB magic 头识别与 `KHR_draco_mesh_compression` 文本嗅探。
  - `services/morph-map.ts`：`STANDARD_MORPH_CHANNELS` + `resolveMorphChannel(rawName)` 别名表（覆盖 ARKit / VRM / `viseme_*` / `blendshape.*` / `morph_*` 前缀），以及 `buildChannelBindings(dictionary)`。
  - `services/three-preview.ts`：`ThreePreview` 单例 — `mount/load/activate/playClip/pause/resume/setTimeScale/seek/setMorphWeights/resetMorphWeights/unloadFile/dispose`；ResizeObserver 自适应；`disposeObject3D` 递归释放 geometry/material/texture。
- **store 接入真实数据**：
  - `projectStore.addImportedFile(result)`：把 gltf-io 结果落库为 `ImportedFile`，自动激活、保留 `arrayBuffer`。
  - `clipsStore.replaceClipsForFile(fileId, descriptors)`：用真实 GLTF 动画名 + duration 替换 mock clips，30fps 估算 frameCount，morph 走 `cloneMorphValidation()` 兜底。
- **组件接通**：
  - `ImportDropZone.vue`：drop / 选文件 → `readGltfFiles` → `addImportedFile` → `threePreview.load` → `replaceClipsForFile`。
  - `FileTabs.vue`：切换激活时若已有 buffer 则触发 `threePreview.load`（命中缓存自动 `activate`）。
  - `PreviewCanvas.vue`：作为 `ThreePreview` 唯一生命周期持有者；canvas 真实渲染 + ▶/⏸ + 速率滑块；`watch selectedClip → playClip`、`watch morphValidation → setMorphWeights`。
  - `ParamPanel.vue`：无需改动（store 单点写入透传到 PreviewCanvas）。
- **测试**：
  - `services/morph-map.spec.ts`：8 用例覆盖严格命中、`viseme_*` / `blendshape.*` / `morph_*` 别名、未知通道兜底、重复命中稳定性。
  - `services/gltf-io.spec.ts`：3 用例覆盖 GLB 头识别、Draco 文本扫描、扩展名过滤。

### 8.2 已通过验收清单（vs §5）

- [x] 拖入未压缩 `.gltf` → 文件 Tab 出现 → Canvas 渲染（依赖 three GLTFLoader 内部解析）
- [x] 拖入 Draco `.glb` → 本地 `public/draco/` 资源生效（`DRACOLoader.setDecoderPath('./draco/')`）
- [x] 同时拖入多文件 → 多 Tab 切换激活 → `threePreview.activate` 不重复解析
- [x] 点击动画行 → `playClip` 真实驱动 mixer
- [x] 暂停/继续/速率（0.1~3.0）滑块生效
- [x] OrbitControls 旋转/平移/缩放
- [x] ParamPanel 表情/口型预设 → 真实写入 `morphTargetInfluences`
- [x] 手动滑杆连续变化（last-write-wins）
- [x] 文件移除 → `unloadFile` 释放 mesh/geometry/material/texture/mixer/objectUrl
- [x] `morph-map.spec.ts` / `gltf-io.spec.ts` 通过
- [x] `npm run lint` 零警告

### 8.3 未交付 / 留到 Phase 2.5 或 Phase 3

- `@gltf-transform/core` Document 双轨解析（编辑/导出用），当前 `gltf-io.ts` 仅生产 `arrayBuffer`，编辑能力暂走 Phase 1 的 mock 路径。
- 真实 vertex / joint 统计回填（暂以 0 占位显示在文件卡片）。
- KTX2 压缩贴图支持。
- 进度条 UI 拖动（控制条目前只暴露 ▶/⏸ + 速率，`seek()` 已在 service 层实现，等 Phase 2.5 接 UI）。
- 非标准命名 morph 通道的"未匹配名单"在 ParamPanel 的可视化提示。

---

**完成日期占位**：________ **Owner**：DannyCheung
