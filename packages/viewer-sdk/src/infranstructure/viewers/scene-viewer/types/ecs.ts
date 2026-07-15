/**
 * @changelog
 * | 版本   | 变更说明                                                                                   | 关联                                                                |
 * | v1.0.0 | 初始实现：bitECS World 工厂 + 单例 Entity 工具函数                                         | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.2, ADR-001/002 |
 * | v1.1.0 | 新增 defineResource/getResource 资源管理 API                                                | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4, ADR-003     |
 * | v2.0.0 | 新增 defineModule/getModule/GameContext/ResourceSchema（ECS 原语规范）                      | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.1/§3.2                 |
 * | v2.1.0 | getModule 泛化：支持 ModuleDef 和 IEngineModule 作为 key（对齐 thirdroom defineModule 风格） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-001      |
 * | v2.2.0 | 清理未使用的 defineModule/ModuleDef/ModuleInitFn/initializeModules（CORR-002 后 class 模式下成为死代码）；保留 ModuleLike + getModule/tryGetModule/setModuleState/removeModuleState | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-003 |
 * | v2.2.1 | 进一步清理：删除未使用的 tryGetModule / hasResource / SystemFn                              | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-004      |
 * | v2.2.2 | 删除未使用的 setModuleState（scene-manager.register 直接操作 __modules.set，无业务调用点）  | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-006      |
 * | v3.0.0 | 删除整个 Resource 机制：ResourceToken / ResourceSchema / ResourceSchemaField / defineResource / setResource / getResource / tryGetResource / removeResource / ensureResourceMap；EngineWorld 删除 __resources 字段。共享运行时对象改为通过 getModule(ctx, xxxModule).state 访问 | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 Task 09-2 |
 * | v4.0.0 | Breaking 重构：删除 GameContext interface 与 createGameContext —— ECS 字段（world/dt/elapsed/tick/__modules）已合并进 EngineContext（对齐 thirdroom 单一 ThreadContext 模式）。getModule / removeModuleState / assertModuleRegistered 的 ctx 参数类型改为 EngineContext。删除 createGameContext 工厂（改由 web-engine 直接构造 EngineContext） | REQ: merge-game-context-into-engine-context TECH: thirdroom 对齐 |
 * /@changelog
 *
 * @author fancylin
 */

import { createWorld, IWorld, addEntity, addComponent, defineQuery, IComponent } from 'bitecs';
// 反向引用 EngineContext 类型（实际定义在 ./engine.ts，避免循环依赖用 import type）
import type { EngineContext } from './engine';

/**
 * 引擎 ECS 世界类型
 * 所有 ECS 模块共享同一个 World 实例，由 WebEngine 持有
 *
 * v3.0.0：删除 __resources 字段（Resource 机制已彻底移除）。
 */
export type EngineWorld = IWorld;

/**
 * 创建引擎 ECS 世界
 * 由 WebEngine 构造函数调用，全局唯一
 */
export function createEngineWorld(): EngineWorld {
  return createWorld() as EngineWorld;
}

// ======================== Module 状态管理 API（v2.2 — IEngineModule<State> 专用） ========================

/**
 * Module-like 标记：凡是"带 name 字段且能携带 ModuleState 幻影类型"的对象都可作为 __modules Map 的 key
 *
 * 当前实际使用者：`IEngineModule<State>`（class 或对象字面量均可）。
 * 利用 JS 对象引用唯一性做 Map key，不依赖运行时属性。
 */
export interface ModuleLike<T> {
  readonly name: string;
  /** 幻影属性：运行时不存在，仅供 TS 推断 ModuleState 类型 */
  readonly __phantom?: T;
}

/**
 * 获取 Module 实例（类型安全）
 *
 * 传入 IEngineModule 对象（class 实例或对象字面量）作为 key，
 * 从 EngineContext.__modules 中取出对应的 state。
 *
 * 写入时机：WebEngine.register() 在调用 `module.create()` 后，
 * 直接通过 `ctx.__modules.set(module, state)` 写入（见 web-engine.ts）。
 *
 * v4.0.0：参数类型由 GameContext 改为 EngineContext（合并后单一上下文）。
 *
 * @param ctx EngineContext
 * @param moduleDef IEngineModule 或任何带 name 的 ModuleLike 对象
 * @returns Module 状态对象
 * @throws Error 如果 Module 未初始化（未定义 create 或 register 未执行）
 *
 * @example
 * class ViewportModule implements IEngineModule<ViewportModuleState> {
 *   init(ctx) {
 *     const state = getModule<ViewportModuleState>(ctx, this);
 *     // 使用 state ...
 *   }
 * }
 */
