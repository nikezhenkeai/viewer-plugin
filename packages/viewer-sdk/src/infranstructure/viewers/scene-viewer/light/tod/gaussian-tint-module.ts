/**
 * @changelog
 * | 版本   | 变更说明                                                                                                   | 关联                                                              |
 * | v1.0.0 | 初始实现：TOD Phase 2.1 高斯整体昼夜染色桥接模块（priority=71）。订阅 todModule.onTimeChanged，按 mix(sun.color, ambient.color, w) × strength 计算染色，经 GaussianComponent.setGaussianTint 下发到 scene 级全局 SplatEdit；零侵入 tod-module（不反向 import spark），gaussianTint=false 时零订阅零副作用 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 |
 * | v1.1.0 | 新增「夜晚变暗」亮度轴（与色相 strength 正交）：按 L=sun.intensity+ambient.intensity 相对全天峰值 maxL 归一，brightness=lerp(nightDarkness,1,L/maxL) 乘到染色色上；maxL 由关键帧动态求取，自适应自定义关键帧 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 |
 * | v1.2.0 | 优化染色公式（解耦亮度/色相，消除夜晚二次压暗）：色相按峰值归一只保留色偏；新增两个 0-1 用户旋钮 colorStrength（色相影响）/darknessStrength（压暗影响）；gaussianTint 默认改为开启 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState } from '../../types/ecs';
import type { LightingConfig, TodConfig } from '../../../../../types/gs';
import { rendererModule, type RendererModuleState } from '../../renderer/renderer-module';
import { parseColor } from '../color-utils';
import { GaussianComponent } from '../../components/gaussian-component';
import { todModule } from './tod-module';
import type { TimeChangedPayload, TodSnapshot } from './tod-types';

// ======================== 内部工具 ========================

/** 限幅到 [0, 1] */
function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

// ======================== State ========================

/**
 * GaussianTintModule 运行时状态。
 *
 * 不持有任何 Spark / SplatEdit 对象（那些由 GaussianComponent scene 级管理）；
 * 仅持配置参数 + 目标 scene + onTimeChanged 退订句柄。
 */
export interface GaussianTintState {
  /** 总开关（gaussianTint）。false 时本模块 init 不订阅、不染色，零副作用 */
  enabled: boolean;
  /** sun/ambient 混合权重 w（0=全太阳色，1=全环境色） */
  ambientWeight: number;
  /** 色相轴强度（0=不染色，1=完全色偏）—— 用户旋钮 */
  colorStrength: number;
  /** 亮度轴强度（0=不压暗，1=完全按 nightMul 压暗）—— 用户旋钮 */
  darknessStrength: number;
  /** 夜晚压暗最暗地板（nightMul 下限，0~1） */
  nightDarkness: number;
  /**
   * 全天光照强度峰值 `max(sun.intensity + ambient.intensity)`，用于亮度归一。
   * init 时由当前关键帧表动态求取，自适应自定义关键帧；<=0 时退化为不压暗。
   */
  dayIntensityRef: number;
  /** 染色作用的高斯场景（= RendererModule.state.scene，与 GaussianComponent.create 的 globalScene 同一实例） */
  scene: THREE.Scene;
  /** onTimeChanged 退订句柄；init 订阅、cleanup 退订 */
  unsubscribe: (() => void) | null;
}

// ======================== GaussianTintModule ========================

/**
 * GaussianTintModule — 高斯整体昼夜染色桥接（v1.0.0 — TOD Phase 2.1）
 *
 * 职责：
 * - 把 TOD 的昼夜色氛围（sun.color / ambient.color）转化为高斯主体的体积式整体调色
 * - 经事件总线（todModule.onTimeChanged）单向驱动，TOD 与 spark 解耦
 *
 * 设计要点：
 * - priority=71：晚于 todModule(70)，保证订阅时 TOD 已就绪（可读初始快照）
 * - 不反向 import spark：染色 edit 的构造与下发全部封装在 GaussianComponent（scene 级单例）
 * - DEC-TOD-001：仅在 lighting.timeOfDay 存在且 gaussianTint !== false 时由 LightModule 注册（默认开启）
 */
export class GaussianTintModule implements IEngineModule<GaussianTintState> {
  readonly name = 'gaussianTint';

  /** priority=71：紧跟 todModule(70) 之后 */
  readonly priority = 71;

