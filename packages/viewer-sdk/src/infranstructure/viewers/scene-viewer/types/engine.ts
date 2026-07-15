/**
 * @changelog
 * | 版本   | 变更说明                                                                                        | 关联                                                                                    |
 * | v1.0.0 | 初始实现：IEngineModule 接口 + EngineContext                                                    | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.1                                     |
 * | v1.1.0 | EngineContext 新增 world 字段（ADR-005）                                                        | REQ: 20260422-渲染视口ECS模块 TECH: tech-design ADR-005                                  |
 * | v2.1.0 | IEngineModule 泛型化 + 新增 create/init（对象字面量风格，对齐 thirdroom defineModule）          | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-001                            |
 * | v2.1.1 | 删除未使用的 AsModuleDef / ModuleStateOf 类型别名                                             | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-003                            |
 * | v2.1.2 | 修订 IEngineModule 文档：对齐 CORR-002 后的 class 优先决策                                     | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-004                            |
 * | v2.2.0 | IEngineModule.dispose 签名变更：dispose(ctx: EngineContext) —— 模块不再缓存 ctx，由 WebEngine 传入 | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-005                            |
 * | v2.3.0 | IEngineModule.create 新增第三参 engineCtx?: EngineContext —— 替代被删除的 Resource 机制，供 create 访问 container 等引擎级共享对象 | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md ADR-004/ADR-002 Task 09-1 |
 * | v2.4.0 | EngineContext 新增 engine + configManager 字段（结构化最小接口，鸭子类型避免与 scene-manager.ts 循环依赖），供 LightModule 主动 register 子模块 + 读取 lighting 子配置（ADR-5/D-9） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.2 / §3.3.7 |
 * | v2.5.0 | ConfigManagerLike 追加 getAudioConfig?；audioModule 鸭子类型收窄入口 | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-1-types-and-config.md |
 * | v2.6.0 | EngineContext 新增 character?: CharacterPositionProvider，供 audioZoneModule 获取玩家坐标 | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone.md |
 * | v2.7.0 | 移除 CharacterPositionProvider 接口与 EngineContext.character 字段：character 不应是 WebEngine 抽象层概念，audio-zone-module 改用 sceneManager 单例直读 characterManager（过渡方案，待 character ECS 化后改 getModule） | EVOL-20260529-001-remove-character-provider TECH: audio/plan/phase-5-audio-zone.md §4 方案 B 回滚 |
 * | v3.0.0 | Breaking 重构：合并 GameContext 进 EngineContext。新增 BaseThreadContext 类型骨架（仅 tick / __modules，作为多线程扩展锚点，不含 sendMessage 等具体多线程字段）；EngineContext 继承之并平铺 world / dt / elapsed；删除 EngineContext.gameContext 字段。IEngineModule.create 第一参由 GameContext 改为 EngineContext（统一签名，对齐 thirdroom 单一 ThreadContext 模式） | REQ: merge-game-context-into-engine-context TECH: thirdroom 对齐 |
 * | v3.1.0 | ConfigManagerLike 追加 getPostProcessingConfig?；postProcessingModule.create 内鸭子类型收窄入口 | REQ: 20260617-postprocessing TECH: postprocessing-pmndrs-integration |
 * /@changelog
 *
 * @author fancylin
 */

import type { EngineWorld, ModuleLike } from './ecs';
import type * as THREE from 'three';

/**
 * 引擎注册门面（结构化最小接口，鸭子类型）
 *
 * 设计目的（v2.4.0 / REQ-20260427-light-ecs-module §3.3.2）：
 * - 大模块（LightModule）需要在 init 中主动 `engine.register(子模块)`，
 *   但 `WebEngine` class 定义在 `web-engine.ts` 中，会与 `types/engine.ts` 形成循环依赖。
 * - 解法：提取 register 单方法的最小接口（鸭子类型），运行时由 `WebEngine` 实例隐式实现。
 * - 不直接 import WebEngine，保持 types 层零业务依赖。
 */
export interface EngineRegistrar {
  /** 串行 await 注册一个模块（执行 create + init + 加入注册表） */
  register<State extends object>(module: IEngineModule<State>): Promise<void>;
}

/**
 * 配置管理器门面（结构化最小接口，鸭子类型）
 *
 * 设计目的（v2.4.0 / REQ-20260427-light-ecs-module §3.3.2）：
 * - LightModule.init 需要按 `lighting.{ambient/sky/directional/cloud}` 字段存在性
 *   决定是否 register 对应子模块。
 * - 不直接 import `ConfigManager` / `LightingConfig`，避免 types 层依赖业务层；
 *   LightModule 内部通过 `(ctx.configManager as ConfigManager).getLightingConfig()` 收窄类型。
 */
