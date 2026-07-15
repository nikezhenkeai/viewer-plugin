/**
 * @changelog
 * | 版本   | 变更说明                                                                                           | 关联                                                                       |
 * | v0.1.0 | 骨架：DirectionalModule class 实现 IEngineModule<DirectionalState>；Map<name, light> 管理占位         | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.6 D-7   |
 * | v1.0.0 | B3 业务实现：init 按 lighting.directional[] 批量创建（移植 createDirectionalLight 逻辑）；7 静态 API；D-7 重名后者覆盖 + console.warn | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.6 D-7/D-8 |
 * | v1.1.0 | BUG-002 修复：当 lighting.directional 缺失或为空数组时，使用 DEFAULT_DIRECTIONAL_CONFIGS（主光/补充光/背光，恢复旧 createDefaultDirectionalLights 兜底）保证人物 PBR 模型可见 | REQ: 20260427-light-ecs-module TECH: tech-design §3.3.6 / EVOL-20260427-002 |
 * | v1.2.0 | Phase4：接入 resolveShadowConfig，Directional 阴影默认值改为全局 default* 回填 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { DirectionalState, LightState } from '../types';
import type { ColorValue, DirectionalLightConfig, LightingConfig, LightingShadowConfig } from '../../../../../types/gs';
import { lightModule } from '../light-module';
import { parseColor } from '../color-utils';
import { resolveShadowConfig } from '../shadow/resolve-shadow-config';

// ======================== DirectionalModule（方向光子模块） ========================

/**
 * BUG-002 / EVOL-20260427-002 兜底默认配置
 *
 * 旧 scene-manager.createDefaultDirectionalLights 在无 lighting 配置时创建的 3 个光源：
 * - 主光源 castShadow，强度 1.2，方向 (-1, 1.75, 1) × 30
 * - 补充光，强度 0.6，方向 (1, 1, -1) × 20
 * - 背光，强度 0.4，方向 (0, 2, -1) × 15
 *
 * 这里以 DirectionalLightConfig 形式表达，供 init 在数据缺失时复用 buildDirectionalLight。
 */
const DEFAULT_DIRECTIONAL_CONFIGS: DirectionalLightConfig[] = [
  {
    name: '__default_key',
    color: 0xffffff,
    intensity: 1.2,
    direction: { x: -1, y: 1.75, z: 1 },
    distance: 30,
    shadow: {
      enabled: true,
      mapSize: 2048,
      camera: { left: -30, right: 30, top: 30, bottom: -30, far: 100 },
    },
  },
  {
    name: '__default_fill',
    color: 0xffffff,
    intensity: 0.6,
    direction: { x: 1, y: 1, z: -1 },
    distance: 20,
  },
  {
    name: '__default_back',
    color: 0xffffff,
    intensity: 0.4,
    direction: { x: 0, y: 2, z: -1 },
    distance: 15,
  },
];

/**
 * 内部工具：按 DirectionalLightConfig 构建 THREE.DirectionalLight
 *
 * 移植自原 `scene-manager.ts:createDirectionalLight`（v3.0.0），
 * 保持位置/方向/阴影配置完全一致，T2 回归时视觉应无差异。
 */
