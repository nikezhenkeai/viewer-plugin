/**
 * @changelog
 * | 版本   | 变更说明                                                                  | 关联                                                       |
 * | v1.0.0 | 初始实现：后处理效果工厂 + 枚举映射 + 默认值（SMAA/Bloom/SSAO/ToneMapping） | REQ: 20260617-postprocessing TECH: postprocessing-pmndrs-integration |
 * | v1.1.0 | 调整启用语义：各具体效果默认 enabled=false（需显式开启），仅总开关默认 true；修正「字段存在即启用」 | REQ: 20260617-postprocessing 配置逻辑调整 |
 * | v1.2.0 | pmndrsToneMapping 改为默认 enabled=true（颜色基础项）：后处理旁路原生 ACES，须由其接管避免偏亮 | REQ: 20260617-postprocessing 色调映射接管 |
 * | v1.3.0 | pmndrsToneMapping 新增 exposure（默认 1.0）：经全局 renderer.toneMappingExposure 生效（ToneMappingEffect 无独立 exposure 参数） | REQ: 20260617-postprocessing 曝光配置 |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import { BloomEffect, SMAAEffect, SMAAPreset, SSAOEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import type {
  AntialiasingConfig,
  BloomConfig,
  PmndrsToneMappingMode,
  PostProcessingConfig,
  SmaaQuality,
  SSAOConfig,
  PmndrsToneMappingConfig,
} from '../../../../../types';

/**
 * pmndrs ToneMapping 模式名 → postprocessing.ToneMappingMode 枚举
 */
export const TONE_MAPPING_MODE_MAP: Record<PmndrsToneMappingMode, ToneMappingMode> = {
  Linear: ToneMappingMode.LINEAR,
  Reinhard: ToneMappingMode.REINHARD,
  Reinhard2: ToneMappingMode.REINHARD2,
  Reinhard2Adaptive: ToneMappingMode.REINHARD2_ADAPTIVE,
  Uncharted2: ToneMappingMode.UNCHARTED2,
  OptimizedCineon: ToneMappingMode.OPTIMIZED_CINEON,
  Cineon: ToneMappingMode.CINEON,
  ACESFilmic: ToneMappingMode.ACES_FILMIC,
  AgX: ToneMappingMode.AGX,
  Neutral: ToneMappingMode.NEUTRAL,
};

/**
 * SMAA 质量预设名 → postprocessing.SMAAPreset 枚举
 */
export const SMAA_PRESET_MAP: Record<SmaaQuality, SMAAPreset> = {
  low: SMAAPreset.LOW,
  medium: SMAAPreset.MEDIUM,
  high: SMAAPreset.HIGH,
  ultra: SMAAPreset.ULTRA,
};

/** 已归一化（填充默认值）的后处理配置，模块内部以此为单一可变状态源 */
export interface ResolvedPostProcessingConfig {
  enabled: boolean;
  multisampling: number;
  antialiasing: Required<AntialiasingConfig>;
  bloom: Required<BloomConfig>;
  ssao: Required<SSAOConfig>;
  pmndrsToneMapping: Required<PmndrsToneMappingConfig>;
}

/**
 * 将外部配置归一化为带默认值的运行时配置。
 *
 * 启用语义（v1.2 调整）：
 * - 后处理**总开关** `enabled` 默认 `true`（写了 `postProcessing` 字段即开启管线；置 `false` 关闭全部）。
 * - **视觉特效**（AA/Bloom/SSAO）默认 `enabled=false`，需在配置中显式 `enabled: true` 才开启。
 * - **pmndrsToneMapping 默认 `enabled=true`**（颜色基础项，非视觉特效）：后处理启用后 EffectPass 会令
 *   场景渲染到离屏 buffer，Three.js 随即旁路原生 renderer.toneMapping，必须由 ToneMappingEffect 接管
 *   色调映射，否则画面整体偏亮（参见 docs/postprocessing-config.md）。
 *
 * 其余参数（preset/intensity/radius 等）在对应效果开启时填充推荐默认值。
 */
export function resolvePostProcessingConfig(config: PostProcessingConfig): ResolvedPostProcessingConfig {
  return {
    enabled: config.enabled ?? true,
    multisampling: config.multisampling ?? 0,
    antialiasing: {
      enabled: config.antialiasing?.enabled ?? false,
      preset: config.antialiasing?.preset ?? 'high',
    },
    bloom: {
      enabled: config.bloom?.enabled ?? false,
      intensity: config.bloom?.intensity ?? 1.0,
      luminanceThreshold: config.bloom?.luminanceThreshold ?? 0.9,
      luminanceSmoothing: config.bloom?.luminanceSmoothing ?? 0.025,
      radius: config.bloom?.radius ?? 0.85,
      mipmapBlur: config.bloom?.mipmapBlur ?? true,
    },
    ssao: {
      enabled: config.ssao?.enabled ?? false,
      samples: config.ssao?.samples ?? 9,
      rings: config.ssao?.rings ?? 7,
      radius: config.ssao?.radius ?? 0.1825,
      intensity: config.ssao?.intensity ?? 1.0,
      bias: config.ssao?.bias ?? 0.025,
      fade: config.ssao?.fade ?? 0.01,
      resolutionScale: config.ssao?.resolutionScale ?? 1.0,
    },
    pmndrsToneMapping: {
      // 颜色基础项：默认 true，接管被后处理旁路的原生 ACES，避免画面偏亮
      enabled: config.pmndrsToneMapping?.enabled ?? true,
      mode: config.pmndrsToneMapping?.mode ?? 'ACESFilmic',
      // 曝光：对齐原生 renderer.toneMappingExposure 默认 1.0；经全局 toneMappingExposure 生效
      exposure: config.pmndrsToneMapping?.exposure ?? 1.0,
    },
  };
}

/**
 * 创建 SMAA 抗锯齿效果
 */
export function createSmaaEffect(cfg: Required<AntialiasingConfig>): SMAAEffect {
  return new SMAAEffect({ preset: SMAA_PRESET_MAP[cfg.preset] });
}

/**
 * 创建 Bloom 泛光效果
 */
export function createBloomEffect(cfg: Required<BloomConfig>): BloomEffect {
  return new BloomEffect({
    intensity: cfg.intensity,
    luminanceThreshold: cfg.luminanceThreshold,
    luminanceSmoothing: cfg.luminanceSmoothing,
    radius: cfg.radius,
    mipmapBlur: cfg.mipmapBlur,
  });
}

/**
 * 创建 SSAO 环境光遮蔽效果
 *
 * @param camera 主相机
 * @param normalBuffer NormalPass 输出的法线纹理
 * @param cfg 归一化后的 SSAO 配置
 */
export function createSsaoEffect(
  camera: THREE.Camera,
  normalBuffer: THREE.Texture,
  cfg: Required<SSAOConfig>,
): SSAOEffect {
  return new SSAOEffect(camera, normalBuffer, {
    samples: cfg.samples,
    rings: cfg.rings,
    radius: cfg.radius,
    intensity: cfg.intensity,
    bias: cfg.bias,
    fade: cfg.fade,
    resolutionScale: cfg.resolutionScale,
  });
}

/**
 * 创建 pmndrs ToneMapping 色调映射效果
 */
export function createToneMappingEffect(cfg: Required<PmndrsToneMappingConfig>): ToneMappingEffect {
  return new ToneMappingEffect({ mode: TONE_MAPPING_MODE_MAP[cfg.mode] });
}
