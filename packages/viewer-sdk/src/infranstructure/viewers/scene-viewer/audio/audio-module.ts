/**
 * @changelog
 * | 版本   | 变更说明                                                                                                  | 关联                                                                  |
 * | v1.0.0 | Phase2：新增 AudioModule 主模块（挂载 AudioGroup、注册 listenerModule、生命周期管理）                   | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-2-ecs-skeleton |
 * | v1.1.0 | Phase3：按配置注册 bgmModule；新增 BGM 与音量相关门面 API（play/pause/stop/setVolume/setMuted）         | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-3-bgm-2d        |
 * | v1.2.0 | Phase4：按配置注册 sfxModule；新增 SFX 门面 API（play/stop/setVolume/setSfxMasterVolume）               | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-4-sfx-2d-3d     |
 * | v1.3.0 | Phase5：按配置注册 audioZoneModule，联动 BGM/SFX 的 zone enter/leave 触发                               | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone    |
 * | v1.4.0 | Phase6：新增 Debug 本地试听 API（loadAndPlayLocal/getDebugSnapshot/setTrackVolume/stopLocal）            | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-6-panels-and-docs |
 * | v2.0.0 | Breaking 重构：合并 GameContext 进 EngineContext —— 删 `import { GameContext }`、`create` 删第三参 `engineCtx`、所有 API/dispose/init 中 `context.gameContext` 二级访问改为直接使用 ctx | REQ: merge-game-context-into-engine-context TECH: thirdroom 对齐 |
 * | v2.1.0 | 修复音频冲突：当 config.audio 缺失时，AudioModule.init 早退并跳过 listener/bgm/sfx/audioZone 全部注册，避免创建额外 AudioContext 与外部 mp3 播放库冲突导致音质受损 | BUG: AUDIO-CONTEXT-CONFLICT-001 REQ: 外部播放器兼容 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { AudioConfig, Vector3D } from '../../../../types/gs';
import type { IEngineModule, EngineContext, ModuleLoader, ConfigManagerLike } from '../types/engine';
import { getModule, removeModuleState } from '../types/ecs';
import { rendererModule, type RendererModuleState } from '../renderer';
import type { AudioState, LocalAudioTrackRuntime, ListenerState, BgmState, SfxState, AudioZoneState } from './types';
import { listenerModule } from './listener/listener-module';
import { bgmModule } from './bgm/bgm-module';
import { sfxModule } from './sfx/sfx-module';
import { audioZoneModule } from './audio-zone/audio-zone-module';

function isModuleRegistered(ctx: EngineContext, moduleDef: { name: string }): boolean {
  return ctx.__modules.has(moduleDef as never);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function tryReadModuleState<T extends object>(ctx: EngineContext, moduleDef: { name: string }): T | null {
  try {
    return getModule<T>(ctx, moduleDef as never);
  } catch {
    return null;
  }
}

function getLocalTrackGain(track: LocalAudioTrackRuntime, listenerState: ListenerState): number {
  const categoryMaster = track.target === 'bgm' ? listenerState.bgmMasterVolume : listenerState.sfxMasterVolume;
  return track.trackVolume * categoryMaster;
}

function stopAndDisconnect(track: LocalAudioTrackRuntime): void {
  if (track.audio.isPlaying) {
    track.audio.stop();
  }
  track.audio.disconnect();
  track.holder?.removeFromParent();
}

export interface AudioDebugTrackSnapshot {
  id: string;
  target: 'bgm' | 'sfx';
  kind: '2d' | '3d';
  volume: number;
  ready: boolean;
  playing: boolean;
  zoneId: string | null;
  local: boolean;
}

export interface AudioDebugZoneSnapshot {
  id: string;
  shape: 'sphere' | 'box';
  center: Vector3D;
  radius?: number;
  size?: Vector3D;
  inside: boolean;
}

export interface AudioDebugSnapshot {
  audioCtxState: AudioContextState | 'unknown';
  muted: boolean;
  bgmMasterVolume: number;
  sfxMasterVolume: number;
  tracks: AudioDebugTrackSnapshot[];
  zones: AudioDebugZoneSnapshot[];
  playerInsideZones: string[];
}

export class AudioModule implements IEngineModule<AudioState> {
  readonly name = 'audio';

  readonly priority = 70;

  create(_ctx: EngineContext, _loader: ModuleLoader): AudioState {
    const audioGroup = new THREE.Group();
    audioGroup.name = 'AudioGroup';
    return {
      audioGroup,
      localTracks: new Map<string, LocalAudioTrackRuntime>(),
      localBlobUrls: new Map<string, string>(),
    };
  }

  async init(context: EngineContext): Promise<() => void> {
    const { engine, configManager } = context;
    const audio = (configManager as ConfigManagerLike).getAudioConfig?.() as AudioConfig | undefined;

    // 未配置 audio 时整个声音模块零加载：不注册任何子模块（含 listenerModule），
    // 即不创建 THREE.AudioListener / AudioContext，避免与外部 mp3 播放库的 AudioContext
    // 并存导致重采样音质受损。此时也不挂载 audioGroup，返回 noop cleanup。
    if (!audio) {
      console.log('[AudioModule] init skipped: 未配置 audio，声音模块完全不加载（不创建 AudioContext）');
      return () => {};
    }

    const audioState = getModule<AudioState>(context, audioModule);

    const rendererState = getModule<RendererModuleState>(context, rendererModule);
    rendererState.scene.add(audioState.audioGroup);

    const subModules: string[] = ['listener'];

    // listenerModule 仅在存在 audio 配置时注册（它创建 THREE.AudioListener / AudioContext）。
    await engine.register(listenerModule);

    if (audio?.bgm?.length) {
      await engine.register(bgmModule);
      subModules.push('bgm');
    }

    if (audio?.sfx?.length) {
      await engine.register(sfxModule);
      subModules.push('sfx');
    }

    if (audio?.audioZones?.length) {
      await engine.register(audioZoneModule);
      subModules.push('audioZone');
    }

    console.log(`[AudioModule] init done: audioGroup mounted, sub modules = [${subModules.join(', ')}]`);

    return () => {
      rendererState.scene.remove(audioState.audioGroup);
    };
  }

  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  dispose(context: EngineContext): void {
    try {
      const state = getModule<AudioState>(context, audioModule);
      for (const track of state.localTracks.values()) {
        try {
          stopAndDisconnect(track);
        } catch {
          // ignore
        }
      }
      for (const blobUrl of state.localBlobUrls.values()) {
        URL.revokeObjectURL(blobUrl);
      }
      state.localTracks.clear();
      state.localBlobUrls.clear();
      state.audioGroup.clear();
    } catch {
      // state 可能已被提前清理
    }
    removeModuleState(context, audioModule);
  }

  private tryGetLocalTrack(ctx: EngineContext, id: string): LocalAudioTrackRuntime | null {
    const state = tryReadModuleState<AudioState>(ctx, audioModule);
    if (!state) return null;
    return state.localTracks.get(id) ?? null;
  }

  private applyLocalMasterVolume(ctx: EngineContext, target: 'bgm' | 'sfx'): void {
    const state = tryReadModuleState<AudioState>(ctx, audioModule);
    const listenerState = tryReadModuleState<ListenerState>(ctx, listenerModule);
    if (!state || !listenerState) return;

    for (const track of state.localTracks.values()) {
      if (track.target !== target) continue;
      track.audio.setVolume(getLocalTrackGain(track, listenerState));
    }
  }

  private playLocalTrack(ctx: EngineContext, id: string): boolean {
    const track = this.tryGetLocalTrack(ctx, id);
    if (!track) return false;

    const listenerState = tryReadModuleState<ListenerState>(ctx, listenerModule);
    if (!listenerState) return false;

    track.audio.setVolume(getLocalTrackGain(track, listenerState));
    const audioContext = listenerState.listener.context as AudioContext;

    const doPlay = () => {
      if (!track.audio.isPlaying) {
        track.audio.play();
      }
    };

    if (audioContext.state === 'running') {
      doPlay();
    } else {
      audioContext
        .resume()
        .then(doPlay)
        .catch((err) => {
          console.warn('[AudioModule] local track resume failed:', err);
        });
    }

    return true;
  }

  private removeLocalTrack(ctx: EngineContext, id: string): boolean {
    const state = tryReadModuleState<AudioState>(ctx, audioModule);
    if (!state) return false;

    const track = state.localTracks.get(id);
    if (!track) return false;

    stopAndDisconnect(track);
    state.localTracks.delete(id);

    const blobUrl = state.localBlobUrls.get(id);
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      state.localBlobUrls.delete(id);
    }

    return true;
  }

  playBgm(ctx: EngineContext, id: string): void {
    if (this.playLocalTrack(ctx, id)) return;
    bgmModule.play(ctx, id);
  }

  pauseBgm(ctx: EngineContext, id: string): void {
    bgmModule.pause(ctx, id);
  }

  stopBgm(ctx: EngineContext, id?: string): void {
    if (id) {
      if (this.removeLocalTrack(ctx, id)) return;
      bgmModule.stop(ctx, id);
      return;
    }

    if (isModuleRegistered(ctx, bgmModule)) {
      bgmModule.stop(ctx);
    }

    const state = tryReadModuleState<AudioState>(ctx, audioModule);
    if (!state) return;
    const localBgmIds = Array.from(state.localTracks.values())
      .filter((track) => track.target === 'bgm')
      .map((track) => track.id);
    for (const localId of localBgmIds) {
      this.removeLocalTrack(ctx, localId);
    }
  }

  setBgmVolume(ctx: EngineContext, id: string, value: number): void {
    const track = this.tryGetLocalTrack(ctx, id);
    if (track?.target === 'bgm') {
      this.setLocalTrackVolume(ctx, id, value);
      return;
    }
    bgmModule.setVolume(ctx, id, value);
  }

  setBgmMasterVolume(ctx: EngineContext, value: number): void {
    listenerModule.setBgmMasterVolume(ctx, value);
    if (isModuleRegistered(ctx, bgmModule)) {
      bgmModule.applyMasterVolume(ctx, value);
    }
    this.applyLocalMasterVolume(ctx, 'bgm');
  }

  playSfx(ctx: EngineContext, id: string): void {
    if (this.playLocalTrack(ctx, id)) return;
    sfxModule.play(ctx, id);
  }

  stopSfx(ctx: EngineContext, id?: string): void {
    if (id) {
      if (this.removeLocalTrack(ctx, id)) return;
      sfxModule.stop(ctx, id);
      return;
    }

    if (isModuleRegistered(ctx, sfxModule)) {
      sfxModule.stop(ctx);
    }

    const state = tryReadModuleState<AudioState>(ctx, audioModule);
    if (!state) return;
    const localSfxIds = Array.from(state.localTracks.values())
      .filter((track) => track.target === 'sfx')
      .map((track) => track.id);
    for (const localId of localSfxIds) {
      this.removeLocalTrack(ctx, localId);
    }
  }

  setSfxVolume(ctx: EngineContext, id: string, value: number): void {
    const track = this.tryGetLocalTrack(ctx, id);
    if (track?.target === 'sfx') {
      this.setLocalTrackVolume(ctx, id, value);
      return;
    }
    sfxModule.setVolume(ctx, id, value);
  }

  setSfxMasterVolume(ctx: EngineContext, value: number): void {
    listenerModule.setSfxMasterVolume(ctx, value);
    if (isModuleRegistered(ctx, sfxModule)) {
      sfxModule.applyMasterVolume(ctx, value);
    }
    this.applyLocalMasterVolume(ctx, 'sfx');
  }

  setMuted(ctx: EngineContext, muted: boolean): void {
    listenerModule.setMuted(ctx, muted);
  }

  setTrackVolume(ctx: EngineContext, target: 'bgm' | 'sfx', id: string, value: number): void {
    if (target === 'bgm') {
      this.setBgmVolume(ctx, id, value);
      return;
    }
    this.setSfxVolume(ctx, id, value);
  }

  setLocalTrackVolume(ctx: EngineContext, id: string, value: number): void {
    const state = getModule<AudioState>(ctx, audioModule);
    const listenerState = getModule<ListenerState>(ctx, listenerModule);
    const track = state.localTracks.get(id);
    if (!track) {
      console.warn(`[AudioModule] setLocalTrackVolume: track not found: ${id}`);
      return;
    }

    track.trackVolume = clamp01(value);
    track.audio.setVolume(getLocalTrackGain(track, listenerState));
  }

  stopLocal(ctx: EngineContext, id?: string): void {
    const state = tryReadModuleState<AudioState>(ctx, audioModule);
    if (!state) return;

    if (id) {
      this.removeLocalTrack(ctx, id);
      return;
    }

    const allLocalIds = Array.from(state.localTracks.keys());
    for (const localId of allLocalIds) {
      this.removeLocalTrack(ctx, localId);
    }
  }

  async loadAndPlayLocal(
    ctx: EngineContext,
    file: File,
    kind: '2d' | '3d',
    target: 'bgm' | 'sfx',
    opts?: {
      zoneId?: string;
      position?: Vector3D;
      loop?: boolean;
      refDistance?: number;
      rolloffFactor?: number;
      maxDistance?: number;
      distanceModel?: 'linear' | 'inverse' | 'exponential';
    },
  ): Promise<string> {
    const state = getModule<AudioState>(ctx, audioModule);
    const listenerState = getModule<ListenerState>(ctx, listenerModule);

    const id = `local:${file.name}:${Date.now()}`;
    const blobUrl = URL.createObjectURL(file);
    const loader = new THREE.AudioLoader();

    try {
      const buffer = await loader.loadAsync(blobUrl);
      const loop = opts?.loop ?? false;
      const trackVolume = 1;
      const zoneId = opts?.zoneId ?? null;

      let audio: THREE.Audio<GainNode | PannerNode>;
      let holder: THREE.Group | null = null;

      if (kind === '3d') {
        const positionalAudio = new THREE.PositionalAudio(listenerState.listener);
        positionalAudio.setRefDistance(opts?.refDistance ?? 3);
        positionalAudio.setRolloffFactor(opts?.rolloffFactor ?? 1);
        positionalAudio.setMaxDistance(opts?.maxDistance ?? 25);
        positionalAudio.setDistanceModel(opts?.distanceModel ?? 'inverse');

        holder = new THREE.Group();
        holder.name = `LocalSfxHolder:${id}`;

        if (opts?.position) {
          holder.position.set(opts.position.x, opts.position.y, opts.position.z);
        } else if (zoneId) {
          const zoneState = tryReadModuleState<AudioZoneState>(ctx, audioZoneModule);
          const zone = zoneState?.zones.find((item) => item.id === zoneId);
          if (zone) {
            holder.position.copy(zone.center);
          } else {
            holder.position.set(0, 0, 0);
            console.warn(`[AudioModule] local track zone not found: ${zoneId}, fallback to (0,0,0)`);
          }
        } else {
          holder.position.set(0, 0, 0);
        }

        holder.add(positionalAudio);
        state.audioGroup.add(holder);
        audio = positionalAudio;
      } else {
        audio = new THREE.Audio(listenerState.listener);
      }

      audio.setLoop(loop);
      audio.setBuffer(buffer);

      const runtime: LocalAudioTrackRuntime = {
        id,
        target,
        kind,
        audio,
        holder,
        trackVolume,
        zoneId,
      };

      audio.setVolume(getLocalTrackGain(runtime, listenerState));
      state.localTracks.set(id, runtime);
      state.localBlobUrls.set(id, blobUrl);

      const audioContext = listenerState.listener.context as AudioContext;
      if (audioContext.state !== 'running') {
        await audioContext.resume().catch((err) => {
          console.warn('[AudioModule] resume failed before local playback:', err);
        });
      }

      if (!audio.isPlaying) {
        audio.play();
      }

      return id;
    } catch (err) {
      URL.revokeObjectURL(blobUrl);
      throw err;
    }
  }

  getDebugSnapshot(ctx: EngineContext): AudioDebugSnapshot {
    const listenerState = tryReadModuleState<ListenerState>(ctx, listenerModule);
    const bgmState = isModuleRegistered(ctx, bgmModule) ? tryReadModuleState<BgmState>(ctx, bgmModule) : null;
    const sfxState = isModuleRegistered(ctx, sfxModule) ? tryReadModuleState<SfxState>(ctx, sfxModule) : null;
    const zoneState = isModuleRegistered(ctx, audioZoneModule)
      ? tryReadModuleState<AudioZoneState>(ctx, audioZoneModule)
      : null;
    const audioState = tryReadModuleState<AudioState>(ctx, audioModule);

    const tracks: AudioDebugTrackSnapshot[] = [];

    for (const track of bgmState?.tracks.values() ?? []) {
      tracks.push({
        id: track.id,
        target: 'bgm',
        kind: '2d',
        volume: track.trackVolume,
        ready: track.ready,
        playing: track.audio.isPlaying,
        zoneId: track.triggerZoneId ?? track.pauseZoneId,
        local: false,
      });
    }

    for (const track of sfxState?.tracks.values() ?? []) {
      tracks.push({
        id: track.id,
        target: 'sfx',
        kind: track.kind,
        volume: track.trackVolume,
        ready: track.ready,
        playing: track.audio.isPlaying,
        zoneId: track.triggerZoneId ?? track.pauseZoneId,
        local: false,
      });
    }

    for (const track of audioState?.localTracks.values() ?? []) {
      tracks.push({
        id: track.id,
        target: track.target,
        kind: track.kind,
        volume: track.trackVolume,
        ready: true,
        playing: track.audio.isPlaying,
        zoneId: track.zoneId,
        local: true,
      });
    }

    tracks.sort((a, b) => a.id.localeCompare(b.id));

    const playerInsideZones = zoneState ? Array.from(zoneState.prevInside) : [];
    const zones: AudioDebugZoneSnapshot[] = (zoneState?.zones ?? []).map((zone) => {
      if (zone.shape === 'sphere') {
        return {
          id: zone.id,
          shape: 'sphere',
          center: { x: zone.center.x, y: zone.center.y, z: zone.center.z },
          radius: zone.config.shape === 'sphere' ? zone.config.radius : undefined,
          inside: zoneState?.prevInside.has(zone.id) ?? false,
        };
      }

      return {
        id: zone.id,
        shape: 'box',
        center: { x: zone.center.x, y: zone.center.y, z: zone.center.z },
        size: zone.config.shape === 'box' ? zone.config.size : undefined,
        inside: zoneState?.prevInside.has(zone.id) ?? false,
      };
    });

    return {
      audioCtxState: listenerState ? (listenerState.listener.context.state as AudioContextState) : 'unknown',
      muted: listenerState?.muted ?? false,
      bgmMasterVolume: listenerState?.bgmMasterVolume ?? 1,
      sfxMasterVolume: listenerState?.sfxMasterVolume ?? 1,
      tracks,
      zones,
      playerInsideZones,
    };
  }
}

export const audioModule = new AudioModule();
