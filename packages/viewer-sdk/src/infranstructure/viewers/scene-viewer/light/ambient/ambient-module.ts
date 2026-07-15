/**
 * @changelog
 * | 版本   | 变更说明                                                                                    | 关联                                                                       |
 * | v0.1.0 | 骨架：AmbientModule class 实现 IEngineModule<AmbientState>；create/init/update/dispose 占位 | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.5 ADR-2 |
 * | v1.0.0 | B2 业务实现：create 按 lighting.ambient 配置 new AmbientLight(color, intensity)；init 挂载到 LightState.lightGroup；2 静态 API（setColor / setIntensity）首行接入 assertModuleRegistered；dispose 清理 | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.5 ADR-2/D-8 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { AmbientState, LightState } from '../types';
import type { ColorValue, LightingConfig } from '../../../../../types/gs';
import { lightModule } from '../light-module';
import { parseColor } from '../color-utils';

// ======================== AmbientModule（环境光子模块） ========================

/**
 * AmbientModule — 环境光子模块（v1.0.0 — B2 业务实现）
 *
 * 设计说明（§3.3.5）：
 * - **create**：按 lighting.ambient 配置 `new THREE.AmbientLight(parseColor, intensity)`
 * - **init**：将 ambientLight 挂到 LightState.lightGroup；返回 cleanup 移除
 * - **dispose**：removeModuleState
 *
 * 静态 API（D-8 throw 风格护栏：assertModuleRegistered 仅 Light 子模块接入，ADR-2）：
 * - `setColor(ctx, color: ColorValue)` — 等价旧 `sceneManager.setSomethingAmbient*`
 * - `setIntensity(ctx, v: number)`     — 调试用
 */
export class AmbientModule implements IEngineModule<AmbientState> {
  readonly name = 'ambient';

  /** priority=61：紧跟 LightModule(60) 之后 */
  readonly priority = 61;

  /**
   * create — 按 lighting.ambient 配置创建 AmbientLight
   *
   * 默认值与原 sceneManager.setupAmbientLight 保持一致：color=0xffffff, intensity=0.8
   */
  create(ctx: EngineContext, _loader: ModuleLoader): AmbientState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const ambientCfg = lighting?.ambient;

    const color = parseColor(ambientCfg?.color, 0xffffff);
    const intensity = ambientCfg?.intensity ?? 0.8;

    const ambientLight = new THREE.AmbientLight(color, intensity);
    ambientLight.name = 'AmbientLight';
    return { ambientLight };
  }

  /**
   * init — 挂载 ambientLight 到 LightState.lightGroup
   *
   * @returns cleanup：从 lightGroup 移除（不 dispose AmbientLight，无 GPU 资源）
   */
  init(context: EngineContext): () => void {
    const state = getModule<AmbientState>(context, ambientModule);
    const { lightGroup } = getModule<LightState>(context, lightModule);

    lightGroup.add(state.ambientLight);
    console.log(
      `[AmbientModule] init done: color=#${state.ambientLight.color.getHexString()}, ` +
        `intensity=${state.ambientLight.intensity}`,
    );

    return () => {
      lightGroup.remove(state.ambientLight);
    };
  }

  /**
   * update — AmbientLight 无每帧行为
   */
  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  /**
   * dispose — removeModuleState（lightGroup 移除由 init-cleanup 处理）
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, ambientModule);
  }

  // ==================== 实例方法 API（D-8：assertModuleRegistered 护栏） ====================

  /**
   * 设置环境光颜色
   * @throws Error 若 ambientModule 未注册（D-8）
   */
  setColor(ctx: EngineContext, color: ColorValue): void {
    assertModuleRegistered(ctx, this, 'lighting.ambient');
    const state = getModule<AmbientState>(ctx, ambientModule);
    state.ambientLight.color.setHex(parseColor(color, 0xffffff));
  }

  /**
   * 设置环境光强度
   * @throws Error 若 ambientModule 未注册（D-8）
   */
  setIntensity(ctx: EngineContext, v: number): void {
    assertModuleRegistered(ctx, this, 'lighting.ambient');
    const state = getModule<AmbientState>(ctx, ambientModule);
    state.ambientLight.intensity = v;
  }
}

// ======================== 模块单例导出 ========================

export const ambientModule = new AmbientModule();
