# Phase 4 — SFX 子模块（2D + 3D PositionalAudio）

> **依赖**：Phase 3（BGM 已跑通；audioModule 门面 API 与三态守卫已建立）
> **下一阶段**：Phase 5 AudioZone 触发联动

## 目标

- 引入 `sfxModule`（priority=73），支持 2D 与 3D 两种音效。
- 3D 音效用 `THREE.PositionalAudio` 挂在 holder Group 上（holder 挂到 audioGroup），实现距离衰减 + HRTF 声像。
- 暴露静态 API：`playSfx(id)` / `stopSfx(id?)` / `setSfxVolume(id, v)` / `setSfxMasterVolume(v)`。
- 验证 always 触发的 3D SFX：玩家走近变响、远离变弱、左右声道随相机姿态切换。

## 范围

- **新增**：`audio/sfx/sfx-module.ts`
- **修改**：
  - `audio/types.ts` — 追加 `SfxState` / `SfxTrackRuntime`
  - `audio/audio-module.ts` — `init` 内按 `audio.sfx?.length > 0` 注册 sfxModule；新增 thin-wrapper 静态 API（playSfx/stopSfx/setSfxMasterVolume）
- **不涉及**：AudioZone 实际驱动（仅留 handleZoneEnter/Leave 接口）、Vue 面板

## 关键设计

### 1. 双轨创建分支

按 `cfg.kind`：

- **2D**：`new THREE.Audio(listener)` —— 不 add 到任何 Object3D，gain 链接 listener.gain
- **3D**：
  1. `new THREE.PositionalAudio(listener)` 配置 `setRefDistance / setRolloffFactor / setMaxDistance / setDistanceModel`
  2. 创建 `holder = new THREE.Group()`，`holder.name = 'SfxHolder:<id>'`
  3. 决定 `holder.position`：
     - 优先 `cfg.position`（自定义世界坐标）
     - 否则若 `cfg.trigger.type==='audioZone'`，定位到对应 zone 的 `center`（Phase 5 才能拿到 zones，本 Phase 若 zone 不可用就用 (0,0,0) 兜底并 warn）
     - 否则 (0,0,0) + warn
  4. `holder.add(positionalAudio)` 后 `audioGroup.add(holder)`
  5. holder 引用存到 runtime，方便 dispose 时一次性 `removeFromParent` + dispose audio

**复用 BGM 的三态守卫与加载策略**（unlocked / ready / shouldPlay；fire-and-forget loadAsync），保持心智一致。

### 2. SfxTrackRuntime 类型

```typescript
export interface SfxTrackRuntime {
  id: string;
  audio: THREE.Audio | THREE.PositionalAudio;
  kind: '2d' | '3d';
  /** 仅 3D 持有；2D 为 null */
  holder: THREE.Group | null;
  trackVolume: number;
  ready: boolean;
  shouldPlay: boolean;
  zoneId: string | null;
  config: AudioSfxConfig;
}

export interface SfxState {
  tracks: Map<string, SfxTrackRuntime>;
  unlocked: boolean;
  pendingPlay: Set<string>;
}
```

### 3. 衰减参数默认值（与 Web Audio 默认一致）

- `refDistance` 默认 1（米；refDistance 内为最大音量）
- `rolloffFactor` 默认 1
- `maxDistance` 默认 10000（基本无穷远）
- `distanceModel` 默认 `'inverse'`（最自然的衰减曲线）

这些默认值暴露给 cfg；用户可在 metajson 内 per-track 覆盖。

### 4. always 自动播放触发

与 BGM 一致：解锁后扫描 `audio.sfx[]`，对 `trigger.type==='always' && (autoPlay ?? false)` 的 track 置 shouldPlay 并 playWhenReady。

> **注意**：SFX 的 `autoPlay` 默认 `false`（与 BGM 默认 `true` 不同）；SFX 的典型使用是 zone 触发，避免大量 SFX 全场齐响。

### 5. 性能与并发上限

- 单条 SFX 同时只能有 1 个 active source（`THREE.Audio.play()` 默认 stop+restart）；本 Phase 不实现 polyphony（同一 SFX 多次重叠播放），如需 → Phase 6+ 用 SfxPool 模式扩展。
- `update` 仍为 noop；`PositionalAudio` 的 panner 节点由 Three.js 在每帧 render 前内部更新（基于 holder.matrixWorld 与 listener.matrixWorld）。

