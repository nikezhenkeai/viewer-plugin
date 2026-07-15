/**
 * @changelog
 * | 版本   | 变更说明                                                                                       | 关联                                                                  |
 * | v0.1.0 | Phase2：新增 AudioState / ListenerState（音频 ECS 主干类型）                                    | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-2-ecs-skeleton |
 * | v0.2.0 | Phase3：新增 BgmTrackRuntime / BgmState                                                         | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-3-bgm-2d        |
 * | v0.3.0 | Phase4：新增 SfxTrackRuntime / SfxState                                                         | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-4-sfx-2d-3d     |
 * | v0.4.0 | Phase5：新增 AudioZoneState（zone runtime + 进出差集检测状态）                                  | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone    |
 * | v0.5.0 | Phase6：新增 LocalAudioTrackRuntime；轨道扩展 trigger/pause 双区字段与 zoneLazy 加载/卸载状态     | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-6-panels-and-docs |
 * | v0.7.0 | BgmState/SfxState 新增 helpers 槽位，由 init 期注入复用工具函数（消除外部 API 与 init 闭包的重复实现） | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-7-zone-lazy-and-prefs-fix |
 * /@changelog
 *
 * @author fancylin
 */

import type * as THREE from 'three';
import type { AudioBgmConfig, AudioLoadMode, AudioSfxConfig, AudioZoneReenterPlayheadMode } from '../../../../types/gs';
import type { AudioZoneRuntime } from './audio-zone/zone-utils';

export interface LocalAudioTrackRuntime {
  id: string;
  target: 'bgm' | 'sfx';
  kind: '2d' | '3d';
  audio: THREE.Audio<GainNode | PannerNode>;
  holder: THREE.Group | null;
  trackVolume: number;
  zoneId: string | null;
}

/** AudioModule 主状态：音源容器（3D 音源 holder 的父节点） */
export interface AudioState {
  audioGroup: THREE.Group;
  localTracks: Map<string, LocalAudioTrackRuntime>;
  localBlobUrls: Map<string, string>;
}

/** ListenerModule 状态：listener + 全局音量层级 */
export interface ListenerState {
  listener: THREE.AudioListener;
  masterVolume: number;
  bgmMasterVolume: number;
  sfxMasterVolume: number;
  muted: boolean;
  unlockHandler: (() => void) | null;
}

export interface BgmTrackRuntime {
  id: string;
  audio: THREE.Audio;
  trackVolume: number;
  ready: boolean;
  shouldPlay: boolean;
  triggerZoneId: string | null;
  pauseZoneId: string | null;
  loadMode: AudioLoadMode;
  unloadDelayMs: number;
  unloadTimerId: number | null;
  loadingPromise: Promise<void> | null;
  config: AudioBgmConfig;
}

/** init 期注入的工具集，让外部 API 不必复制内部播放/加载/卸载逻辑。 */
export interface BgmHelpers {
  playWhenReady: (track: BgmTrackRuntime, restart?: boolean) => void;
  scheduleUnload: (track: BgmTrackRuntime) => void;
}

export interface BgmState {
  tracks: Map<string, BgmTrackRuntime>;
  unlocked: boolean;
  pendingPlay: Set<string>;
  stateChangeHandler: (() => void) | null;
  helpers: BgmHelpers | null;
}

export interface SfxTrackRuntime {
  id: string;
  audio: THREE.Audio<GainNode | PannerNode>;
  kind: '2d' | '3d';
  holder: THREE.Group | null;
  trackVolume: number;
  ready: boolean;
  shouldPlay: boolean;
  triggerZoneId: string | null;
  pauseZoneId: string | null;
  loadMode: AudioLoadMode;
  unloadDelayMs: number;
  unloadTimerId: number | null;
  loadingPromise: Promise<void> | null;
  reenterPlayheadMode: AudioZoneReenterPlayheadMode;
  playheadSeconds: number;
  zoneLeftAtContextTime: number | null;
  config: AudioSfxConfig;
}

/** init 期注入的工具集，与 BgmHelpers 对称。 */
export interface SfxHelpers {
  playWhenReady: (track: SfxTrackRuntime, restart?: boolean) => void;
  scheduleUnload: (track: SfxTrackRuntime) => void;
}

export interface SfxState {
  tracks: Map<string, SfxTrackRuntime>;
  unlocked: boolean;
  pendingPlay: Set<string>;
  stateChangeHandler: (() => void) | null;
  helpers: SfxHelpers | null;
}

export interface AudioZoneState {
  zones: AudioZoneRuntime[];
  prevInside: Set<string>;
  tmpPos: THREE.Vector3;
  detectInterval: number;
  frameCounter: number;
}
