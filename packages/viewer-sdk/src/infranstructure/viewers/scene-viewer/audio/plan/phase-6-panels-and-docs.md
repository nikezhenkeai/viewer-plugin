# Phase 6 — 调试面板 + 产品面板 + 对比文档 + metajson 示例

> **依赖**：Phase 1-5 全部完成（SDK 层完整闭环 + 静态 API 暴露完毕）
> **下一阶段**：无（最终交付）

## 目标

- 在 `scene-operator-template/h5` 层完成 UI 闭环：
  1. 产品级精简面板 `AudioPanel.vue`（BGM/SFX 主音量 + 全局静音）
  2. DebugPanel.vue 嵌入「音频」分区（含本地文件试听 + 当前 tracks 列表 + AudioZone 列表）
  3. `useAudioParams.ts` composable —— 两个面板共享同一份响应式状态
- `SceneViewer.vue` / `DebugSceneViewer.vue` 在 `webEngine.use(...)` 链尾追加 `.use(audioModule)`
- 在 `proj_chinese_garden` metajson 中加入 audio 示例（联调样本）
- 输出 `docs/audio-spatial-vs-2d-comparison.md` —— 空间音效 vs 普通音效对比与方案选型

## 范围

- **新增**：
  - `packages/scene-operator-template/h5/src/composables/useAudioParams.ts`
  - `packages/scene-operator-template/h5/src/components/AudioPanel.vue`
  - `docs/audio-spatial-vs-2d-comparison.md`
- **修改**：
  - `packages/scene-operator-template/h5/src/components/DebugPanel.vue` — 追加「🔊 音频」分区
  - `packages/scene-operator-template/h5/src/pages/scene-viewer/SceneViewer.vue` — `webEngine.use` 链尾追加 + 可选挂载 AudioPanel
  - `packages/scene-operator-template/h5/src/pages/scene-viewer/DebugSceneViewer.vue` — 同上 + 挂 AudioPanel
  - `packages/scene-operator-template/h5/public/config/proj_chinese_garden/model.meta.region_replace_spark_npc-v3.json` — 追加 audio 示例
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/audio-module.ts` — 追加 `loadAndPlayLocal(file, kind, target)` 静态 API（debug 测试用）

## 关键设计

### 1. `useAudioParams.ts` —— 单一状态源

参考 `useSkyParams.ts` / `useHdriParams.ts` 模式：

- 暴露响应式 ref：`bgmMasterVolume / sfxMasterVolume / muted / audioCtxState / tracks(只读) / zones(只读) / playerInsideZones`
- 提供方法：`setBgmMasterVolume(v) / setSfxMasterVolume(v) / setMuted(m) / play(target,id) / stop(target,id) / loadAndPlayLocal(file, kind, target, opts)`
- 内部统一调 `audioModule.xxx(gameContext, ...)`，UI 层无需感知 ECS
- 通过 `useGameContext()`（已有 composable）拿 `gameContext`
- 用一个 `setInterval` 或 `requestAnimationFrame` 每 200ms 同步一次 `tracks` / `playerInsideZones` 只读状态（避免侵入 ECS update 钩子）

### 2. AudioPanel.vue —— 产品级精简面板

固定右下角浮层，半透明卡片，宽度 ~260px：

- 顶部：标题「音频」+ 全局静音 icon-button（`Volume2` / `VolumeX`，红色高亮表静音）
- BGM 主音量：`Music` icon + slider 0-100 + 数值
- SFX 主音量：`Volume` icon + slider 0-100 + 数值
- AudioContext 未解锁时（state==='suspended'）顶部加一行黄色提示「点击任意位置启用音频」，解锁后渐隐
- 视觉：Dark Glassmorphism + Cyan accent + 微动画（slider 拖拽实时；卡片 fade-in；mute 切换 0.2s 透明度过渡）
- Tailwind class + lucide-vue-next icons（项目已用同套范式）

### 3. DebugPanel.vue —— 「🔊 音频」分区（嵌入现有面板）

紧跟「🌅 光照及后处理」分区之后，宽度撑满 panel：

**子区 a：状态指示**
- 「AudioContext 状态：🟢 running / ⚫ suspended」+ 主音量 + 静音切换

**子区 b：本地文件测试**（复用 HDR 上传范式：DebugPanel.vue §85 行 `type="file"` + §1339 行 `URL.createObjectURL(file)`）
- 拖放 / 选择音频文件（accept=".mp3,.wav,.ogg,.aac,.m4a"）
- 三个内联选择器：target（BGM / SFX）、kind（2D / 3D）、可选 zoneId 下拉（从已加载的 audioZones 取）
- 「试听」按钮：调 `useAudioParams.loadAndPlayLocal(file, kind, target)`；「停止」按钮
- 错误提示通过项目已有的 `toast-manager`

**子区 c：当前播放列表**
- 每行：`id` + `kind` chip（BGM 蓝 / SFX 紫 / 2D 浅色 / 3D 深色） + 播放状态指示（▶/⏸/⏹） + 单条音量 slider 0-100 + 「停止」按钮

**子区 d：AudioZone 列表（只读，联调辅助）**
- 每行：`id` + shape（sphere R / box wxh）+ 玩家是否在内（绿点 / 灰点）

### 4. `audioModule.loadAndPlayLocal` 静态 API

签名：`loadAndPlayLocal(ctx: GameContext, file: File, kind: '2d'|'3d', target: 'bgm'|'sfx', opts?): Promise<string>`

实现要点：
- 用 `URL.createObjectURL(file)` 生成 blob URL
- 走与 metajson 同一加载链路：`new AudioLoader().loadAsync(blobUrl)` → 复用 bgmModule / sfxModule 的 track 注册流水线（封装公共方法 `addTrackRuntime(cfg)`）
- 自动生成临时 `id = "local:" + file.name + ":" + Date.now()`，返回该 id 给调用方做停止
- 测试完毕需调 `URL.revokeObjectURL(blobUrl)`，释放 blob —— 在 stop / dispose 时统一处理

### 5. SceneViewer.vue / DebugSceneViewer.vue 修改

在现有 `await webEngine.use(rendererModule).use(viewportModule).use(lightModule).launch()` 之前插入 `.use(audioModule)`：

```typescript
await webEngine
  .use(rendererModule)
  .use(viewportModule)
  .use(lightModule)
  .use(audioModule)        // ← 新增
  .launch();
