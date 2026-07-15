/**
 * @changelog
 * | 版本   | 变更说明                                                                                                     | 关联                                                                |
 * | v1.0.0 | 初始实现：TodModule（priority=70）— IEngineModule 完整生命周期 + 24h 控制 API + 双事件总线（onTimeChanged / onPhaseChanged）+ applyTime 协调 sky/ambient/hdri + HDRI 按需懒加载 + manualOverride 互锁；零侵入子模块（仅调用 public API），DA-7 A 方案按字段决策注册 | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §关键设计 |
 * | v1.0.1 | 修正时间流速语义：HOUR_PER_SECOND 由 1 改为 1/3600，使 speed=1 严格对应真实时间流逝（真实 86400 秒走完游戏 24 小时） | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §3 |
 * | v1.1.0 | TOD Phase1 修复：applyTime 补传 mieCoefficient/mieDirectionalG（接入 TOD 大气全量驱动）+ 太阳圆盘 showSunDisc 随 phase 显隐（night/midnight 默认隐藏）+ init 下发 HDRI 过渡配置（hdriTransitionMode/transitionDuration）到 hdriModule | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §5 §6 §7 |
 * | v1.2.0 | 刷新颗粒度可配置：THROTTLE_THRESHOLD 改名 DEFAULT_APPLY_THROTTLE_HOUR 作兜底，create 读取 TodConfig.applyThrottleHour 存入 TodState，update 用 state 字段替换写死阈值；init 向 hdriModule 下发 transitionAmbientCompensation（intensity 过渡补偿系数） | REQ: 20260612-hdri-intensity-ambient-compensation |
 * | v1.3.0 | init 下发 intensity 过渡曲线参数：transitionDuration 默认 1.5→0.5；新增下发 transitionSwapAlpha（最暗点系数，默认 0.25） | REQ: 20260612-hdri-intensity-ambient-compensation |
 * | v1.4.0 | 新增 getSpeed API（读取当前 playback.speed），供 DebugPanel 初始化时同步真实流速（修复面板流速恒显示 1 的问题） | REQ: 20260612-tod-panel-speed-fix |
 * | v1.5.0 | init 下发 hdriAsBackground 持久开关到 hdriModule（在首帧 applyTime 之前），控制每相位 HDRI 是否同时作为 scene.background；并在开启时调 skyModule.setSkyVisible(false) 隐藏程序化 Sky 穹顶（否则穹顶遮挡 HDRI 背景） | REQ: 20260612-hdri-as-background-toggle |
 * | v1.6.0 | TOD 接管太阳光（方案A）：检测到 followDirectionalShadow 注册时，隐藏 SkySun 平行光，改由 applyTime 驱动 followDirectional 的 color/intensity（夜晚随关键帧变暗，修复人物恒亮）+ 方向（sunUseFixedAngle 控制固定/跟随 TOD）。HDRI/ambient 互斥（方案B）：HDRI 模式下关闭 AmbientLight（IBL 单一来源），非 HDRI 模式维持 keyframe ambient | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.A §2.B |
 * | v1.7.0 | HDRI 模式下 IBL 强度随时间变化：applyTime 每帧按 snapshot.ambient.iblIntensity（缺省回退 intensity）调 hdriModule.setEnvironmentIntensity 驱动 scene.environmentIntensity 基准值（此前固定 1.0 不随时间变）；跨 phase 换图淡入淡出由 hdriModule 在该 base 上叠加 dip，绝不超过当前值 | REQ: 20260612-tod-ibl-intensity-curve |
 * | v1.8.0 | Phase 2.2：hdriMode 判定纳入 envMapMode='renderEnvMap'（renderEnvMap 烘焙注入也属 IBL 单源，applyTime 同样关闭 AmbientLight 避免双计）；新增 renderEnvMapMode 状态，applyHdri 在该模式下短路忽略 hdriUrls 懒加载（与 renderEnvMap 互斥，避免仍下载 HDRI 文件覆盖烘焙结果） | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * | v1.9.0 | 新增 hdriEnable 开关支持：timeOfDay.hdriEnable=false 时 init 跳过全部 HDRI 逻辑（不下发过渡配置、不打印 hdriUrls 误导警告），hdriMode/renderEnvMapMode 均为 false，applyTime 走关键帧 AmbientLight 分支（环境光随时段 color/intensity 变化），不启用任何 IBL | REQ: 20260612-tod-hdri-enable-toggle |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type {
  ColorValue,
  LightingConfig,
  TodConfig,
  TodKeyframe,
  TodPhase,
  PartialTodKeyframe,
  InitialTimeInput,
} from '../../../../../types/gs';
import type {
  TodCurve,
  TodSnapshot,
  TodPlaybackState,
  TodState,
  TimeChangedListener,
  TimeChangedPayload,
  PhaseChangedListener,
  PhaseChangedPayload,
} from './tod-types';
import { skyModule } from '../sky/sky-module';
import { ambientModule } from '../ambient/ambient-module';
import { hdriModule } from '../hdri/hdri-module';
import { followDirectionalShadowModule } from '../directional/follow-directional-shadow-module';
import { KeyframeCurve } from './curves/keyframe-curve';
import { cloneDefaultKeyframes } from './curves/default-keyframes';

// ======================== 常量 ========================

/**
 * 默认刷新颗粒度（节流阈值）：当前 hour 与 lastAppliedHour 差值 ≥ 此值才触发 applyTime。
 * 0.25h = 15 模拟分钟。可由 `TodConfig.applyThrottleHour` 覆盖（存入 TodState.applyThrottleHour）。
 * 高 speed 时控制刷新频率；speed=1（真实时间）下约每 15 真实分钟刷新一次（变化极慢，足够）。
 */
