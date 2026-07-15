/**
 * @changelog
 * | 版本   | 变更说明                                                                                         | 关联                                                                    |
 * | v1.0.0 | 初始实现：RendererModule — WebGLRenderer/ToneMapping/Render 管理                                   | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3, ADR-003/004        |
 * | v1.1.0 | 重构：Side-Table → World Resource（ADR-003 v1.1）                                                   | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4                    |
 * | v2.0.0 | ECS 原语规范适配：defineModule + GameContext + System PascalCase                                    | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.1/§3.5                       |
 * | v2.1.0 | 适配 v2.1 IEngineModule<State>：class 实现 create/init/update/dispose；对外 API 保留为实例方法      | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-001/002       |
 * | v2.1.1 | 清理未使用的 getGameContext                                                                         | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-004            |
 * | v2.2.0 | 去除 private ctx 缓存；对外 API 改为静态方法（首参 ctx: GameContext）；dispose 增加 ctx 参数          | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-005            |
 * | v2.3.0 | CORR-008 对齐 thirdroom：state 新增 scene/renderer/labelRenderer；create 中 new Scene() 并 setResource(SceneResource)；新增 static getScene(ctx) | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-008 |
 * | v3.0.0 | 移除 Resource 机制：state 新增 container（从 EngineContext 透传）；删除 setResource/tryGetResource/removeResource；删除 static getState/getScene/getRenderer/getLabelRenderer 共享对象 getter；保留 ToneMapping 业务 static 方法（内部改用 getModule.state）；文件末尾导出单例 rendererModule | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 ADR-001/006 Task 10-3 |
 * | v3.1.0 | 风格对齐 LightModule：去掉 ToneMapping 5 个 business API 的 `static` 关键字，统一为实例方法（首参仍为 `ctx: GameContext`）。调用方改为 `rendererModule.setToneMappingType(ctx, ...)` 等。class 自身仍无可变字段，单例模式不变。 | 重构对齐：light-module.ts 风格 |
 * | v3.2.0 | Phase4：RendererInit 创建时透传 lighting.shadow，用于初始化 shadowMap enabled/type/autoUpdate | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * | v4.0.0 | Breaking 重构：合并 GameContext 进 EngineContext。create 第一参由 GameContext 改为 EngineContext，第三参 engineCtx 移除（与首参重复）；container 直接从 ctx.container 读取；update / dispose 内删除 `const ctx = context.gameContext` 二级访问，统一使用 context（rename 为 ctx 局部别名）；业务 API（setToneMappingType / setToneMappingExposure / getToneMappingType / getToneMappingExposure / setupToneMapping）首参均改为 EngineContext；tryReadState 同步改造 | REQ: merge-game-context-into-engine-context |
 * | v3.3.0 | 修复材质偏暗：接收 RendererInit 的 PMREM env 句柄并在 dispose 时清理 environment/PMREM 资源 | REQ: 20260603-fix-character-material-hacks TECH: plan.md renderer section |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../types/engine';
import { ensureSingletonEntity, getModule, removeModuleState } from '../types/ecs';
import { RendererConfig, RenderStats } from './components/renderer-components';
import { CSS2DLabelRenderer } from '../css2d-label-renderer';
import { RendererInitSystem } from './systems/renderer-init-system';
import { ToneMappingSystem } from './systems/tone-mapping-system';
// RenderSubmitSystem 改由 SceneManager.animate 末尾手动驱动（v3.2 防花屏修复），此处不再 import
import { RendererStatsSystem } from './systems/renderer-stats-system';
import { TONE_MAPPING_MAP, getToneMappingName } from './types';
import type { LightingConfig, ToneMappingType } from '../../../../types';

// ======================== RendererModuleState ========================

/**
 * RendererModule 的运行时状态
 *
 * v3.0.0（移除 Resource 机制）：
 * 所有 Three.js 核心对象（scene/renderer/labelRenderer）+ DOM container 统一存放在 state 中，
 * 通过 `getModule(ctx, rendererModule).state.{scene|renderer|labelRenderer|container}` 访问。
 */
export interface RendererModuleState {
  /** RendererConfig 单例 Entity ID（缓存） */
  configEid: number;
  /** 主场景（Three.js Scene），在 create 中 new 出来 */
  scene: THREE.Scene;
  /** WebGLRenderer，由 RendererInitSystem 在 create 中 new 出来 */
  renderer: THREE.WebGLRenderer;
  /** CSS2D 标签渲染器，由 RendererInitSystem 在 create 中 new 出来 */
  labelRenderer: CSS2DLabelRenderer;
  /** PMREM 生成器，dispose 时释放 */
  pmremGenerator: THREE.PMREMGenerator;
  /** 默认环境贴图，dispose 时按引用清理 */
  environmentMap: THREE.Texture;
  /** DOM 容器（由 EngineContext 注入） */
  container: HTMLElement;
}