```

DebugSceneViewer.vue 顶层 template 追加 `<AudioPanel />`（默认右下角浮层，业务可通过 prop 控制显隐）。
SceneViewer.vue 是否挂载 AudioPanel 由业务方按需决定（推荐挂上，给最终用户音量控制）。

### 6. metajson 示例（proj_chinese_garden）

在 `model.meta.region_replace_spark_npc-v3.json` 顶层追加：

```json
"audio": {
  "listener": { "masterVolume": 1.0, "bgmMasterVolume": 0.6, "sfxMasterVolume": 0.8 },
  "bgm": [
    {
      "id": "garden_bgm",
      "url": "https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/.../bgm/chinese_garden_bgm.mp3",
      "loop": true, "volume": 1.0,
      "trigger": { "type": "always" }
    }
  ],
  "sfx": [
    {
      "id": "pool_water",
      "url": "https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/.../sfx/water_loop.wav",
      "kind": "3d", "loop": true, "volume": 0.9,
      "refDistance": 3, "rolloffFactor": 1, "maxDistance": 25,
      "distanceModel": "inverse",
      "trigger": { "type": "audioZone", "zoneId": "zone_garden_pool" }
    }
  ],
  "audioZones": [
    { "id": "zone_garden_pool", "shape": "sphere",
      "center": { "x": -2, "y": 0.5, "z": 4 }, "radius": 6 }
  ]
}
```

> 注：实际音频文件 URL 由产品/美术补充；本期 plan 提供占位结构。先用真实可访问的远程音频文件（CORS 通过）做联调；实在没素材，可用 `freesound.org` 公开 CC0 资源。

### 7. `docs/audio-spatial-vs-2d-comparison.md` 文档大纲

| 章节 | 内容 |
|---|---|
| §1 概念区分 | 2D vs 3D 音效定义、典型场景（BGM/UI vs 瀑布/NPC/篝火） |
| §2 API 对比 | THREE.Audio vs THREE.PositionalAudio 字段级对比表（refDistance / rolloffFactor / panner...）|
| §3 衰减模型可视化 | linear / inverse / exponential 三种 distanceModel 曲线对比图 + 选择建议 |
| §4 性能对比 | panner 节点开销、移动端性能评估、并发上限 |
| §5 移动端兼容性 | iOS Safari AudioContext 解锁、Android WebView 已知坑、降级策略 |
| §6 本项目方案选型 | 双轨制（2D + 3D）+ THREE 自带 wrapper 的取舍 / 拒绝 Howler 等第三方库的理由 |
| §7 配置最佳实践 | refDistance/maxDistance 推荐值表（按场景类型分类：人声 / 环境音 / UI） |
| §8 已知不实现 | 混响、occlusion、polyphony、流式加载（YAGNI 列表）|

## 交付物

- `useAudioParams.ts`（新增，~150 行）
- `AudioPanel.vue`（新增，~120 行，按 300 行/文件上限）
- `DebugPanel.vue`（追加「音频」分区，~100 行追加）
- `SceneViewer.vue` / `DebugSceneViewer.vue`（链尾 `.use(audioModule)` + AudioPanel 挂载）
- `proj_chinese_garden/model.meta.region_replace_spark_npc-v3.json`（追加 audio 字段）
- `docs/audio-spatial-vs-2d-comparison.md`（新增，~400 行）
- `audio/audio-module.ts`（追加 `loadAndPlayLocal` API；`@changelog` v1.4.0）
- 所有变更文件 `@changelog` + `@author` 完整

## 验证方式

| # | 步骤 | 通过标准 |
|---|---|---|
| 1 | tsc --noEmit；vue-tsc 校验 | 0 error |
| 2 | ESLint：先 `eslint --fix`，再 `eslint --check --max-warnings=0`（参见项目规则 §7） | 0 ERROR |
| 3 | DebugSceneViewer 启动 proj_chinese_garden | BGM 自动播放（解锁后）；走入水池 zone 听到水声 3D 衰减 |
| 4 | DebugPanel 上传本地 mp3 → 选 BGM/2D → 试听 | 听到本地音乐；切换到 SFX/3D + 选某个 zoneId → 进入对应 zone 才能听到 |
| 5 | DebugPanel 调单条 track 音量 | 仅该条音量变化；其他 tracks 不受影响 |
| 6 | AudioPanel BGM 主音量 70% → DebugPanel 同步显示 70% | 双向同步 OK |
| 7 | AudioPanel 静音 → BGM/SFX 同时静音；取消静音 → 同时恢复 | OK |
| 8 | DebugPanel 关闭再打开 → AudioPanel 不重置 | 状态保持 |
| 9 | 销毁场景再启动 | 上一场景的本地文件 blob URL 全部 revoke；无残留 audio 节点 |
| 10 | iOS Safari 真机 | 首次手势后 AudioContext.state==='running'；BGM 与 3D SFX 均可播放 |
| 11 | 关闭 audio metajson 字段 → 重启 | 无 BGM；DebugPanel 仍可上传本地文件试听（listener 已注册） |
| 12 | 文档校对 docs/audio-spatial-vs-2d-comparison.md | 8 个章节齐全；曲线图可视化清晰；选型理由充分 |

## 验收标准（DoD）

- ✅ tsc / vue-tsc / eslint 全通过
- ✅ DebugPanel 与 AudioPanel 视觉风格统一（Dark Glassmorphism + Cyan）
- ✅ 双面板状态双向同步无死锁
- ✅ 本地文件试听完整链路通畅（上传 → 加载 → 播放 → 停止 → 释放 blob URL）
- ✅ proj_chinese_garden 联调样本进入即可体验完整功能
- ✅ docs/audio-spatial-vs-2d-comparison.md 章节齐全且可读
- ✅ iOS Safari 真机验证通过
- ✅ 全工程 6 Phase 全部完成；README.md 全局验证矩阵全部勾选
- ✅ 所有变更文件 `@changelog` + `@author` 完整

## 风险与注意

- **风险 1（CORS）**：远程音频文件必须返回 `Access-Control-Allow-Origin`，否则 AudioBuffer 解码失败。COS 桶需提前配置好；联调样本若使用第三方 URL 注意手动验证。
- **风险 2（用户首次手势）**：iOS Safari + Android Chrome 都要求"用户手势后"才能解锁 AudioContext。AudioPanel 顶部黄色提示文案 + DebugPanel 状态指示灯都要正确反映；不要在解锁前自动 play 任何音轨（已通过三态守卫规避）。
- **风险 3（性能）**：DebugPanel 每 200ms 同步 tracks 列表，避免每帧 reactivity 触发；同步使用浅 ref（id / kind / 状态）而非深 watch 整个 Map。
- **风险 4（文件类型 / 编码）**：浏览器原生 `decodeAudioData` 兼容性差异——iOS Safari 不支持 ogg、Chrome 完整支持；DebugPanel accept 限定 `.mp3,.wav,.aac,.m4a`，不放 `.ogg` 避免 iOS 端联调踩坑。
- **风险 5（blob URL 泄漏）**：本地文件试听若用户切场景未停止 → blob URL 永驻内存。`useAudioParams` 在组件 `onUnmounted` 内统一 revoke 所有 local: 前缀的 track。
- **注意**：AudioPanel 默认浮层不应遮挡核心交互区；右下角 `bottom: 16px; right: 16px` 已与现有 DebugScenePanel 浮层一致；移动端横屏可考虑收缩为 icon-only。
