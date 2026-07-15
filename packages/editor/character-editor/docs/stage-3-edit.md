<!--
@changelog
| 版本   | 变更说明                              | 关联                                    |
| v0.1.0 | 初始蓝图：阶段3 动画编辑（合并+调参） | REQ: feat-character-editor TECH: plan §阶段3 |
/@changelog

@author DannyCheung
-->

# 阶段 3：动画编辑（改名 + 跨文件合并 + 参数计算/调整）

> 本阶段把"只读浏览器"升级为"真编辑器"：能改 clip 名、把多个 GLTF 的动画并入一个目标模型、并对每条 clip 标定 MVP 6 字段参数。
> 目标：交付完整的编辑能力，但还**不能导出**（阶段 4）。

---

## 1. 目标

- **改名**：单条 clip 改名，同目标 Document 内 unique 校验
- **跨文件合并**：把任意源文件中的 clip 合并进目标模型的 GLTF Document，骨骼名集合 diff 提示
- **参数自动计算**：6 字段（authoredSpeedMps / minScale / maxScale / defaultScale / gait / loop）程序计算初值
- **参数手工调整**：表单可编辑，越界校验，"重置为计算值"
- **实时联动**：参数变更 → `ThreePreview.setTimeScale` 实时反馈，所见即所得

## 2. 交付清单

| 文件 | 路径 | 关键职责 |
| --- | --- | --- |
| `services/animation-rename.ts` | 改名 + 冲突检测 | `renameClip(doc, clipId, newName): RenameResult` |
| `services/animation-merge.ts` | joint diff + Animation copy + channel 重绑 | `mergeClips(target, source, clipIds): MergeResult` |
| `services/param-compute.ts` | 6 字段自动计算 | `computeMeta(clip, doc): AnimMeta` |
| `components/MergeDialog.vue` | 合并向导：目标/源/clip 多选/diff 预览/确认 | 完整 |
| `components/AnimationList.vue` | 增加：行内改名按钮 + 合并多选 checkbox | 增量 |
| `components/ParamPanel.vue` | 双栏卡片：自动计算（只读）+ 手动调整（可编辑） + 重置按钮 | 完整 |
| `tests/animation-merge.spec.ts` | joint diff + merge 单测 | fixture |
| `tests/param-compute.spec.ts` | 6 字段自动计算单测 | fixture |

## 3. 关键设计 / 算法

### 3.1 改名（`animation-rename.ts`）

```ts
export interface RenameResult {
  ok: boolean;
  conflict?: string;           // 冲突的同名 clip id
}

export function renameClip(
  doc: Document,
  clipsState: ClipEntry[],
  clipId: string,
  newName: string
): RenameResult;
```

**规则**：
- 校验 `newName` 非空、长度 ≤ 64、匹配 `/^[A-Za-z0-9_\-]+$/`
- 在**同一目标 Document** 范围内 unique；若冲突返回 `conflict` 而不抛错
- 同时更新 `ClipEntry.currentName` 与 `Document.getRoot().listAnimations()[i].setName(newName)`
- 原 `originalName` 保留，导出时优先用 `currentName`

### 3.2 跨文件合并（`animation-merge.ts`）

#### 数据流

```mermaid
flowchart TD
  A[用户在 MergeDialog 选目标 target 与源 source + 勾选 clipIds] --> B[joint 名集合 diff]
  B -->|相同| C[源 Document.clone()]
  B -->|不同| D[弹 diff 提示<br/>缺失 joint 列表]
  D --> E{用户决定}
  E -->|取消| X[终止]
  E -->|强制合并| C
  C --> F[for each clipId:<br/>srcAnim.clone() → 重绑 channel.targetNode]
  F --> G[targetDoc.getRoot().listAnimations().push]
  G --> H[clipsStore.addMergedClips]
  H --> I[ThreePreview.load(targetDoc.write())]
```

#### joint diff 算法

```ts
interface JointDiff {
  onlyInTarget: string[];
  onlyInSource: string[];
  common: string[];
}

function diffJoints(target: Document, source: Document): JointDiff {
  const tNames = new Set(target.getRoot().listSkins().flatMap(s => s.listJoints().map(j => j.getName())));
  const sNames = new Set(source.getRoot().listSkins().flatMap(s => s.listJoints().map(j => j.getName())));
  return {
    onlyInTarget: [...tNames].filter(n => !sNames.has(n)),
    onlyInSource: [...sNames].filter(n => !tNames.has(n)),
    common:       [...tNames].filter(n => sNames.has(n)),
  };
}
```

**合并策略**：
- `onlyInSource` joint 上的 channel：丢弃（无对应目标节点）+ logger.warn
- `common` joint：按 joint 名查找 target 中同名 Node，`channel.setTargetNode(targetNode)`
- 整个 Animation 节点 deep copy（含 sampler / input / output accessor），避免与源 Document 共享数据

#### MergeResult

```ts
export interface MergeResult {
  ok: boolean;
  mergedClipIds: string[];
  jointDiff: JointDiff;
  warnings: string[];           // 例如"clip X 的 N 个 channel 因 joint 缺失被丢弃"
}
```

### 3.3 6 字段自动计算（`param-compute.ts`）

```ts
export function computeMeta(
  clip: AnimationClip,                  // three 端的 clip 也可，统一从 Document 抽
  rootBoneName: string = 'Hips',
): AnimMeta;
```

#### 字段计算规则

