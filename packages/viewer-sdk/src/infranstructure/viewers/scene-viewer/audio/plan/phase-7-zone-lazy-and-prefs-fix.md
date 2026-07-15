# Phase 7 — AudioZone 双区拆分 / zoneLazy 懒加载 / 音量联动回滚 / AudioPanel 持久化重构

> **依赖**：Phase 6 全部完成（双面板 + 本地试听 + metajson 联调样本就位）  
> **下一阶段**：无（迭代收敛 + 缺陷闭环）  
> **范围定位**：Phase 7 是 Phase 6 上线后的运行期反馈迭代，**不引入新模块**，专注于：
> 1. AudioZone 触发模型的能力扩展（兼容更复杂的进/出区组合）
> 2. 一次错误的"音量联动播放策略"尝试与回滚（产品口径厘清：音量只决定响度，不决定起播）
> 3. AudioPanel 本地持久化模型的三轮迭代收敛与缺陷修复（关→刷新→开 音量重置 bug）

---

## 目标

按重要度排序：

1. **修复缺陷 P0**：AudioPanel「关闭通道开关 → 刷新页面 → 重新打开开关」时音量被重置为 100，应恢复为用户上次设置的真实音量。
2. **回滚错误策略**：撤销 Phase 6 末尾上线的"主音量/静音决定 always 轨道是否起播 / 自动补播"逻辑，恢复"音量纯粹只影响响度"的产品口径。
3. **AudioZone 触发模型扩展**：
   - 支持 `triggerZoneId` / `pauseZoneId` 拆分（进 A 区起播、进 B 区暂停）
   - 仅配置一侧时退化为 Phase 5 的 `zoneId` 单区行为（向后兼容）
   - 支持 `loadMode = 'zoneLazy'`：进区才加载、离区延迟卸载
4. **持久化模型收敛**：本地存储同时记录"通道开关"与"通道音量"两个独立维度，二者解耦。

---

## 范围

- **修改**（按改动量降序）：
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/sfx/sfx-module.ts` — 双区拆分 + zoneLazy + 回区播放头策略 + 回滚音量联动
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/bgm/bgm-module.ts` — 双区拆分 + zoneLazy + 回滚音量联动
  - `packages/scene-operator-template/h5/src/components/DebugPanel.vue` — 调试面板能力增强（zone 内外可视化、本地试听字段补齐）
  - `packages/scene-operator-template/h5/src/components/AudioPanel.vue` — 持久化模型三轮迭代（v1.1 → v1.2 → v1.3 → v1.4）
  - `packages/viewer-sdk/src/types/gs.ts` — 配置类型扩展（`triggerZoneId / pauseZoneId / loadMode / unloadDelayMs / reenterPlayheadMode`）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/types.ts` — 运行时状态扩展同步（`triggerZoneId / pauseZoneId / loadMode / unloadTimerId / loadingPromise / playhead*`）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/listener/listener-module.ts` — 启动时读取本地音量偏好；适配新持久化结构
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/audio-module.ts` — 与新增字段对齐（向下游传递）
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/config-manager.ts` — 透传新增 audio 字段
  - `packages/scene-operator-template/h5/src/pages/scene-viewer/SceneViewer.vue` — 与 AudioPanel 联动微调

- **不新增任何模块 / 文件**：本期严格禁止新增模块，所有能力均在 Phase 6 已落地的模块内扩展。

---

## 关键设计

### 1. AudioZone 触发模型：单区 → 双区

#### 1.1 配置层

`AudioZoneTriggerConfig` 字段从「单 `zoneId`」扩展为「`triggerZoneId` / `pauseZoneId` / `zoneId` 三态兼容」：

```ts
interface AudioZoneTriggerConfig {
  type: 'audioZone';
  /** 兼容字段：单区时使用，等价于 triggerZoneId+pauseZoneId 同值 */
  zoneId?: string;
  /** 进入该 zone 时触发播放 */
  triggerZoneId?: string;
  /** 进入该 zone 时暂停（可与 triggerZoneId 不同，实现"进 A 播、进 B 停"） */
  pauseZoneId?: string;
}
```

#### 1.2 解析规则（`resolveZoneIds`）

```ts
const triggerZoneId = trigger.triggerZoneId ?? trigger.zoneId ?? null;
const pauseZoneId   = trigger.pauseZoneId   ?? trigger.zoneId ?? triggerZoneId;
```

**语义**：
- 只配 `zoneId` → trigger=pause=该 zone（=Phase 5 行为，向后兼容）
- 只配 `triggerZoneId` → 进入该区起播；离开**任何** pauseZone 都不暂停（pauseZoneId fallback 到 triggerZoneId，等价于离开本区暂停）
- 同时配 `triggerZoneId` 与 `pauseZoneId` → 进 A 起播、进 B 暂停（典型场景：环境音随玩家穿越多个房间切换）

