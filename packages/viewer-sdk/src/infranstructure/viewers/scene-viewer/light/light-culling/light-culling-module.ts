/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                            | 关联                                                                          |
 * | v1.0.0 | lightMesh Phase2：LightCullingModule（priority=68）— 以角色为中心的光源槽位裁剪。update 按 updateInterval 节流，收集 lightGroup 下 PointLight/SpotLight 候选，读取角色世界坐标按距离平方排序，仅启用最近 maxActiveLights 盏（可选 maxDistance 上限），其余 visible=false；角色未就绪/单例缺失时整链 optional chaining 跳过本帧。仅 lighting.lightCulling.enabled===true 注册 | REQ: 20260615-light-mesh-perf-phase2 TECH: lightmesh-glb-perf-tod-phased plan §Phase2 |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { LightCullingConfig, LightingConfig } from '../../../../../types/gs';
import type { LightState } from '../types';
import { lightModule } from '../light-module';
import { getSceneManagerInstance } from '../../scene-manager';

// ======================== 常量 ========================

const DEFAULT_MAX_ACTIVE_LIGHTS = 8;
const DEFAULT_UPDATE_INTERVAL_MS = 200;
const DEFAULT_MAX_DISTANCE = 0; // 0 = 不做距离上限

// ======================== LightCullingState ========================

/**
 * LightCullingModule 运行时状态。
 */
export interface LightCullingState {
  /** 是否启用裁剪（enabled=false 时 update 空转） */
  enabled: boolean;
  /** 最大同时启用的可裁剪光源数（槽位数） */
  maxActiveLights: number;
  /** 距离平方上限（0 = 不限制）。预乘平方避免每帧开方比较 */
  maxDistanceSq: number;
  /** 刷新节流间隔（毫秒） */
  updateIntervalMs: number;
  /** 距离来源（本期固定 'character'，'camera' 预留） */
  distanceSource: 'character' | 'camera';
  /** 上次裁剪时间戳（毫秒），用于节流 */
  lastUpdateMs: number;
}

// ======================== 内部工具 ========================

/**
 * 判断是否为可裁剪光源（仅 Point/Spot 参与；方向光/环境光/HDRI 不裁剪）。
 */
function isCullable(obj: THREE.Object3D): obj is THREE.PointLight | THREE.SpotLight {
  const light = obj as THREE.Light;
  return !!light.isLight && ((light as THREE.PointLight).isPointLight || (light as THREE.SpotLight).isSpotLight);
}

// ======================== LightCullingModule ========================

/**
 * LightCullingModule — 以角色为中心的光源槽位裁剪子模块（v1.0.0 — Phase2）
 *
 * 职责：
 * - **create**：从 lighting.lightCulling 读取裁剪参数存入 state
 * - **update**：按 updateInterval 节流，读取角色位置 → 收集候选 → 距离排序 → 最近 N 盏 visible=true 其余 false
 * - **dispose**：removeModuleState
 *
 * 设计要点：
 * - **priority=68**：晚于所有光源（含 lightMesh=66）与 shadow(65)，早于 tod(70)。保证候选灯光均已挂载
 * - 仅切 `visible`（不增删灯光、不动 intensity），与 Phase3 调度的 intensity 驱动正交、互不覆盖
 * - 距离用平方比较（避免 sqrt）；候选每节流帧重新 traverse（数量级小、节流后开销可忽略，且兼容运行时增删灯光）
 * - 角色未就绪（单例/characterManager/activeCharacter 任一为 null）时整链 optional chaining 跳过本帧，不抛错
 */
export class LightCullingModule implements IEngineModule<LightCullingState> {
  readonly name = 'lightCulling';

  /** priority=68：晚于所有光源与 shadow，早于 tod(70) */
  readonly priority = 68;

  /** 复用的临时向量与候选数组，避免每帧 GC */
  private readonly tmpLightPos = new THREE.Vector3();

  private readonly scratchCandidates: { light: THREE.PointLight | THREE.SpotLight; distSq: number }[] = [];

