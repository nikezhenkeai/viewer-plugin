# Phase 2 — ECS 骨架（audioModule + listenerModule）

> **依赖**：Phase 1（types/gs.ts AudioConfig；config-manager getAudioConfig）
> **下一阶段**：Phase 3 BGM 子模块

## 目标

- 引入音频模块的运行时主干：`audioModule` 主模块 + `listenerModule` 子模块。
- 不播放任何声音，只完成「容器搭建 + Listener 挂相机 + AudioContext 解锁 + 音量层级骨架」。
- 完成后 Phase 3+ 可直接用 `getModule(ctx, listenerModule).listener` 创建 Audio。

## 范围

- **新增**：
  - `audio/types.ts` — 全部子模块共享的 State 类型
  - `audio/audio-module.ts` — 主模块（priority=70）
  - `audio/listener/listener-module.ts` — 子模块（priority=71）
- **修改**：
  - `infranstructure/viewers/scene-viewer/index.ts` — export 新模块
- **不涉及**：BGM/SFX/Zone 子模块、Vue 面板、metajson、SceneViewer.vue 注册（注册放在 Phase 6 与 metajson 示例同步）

## 关键设计

### 1. `audio/types.ts` — State 共享类型

```typescript
import * as THREE from 'three';

/** AudioModule 主状态：音源容器（3D 音源 holder Group 的父节点） */
export interface AudioState {
  audioGroup: THREE.Group;   // name='AudioGroup'
}

/** ListenerModule 状态：listener + 音量/静音 flag */
export interface ListenerState {
  listener: THREE.AudioListener;
  /** 全局主音量 0-1（最终乘到 listener.gain.gain.value） */
  masterVolume: number;
  /** BGM 类音量 0-1（由 bgmModule 在 update 中乘到每条 audio.gain） */
  bgmMasterVolume: number;
  /** SFX 类音量 0-1（由 sfxModule 在 update 中乘到每条 audio.gain） */
  sfxMasterVolume: number;
  /** 全局静音（true 时 listener.gain.gain.value=0） */
  muted: boolean;
  /** AudioContext 解锁器（debug 与 dispose 用） */
  unlockHandler: (() => void) | null;
}

// BgmState/SfxState/AudioZoneState 由后续 Phase 引入
```

集中放在 `audio/types.ts` 是对齐 `light/types.ts` 的规范。

### 2. `audio/audio-module.ts` — 主模块骨架

完全镜像 `light-module.ts` v1.0.0 结构：

```typescript
export class AudioModule implements IEngineModule<AudioState> {
  readonly name = 'audio';
  readonly priority = 70;

  create(_ctx, _loader, _engineCtx?): AudioState {
    const audioGroup = new THREE.Group();
    audioGroup.name = 'AudioGroup';
    return { audioGroup };
  }

  async init(context: EngineContext): Promise<() => void> {
    const { gameContext, engine, configManager } = context;
    const audioState = getModule<AudioState>(gameContext, audioModule);

    // 1. 挂载 audioGroup → scene
    const rendererState = getModule<RendererModuleState>(gameContext, rendererModule);
    rendererState.scene.add(audioState.audioGroup);

    // 2. 读 audio 配置（鸭子类型收窄）
    const audio = (configManager as ConfigManagerLike).getAudioConfig?.() as AudioConfig | undefined;

    // 3. listenerModule 永远 register（即使 audio 为空也需要解锁 ctx，方便后期热加载）
    await engine.register(listenerModule);

    // 4. 后续 Phase 在此追加：
    //    if (audio?.bgm?.length)        await engine.register(bgmModule);
    //    if (audio?.sfx?.length)        await engine.register(sfxModule);
    //    if (audio?.audioZones?.length) await engine.register(audioZoneModule);

    console.log(`[AudioModule] init done: audioGroup mounted, sub modules = [listener]`);

    return () => {
      rendererState.scene.remove(audioState.audioGroup);
    };
  }

  update(_dt: number, _ctx: EngineContext): void {
    // noop（hot path 留给子模块）
  }

  dispose(context: EngineContext): void {
    try {
      const state = getModule<AudioState>(context.gameContext, audioModule);
      state.audioGroup.clear();
    } catch { /* unregister 链路可能已清 */ }
    removeModuleState(context.gameContext, audioModule);
  }
}

export const audioModule = new AudioModule();
```

要点：

