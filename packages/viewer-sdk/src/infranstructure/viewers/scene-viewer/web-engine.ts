import * as THREE from 'three';
import { IEngineModule, EngineContext, ModuleLoader, ConfigManagerLike } from './types/engine';
import { EngineWorld, createEngineWorld, getModule } from './types/ecs';
import { viewportModule } from './viewport';
import { rendererModule, type RendererModuleState } from './renderer';

/**
 * @changelog
 * | 版本   | 变更说明                                                                                                            | 关联                                                                |
 * | v1.0.0 | 从 scene-manager.ts (WebEngine) 抽离独立的 ECS 引擎容器：仅保留模块注册/初始化/loop/dispose                          | REQ: 20260428-WebEngine-SceneManager 拆分                            |
 * | v1.1.0 | EngineContext 注入 character provider（setCharacterProvider），供 AudioZone 按帧读取玩家位置                          | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone.md |
 * | v1.2.0 | 移除 character provider 注入通道：删除 _characterProvider 字段、构造参数 characterProvider、setCharacterProvider 方法、buildEngineContext 中 character 字段（character 不应进入 WebEngine 抽象层） | EVOL-20260529-001-remove-character-provider TECH: audio/plan/phase-5-audio-zone.md §4 方案 B 回滚 |
 * | v2.0.0 | Breaking 重构：合并 GameContext 进 EngineContext。删除 _gameContext 字段、createGameContext 调用、ctx getter；改持有单一 _engineContext（每帧复用，ECS 字段平铺）；animate() 主循环直接更新 dt / elapsed / tick（不再依赖 ViewportModule.update 的副作用）；保留 ctx getter 作为 EngineContext 出口（替代旧 ctx/gameContext 双 getter） | REQ: merge-game-context-into-engine-context |
 * /@changelog
 *
 * @author fancylin
 */

/**
 * WebEngine — ECS 模块化引擎容器
 *
 * 设计目的：
 * - 承载所有「已 ECS 化」模块（renderer/viewport/light 等）的注册、初始化、每帧 update、dispose 生命周期
 * - 持有 bitECS World、EngineContext、Clock 等公共基础设施
 * - 提供 `register`/`use`/`launch`/`unregister`/`start`/`pause`/`dispose` 等 API
 *
 * 与 SceneManager 的关系（迁移期）：
 * - SceneManager 持有一个 WebEngine 实例，把 ECS 化模块的能力委托给它
 * - 尚未 ECS 化的旧模块（physics / character / npc / debug / gaussian-splatting 等）
 *   仍由 SceneManager 直接 new 并在其自身 animate 中 update
 * - 后续迁移：当某个旧模块改造成 IEngineModule 后，由 SceneManager 通过
 *   `webEngine.register(xxxModule)` 注入，最终 SceneManager 内的硬编码 update 逐项删除
 *
 * 主循环：
 * - WebEngine 自身仅提供 `animate(dt)` 用于驱动已注册 ECS 模块的 update
 * - 真正的 requestAnimationFrame 循环目前仍由 SceneManager 持有（避免一次切走全部循环造成回归）
 *   后续可平滑迁移到 WebEngine.start/pause 上
 *
 * v2.0.0（GameContext 合并）：
 * - 不再持有独立的 GameContext，改为持有单一 EngineContext（含 world/dt/elapsed/tick/__modules + 引擎门面）
 * - animate(dt) 主循环负责更新 dt / elapsed / tick（旧版由 ViewportModule.update 副作用更新）
 */
export class WebEngine {
  /** bitECS World — 所有 ECS 模块共享的世界实例 */
  private readonly _world: EngineWorld;

  /**
   * 单一 EngineContext —— 每帧复用同一对象，主循环原地更新 dt/elapsed/tick。
   *
   * v2.0.0（GameContext 合并）：替代原有的 _gameContext + 每次 buildEngineContext() 新建对象的双轨制。
   * 字段引用稳定（world/__modules/clock/container/engine/configManager 全程不变），
   * 每帧仅 dt/elapsed/tick 三个标量字段被原地修改。
   */
  private readonly _engineContext: EngineContext;

  /** 时钟 */
  private readonly _clock: THREE.Clock;

  /** DOM 容器 */
  private readonly _container: HTMLElement;

  /** 配置管理器（鸭子接口，避免循环依赖；SceneManager 注入真实实例） */
  private _configManager: ConfigManagerLike;

  // ========== 模块注册机制 ==========
  /** 已注册模块表 (name → module) */
  private moduleRegistry: Map<string, IEngineModule<object>> = new Map();
  /** 按 priority 排序的模块列表（注册/注销时重建） */
  private sortedModules: IEngineModule<object>[] = [];
  /** init() 返回的 cleanup 函数表（模块名 → cleanup） */
  private moduleCleanups: Map<string, () => void> = new Map();

  // ========== 链式声明 API ==========
  /** `use()` 积攒的待注册模块 */
  private _pendingModules: IEngineModule<object>[] = [];
  /** `launch()` 已执行标志 */
  private _launched = false;