  /**
   * create — 读取 timeOfDay 染色配置 + 解析目标 scene。
   */
  create(ctx: EngineContext, _loader: ModuleLoader): GaussianTintState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const cfg: TodConfig = lighting?.timeOfDay ?? {};
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);

    return {
      enabled: cfg.gaussianTint ?? true,
      ambientWeight: clamp01(cfg.gaussianTintAmbientWeight ?? 0.5),
      colorStrength: clamp01(cfg.gaussianTintColorStrength ?? 0.6),
      darknessStrength: clamp01(cfg.gaussianTintDarknessStrength ?? 0.7),
      nightDarkness: clamp01(cfg.gaussianTintNightDarkness ?? 0.25),
      dayIntensityRef: 0, // init 时按关键帧动态求取
      scene,
      unsubscribe: null,
    };
  }

  /**
   * init — 开启 scene 级染色 + 应用初始快照 + 订阅后续变化。
   *
   * @returns cleanup：退订 onTimeChanged + 关闭染色（edit 设为不可见）
   */
  init(context: EngineContext): () => void {
    const state = getModule<GaussianTintState>(context, gaussianTintModule);

    if (!state.enabled) {
      console.log('[GaussianTintModule] gaussianTint=false，跳过高斯昼夜染色（零副作用）');
      return () => {};
    }

    // 开启该 scene 的高斯染色（懒创建 SplatEdit；高斯未加载时仅记录目标，待加载后补建）
    GaussianComponent.setGaussianTintEnabled(state.scene, true);

    // 由关键帧表动态求全天光照峰值 maxL，作为夜晚压暗的归一基准（自适应自定义关键帧）
    state.dayIntensityRef = this.computeDayIntensityRef(context);

    // 应用初始快照：todModule.init 已在本模块 init 之前执行过首帧 applyTime，
    // 直接取当前快照，避免「开启后到首个 onTimeChanged 之间」的无色窗口。
    try {
      const snapshot = todModule.getSnapshot(context);
      this.applyTint(state, snapshot);
    } catch (err) {
      console.warn('[GaussianTintModule] 读取 TOD 初始快照失败，等待首个 onTimeChanged：', err);
    }

    // 订阅后续每次 applyTime（节流由 TOD 侧 applyThrottleHour 控制）
    state.unsubscribe = todModule.onTimeChanged(context, (payload: TimeChangedPayload) => {
      this.applyTint(state, payload.snapshot);
    });

    console.log(
      `[GaussianTintModule] init done: ambientWeight=${state.ambientWeight}, ` +
        `colorStrength=${state.colorStrength}, darknessStrength=${state.darknessStrength}, ` +
        `nightDarkness=${state.nightDarkness}, dayIntensityRef=${state.dayIntensityRef}`,
    );

    return () => {
      state.unsubscribe?.();
      state.unsubscribe = null;
      GaussianComponent.setGaussianTintEnabled(state.scene, false);
    };
  }

  /**
   * update — 无每帧逻辑（染色由事件总线驱动）。
   */
  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  /**
   * dispose — removeModuleState（退订与关闭由 init-cleanup 处理）。
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, gaussianTintModule);
  }

  // ==================== 内部核心 ====================

  /**
   * 由当前关键帧表求全天光照强度峰值 `max(sun.intensity + ambient.intensity)`。
   * 作为夜晚压暗的归一基准；读取失败或全 0 时返回 0（applyTint 内退化为不压暗）。
   */
  private computeDayIntensityRef(ctx: EngineContext): number {
    try {
      const keyframes = todModule.getKeyframes(ctx);
      let maxL = 0;
      for (const kf of keyframes) {
        const l = (kf.sun?.intensity ?? 0) + (kf.ambient?.intensity ?? 0);
        if (l > maxL) maxL = l;
      }
      return maxL;
    } catch (err) {
      console.warn('[GaussianTintModule] 读取关键帧求亮度峰值失败，夜晚压暗退化为不压暗：', err);
      return 0;
    }
  }

  /**
   * 由快照计算染色颜色并下发（亮度轴 / 色相轴解耦）：
   *   rawChroma  = mix(sun.color, ambient.color, w)
   *   hue        = rawChroma / max(r,g,b)                         // 峰值归一：剥离亮度、只留色偏（消除夜晚二次压暗）
   *   colorCast  = lerp(white, hue, colorStrength)                // 色相轴（用户旋钮）
   *   nightMul   = lerp(nightDarkness, 1, clamp01(L / maxL))      // L = sun.intensity + ambient.intensity
   *   brightness = lerp(1, nightMul, darknessStrength)            // 亮度轴（用户旋钮）
   *   finalTint  = colorCast × brightness
   *
   * - 色相与亮度完全正交：colorStrength=0 → 纯灰度按 brightness 压暗；darknessStrength=0 → 仅色偏不压暗
   * - 峰值归一确保夜晚不再因色值本身偏暗而被「二次压暗」，夜晚只受 brightness 控制
   * - 全部 RGB 空间（MULTIPLY 下发，行为可预测），经 setGaussianTint 写入 scene 级 SDF（O(1)）
   */
  private applyTint(state: GaussianTintState, snapshot: TodSnapshot): void {
    const sun = new THREE.Color(parseColor(snapshot.sun.color, 0xffffff));
    const ambient = new THREE.Color(parseColor(snapshot.ambient.color, 0xffffff));

    // 色相：mix → 峰值归一（剥离亮度）→ 按 colorStrength 在白色与色偏间 lerp
    const mixed = sun.clone().lerp(ambient, state.ambientWeight);
    const peak = Math.max(mixed.r, mixed.g, mixed.b, 1e-4);
    const hueR = mixed.r / peak;
    const hueG = mixed.g / peak;
    const hueB = mixed.b / peak;
    const cs = state.colorStrength;
    const tint = new THREE.Color(1 - cs + cs * hueR, 1 - cs + cs * hueG, 1 - cs + cs * hueB);

    // 亮度：按时段光照相对全天峰值归一 → nightMul（受地板约束）→ 按 darknessStrength 缩放压暗影响
    const luminance = (snapshot.sun.intensity ?? 0) + (snapshot.ambient.intensity ?? 0);
    const dayFactor = state.dayIntensityRef > 0 ? clamp01(luminance / state.dayIntensityRef) : 1;
    const nightMul = state.nightDarkness + (1 - state.nightDarkness) * dayFactor;
    const brightness = 1 - state.darknessStrength * (1 - nightMul);
    tint.multiplyScalar(brightness);

    GaussianComponent.setGaussianTint(state.scene, tint);
  }
}

// ======================== 模块单例导出 ========================

export const gaussianTintModule = new GaussianTintModule();