const DEFAULT_APPLY_THROTTLE_HOUR = 0.25;

/**
 * speed=1 时，1 真实秒推进的模拟小时数。
 *
 * 1/3600 → 真实 86400 秒（24 真实小时）走完游戏内 24 小时，即 speed=1 严格对应真实时间流逝。
 * 实际推进速度 = deltaTime(秒) × speed × HOUR_PER_SECOND（模拟小时）。
 * 例：想 N 秒走完一天 → speed = 86400 / N（如 speed=3600 → 24 秒一天）。
 */
const HOUR_PER_SECOND = 1 / 3600;

/**
 * `setTime` 时的默认 fallback 时间（解析失败或未配置时使用）。
 */
const DEFAULT_INITIAL_HOUR = 12;

const DEFAULT_MAX_CACHED_PHASES = 2;

// ======================== 内部工具 ========================

/**
 * 将 hour 归一化到 [0, 24)
 */
function normalizeHour(hour: number): number {
  const h = hour % 24;
  return h < 0 ? h + 24 : h;
}

/**
 * 解析 InitialTimeInput 多形态 → 标准化的 0–24 浮点小时。
 *
 * 解析失败降级为 DEFAULT_INITIAL_HOUR + warn 一次。
 */
function resolveInitialTime(input: InitialTimeInput | undefined): number {
  if (input === undefined) return DEFAULT_INITIAL_HOUR;
  if (typeof input === 'number' && Number.isFinite(input)) {
    return clampHour(input);
  }
  if (input === 'system') {
    const d = new Date();
    return clampHour(d.getHours() + d.getMinutes() / 60);
  }
  if (typeof input === 'string') {
    const m = /^(\d{1,2}):(\d{2})$/.exec(input);
    if (m) {
      const h = Number(m[1]);
      const mm = Number(m[2]);
      if (Number.isFinite(h) && Number.isFinite(mm) && mm >= 0 && mm < 60) {
        return clampHour(h + mm / 60);
      }
    }
  }
  if (input && typeof input === 'object' && typeof (input as { hour?: number }).hour === 'number') {
    const obj = input as { hour: number; minute?: number };
    return clampHour(obj.hour + (obj.minute ?? 0) / 60);
  }
  console.warn(`[TodModule] invalid initialTime, fallback to ${DEFAULT_INITIAL_HOUR}:`, input);
  return DEFAULT_INITIAL_HOUR;
}

function clampHour(h: number): number {
  if (h < 0) return 0;
  if (h >= 24) return 24 - 1e-9; // 防止 24 被归一化到 0 导致语义模糊
  return h;
}

/**
 * 按 phase 主键深合并：DEFAULT_KEYFRAMES + user partials → 最终 TodKeyframe[]
 *
 * - 用户未提供的 phase 沿用默认整段
 * - 提供的 phase 内部按字段 partial 覆盖（sky/sun/ambient 子对象支持字段级 partial）
 * - 输出按 hour 升序排序
 */