function buildDirectionalLight(
  config: DirectionalLightConfig,
  globalShadow?: LightingShadowConfig,
): THREE.DirectionalLight {
  const color = parseColor(config.color, 0xffffff);
  const intensity = config.intensity ?? 1.0;
  const light = new THREE.DirectionalLight(color, intensity);

  // 位置：优先 position，否则 direction + distance
  if (config.position) {
    light.position.set(config.position.x, config.position.y, config.position.z);
  } else if (config.direction) {
    const distance = config.distance ?? 30;
    light.position.set(config.direction.x, config.direction.y, config.direction.z);
    light.position.normalize().multiplyScalar(distance);
  }

  const resolvedShadow = resolveShadowConfig(globalShadow, config.shadow, {
    defaultEnabled: false,
    defaultCamera: {
      left: -30,
      right: 30,
      top: 30,
      bottom: -30,
      near: 0.5,
      far: 100,
    },
  });
  light.castShadow = resolvedShadow.enabled;
  if (resolvedShadow.enabled) {
    light.shadow.mapSize.width = resolvedShadow.mapSize;
    light.shadow.mapSize.height = resolvedShadow.mapSize;
    light.shadow.camera.left = resolvedShadow.camera.left;
    light.shadow.camera.right = resolvedShadow.camera.right;
    light.shadow.camera.top = resolvedShadow.camera.top;
    light.shadow.camera.bottom = resolvedShadow.camera.bottom;
    light.shadow.camera.near = resolvedShadow.camera.near;
    light.shadow.camera.far = resolvedShadow.camera.far;
    light.shadow.bias = resolvedShadow.bias;
    light.shadow.normalBias = resolvedShadow.normalBias;
  }

  light.name = config.name ?? 'DirectionalLight';
  return light;
}

/**
 * DirectionalModule — 方向光子模块（v1.0.0 — B3 业务实现）
 *
 * 设计说明（§3.3.6 / D-7）：
 * - 以 `config.name` 为 key 管理多个 DirectionalLight（无 name 时使用 `__anon_${index}` 占位）
 * - `addLight` 遇到 name 重复时：console.warn + dispose 旧 light + 覆盖
 *
 * 静态 API（D-8 throw 风格护栏）：
 * - `getLight(ctx, name)` → DirectionalLight | undefined
 * - `setLightColor / setLightIntensity / setLightDirection(ctx, name, v)`
 * - `addLight(ctx, config)` / `removeLight(ctx, name)`
 * - `getAllLightNames(ctx)` → string[]
 */
export class DirectionalModule implements IEngineModule<DirectionalState> {
  readonly name = 'directional';

  /** priority=63：紧跟 skyModule(62) 之后 */
  readonly priority = 63;

  /**
   * create — 返回空 Map；实际光源在 init 中按配置批量 add
   */
  create(_ctx: EngineContext, _loader: ModuleLoader): DirectionalState {
    return {
      lights: new Map(),
    };
  }

  /**
   * init — 按 lighting.directional[] 批量创建并加入 Map + lightGroup
   *
   * D-7：name 重复时 console.warn + 覆盖前者并 dispose 旧 light
   * BUG-002 / EVOL-20260427-002：lighting.directional 缺失或空数组时使用 DEFAULT_DIRECTIONAL_CONFIGS 兜底
   */
  init(context: EngineContext): () => void {
    const { configManager } = context;
    const state = getModule<DirectionalState>(context, directionalModule);
    const { lightGroup } = getModule<LightState>(context, lightModule);
    const lighting = configManager.getLightingConfig() as LightingConfig | undefined;

    const configured = lighting?.directional ?? [];
    const globalShadow = lighting?.shadow;
    // BUG-002：缺失或空数组 → 用兜底 3 灯（与旧 createDefaultDirectionalLights 等价）
    const directionalConfigs = configured.length > 0 ? configured : DEFAULT_DIRECTIONAL_CONFIGS;
    const usingDefaults = configured.length === 0;
    directionalConfigs.forEach((cfg, idx) => {
      const key = cfg.name ?? `__anon_${idx}`;
      if (state.lights.has(key)) {
        console.warn(`[DirectionalModule] Duplicate light name "${key}", later config overrides earlier`);
        const old = state.lights.get(key)!;
        lightGroup.remove(old);
        old.dispose();
      }
      const light = buildDirectionalLight(cfg, globalShadow);
      state.lights.set(key, light);
      lightGroup.add(light);
    });

    console.log(
      `[DirectionalModule] init done: ${state.lights.size} lights = [${Array.from(state.lights.keys()).join(', ')}]${usingDefaults ? ' (using DEFAULT_DIRECTIONAL_CONFIGS fallback)' : ''}`,
    );

    return () => {
      // cleanup：全部 light 从 lightGroup 移除并 dispose
      for (const light of state.lights.values()) {
        lightGroup.remove(light);
        light.dispose();
      }
      state.lights.clear();
    };
  }