- **`audioModule` 自身不做配置缺失兜底**：上层调用方通过 `webEngine.use(audioModule)` 表达启用意图；audio 配置缺失时只 register listener，仍能让 debug 面板上传本地文件试听（Phase 6 能力）。
- **静态 API 留空**：在 Phase 3 / 4 / 6 按需补全（`playBgm` / `setBgmMasterVolume` 等），届时再决定收口在 audioModule 还是分散到子模块。
- **不阻塞 launch**：listenerModule 的 init 不做 IO，audioModule.init 自身 await 串行结构无性能问题。

### 3. `audio/listener/listener-module.ts` — 解锁与音量基础

```typescript
export class ListenerModule implements IEngineModule<ListenerState> {
  readonly name = 'audioListener';
  readonly priority = 71;

  create(): ListenerState {
    return {
      listener: new THREE.AudioListener(),
      masterVolume: 1,
      bgmMasterVolume: 1,
      sfxMasterVolume: 1,
      muted: false,
      unlockHandler: null,
    };
  }

  init(context: EngineContext): () => void {
    const { gameContext, configManager } = context;
    const state = getModule<ListenerState>(gameContext, listenerModule);

    // 1. listener 挂到主相机（viewportModule.camera）
    const viewport = getModule<ViewportModuleState>(gameContext, viewportModule);
    viewport.camera.add(state.listener);

    // 2. 读 audio.listener 配置回填初始音量 / 静音
    const audio = (configManager as ConfigManagerLike).getAudioConfig?.() as AudioConfig | undefined;
    if (audio?.listener) {
      state.masterVolume    = audio.listener.masterVolume    ?? 1;
      state.bgmMasterVolume = audio.listener.bgmMasterVolume ?? 1;
      state.sfxMasterVolume = audio.listener.sfxMasterVolume ?? 1;
      state.muted           = audio.listener.muted ?? false;
    }
    applyMasterVolume(state);  // 同步到 listener.gain

    // 3. AudioContext 一次性解锁（iOS Safari 必须）
    const ctxRef = (state.listener.context as AudioContext);
    if (ctxRef.state !== 'running') {
      const handler = () => {
        ctxRef.resume().catch(err => console.warn('[ListenerModule] resume failed', err));
      };
      state.unlockHandler = handler;
      document.addEventListener('pointerdown', handler, { once: true });
      document.addEventListener('keydown',     handler, { once: true });
    }

    console.log(
      `[ListenerModule] init done: attached to camera, master=${state.masterVolume}, ` +
      `bgm=${state.bgmMasterVolume}, sfx=${state.sfxMasterVolume}, muted=${state.muted}, ` +
      `ctx.state=${ctxRef.state}`,
    );

    return () => {
      viewport.camera.remove(state.listener);
      if (state.unlockHandler) {
        document.removeEventListener('pointerdown', state.unlockHandler);
        document.removeEventListener('keydown',     state.unlockHandler);
        state.unlockHandler = null;
      }
    };
  }

  update(_dt: number, _ctx: EngineContext): void {
    // noop（音量变化由静态 API 调用 applyMasterVolume，避免每帧多余 set）
  }

  dispose(context: EngineContext): void {
    removeModuleState(context.gameContext, listenerModule);
  }

  // ===== 静态 API（首行 assertModuleRegistered 护栏，与 ambientModule 一致）=====
  setMasterVolume(ctx: GameContext, v: number): void {
    assertModuleRegistered(ctx, this, 'audio');
    const state = getModule<ListenerState>(ctx, listenerModule);
    state.masterVolume = clamp01(v);
    applyMasterVolume(state);
  }

  setBgmMasterVolume(ctx: GameContext, v: number): void { /* 同上，state.bgmMasterVolume */ }
  setSfxMasterVolume(ctx: GameContext, v: number): void { /* 同上 */ }

  setMuted(ctx: GameContext, m: boolean): void {
    assertModuleRegistered(ctx, this, 'audio');
    const state = getModule<ListenerState>(ctx, listenerModule);
    state.muted = m;
    applyMasterVolume(state);
  }
}

function applyMasterVolume(s: ListenerState): void {
  const g = s.muted ? 0 : s.masterVolume;
  s.listener.gain.gain.value = g;   // 类音量（bgm/sfx）由各子模块在 setVolume 时联乘到自身 audio.gain
}

function clamp01(v: number): number { return Math.max(0, Math.min(1, v)); }

export const listenerModule = new ListenerModule();
```

要点：

