/**
 * @changelog
 * | 版本   | 变更说明                                      | 关联                                                     |
 * | v1.0.0 | 新增：统一阴影配置解析工具（全局默认 + 局部覆盖） | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * /@changelog
 *
 * @author DannyCheung
 */

import type { LightingShadowConfig, ShadowConfig } from '../../../../../types/gs';

export const DEFAULT_SHADOW_MAP_SIZE = 2048;
export const DEFAULT_SHADOW_BIAS = -0.0005;
export const DEFAULT_SHADOW_NORMAL_BIAS = 0;

export interface ShadowCameraBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
}

export interface ResolvedShadowConfig {
  enabled: boolean;
  mapSize: number;
  camera: ShadowCameraBounds;
  bias: number;
  normalBias: number;
}

export interface ResolveShadowConfigOptions {
  defaultEnabled?: boolean;
  defaultCamera: ShadowCameraBounds;
}

/**
 * 统一解析阴影配置：perLight 显式值 > lighting.shadow.default* > 内置默认。
 */
export function resolveShadowConfig(
  globalShadow: LightingShadowConfig | undefined,
  perLightShadow: ShadowConfig | undefined,
  options: ResolveShadowConfigOptions,
): ResolvedShadowConfig {
  const mapSize = perLightShadow?.mapSize ?? globalShadow?.defaultMapSize ?? DEFAULT_SHADOW_MAP_SIZE;
  const bias = perLightShadow?.bias ?? globalShadow?.defaultBias ?? DEFAULT_SHADOW_BIAS;
  const normalBias = perLightShadow?.normalBias ?? globalShadow?.defaultNormalBias ?? DEFAULT_SHADOW_NORMAL_BIAS;

  const { defaultCamera } = options;
  const camera: ShadowCameraBounds = {
    left: perLightShadow?.camera?.left ?? defaultCamera.left,
    right: perLightShadow?.camera?.right ?? defaultCamera.right,
    top: perLightShadow?.camera?.top ?? defaultCamera.top,
    bottom: perLightShadow?.camera?.bottom ?? defaultCamera.bottom,
    near: perLightShadow?.camera?.near ?? defaultCamera.near,
    far: perLightShadow?.camera?.far ?? defaultCamera.far,
  };

  return {
    enabled: perLightShadow?.enabled ?? options.defaultEnabled ?? false,
    mapSize,
    camera,
    bias,
    normalBias,
  };
}
