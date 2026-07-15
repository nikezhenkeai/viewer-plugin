/**
 * @changelog
 * | 版本   | 变更说明 | 关联 |
 * | v1.0.0 | 新增动态点光高斯加光桥接模块（priority=74）：按 PointLightConfig/LightMeshConfig 的 affectGaussian 开关收集点光源，周期同步到 GaussianComponent 的 SplatEdit(ADD_RGBA)+SplatEditSdf(SPHERE)，实时跟随 visible/intensity/color/worldPosition（兼容 lightCulling/lightSchedule） | REQ: 20260615-lightmesh-pointlight-gaussian-dynamiclight |
 * | v1.1.0 | 强化与 lightSchedules 联动：若点光被 LightSchedule 命中且当前 target=0（关灯态），则对应 affectGaussian 同步关闭（即便存在残余强度/过渡），保证高斯加光与定时开关语义一致 | REQ: 20260616-affectgaussian-follow-lightschedules |
 * | v1.2.0 | 优化动态高斯加光强度曲线：gaussianStrength 改为非线性压缩并增加峰值限幅，避免 0.5~1.0 配置导致 ADD_RGBA 叠加“炸开”；同时 schedule 命中时改为跟随 factor 渐变，关灯不硬切 | REQ: 20260616-affectgaussian-follow-lightschedules |
 * | v1.3.0 | gaussianStrength 同步影响高斯颜色透明权重：在保留 opacity 控制的同时，按 strength 衰减 RGB 权重，让叠加黄染可随值同步变淡 | REQ: 20260616-affectgaussian-follow-lightschedules |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';

import type { EngineContext, IEngineModule, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState } from '../../types/ecs';
import type {
  GaussianDynamicLightConfig,
  LightMeshConfig,
  LightingConfig,
  PointLightConfig,
} from '../../../../../types/gs';
import { rendererModule, type RendererModuleState } from '../../renderer/renderer-module';
import type { LightState } from '../types';
import { lightModule } from '../light-module';
import { GaussianComponent } from '../../components/gaussian-component';
import { lightScheduleModule, type LightScheduleState } from '../tod/light-schedule-module';

const DEFAULT_SYNC_INTERVAL_SEC = 1 / 15;
const DEFAULT_RADIUS_FALLBACK = 1.5;
const DEFAULT_STRENGTH = 1;
const INTENSITY_REF = 2;
const DYNAMIC_OPACITY_CAP = 0.35;

function compressStrength(v: number): number {
  // 高值压缩：低值保留可调手感，高值避免 ADD_RGBA 叠加过曝/扩散。
  return clamp01(v) / (clamp01(v) + 0.5);
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

interface GaussianPointBinding {
  id: string;
  light: THREE.PointLight;
  radiusOverride?: number;
  defaultRadius: number;
  strength: number;
}

interface DynamicPointConfigResolved {
  radiusOverride?: number;
  strength: number;
  defaultRadius: number;
}

export interface GaussianDynamicLightState {
  enabled: boolean;
  scene: THREE.Scene;
  bindings: GaussianPointBinding[];
  elapsedSec: number;
  syncIntervalSec: number;
}

export class GaussianDynamicLightModule implements IEngineModule<GaussianDynamicLightState> {
  readonly name = 'gaussianDynamicLight';

  /** priority=74：晚于 lightSchedule(73)，保证读取到最终 visible/intensity */
  readonly priority = 74;

  create(ctx: EngineContext, _loader: ModuleLoader): GaussianDynamicLightState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const hasPoint = (lighting?.points ?? []).some((item) => item.affectGaussian === true);
    const hasMesh = (lighting?.lightMeshes ?? []).some((item) => item.affectGaussian === true);
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);

    return {
      enabled: hasPoint || hasMesh,
      scene,
      bindings: [],
      elapsedSec: 0,
      syncIntervalSec: DEFAULT_SYNC_INTERVAL_SEC,
    };
  }

  init(context: EngineContext): () => void {
    const state = getModule<GaussianDynamicLightState>(context, gaussianDynamicLightModule);
    if (!state.enabled) {
      console.log('[GaussianDynamicLightModule] 未命中 affectGaussian 配置，跳过（零副作用）');
      return () => {};
    }

    const lighting = context.configManager.getLightingConfig() as LightingConfig | undefined;
    const { lightGroup } = getModule<LightState>(context, lightModule);

    const pointConfigs = this.resolvePointConfigs(lighting?.points ?? []);
    const meshConfigs = this.resolveLightMeshConfigs(lighting?.lightMeshes ?? []);
    state.bindings = this.resolveBindings(lightGroup, pointConfigs, meshConfigs);

    GaussianComponent.setGaussianDynamicLightsEnabled(state.scene, true);
    this.syncToGaussian(state, context);

    console.log(`[GaussianDynamicLightModule] init done: 命中 ${state.bindings.length} 盏点光`);

    return () => {
      GaussianComponent.setGaussianDynamicLights(state.scene, []);
      GaussianComponent.setGaussianDynamicLightsEnabled(state.scene, false);
      state.bindings = [];
      state.elapsedSec = 0;
    };
  }

  update(deltaTime: number, context: EngineContext): void {
    let state: GaussianDynamicLightState;
    try {
      state = getModule<GaussianDynamicLightState>(context, gaussianDynamicLightModule);
    } catch {
      return;
    }
    if (!state.enabled) return;

    state.elapsedSec += deltaTime;
    if (state.elapsedSec < state.syncIntervalSec) return;
    state.elapsedSec = 0;
    this.syncToGaussian(state, context);
  }

  dispose(context: EngineContext): void {
    removeModuleState(context, gaussianDynamicLightModule);
  }

  private resolvePointConfigs(configs: PointLightConfig[]): Map<string, DynamicPointConfigResolved> {
    const map = new Map<string, DynamicPointConfigResolved>();

    configs.forEach((config, idx) => {
      if (config.affectGaussian !== true) return;
      const name = config.name || `__point_${idx}`;
      map.set(name, this.resolveCommonConfig(config, config.distance));
    });

    return map;
  }

  private resolveLightMeshConfigs(configs: LightMeshConfig[]): Map<string, DynamicPointConfigResolved> {
    const map = new Map<string, DynamicPointConfigResolved>();

    const enabled = configs.filter((item) => item.enabled !== false && !!item?.url);
    enabled.forEach((config, idx) => {
      if (config.affectGaussian !== true) return;
      const name = config.name || `__lightmesh_${idx}`;
      map.set(name, this.resolveCommonConfig(config, undefined));
    });

    return map;
  }

  private resolveCommonConfig(
    config: GaussianDynamicLightConfig,
    fallbackDistance: number | undefined,
  ): DynamicPointConfigResolved {
    const radiusOverride =
      typeof config.gaussianRadius === 'number' && Number.isFinite(config.gaussianRadius) && config.gaussianRadius > 0
        ? config.gaussianRadius
        : undefined;

    const distanceRadius =
      typeof fallbackDistance === 'number' && Number.isFinite(fallbackDistance) && fallbackDistance > 0
        ? fallbackDistance
        : undefined;

    const defaultRadius = distanceRadius ?? DEFAULT_RADIUS_FALLBACK;

    const strengthRaw =
      typeof config.gaussianStrength === 'number' && Number.isFinite(config.gaussianStrength)
        ? config.gaussianStrength
        : DEFAULT_STRENGTH;

    return {
      radiusOverride,
      defaultRadius,
      strength: clamp01(strengthRaw),
    };
  }

  private resolveBindings(
    lightGroup: THREE.Group,
    pointConfigs: Map<string, DynamicPointConfigResolved>,
    meshConfigs: Map<string, DynamicPointConfigResolved>,
  ): GaussianPointBinding[] {
    const bindings: GaussianPointBinding[] = [];

    lightGroup.traverse((obj) => {
      const point = obj as THREE.PointLight;
      if (!point.isPointLight) return;

      const groupName = (point.userData?.lightMeshGroup as string | undefined) ?? undefined;
      if (groupName && meshConfigs.has(groupName)) {
        const cfg = meshConfigs.get(groupName)!;
        bindings.push({
          id: `lightMesh:${groupName}:${point.uuid}`,
          light: point,
          radiusOverride: cfg.radiusOverride,
          defaultRadius: cfg.defaultRadius,
          strength: cfg.strength,
        });
        return;
      }

      const byName = pointConfigs.get(point.name);
      if (!byName) return;
      bindings.push({
        id: `point:${point.name}`,
        light: point,
        radiusOverride: byName.radiusOverride,
        defaultRadius: byName.defaultRadius,
        strength: byName.strength,
      });
    });

    return bindings;
  }

  private syncToGaussian(state: GaussianDynamicLightState, context: EngineContext): void {
    const scheduleLights = this.getScheduledLights(context);

    const lights = state.bindings.map((binding) => {
      const worldPosition = binding.light.getWorldPosition(new THREE.Vector3());

      const distanceRadius = binding.light.distance > 0 ? binding.light.distance : binding.defaultRadius;
      const radius = binding.radiusOverride ?? distanceRadius;

      // 命中 schedule 时直接跟随 factor 缓动；未命中时回退到强度归一化。
      const scheduleItem = scheduleLights?.get(binding.light) as { factor?: number } | undefined;
      const scheduleFactor = clamp01(scheduleItem?.factor ?? 1);
      const intensityFactor = clamp01(Math.max(binding.light.intensity, 0) / INTENSITY_REF);
      const driveFactor = scheduleItem ? scheduleFactor : intensityFactor;

      const strengthFactor = compressStrength(binding.strength);
      const opacity = Math.min(clamp01(driveFactor * strengthFactor), DYNAMIC_OPACITY_CAP);
      const colorOpacity = strengthFactor;

      // 仅当 schedule.factor≈0 才关，确保与 pointLight 同步缓动。
      const scheduleEnabled = scheduleItem ? scheduleFactor > 1e-3 : true;
      const visible = scheduleEnabled && binding.light.visible && radius > 0 && opacity > 0;

      return {
        id: binding.id,
        visible,
        position: worldPosition,
        color: binding.light.color.clone(),
        colorOpacity,
        radius: Math.max(radius, 0.001),
        opacity,
      };
    });

    GaussianComponent.setGaussianDynamicLights(state.scene, lights);
  }

  private getScheduledLights(context: EngineContext): LightScheduleState['lights'] | undefined {
    try {
      return getModule<LightScheduleState>(context, lightScheduleModule).lights;
    } catch {
      return undefined;
    }
  }
}

export const gaussianDynamicLightModule = new GaussianDynamicLightModule();