export interface ConfigManagerLike {
  /** 返回 SceneConfig.lighting；未加载时由实现方 throw 或返回 undefined */
  getLightingConfig(): unknown;
  /** v2.5 新增：返回 SceneConfig.audio；audioModule.init 内做鸭子类型收窄 */
  getAudioConfig?(): unknown;
  /** v2.8 新增：返回 renderer.postProcessing；postProcessingModule.create 内做鸭子类型收窄 */
  getPostProcessingConfig?(): unknown;
  /** v2.9 新增：返回 gaussianSplatting 配置；postProcessingModule 校验 spark encodeLinear 用 */
  getGaussianSplattingConfig?(): unknown;
}

/**
 * 线程上下文基类（v3.0.0 新增） — 多线程扩展锚点
 *
 * 仅含「跨线程公共」字段：
 * - tick: 主循环帧号
 * - __modules: 模块状态存储
 *
 * 故意不含 sendMessage/messageHandlers/Thread 枚举等具体多线程字段，
 * 仅作为类型骨架，未来引入 Worker 时再按 thirdroom 的 BaseThreadContext 完整模式扩展。
 *
 * 当前实现：
 * - EngineContext extends BaseThreadContext（main 线程）
 * - 未来：可新增 RenderContext extends BaseThreadContext（render Worker 线程）
 *
 * 参照 thirdroom: `src/engine/module/module.common.ts` 的 `BaseThreadContext`。
 */
export interface BaseThreadContext {
  /** 当前主循环帧号（每帧 +1） */
  tick: number;
  /** @internal Module 存储 — key 为 IEngineModule 对象引用 */
  readonly __modules: Map<ModuleLike<unknown>, unknown>;
}

/**
 * Engine（main 线程）上下文 — 单一 ThreadContext，承载引擎门面 + ECS 数据
 *
 * 设计原则（v3.0.0，对齐 thirdroom 单一 ctx 模式）：
 * - 每个线程**只有一个 ctx**：System 与 Module 都接收同一个 EngineContext
 * - 平铺 ECS 数据字段（world/dt/elapsed/tick）：消除「ctx.gameContext.dt」二级访问
 * - 同时持有引擎门面（clock/container/engine/configManager）：保持 main 线程引擎装配能力
 * - 每帧复用同一对象，不每帧 new（性能约束）
 *
 * 与 thirdroom 对照：
 * - thirdroom: `interface GameContext extends BaseThreadContext { dt; elapsed; world; ... }`
 * - 本项目: `interface EngineContext extends BaseThreadContext { dt; elapsed; world; clock; container; ... }`
 *
 * v2.7.0（EVOL-20260529-001）：移除 character 字段。
 * - character 不应进入 WebEngine 抽象层；audio-zone-module 等业务模块如需 character 位置，
 *   通过 sceneManager 单例直读 characterManager（过渡方案，character-manager ECS 化后切 getModule）。
 */
export interface EngineContext extends BaseThreadContext {
  // ===== 引擎门面（main 线程专属） =====
  /** 时钟（用于获取 deltaTime） */
  clock: THREE.Clock;
  /** DOM 容器元素 */
  container: HTMLElement;
  /** 引擎注册门面（v2.4 新增，供大模块在 init 中主动 register 子模块） */
  engine: EngineRegistrar;
  /** 配置管理器门面（v2.4 新增，供大模块按配置子字段存在性决策） */
  configManager: ConfigManagerLike;

  // ===== ECS 数据（v3.0.0 由 GameContext 平铺合入） =====
  /** bitECS 世界 — 所有 ECS 模块共享（ADR-005） */
  readonly world: EngineWorld;
  /** 帧间隔时间（秒） */
  dt: number;
  /** 总运行时间（秒） */
  elapsed: number;

  // tick 与 __modules 由 BaseThreadContext 继承
}

/**
 * Module 加载器（为未来多线程扩展预留的占位接口）
 *
 * v2.1 说明：
 * - 当前 viewer-sdk 是单线程，ModuleLoader 仅作为 create() 的占位参数，无实际方法
 * - 未来若引入 Worker，可按 thirdroom 的 ModuleLoader 模式扩展 sendMessage/waitForMessage
 *
 * 参照 thirdroom: `src/engine/module/module.common.ts` 的 `ModuleLoader` 接口
 */
