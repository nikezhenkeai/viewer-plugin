/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                   | 关联                                                                          |
 * | v1.0.0 | lightMesh Phase1：LightMeshModule（priority=66）— 按 lighting.lightMeshes[] 用 GLTFLoader 加载含光源信息的 GLB，应用 transform，traverse 提取内嵌 KHR_lights_punctual 灯光并整 scene 挂 lightGroup；按组 Map 索引（getGroup/getAllGroupNames/getLightsOfGroup/getAllLights/setGroupVisible/removeGroup，assertModuleRegistered 护栏）；cleanup traverse dispose 几何/材质 + 释放灯光 | REQ: 20260615-light-mesh-glb-phase1 TECH: lightmesh-glb-perf-tod-phased plan §Phase1 |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { LightMeshTransformConfig, LightingConfig } from '../../../../../types/gs';
import { convertRotationToRadians } from '../../../../../utils';
import type { LightState } from '../types';
import { lightModule } from '../light-module';

// ======================== LightMeshState ========================

/**
 * 单个 lightMesh GLB 还原后的「组」聚合。
 *
 * 同一个 GLB 的整 scene（mesh 几何 + 内嵌灯光）作为一个组统一管理：
 * - `root`：整个 gltf.scene（已应用 transform，已挂入 lightGroup）
 * - `lights`：traverse 提取出的内嵌 THREE 灯光引用（供 Phase2 裁剪 / Phase3 调度按组索引）
 */
export interface LightMeshGroup {
  /** 组名（配置 name 或自动生成的 `__lightmesh_<idx>`） */
  name: string;
  /** 来源 GLB URL */
  url: string;
  /** 整个 gltf.scene 根节点 */
  root: THREE.Object3D;
  /** 该 GLB 内嵌并被还原的灯光集合 */
  lights: THREE.Light[];
}

/**
 * LightMeshModule 运行时状态。
 *
 * 设计说明：
 * - `groups`：以组名为 key 的 Map；重名后者覆盖前者（对齐 directional/point 的 D-7 语义）
 * - 不持有独立 group 容器，所有 root 直接挂到 LightState.lightGroup（与其它光照子模块一致）
 */
export interface LightMeshState {
  groups: Map<string, LightMeshGroup>;
}

// ======================== 纯函数辅助 ========================

/**
 * 对 gltf.scene 根节点应用基础变换（position/rotation/scale）。
 *
 * 与 `shadow-module.applyTransform` 同范式：rotation 单位为「度」，经 convertRotationToRadians 转弧度。
 */
function applyTransform(root: THREE.Object3D, transform: LightMeshTransformConfig | undefined): void {
  const position = transform?.position ?? [0, 0, 0];
  const rotation = convertRotationToRadians(transform?.rotation ?? [0, 0, 0]);
  const scale = transform?.scale ?? [1, 1, 1];

  root.position.set(position[0], position[1], position[2]);
  root.rotation.set(rotation[0], rotation[1], rotation[2]);
  root.scale.set(scale[0], scale[1], scale[2]);
}

/**
 * traverse 收集子树内所有 THREE 灯光（GLTFLoader 解析 KHR_lights_punctual 得到）。
 *
 * 为每盏灯打 userData 标记（`isLightMeshLight` / `lightMeshGroup`），供 Phase2 裁剪、Phase3 调度按组归属识别。
 */
function collectLights(root: THREE.Object3D, groupName: string): THREE.Light[] {
  const lights: THREE.Light[] = [];
  root.traverse((obj) => {
    const light = obj as THREE.Light;
    if (light.isLight) {
      light.userData.isLightMeshLight = true;
      light.userData.lightMeshGroup = groupName;
      lights.push(light);
    }
  });
  return lights;
}

/**
 * 释放材质（兼容单材质 / 材质数组）及其引用的纹理。
 */
function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  const list = Array.isArray(material) ? material : [material];
  for (const mat of list) {
    // 释放材质上常见纹理槽，避免 GPU 资源泄漏
    for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
      if (value instanceof THREE.Texture) {
        value.dispose();
      }
    }
    mat.dispose();
  }
}

