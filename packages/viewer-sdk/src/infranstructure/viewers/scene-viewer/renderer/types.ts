/**
 * @changelog
 * | 版本   | 变更说明                                | 关联                                                    |
 * | v1.0.0 | 初始实现：RendererModule 内部类型定义    | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3    |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';

/**
 * ToneMapping 类型到 Three.js 常量的映射
 */
export const TONE_MAPPING_MAP: Record<string, THREE.ToneMapping> = {
  None: THREE.NoToneMapping,
  Linear: THREE.LinearToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Cineon: THREE.CineonToneMapping,
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping,
};

/**
 * Three.js ToneMapping 常量到类型名称的反向映射
 */
export function getToneMappingName(mapping: THREE.ToneMapping): string {
  for (const [name, value] of Object.entries(TONE_MAPPING_MAP)) {
    if (value === mapping) {
      return name;
    }
  }
  return 'None';
}

/**
 * RendererModule 初始化配置
 */
export interface RendererModuleConfig {
  /** 抗锯齿 */
  antialias?: boolean;
  /** 像素比 */
  pixelRatio?: number;
  /** 是否启用阴影 */
  shadowMapEnabled?: boolean;
}
