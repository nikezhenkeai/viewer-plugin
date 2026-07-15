/**
 * @changelog
 * | 版本   | 变更说明                                                                                                | 关联                                                                            |
 * | v1.0.0 | Phase4：新增 SfxModule（2D/3D SFX、距离衰减、三态守卫、门面 API）                                       | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-4-sfx-2d-3d              |
 * | v1.1.0 | Phase5：audioZone 触发的 3D SFX holder 支持按 zone center 自动定位回填                                  | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone             |
 * | v1.2.0 | Phase6：新增 audioZone 回区播放头策略（restart/resume/continuous）                                      | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-6-panels-and-docs        |
 * | v1.3.0 | AudioZone 增强：支持 trigger/pause 双区触发与 zoneLazy 懒加载+离区延迟卸载                              | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-6-panels-and-docs        |
 * | v1.4.0 | 外部 API 复用 init 闭包工具（state.helpers），消除 play/handleZoneEnter/handleZoneLeave 的重复实现       | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-7-zone-lazy-and-prefs-fix |
 * | v1.4.1 | resolveZoneIds 严格化（移除 pauseZoneId 反向兜底）+ 配置缺 triggerZoneId 时 warn，修复"进 pause 区起播" | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-7-zone-lazy-and-prefs-fix |
 * | v2.0.0 | Breaking 重构：合并 GameContext 进 EngineContext —— 删 `import { GameContext }`、`create` 改用 ctx:EngineContext 直接读 configManager（不再依赖 engineCtx 第三参）、`init/dispose` 中 `context.gameContext` 二级访问改为直接使用 ctx；所有外部 API ctx 类型改为 EngineContext | REQ: merge-game-context-into-engine-context TECH: thirdroom 对齐 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { AudioConfig, AudioLoadMode, AudioZoneConfig, AudioZoneTriggerConfig } from '../../../../../types/gs';
import type { IEngineModule, EngineContext, ModuleLoader, ConfigManagerLike } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { AudioState, ListenerState, SfxHelpers, SfxState, SfxTrackRuntime } from '../types';
import { listenerModule } from '../listener/listener-module';
import { audioModule } from '../audio-module';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function getTrackGain(track: SfxTrackRuntime, listenerState: ListenerState): number {
  return track.trackVolume * listenerState.sfxMasterVolume;
}

type ThreeAudioInternal = THREE.Audio<GainNode | PannerNode> & {
  _progress?: number;
  playbackRate?: number;
  buffer?: AudioBuffer | null;
  source?: AudioBufferSourceNode | null;
};

function getTrackDuration(track: SfxTrackRuntime): number {
  return track.audio.buffer?.duration ?? 0;
}

function normalizePlayhead(track: SfxTrackRuntime, seconds: number): number {
  const duration = getTrackDuration(track);
  if (!Number.isFinite(duration) || duration <= 0) {
    return Math.max(0, seconds);
  }
  if (track.config.loop ?? false) {
    return ((seconds % duration) + duration) % duration;
  }
  return Math.max(0, Math.min(duration, seconds));
}

function getInternalProgress(track: SfxTrackRuntime): number {
  const audio = track.audio as ThreeAudioInternal;
  return Math.max(0, audio._progress ?? track.playheadSeconds ?? 0);
}

function setInternalProgress(track: SfxTrackRuntime, seconds: number): number {
  const normalized = normalizePlayhead(track, seconds);
  const audio = track.audio as ThreeAudioInternal;
  audio._progress = normalized;
  track.playheadSeconds = normalized;
  return normalized;
}

function getPlaybackRate(track: SfxTrackRuntime): number {
  const audio = track.audio as ThreeAudioInternal;
  return audio.playbackRate ?? 1;
}

function resolveZoneIds(trigger: AudioZoneTriggerConfig): { triggerZoneId: string | null; pauseZoneId: string | null } {
  // 解析规则（与 bgm-module 对称）：
  //   - legacy 单区配置 zoneId：进/出同一个 zone（兼容老配置）
  //   - 双区显式配置：triggerZoneId 控制起播，pauseZoneId 控制暂停
  //   - 仅给 triggerZoneId：pauseZoneId 回落到同 zone（进 A → 出 A 暂停）
  //   - 仅给 pauseZoneId：视为配置错误，不让 pause 反向充当 trigger（否则会出现「进 pause 区就播」的反直觉行为）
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
      `[SfxModule] track "${trackId}" loadMode=zoneLazy requires trigger.type=audioZone, fallback to always`,
    );
    return 'always';
  }
  return mode;
}

function getUnloadDelayMs(unloadDelayMs: number | undefined): number {
  if (typeof unloadDelayMs !== 'number' || Number.isNaN(unloadDelayMs)) return 15000;
  return Math.max(0, unloadDelayMs);
}

function tryReadState(ctx: EngineContext): SfxState | null {
  try {
    return getModule<SfxState>(ctx, sfxModule);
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

function buildZoneCenterMap(zones: AudioZoneConfig[] | undefined): Map<string, THREE.Vector3> {
  const map = new Map<string, THREE.Vector3>();
  for (const zone of zones ?? []) {
    map.set(zone.id, new THREE.Vector3(zone.center.x, zone.center.y, zone.center.z));
  }
  return map;
}

export class SfxModule implements IEngineModule<SfxState> {
  readonly name = 'audioSfx';

  readonly priority = 73;

  create(ctx: EngineContext, _loader: ModuleLoader): SfxState {
    const listenerState = getModule<ListenerState>(ctx, listenerModule);
    const audio = (ctx.configManager as ConfigManagerLike | undefined)?.getAudioConfig?.() as AudioConfig | undefined;
    const zoneCenters = buildZoneCenterMap(audio?.audioZones);

    const tracks = new Map<string, SfxTrackRuntime>();

    for (const cfg of audio?.sfx ?? []) {
      const trackVolume = clamp01(cfg.volume ?? 1);
      let trackAudio: THREE.Audio<GainNode | PannerNode>;
      let holder: THREE.Group | null = null;

      if (cfg.kind === '3d') {
        const positionalAudio = new THREE.PositionalAudio(listenerState.listener);
        positionalAudio.setRefDistance(cfg.refDistance ?? 1);
        positionalAudio.setRolloffFactor(cfg.rolloffFactor ?? 1);
        positionalAudio.setMaxDistance(cfg.maxDistance ?? 10000);
        positionalAudio.setDistanceModel(cfg.distanceModel ?? 'inverse');

        holder = new THREE.Group();
        holder.name = `SfxHolder:${cfg.id}`;

        if (cfg.position) {
          holder.position.set(cfg.position.x, cfg.position.y, cfg.position.z);
        } else if (cfg.trigger.type === 'audioZone') {
          const centerZoneId = cfg.trigger.triggerZoneId ?? cfg.trigger.zoneId ?? cfg.trigger.pauseZoneId;
          const center = centerZoneId ? zoneCenters.get(centerZoneId) : undefined;
          if (center) {
            holder.position.copy(center);
          } else {
            holder.position.set(0, 0, 0);
            console.warn(`[SfxModule] zone center not found for ${cfg.id}, fallback to (0,0,0)`);
          }
        } else {
          holder.position.set(0, 0, 0);
          console.warn(`[SfxModule] 3D track ${cfg.id} has no position, fallback to (0,0,0)`);
        }

        holder.add(positionalAudio);
        trackAudio = positionalAudio;
      } else {
        trackAudio = new THREE.Audio(listenerState.listener);
      }

      trackAudio.setLoop(cfg.loop ?? false);
      trackAudio.setVolume(trackVolume * listenerState.sfxMasterVolume);

      if (tracks.has(cfg.id)) {
        console.warn(`[SfxModule] duplicate track id "${cfg.id}" found, overwrite previous track`);
      }

      const zoneIds = cfg.trigger.type === 'audioZone' ? resolveZoneIds(cfg.trigger) : null;
      if (cfg.trigger.type === 'audioZone' && !zoneIds?.triggerZoneId) {
        console.warn(
          `[SfxModule] track "${cfg.id}" trigger.type=audioZone 但解析不到 triggerZoneId，` +
            `请检查 triggerZoneId / zoneId 字段拼写（含尾随空格）。trigger=`,
          cfg.trigger,
        );
      }
      const loadMode = resolveLoadMode(cfg.loadMode, cfg.trigger.type === 'audioZone', cfg.id);

      tracks.set(cfg.id, {
        id: cfg.id,
        audio: trackAudio,
        kind: cfg.kind,
        holder,
        trackVolume,
        ready: false,
        shouldPlay: false,
        triggerZoneId: zoneIds?.triggerZoneId ?? null,
        pauseZoneId: zoneIds?.pauseZoneId ?? null,
        loadMode,
        unloadDelayMs: getUnloadDelayMs(cfg.unloadDelayMs),
        unloadTimerId: null,
        loadingPromise: null,
        reenterPlayheadMode: cfg.reenterPlayheadMode ?? ((cfg.loop ?? false) ? 'continuous' : 'restart'),
        playheadSeconds: 0,
        zoneLeftAtContextTime: null,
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
    const state = getModule<SfxState>(context, sfxModule);
    const listenerState = getModule<ListenerState>(context, listenerModule);
    const audioState = getModule<AudioState>(context, audioModule);
    const audioContext = listenerState.listener.context as AudioContext;
    const loader = new THREE.AudioLoader();

    const clearUnloadTimer = (track: SfxTrackRuntime): void => {
      if (track.unloadTimerId !== null) {
        window.clearTimeout(track.unloadTimerId);
        track.unloadTimerId = null;
      }
    };

    const unloadTrack = (track: SfxTrackRuntime): void => {
      clearUnloadTimer(track);
      state.pendingPlay.delete(track.id);
      track.shouldPlay = false;
      track.zoneLeftAtContextTime = null;
      setInternalProgress(track, 0);
      if (track.audio.isPlaying) track.audio.stop();
      const audio = track.audio as ThreeAudioInternal;
      audio.source = null;
      audio.buffer = null;
      track.ready = false;
    };

    const ensureTrackLoaded = (track: SfxTrackRuntime): Promise<void> => {
      if (track.ready) return Promise.resolve();
      if (track.loadingPromise) return track.loadingPromise;

      track.loadingPromise = loader
        .loadAsync(track.config.url)
        .then((buffer) => {
          track.audio.setBuffer(buffer);
          track.ready = true;
          console.log(`[SfxModule] loaded: ${track.id}`);
        })
        .catch((err) => {
          console.warn(`[SfxModule] load failed: ${track.id}`, err);
          throw err;
        })
        .finally(() => {
          track.loadingPromise = null;
        });

      return track.loadingPromise;
    };

    const scheduleUnload = (track: SfxTrackRuntime): void => {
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

    const playWhenReady = (track: SfxTrackRuntime, restart = false): void => {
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

      if (restart) {
        setInternalProgress(track, 0);
      }

      if (track.audio.isPlaying) {
        if (restart) {
          track.audio.stop();
        } else {
          state.pendingPlay.delete(track.id);
          return;
        }
      }

      track.audio.setVolume(getTrackGain(track, listenerState));
      try {
        track.audio.play();
        track.playheadSeconds = getInternalProgress(track);
        state.pendingPlay.delete(track.id);
      } catch (err) {
        console.warn(`[SfxModule] play failed: ${track.id}`, err);
        state.pendingPlay.add(track.id);
      }
    };

    state.helpers = { playWhenReady, scheduleUnload } satisfies SfxHelpers;

    const triggerAlwaysTracks = (): void => {
      for (const track of state.tracks.values()) {
        if (track.config.trigger.type === 'always' && (track.config.autoPlay ?? false)) {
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

    // 3D holder 挂载到 audioGroup；always 轨道在 init 即开始预加载
    for (const track of state.tracks.values()) {
      if (track.holder) {
        audioState.audioGroup.add(track.holder);
      }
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
        audioContext.resume().catch((err) => console.warn('[SfxModule] resume failed:', err));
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

    console.log(`[SfxModule] init done: ${state.tracks.size} tracks queued`);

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
        if (track.holder) track.holder.removeFromParent();
      }
      state.tracks.clear();
      state.pendingPlay.clear();
    }
    removeModuleState(context, sfxModule);
  }

  play(ctx: EngineContext, id: string): void {
    assertModuleRegistered(ctx, this, 'audio.sfx');
    const state = getModule<SfxState>(ctx, sfxModule);
    const track = state.tracks.get(id);
    if (!track) {
      console.warn(`[SfxModule] play: track not found: ${id}`);
      return;
    }

    track.shouldPlay = true;
    track.zoneLeftAtContextTime = null;
    state.helpers?.playWhenReady(track, /* restart */ true);
  }

  stop(ctx: EngineContext, id?: string): void {
    assertModuleRegistered(ctx, this, 'audio.sfx');
    const state = getModule<SfxState>(ctx, sfxModule);

    const stopTrack = (track: SfxTrackRuntime): void => {
      track.shouldPlay = false;
      state.pendingPlay.delete(track.id);
      track.zoneLeftAtContextTime = null;
      setInternalProgress(track, 0);
      if (track.unloadTimerId !== null) {
        window.clearTimeout(track.unloadTimerId);
        track.unloadTimerId = null;
      }
      if (track.audio.isPlaying) track.audio.stop();
    };

    if (id) {
      const track = state.tracks.get(id);
      if (!track) {
        console.warn(`[SfxModule] stop: track not found: ${id}`);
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
    assertModuleRegistered(ctx, this, 'audio.sfx');
    const state = getModule<SfxState>(ctx, sfxModule);
    const listenerState = getModule<ListenerState>(ctx, listenerModule);
    const track = state.tracks.get(id);
    if (!track) {
      console.warn(`[SfxModule] setVolume: track not found: ${id}`);
      return;
    }

    track.trackVolume = clamp01(value);
    track.audio.setVolume(getTrackGain(track, listenerState));
  }

  applyMasterVolume(ctx: EngineContext, value: number): void {
    const state = tryReadState(ctx);
    const listenerState = tryReadListener(ctx);
    if (!state || !listenerState) return;

    listenerState.sfxMasterVolume = clamp01(value);
    for (const track of state.tracks.values()) {
      track.audio.setVolume(getTrackGain(track, listenerState));
    }
  }

  handleZoneEnter(ctx: EngineContext, zoneId: string): void {
    assertModuleRegistered(ctx, this, 'audio.sfx');
    const state = getModule<SfxState>(ctx, sfxModule);
    const listenerState = getModule<ListenerState>(ctx, listenerModule);
    const audioContext = listenerState.listener.context as AudioContext;

    for (const track of state.tracks.values()) {
      if (track.triggerZoneId !== zoneId) continue;

      // 进区前先按回区策略调整内部播放头
      if (track.reenterPlayheadMode === 'restart') {
        setInternalProgress(track, 0);
      } else if (track.reenterPlayheadMode === 'continuous' && track.zoneLeftAtContextTime !== null) {
        const elapsed = Math.max(0, audioContext.currentTime - track.zoneLeftAtContextTime);
        const advanced = getInternalProgress(track) + elapsed * getPlaybackRate(track);
        setInternalProgress(track, advanced);
      }
      track.zoneLeftAtContextTime = null;
      track.shouldPlay = true;

      // restart 模式始终从头开始；resume/continuous 在 isPlaying=false 时由 playWhenReady 自然续播
      const restart = track.reenterPlayheadMode === 'restart';
      state.helpers?.playWhenReady(track, restart);
    }
  }

  handleZoneLeave(ctx: EngineContext, zoneId: string): void {
    assertModuleRegistered(ctx, this, 'audio.sfx');
    const state = getModule<SfxState>(ctx, sfxModule);
    const listenerState = getModule<ListenerState>(ctx, listenerModule);
    const audioContext = listenerState.listener.context as AudioContext;

    for (const track of state.tracks.values()) {
      if (track.pauseZoneId !== zoneId) continue;

      track.shouldPlay = false;
      state.pendingPlay.delete(track.id);

      if (track.reenterPlayheadMode === 'restart') {
        setInternalProgress(track, 0);
        track.zoneLeftAtContextTime = null;
        if (track.audio.isPlaying) track.audio.stop();
      } else {
        if (track.audio.isPlaying) track.audio.pause();
        track.playheadSeconds = getInternalProgress(track);
        track.zoneLeftAtContextTime = audioContext.currentTime;
      }

      state.helpers?.scheduleUnload(track);
    }
  }
}

export const sfxModule = new SfxModule();