#### 1.3 缺陷修复（v1.1.1）

Phase 6 实现里若用户**只**配 `triggerZoneId` 或**只**配 `pauseZoneId`，会因为 `zoneId` 兜底缺失导致触发失效。本期 `resolveZoneIds` 把 fallback 链补齐为 `?? trigger.zoneId ?? triggerZoneId`，保证至少有一个 zone 兜底。

#### 1.4 缺陷修复（v1.4.1 / 2026-05-29）：移除 pauseZoneId 反向兜底

**现象**：用户配置 `triggerZoneId` 字段名末尾误带空格 `"triggerZoneId "`，配合 sfx-module 旧版 `resolveZoneIds` 的过度 fallback 链：

```ts
// ❌ 旧实现（v1.4.0 及之前）
const triggerZoneId = trigger.triggerZoneId ?? legacyZoneId ?? trigger.pauseZoneId ?? null;
//                                                            ^^^^^^^^^^^^^^^^^^^^^
const pauseZoneId   = trigger.pauseZoneId   ?? legacyZoneId ?? triggerZoneId;
```

JSON 解析后 `trigger.triggerZoneId === undefined`，于是 fallback 走到 `trigger.pauseZoneId`，导致 `triggerZoneId === pauseZoneId === "npc1ZoneBig"`：**进 Big 起播、出 Big 停**——和"进 Small 起播、出 Big 停"的预期完全相反，且因为是「看起来工作」的反向行为，排查极慢。

**根因**：sfx-module 的 fallback 链不对称（多了一个 `?? trigger.pauseZoneId`），bgm-module 没有此 bug。

**修复**：
1. **sfx-module `resolveZoneIds` 与 bgm-module 严格对称**：仅给 `pauseZoneId` 时**视为配置错误**，不让 pause 反向充当 trigger，触发返回 `null`：

   ```ts
   // ✅ v1.4.1
   const triggerZoneId = trigger.triggerZoneId ?? trigger.zoneId ?? null;
   const pauseZoneId   = trigger.pauseZoneId   ?? trigger.zoneId ?? triggerZoneId;
   ```

2. **bgm-module / sfx-module create 阶段**：当 `trigger.type=audioZone` 但 `triggerZoneId` 解析不到时，打印 `console.warn` 并 dump 原始 trigger 对象，下次拼写错误（含尾随空格类）能立刻在控制台看到。

**教训**：**"过度 fallback"是反直觉的隐性 bug 温床**。当字段名敏感（如带空格、大小写）时，宽松 fallback 会让"看起来工作但行为反"的 bug 难以排查。改进原则：fallback 链应只覆盖**明确的兼容场景**（如 legacy 单字段），不应跨越「不同语义维度」（trigger vs pause）反向兜底。

记入 `evolve/corrections.md`（见 §7）。

---

### 2. `loadMode = 'zoneLazy'` 懒加载

#### 2.1 三种加载模式

| `loadMode` | 行为 | 适用场景 |
|---|---|---|
| `always`（默认） | `init` 阶段立即 `loadAsync`，加载完成后即可起播 | BGM、固定环境音 |
| `zoneLazy` | 仅当玩家进入 `triggerZoneId` 才发起加载；离开 `pauseZoneId` 后经 `unloadDelayMs`（默认 15000ms）卸载 buffer | 大体量、低概率进入区域的环境音（如远端水池、二楼音乐厅） |
| `eager` | 预留字段（不实现） | — |

#### 2.2 BGM/SFX 公用核心算子

两个模块在 `init` 中各自维护四个闭包：

```ts
const ensureTrackLoaded = (track) => Promise<void>;  // 幂等 + 复用 loadingPromise
const playWhenReady     = (track, restart=false) => void; // 串联 unlock/load/play
const scheduleUnload    = (track) => void;           // zoneLazy 离区延迟卸载
const unloadTrack       = (track) => void;           // buffer/source 置空、ready=false
```

**关键约束**：
- `zoneLazy` 必须配套 `trigger.type === 'audioZone'`，否则 `resolveLoadMode` 警告并降级为 `always`
- `unloadDelayMs <= 0` 立即卸载；其它值兜底为 `Math.max(0, value)`
- `unloadTimerId` 必须在 dispose / play / re-enter 时显式清理，避免延迟回调在已 dispose 的 state 上执行

---

### 3. SFX 回区播放头策略（v1.2.0）