export interface ModuleLoader {
  /**
   * 预留：跨线程发送消息（当前单线程下永远不会被调用）
   */
  sendMessage?<Data>(channel: string, key: string, data: Data): void;
  /**
   * 预留：跨线程等待消息
   */
  waitForMessage?<Data>(channel: string, key: string): Promise<Data>;
}

/**
 * WebEngine 模块接口（v3.0 — 单一 EngineContext）
 *
 * 设计原则：
 * - 推荐 class 实现：`class XxxModule implements IEngineModule<XxxState> { ... }`
 *   持有运行时引用的模块（Renderer/Camera/Controls 等）借助 class 字段封装更直观
 *   也支持对象字面量声明（无运行时引用的轻量模块），class 与对象字面量在 register() 中等价处理
 * - 无内部 state 的模块（如 Adapter）可省略 create/init，只实现 name/priority/update/dispose
 * - 有内部状态的模块通过 create() 返回 ModuleState
 *   状态存储在 EngineContext.__modules 中（以 module 对象引用为 key），
 *   class 内部通过 `getModule<State>(ctx, this)` 访问
 *
 * v3.0.0：create / init / update / dispose 全部接收 EngineContext（合并 GameContext 后）。
 *
 * @typeParam ModuleState 模块状态对象类型（无状态模块使用默认 `object`）
 *
 * 与 thirdroom 对照（接口形状借鉴）：
 * - thirdroom `Module<ThreadContext, ModuleState>` 的 `create(ctx, loader)` → 本接口 `create(ctx, loader)`
 * - thirdroom `Module.init(ctx)` → 本接口 `init(ctx)`（可返回 cleanup 函数或 Promise）
 */
export interface IEngineModule<ModuleState extends object = object> extends ModuleLike<ModuleState> {
  /** 模块唯一标识（用于 register/unregister/getModule） */
  readonly name: string;

  /**
   * 模块优先级（数字越小越先执行 update）
   * 参考值：viewport=1, physics=10, character=20, npc=30, gaussianSplatting=40, orbitControl=50, cloud=81, debug=90, renderer=999
   */
  readonly priority: number;

  /**
   * 创建模块状态（可选）
   *
   * 在 WebEngine.register() 时被调用，返回值会被存入 EngineContext.__modules（以本 Module 对象引用为 key）。
   * 后续 update/dispose 中可通过 `getModule(ctx, thisModule)` 访问此 state。
   *
   * v3.0.0：第一参由 GameContext 合并为 EngineContext（同时承载 ECS 数据 + 引擎门面）。
   * 第二参 loader 保留作为跨线程扩展占位；旧的 engineCtx 第三参已废弃（与 ctx 重复）。
   *
   * @param ctx EngineContext — 单一上下文（含 world/tick/elapsed/dt + container/clock/engine/configManager）
   * @param loader ModuleLoader — 预留给跨线程消息（单线程下不会被触发）
   * @returns 本模块的状态对象（同步或异步）
   */
  create?:
    | ((ctx: EngineContext, loader: ModuleLoader) => ModuleState)
    | ((ctx: EngineContext, loader: ModuleLoader) => Promise<ModuleState>);

  /**
   * 初始化模块（可选）
   *
   * 在所有模块的 create() 都完成后调用。用于执行依赖其他模块 state 的初始化工作
   * （例如：ViewportModule.init 内创建 OrbitControls，需要 RendererModule 已提供 renderer.domElement）。
   *
   * 可返回一个 cleanup 函数用于 dispose 时执行（对齐 thirdroom 语义）。
   *
   * @param ctx EngineContext — 提供 world/dt/elapsed/tick + container/clock/engine/configManager
   * @returns void | cleanup 函数 | Promise<void> | Promise<cleanup>
   */
  init?: (ctx: EngineContext) => void | (() => void) | Promise<void> | Promise<() => void>;

  /**
   * 每帧更新，由 WebEngine.loop() 统一调用
   * @param deltaTime 距上一帧的时间差（秒）
   * @param context EngineContext — 提供基础设施引用 + ECS 数据
   */
  update(deltaTime: number, context: EngineContext): void;

  /**
   * 模块销毁，释放资源。由 WebEngine.dispose() / unregister() 按逆序调用。
   *
   * v2.2 变更：签名增加 `ctx: EngineContext` 参数。
   * 模块不再自行缓存 ctx，所有 ctx 由 WebEngine 在调用时传入，
   * 使模块定义更接近纯函数风格（参考 thirdroom 的 init cleanup 签名）。
   *
   * @param ctx EngineContext — 提供 world，用于清理 World Resource 和 __modules state
   */
  dispose(ctx: EngineContext): void;
}