// ======================== RendererModule（class 实现 IEngineModule<State>） ========================

/**
 * RendererModule — 渲染管线 ECS 模块（v4.0 — 单一 EngineContext）
 *
 * 职责：
 * - **Three.js 核心对象实例化**：Scene / WebGLRenderer / CSS2DLabelRenderer 全部在 create 中生成
 * - WebGLRenderer 的生命周期管理
 * - ToneMapping 配置（通过 ECS Component 脏标记驱动）
 * - 每帧末尾提交渲染（RenderSubmitSystem）
 * - 渲染统计收集（RendererStatsSystem）
 *
 * 设计要点：
 * - **单例模式**：文件末尾导出 `export const rendererModule = new RendererModule()`，
 *   System/Adapter 通过 import 该单例使用 `getModule(ctx, rendererModule).state` 访问
 * - **无共享对象 static getter**：getScene/getRenderer/getLabelRenderer/getState 已删除
 * - **ToneMapping 业务 API 保留** static，内部改用 `getModule.state` 读取 renderer
 * - class 自身无可变字段（仅 name/priority 只读）
 */
export class RendererModule implements IEngineModule<RendererModuleState> {
  readonly name = 'renderer';

  readonly priority = 999; // 最后执行

  /**
   * 构建模块状态
   *
   * v4.0.0：合并 GameContext 后，container 直接从 ctx.container 读取（不再需要单独的 engineCtx 透传）。
   *
   * @param ctx EngineContext —— 单一上下文（含 world / container / configManager 等）
   * @param _loader ModuleLoader（未使用）
   */
  create(ctx: EngineContext, _loader: ModuleLoader): RendererModuleState {
    if (!ctx.container) {
      throw new Error('[RendererModule] create: ctx.container 必须提供');
    }
    const { container } = ctx;

    // 1. 创建 Scene
    const scene = new THREE.Scene();

    // 2. 创建 Renderer 与 LabelRenderer
    const lighting = ctx?.configManager.getLightingConfig() as LightingConfig | undefined;
    const { renderer, labelRenderer, pmremGenerator, environmentMap } = RendererInitSystem(ctx, container, {
      scene,
      shadow: lighting?.shadow,
    });

    // 3. 缓存 configEid
    const configEid = ensureSingletonEntity(ctx.world, RendererConfig);

    // 4. 初始化 RenderStats Component
    ensureSingletonEntity(ctx.world, RenderStats);

    console.log('[RendererModule] state 已创建（scene + renderer + labelRenderer + pmrem + container）');
    return { configEid, scene, renderer, labelRenderer, pmremGenerator, environmentMap, container };
  }

  /**
   * 依赖初始化 — 当前无跨模块依赖，返回 noop cleanup
   */
  init(_context: EngineContext): () => void {
    console.log('[RendererModule] 初始化完成');
    return () => {};
  }

  /**
   * 每帧更新 — 按顺序调用各 System
   *
   * 注意（v3.2 防花屏修复）：RenderSubmitSystem 不再在此处调用，改由 SceneManager.animate
   * 在末尾手动驱动 renderer.render / labelRenderer.render。原因：
   * - ECS 调度按 priority 顺序，RendererModule(priority=999) 跑在 character-manager.update 之**前**
   *   （后者属未 ECS 化的硬编码 update，在 SceneManager.animate 中位于 engine.animate 之后），
   *   导致渲染时使用的 camera 位姿落后角色 follow 一帧。
   * - 在 World Origin Rebase（offsetAllBodies 一次性把角色大位移）的场景下，这一帧 lag 表现为
   *   "SparkRenderer 用旧相机视角排序、当前帧却以新视角呈现" → 高斯点错位的花屏。
   * - 与 master 行为对齐：渲染提交统一由 SceneManager 在所有非 ECS update 之后手动驱动。
   */
  update(_deltaTime: number, ctx: EngineContext): void {
    // 1. ToneMappingSystem — 同步 ToneMapping 配置
    ToneMappingSystem(ctx);

    // 2. RendererStatsSystem — 收集渲染统计
    RendererStatsSystem(ctx);

    // 3. RenderSubmitSystem — 已迁出至 SceneManager.animate 末尾驱动（防花屏）
  }