  /**
   * create — 解析 lighting.lightCulling 配置存入 state。
   */
  create(ctx: EngineContext, _loader: ModuleLoader): LightCullingState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const cfg: LightCullingConfig = lighting?.lightCulling ?? {};
    const maxDistance = cfg.maxDistance ?? DEFAULT_MAX_DISTANCE;

    return {
      enabled: cfg.enabled === true,
      maxActiveLights: Math.max(0, cfg.maxActiveLights ?? DEFAULT_MAX_ACTIVE_LIGHTS),
      maxDistanceSq: maxDistance > 0 ? maxDistance * maxDistance : 0,
      updateIntervalMs: Math.max(0, cfg.updateInterval ?? DEFAULT_UPDATE_INTERVAL_MS),
      distanceSource: cfg.distanceSource ?? 'character',
      lastUpdateMs: 0,
    };
  }

  /**
   * init — 无需额外初始化（候选在 update 内动态收集）。
   */
  init(_context: EngineContext): void {
    // noop
  }

  /**
   * update — 按节流间隔执行一次裁剪。
   */
  update(_deltaTime: number, context: EngineContext): void {
    let state: LightCullingState;
    try {
      state = getModule<LightCullingState>(context, lightCullingModule);
    } catch {
      return;
    }
    if (!state.enabled) return;

    const now = performance.now();
    if (now - state.lastUpdateMs < state.updateIntervalMs) return;
    state.lastUpdateMs = now;

    const center = this.resolveCenter(state, context);
    if (!center) return; // 角色/相机位置未就绪，跳过本帧（保持上一帧裁剪结果）

    this.cull(context, state, center);
  }

  /**
   * dispose — removeModuleState
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, lightCullingModule);
  }

  // ==================== 实例 API ====================

  /** 运行时开关裁剪 */
  setEnabled(ctx: EngineContext, enabled: boolean): void {
    assertModuleRegistered(ctx, this, 'lighting.lightCulling');
    getModule<LightCullingState>(ctx, lightCullingModule).enabled = enabled;
  }

  /** 运行时调整槽位数 */
  setMaxActiveLights(ctx: EngineContext, n: number): void {
    assertModuleRegistered(ctx, this, 'lighting.lightCulling');
    getModule<LightCullingState>(ctx, lightCullingModule).maxActiveLights = Math.max(0, n);
  }

  // ==================== 内部实现 ====================

  /**
   * 解析裁剪中心点（角色世界坐标；'camera' 预留）。
   * 复用既有过渡范式：getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition()。
   */
  private resolveCenter(state: LightCullingState, _context: EngineContext): THREE.Vector3 | null {
    if (state.distanceSource === 'character') {
      return getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition() ?? null;
    }
    // 'camera' 预留：本期未实装，回退角色
    return getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition() ?? null;
  }

  /**
   * 执行一次裁剪：收集候选 → 按距离平方排序 → 最近 maxActiveLights 盏（且在 maxDistance 内）visible=true，其余 false。
   */
  private cull(context: EngineContext, state: LightCullingState, center: THREE.Vector3): void {
    const { lightGroup } = getModule<LightState>(context, lightModule);

    const candidates = this.scratchCandidates;
    candidates.length = 0;

    lightGroup.traverse((obj) => {
      if (!isCullable(obj)) return;
      obj.getWorldPosition(this.tmpLightPos);
      candidates.push({ light: obj, distSq: this.tmpLightPos.distanceToSquared(center) });
    });

    candidates.sort((a, b) => a.distSq - b.distSq);

    const { maxActiveLights, maxDistanceSq } = state;
    for (let i = 0; i < candidates.length; i++) {
      const { light, distSq } = candidates[i];
      const withinSlot = i < maxActiveLights;
      const withinDistance = maxDistanceSq === 0 || distSq <= maxDistanceSq;
      light.visible = withinSlot && withinDistance;
    }
  }
}

// ======================== 模块单例导出（ADR-1 全局单例范式） ========================

/**
 * LightCullingModule 全局单例。
 *
 * 由 LightModule.init 按 `lighting.lightCulling?.enabled === true` 决策 register。
 */
export const lightCullingModule = new LightCullingModule();