function mergeKeyframes(user: PartialTodKeyframe[] | undefined): TodKeyframe[] {
  const defaults = cloneDefaultKeyframes();
  if (!user || user.length === 0) return defaults;

  const map = new Map<TodPhase, TodKeyframe>();
  for (const kf of defaults) map.set(kf.phase, kf);

  for (const partial of user) {
    if (!partial?.phase) {
      console.warn('[TodModule] keyframe missing required field "phase", skipped:', partial);
      continue;
    }
    const base = map.get(partial.phase);
    if (!base) {
      console.warn(`[TodModule] unknown phase "${partial.phase}" in user keyframes, skipped`);
      continue;
    }
    map.set(partial.phase, {
      hour: partial.hour ?? base.hour,
      phase: partial.phase,
      sky: { ...base.sky, ...(partial.sky ?? {}) },
      sun: { ...base.sun, ...(partial.sun ?? {}) },
      ambient: { ...base.ambient, ...(partial.ambient ?? {}) },
      hdriUrl: partial.hdriUrl ?? base.hdriUrl,
    });
  }

  return [...map.values()].sort((a, b) => a.hour - b.hour);
}

/**
 * 按优先级合并 hdriUrls：keyframe.hdriUrl > config.hdriUrls[phase]
 */
function resolveHdriUrls(
  keyframes: TodKeyframe[],
  configHdriUrls: TodConfig['hdriUrls'],
): Partial<Record<TodPhase, string>> {
  const result: Partial<Record<TodPhase, string>> = { ...(configHdriUrls ?? {}) };
  for (const kf of keyframes) {
    if (kf.hdriUrl) result[kf.phase] = kf.hdriUrl;
  }
  return result;
}

// ======================== TodModule ========================

/**
 * TodModule — Time of Day 协调子模块（v1.0.0 — Phase 1 MVP）
 *
 * 职责：
 * - 持时间状态 / 关键帧表 / 双事件监听器集合 / HDRI 加载缓存
 * - update 每帧推进 currentHour（仅 playing 状态），跨节流阈值时 applyTime
 * - applyTime 内部调用 skyModule / ambientModule / hdriModule 的 public 实例方法（零侵入）
 * - 暴露 24h 控制 API + 双事件订阅 API + DebugPanel 互锁
 *
 * 设计要点：
 * - priority=70：晚于所有光照子模块（59-65），先于 cloud(81)
 * - 不持有任何光学对象；不直接修改其它模块 state；不直接访问 Three.js 对象
 * - 子模块完全零感知 TOD 概念
 */
export class TodModule implements IEngineModule<TodState> {
  readonly name = 'tod';

  /** priority=70：晚于 hdri(59) / light(60) / ambient(61) / sky(62) / directional(63) / pointLight+follow(64) / shadow(65)，先于 cloud(81) */
  readonly priority = 70;

  // ==================== 生命周期 ====================

  /**
   * create — 按 lighting.timeOfDay 初始化运行时状态。
   *
   * 不发起 HDRI 加载（懒加载至 applyTime 跨 phase 时按需触发）。
   */
  create(_ctx: EngineContext, _loader: ModuleLoader): TodState {
    const lighting = _ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const cfg: TodConfig = lighting?.timeOfDay ?? {};

    const keyframes = mergeKeyframes(cfg.keyframes);
    const hdriUrls = resolveHdriUrls(keyframes, cfg.hdriUrls);
    const initialHour = resolveInitialTime(cfg.initialTime);
    const speed = cfg.speed ?? 1.0;
    const autoPlay = cfg.autoPlay ?? false;
    const maxCachedPhases = Math.max(1, cfg.maxCachedPhases ?? DEFAULT_MAX_CACHED_PHASES);
    const applyThrottleHour = Math.max(0, cfg.applyThrottleHour ?? DEFAULT_APPLY_THROTTLE_HOUR);

    const curve: TodCurve = new KeyframeCurve(keyframes);
    const initialSnapshot = curve.evaluate(initialHour);

    return {
      playback: {
        state: autoPlay ? 'playing' : 'paused',
        speed,
        accumulator: 0,
      },
      currentHour: initialHour,
      currentPhase: initialSnapshot.phase,
      lastAppliedHour: -1, // 未应用过；首帧 init 时主动调用一次
      applyThrottleHour,
      curve,
      keyframes,
      hdriUrls,
      hdriCache: new Map(),
      hdriInFlight: new Map(),
      maxCachedPhases,
      manualOverride: false,
      timeListeners: new Set(),
      phaseListeners: new Set(),
      sunDelegatedToFollow: false, // init 时检测 followDirectional 注册后置位
      sunUseFixedAngle: cfg.sunUseFixedAngle ?? true,
      hdriMode: false, // init 时按 hdri 注册 + hdriUrls 非空判定
      renderEnvMapMode: false, // init 时按 envMapMode 判定
    };
  }