/**
 * 拆除一个组：从 lightGroup 移除 root，traverse dispose 几何/材质。
 *
 * 注：不清空 group.lights（组对象随后即从 Map 删除并被 GC 回收），避免 no-param-reassign。
 */
function disposeGroup(group: LightMeshGroup, lightGroup: THREE.Group): void {
  group.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      if (mesh.material) disposeMaterial(mesh.material);
    }
  });
  lightGroup.remove(group.root);
}

// ======================== LightMeshModule ========================

/**
 * LightMeshModule — 含光源信息的 GLB 子模块（v1.0.0 — Phase1）
 *
 * 职责：
 * - **create**：返回空 groups Map（实际加载在 init 异步完成）
 * - **init**：按 lighting.lightMeshes[] 逐项 GLTFLoader.loadAsync → applyTransform → traverse 提取灯光 →
 *   整 scene 挂 LightState.lightGroup → 按组聚合到 state.groups
 * - **实例 API**：按组索引/显隐/移除/查询（assertModuleRegistered 护栏，对齐 DirectionalModule 风格）
 * - **dispose**：removeModuleState（组的几何/材质释放由 init-cleanup 处理）
 *
 * 设计要点：
 * - **priority=66**：晚于 shadow(65)、所有原生光源；早于 tod(70)。保证 lightGroup 已就绪、灯光在 TOD/裁剪前已挂载
 * - 依赖 GLTFLoader 内置 KHR_lights_punctual 解析，不手写灯光重建（KISS）
 * - 整 gltf.scene 挂载（保留几何），便于可视化与未来烘焙
 * - 单个 GLB 加载失败仅 warn 并跳过，不阻断其它组（不吞异常，打印明确日志）
 */
export class LightMeshModule implements IEngineModule<LightMeshState> {
  readonly name = 'lightMesh';

  /** priority=66：晚于 shadow(65) 与所有原生光源，早于 tod(70) */
  readonly priority = 66;

  /**
   * create — 返回空 Map（GLB 在 init 异步加载）
   */
  create(_ctx: EngineContext, _loader: ModuleLoader): LightMeshState {
    return { groups: new Map() };
  }

  /**
   * init — 按 lighting.lightMeshes[] 加载 GLB、提取灯光、按组聚合。
   *
   * 并行加载所有 GLB，但按配置顺序处理结果（保证重名覆盖语义与日志稳定）。
   *
   * @returns cleanup：拆除所有组（从 lightGroup 移除 + dispose 几何/材质）
   */
  async init(context: EngineContext): Promise<() => void> {
    const { configManager } = context;
    const lighting = configManager.getLightingConfig() as LightingConfig | undefined;
    const configs = (lighting?.lightMeshes ?? []).filter((c) => c.enabled !== false && !!c?.url);

    const state = getModule<LightMeshState>(context, lightMeshModule);
    const { lightGroup } = getModule<LightState>(context, lightModule);

    const loader = new GLTFLoader();

    // 并行加载（每项独立 try/catch，单个失败不阻断其它组）；保留 idx 以便稳定命名/顺序处理
    const loaded = await Promise.all(
      configs.map(async (config, idx) => {
        const name = config.name || `__lightmesh_${idx}`;
        try {
          const gltf = await loader.loadAsync(config.url);
          return { idx, name, config, root: gltf.scene as THREE.Object3D };
        } catch (err) {
          console.warn(`[LightMeshModule] 加载失败，跳过该组 "${name}" (${config.url}):`, err);
          return null;
        }
      }),
    );

    for (const item of loaded) {
      if (!item) continue;
      const { name, config, root } = item;

      const existing = state.groups.get(name);
      if (existing) {
        console.warn(`[LightMeshModule] 组名冲突 "${name}"，后者覆盖前者`);
        disposeGroup(existing, lightGroup);
        state.groups.delete(name);
      }

      root.name = `LightMesh_${name}`;
      applyTransform(root, config.transform);
      const lights = collectLights(root, name);
      lightGroup.add(root);

      state.groups.set(name, { name, url: config.url, root, lights });
      console.log(`[LightMeshModule] 组 "${name}" 已加载：内嵌灯光 ${lights.length} 盏 (${config.url})`);
    }

    console.log(
      `[LightMeshModule] init done: ${state.groups.size} 组 = [${[...state.groups.keys()].join(', ')}]，` +
        `灯光合计 ${this.countAllLights(state)} 盏`,
    );

    return () => {
      for (const group of state.groups.values()) {
        disposeGroup(group, lightGroup);
      }
      state.groups.clear();
    };
  }

