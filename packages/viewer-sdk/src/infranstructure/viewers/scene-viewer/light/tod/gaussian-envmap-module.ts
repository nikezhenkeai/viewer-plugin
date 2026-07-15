/**
 * @changelog
 * | 版本   | 变更说明                                                                                                   | 关联                                                              |
 * | v1.0.0 | 初始实现：TOD Phase 2.2 高斯 envMap（renderEnvMap 反射）桥接模块（priority=72）。envMapMode='renderEnvMap' 时订阅 todModule.onPhaseChanged，phase 跨界时经 GaussianComponent.renderSceneEnvMap 烘焙含程序化天空的场景，注入 hdriModule.setEnvironmentTexture → scene.environment（只改 scene.environment，不做逐材质 recurseSetEnvMap）；token 竞态防护保证最后一次烘焙生效；零侵入 tod-module（不反向 import spark） | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * | v1.1.0 | 烘焙触发由「phase 跨界」改为「每（模拟）小时一次」：改订阅 todModule.onTimeChanged，按 floor(hour) 跨整点 gating（一天 24 次，反射过渡更平滑）；初始 lastBakedHour 取当前小时避免首帧重复烘焙 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * /@changelog
 *
 * @author DannyCheung
 */

import type * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState } from '../../types/ecs';
import type { LightingConfig, TodConfig } from '../../../../../types/gs';
import { rendererModule, type RendererModuleState } from '../../renderer/renderer-module';
import { GaussianComponent } from '../../components/gaussian-component';
import { hdriModule } from '../hdri/hdri-module';
import { todModule } from './tod-module';
import type { TimeChangedPayload } from './tod-types';

// ======================== State ========================

/**
 * GaussianEnvMapModule 运行时状态。
 *
 * 不持有任何 Spark / Texture 对象（烘焙贴图由 hdriModule 持有并 dispose）；
 * 仅持配置参数 + 目标 scene + onPhaseChanged 退订句柄 + 竞态 token。
 */
export interface GaussianEnvMapState {
  /** 是否启用（envMapMode === 'renderEnvMap'）。false 时本模块 init 不订阅、不烘焙，零副作用 */
  enabled: boolean;
  /** 烘焙立方图分辨率（单面像素） */
  size: number;
  /** 烘焙时是否排除角色（userData.isCharacter 子树），避免烤进反射 */
  hideCharacter: boolean;
  /** 烘焙作用的场景（= RendererModule.state.scene，与高斯所在 globalScene 同一实例） */
  scene: THREE.Scene;
  /** onTimeChanged 退订句柄；init 订阅、cleanup 退订 */
  unsubscribe: (() => void) | null;
  /**
   * 上一次烘焙时的整点小时（floor(hour)，0~23；-1 = 尚未烘焙）。
   * onTimeChanged 回调中按 floor(hour) 跨整点 gating，实现「每模拟小时烘焙一次」。
   */
  lastBakedHour: number;
  /**
   * 单调递增的烘焙请求 token。每次触发烘焙自增；异步返回时若 token 已落后（期间又触发了更新的烘焙），
   * 则丢弃本次结果（dispose），保证「最后一次烘焙」最终生效（异步竞态防护）。
   */
  latestRequestId: number;
}

// ======================== GaussianEnvMapModule ========================

/**
 * GaussianEnvMapModule — 高斯 envMap（renderEnvMap 反射）桥接（v1.0.0 — TOD Phase 2.2）
 *
 * 职责：
 * - envMapMode='renderEnvMap' 时，每（模拟）小时把「含程序化天空的当前场景」烘成环境贴图，
 *   注入 scene.environment，使 PBR mesh（角色 / Debug 物体）反射随昼夜变化。
 * - 经事件总线（todModule.onTimeChanged）单向驱动，TOD 与 spark 解耦。
 *
 * 设计要点：
 * - priority=72：晚于 todModule(70) / gaussianTint(71)，保证订阅时 TOD 已就绪
 * - 不反向 import spark：renderEnvMap 烘焙封装在 GaussianComponent；注入封装在 hdriModule
 * - 每模拟小时触发（按 floor(hour) 跨整点 gating，一天 24 次）：renderEnvMap 异步且单次开销大，
 *   不能每帧/每次 applyTime 触发；按小时比按 phase（一天仅 5 次）反射过渡更平滑
 * - DEC-TOD-001：仅在 timeOfDay.envMapMode==='renderEnvMap' 时由 LightModule 注册
 */
export class GaussianEnvMapModule implements IEngineModule<GaussianEnvMapState> {
  readonly name = 'gaussianEnvMap';

  /** priority=72：紧跟 todModule(70) / gaussianTint(71) 之后 */
  readonly priority = 72;