  /**
   * init — 校验依赖模块（sky/ambient 必须已注册）+ 主动触发首帧 applyTime。
   *
   * 注意：register 串行 await create+init 保证 todModule.init 时 sky/ambient/hdri state 已就绪。
   * TOD 模式下 LightModule 会强制注册 skyModule（v1.7.0），ambient 永远注册；
   * 此处保留防御性校验，理论不可达，兜底防止注册策略变更导致静默失败。
   */
  init(context: EngineContext): () => void {
    const state = getModule<TodState>(context, todModule);

    // 依赖校验：sky/ambient 必须存在；hdri 可选（缺失时 HDRI 通道空转）
    try {
      assertModuleRegistered(context, skyModule, 'lighting.sky');
    } catch {
      throw new Error(
        '[TodModule] 依赖 skyModule 未注册（TOD 模式下应由 LightModule 强制注册）。请检查 LightModule.init 的 sky 注册分支。',
      );
    }
    try {
      assertModuleRegistered(context, ambientModule, 'lighting.ambient');
    } catch {
      // ambient 通常由 BUG-002 兜底注册，此处理论不可达；保留 throw 以防策略变更
      throw new Error('[TodModule] 依赖 ambientModule 未注册');
    }

    // hdriEnable（默认 true）：显式 false 时彻底关闭 TOD 的 IBL/HDRI 逻辑——
    // 不下发任何 hdri 过渡配置、不判定 hdriMode/renderEnvMapMode、applyTime 不触发 HDRI 加载，
    // 环境光完全由关键帧 AmbientLight 提供（随时段 color/intensity 变化）。
    const lighting = context.configManager.getLightingConfig() as LightingConfig | undefined;
    const todCfg: TodConfig = lighting?.timeOfDay ?? {};
    const hdriEnable = todCfg.hdriEnable !== false;

    if (!hdriEnable) {
      console.log(
        '[TodModule] hdriEnable=false：TOD IBL/HDRI 通道关闭，跳过全部 HDRI 逻辑（环境光由关键帧 AmbientLight 提供）',
      );
      state.hdriMode = false;
      state.renderEnvMapMode = false;
    } else {
      const hasHdri = this.tryAssertHdri(context);
      const hasAnyHdriUrl = Object.keys(state.hdriUrls).length > 0;
      const isRenderEnvMap = todCfg.envMapMode === 'renderEnvMap';
      if (!hasHdri && hasAnyHdriUrl) {
        console.warn('[TodModule] 配置了 hdriUrls 但 hdriModule 未注册（lighting.hdri 缺失），HDRI 通道将被忽略');
      }
      if (hasHdri && !hasAnyHdriUrl && !isRenderEnvMap) {
        console.log('[TodModule] 未配置 hdriUrls，HDRI 通道空转（仅驱动 sky/ambient）');
      }

      // v1.1.0：把 HDRI 跨 phase 过渡配置下发给 hdriModule（'intensity' 淡入淡出 / 'none' 硬切）
      if (hasHdri) {
        hdriModule.setTransitionMode(context, todCfg.hdriTransitionMode ?? 'intensity');
        hdriModule.setTransitionDuration(context, todCfg.transitionDuration ?? 0.5);
        // v1.2.0：下发 intensity 过渡补偿环境光系数（消除 PBR 物体先暗后亮）
        hdriModule.setTransitionAmbientCompensation(context, todCfg.transitionAmbientCompensation ?? 1.0);
        // v1.3.0：下发 intensity 过渡最暗点系数（不淡到全黑，缓解金属/镜面物体过渡变暗）
        hdriModule.setTransitionSwapAlpha(context, todCfg.transitionSwapAlpha ?? 0.25);
        // v1.5.0：下发「HDRI 作为背景」持久开关（须在首帧 applyTime→loadHDRI 之前设置，使首张贴图即按需同步背景）
        const hdriAsBackground = todCfg.hdriAsBackground ?? false;
        hdriModule.setHDRIBackground(context, hdriAsBackground);
        // hdriAsBackground 时隐藏程序化 Sky 穹顶，让 HDRI 充当可见天空背景（否则穹顶会完全遮挡 scene.background）
        skyModule.setSkyVisible(context, !hdriAsBackground);
      }

      // 方案B：HDRI 模式判定 —— 环境光由 IBL 提供时，applyTime 关闭 AmbientLight（避免 IBL + ambient 双计）。
      // IBL 来源二选一：hdriUrls 懒加载，或 Phase 2.2 的 renderEnvMap 烘焙注入（envMapMode='renderEnvMap'）。
      state.hdriMode = hasHdri && (hasAnyHdriUrl || isRenderEnvMap);
      state.renderEnvMapMode = isRenderEnvMap;
    }

    // 方案A：TOD 接管 followDirectional 太阳光 —— 若该模块已注册（lighting.shadow.followDirectional.enabled），
    // 则隐藏 SkySun 冗余平行光，改由 applyTime 驱动 followDirectional 的 color/intensity/direction。
    try {
      assertModuleRegistered(context, followDirectionalShadowModule, 'lighting.shadow.followDirectional');
      state.sunDelegatedToFollow = true;
      skyModule.setSunLightVisible(context, false);
      console.log(
        `[TodModule] 太阳光已委托给 followDirectional（隐藏 SkySun 平行光）；` +
          `方向模式=${state.sunUseFixedAngle ? '固定角度' : '跟随TOD'}`,
      );
    } catch {
      state.sunDelegatedToFollow = false; // 未配置 followDirectional：SkySun 仍作为太阳光（保持原行为）
    }

    // 首帧应用：主动触发一次 applyTime，确保 sky/ambient 离开 create 阶段的静态默认值
    this.applyTime(context, state.currentHour);

    console.log(
      `[TodModule] init done: phase=${state.currentPhase}, hour=${state.currentHour.toFixed(2)}, ` +
        `playback=${state.playback.state}, speed=${state.playback.speed}, ` +
        `keyframes=${state.keyframes.length}, hdriPhases=${Object.keys(state.hdriUrls).length}`,
    );

    return () => {
      // cleanup：清空 listener，dispose 缓存纹理引用
      state.timeListeners.clear();
      state.phaseListeners.clear();
      for (const tex of state.hdriCache.values()) {
        // hdriModule 替换 scene.environment 时旧贴图已自动释放；
        // 此处仅在 cache 还持有引用时主动 dispose 兜底
        try {
          tex.dispose();
        } catch {
          // ignore
        }
      }
      state.hdriCache.clear();
      state.hdriInFlight.clear();
    };
  }

