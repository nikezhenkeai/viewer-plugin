/**
 * @changelog
 * | 版本   | 变更说明                                                                                 | 关联                                                                |
 * | v1.0.0 | 初始实现：KeyframeCurve（实现 TodCurve 接口）；段内线性插值数值字段 + HSL 空间颜色 lerp；跨 midnight (23.x → 0.x) 环绕处理 | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §关键设计 §2 |
 * | v1.1.0 | lerpSky 增 mieCoefficient/mieDirectionalG 线性插值（?? 默认兜底 0.005/0.8）；lerpSun 透传 showSunDisc（按 t<0.5 取端点布尔，配合 phase 中点切换） | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §5 §6 |
 * | v1.2.0 | 修复颜色插值「过绿/过青」：lerpColorHSL 的 hue 改走最短弧（避免蓝↔橙直线穿过绿）+ 灰/白(s≈0)端点借用对端 hue（避免向 hue=0 红方向扫色） | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.color |
 * | v1.3.0 | 晨昏「过艳粉紫」柔化：lerpColorHSL 过渡中段按 hue 跨度（越接近对色越强）钟形降饱和，端点饱和度不变；消除蓝↔橙最短弧中点的高饱和品红 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.color |
 * | v1.4.0 | lerpAmbient 新增 iblIntensity 线性插值（缺省回退 intensity），使 HDRI 模式下 IBL 强度随 TOD 时间连续变化 | REQ: 20260612-tod-ibl-intensity-curve |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import type {
  TodCurve,
  TodKeyframe,
  TodSnapshot,
  TodSkyKeyframe,
  TodSunKeyframe,
  TodAmbientKeyframe,
} from '../tod-types';
import { parseColor } from '../../color-utils';

// ======================== 内部工具 ========================

/**
 * 将任意 hour 归一化到 [0, 24)
 */
function normalizeHour(hour: number): number {
  const h = hour % 24;
  return h < 0 ? h + 24 : h;
}

/**
 * 标量线性插值
 */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * HSL 空间颜色插值（输出 hex 字符串 '#rrggbb'），**hue 走最短弧**。
 *
 * 修复：Three.js 原生 `Color.lerpHSL` 对 hue 做线性插值，会让「蓝(0.667)↔橙(0.074)」
 * 这类跨度 > 0.5 的端点**沿长边穿过青/绿**（即 dawn/dusk 诡异变绿的根因）。
 * 这里改为沿 hue 圆环最短弧插值（蓝↔橙短边经品红/红），更符合真实晨昏色。
 *
 * 另：灰/白/黑（饱和度 ≈ 0）的 hue 无意义（THREE 记为 0=红），直接参与插值会把过渡
 * 拉向红方向；故当一端 s≈0 时借用另一端的 hue，仅插值 s/l（如 day 纯白 → dusk 暖橙）。
 *
 * **中段降饱和（v1.3.0）**：蓝↔橙是近似对色，最短弧中点必然经过高饱和的品红/紫（看着艳）。
 * 为此在过渡中段按 hue 跨度做钟形降饱和：跨度越接近对色（|dh|→0.5）压得越多，
 * 端点（t=0/1，即关键帧本身）饱和度完全不变 —— 既保留晨昏彩感，又抹掉刺眼的中点艳色。
 */
const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _hslA = { h: 0, s: 0, l: 0 };
const _hslB = { h: 0, s: 0, l: 0 };

/** 对色（|dh|=0.5）时中点的最大降饱和比例：satScale 最低降到 1 - 0.6 = 0.4（饱和度压到 40%） */
const SAT_DIP_MAX = 0.6;

function lerpColorHSL(fromHex: number, toHex: number, t: number): string {
  _tmpColorA.setHex(fromHex);
  _tmpColorB.setHex(toHex);
  _tmpColorA.getHSL(_hslA);
  _tmpColorB.getHSL(_hslB);

  let h1 = _hslA.h;
  let h2 = _hslB.h;
  // 无色相端点（灰/白/黑）：借用对端 hue，避免向 hue=0（红）扫色
  const EPS = 1e-4;
  if (_hslA.s < EPS) h1 = h2;
  if (_hslB.s < EPS) h2 = h1;

  // hue 最短弧：把差值规约到 [-0.5, 0.5]
  let dh = h2 - h1;
  if (dh > 0.5) dh -= 1;
  else if (dh < -0.5) dh += 1;
  let h = h1 + dh * t;
  h -= Math.floor(h); // 规约回 [0, 1)

  // 中段降饱和：arcFrac=|dh|/0.5（0~1，越接近对色越大）；bell=4t(1−t)（端点 0、中点 1）
  const arcFrac = Math.abs(dh) / 0.5;
  const bell = 4 * t * (1 - t);
  const satScale = 1 - SAT_DIP_MAX * arcFrac * bell;

  const s = lerp(_hslA.s, _hslB.s, t) * satScale;
  const l = lerp(_hslA.l, _hslB.l, t);
  _tmpColorA.setHSL(h, s, l);
  return `#${_tmpColorA.getHexString()}`;
}

/**
 * 插值 sky 字段（全部数值，线性 lerp）
 *
 * mieCoefficient/mieDirectionalG 为 v1.1.0 接入 TOD 的可选字段，缺省兜底 0.005/0.8（与 SkyModule 默认一致）。
 */
function lerpSky(from: TodSkyKeyframe, to: TodSkyKeyframe, t: number): TodSkyKeyframe {
  return {
    elevation: lerp(from.elevation, to.elevation, t),
    azimuth: lerpAzimuth(from.azimuth, to.azimuth, t),
    turbidity: lerp(from.turbidity, to.turbidity, t),
    rayleigh: lerp(from.rayleigh, to.rayleigh, t),
    mieCoefficient: lerp(from.mieCoefficient ?? 0.005, to.mieCoefficient ?? 0.005, t),
    mieDirectionalG: lerp(from.mieDirectionalG ?? 0.8, to.mieDirectionalG ?? 0.8, t),
  };
}