- **listener 必须挂到主相机**：通过 `getModule(ctx, viewportModule).camera`，不直接 import scene-manager（保持 ECS 依赖洁净）。
- **音量层级实现策略**：
  - 全局主音量 / 静音 → `listener.gain.gain.value`（一次设置全场覆盖）
  - 类音量 BGM / SFX → 由 bgmModule / sfxModule 在自身 `setVolume` 中乘到每条 `audio.setVolume(...)`（Phase 3 / 4 实现）
  - 单条音轨音量 → 单独乘到 `audio.gain`
  - 最终公式：`audio.gain = trackVolume * categoryMaster * 1`（masterVolume 已经在 listener.gain 上）
- **AudioContext 解锁**：监听 `pointerdown` + `keydown` 各一次（覆盖移动端触摸 + PC 键盘）。

### 4. `infranstructure/viewers/scene-viewer/index.ts` — 导出

```typescript
export { audioModule, AudioModule } from './audio/audio-module';
export type { AudioState } from './audio/types';
// listenerModule 不强制对外（业务通过 audioModule 静态 API 间接访问）
```

### 5. 不在本 Phase 改的事

- **不改** `SceneViewer.vue` / `DebugSceneViewer.vue` 的 `webEngine.use(...)`：注册延后到 Phase 6 与 UI 同步合入，避免半成品被业务用到。
- **不写** `audioModule.playBgm` 等静态 API：Phase 3 实现 BGM 后再写，避免空壳函数。
- **不引入** `ConfigManagerLike` 修改：Phase 1 已完成。

## 交付物

- `audio/types.ts`（新增，~25 行）
- `audio/audio-module.ts`（新增，~80 行）
- `audio/listener/listener-module.ts`（新增，~110 行）
- `infranstructure/viewers/scene-viewer/index.ts`（增加 export，1-2 行）
- 所有新增文件 `@changelog` v0.1.0 / v1.0.0 + `@author`

## 验证方式

| # | 步骤 | 通过标准 |
|---|---|---|
| 1 | tsc --noEmit | 0 error |
| 2 | 在 SceneViewer 入口本地临时调用 `await webEngine.use(rendererModule).use(viewportModule).use(lightModule).use(audioModule).launch()` | 控制台依次见 `[ListenerModule] init done` + `[AudioModule] init done` |
| 3 | DevTools → Three.js Inspector / scene 树 | scene 下有 `AudioGroup`；camera 下有 `AudioListener` |
| 4 | 浏览器先未交互直接进入页面 → 再点击一次画布 | 控制台：进入时 `ctx.state=suspended`；点击后无报错；再次执行 `webEngine.audioContext.state` 应为 `running` |
| 5 | 在控制台手动调 `audioModule['__test__'] = listenerModule.setMasterVolume(gameContext, 0.5)` | 不报错（仅校验 assertModuleRegistered 通路） |
| 6 | 退出 / 销毁场景：调 `webEngine.unregister(audioModule)` | scene 中 AudioGroup 已被移除；camera.children 中 AudioListener 已被移除；document 上 pointerdown 监听被解绑 |
| 7 | metajson 不配 audio 字段 → 仍走 use(audioModule) | listener 仍 register（用于 Phase 6 本地文件测试）；不报错 |
| 8 | metajson 配 `audio.listener.muted=true` | 控制台日志 muted=true；listener.gain.gain.value === 0 |

## 验收标准（DoD）

- ✅ tsc 通过；无 console.error
- ✅ scene 树中 AudioGroup 与 camera.AudioListener 可见
- ✅ AudioContext 在首次手势后状态变为 `running`
- ✅ unregister 后所有副作用清理干净（监听器 / scene 节点 / camera 子节点）
- ✅ `@changelog` + `@author` 完整

## 风险与注意

- **风险 1（最高）**：`viewportModule` 的 camera 引用必须是**主显示相机**而非临时相机；若项目存在多相机切换，须以"当前 viewer 主相机"为准。已确认 `getModule(ctx, viewportModule).camera` 即主相机。
- **风险 2**：`THREE.AudioListener` 内部会创建 `AudioContext`；多次 `new` + 不及时 dispose 会产生多个 ctx（Chrome 限制 6 个）。本模块单例 + register/unregister 一次性创建，无此风险，但 Phase 6 本地文件测试要复用同一 listener。
- **风险 3**：`pointerdown` once 监听若用户已经交互过（场景重启动），AudioContext 已经是 running，监听不会触发 → 不写 unlockHandler。代码里加 `if (ctxRef.state !== 'running')` 守卫已规避。
- **注意**：本 Phase 完成后**不应该听到任何声音**——所有声音播放在 Phase 3+ 实现。