export function getModule<T>(ctx: EngineContext, moduleDef: ModuleLike<T>): T {
  const value = ctx.__modules.get(moduleDef as ModuleLike<unknown>);
  if (value === undefined) {
    throw new Error(
      `[ECS] Module "${moduleDef.name}" 未初始化。请确保已通过 WebEngine.register() 注册并完成 create()。`,
    );
  }
  return value as T;
}

/**
 * 从 EngineContext 移除 Module 状态（dispose 时调用）
 *
 * v4.0.0：参数类型由 GameContext 改为 EngineContext。
 */
export function removeModuleState<T>(ctx: EngineContext, moduleDef: ModuleLike<T>): void {
  ctx.__modules.delete(moduleDef as ModuleLike<unknown>);
}

/**
 * 断言 Module 已注册（v3.1.0 新增，ADR-1 / D-8）
 *
 * 与 `getModule` 不同：
 * - `getModule` 在 module 未注册时 throw，并返回 state
 * - `assertModuleRegistered` 仅 guard，不返回 state；适合在静态 API 首行做「配置缺失/未 register」护栏
 *
 * 设计目的（REQ-20260427-light-ecs-module §3.4.1）：
 * - Light 4 子模块（Sky/Cloud/Ambient/Directional）的静态 API 在配置未显式声明时不应静默吞异常，
 *   而应在调用点快速失败，帮助业务定位「遗漏 lighting.xxx 字段」这种场景化配置错误。
 * - 仅约束 Light 子模块；Renderer/Viewport 等旧模块保持 `tryReadState` 静默风格（ADR-2）。
 *
 * v4.0.0：参数类型由 GameContext 改为 EngineContext。
 *
 * @param ctx EngineContext
 * @param moduleDef IEngineModule 或任何带 name 的 ModuleLike 对象
 * @param configPath 对应配置路径（仅用于错误信息，如 `lighting.sky` / `lighting.cloud`）
 * @throws Error 如果模块未注册
 *
 * @example
 * static setTurbidity(ctx: EngineContext, v: number): void {
 *   assertModuleRegistered(ctx, skyModule, 'lighting.sky');
 *   const state = getModule<SkyState>(ctx, skyModule);
 *   state.uniforms.turbidity = v;
 * }
 */
export function assertModuleRegistered<T>(ctx: EngineContext, moduleDef: ModuleLike<T>, configPath: string): void {
  if (!ctx.__modules.has(moduleDef as ModuleLike<unknown>)) {
    throw new Error(
      `[${moduleDef.name}Module] Module not registered. ` +
        `Ensure "${configPath}" is configured in SceneConfig.lighting before calling ` +
        `${moduleDef.name}Module.<api>(ctx, ...).`,
    );
  }
}

// ======================== 单例 Entity 管理（ADR-002）========================

/**
 * 确保某个 Component 只有一个 Singleton Entity
 *
 * 设计说明（ADR-002）：
 * - RendererConfig、CameraConfig、ViewportSize 等都是全局单例
 * - 首次调用：创建 Entity + addComponent，缓存 eid
 * - 后续调用：直接返回已缓存的 eid
 *
 * @param world bitECS World
 * @param component bitECS Component（由 defineComponent 定义）
 * @returns 单例 Entity 的 eid
 */
const singletonCache = new WeakMap<IWorld, Map<IComponent, number>>();

export function ensureSingletonEntity(world: EngineWorld, component: IComponent): number {
  // 获取或创建该 world 的缓存 map
  let worldCache = singletonCache.get(world);
  if (!worldCache) {
    worldCache = new Map();
    singletonCache.set(world, worldCache);
  }

  // 检查缓存
  const cached = worldCache.get(component);
  if (cached !== undefined) {
    return cached;
  }

  // 首次：通过 query 检查是否已有 entity 存在（防御性）
  const query = defineQuery([component]);
  const existing = query(world);
  if (existing.length > 0) {
    const eid = existing[0];
    worldCache.set(component, eid);
    return eid;
  }

  // 不存在，创建新的
  const eid = addEntity(world);
  addComponent(world, component, eid);
  worldCache.set(component, eid);

  return eid;
}
