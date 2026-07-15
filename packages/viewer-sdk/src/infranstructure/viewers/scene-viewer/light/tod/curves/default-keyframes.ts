/**
 * @changelog
 * | 版本   | 变更说明                                                                                 | 关联                                                                |
 * | v1.0.0 | 初始实现：DEFAULT_KEYFRAMES 5 段（midnight/dawn/day/dusk/night），基于真实日照色温曲线参数设计 | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §关键设计 §2 |
 * | v1.1.0 | 5 段补 mieCoefficient/mieDirectionalG（接入 TOD 驱动）；midnight/night 段 sun.showSunDisc=false（夜晚隐藏太阳圆盘） | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §5 §6 |
 * /@changelog
 *
 * @author DannyCheung
 */

import type { TodKeyframe } from '../tod-types';

/**
 * 5 段制默认关键帧表。
 *
 * 设计参考：真实日照色温曲线
 * - midnight：太阳在地平线下，仅微弱环境光（深蓝近黑）
 * - dawn   ：日出黎明，太阳刚出地平线，暖橙色（~2000K 色温感觉）
 * - day    ：正午前白天，太阳高悬，冷白光（~6500K）
 * - dusk   ：日落黄昏，红橙色调（~3000K + 红色偏移）
 * - night  ：入夜，深蓝调，仅环境光与少量月光感
 *
 * 字段约束：
 * - hour 必须按时间顺序递增（midnight=0 → night=20.5），便于二分查找
 * - sky.elevation 与 sky.azimuth 联合决定太阳方向（递增式日出→日落→月相）
 * - sun.intensity 与 ambient.intensity 共同决定整体亮度
 *
 * 用户配置 keyframes 时按 phase 主键深合并到本表，未提供字段沿用此默认值。
 */
export const DEFAULT_KEYFRAMES: readonly TodKeyframe[] = Object.freeze([
  {
    hour: 0,
    phase: 'midnight',
    sky: {
      elevation: -10,
      azimuth: 0,
      turbidity: 0.5,
      rayleigh: 0.05,
      mieCoefficient: 0.005,
      mieDirectionalG: 0.7,
    },
    sun: {
      color: '#0a0a20',
      intensity: 0.0,
      showSunDisc: false,
    },
    ambient: {
      color: '#0a0e2a',
      intensity: 0.05,
    },
  },
  {
    hour: 5.5,
    phase: 'dawn',
    sky: {
      elevation: 5,
      azimuth: 90,
      turbidity: 6,
      rayleigh: 2.5,
      mieCoefficient: 0.01,
      mieDirectionalG: 0.85,
    },
    sun: {
      color: '#ffb070',
      intensity: 0.6,
      showSunDisc: true,
    },
    ambient: {
      color: '#ffd0a0',
      intensity: 0.4,
    },
  },
  {
    hour: 9,
    phase: 'day',
    sky: {
      elevation: 60,
      azimuth: 135,
      turbidity: 10,
      rayleigh: 3,
      mieCoefficient: 0.005,
      mieDirectionalG: 0.8,
    },
    sun: {
      color: '#ffffff',
      intensity: 1.2,
      showSunDisc: true,
    },
    ambient: {
      color: '#ffffff',
      intensity: 0.8,
    },
  },
  {
    hour: 18.5,
    phase: 'dusk',
    sky: {
      elevation: 5,
      azimuth: 270,
      turbidity: 8,
      rayleigh: 3.5,
      mieCoefficient: 0.01,
      mieDirectionalG: 0.85,
    },
    sun: {
      color: '#ff5520',
      intensity: 0.7,
      showSunDisc: true,
    },
    ambient: {
      color: '#ffa070',
      intensity: 0.45,
    },
  },
  {
    hour: 20.5,
    phase: 'night',
    sky: {
      elevation: -5,
      azimuth: 315,
      turbidity: 1,
      rayleigh: 0.2,
      mieCoefficient: 0.005,
      mieDirectionalG: 0.7,
    },
    sun: {
      color: '#1a2050',
      intensity: 0.05,
      showSunDisc: false,
    },
    ambient: {
      color: '#1a2245',
      intensity: 0.12,
    },
  },
]);

/**
 * 深拷贝默认关键帧（用于初始化可变状态，避免外部修改污染常量）
 */
export function cloneDefaultKeyframes(): TodKeyframe[] {
  return DEFAULT_KEYFRAMES.map((kf) => ({
    hour: kf.hour,
    phase: kf.phase,
    sky: { ...kf.sky },
    sun: { ...kf.sun },
    ambient: { ...kf.ambient },
    hdriUrl: kf.hdriUrl,
  }));
}
