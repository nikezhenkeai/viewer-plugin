<!--
@changelog
| 版本   | 变更说明                                | 关联                                    |
| v0.1.0 | 初始蓝图：阶段4 模型压缩与导出 开发文档 | REQ: feat-character-editor TECH: plan §阶段4 |
/@changelog

@author DannyCheung
-->

# 阶段 4：模型压缩和导出

> 闭环阶段：把阶段 3 编辑好的目标 Document 导出为 `.glb` 或 `.gltf+.bin+贴图` 双形态，附带 `anim-meta.json`。
> 目标：交付文件可被 viewer-sdk 重新加载并按 anim-meta.json 应用动画参数。

---

## 1. 目标

- Draco 压缩 3 档预设（high / medium / low）+ 自定义高级模式
- 导出弹窗：单选 `.glb` 或 `.gltf+bin+textures (zip)`，单击确认即下载
- `anim-meta.json`（v1.0.0）作为独立文件 / 也写入 zip 根目录
- 导出预览页：JSON 内容预览 + 体积估算条形图（对比原始 / 压缩后）
- 端到端冒烟：导出的文件重新拖回编辑器，可读取，clip 名/参数与导出前一致

## 2. 交付清单

| 文件 | 路径 | 关键职责 |
| --- | --- | --- |
| `services/draco-compress.ts` | `@gltf-transform/functions.draco()` 封装 | `applyDraco(doc, preset, customOpts?)` |
| `services/export-bundle.ts` | 串联：压缩 → 序列化 → 打包 → 下载 | `exportGLB(doc, meta)` / `exportGLTFZip(doc, meta)` |
| `components/ExportDialog.vue` | 导出弹窗：形态/档位/进度 | 完整 |
| `views/ExportPreviewView.vue` | JSON 预览 + 体积估算 | 完整 |
| `README.md` | 编辑器使用说明 + 字段含义 + 与 viewer-sdk 对接说明 | 完整 |

## 3. 关键设计 / 算法

### 3.1 Draco 三档参数表

| 预设 | 用途 | 关键参数 |
| --- | --- | --- |
| **high**（高质量低压缩） | 角色主模型，重视画质 | `method:'edgebreaker'`、`quantizePosition:16`、`quantizeNormal:12`、`quantizeTexcoord:14`、`quantizeColor:10`、`quantizeGeneric:14`、`encodeSpeed:0`（最慢但最优） |
| **medium**（默认） | 大多数场景 | `method:'edgebreaker'`、`quantizePosition:14`、`quantizeNormal:10`、`quantizeTexcoord:12`、`quantizeColor:8`、`quantizeGeneric:12`、`encodeSpeed:5` |
| **low**（高压缩低质量） | 移动端、网络受限场景 | `method:'edgebreaker'`、`quantizePosition:11`、`quantizeNormal:8`、`quantizeTexcoord:10`、`quantizeColor:6`、`quantizeGeneric:10`、`encodeSpeed:10`（最快但精度低） |
| **custom** | 高级模式 | 完整暴露 8 个字段 + 表单校验 |

> **量化位数解释**：14-bit Position ≈ 1/16384 单位精度，对角色（米级模型）足够；位数越低越省空间但出现"网格抖动"风险越高。

#### 实现

```ts
import { draco } from '@gltf-transform/functions';

export async function applyDraco(
  doc: Document,
  preset: 'high' | 'medium' | 'low' | 'custom',
  custom?: Partial<DracoOptions>,
): Promise<Document> {
  const opts = preset === 'custom' ? { ...PRESETS.medium, ...custom } : PRESETS[preset];
  await doc.transform(draco(opts));
  return doc;
}
```

> 注意：`draco()` 是 **transform**，会就地修改 Document；调用前应 `doc.clone()` 保留原始版本，避免反复压缩损耗。

### 3.2 双形态导出

#### .glb 单文件

```ts
const io = createConfiguredWebIO();           // 已注册 Draco encoder
const cloned = doc.clone();
await applyDraco(cloned, preset);
const glb = await io.writeBinary(cloned);     // Uint8Array
const blob = new Blob([glb], { type: 'model/gltf-binary' });
downloadBlob(blob, `${name}.glb`);

// 同步下载 anim-meta.json
const meta = buildAnimMetaFile(name, clipsStore.clips);
downloadJSON(meta, `${name}.anim-meta.json`);
```

#### .gltf + .bin + 贴图（zip）

```ts
import { zipSync, strToU8 } from 'fflate';

const cloned = doc.clone();
await applyDraco(cloned, preset);
const { json, resources } = await io.writeJSON(cloned, { format: 'SEPARATE' });
// resources: Record<string, Uint8Array> 包含 .bin 与所有贴图（按 buffer/image URI 命名）

const archive: Record<string, Uint8Array> = {
  [`${name}.gltf`]: strToU8(JSON.stringify(json, null, 2)),
  ...resources,
  [`${name}.anim-meta.json`]: strToU8(JSON.stringify(buildAnimMetaFile(name, clips), null, 2)),
};
const zip = zipSync(archive, { level: 6 });
downloadBlob(new Blob([zip], { type: 'application/zip' }), `${name}.zip`);
```

