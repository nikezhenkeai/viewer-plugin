/**
 * @changelog
 * | 版本   | 变更说明                                                     | 关联                                                          |
 * | v1.0.0 | 新增跟随人物的 DirectionalLight 阴影模块，支持每帧同步角色位置 | REQ: 20260520-light-shadow-phase3 TECH: phase-3 plan §4.4 |
 * | v1.1.0 | Phase4：跟随方向光阴影改为 resolveShadowConfig 解析，支持全局 default* 回填 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * | v1.2.0 | TOD 接管：新增 setSunAppearance（TOD 驱动 color/intensity）+ setDynamicDirection（按 TOD 太阳方向重定位 light，固定角度时传 null 用 config offset）；syncToTarget 支持动态方向 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.A |
 * /@changelog
 *
 * @author DannyCheung
 */

/* eslint-disable no-param-reassign */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type {
  ColorValue,
  FollowDirectionalShadowConfig,
  LightingConfig,
  LightingShadowConfig,
} from '../../../../../types/gs';
import type { LightState } from '../types';
import { lightModule } from '../light-module';
import { parseColor } from '../color-utils';
import { resolveShadowConfig } from '../shadow/resolve-shadow-config';

const DEFAULT_OFFSET: [number, number, number] = [-6, 10, 6];
const DEFAULT_TARGET_OFFSET: [number, number, number] = [0, 0, 0];

export interface FollowDirectionalShadowState {
  light: THREE.DirectionalLight;
  target: THREE.Object3D;
  offset: THREE.Vector3;
  targetOffset: THREE.Vector3;
  targetGetter: (() => THREE.Vector3 | null) | null;
  /**
   * TOD 动态方向（单位向量，指向「太阳所在方位」）。
   * - null：使用 config 的固定 offset（默认行为）
   * - 非 null：light.position = playerPos + dir × |offset|，使阴影方向跟随 TOD 太阳
   */
  dynamicDirection: THREE.Vector3 | null;
}

function toVector3(value: [number, number, number] | undefined, fallback: [number, number, number]): THREE.Vector3 {
  const source = value ?? fallback;
  return new THREE.Vector3(source[0], source[1], source[2]);
}

function applyShadowConfig(
  light: THREE.DirectionalLight,
  config: FollowDirectionalShadowConfig | undefined,
  globalShadow: LightingShadowConfig | undefined,
): void {
  const resolvedShadow = resolveShadowConfig(globalShadow, config?.shadow, {
    defaultEnabled: true,
    defaultCamera: {
      left: -12,
      right: 12,
      top: 12,
      bottom: -12,
      near: 0.5,
      far: 60,
    },
  });

  light.castShadow = resolvedShadow.enabled;
  light.shadow.mapSize.set(resolvedShadow.mapSize, resolvedShadow.mapSize);

  const { camera } = light.shadow;
  camera.left = resolvedShadow.camera.left;
  camera.right = resolvedShadow.camera.right;
  camera.top = resolvedShadow.camera.top;
  camera.bottom = resolvedShadow.camera.bottom;
  camera.near = resolvedShadow.camera.near;
  camera.far = resolvedShadow.camera.far;
  camera.updateProjectionMatrix();

  light.shadow.bias = resolvedShadow.bias;
  light.shadow.normalBias = resolvedShadow.normalBias;
}

export class FollowDirectionalShadowModule implements IEngineModule<FollowDirectionalShadowState> {
  readonly name = 'followDirectionalShadow';

  /** priority=64：晚于 directional，早于 shadow/cloud */
  readonly priority = 64;

  create(ctx: EngineContext, _loader: ModuleLoader): FollowDirectionalShadowState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const globalShadow = lighting?.shadow;
    const config = globalShadow?.followDirectional;
    const light = new THREE.DirectionalLight(parseColor(config?.color, 0xffffff), config?.intensity ?? 1);
    const target = new THREE.Object3D();

    light.name = config?.name ?? '__player_follow_shadow';
    target.name = `${light.name}_target`;
    light.target = target;
    applyShadowConfig(light, config, globalShadow);

    return {
      light,
      target,
      offset: toVector3(config?.offset, DEFAULT_OFFSET),
      targetOffset: toVector3(config?.targetOffset, DEFAULT_TARGET_OFFSET),
      targetGetter: null,
      dynamicDirection: null,
    };
  }

  init(context: EngineContext): () => void {
    const state = getModule<FollowDirectionalShadowState>(context, followDirectionalShadowModule);
    const lightState = getModule<LightState>(context, lightModule);

    lightState.lightGroup.add(state.target);
    lightState.lightGroup.add(state.light);

    return () => {
      lightState.lightGroup.remove(state.light);
      lightState.lightGroup.remove(state.target);
      state.light.dispose();
    };
  }

  update(_deltaTime: number, context: EngineContext): void {
    this.syncToTarget(context);
  }

  dispose(context: EngineContext): void {
    removeModuleState(context, followDirectionalShadowModule);
  }

  setTargetGetter(ctx: EngineContext, getter: (() => THREE.Vector3 | null) | null): void {
    assertModuleRegistered(ctx, this, 'lighting.followDirectionalShadow');
    const state = getModule<FollowDirectionalShadowState>(ctx, followDirectionalShadowModule);
    state.targetGetter = getter;
  }

  /**
   * TOD 接管：设置太阳光颜色 / 强度（替代 config 的恒定 intensity，使其随昼夜变化）。
   */
  setSunAppearance(ctx: EngineContext, color: ColorValue, intensity: number): void {
    assertModuleRegistered(ctx, this, 'lighting.followDirectionalShadow');
    const state = getModule<FollowDirectionalShadowState>(ctx, followDirectionalShadowModule);
    state.light.color.setHex(parseColor(color, 0xffffff));
    state.light.intensity = intensity;
  }

  /**
   * TOD 接管：设置太阳光方向。
   * @param dir 单位向量（指向太阳所在方位）；传 null 则恢复使用 config 的固定 offset 方向。
   */
  setDynamicDirection(ctx: EngineContext, dir: THREE.Vector3 | null): void {
    assertModuleRegistered(ctx, this, 'lighting.followDirectionalShadow');
    const state = getModule<FollowDirectionalShadowState>(ctx, followDirectionalShadowModule);
    state.dynamicDirection = dir ? dir.clone().normalize() : null;
    this.syncToTarget(ctx);
  }

  syncToTarget(ctx: EngineContext): void {
    const state = getModule<FollowDirectionalShadowState>(ctx, followDirectionalShadowModule);
    const targetPosition = state.targetGetter?.();
    if (!targetPosition) return;

    // 动态方向（TOD 角度）：light.position = playerPos + dir × |offset|，方向跟随太阳方位；
    // 否则使用 config 固定 offset。两种情况 target 都跟随玩家（targetOffset）。
    if (state.dynamicDirection) {
      const distance = state.offset.length() || 12;
      state.light.position.copy(targetPosition).addScaledVector(state.dynamicDirection, distance);
    } else {
      state.light.position.copy(targetPosition).add(state.offset);
    }
    state.target.position.copy(targetPosition).add(state.targetOffset);
    state.target.updateMatrixWorld();
    state.light.updateMatrixWorld();
  }
}

export const followDirectionalShadowModule = new FollowDirectionalShadowModule();
