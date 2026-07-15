/**
 * @changelog
 * | 版本   | 变更说明                                                                                                | 关联                                                                            |
 * | v0.1.0 | Phase2：新增 ListenerModule（挂载 AudioListener、解锁 AudioContext、音量 API）                          | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-2-ecs-skeleton           |
 * | v0.2.0 | 启动时读取 AudioPanel 持久化偏好 {bgmEnabled, bgmVolume, sfxEnabled, sfxVolume}，避免轨道按默认音量先播  | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-7-zone-lazy-and-prefs-fix |
 * | v1.0.0 | Breaking 重构：合并 GameContext 进 EngineContext —— 删 `import { GameContext }`、`create` 删第三参 `engineCtx`、`init/dispose` 中 `context.gameContext` 二级访问改为直接使用 ctx；外部 API ctx 类型改为 EngineContext | REQ: merge-game-context-into-engine-context TECH: thirdroom 对齐 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { AudioConfig } from '../../../../../types/gs';
import type { IEngineModule, EngineContext, ModuleLoader, ConfigManagerLike } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import { cameraModule, type CameraModuleState } from '../../camera';
import type { ListenerState } from '../types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

const AUDIO_PREFS_STORAGE_KEY = 'scene-viewer-audio-panel-prefs-v1';

function readPersistedAudioMasterVolumes(): { bgmMasterVolume?: number; sfxMasterVolume?: number } {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return {};
  }

  try {
    const raw = localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (!raw) {
      return {};
    }

    // 持久化结构：{bgmEnabled, bgmVolume, sfxEnabled, sfxVolume}
    //   - volume 始终保留「用户上次设置过的音量」，不被开关污染
    //   - enabled=false 时引擎主音量为 0（仅静音通道，不丢音量）
    const parsed = JSON.parse(raw) as Partial<{
      bgmEnabled: boolean;
      sfxEnabled: boolean;
      bgmVolume: number;
      sfxVolume: number;
    }>;
    const result: { bgmMasterVolume?: number; sfxMasterVolume?: number } = {};

    if (typeof parsed.bgmVolume === 'number' && typeof parsed.bgmEnabled === 'boolean') {
      result.bgmMasterVolume = parsed.bgmEnabled ? clamp01(parsed.bgmVolume / 100) : 0;
    }

    if (typeof parsed.sfxVolume === 'number' && typeof parsed.sfxEnabled === 'boolean') {
      result.sfxMasterVolume = parsed.sfxEnabled ? clamp01(parsed.sfxVolume / 100) : 0;
    }

    return result;
  } catch (error) {
    console.warn('[ListenerModule] read persisted audio prefs failed:', error);
    return {};
  }
}

function applyMasterVolume(state: ListenerState): void {
  state.listener.gain.gain.value = state.muted ? 0 : state.masterVolume;
}

export class ListenerModule implements IEngineModule<ListenerState> {
  readonly name = 'audioListener';

  readonly priority = 71;

  create(_ctx: EngineContext, _loader: ModuleLoader): ListenerState {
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
    const { configManager } = context;
    const state = getModule<ListenerState>(context, listenerModule);
    const cameraState = getModule<CameraModuleState>(context, cameraModule);

    cameraState.camera.add(state.listener);

    const audio = (configManager as ConfigManagerLike).getAudioConfig?.() as AudioConfig | undefined;
    if (audio?.listener) {
      state.masterVolume = clamp01(audio.listener.masterVolume ?? 1);
      state.bgmMasterVolume = clamp01(audio.listener.bgmMasterVolume ?? 1);
      state.sfxMasterVolume = clamp01(audio.listener.sfxMasterVolume ?? 1);
      state.muted = !!audio.listener.muted;
    }

    const persistedVolumes = readPersistedAudioMasterVolumes();
    if (typeof persistedVolumes.bgmMasterVolume === 'number') {
      state.bgmMasterVolume = persistedVolumes.bgmMasterVolume;
    }
    if (typeof persistedVolumes.sfxMasterVolume === 'number') {
      state.sfxMasterVolume = persistedVolumes.sfxMasterVolume;
    }

    applyMasterVolume(state);

    const audioContext = state.listener.context as AudioContext;
    if (audioContext.state !== 'running') {
      const unlock = () => {
        audioContext.resume().catch((err) => {
          console.warn('[ListenerModule] resume failed:', err);
        });
        document.removeEventListener('pointerdown', unlock);
        document.removeEventListener('keydown', unlock);
        state.unlockHandler = null;
      };
      state.unlockHandler = unlock;
      document.addEventListener('pointerdown', unlock, { once: true });
      document.addEventListener('keydown', unlock, { once: true });
    }

    console.log(
      `[ListenerModule] init done: attached to camera, master=${state.masterVolume}, ` +
        `bgm=${state.bgmMasterVolume}, sfx=${state.sfxMasterVolume}, muted=${state.muted}, ` +
        `ctx.state=${audioContext.state}`,
    );

    return () => {
      cameraState.camera.remove(state.listener);
      if (state.unlockHandler) {
        document.removeEventListener('pointerdown', state.unlockHandler);
        document.removeEventListener('keydown', state.unlockHandler);
        state.unlockHandler = null;
      }
    };
  }

  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  dispose(context: EngineContext): void {
    removeModuleState(context, listenerModule);
  }

  setMasterVolume(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'audio');
    const state = getModule<ListenerState>(ctx, listenerModule);
    state.masterVolume = clamp01(value);
    applyMasterVolume(state);
  }

  setBgmMasterVolume(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'audio');
    const state = getModule<ListenerState>(ctx, listenerModule);
    state.bgmMasterVolume = clamp01(value);
  }

  setSfxMasterVolume(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'audio');
    const state = getModule<ListenerState>(ctx, listenerModule);
    state.sfxMasterVolume = clamp01(value);
  }

  setMuted(ctx: EngineContext, muted: boolean): void {
    assertModuleRegistered(ctx, this, 'audio');
    const state = getModule<ListenerState>(ctx, listenerModule);
    state.muted = muted;
    applyMasterVolume(state);
  }
}

export const listenerModule = new ListenerModule();