新增配置 `reenterPlayheadMode`，决定从 zone 离开后再次进入时音频从哪开始播：

| 模式 | 行为 |
|---|---|
| `restart`（默认） | 从 0 重新播 |
| `resume` | 从离开瞬间的 playhead 续播 |
| `continuous` | 把"离开 → 重入"期间也按时间累加（仿"声音一直在跑、只是被消音"） |

实现要点：
- 每次离开记录 `zoneLeftAtContextTime = audioContext.currentTime` 与当时的 `playheadSeconds`
- 重入时根据模式计算新的起播位置：
  - `resume` → `playheadSeconds`
  - `continuous` → `playheadSeconds + (currentTime - zoneLeftAtContextTime)`，再按 loop 取模归一
  - `restart` → 重置为 0
- 通过 `setInternalProgress` 写入 `THREE.Audio` 的内部 `_progress`，配合 `playbackRate` 起播

> 注：`THREE.Audio` 没有官方"指定起播位置"API，本实现走内部字段属于受控 hack，需在 three 升版本时复测。

---

### 4. ⚠️ 错误尝试与回滚：音量联动播放策略

#### 4.1 上线（v1.x，约 20:00）

为了实现"音量=0 时不浪费 buffer / 不占解码线程"，BGM/SFX 模块曾经在 `triggerAlwaysTracks` 与 `applyMasterVolume` 中加入条件：

```ts
// ❌ 已回滚的实现
const canAutoPlay = listenerState.bgmMasterVolume > 0 && !listenerState.muted;
if (track.config.trigger.type === 'always' && canAutoPlay) {
  playWhenReady(track);
}
```

并在 `applyMasterVolume` 里追加"主音量从 0 抬升时自动补播 always 轨道"。

#### 4.2 现象（20:30 用户反馈）

- 用户首次进场 + 本地无偏好 / 读取失败 → `bgmMasterVolume` 默认 0 → BGM 不播
- 表现为「等点开音频面板才开声」，与产品预期"刷新即播"严重不符

#### 4.3 决策与回滚（v1.2.0 BGM / v1.4.0 SFX，20:44）

**新口径**：**音量只影响响度，不影响加载/播放/卸载**。

回滚改动：
- `bgm-module.ts` / `sfx-module.ts`：`triggerAlwaysTracks` 恢复"加载完即播"，`applyMasterVolume` 删除自动补播分支
- `listener-module.ts`：保留"启动时读取本地音量偏好"这一点（v0.2.0），它本身正确，错的是 BGM/SFX 模块据此推断"是否播放"
- 配套规则沉淀至 `.codebuddy/memory/daily/2026-05-29.md` 的「20:44 回滚音量联动播放策略」条目

#### 4.4 教训沉淀

> "音量"属于**渲染层参数**，"是否播放"属于**生命周期参数**，两者跨层耦合会让初始化时序变得难以追踪（哪个先 ready 决定行为）。后续设计音频/视频/动画类参数时，应保持「响度/可见度」与「生命周期开关」的正交性。

记入 `evolve/corrections.md`（待迁移）。

---

### 5. AudioPanel 持久化模型三轮迭代

| 版本 | 持久化字段 | 关 / 开 行为 | 缺陷 |
|---|---|---|---|
| v1.2.0 | `{ bgmEnabled, sfxEnabled, bgmVolume, sfxVolume, muted, panelVisible }` | 显式开关 | 字段过多、与产品口径冲突（不应记忆静音/面板显隐） |
| v1.3.0 | `{ bgmVolume, sfxVolume }` | "音量=0 ↔ 关" 隐式语义 | **关开关时音量被覆盖为 0**，刷新后丢失原音量 |
| v1.4.0 | `{ bgmEnabled, bgmVolume, sfxEnabled, sfxVolume }` | 开关与音量解耦 | ✅ 解决 P0 缺陷 |

#### 5.1 v1.4.0 设计要点

- `bgmVolume` / `sfxVolume` **始终是「用户最近一次设置过的有效音量」**，不被开关污染
- 关闭开关：`setBgmMasterVolume(0)` 下发引擎，**不动 `bgmLastEnabledVolume`**
- 打开开关：从 `bgmLastEnabledVolume` 恢复音量，下发引擎
- 滑动音量：仅在 `volume > 0` 时刷新 `lastEnabledVolume`，避免拖到 0 后污染恢复值
- 持久化触发器：`watch([enabled×2, lastEnabledVolume×2])`（不再 watch `bgmMasterVolume`，避免引擎主音量变化反向写本地）
- 兼容旧版本 v1.3：缺 `enabled` 字段时按 `volume > 0` 推断，无破坏性升级