  /**
   * update — lightMesh 自身无每帧逻辑（灯光裁剪/调度由后续阶段独立子模块负责）
   */
  update(_deltaTime: number, _context: EngineContext): void {
    // noop
  }

  /**
   * dispose — removeModuleState（组的几何/材质释放由 init-cleanup 处理）
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, lightMeshModule);
  }

  // ==================== 实例 API（D-8：assertModuleRegistered 护栏） ====================

  /** 按组名查询，未找到返回 undefined */
  getGroup(ctx: EngineContext, name: string): LightMeshGroup | undefined {
    assertModuleRegistered(ctx, this, 'lighting.lightMeshes');
    return getModule<LightMeshState>(ctx, lightMeshModule).groups.get(name);
  }

  /** 列出所有组名 */
  getAllGroupNames(ctx: EngineContext): string[] {
    assertModuleRegistered(ctx, this, 'lighting.lightMeshes');
    return [...getModule<LightMeshState>(ctx, lightMeshModule).groups.keys()];
  }

  /** 取指定组的灯光（组不存在返回空数组） */
  getLightsOfGroup(ctx: EngineContext, name: string): THREE.Light[] {
    assertModuleRegistered(ctx, this, 'lighting.lightMeshes');
    return getModule<LightMeshState>(ctx, lightMeshModule).groups.get(name)?.lights ?? [];
  }

  /** 扁平化取所有组的全部灯光（供 Phase2 裁剪 / Phase3 调度收集候选） */
  getAllLights(ctx: EngineContext): THREE.Light[] {
    assertModuleRegistered(ctx, this, 'lighting.lightMeshes');
    const state = getModule<LightMeshState>(ctx, lightMeshModule);
    const result: THREE.Light[] = [];
    for (const group of state.groups.values()) result.push(...group.lights);
    return result;
  }

  /**
   * 整组显隐（切 root.visible，灯光随父节点失效/生效）。
   * @returns true 成功；false 组不存在
   */
  setGroupVisible(ctx: EngineContext, name: string, visible: boolean): boolean {
    assertModuleRegistered(ctx, this, 'lighting.lightMeshes');
    const group = getModule<LightMeshState>(ctx, lightMeshModule).groups.get(name);
    if (!group) return false;
    group.root.visible = visible;
    return true;
  }

  /**
   * 移除指定组（从场景拆除 + dispose 几何/材质 + 删除 Map 条目）。
   * @returns true 成功；false 组不存在
   */
  removeGroup(ctx: EngineContext, name: string): boolean {
    assertModuleRegistered(ctx, this, 'lighting.lightMeshes');
    const state = getModule<LightMeshState>(ctx, lightMeshModule);
    const group = state.groups.get(name);
    if (!group) return false;
    const { lightGroup } = getModule<LightState>(ctx, lightModule);
    disposeGroup(group, lightGroup);
    state.groups.delete(name);
    return true;
  }

  // ==================== 内部工具 ====================

  /** 统计所有组的灯光总数（日志用） */
  private countAllLights(state: LightMeshState): number {
    let n = 0;
    for (const group of state.groups.values()) n += group.lights.length;
    return n;
  }
}

// ======================== 模块单例导出（ADR-1 全局单例范式） ========================

/**
 * LightMeshModule 全局单例。
 *
 * 由 LightModule.init 按 `lighting.lightMeshes?.length > 0` 决策 register。
 */
export const lightMeshModule = new LightMeshModule();