  // ========== 主循环（可选） ==========
  private _animationId = 0;
  private _isRunning = false;
  /** 每帧用户回调（SceneManager 复用；保留用于将来从 SceneManager.animate 切到 WebEngine.start） */
  private _onTickCallbacks: Array<(deltaTime: number) => void> = [];

  constructor(options: { container: HTMLElement; configManager: ConfigManagerLike; clock?: THREE.Clock }) {
    this._container = options.container;
    this._configManager = options.configManager;
    this._clock = options.clock ?? new THREE.Clock();
    this._world = createEngineWorld();

    // 构造单一 EngineContext —— 引擎门面字段一次性绑定，ECS 字段从零初始化
    this._engineContext = {
      // 引擎门面
      clock: this._clock,
      container: this._container,
      engine: this,
      configManager: this._configManager,
      // ECS 数据（从 BaseThreadContext 继承的 tick / __modules + 平铺的 world / dt / elapsed）
      world: this._world,
      dt: 0,
      elapsed: 0,
      tick: 0,
      __modules: new Map(),
    };
  }

  // ========== 公共 getter ==========

  public get world(): EngineWorld {
    return this._world;
  }

  /**
   * EngineContext —— 供外部（DebugPanel / SceneManager 等）调用 ECS 模块 API 的统一上下文。
   *
   * v2.0.0：合并 GameContext 后，本字段同时承载 ECS 数据（world/dt/elapsed/tick/__modules）
   * 与引擎门面（clock/container/engine/configManager），是消费者访问引擎内部状态的唯一入口。
   *
   * ⚠️ 仅在 launch() 完成后调用模块 API 有效（此时 __modules 已填充所有模块 state）。
   */
  public get ctx(): EngineContext {
    return this._engineContext;
  }

  public get clock(): THREE.Clock {
    return this._clock;
  }

  public get container(): HTMLElement {
    return this._container;
  }

  public get configManager(): ConfigManagerLike {
    return this._configManager;
  }

  /** 允许后期注入更完整的 ConfigManager（兼容 SceneManager 构造期不持有 configManager 的情况） */
  public setConfigManager(cm: ConfigManagerLike): void {
    this._configManager = cm;
    this._engineContext.configManager = cm;
  }

  public get isRunning(): boolean {
    return this._isRunning;
  }

  // ========== 链式声明 API ==========

  /**
   * 链式声明一个模块，待 `launch()` 时按调用顺序集中 register。
   *
   * @example
   *   await webEngine.use(rendererModule).use(viewportModule).use(lightModule).launch();
   */
  public use(module: IEngineModule<object>): this {
    if (this._launched) {
      throw new Error('[WebEngine] use() called after launch(); 请在 launch() 之前完成所有 use() 声明');
    }
    this._pendingModules.push(module);
    return this;
  }

  /**
   * 集中执行 — 串行 await 注册所有 `use()` 声明的 pending 模块。
   *
   * 注意：launch 不会启动主循环；调用方需显式 `start()`（或在 SceneManager.animate 内驱动）。
   */
  public async launch(): Promise<void> {
    if (this._launched) {
      throw new Error('[WebEngine] launch() called twice');
    }
    this._launched = true;

    for (const mod of this._pendingModules) {
      await this.register(mod);
    }
  }

  // ========== 模块管理 API ==========

  /**
   * 动态注册一个模块到引擎（async）
   *
   * 流程：
   * 1. 若 module.create 存在 → `await module.create(ctx, loader)` 得到 state → 存入 ctx.__modules
   * 2. 若 module.init 存在 → `await module.init(ctx)`，保存返回的 cleanup 函数
   * 3. 加入注册表 + 重新排序
   *
   * v2.0.0：create / init 全部接收单一 EngineContext（合并 GameContext 后）。
   */
  public async register<State extends object>(module: IEngineModule<State>): Promise<void> {
    if (this.moduleRegistry.has(module.name)) {
      console.warn(`[WebEngine] 模块 "${module.name}" 已注册，将覆盖`);
      this.unregister(module.name);
    }

    // 1. create → state 存入 ctx.__modules
    if (typeof module.create === 'function') {
      const loader: ModuleLoader = {};
      const state = await module.create(this._engineContext, loader);
      this._engineContext.__modules.set(module as unknown as { readonly name: string }, state);
    }

    // 2. init → 依赖其他模块 state 的二次初始化（可返回 cleanup）
    if (typeof module.init === 'function') {
      const cleanup = await module.init(this._engineContext);
      if (typeof cleanup === 'function') {
        this.moduleCleanups.set(module.name, cleanup);
      }
    }

    // 3. 加入注册表
    this.moduleRegistry.set(module.name, module);
    this.rebuildSortedModules();
    console.log(`[WebEngine] 模块已注册: ${module.name} (priority: ${module.priority})`);
  }

