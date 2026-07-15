/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                              | 关联                                                                          |
 * | v1.0.0 | lightMesh Phase3：LightScheduleModule（priority=73）— 手动光源/lightMesh 灯光与 TOD 联动定时开关灯。init 解析 lighting.lightSchedules[] 目标（按 name / lightMesh 组名解析为 THREE.Light[]，捕获 baseIntensity），订阅 todModule.onTimeChanged 按 [onHour,offHour) 判定开/关（支持跨午夜）；update 推进 intensity 淡入淡出（factor 0..1，借鉴 hdriModule dip 过渡），仅驱动 intensity 与裁剪 visible 正交；零侵入 TOD（仅 public 事件 API） | REQ: 20260615-light-mesh-tod-phase3 TECH: lightmesh-glb-perf-tod-phased plan §Phase3 |
 * /@changelog
 *
 * @author DannyCheung
 */

import type * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { LightScheduleConfig, LightingConfig } from '../../../../../types/gs';
import type { LightState } from '../types';
import { lightModule } from '../light-module';
import { todModule } from './tod-module';
import type { TimeChangedPayload } from './tod-types';

// ======================== 常量 ========================

const DEFAULT_TRANSITION_DURATION_SEC = 1.0;

// ======================== 内部工具 ========================

/** 将 hour 归一化到 [0, 24) */
function normalizeHour(hour: number): number {
  const h = hour % 24;
  return h < 0 ? h + 24 : h;
}

/**
 * 判定某调度在给定小时是否「应亮」。
 *
 * - 普通区间（onHour <= offHour）：on = onHour <= h < offHour
 * - 跨午夜（onHour > offHour，如 18→6）：on = h >= onHour || h < offHour
 */
function isOnAtHour(hour: number, onHour: number, offHour: number): boolean {
  const h = normalizeHour(hour);
  const on = normalizeHour(onHour);
  const off = normalizeHour(offHour);
  if (on === off) return false; // 区间为空，恒灭（避免歧义）
  if (on < off) return h >= on && h < off;
  return h >= on || h < off;
}

// ======================== State ========================

/**
 * 单盏被调度灯光的运行时状态。
 */
interface ScheduledLight {
  light: THREE.Light;
  /** 「亮」状态的目标强度（首次解析时从 light.intensity 捕获，作为淡入上限） */
  baseIntensity: number;
  /** 当前淡入淡出系数（0=灭，1=亮） */
  factor: number;
  /** 目标系数（1=应亮，0=应灭） */
  target: number;
  /** 该灯所属调度的淡入淡出时长（秒） */
  durationSec: number;
  /** 所属调度的开/关时刻（用于每次事件重算 target） */
  onHour: number;
  offHour: number;
}

/**
 * LightScheduleModule 运行时状态。
 */
export interface LightScheduleState {
  /** 是否启用（无有效调度时为 false，update/事件空转） */
  enabled: boolean;
  /** 原始调度配置（init 时解析目标用） */
  schedules: LightScheduleConfig[];
  /** 解析后的被调度灯光（按 THREE.Light 去重，后配置覆盖前者的归属） */
  lights: Map<THREE.Light, ScheduledLight>;
  /** onTimeChanged 退订句柄 */
  unsubscribe: (() => void) | null;
}

// ======================== LightScheduleModule ========================

/**
 * LightScheduleModule — 定时开关灯（TOD 联动）子模块（v1.0.0 — Phase3）
 *
 * 职责：
 * - **create**：缓存 lighting.lightSchedules 配置
 * - **init**：解析 targets → THREE.Light[]（按 name / lightMesh 组名遍历 lightGroup），捕获 baseIntensity；
 *   读取 TOD 当前时间设初始开关态（无淡入，直接 snap）；订阅 onTimeChanged 更新目标态
 * - **update**：每帧把 factor 推向 target（durationSec 淡入淡出），写 light.intensity = baseIntensity × factor
 * - **dispose**：removeModuleState（退订由 init-cleanup 处理）
 *
 * 设计要点：
 * - **priority=73**：晚于 tod(70)/gaussianTint(71)/gaussianEnvMap(72)，保证订阅时 TOD 已就绪、灯光均已挂载
 * - 仅驱动 intensity；裁剪（lightCulling）只切 visible，二者正交、互不覆盖
 * - 零侵入 TOD：仅通过 todModule public 事件 API（onTimeChanged / getTime）
 * - 仅在 lighting.timeOfDay 存在且 lightSchedules 非空时由 LightModule 注册
 */
export class LightScheduleModule implements IEngineModule<LightScheduleState> {
  readonly name = 'lightSchedule';

  /** priority=73：晚于 tod(70) 与高斯桥接(71/72) */
  readonly priority = 73;

  /**
   * create — 缓存调度配置（目标解析延迟到 init，确保灯光已挂载）。
   */
  create(ctx: EngineContext, _loader: ModuleLoader): LightScheduleState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const schedules = (lighting?.lightSchedules ?? []).filter((s) => Array.isArray(s?.targets) && s.targets.length > 0);