  /**
   * create — 读取 timeOfDay.envMap 配置 + 解析目标 scene。
   */
  create(ctx: EngineContext, _loader: ModuleLoader): GaussianEnvMapState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const cfg: TodConfig = lighting?.timeOfDay ?? {};
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);

    return {
      enabled: cfg.envMapMode === 'renderEnvMap',
      size: cfg.renderEnvMapSize ?? 256,
      hideCharacter: cfg.renderEnvMapHideCharacter ?? true,
      scene,
      unsubscribe: null,
      latestRequestId: 0,
      lastBakedHour: -1,
    };
  }

  /**
   * init — 烘焙首帧 envMap + 订阅 onTimeChanged（每模拟小时烘焙一次）。
   *
   * @returns cleanup：退订 onTimeChanged
   */
  init(context: EngineContext): () => void {
    const state = getModule<GaussianEnvMapState>(context, gaussianEnvMapModule);

    if (!state.enabled) {
      console.log('[GaussianEnvMapModule] envMapMode≠renderEnvMap，跳过高斯 envMap 烘焙（零副作用）');
      return () => {};
    }

    // 首帧烘焙：todModule.init 已执行首帧 applyTime（sky 已就绪当前相位）；高斯可能尚未加载，
    // 此时 renderSceneEnvMap 返回 null 自动跳过，待下一个整点（或高斯加载后）再烘焙。
    // 记录当前整点小时，避免首帧后立即被 onTimeChanged 再次烘焙。
    state.lastBakedHour = this.currentFlooredHour(context);
    void this.bakeAndInject(context, state);

    // 每模拟小时触发：onTimeChanged 每次 applyTime 都回调，仅当 floor(hour) 跨整点时才烘焙（一天 24 次）。
    state.unsubscribe = todModule.onTimeChanged(context, (payload: TimeChangedPayload) => {
      const h = Math.floor(payload.hour);
      if (h === state.lastBakedHour) return; // 同一整点内不重复烘焙
      state.lastBakedHour = h;
      void this.bakeAndInject(context, state);
    });

    console.log(
      `[GaussianEnvMapModule] init done: size=${state.size}, hideCharacter=${state.hideCharacter}, 触发=每模拟小时`,
    );

    return () => {
      state.unsubscribe?.();
      state.unsubscribe = null;
    };
  }

  /**
   * update — 无每帧逻辑（烘焙由 phase 事件驱动）。
   */
  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  /**
   * dispose — removeModuleState（退订由 init-cleanup 处理）。
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, gaussianEnvMapModule);
  }

  // ==================== 内部核心 ====================

  /**
   * 读取当前整点小时 floor(hour)（0~23）。读取失败兜底 -1（首个 onTimeChanged 必触发一次烘焙）。
   */
  private currentFlooredHour(ctx: EngineContext): number {
    try {
      return Math.floor(todModule.getSnapshot(ctx).hour);
    } catch {
      return -1;
    }
  }

  /**
   * 烘焙当前场景 envMap 并注入 scene.environment（异步 + 竞态防护）。
   *
   * - hideCharacter 时收集 `userData.isCharacter===true` 的对象临时隐藏，避免角色烤进反射。
   * - 无 SparkRenderer（高斯未加载）→ renderSceneEnvMap 返回 null → 跳过本次注入。
   * - token 竞态：await 期间若又触发了更新的烘焙（latestRequestId 改变），丢弃本次结果并 dispose。
   */
  private async bakeAndInject(ctx: EngineContext, state: GaussianEnvMapState): Promise<void> {
    const reqId = ++state.latestRequestId;
    const hideObjects = state.hideCharacter ? this.collectCharacters(state.scene) : [];

    let texture: THREE.Texture | null;
    try {
      texture = await GaussianComponent.renderSceneEnvMap(state.scene, {
        size: state.size,
        hideObjects,
      });
    } catch (err) {
      console.warn('[GaussianEnvMapModule] renderEnvMap 烘焙失败：', err);
      return;
    }

    if (!texture) return; // 高斯未加载（无 SparkRenderer），跳过

    // 竞态：本次烘焙已被更新的请求取代 → 丢弃，避免旧 phase 贴图覆盖新 phase
    if (reqId !== state.latestRequestId) {
      texture.dispose();
      return;
    }

    try {
      hdriModule.setEnvironmentTexture(ctx, texture);
    } catch (err) {
      console.warn('[GaussianEnvMapModule] 注入 envMap 到 scene.environment 失败：', err);
      texture.dispose();
    }
  }

  /**
   * 收集场景中标记为角色（`userData.isCharacter === true`）的对象子树根，供烘焙时临时隐藏。
   */
  private collectCharacters(scene: THREE.Scene): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if ((o.userData as { isCharacter?: boolean } | undefined)?.isCharacter) {
        out.push(o);
      }
    });
    return out;
  }
}

// ======================== 模块单例导出 ========================

export const gaussianEnvMapModule = new GaussianEnvMapModule();