  /** 批量注册多个模块（串行 await，等价于依次 await register） */
  public async registerAll(modules: IEngineModule<object>[]): Promise<void> {
    for (const mod of modules) {
      await this.register(mod);
    }
  }

  /**
   * 注销一个已注册的模块
   * 执行 init() 返回的 cleanup + module.dispose()
   */
  public unregister(moduleName: string): boolean {
    const module = this.moduleRegistry.get(moduleName);
    if (!module) {
      console.warn(`[WebEngine] 模块 "${moduleName}" 未注册，跳过`);
      return false;
    }

    // 1. 先执行 init 返回的 cleanup
    const cleanup = this.moduleCleanups.get(moduleName);
    if (cleanup) {
      try {
        cleanup();
      } catch (e) {
        console.warn(`[WebEngine] 模块 ${moduleName} init-cleanup 异常:`, e);
      }
      this.moduleCleanups.delete(moduleName);
    }

    // 2. 执行 module.dispose(ctx)
    try {
      module.dispose(this._engineContext);
    } catch (e) {
      console.warn(`[WebEngine] 模块 ${moduleName} dispose 异常:`, e);
    }

    this.moduleRegistry.delete(moduleName);
    this.rebuildSortedModules();
    console.log(`[WebEngine] 模块已注销: ${moduleName}`);
    return true;
  }

  /** 获取已注册的模块（按 name） */
  public getRegisteredModule<T extends IEngineModule<object>>(name: string): T | null {
    return (this.moduleRegistry.get(name) as T) ?? null;
  }

  /** 获取所有已注册模块名称 */
  public getModuleNames(): string[] {
    return Array.from(this.moduleRegistry.keys());
  }

  // ========== 主循环 ==========

  /**
   * 驱动所有已注册 ECS 模块的 update（按 priority 排序）
   *
   * 当前由 SceneManager.animate 显式调用此方法，复用 SceneManager 的 RAF 循环。
   * 后续迁移完成后，可改由 WebEngine.start() 内部 RAF 循环直接驱动。
   *
   * v2.0.0（GameContext 合并）：本方法负责原地更新 ctx 的 dt / elapsed / tick。
   * 旧版本由 ViewportModule.update 副作用更新，现已上移到引擎主循环（与 thirdroom MainThread 风格一致）。
   */
  public animate(deltaTime: number): void {
    // 主循环原地更新时间字段（每帧复用 _engineContext，不新建对象）
    this._engineContext.dt = deltaTime;
    this._engineContext.elapsed += deltaTime;
    this._engineContext.tick += 1;

    if (this.sortedModules.length === 0) return;
    for (const mod of this.sortedModules) {
      mod.update(deltaTime, this._engineContext);
    }
  }

  /** 注册每帧回调（用于 SceneManager 把自身 update 切入到 WebEngine.start 循环） */
  public onTick(cb: (deltaTime: number) => void): () => void {
    this._onTickCallbacks.push(cb);
    return () => {
      const idx = this._onTickCallbacks.indexOf(cb);
      if (idx >= 0) this._onTickCallbacks.splice(idx, 1);
    };
  }

  /**
   * 启动 WebEngine 自身的 RAF 主循环。
   *
   * 默认 SceneManager 持有循环驱动，外部一般无需调用 start。
   * 仅当 SceneManager 完全废弃后，由 ViewerSDK 直接调用 start 接管循环。
   */
  public start(): void {
    if (this._isRunning) return;
    this._isRunning = true;
    const loop = () => {
      if (!this._isRunning) return;
      this._animationId = requestAnimationFrame(loop);
      const dt = this._clock.getDelta();
      this.animate(dt);
      for (const cb of this._onTickCallbacks) cb(dt);
    };
    this._animationId = requestAnimationFrame(loop);
  }

  /** 暂停 WebEngine 自身的 RAF 循环 */
  public pause(): void {
    this._isRunning = false;
    if (this._animationId) {
      cancelAnimationFrame(this._animationId);
      this._animationId = 0;
    }
  }

  /**
   * 销毁所有已注册模块（按逆序），停止主循环
   *
   * 注意：仅清理 ECS 模块；旧 Manager 由 SceneManager 自行 dispose。
   */
  public dispose(): void {
    this.pause();

    const reversedNames = [...this.sortedModules].reverse().map((m) => m.name);
    for (const name of reversedNames) {
      this.unregister(name);
    }
    this.moduleRegistry.clear();
    this.sortedModules = [];
    this.moduleCleanups.clear();
    this._onTickCallbacks = [];
  }

  /**
   * 处理窗口 resize（语法糖，等价于 viewportModule.handleResize）
   */
  public handleResize(): void {
    const { renderer } = getModule<RendererModuleState>(this._engineContext, rendererModule);
    viewportModule.handleResize(this._engineContext, this._container, renderer);
  }

  // ========== 内部辅助 ==========

  private rebuildSortedModules(): void {
    this.sortedModules = Array.from(this.moduleRegistry.values()).sort((a, b) => a.priority - b.priority);
  }
}