  /**
   * 检查 hdriModule 是否已注册（不抛错）。
   */
  private tryAssertHdri(ctx: EngineContext): boolean {
    try {
      assertModuleRegistered(ctx, hdriModule, 'lighting.hdri');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * update — 每帧推进时间（仅 playing 状态）+ 节流应用。
   */
  update(deltaTime: number, context: EngineContext): void {
    let state: TodState;
    try {
      state = getModule<TodState>(context, todModule);
    } catch {
      return; // 模块未注册或已 dispose
    }

    if (state.playback.state !== 'playing') return;
    if (state.manualOverride) return;

    const advance = deltaTime * state.playback.speed * HOUR_PER_SECOND;
    state.currentHour = normalizeHour(state.currentHour + advance);

    // 节流：跨阈值才 apply（处理跨 midnight 时差值变负的情况）
    let delta = state.currentHour - state.lastAppliedHour;
    if (delta < 0) delta += 24;
    if (delta >= state.applyThrottleHour || state.lastAppliedHour < 0) {
      this.applyTime(context, state.currentHour);
    }
  }

  /**
   * dispose — removeModuleState（cleanup 由 init 返回的 cleanup 已执行）
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, todModule);
  }

  // ==================== 24h 控制 API ====================

  /**
   * 跳转到指定时间（0–24，含小数），立即触发 applyTime（无视节流）。
   * @throws Error 若 todModule 未注册
   */
  setTime(ctx: EngineContext, hour: number): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    state.currentHour = normalizeHour(hour);
    this.applyTime(ctx, state.currentHour);
  }

  /**
   * 读取当前小时（0–24，含小数）。
   */
  getTime(ctx: EngineContext): number {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    return getModule<TodState>(ctx, todModule).currentHour;
  }

  /**
   * 开始时间推进（playing 状态）。可选 speed 参数覆盖当前速度。
   */
  play(ctx: EngineContext, speed?: number): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    state.playback.state = 'playing';
    if (typeof speed === 'number' && Number.isFinite(speed)) {
      state.playback.speed = speed;
    }
  }