  /**
   * update — DirectionalLight 无每帧行为（方向/颜色仅在 setter 时变化）
   */
  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  /**
   * dispose — removeModuleState（lights 清理由 init-cleanup 处理）
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, directionalModule);
  }

  // ==================== 实例方法 API（D-8：assertModuleRegistered 护栏） ====================

  /** 按 name 查询 light，未找到返回 undefined */
  getLight(ctx: EngineContext, name: string): THREE.DirectionalLight | undefined {
    assertModuleRegistered(ctx, this, 'lighting.directional');
    return getModule<DirectionalState>(ctx, directionalModule).lights.get(name);
  }

  /** 设置指定 light 颜色，name 不存在 → throw */
  setLightColor(ctx: EngineContext, name: string, color: ColorValue): void {
    assertModuleRegistered(ctx, this, 'lighting.directional');
    const light = getModule<DirectionalState>(ctx, directionalModule).lights.get(name);
    if (!light) {
      throw new Error(`[DirectionalModule] setLightColor: light "${name}" not found`);
    }
    light.color.setHex(parseColor(color, 0xffffff));
  }

  /** 设置指定 light 强度，name 不存在 → throw */
  setLightIntensity(ctx: EngineContext, name: string, v: number): void {
    assertModuleRegistered(ctx, this, 'lighting.directional');
    const light = getModule<DirectionalState>(ctx, directionalModule).lights.get(name);
    if (!light) {
      throw new Error(`[DirectionalModule] setLightIntensity: light "${name}" not found`);
    }
    light.intensity = v;
  }

  /** 设置指定 light 方向（覆盖 position，调用后归一化乘 30 距离），name 不存在 → throw */
  setLightDirection(ctx: EngineContext, name: string, dir: THREE.Vector3): void {
    assertModuleRegistered(ctx, this, 'lighting.directional');
    const light = getModule<DirectionalState>(ctx, directionalModule).lights.get(name);
    if (!light) {
      throw new Error(`[DirectionalModule] setLightDirection: light "${name}" not found`);
    }
    light.position.copy(dir).normalize().multiplyScalar(30);
  }

  /**
   * 动态添加一个 light；name 重复时 console.warn 并覆盖前者（D-7）
   *
   * @throws Error 若 directionalModule 未注册
   */
  addLight(ctx: EngineContext, config: DirectionalLightConfig): void {
    assertModuleRegistered(ctx, this, 'lighting.directional');
    const state = getModule<DirectionalState>(ctx, directionalModule);
    const { lightGroup } = getModule<LightState>(ctx, lightModule);
    const key = config.name ?? `__anon_${state.lights.size}`;

    if (state.lights.has(key)) {
      console.warn(`[DirectionalModule] Duplicate light name "${key}", later config overrides earlier`);
      const old = state.lights.get(key)!;
      lightGroup.remove(old);
      old.dispose();
    }
    // 运行时 addLight 无 configManager 读口，按兼容行为仅使用 per-light 配置。
    const light = buildDirectionalLight(config, undefined);
    state.lights.set(key, light);
    lightGroup.add(light);
  }

  /**
   * 移除指定 name 的 light
   *
   * @returns true 表示成功移除，false 表示 name 不存在
   */
  removeLight(ctx: EngineContext, name: string): boolean {
    assertModuleRegistered(ctx, this, 'lighting.directional');
    const state = getModule<DirectionalState>(ctx, directionalModule);
    const { lightGroup } = getModule<LightState>(ctx, lightModule);
    const light = state.lights.get(name);
    if (!light) return false;
    lightGroup.remove(light);
    light.dispose();
    state.lights.delete(name);
    return true;
  }

  /** 列出所有 light name */
  getAllLightNames(ctx: EngineContext): string[] {
    assertModuleRegistered(ctx, this, 'lighting.directional');
    return Array.from(getModule<DirectionalState>(ctx, directionalModule).lights.keys());
  }
}

// ======================== 模块单例导出 ========================

export const directionalModule = new DirectionalModule();
