# Phase 3 — BGM 子模块（2D + always 触发）

> **依赖**：Phase 2（audioModule 骨架；listenerModule 已挂相机；AudioContext 解锁）
> **下一阶段**：Phase 4 SFX 子模块

## 目标

- 引入 `bgmModule`（priority=72），让带 `trigger:{type:'always'}` 的 BGM 在 AudioContext 解锁后自动播放。
- 暴露第一批面向业务的静态 API：`playBgm(id)` / `pauseBgm(id)` / `stopBgm(id?)` / `setBgmVolume(id, v)` / `setBgmMasterVolume(v)` / `setMuted(m)`。
- BGM 全部采用 `THREE.Audio`（2D，无空间属性）。

## 范围

- **新增**：`audio/bgm/bgm-module.ts`
- **修改**：
  - `audio/types.ts` — 追加 `BgmState` / `BgmTrackRuntime`
  - `audio/audio-module.ts` — `init` 内按 `audio.bgm?.length > 0` 注册 bgmModule；新增 thin-wrapper 静态 API（转发到 listenerModule / bgmModule，统一对外门面）
- **不涉及**：SFX、AudioZone、Vue 面板；metajson 仅本地自测使用 dummy URL

## 关键设计

### 1. 三态播放守卫

播放真正发生的条件必须同时满足：`unlocked && ready && shouldPlay`。
- `unlocked` — AudioContext 已 resume
- `ready` — `AudioLoader.loadAsync` 完成并 `setBuffer`
- `shouldPlay` — 用户主动请求 / always 自动 / zone enter（Phase 5）置位

任一未达成时 `play()` 不调用，避免「在 suspended ctx 上 play 报警」与「buffer 未就绪静默失败」。

### 2. 加载策略：fire-and-forget

- `init` 内 `for cfg of bgms` 同步创建所有 `THREE.Audio` 实例（先 setLoop / setVolume，后异步 setBuffer）
- `loader.loadAsync(url)` 不 `await`（不阻塞 SceneManager.bootstrap）
- 加载失败 → `console.warn` + 跳过，不影响其他音轨
- 加载完成回调里若 `shouldPlay` 已为 true，立即触发一次 `playWhenReady`（处理"先解锁再加载完"的时序）

### 3. AudioContext 解锁联动

bgmModule 自己再注册一次解锁监听（`addEventListener('statechange', ...)` + `pointerdown` once），与 listenerModule 解锁互不干扰；解锁回调里：
- 把 `audio.bgm[]` 中所有 `trigger.type==='always' && (autoPlay ?? true)` 的 track 置 `shouldPlay=true` 并触发 playWhenReady
- 把 `pendingPlay: Set<string>` 队列里之前等解锁的 track 全部触发

### 4. 音量层级实现

每条 track `audio.setVolume(trackVolume * listenerState.bgmMasterVolume)`；`listenerModule.setBgmMasterVolume` 调用 `bgmModule.applyMasterVolume(ctx, v)` 一次重算所有 track gain；`muted` 与 `masterVolume` 在 listener.gain 上统一处理（Phase 2 已完成）。

### 5. Zone 触发占位接口（Phase 5 实际驱动）

为后续 Phase 5 预留：
- `handleZoneEnter(ctx, zoneId)` — 遍历 `zoneId === zoneId` 的 track 置 shouldPlay 并 play
- `handleZoneLeave(ctx, zoneId)` — pause（保留进度，下次 enter 续播）

本 Phase 不主动调用，仅暴露接口；不引入轮询。

### 6. audioModule 静态 API 门面

audioModule 上新增 thin wrapper，调用方只需 import `audioModule` 一个对象：
- `audioModule.playBgm(ctx, id)` → `bgmModule.play(ctx, id)`
- `audioModule.stopBgm(ctx, id?)` → `bgmModule.stop(ctx, id)`
- `audioModule.setBgmMasterVolume(ctx, v)` → `listenerModule.setBgmMasterVolume(ctx, v)` + `bgmModule.applyMasterVolume(ctx, v)`
- `audioModule.setMuted(ctx, m)` → `listenerModule.setMuted(ctx, m)`

## 交付物

- `audio/bgm/bgm-module.ts`（新增）
- `audio/types.ts`（追加 BGM 相关类型）
- `audio/audio-module.ts`（追加 bgmModule register 分支 + 4 个 thin-wrapper 静态 API；`@changelog` 新增 v1.1.0 条目）
- 所有新增 / 修改文件 `@changelog` + `@author` 维护到位

## 验证方式

| # | 步骤 | 通过标准 |
|---|---|---|
| 1 | tsc --noEmit | 0 error |
| 2 | metajson 配 1 条 always BGM（loop:true, volume:0.6），进入场景 + 任意点击 | 听到 BGM；控制台见 `[BgmModule] init done: 1 tracks queued`、解锁后见加载完成日志 |
| 3 | 控制台调 `audioModule.stopBgm(ctx, 'main')` | BGM 停止 |
| 4 | 控制台调 `audioModule.playBgm(ctx, 'main')` | BGM 从头开始播放 |
| 5 | 控制台调 `audioModule.setBgmMasterVolume(ctx, 0.2)` | 音量明显变小（不是静音） |
| 6 | 控制台调 `audioModule.setMuted(ctx, true)` → `false` | 立即静音 → 立即恢复（恢复到主音量 0.2） |
| 7 | metajson 配错误 url | 控制台 warn；其他正确 BGM 仍可播；不抛异常阻塞 |
| 8 | 解锁前先调 `audioModule.playBgm(ctx, 'main')` | track 进 pendingPlay 队列；点击解锁后自动开始播放 |
| 9 | 销毁场景（unregister audioModule） | 所有 BGM 停止；无 ctx 残留 |
| 10 | metajson 不配 audio.bgm | 不 register bgmModule；`audioModule.playBgm` 调用因 assertModuleRegistered 抛错（符合预期） |

## 验收标准（DoD）

- ✅ tsc 通过；无 console.error
- ✅ always BGM 在解锁后自动播放；loop 生效
- ✅ 4 个 audioModule 静态 API（playBgm/stopBgm/setBgmMasterVolume/setMuted）行为正确
- ✅ 加载失败不阻塞其他音轨；不阻塞 launch
- ✅ unregister 后所有 audio.disconnect + 监听解绑
- ✅ `@changelog` + `@author` 完整

## 风险与注意

- **风险 1**：`THREE.Audio.play()` 在 ctx suspended 时静默失败（不抛错），易掩盖问题。三态守卫已规避；联调若发现"无声"，先看控制台 `[BgmModule]` 日志中 `unlocked / ready` 状态。
- **风险 2**：`audio.disconnect()` 在 buffer 未加载时调用安全（THREE 内部处理 null 节点）；dispose 仍按"stop → disconnect → clear map"顺序保持习惯。
- **风险 3**：`AudioContext.statechange` 在已 running 状态注册不会立即触发；启动时显式判断 `state==='running'` 直接走 unlock 分支。
- **注意**：BGM 不挂 audioGroup（2D 无空间含义）；audioGroup 只装 3D PositionalAudio holder（Phase 4）。