  /**
   * 销毁模块，释放资源
   *
   * v3.0：从 state 读取 renderer/labelRenderer 调用 dispose，然后 removeModuleState。
   */
  dispose(ctx: EngineContext): void {
    try {
      const state = getModule<RendererModuleState>(ctx, rendererModule);
      if (state.scene.environment === state.environmentMap) {
        state.scene.environment = null;
      }
      state.environmentMap.dispose();
      state.pmremGenerator.dispose();
      state.labelRenderer.dispose();
      state.renderer.dispose();
    } catch {
      // state 已不在（异常路径），忽略
    }
    removeModuleState(ctx, rendererModule);
    console.log('[RendererModule] 已销毁');
  }

  // ====================================================================
  // 业务 API（实例方法） — ToneMapping 相关（ADR-003：保留业务 API）
  // v4.0.0：首参由 GameContext 改为 EngineContext。
  // 内部通过 getModule(ctx, rendererModule).state.renderer 访问 renderer。
  // ====================================================================

  /** 设置 ToneMapping 类型 */
  setToneMappingType(ctx: EngineContext, type: ToneMappingType): void {
    const state = tryReadState(ctx);
    if (!state) return;

    const mapping = TONE_MAPPING_MAP[type];
    if (mapping !== undefined) {
      RendererConfig.toneMapping[state.configEid] = mapping;
      RendererConfig.needsUpdate[state.configEid] = 1;
      console.log(`🎨 [RendererModule] ToneMapping 类型已切换为: ${type}`);
    } else {
      console.warn(`⚠️ [RendererModule] 未知的 ToneMapping 类型: ${type}`);
    }
  }

  /** 设置 ToneMapping 曝光度 */
  setToneMappingExposure(ctx: EngineContext, exposure: number): void {
    const state = tryReadState(ctx);
    if (!state) return;

    RendererConfig.toneMappingExposure[state.configEid] = Math.max(0, Math.min(5, exposure));
    RendererConfig.needsUpdate[state.configEid] = 1;
    const value = RendererConfig.toneMappingExposure[state.configEid];
    console.log(`🎨 [RendererModule] ToneMapping 曝光度已设置为: ${value}`);
  }

  /** 获取当前 ToneMapping 类型 */
  getToneMappingType(ctx: EngineContext): ToneMappingType {
    const state = tryReadState(ctx);
    if (!state) return 'None' as ToneMappingType;
    return getToneMappingName(state.renderer.toneMapping) as ToneMappingType;
  }

  /** 获取当前 ToneMapping 曝光度 */
  getToneMappingExposure(ctx: EngineContext): number {
    const state = tryReadState(ctx);
    if (!state) return 1;
    return state.renderer.toneMappingExposure;
  }

  /** 设置 ToneMapping 配置（来自场景配置文件） */
  setupToneMapping(ctx: EngineContext, type?: string, exposure?: number): void {
    const state = tryReadState(ctx);
    if (!state) return;

    const toneMappingValue = type ? (TONE_MAPPING_MAP[type] ?? THREE.NoToneMapping) : THREE.NoToneMapping;
    const exposureValue = exposure ?? 1.0;

    state.renderer.toneMapping = toneMappingValue;
    state.renderer.toneMappingExposure = exposureValue;

    RendererConfig.toneMapping[state.configEid] = toneMappingValue;
    RendererConfig.toneMappingExposure[state.configEid] = exposureValue;
    RendererConfig.needsUpdate[state.configEid] = 0;

    console.log(`🎨 [RendererModule] ToneMapping 已设置: type=${type || 'None'}, exposure=${exposureValue}`);
  }
}

/**
 * 内部辅助：安全读取 rendererModule state
 * v3.0 新增 — 业务 API 调用点统一使用
 */
function tryReadState(ctx: EngineContext): RendererModuleState | null {
  try {
    return getModule<RendererModuleState>(ctx, rendererModule);
  } catch {
    return null;
  }
}

// ======================== 模块单例导出（v3.0 新增 — ADR-001） ========================

/**
 * RendererModule 全局单例
 *
 * 所有 System/Adapter 通过导入此单例引用使用 `getModule(ctx, rendererModule).state.*`。
 * 由于 class 无可变字段（CORR-005），new 操作无副作用，可安全放在模块加载期。
 */
export const rendererModule = new RendererModule();