#### 5.2 listener-module 同步

`readPersistedAudioMasterVolumes` 升级为：

```ts
const enabled = parsed.bgmEnabled ?? (parsed.bgmVolume > 0);  // 兼容老版本
result.bgmMasterVolume = enabled ? clamp01(parsed.bgmVolume / 100) : 0;
```

保证启动时引擎主音量与面板显示一致：
- 关 → 主音量 0（通道静音，但 `lastEnabledVolume` 还在）
- 开 → 主音量为持久化值

---

### 6. DebugPanel 联动增强

紧跟 Phase 6 落地的「🔊 音频」分区，本期补齐：

- **本地试听**字段补齐：在 `kind=3d` + `target=sfx` 时显示 `triggerZoneId / pauseZoneId / refDistance / rolloffFactor / maxDistance / distanceModel` 表单，所有字段透传给 `loadAndPlayLocal`
- **AudioZone 列表**新增「玩家是否在内」实时点（200ms 节流），从 `getDebugSnapshot.playerInsideZones` 读取
- **当前 tracks 列表**追加 `local: true/false` 标识，区分 metajson 配置 vs 本地上传
- **回区策略字段**在 SFX 行展示（restart/resume/continuous 短码徽章）

---

## 交付物

| 文件 | 主要追加版本 | 行数变化 |
|---|---|---|
| `sfx-module.ts` | v1.0.0 → v1.4.1（+4 个版本） | +311 / -59 |
| `bgm-module.ts` | v1.0.0 → v1.2.1（+3 个版本） | +210 / -38 |
| `DebugPanel.vue` | 调试能力增强 | +376 / -27 |
| `AudioPanel.vue` | v1.0.0 → v1.4.0（+4 个版本） | +196 / -38 |
| `gs.ts`（types） | audio 配置字段扩展 | +42 / -7 |
| `audio/types.ts` | v0.4.0 → v0.6.0 | +20 / -3 |
| `listener-module.ts` | v0.1.0 → v0.3.0 | +53 / -2 |
| `audio-module.ts` | 主版本不变（v1.4.0），透传字段对齐 | +4 / -1 |
| `config-manager.ts` | 透传 audio 字段 | +19 / -3 |
| `SceneViewer.vue` | AudioPanel 联动微调 | +42 / -8 |

> 总计 ~1177 insertions / ~88 deletions，10 个文件。

---

## 验证方式

| # | 步骤 | 通过标准 |
|---|---|---|
| 1 | tsc / vue-tsc | 0 error |
| 2 | ESLint：先 `eslint --fix`，再 `eslint --check --max-warnings=0` | 0 ERROR |
| 3 | **P0 缺陷复现**：BGM 设为 60% → 关闭开关 → 刷新 → 打开开关 | 引擎主音量恢复为 60%（**不**重置为 100） |
| 4 | 关闭 SFX → 刷新 → SFX 开关持久化为 off；引擎 sfxMaster=0 | OK |
| 5 | 关闭再打开开关无延迟 | 立即响 |
| 6 | 老版本 v1.3 持久化数据（仅 `{bgmVolume, sfxVolume}`）首次进入新版本 | 自动按 `volume > 0` 推断 enabled，无报错、无数据丢失 |
| 7 | metajson 配置 `triggerZoneId=A`、`pauseZoneId=B`：进 A 起播、进 B 暂停 | 行为正确 |
| 8 | metajson 仅配 `zoneId`（Phase 5 兼容写法）：进区播、离区暂停 | OK |
| 9 | 配 `loadMode=zoneLazy`：首次进入 `triggerZoneId` 触发加载 + 起播；离开后 `unloadDelayMs` 后卸载 buffer | DebugPanel 中 `ready: false`，再次进入会重新加载 |
| 10 | SFX `reenterPlayheadMode=resume`：进 → 出 → 1 秒后再进，从离开点续播 | OK |
| 11 | SFX `reenterPlayheadMode=continuous`：进 → 出 5 秒 → 再进，等价于"声音一直在跑被消音" | playhead = leavePlayhead + 5s（loop 取模） |
| 12 | **回滚验证**：本地无任何持久化（首次进场 / 隐私模式）→ 引擎 master=1（默认），BGM 应自动播放 | **不再**因 master=0 不播；与 Phase 6 末尾错误版本对照通过 |
| 13 | 持久化主音量 0 但 enabled=true（极端边界）→ 引擎 master=0 不播 | 符合"音量决定响度"语义；产品口径上不算缺陷 |
| 14 | DebugPanel 上传本地 mp3 → 选 `kind=3d sfx zoneId=zone_garden_pool` | 进区可听到 3D 衰减；不在区时静音 |
| 15 | iOS Safari 真机 | 首次手势后 AudioContext 解锁；本地持久化 + zone 触发均工作 |
| 16 | **v1.4.1 反向兜底回归**：故意写错字段为 `triggerZoneId ` (带尾随空格)，仅设 `pauseZoneId` | console 出现 `trigger.type=audioZone 但解析不到 triggerZoneId` warn；不再"进 pause 区起播" |
| 17 | 仅设 `triggerZoneId`（无 `pauseZoneId` / `zoneId`） | pauseZoneId fallback 到 triggerZoneId；进出同区起停 |