/**
 * 方位角插值：取最短弧（避免 359° → 1° 时反向旋转 358°）
 */
function lerpAzimuth(from: number, to: number, t: number): number {
  let delta = to - from;
  // 归一化到 [-180, 180] 取最短弧
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return from + delta * t;
}

function lerpSun(from: TodSunKeyframe, to: TodSunKeyframe, t: number): TodSunKeyframe {
  return {
    color: lerpColorHSL(parseColor(from.color, 0xffffff), parseColor(to.color, 0xffffff), t),
    intensity: lerp(from.intensity, to.intensity, t),
    // showSunDisc 为布尔，不可插值：按 t<0.5 取端点（与 phase 中点切换一致）；缺省兜底 true
    showSunDisc: (t < 0.5 ? from.showSunDisc : to.showSunDisc) ?? true,
  };
}

function lerpAmbient(from: TodAmbientKeyframe, to: TodAmbientKeyframe, t: number): TodAmbientKeyframe {
  return {
    color: lerpColorHSL(parseColor(from.color, 0xffffff), parseColor(to.color, 0xffffff), t),
    intensity: lerp(from.intensity, to.intensity, t),
    // v1.4.0：IBL 环境强度随 TOD 连续插值（HDRI 模式下驱动 scene.environmentIntensity）；
    // 关键帧未显式给 iblIntensity 时回退到 intensity（与 AmbientLight 亮度同曲线）。
    iblIntensity: lerp(from.iblIntensity ?? from.intensity, to.iblIntensity ?? to.intensity, t),
  };
}

// ======================== KeyframeCurve ========================

/**
 * KeyframeCurve — 关键帧 + 段内线性插值的 TodCurve 实现。
 *
 * 算法：
 * 1. evaluate(hour) 先归一化到 [0, 24)
 * 2. 在已排序（按 hour 升序）的 keyframes 中定位左右两个邻接关键帧
 * 3. 跨 midnight 环绕：当 hour 大于最后一帧或小于第一帧，用 lastKf 与 firstKf+24 做插值
 * 4. 段内 t = (hour - leftHour) / (rightHour - leftHour)
 * 5. 数值字段线性 lerp；颜色字段 HSL 空间 lerp；返回完整 TodSnapshot
 *
 * 性能：O(K) 关键帧定位（K=5，常量级），无 alloc 热点（颜色用模块级临时对象）
 */
export class KeyframeCurve implements TodCurve {
  /** 已按 hour 升序排序的关键帧表（构造时复制并排序，外部修改不影响内部） */
  private readonly sorted: TodKeyframe[];

  constructor(keyframes: readonly TodKeyframe[]) {
    if (keyframes.length === 0) {
      throw new Error('[KeyframeCurve] keyframes 不能为空');
    }
    this.sorted = [...keyframes].sort((a, b) => a.hour - b.hour);
  }

  evaluate(hour: number): TodSnapshot {
    const h = normalizeHour(hour);
    const kfs = this.sorted;

    // 单关键帧退化：直接返回该帧（深拷贝防外部修改）
    if (kfs.length === 1) {
      const only = kfs[0];
      return {
        hour: h,
        phase: only.phase,
        sky: { ...only.sky },
        sun: { ...only.sun },
        ambient: { ...only.ambient },
        hdriPhase: only.phase,
      };
    }

    const first = kfs[0];
    const last = kfs[kfs.length - 1];

    // 跨 midnight 环绕：h ∈ [last.hour, 24) 或 h ∈ [0, first.hour)
    if (h < first.hour) {
      // 用 last 与 first+24 插值；当前 phase 取较接近的一端
      const leftHour = last.hour - 24; // 把 last 视作前一周期的末帧
      const rightHour = first.hour;
      const t = (h - leftHour) / (rightHour - leftHour);
      return this.lerpSegment(last, first, t, h);
    }
    if (h >= last.hour) {
      // 用 last 与 first+24 插值
      const leftHour = last.hour;
      const rightHour = first.hour + 24;
      const t = (h - leftHour) / (rightHour - leftHour);
      return this.lerpSegment(last, first, t, h);
    }

    // 正常段内：找到 left.hour <= h < right.hour 的邻接对
    for (let i = 0; i < kfs.length - 1; i++) {
      const left = kfs[i];
      const right = kfs[i + 1];
      if (h >= left.hour && h < right.hour) {
        const t = (h - left.hour) / (right.hour - left.hour);
        return this.lerpSegment(left, right, t, h);
      }
    }

    // 理论不可达（兜底返回最后一帧）
    return {
      hour: h,
      phase: last.phase,
      sky: { ...last.sky },
      sun: { ...last.sun },
      ambient: { ...last.ambient },
      hdriPhase: last.phase,
    };
  }

  /**
   * 段内插值：根据 t（0=left, 1=right）决定 phase / hdriPhase 归属，按字段插值。
   *
   * Phase 归属规则：t < 0.5 时归 left，否则归 right（中点切换，配合 onPhaseChanged 仅跨界触发）。
   */
  private lerpSegment(left: TodKeyframe, right: TodKeyframe, t: number, hour: number): TodSnapshot {
    const phase = t < 0.5 ? left.phase : right.phase;
    return {
      hour,
      phase,
      sky: lerpSky(left.sky, right.sky, t),
      sun: lerpSun(left.sun, right.sun, t),
      ambient: lerpAmbient(left.ambient, right.ambient, t),
      hdriPhase: phase,
    };
  }
}