| 字段 | 计算方式 |
| --- | --- |
| `name` | `clip.name` |
| `loop` | 由 clip 名启发式：`/loop\|cycle\|walk\|run\|idle/i` → true；`/once\|attack\|jump_up/i` → false；其他默认 false |
| `gait` | clip 名正则：`/idle/i` → `idle`；`/walk/i` → `walk`；`/run\|sprint\|jog/i` → `run`；`/jump\|leap/i` → `jump`；`/fall\|land/i` → `fall`；其他 → `other` |
| `authoredSpeedMps` | gait ∈ {walk, run} 时计算；否则 0 |
| `minScale` `maxScale` `defaultScale` | 按 gait 给预设表 |

#### `authoredSpeedMps` 公式

对 gait ∈ {walk, run}：
1. 找根骨/Hips translation channel（`channel.getTargetPath() === 'translation'` 且 `targetNode.getName() === rootBoneName`）
2. 取该 channel 的 output accessor 数组，转为 `Vector3[]`
3. 计算 **首帧** `p0` 与 **末帧** `pN` 在 XZ 平面的水平位移：`distance = sqrt((pN.x-p0.x)^2 + (pN.z-p0.z)^2)`
4. `authoredSpeedMps = distance / clip.duration`
5. **退化处理**：若 in-place 动画（distance < 0.05），按 gait 给保守默认：walk = 1.4，run = 4.2

#### gait 预设表

| gait | min | max | default | 说明 |
| --- | --- | --- | --- | --- |
| idle | 0.8 | 1.2 | 1.0 | 不应大幅变速，避免诡异 |
| walk | 0.6 | 1.6 | 1.0 | 中等弹性 |
| run | 0.7 | 1.5 | 1.0 | 跑步比 walk 更窄，避免飘 |
| jump | 0.8 | 1.2 | 1.0 | 一次性，限幅小 |
| fall | 0.8 | 1.2 | 1.0 | 同 jump |
| other | 0.5 | 2.0 | 1.0 | 兜底宽区间 |

> **设计意图**：替代原 `animation-manager.ts` 中 `clamp(0.5, 3.0) * 0.8` 的全局 magic number，让每个 clip 在 viewer-sdk 中按自身 `authoredSpeedMps` + gait 预设动态计算 timeScale。

### 3.4 参数实时联动

```ts
// ParamPanel.vue
watch(() => clipsStore.activeMeta, (meta) => {
  if (!meta) return;
  const preview = useThreePreview();
  const v = previewSpeedRef.value;  // 当前预览速度（默认等于 authoredSpeedMps）
  const raw = v / meta.authoredSpeedMps;
  const ts = clamp(raw, meta.minScale, meta.maxScale) * meta.defaultScale;
  preview.setTimeScale(ts);
}, { deep: true });
```

- ParamPanel 下方加一个 "预览速度（m/s）" 滑块，默认等于 `authoredSpeedMps`，可调整以预演不同移动速度下的视觉效果
- 越界提示：`minScale > maxScale` / `defaultScale < 0.1 || > 5` → 红框 + 文案

## 4. 使用方式

```ts
// 改名
const result = renameClip(doc, clipsStore.clips, clipId, 'walk_loop_v2');
if (!result.ok) toast.error(`重名：与 ${result.conflict} 冲突`);

// 合并
const diff = diffJoints(targetDoc, sourceDoc);
const mergeResult = mergeClips(targetDoc, sourceDoc, selectedClipIds);
threePreview.reloadFromDocument(targetDoc);

// 自动计算
const meta = computeMeta(clip, 'Hips');
clipsStore.setComputedMeta(clipId, meta);

// 手动调整
clipsStore.updateMeta(clipId, { defaultScale: 1.2 });  // 自动触发预览联动
```

## 5. 验收清单

- [ ] 改名：合法名生效；非法字符/空名/重名给出明确错误
- [ ] 合并：相同骨架 → 顺利并入目标 Document；预览中可播放新合入的 clip
- [ ] 合并：骨架不一致 → Dialog 展示 onlyInTarget/onlyInSource diff，用户可选择"取消/强制合并"
- [ ] 自动计算：walk/run 动画 `authoredSpeedMps` 接近真实位移速度（误差 ±10% 内）
- [ ] in-place 动画（无根骨位移）→ 退化默认值正确（walk 1.4，run 4.2）
- [ ] gait 识别：常见命名 idle/walk/run/jump/fall 全部命中正确分类
- [ ] 手动调整 → 预览 timeScale 实时变化（无重新加载）
- [ ] 「重置为计算值」按钮把 6 字段还原为 `computedMeta`
- [ ] `tests/animation-merge.spec.ts` 与 `tests/param-compute.spec.ts` 全绿
- [ ] `npm run lint -w packages/editor/character-editor` 零警告

## 6. 已知限制

- 合并要求源/目标骨架"基本一致"（common joint 数 ≥ 80% 即可，但 onlyInSource 上的 channel 会被丢弃）
- 自动计算只支持以根骨/Hips 命名的根节点；若项目用 `root`/`Armature` 等其他命名，需在 UI 配置（阶段 3 默认 `Hips`，可改 store 字段）
- 不支持时间轴裁剪/重定向（如要 retarget 不同 rig，超出 MVP）
- gait 启发式基于 clip 名，重命名后会"忘记" gait → 改名时同步重算 computedMeta（推荐流程：先合并 → 再改名 → 再调参）

## 7. 下阶段衔接点

阶段 4 在阶段 3 产出之上做导出：

- `services/export-bundle.ts` 直接序列化目标 Document 为 `.glb` 或 `.gltf+.bin+textures`
- `anim-meta.json` 内容直接来自 `clipsStore.clips.map(c => c.meta)`，按目标文件聚合
- Draco 压缩应用于目标 Document（合并后的版本），不影响阶段 3 内存中的预览
- `defaultScale` 字段会被 viewer-sdk 后续消费替代原 `* 0.8` 全局系数

---

**完成日期占位**：________ **Owner**：DannyCheung