---

## 验收标准（DoD）

- ✅ tsc / vue-tsc / eslint 全通过
- ✅ P0 缺陷（关→刷新→开 音量重置为 100）已修复
- ✅ 回滚错误的"音量联动播放策略"，BGM/SFX 在 master=0 时仍然加载并起播（音量只决定响度）
- ✅ AudioZone 双区配置（trigger/pause 拆分）行为符合表格预期
- ✅ `loadMode=zoneLazy` 离区延迟卸载、回区重新加载链路可用
- ✅ SFX 三种回区播放头策略（restart/resume/continuous）表现正确
- ✅ 持久化模型对老版本 v1.3 数据零破坏迁移
- ✅ 所有变更文件 `@changelog` + `@author` 完整，版本号单调递增
- ✅ Daily 日志（`.codebuddy/memory/daily/2026-05-29.md`）记录两次关键决策（"回滚音量联动" / "P0 持久化重构"）

---

## 风险与注意

- **风险 1（持久化迁移）**：v1.3 → v1.4 字段升级走"读侧兼容"，**没有**主动迁移老数据。极端边界：v1.3 用户曾经把音量拖到 0（=关闭），新版本读到的 `enabled=false, volume=100`（fallback），与原意"关闭"一致，无副作用。但这条路径需要在 QA 时显式验证。

- **风险 2（音量联动回滚副作用）**：回滚后，`master=0` 的轨道仍会被 `decodeAudioData`，会消耗少量内存。本项目场景中 BGM ≤ 3 条、SFX ≤ 10 条，单条解码 < 5MB，可接受；若未来场景音轨数量级跃升（>50），需在 module 层重新引入"按需加载"，但**应通过 `loadMode=zoneLazy` 表达，而不是耦合音量**。

- **风险 3（zoneLazy 加载抖动）**：玩家在 trigger/pause zone 边界反复跨越，可能触发"加载 → 卸载倒计时 → 取消 → 加载"震荡。当前实现通过 `loadingPromise` 复用 + `clearUnloadTimer` 在 `playWhenReady` / `handleZoneEnter` 时主动清理来抑制，但极端高频跨越（< 100ms）下仍可能出现 buffer 反复回收。如果 QA 中发现，需要在 `unloadTrack` 之前再加一道"是否仍在 trigger zone 内"的二次确认。

- **风险 4（reenterPlayheadMode `continuous` 走 hack 字段）**：依赖 `THREE.Audio._progress` 私有字段；three 升版可能改名。已在代码注释标记，并在测试方案 #10/#11 兜底验证。

- **风险 5（持久化 watch 风暴）**：v1.4 把 watch 源从 `[bgmMasterVolume, sfxMasterVolume]` 改为 `[enabled×2, lastEnabledVolume×2]`。极端情况：用户疯狂拖动滑块时每次 input 都会 `localStorage.setItem`。当前已通过 `clampVolume` + `volume > 0` 判定限制写入频率，未观察到性能问题；如未来发现，可加 200ms 节流。

- **注意（错误尝试沉淀）**：本期 §4 的"音量联动播放策略"是一次失败的设计尝试，已通过 daily 日志 + 进化记忆条目保存。下次设计跨"渲染参数"与"生命周期参数"的联动时，必须复盘此条记忆。

---

## 后续展望（不在本期）

- 在 `evolve/corrections.md` 沉淀 EVOL-20260529-XXX 条目，记录"音量与生命周期解耦"原则
- 沉淀 EVOL-20260529-002 条目（v1.4.1）：**"过度 fallback 链是反直觉 bug 温床"**——跨语义维度的字段不应互相兜底
- 考虑给 BGM 也加 `reenterPlayheadMode`（目前仅 SFX 支持）
- iOS Safari 冷启动静音预热（前一轮对话讨论过的"100ms 静音 buffer 预热"方案）— 排期待定
- 进场启动屏 / "Click to Start" 引导层（解决浏览器 autoplay 限制带来的"首次刷新沉默 1~2 秒"体验问题）— 与产品确认 UI 后再实施