### 6. dispose 顺序

```
1. tracks.forEach: audio.stop()/disconnect() → holder?.removeFromParent()
2. tracks.clear()
3. unlock 监听解绑
4. removeModuleState
```

audioGroup 的 clear 由 audioModule 父级负责（保险层级）。

### 7. audioModule 静态 API 门面追加

- `audioModule.playSfx(ctx, id)` → `sfxModule.play(ctx, id)`
- `audioModule.stopSfx(ctx, id?)` → `sfxModule.stop(ctx, id)`
- `audioModule.setSfxMasterVolume(ctx, v)` → `listenerModule.setSfxMasterVolume(ctx, v)` + `sfxModule.applyMasterVolume(ctx, v)`

## 交付物

- `audio/sfx/sfx-module.ts`（新增）
- `audio/types.ts`（追加 SFX 类型）
- `audio/audio-module.ts`（追加 register 分支 + 3 个 thin-wrapper 静态 API；`@changelog` 新增 v1.2.0 条目）
- 所有新增 / 修改文件 `@changelog` + `@author` 维护到位

## 验证方式

| # | 步骤 | 通过标准 |
|---|---|---|
| 1 | tsc --noEmit | 0 error |
| 2 | metajson 配 1 条 always 2D SFX（如点击音效环境噪音 loop） | 解锁后听到全场恒定音量 |
| 3 | metajson 配 1 条 always 3D SFX，position=(0,1,0) | 玩家移到 (0,1,0) 附近 → 最响；远离至 maxDistance 外 → 几乎无声 |
| 4 | 转动相机 / 玩家面向左方，3D 音源在右后方 | 右声道明显大于左声道（HRTF 声像） |
| 5 | 调 `audioModule.setSfxMasterVolume(ctx, 0.3)` | 所有 SFX 音量按比例减小（BGM 不受影响） |
| 6 | 调 `audioModule.setMuted(ctx, true)` | BGM + SFX 同时静音；`false` 同时恢复 |
| 7 | rolloffFactor=4 + refDistance=2 | 比默认衰减更陡：稍微远离即明显减弱 |
| 8 | distanceModel='linear' + maxDistance=10 | 在 10m 外完全静音；曲线呈线性 |
| 9 | 销毁场景 | scene 中 audioGroup 下 SfxHolder:* 全部移除 |
| 10 | metajson 配 trigger.type='audioZone' 但 zone 此时不存在（Phase 4 还没引入 zone） | warn 一次、holder 定位 (0,0,0)；不阻塞其他 SFX |

## 验收标准（DoD）

- ✅ tsc 通过；无 console.error
- ✅ 2D / 3D 两种 kind 行为符合预期（无空间 vs 距离衰减 + HRTF）
- ✅ holder 节点在 audioGroup 下层级正确（DevTools 可见 `AudioGroup → SfxHolder:waterfall → PositionalAudio`）
- ✅ Master / Track / Muted 三层音量正确联动（BGM 与 SFX 互不串扰）
- ✅ unregister 后无残留节点 / 监听
- ✅ `@changelog` + `@author` 完整

## 风险与注意

- **风险 1（关键）**：`THREE.PositionalAudio` 的 panner 依赖 `audioObj.matrixWorld` 与 `listener.matrixWorld`；二者必须随 holder.add(audio) + audioGroup.add(holder) + scene.add(audioGroup) + camera.add(listener) 这条层级链路保持一致。本 Phase 已确保。
- **风险 2**：iOS Safari 上 PositionalAudio 在 ctx suspended 时调 setBuffer/play 会静默失败；三态守卫已规避。
- **风险 3**：`distanceModel='exponential' + rolloffFactor` 设错（>=1 且 ref 太小）会导致音量瞬间衰减到 0，听感像"没声音"；联调若遇到先把 rolloffFactor=1 + refDistance=3 校准基线。
- **风险 4（YAGNI 不实现）**：单条 SFX 重复触发当前会 stop+restart（THREE 默认），不做 polyphony。如业务需要击打重叠音效，Phase 6 可扩展 SfxPool。
- **注意**：3D SFX 的 holder 用 `THREE.Group` 而非直接挂 audioGroup —— 一是便于 dispose 时整体移除，二是为未来"跟随 NPC/物体"留扩展点（把 holder 设为 NPC.position 即可）。
