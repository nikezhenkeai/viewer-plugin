/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                               | 关联                                                                                        |
 * | v1.0.0 | B9 业务实现：PointLightModule — 点光源子模块（priority 64）；state(lights: Map<string, PointLight>)；init 按 lighting.points[] 批量创建并挂 lightGroup；createPointLight 纯函数化；无 static API (YAGNI, ADR-9) | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §9 ADR-9 DA-6 DEC-20260427-001 |
 * | v1.1.0 | Phase1 阴影架构：castShadow=true 时补齐 shadow 默认参数（mapSize/camera.near-far/bias）以提升阴影质量与稳定性 | REQ: 20260519-light-shadow-phase1 TECH: phase-1 plan §关键设计 |
 * | v1.2.0 | Phase4：PointLight 支持 shadow 配置并兼容 castShadow，默认值改由 resolveShadowConfig 统一解析 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState } from '../../types/ecs';
import type { LightState } from '../types';
import type { LightingConfig, LightingShadowConfig, PointLightConfig, ShadowConfig } from '../../../../../types/gs';
import { lightModule } from '../light-module';
import { parseColor } from '../color-utils';
import { resolveShadowConfig } from '../shadow/resolve-shadow-config';

// ======================== PointLightState ========================

/**
 * PointLightModule 的运行时状态
 *
 * 设计说明（§9.3）：
 * - `lights`：以 `config.name` 为 key 的 Map；name 冲突时后者覆盖前者（D-7 对称于 DirectionalModule）
 * - 未命名配置自动生成 `__point_<idx>` 名称，避免 undefined key 冲突
 */
export interface PointLightState {
  lights: Map<string, THREE.PointLight>;
}

// ======================== PointLightModule ========================

/**
 * PointLightModule — 点光源子模块（v1.0.0 — B9 业务实现）
 *
 * 设计说明（§9）：
 * - **priority=64**：晚于 directional(63)，早于 cloud(81)；PointLight 属于补充性/点缀性光源
 * - **注册时机**：LightModule.init 内按 `lighting.points?.length > 0` 决策 register
 * - **create**：返回空 Map
 * - **init**：按 lighting.points[] 批量创建并挂载到 LightState.lightGroup
 * - **无 static API**（ADR-9 YAGNI）：DebugPanel 目前无 PointLight 运行时调节需求
 * - **dispose**：removeModuleState
 *
 * 设计要点：
 * - 与 DirectionalModule Map<name, light> 结构对称
 * - createPointLight 纯函数化（不再依赖 this.scene.add），由 init 统一挂 lightGroup
 * - 复用 light/color-utils.ts 的 parseColor
 */
export class PointLightModule implements IEngineModule<PointLightState> {
  readonly name = 'pointLight';

  /** priority=64：晚于 directional(63)，早于 cloud(81) */
  readonly priority = 64;

  /**
   * create — 返回空 Map（光源在 init 中批量创建）
   */
  create(_ctx: EngineContext, _loader: ModuleLoader): PointLightState {
    return { lights: new Map() };
  }

  /**
   * init — 按 lighting.points[] 批量创建并挂载到 LightState.lightGroup
   *
   * @returns cleanup：从 lightGroup 移除所有点光源并清空 Map
   */
  init(context: EngineContext): () => void {
    const { configManager } = context;
    const lighting = configManager.getLightingConfig() as LightingConfig | undefined;
    const points = lighting?.points ?? [];
    const globalShadow = lighting?.shadow;

    const state = getModule<PointLightState>(context, pointLightModule);
    const { lightGroup } = getModule<LightState>(context, lightModule);

    for (let idx = 0; idx < points.length; idx++) {
      const config = points[idx];
      const name = config.name || `__point_${idx}`;
      const existing = state.lights.get(name);
      if (existing) {
        console.warn(`[PointLightModule] name conflict: "${name}" — latter config overrides former`);
        lightGroup.remove(existing);
      }
      const light = createPointLight(config, globalShadow);
      light.name = name;
      state.lights.set(name, light);
      lightGroup.add(light);
    }

    console.log(`[PointLightModule] init done: ${state.lights.size} lights = [${[...state.lights.keys()].join(', ')}]`);

    return () => {
      state.lights.forEach((light) => lightGroup.remove(light));
      state.lights.clear();
    };
  }

  /**
   * update — PointLight 无每帧行为
   */
  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  /**
   * dispose — removeModuleState
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, pointLightModule);
  }
}

// ======================== 纯函数辅助 ========================

/**
 * 根据配置创建 PointLight（不做 scene 挂载，由调用方负责）
 *
 * 从原 scene-manager.createPointLight 迁出并纯函数化：
 * - 不再依赖 `this.scene.add()` — 挂载由调用方（init）统一执行到 lightGroup
 * - 不再依赖 `this.parseColor` — 改用 light/color-utils.ts 的共享 parseColor
 */
function createPointLight(config: PointLightConfig, globalShadow?: LightingShadowConfig): THREE.PointLight {
  const color = parseColor(config.color, 0xffffff);
  const intensity = config.intensity ?? 1.0;
  const distance = config.distance ?? 0;
  const decay = config.decay ?? 2;

  const light = new THREE.PointLight(color, intensity, distance, decay);
  light.position.set(config.position.x, config.position.y, config.position.z);

  // 兼容旧配置：castShadow=true 且无 shadow 时，等价于 shadow.enabled=true
  const perLightShadow: ShadowConfig | undefined = config.shadow ?? (config.castShadow ? { enabled: true } : undefined);
  const resolvedShadow = resolveShadowConfig(globalShadow, perLightShadow, {
    defaultEnabled: false,
    defaultCamera: {
      left: -5,
      right: 5,
      top: 5,
      bottom: -5,
      near: 0.5,
      far: distance > 0 ? distance : 50,
    },
  });

  light.castShadow = resolvedShadow.enabled;
  if (resolvedShadow.enabled) {
    light.shadow.mapSize.set(resolvedShadow.mapSize, resolvedShadow.mapSize);
    light.shadow.camera.near = resolvedShadow.camera.near;
    light.shadow.camera.far = resolvedShadow.camera.far;
    light.shadow.bias = resolvedShadow.bias;
    light.shadow.normalBias = resolvedShadow.normalBias;
  }

  console.log(
    `💡 点光源已创建: ${config.name || '(unnamed)'}, ` +
      `位置=(${config.position.x}, ${config.position.y}, ${config.position.z})`,
  );
  return light;
}

// ======================== 模块单例导出（ADR-1 全局单例范式） ========================

/**
 * PointLightModule 全局单例
 *
 * 使用方式：
 * - 由 LightModule.init 按 `lighting.points?.length > 0` 决策 register
 * - 无外部静态 API（ADR-9 YAGNI）；如后续需要，可在本模块追加
 */
export const pointLightModule = new PointLightModule();