  /**
   * 暂停时间推进（paused 状态）。
   */
  pause(ctx: EngineContext): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    getModule<TodState>(ctx, todModule).playback.state = 'paused';
  }

  /**
   * 调整时间流速倍率。
   */
  setSpeed(ctx: EngineContext, multiplier: number): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    if (Number.isFinite(multiplier)) state.playback.speed = multiplier;
  }

  /**
   * 读取当前播放状态。
   */
  getPlaybackState(ctx: EngineContext): TodPlaybackState {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    return getModule<TodState>(ctx, todModule).playback.state;
  }

  /**
   * 读取当前时间流速倍率（speed）。
   */
  getSpeed(ctx: EngineContext): number {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    return getModule<TodState>(ctx, todModule).playback.speed;
  }

  // ==================== 配置热更新 ====================

  /**
   * 运行时换一套关键帧表（按 phase 主键深合并 DEFAULT_KEYFRAMES）。
   * 触发一次 applyTime 应用新表。
   */
  setKeyframes(ctx: EngineContext, partial: PartialTodKeyframe[]): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    const merged = mergeKeyframes(partial);
    state.keyframes = merged;
    state.curve = new KeyframeCurve(merged);
    // hdriUrls 也可能被 keyframe.hdriUrl 改变，重新解析
    state.hdriUrls = resolveHdriUrls(merged, state.hdriUrls);
    this.applyTime(ctx, state.currentHour);
  }

  /**
   * 读取当前关键帧表（深拷贝，外部修改不影响内部）。
   */
  getKeyframes(ctx: EngineContext): TodKeyframe[] {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    return getModule<TodState>(ctx, todModule).keyframes.map((kf) => ({
      hour: kf.hour,
      phase: kf.phase,
      sky: { ...kf.sky },
      sun: { ...kf.sun },
      ambient: { ...kf.ambient },
      hdriUrl: kf.hdriUrl,
    }));
  }

  /**
   * 读取当前 phase。
   */
  getCurrentPhase(ctx: EngineContext): TodPhase {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    return getModule<TodState>(ctx, todModule).currentPhase;
  }

  /**
   * 读取当前完整快照（DebugPanel 可视化用）。
   */
  getSnapshot(ctx: EngineContext): TodSnapshot {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    return state.curve.evaluate(state.currentHour);
  }

  // ==================== 事件总线 ====================

  /**
   * 订阅 onTimeChanged（每次 applyTime 都触发）。
   * @returns unsubscribe 函数
   */
  onTimeChanged(ctx: EngineContext, listener: TimeChangedListener): () => void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    state.timeListeners.add(listener);
    return () => state.timeListeners.delete(listener);
  }

  offTimeChanged(ctx: EngineContext, listener: TimeChangedListener): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    getModule<TodState>(ctx, todModule).timeListeners.delete(listener);
  }

  /**
   * 订阅 onPhaseChanged（仅 phase 跨界时触发）。
   * @returns unsubscribe 函数
   */
  onPhaseChanged(ctx: EngineContext, listener: PhaseChangedListener): () => void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    state.phaseListeners.add(listener);
    return () => state.phaseListeners.delete(listener);
  }

  offPhaseChanged(ctx: EngineContext, listener: PhaseChangedListener): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    getModule<TodState>(ctx, todModule).phaseListeners.delete(listener);
  }

  // ==================== DebugPanel 互锁 ====================

  /**
   * 进入手动模式：pause + 阻断 applyTime（DebugPanel 调 sky setter 时调用）。
   */
  lockManualOverride(ctx: EngineContext): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    const state = getModule<TodState>(ctx, todModule);
    state.manualOverride = true;
    state.playback.state = 'paused';
  }

  /**
   * 退出手动模式（不自动 play，需调用方自行 play）。
   */
  unlockManualOverride(ctx: EngineContext): void {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    getModule<TodState>(ctx, todModule).manualOverride = false;
  }

  isManualOverride(ctx: EngineContext): boolean {
    assertModuleRegistered(ctx, this, 'lighting.timeOfDay');
    return getModule<TodState>(ctx, todModule).manualOverride;
  }

  // ==================== 内部核心：applyTime ====================

  /**
   * 应用指定 hour：定位曲线 → 调用 sky/ambient/hdri public API → 广播事件。
   *
   * - manualOverride 时 early return（保持当前手动设置不被覆盖）
   * - sky 通过 updateUniforms 一次性批量提交，避免多次 recomputeSunPosition
   * - HDRI 走懒加载链路（applyHdri）
   */
  private applyTime(ctx: EngineContext, hour: number): void {
    const state = getModule<TodState>(ctx, todModule);
    if (state.manualOverride) return;

    const snapshot = state.curve.evaluate(hour);
    const prevPhase = state.currentPhase;

    // Sky：批量提交大气 + 太阳方向（单次 recomputeSunPosition）
    skyModule.updateUniforms(ctx, {
      elevation: snapshot.sky.elevation,
      azimuth: snapshot.sky.azimuth,
      turbidity: snapshot.sky.turbidity,
      rayleigh: snapshot.sky.rayleigh,
      mieCoefficient: snapshot.sky.mieCoefficient,
      mieDirectionalG: snapshot.sky.mieDirectionalG,
    });
    skyModule.setSunColor(ctx, snapshot.sun.color);
    skyModule.setSunIntensity(ctx, snapshot.sun.intensity);
    // v1.1.0：太阳圆盘随 phase 显隐（缺省兜底 true）
    skyModule.setShowSunDisc(ctx, snapshot.sun.showSunDisc ?? true);

    // 方案A：TOD 接管的太阳光（followDirectional）—— 颜色/强度始终随 TOD；方向按 sunUseFixedAngle 决策
    if (state.sunDelegatedToFollow) {
      followDirectionalShadowModule.setSunAppearance(ctx, snapshot.sun.color, snapshot.sun.intensity);
      if (state.sunUseFixedAngle) {
        followDirectionalShadowModule.setDynamicDirection(ctx, null); // 固定为 config offset 角度
      } else {
        // 跟随 TOD：由 elevation/azimuth 求太阳方位单位向量（与 sky recomputeSunPosition 同公式）
        const phi = THREE.MathUtils.degToRad(90 - snapshot.sky.elevation);
        const theta = THREE.MathUtils.degToRad(snapshot.sky.azimuth);
        const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
        followDirectionalShadowModule.setDynamicDirection(ctx, sunDir);
      }
    }

    // Ambient（方案B：HDRI 模式下环境光由 IBL 提供，关闭 AmbientLight 避免双计；否则用 keyframe ambient）
    if (state.hdriMode) {
      ambientModule.setIntensity(ctx, 0);
      // v1.7.0：IBL 强度随 TOD 连续变化 —— 每次 applyTime 按关键帧曲线驱动 scene.environmentIntensity 基准值
      // （缺省回退 ambient.intensity）。跨 phase 换图时 hdriModule 在此 base 上叠加 dip 淡入淡出，绝不超过 base。
      if (this.tryAssertHdri(ctx)) {
        hdriModule.setEnvironmentIntensity(ctx, snapshot.ambient.iblIntensity ?? snapshot.ambient.intensity);
      }
    } else {
      ambientModule.setColor(ctx, snapshot.ambient.color);
      ambientModule.setIntensity(ctx, snapshot.ambient.intensity);
    }

    // HDRI（懒加载，跨 phase 时尝试切换）
    this.applyHdri(ctx, snapshot.hdriPhase);

    // 更新内部游标
    state.currentPhase = snapshot.phase;
    state.lastAppliedHour = hour;

    // 事件广播
    const timePayload: TimeChangedPayload = {
      hour,
      phase: snapshot.phase,
      prevPhase,
      snapshot,
    };
    this.emitSafely(state.timeListeners, timePayload);

    if (snapshot.phase !== prevPhase) {
      const phasePayload: PhaseChangedPayload = {
        hour,
        phase: snapshot.phase,
        prevPhase,
      };
      this.emitSafely(state.phaseListeners, phasePayload);
      console.log(`[TodModule] phase changed: ${prevPhase} → ${snapshot.phase} @ hour=${hour.toFixed(2)}`);
    }
  }

  /**
   * 应用 HDRI（懒加载 + LRU + 并发去重）。
   *
   * - phase 已加载过 → noop（hdriModule 已替换 scene.environment，无需重复请求）
   * - phase 未加载且无 in-flight → 触发 hdriModule.loadHDRI，标记 in-flight
   * - phase 在飞 → noop（等首次回调）
   * - LRU：超 maxCachedPhases 时淘汰最旧标记（实际 texture 由 hdriModule 管理）
   */
  private applyHdri(ctx: EngineContext, phase: TodPhase): void {
    const state = getModule<TodState>(ctx, todModule);
    // Phase 2.2 互斥：renderEnvMap 模式下环境贴图由 GaussianEnvMapModule 烘焙注入，
    // 忽略 hdriUrls 懒加载（避免下载 HDRI 文件并覆盖烘焙结果）。
    if (state.renderEnvMapMode) return;
    const url = state.hdriUrls[phase];
    if (!url) return; // 该 phase 未配置 url → 通道空转

    // hdriModule 缺失 → 跳过（init 时已 warn 过）
    if (!this.tryAssertHdri(ctx)) return;

    // 命中标记 → noop（hdriModule 已加载过，scene.environment 已就绪；
    //               若中途被切换走，下一次跨 phase 会重新触发加载）
    if (state.hdriCache.has(phase)) {
      this.touchLRU(state, phase);
      return;
    }

    // 在飞 → 等首次回调
    if (state.hdriInFlight.has(phase)) return;

    const loadPromise = hdriModule
      .loadHDRI(ctx, { url })
      .then(() => {
        // 成功加载：占位 Texture（实际 texture 由 hdriModule 持有；此处仅作 LRU key 标记）
        // 使用一个空 Texture 占位避免 Map 类型不一致；不会被外部访问
        const placeholder = new THREE.Texture();
        placeholder.name = `tod-hdri-marker-${phase}`;
        state.hdriCache.set(phase, placeholder);
        this.evictLRU(state, phase);
      })
      .catch((err: unknown) => {
        console.warn(`[TodModule] HDRI load failed for phase "${phase}" (${url}):`, err);
      })
      .finally(() => {
        state.hdriInFlight.delete(phase);
      });

    state.hdriInFlight.set(phase, loadPromise);
  }

  /**
   * 更新 LRU 访问顺序（Map 重新插入 → 移到末尾）。
   */
  private touchLRU(state: TodState, phase: TodPhase): void {
    const tex = state.hdriCache.get(phase);
    if (!tex) return;
    state.hdriCache.delete(phase);
    state.hdriCache.set(phase, tex);
  }

  /**
   * LRU 淘汰：超 maxCachedPhases 时移除最旧条目（当前显示中的 phase 永不淘汰）。
   */
  private evictLRU(state: TodState, justAddedPhase: TodPhase): void {
    while (state.hdriCache.size > state.maxCachedPhases) {
      // 找出最旧（Map 迭代器首项）但跳过当前显示 phase 与刚插入的 phase
      let evictKey: TodPhase | null = null;
      for (const key of state.hdriCache.keys()) {
        if (key !== state.currentPhase && key !== justAddedPhase) {
          evictKey = key;
          break;
        }
      }
      if (!evictKey) return; // 全部不可淘汰则退出（保护策略）
      const tex = state.hdriCache.get(evictKey);
      if (tex) {
        try {
          tex.dispose();
        } catch {
          // 占位 Texture 可能没有真实 GPU 资源，忽略
        }
      }
      state.hdriCache.delete(evictKey);
    }
  }

  /**
   * 安全广播：每个 listener try-catch 包裹，单个抛错不影响其它订阅者。
   */
  private emitSafely<P>(listeners: Set<(payload: P) => void>, payload: P): void {
    for (const listener of listeners) {
      try {
        listener(payload);
      } catch (err) {
        console.error('[TodModule] listener threw:', err);
      }
    }
  }
}

// ======================== 模块单例导出 ========================

export const todModule = new TodModule();

// 为了便于其它文件按值导入而无需循环依赖
export type { TodState };
// 重新导出 ColorValue 以方便外部使用 setKeyframes 时构造类型
export type { ColorValue };