#### `anim-meta.json` Schema（v1.0.0）

```json
{
  "source": "hero_male.glb",
  "version": "1.0.0",
  "clips": [
    {
      "name": "walk_loop",
      "authoredSpeedMps": 1.42,
      "minScale": 0.6,
      "maxScale": 1.6,
      "defaultScale": 1.0,
      "gait": "walk",
      "loop": true
    }
    // ...
  ]
}
```

字段含义与阶段 3 一致；`name` 取 `ClipEntry.currentName`（已改名后），`source` 取目标模型文件名（去扩展或保留扩展二选一，建议保留扩展便于追溯）。

### 3.3 导出预览页布局

```
+----------------------------------------------------------------+
| TopBar （← 返回工作台）                                          |
+---------------------------+------------------------------------+
| 左 ExportOptions          | 右 PreviewPanel                    |
|  ○ .glb（单文件）          | [JSON 预览（monaco-like 高亮）]    |
|  ● .gltf+zip              | {                                  |
|  ---                       |   "source": "hero_male.glb",       |
|  Draco 档位                |   "version": "1.0.0",              |
|   ○ high  ● medium ○ low   |   "clips": [...]                   |
|  ---                       | }                                  |
|  □ 一并下载 anim-meta.json | ------------------------------     |
|                            | 体积估算（条形图）                  |
|  [开始导出]                | 原始: ████████████ 4.8 MB          |
|                            | 压缩: ████ 1.6 MB (-66%)          |
+---------------------------+------------------------------------+
```

体积估算用：`originalBytes = arrayBuffer.byteLength`；压缩后用 `io.writeBinary(clonedWithDraco).byteLength` 实际算（首次进入时异步计算并缓存）。

### 3.4 进度反馈

- Draco 压缩耗时（中型模型 ~1-5s）通过 `ExportDialog` 内进度条展示
- `applyDraco` 不原生支持进度回调，用三段式假进度：
  - 0–30% `cloning document`
  - 30–80% `running draco transform`（用 setInterval 模拟）
  - 80–100% `writing & downloading`

## 4. 使用方式

```ts
import { exportGLB, exportGLTFZip } from '@/services/export-bundle';

async function handleExport() {
  const doc = projectStore.getTargetDocument();
  const meta = buildAnimMetaFile(targetFile.name, clipsStore.clips);
  if (form.format === 'glb') {
    await exportGLB(doc, meta, { preset: form.preset });
  } else {
    await exportGLTFZip(doc, meta, { preset: form.preset });
  }
}
```

## 5. 验收清单（端到端冒烟）

- [ ] **闭环 #1**：导入 → 不改任何东西 → 导出 .glb → 重新拖回 → 模型可渲染、动画数一致
- [ ] **闭环 #2**：导入 → 改 clip 名 + 合并 + 调参 → 导出 .glb + anim-meta.json → 重新拖回 → clip 名为新名 + anim-meta.json 内容一致
- [ ] **闭环 #3**：导出 .gltf+zip → 解压后含 `.gltf` `.bin` `贴图` `anim-meta.json` 四类文件 → 用 three-gltf-validator 校验合法
- [ ] Draco 三档：medium 压缩率 50%+；high 压缩率 30%+ 且画质无目视差异
- [ ] 自定义高级模式参数边界校验（位数 1–16，encodeSpeed 0–10）
- [ ] 体积估算图与实际下载体积误差 < 5%
- [ ] 导出过程中 UI 不卡死，进度条流畅
- [ ] `npm run build -w packages/editor/character-editor` 产出 dist 可独立部署
- [ ] `npm run lint -w packages/editor/character-editor` 零警告
- [ ] README 包含：使用步骤截图位、字段含义表、anim-meta.json schema、与 viewer-sdk `animation-manager.ts` 后续对接说明

## 6. 已知限制

- 不支持 KTX2 贴图压缩（贴图体积仍为原始 PNG/JPG）
- 不支持 mesh quantization 之外的几何优化（如 meshopt、weld vertices）
- 大模型（>50MB）压缩可能 10s+，UI 上仅模拟进度（无真实回调）
- 一次只能导出目标模型 1 个文件；多目标场景需切换目标后多次导出
- anim-meta.json schema 锁定 v1.0.0，后续如要扩展（stepsPerCycle、contactFrames）走 v2.0.0 + 兼容读取

## 7. 与 viewer-sdk 对接说明（README 摘录）

编辑器输出的 `anim-meta.json` 设计为给 `packages/viewer-sdk/src/.../animation-manager.ts` 后续消费，替代旧 magic number：

```ts
// 旧（viewer-sdk 当前实现）
baseRate = clamp(rawRate, 0.5, 3.0) * 0.8;   // 全局魔法数

// 新（消费 anim-meta.json 后）
import meta from './hero_male.anim-meta.json';
const m = meta.clips.find(c => c.name === currentClipName);
const raw = actualVelocity / m.authoredSpeedMps;
const timeScale = clamp(raw, m.minScale, m.maxScale) * m.defaultScale;
```

> 本编辑器本次任务仅产出 schema 与文件，不修改 viewer-sdk；消费侧改造作为下一个独立需求。

---

**完成日期占位**：________ **Owner**：DannyCheung
