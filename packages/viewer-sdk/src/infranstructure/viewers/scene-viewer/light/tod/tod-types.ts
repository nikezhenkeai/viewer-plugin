/**
 * @changelog
 * | 版本   | 变更说明                                                                                       | 关联                                                                |
 * | v1.0.0 | 初始实现：TOD 模块运行时类型定义；配置类（TodPhase/TodKeyframe/PartialTodKeyframe/TodConfig/InitialTimeInput）从 gs.ts 收口 re-export，本文件聚焦运行时类型 — TodSnapshot / TodCurve / TodPlayback / TodState / TimeChangedPayload / PhaseChangedPayload / Listener 类型 | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §关键设计 |
 * | v1.1.0 | TodState 新增 applyThrottleHour 运行时字段（刷新颗粒度，由 TodConfig.applyThrottleHour 驱动） | REQ: 20260612-hdri-intensity-ambient-compensation |
 * /@changelog
 *
 * @author DannyCheung
 */

import type * as THREE from 'three';
import type {
  TodPhase,
  TodSkyKeyframe,
  TodSunKeyframe,
  TodAmbientKeyframe,
  TodKeyframe,
} from '../../../../../types/gs';

// 收口 re-export：上层只需 import from `light/tod/tod-types`
export type {
  TodPhase,
  TodSkyKeyframe,
  TodSunKeyframe,
  TodAmbientKeyframe,
  TodKeyframe,
  PartialTodKeyframe,
  InitialTimeInput,
  TodConfig,
} from '../../../../../types/gs';

// ======================== 运行时快照 / Curve ========================

/**
 * curve.evaluate 输出的运行时快照（已完成插值）
 */
export interface TodSnapshot {
  /** 计算时使用的小时 */
  hour: number;
  /** 该小时所属的 phase（用于 onPhaseChanged 跨界判定） */
  phase: TodPhase;
  sky: TodSkyKeyframe;
  sun: TodSunKeyframe;
  ambient: TodAmbientKeyframe;
  /** 该快照对应的 HDRI cache key（与 phase 一致，单独字段便于未来 cross-fade 扩展） */
  hdriPhase: TodPhase;
}

/**
 * 时间曲线接口（开闭原则）。
 *
 * - MVP 实现：KeyframeCurve（5 段关键帧 + 段内线性插值，HSL 颜色）
 * - Phase 4 计划：PhysicalCurve（基于经纬度 + 日期 + 太阳天文学算法）
 */
export interface TodCurve {
  /**
   * 给定 0–24 小时（含小数），返回该时刻的完整快照。
   *
   * 实现需保证：
   * 1. 跨 midnight (23.x → 0.x) 时插值连续，不产生瞬跳
   * 2. 入参超出 [0, 24) 时通过 `((h % 24) + 24) % 24` 归一化
   */
  evaluate(hour: number): TodSnapshot;
}

// ======================== 事件 payload ========================

/**
 * onTimeChanged 事件 payload（每次 applyTime 都触发）
 */
export interface TimeChangedPayload {
  hour: number;
  phase: TodPhase;
  /** 上一次 applyTime 时的 phase；首次触发时与 phase 相同 */
  prevPhase: TodPhase;
  snapshot: TodSnapshot;
}

/**
 * onPhaseChanged 事件 payload（仅 phase 跨界时触发）
 */
export interface PhaseChangedPayload {
  hour: number;
  phase: TodPhase;
  prevPhase: TodPhase;
}

export type TimeChangedListener = (payload: TimeChangedPayload) => void;
export type PhaseChangedListener = (payload: PhaseChangedPayload) => void;

// ======================== 运行时状态 ========================

/**
 * 播放状态机。
 */
export type TodPlaybackState = 'playing' | 'paused';

/**
 * 内部 playback 子状态。
 */
export interface TodPlayback {
  state: TodPlaybackState;
  /** 时间流速倍率 */
  speed: number;
  /** 累加器（暂未启用，预留给 transitionDuration） */
  accumulator: number;
}

/**
 * TodModule 完整运行时状态。
 *
 * 设计说明：
 * - 不持有任何光学对象（sky/sun/ambient/hdri 仍由各自子模块持有）
 * - 仅持时间状态 / 关键帧表 / 缓存 / 事件监听器集合
 */
export interface TodState {
  playback: TodPlayback;
  /** 当前小时（0–24 含小数） */
  currentHour: number;
  /** 当前 phase（缓存最近一次 applyTime 计算结果，供 onPhaseChanged 跨界判定） */
  currentPhase: TodPhase;
  /** 节流游标 */
  lastAppliedHour: number;
  /**
   * 刷新颗粒度：相邻两次 applyTime 的最小模拟小时间隔（由 TodConfig.applyThrottleHour 驱动，默认 0.25）。
   * 越小切换越平滑，0 = 每帧刷新。
   */
  applyThrottleHour: number;
  /** 时间曲线（MVP 注入 KeyframeCurve） */
  curve: TodCurve;
  /** 深合并后的最终关键帧表（DEFAULT_KEYFRAMES + user partial） */
  keyframes: TodKeyframe[];
  /** 最终生效的 phase→url 映射（已应用 keyframe.hdriUrl 覆盖） */
  hdriUrls: Partial<Record<TodPhase, string>>;
  /** HDRI LRU 缓存（按访问顺序，Map 天然有序） */
  hdriCache: Map<TodPhase, THREE.Texture>;
  /** 同 phase 在飞加载请求（并发去重） */
  hdriInFlight: Map<TodPhase, Promise<void>>;
  /** LRU 容量上限 */
  maxCachedPhases: number;
  /** DebugPanel 互锁标志；为 true 时 applyTime early return */
  manualOverride: boolean;
  /** onTimeChanged 监听器集合（每次 applyTime 都触发） */
  timeListeners: Set<TimeChangedListener>;
  /** onPhaseChanged 监听器集合（仅 phase 跨界时触发） */
  phaseListeners: Set<PhaseChangedListener>;
  /**
   * 是否由 TOD 接管 followDirectional 太阳光（init 时检测到 followDirectionalShadow 已注册则为 true）。
   * 为 true 时：隐藏 SkySun 平行光，改由 applyTime 驱动 followDirectional 的 color/intensity/direction。
   */
  sunDelegatedToFollow: boolean;
  /**
   * 被接管太阳光的方向模式（来自 TodConfig.sunUseFixedAngle，默认 true）。
   * - true：固定为 followDirectional.offset 角度
   * - false：跟随 TOD elevation/azimuth
   */
  sunUseFixedAngle: boolean;
  /**
   * 是否处于 HDRI 模式（hdriModule 已注册且配置了非空 hdriUrls）。
   * 为 true 时：环境光由 HDRI(IBL) 提供，TOD 关闭 AmbientLight（避免 IBL + ambient 双计）。
   */
  hdriMode: boolean;
  /**
   * 是否处于 renderEnvMap 模式（envMapMode='renderEnvMap'，Phase 2.2）。
   * 为 true 时：环境贴图由 GaussianEnvMapModule 烘焙程序化天空注入，applyHdri **忽略 hdriUrls 懒加载**
   * （二者互斥，避免下载 HDRI 文件覆盖烘焙结果）。
   */
  renderEnvMapMode: boolean;
}