    return {
      enabled: schedules.length > 0,
      schedules,
      lights: new Map(),
      unsubscribe: null,
    };
  }

  /**
   * init — 解析目标灯光、设初始开关态、订阅 TOD 时间事件。
   *
   * @returns cleanup：退订 onTimeChanged
   */
  init(context: EngineContext): () => void {
    const state = getModule<LightScheduleState>(context, lightScheduleModule);

    if (!state.enabled) {
      console.log('[LightScheduleModule] 无有效 lightSchedules，跳过（零副作用）');
      return () => {};
    }

    const { lightGroup } = getModule<LightState>(context, lightModule);
    this.resolveTargets(state, lightGroup);

    if (state.lights.size === 0) {
      console.warn(
        '[LightScheduleModule] lightSchedules 未匹配到任何光源（检查 targets 是否与光源 name / lightMesh 组名一致）',
      );
      state.enabled = false;
      return () => {};
    }

    // 初始开关态：读取 TOD 当前时间，按区间判定并 snap（首帧不做淡入，避免启动时整体渐亮）
    let initialHour = 12;
    try {
      initialHour = todModule.getTime(context);
    } catch (err) {
      console.warn('[LightScheduleModule] 读取 TOD 初始时间失败，按 12:00 初始化：', err);
    }
    for (const sl of state.lights.values()) {
      sl.target = isOnAtHour(initialHour, sl.onHour, sl.offHour) ? 1 : 0;
      sl.factor = sl.target; // snap
      sl.light.intensity = sl.baseIntensity * sl.factor;
    }

    // 订阅后续时间变化：每次事件重算每盏 target（淡入淡出在 update 推进）
    state.unsubscribe = todModule.onTimeChanged(context, (payload: TimeChangedPayload) => {
      this.applyHour(state, payload.hour);
    });

    console.log(
      `[LightScheduleModule] init done: ${state.schedules.length} 条调度，命中 ${state.lights.size} 盏灯，` +
        `initialHour=${initialHour.toFixed(2)}`,
    );

    return () => {
      state.unsubscribe?.();
      state.unsubscribe = null;
    };
  }

  /**
   * update — 推进 intensity 淡入淡出。
   */
  update(deltaTime: number, context: EngineContext): void {
    let state: LightScheduleState;
    try {
      state = getModule<LightScheduleState>(context, lightScheduleModule);
    } catch {
      return;
    }
    if (!state.enabled) return;

    for (const sl of state.lights.values()) {
      if (sl.factor === sl.target) continue;
      if (sl.durationSec <= 0) {
        sl.factor = sl.target; // 硬切
      } else {
        const step = deltaTime / sl.durationSec;
        if (sl.factor < sl.target) {
          sl.factor = Math.min(sl.target, sl.factor + step);
        } else {
          sl.factor = Math.max(sl.target, sl.factor - step);
        }
      }
      sl.light.intensity = sl.baseIntensity * sl.factor;
    }
  }

  /**
   * dispose — removeModuleState（退订由 init-cleanup 处理）。
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, lightScheduleModule);
  }

  // ==================== 实例 API ====================

  /** 列出被调度的灯光数量（调试用） */
  getScheduledLightCount(ctx: EngineContext): number {
    assertModuleRegistered(ctx, this, 'lighting.lightSchedules');
    return getModule<LightScheduleState>(ctx, lightScheduleModule).lights.size;
  }

  // ==================== 内部实现 ====================

  /**
   * 解析所有调度的 targets 为具体灯光，捕获 baseIntensity 并写入 state.lights。
   *
   * 目标匹配（遍历 lightGroup）：`light.name === target` 或 `light.userData.lightMeshGroup === target`（整组）。
   * 同一盏灯被多条调度命中时，后者覆盖（warn），保证每盏灯归属唯一调度。
   */
  private resolveTargets(state: LightScheduleState, lightGroup: THREE.Group): void {
    // 预收集场景内所有灯光，建立 name / 组名 索引，避免每个 target 重复 traverse
    const allLights: THREE.Light[] = [];
    lightGroup.traverse((obj) => {
      const light = obj as THREE.Light;
      if (light.isLight) allLights.push(light);
    });

    for (const schedule of state.schedules) {
      const durationSec = Math.max(0, schedule.transitionDuration ?? DEFAULT_TRANSITION_DURATION_SEC);
      const targetSet = new Set(schedule.targets);

      for (const light of allLights) {
        const groupName = (light.userData?.lightMeshGroup as string | undefined) ?? undefined;
        const matched = targetSet.has(light.name) || (groupName !== undefined && targetSet.has(groupName));
        if (!matched) continue;

        if (state.lights.has(light)) {
          console.warn(`[LightScheduleModule] 灯光 "${light.name}" 被多条调度命中，后者覆盖前者`);
        }
        state.lights.set(light, {
          light,
          baseIntensity: light.intensity,
          factor: 1,
          target: 1,
          durationSec,
          onHour: schedule.onHour,
          offHour: schedule.offHour,
        });
      }
    }
  }

  /**
   * 按当前小时重算每盏被调度灯光的 target（淡入淡出由 update 推进）。
   */
  private applyHour(state: LightScheduleState, hour: number): void {
    for (const sl of state.lights.values()) {
      sl.target = isOnAtHour(hour, sl.onHour, sl.offHour) ? 1 : 0;
    }
  }
}

// ======================== 模块单例导出（ADR-1 全局单例范式） ========================

/**
 * LightScheduleModule 全局单例。
 *
 * 由 LightModule.init 按 `lighting.timeOfDay && lighting.lightSchedules?.length > 0` 决策 register。
 */
export const lightScheduleModule = new LightScheduleModule();
