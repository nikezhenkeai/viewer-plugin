/**
 * @changelog
 * | 版本   | 变更说明                                                                                                | 关联                                                                            |
 * | v1.0.0 | Phase3：新增 BgmModule（2D BGM、三态守卫、always 自动播放、门面 API）                                    | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-3-bgm-2d                  |
 * | v1.1.0 | AudioZone 增强：支持 trigger/pause 双区触发与 zoneLazy 懒加载+离区延迟卸载                               | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-6-panels-and-docs         |
 * | v1.2.0 | 外部 API 复用 init 闭包工具（state.helpers），消除 play/handleZoneLeave 的重复加载/卸载实现              | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-7-zone-lazy-and-prefs-fix |
 * | v1.2.1 | create 阶段缺 triggerZoneId 时 warn，与 sfx-module 对齐排查体验                                          | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-7-zone-lazy-and-prefs-fix |
 * | v2.0.0 | Breaking 重构：合并 GameContext 进 EngineContext —— 删 `import { GameContext }`、`create` 改用 ctx:EngineContext 直接读 configManager（不再依赖 engineCtx 第三参）、`init/dispose` 中 `context.gameContext` 二级访问改为直接使用 ctx；所有外部 API ctx 类型改为 EngineContext | REQ: merge-game-context-into-engine-context TECH: thirdroom 对齐 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { AudioConfig, AudioLoadMode, AudioZoneTriggerConfig } from '../../../../../types/gs';
import type { IEngineModule, EngineContext, ModuleLoader, ConfigManagerLike } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { BgmHelpers, BgmState, BgmTrackRuntime, ListenerState } from '../types';
import { listenerModule } from '../listener/listener-module';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function getTrackGain(track: BgmTrackRuntime, listenerState: ListenerState): number {
  return track.trackVolume * listenerState.bgmMasterVolume;
}

type ThreeAudioInternal = THREE.Audio & {
  buffer?: AudioBuffer | null;
  source?: AudioBufferSourceNode | null;
};

function resolveZoneIds(trigger: AudioZoneTriggerConfig): { triggerZoneId: string | null; pauseZoneId: string | null } {
  const triggerZoneId = trigger.triggerZoneId ?? trigger.zoneId ?? null;
  const pauseZoneId = trigger.pauseZoneId ?? trigger.zoneId ?? triggerZoneId;
  return { triggerZoneId, pauseZoneId };
}

function resolveLoadMode(
  loadMode: AudioLoadMode | undefined,
  hasAudioZoneTrigger: boolean,
  trackId: string,
): AudioLoadMode {
  const mode = loadMode ?? 'always';
  if (mode === 'zoneLazy' && !hasAudioZoneTrigger) {
    console.warn(
      `[BgmModule] track "${trackId}" loadMode=zoneLazy requires trigger.type=audioZone, fallback to always`,
    );
    return 'always';
  }
  return mode;
}

function getUnloadDelayMs(unloadDelayMs: number | undefined): number {
  if (typeof unloadDelayMs !== 'number' || Number.isNaN(unloadDelayMs)) return 15000;
  return Math.max(0, unloadDelayMs);
}

function tryReadState(ctx: EngineContext): BgmState | null {
  try {
    return getModule<BgmState>(ctx, bgmModule);
  } catch {
    return null;
  }
}

function tryReadListener(ctx: EngineContext): ListenerState | null {
  try {
    return getModule<ListenerState>(ctx, listenerModule);
  } catch {
    return null;
  }
}

export class BgmModule implements IEngineModule<BgmState> {
  readonly name = 'audioBgm';

  readonly priority = 72;

  create(ctx: EngineContext, _loader: ModuleLoader): BgmState {
    const listenerState = getModule<ListenerState>(ctx, listenerModule);
    const audio = (ctx.configManager as ConfigManagerLike | undefined)?.getAudioConfig?.() as AudioConfig | undefined;

    const tracks = new Map<string, BgmTrackRuntime>();
    for (const cfg of audio?.bgm ?? []) {
      const trackVolume = clamp01(cfg.volume ?? 1);
      const trackAudio = new THREE.Audio(listenerState.listener);
      trackAudio.setLoop(cfg.loop ?? true);
      trackAudio.setVolume(trackVolume * listenerState.bgmMasterVolume);

      if (tracks.has(cfg.id)) {
        console.warn(`[BgmModule] duplicate track id "${cfg.id}" found, overwrite previous track`);
      }

      const zoneIds = cfg.trigger.type === 'audioZone' ? resolveZoneIds(cfg.trigger) : null;
      if (cfg.trigger.type === 'audioZone' && !zoneIds?.triggerZoneId) {
        console.warn(
          `[BgmModule] track "${cfg.id}" trigger.type=audioZone 但解析不到 triggerZoneId，` +
            `请检查 triggerZoneId / zoneId 字段拼写（含尾随空格）。trigger=`,
          cfg.trigger,
        );
      }
      const loadMode = resolveLoadMode(cfg.loadMode, cfg.trigger.type === 'audioZone', cfg.id);

      tracks.set(cfg.id, {
        id: cfg.id,
        audio: trackAudio,
        trackVolume,
        ready: false,
        shouldPlay: false,
        triggerZoneId: zoneIds?.triggerZoneId ?? null,
        pauseZoneId: zoneIds?.pauseZoneId ?? null,
        loadMode,
        unloadDelayMs: getUnloadDelayMs(cfg.unloadDelayMs),
        unloadTimerId: null,
        loadingPromise: null,
        config: cfg,
      });
    }

    return {
      tracks,
      unlocked: listenerState.listener.context.state === 'running',
      pendingPlay: new Set<string>(),
      stateChangeHandler: null,
      helpers: null,
    };
  }

  init(context: EngineContext): () => void {
    const state = getModule<BgmState>(context, bgmModule);
    const listenerState = getModule<ListenerState>(context, listenerModule);
    const audioContext = listenerState.listener.context as AudioContext;
    const loader = new THREE.AudioLoader();

    const clearUnloadTimer = (track: BgmTrackRuntime): void => {
      if (track.unloadTimerId !== null) {
        window.clearTimeout(track.unloadTimerId);
        track.unloadTimerId = null;
      }
    };

    const unloadTrack = (track: BgmTrackRuntime): void => {
      clearUnloadTimer(track);
      state.pendingPlay.delete(track.id);
      track.shouldPlay = false;
      if (track.audio.isPlaying) {
        track.audio.stop();
      }
      const audio = track.audio as ThreeAudioInternal;
      audio.source = null;
      audio.buffer = null;
      track.ready = false;
    };

    const ensureTrackLoaded = (track: BgmTrackRuntime): Promise<void> => {
      if (track.ready) return Promise.resolve();
      if (track.loadingPromise) return track.loadingPromise;

      track.loadingPromise = loader
        .loadAsync(track.config.url)
        .then((buffer) => {
          track.audio.setBuffer(buffer);
          track.ready = true;
          console.log(`[BgmModule] loaded: ${track.id}`);
        })
        .catch((err) => {
          console.warn(`[BgmModule] load failed: ${track.id}`, err);
          throw err;
        })
        .finally(() => {
          track.loadingPromise = null;
        });

      return track.loadingPromise;
    };

    const scheduleUnload = (track: BgmTrackRuntime): void => {
      if (track.loadMode !== 'zoneLazy') return;
      clearUnloadTimer(track);
      if (track.unloadDelayMs <= 0) {
        unloadTrack(track);
        return;
      }
      track.unloadTimerId = window.setTimeout(() => {
        track.unloadTimerId = null;
        if (!track.shouldPlay) {
          unloadTrack(track);
        }
      }, track.unloadDelayMs);
    };

    const playWhenReady = (track: BgmTrackRuntime, restart = false): void => {
      clearUnloadTimer(track);

      if (!state.unlocked || !track.shouldPlay) {
        if (track.shouldPlay) state.pendingPlay.add(track.id);
        return;
      }

      if (!track.ready) {
        state.pendingPlay.add(track.id);
        void ensureTrackLoaded(track)
          .then(() => playWhenReady(track, restart))
          .catch(() => {
            // keep pending for retry on next unlock
          });
        return;
      }

      if (restart && track.audio.isPlaying) {
        track.audio.stop();
      }
      if (track.audio.isPlaying) {
        state.pendingPlay.delete(track.id);
        return;
      }

      track.audio.setVolume(getTrackGain(track, listenerState));
      try {
        track.audio.play();
        state.pendingPlay.delete(track.id);
      } catch (err) {
        console.warn(`[BgmModule] play failed: ${track.id}`, err);
        state.pendingPlay.add(track.id);
      }
    };

    state.helpers = { playWhenReady, scheduleUnload } satisfies BgmHelpers;

    const triggerAlwaysTracks = (): void => {
      for (const track of state.tracks.values()) {
        if (track.config.trigger.type === 'always' && (track.config.autoPlay ?? true)) {
          track.shouldPlay = true;
          playWhenReady(track);
        }
      }
    };

    const flushPending = (): void => {
      for (const id of Array.from(state.pendingPlay)) {
        const track = state.tracks.get(id);
        if (!track) {
          state.pendingPlay.delete(id);
          continue;
        }
        playWhenReady(track);
      }
    };

    // always 轨道在 init 即开始预加载
    for (const track of state.tracks.values()) {
      if (track.loadMode === 'always') {
        void ensureTrackLoaded(track).then(() => playWhenReady(track));
      }
    }

    // 解锁监听：用 { once: true } 自清理，无需手动 remove
    let cleanupUnlock: (() => void) | null = null;
    if (audioContext.state === 'running') {
      state.unlocked = true;
      triggerAlwaysTracks();
      flushPending();
    } else {
      const requestUnlock = () => {
        audioContext.resume().catch((err) => console.warn('[BgmModule] resume failed:', err));
      };
      const onStateChange = () => {
        if (audioContext.state === 'running') {
          if (!state.unlocked) {
            state.unlocked = true;
            triggerAlwaysTracks();
            flushPending();
          }
          audioContext.removeEventListener('statechange', onStateChange);
          state.stateChangeHandler = null;
        }
      };
      state.stateChangeHandler = onStateChange;
      document.addEventListener('pointerdown', requestUnlock, { once: true });
      document.addEventListener('keydown', requestUnlock, { once: true });
      audioContext.addEventListener('statechange', onStateChange);
      cleanupUnlock = () => {
        document.removeEventListener('pointerdown', requestUnlock);
        document.removeEventListener('keydown', requestUnlock);
      };
    }

    console.log(`[BgmModule] init done: ${state.tracks.size} tracks queued`);

    return () => {
      cleanupUnlock?.();
      if (state.stateChangeHandler) {
        audioContext.removeEventListener('statechange', state.stateChangeHandler);
        state.stateChangeHandler = null;
      }
      for (const track of state.tracks.values()) {
        clearUnloadTimer(track);
      }
      state.helpers = null;
    };
  }

  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  dispose(context: EngineContext): void {
    const state = tryReadState(context);
    if (state) {
      for (const track of state.tracks.values()) {
        try {
          if (track.audio.isPlaying) track.audio.stop();
          track.audio.disconnect();
        } catch {
          // ignore
        }
      }
      state.tracks.clear();
      state.pendingPlay.clear();
    }
    removeModuleState(context, bgmModule);
  }

  play(ctx: EngineContext, id: string): void {
    assertModuleRegistered(ctx, this, 'audio.bgm');
    const state = getModule<BgmState>(ctx, bgmModule);
    const track = state.tracks.get(id);
    if (!track) {
      console.warn(`[BgmModule] play: track not found: ${id}`);
      return;
    }

    track.shouldPlay = true;
    state.helpers?.playWhenReady(track, /* restart */ true);
  }

  pause(ctx: EngineContext, id: string): void {
    assertModuleRegistered(ctx, this, 'audio.bgm');
    const state = getModule<BgmState>(ctx, bgmModule);
    const track = state.tracks.get(id);
    if (!track) {
      console.warn(`[BgmModule] pause: track not found: ${id}`);
      return;
    }

    track.shouldPlay = false;
    state.pendingPlay.delete(id);
    if (track.audio.isPlaying) track.audio.pause();
  }

  stop(ctx: EngineContext, id?: string): void {
    assertModuleRegistered(ctx, this, 'audio.bgm');
    const state = getModule<BgmState>(ctx, bgmModule);

    const stopTrack = (track: BgmTrackRuntime): void => {
      track.shouldPlay = false;
      state.pendingPlay.delete(track.id);
      if (track.audio.isPlaying) track.audio.stop();
    };

    if (id) {
      const track = state.tracks.get(id);
      if (!track) {
        console.warn(`[BgmModule] stop: track not found: ${id}`);
        return;
      }
      stopTrack(track);
      return;
    }

    for (const track of state.tracks.values()) {
      stopTrack(track);
    }
  }

  setVolume(ctx: EngineContext, id: string, value: number): void {
    assertModuleRegistered(ctx, this, 'audio.bgm');
    const state = getModule<BgmState>(ctx, bgmModule);
    const listenerState = getModule<ListenerState>(ctx, listenerModule);
    const track = state.tracks.get(id);
    if (!track) {
      console.warn(`[BgmModule] setVolume: track not found: ${id}`);
      return;
    }

    track.trackVolume = clamp01(value);
    track.audio.setVolume(getTrackGain(track, listenerState));
  }

  applyMasterVolume(ctx: EngineContext, value: number): void {
    const state = tryReadState(ctx);
    const listenerState = tryReadListener(ctx);
    if (!state || !listenerState) return;

    listenerState.bgmMasterVolume = clamp01(value);
    for (const track of state.tracks.values()) {
      track.audio.setVolume(getTrackGain(track, listenerState));
    }
  }

  handleZoneEnter(ctx: EngineContext, zoneId: string): void {
    assertModuleRegistered(ctx, this, 'audio.bgm');
    const state = getModule<BgmState>(ctx, bgmModule);

    for (const track of state.tracks.values()) {
      if (track.triggerZoneId !== zoneId) continue;
      track.shouldPlay = true;
      state.helpers?.playWhenReady(track, /* restart */ true);
    }
  }

  handleZoneLeave(ctx: EngineContext, zoneId: string): void {
    assertModuleRegistered(ctx, this, 'audio.bgm');
    const state = getModule<BgmState>(ctx, bgmModule);

    for (const track of state.tracks.values()) {
      if (track.pauseZoneId !== zoneId) continue;

      track.shouldPlay = false;
      state.pendingPlay.delete(track.id);
      if (track.audio.isPlaying) track.audio.pause();

      state.helpers?.scheduleUnload(track);
    }
  }
}

export const bgmModule = new BgmModule();
