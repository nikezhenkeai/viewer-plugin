import * as THREE from 'three';
import {
  SceneManager,
  WebEngine,
  ConfigManager,
  OrbitControlManager,
  ToastManager,
  FullscreenManager,
  EventManager,
  DebugManager,
  NPCManager,
  CharacterManager,
  PhysicsWorldManager,
  rendererModule,
  cameraModule,
  viewportModule,
  postProcessingModule,
} from '../infranstructure/viewers/scene-viewer';
import type { IEngineModule } from '../infranstructure/viewers/scene-viewer';
import {
  DEFAULT_SCENE_CONFIG,
  LocalModelConfig,
  TARGET_CHARACTER_HEIGHT,
  CLIFF_DETECTION_CONFIG,
  NPC_CLIFF_DETECTION_CONFIG,
} from '../infranstructure/viewers/scene-viewer/constant/character';
import { CharacterModelInfo, ModelAnimationConfig, DialogType, NPCMovementPattern, ViewerMode } from '../types';
import { thirdPartyController } from '../thirdparty/thirdparty-controller';
import { reportError } from '../utils/report-error';

export { GLBViewer } from './glb-viewer';
export type { GLBViewerOptions, AnimationItem } from './glb-viewer';

/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                      | 关联                                                                                  |
 * | v1.1.0 | B7（light-ecs 模块化 Phase 10）：initManagers 入口调用改为 `use(lightModule).launch()` 链式 API（ADR-5/D-9），替代原 bootstrap | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.7 / task-breakdown.md B7 |
 * | v1.2.0 | ECS 模块注册策略调整：renderer/viewport 为必装；lightModule 等改为可选，由调用方通过 `init({ extraModules: [lightModule] })` 传入 | YAGNI / 可插拔架构                                                                    |
 * | v1.3.0 | 后处理自动注入：initManagers 在 launch 前按 configManager.getPostProcessingConfig() 存在性自动 use(postProcessingModule)，配置缺失则零开销 | REQ: 20260617-postprocessing TECH: postprocessing-pmndrs-integration |
 * /@changelog
 *
 * @author fancylin
 */

/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                      | 关联                                                                                  |
 * | v1.1.0 | B7（light-ecs 模块化 Phase 10）：initManagers 入口调用改为 `use(lightModule).launch()` 链式 API（ADR-5/D-9），替代原 bootstrap | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.7 / task-breakdown.md B7 |
 * | v1.2.0 | ECS 模块注册策略调整：renderer/viewport 为必装；lightModule 等改为可选，由调用方通过 `init({ extraModules: [lightModule] })` 传入 | YAGNI / 可插拔架构                                                                    |
 * /@changelog
 *
 * @author fancylin
 */

/**
 * 状态变化监听器类型
 */
export type StateChangeListener<T> = (newValue: T, oldValue: T) => void;

/**
 * ViewerPlugin 初始化配置
 */
export interface ViewerPluginConfig {
  /** 渲染容器 DOM 元素 */
  container: HTMLElement;
  interactionRef: DialogType;
  /** 场景配置 URL */
  sceneUrl?: string;
  /** 角色信息 */
  characterInfo?: CharacterModelInfo;
  /** 默认操作模式 */
  defaultOperationMode?: 'auto' | 'single' | 'dual';
  /** 是否启用悬崖检测 */
  enableCliffDetection?: boolean;
  /** 悬崖检测模式: block-停止, slide-滑动, slow-减速 */
  cliffDetectionMode?: 'block' | 'slide' | 'slow';
  /** 悬崖检测配置 */
  cliffDetectionConfig?: {
    enabled?: boolean;
    checkDistance?: number;
    maxFallDistance?: number;
    safetyMargin?: number;
  };
  /** UI 状态同步回调 */
  onUIStateChange?: (state: ViewerPluginUIState) => void;
  /** Toast 消息回调 */
  onToast?: (message: string) => void;
  /** 是否启用高斯泼溅自动加载（根据用户位置自动加载/卸载模块），默认 true */
  gaussianAutoLoad?: boolean;
  /**
   * 额外注册到 WebEngine 的可选 ECS 模块（按数组顺序 use()）
   *
   * - 默认必装模块：rendererModule、viewportModule（由 SDK 内部固定 use）
   * - lightModule 不再默认注册；如需启用天空/太阳/HDRI/环境光等，调用方显式传入：
   *   `{ extraModules: [lightModule] }`
   * - 调用方可在此追加自研 IEngineModule，如自定义后处理、调试模块等
   */
  extraModules?: IEngineModule<object>[];
  /** 运行模式：viewer=浏览模式（默认），creative=创造模式 */
  mode?: ViewerMode;
  /** 是否隐藏调试 UI（FPS 统计面板），默认 false */
  hideDebugViewer?: boolean;
  /**
   * 第三方 meta.json URL
   *
   * 指向一个 JSON 文件，其字段会与原场景 meta.json 进行深度合并。
   * 常用于动态注入 third-party / interactionZones 等配置。
   *
   * 优先级：显式配置 > URL 参数 (?third-party=...)
   */
  thirdPartyUrl?: string;
}

/**
 * ViewerPlugin UI 状态
 */
export interface ViewerPluginUIState {
  isOrbitControlActive: boolean;
  isOrbitControlManuallyActivated: boolean;
  isFullscreen: boolean;
  showToast: boolean;
  toastMessage: string;
  currentModelId: string;
  selectedModelId: string;
  isJumping: boolean;
  /** 场景是否加载完成 */
  isSceneReady: boolean;
}

/**
 * 从 URL 参数解析角色信息
 */
export interface URLCharacterParams {
  sceneUrl: string;
  avatarUrl: string;
  height: string;
  aniList: Array<{
    name: string;
    url: string;
    animationIdxs: number[];
  }>;
  modelTexture: Array<{
    name: string;
    url: string;
  }>;
  /** 预设角色 ID，对应 LocalModelConfig 中的角色配置 */
  characterId: string;
  /** 第三方 meta.json URL（用于与原场景配置合并） */
  thirdPartyUrl?: string;
}

/**
 * ViewerPlugin - 3D 场景查看器插件
 * 封装了场景管理、角色控制、事件处理等核心功能
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>ViewerPluginConfig 新增 mode 字段（viewer/creative），初始化时传递到 SceneManager</td>
 *     <td>REQ: 20260422-创造模式<br/>TECH: 04_design_tech-design.md §3.2.1</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
export class ViewerSDK {
  // 管理器实例
  private webEngine: WebEngine | null = null;
  private sceneManager: SceneManager | null = null;
  private orbitControlManager: OrbitControlManager | null = null;
  private toastManager: ToastManager | null = null;
  private fullscreenManager: FullscreenManager | null = null;
  private eventManager: EventManager | null = null;
  private debugManager: DebugManager | null = null;
  private npcManager: NPCManager | null = null;

  // 配置
  private config: ViewerPluginConfig | null = null;
  private container: HTMLElement | null = null;

  // 状态（纯 JavaScript 实现，与 Vue 解耦）
  private internalCurrentOperationMode: 'auto' | 'single' | 'dual' = 'dual';
  private internalCameraSensitivity = 0.003;
  private internalUIState: ViewerPluginUIState = {
    isOrbitControlActive: false,
    isOrbitControlManuallyActivated: false,
    isFullscreen: false,
    showToast: false,
    toastMessage: '',
    currentModelId: LocalModelConfig.default,
    selectedModelId: LocalModelConfig.default,
    isJumping: false,
    isSceneReady: false,
  };

  // 状态变化监听器
  private uiStateListeners: Set<StateChangeListener<ViewerPluginUIState>> = new Set();
  private operationModeListeners: Set<StateChangeListener<'auto' | 'single' | 'dual'>> = new Set();
  private cameraSensitivityListeners: Set<StateChangeListener<number>> = new Set();

  // 常量消息
  private readonly singleControlMessage = '单指控制视角';
  private readonly doubleControlMessage = '双指控制视角';

  // 回调函数
  private onUIStateChangeCallback?: (state: ViewerPluginUIState) => void;
  private onToastCallback?: (message: string) => void;

  // 外部组件引用回调（用于 VirtualJoystick 等）
  private onKeyboardEdgeArcCallback?: (direction: 'left' | 'right', fadeOut: boolean) => void;
  private onEdgeArcFadeOutCallback?: () => void;
  /**
   * 从当前 URL 解析角色参数
   *
   * 兼容以下几种路由形式，均可正确提取 query：
   *  1. 普通 pathname 路由：https://xxx/viewer2?sceneUrl=...&thirdParty=...
   *  2. hash 路由：https://xxx/#/viewer2?sceneUrl=...&thirdParty=...
   *  3. hash + search 混合：https://xxx/?a=1#/viewer2?sceneUrl=...
   *
   * @param hashPath 可选，兼容旧调用；已不再依赖此参数解析
   */
  public parseURLParams(hashPath?: string): URLCharacterParams {
    // 通用提取 query string：优先取 location.search，若为空再从 hash 中提取 '?' 后面的部分
    const extractQuery = (): string => {
      const search = window.location.search || '';
      if (search) {
        return search.startsWith('?') ? search.slice(1) : search;
      }
      const hash = window.location.hash || '';
      const qIndex = hash.indexOf('?');
      if (qIndex >= 0) {
        return hash.slice(qIndex + 1);
      }
      return '';
    };

    // 合并 search 与 hash 中的 query，保证任意一处携带参数都能读到
    const searchQuery = (window.location.search || '').replace(/^\?/, '');
    const hashQ = window.location.hash.indexOf('?');
    const hashQuery = hashQ >= 0 ? window.location.hash.slice(hashQ + 1) : '';
    const merged = [searchQuery, hashQuery].filter(Boolean).join('&') || extractQuery();
    // hashPath 参数保留仅为向后兼容，不再参与解析
    void hashPath;
    const params = new URLSearchParams(merged);

    const sceneUrl = params.get('sceneUrl') || '';
    const avatarUrl = params.get('avatarUrl') || '';
    const height = params.get('height') || '';
    const characterId = params.get('characterId') || '';
    const aniListStr = params.get('aniList');
    const aniList = aniListStr ? JSON.parse(aniListStr) : [];
    const modelTextureStr = params.get('modelTexture');
    const modelTexture = modelTextureStr ? JSON.parse(modelTextureStr) : [];
    // URL 参数统一使用驼峰命名
    const thirdPartyUrl = params.get('thirdParty') || params.get('third-party') || undefined;

    return {
      sceneUrl,
      avatarUrl,
      height,
      aniList,
      modelTexture,
      characterId,
      thirdPartyUrl,
    };
  }

  /**
   * 从 URL 参数构建角色信息
   * @param params URL 参数
   */
  public buildCharacterInfoFromURLParams(params: URLCharacterParams): CharacterModelInfo | undefined {
    // 优先使用 characterId 从预设角色列表中查找
    if (params.characterId) {
      const presetCharacter = LocalModelConfig.models.find((model) => model.id === params.characterId);
      if (presetCharacter) {
        console.log(`🎭 使用预设角色: ${presetCharacter.name} (ID: ${params.characterId})`);
        // 更新默认角色为选中的角色
        this.internalUIState.currentModelId = params.characterId;
        this.internalUIState.selectedModelId = params.characterId;
        return presetCharacter;
      }
      console.warn(`⚠️ 未找到预设角色 ID: ${params.characterId}，将尝试使用 avatarUrl`);
    }

    if (!params.avatarUrl) {
      return undefined;
    }

    const modelAnimationConfig: ModelAnimationConfig = {
      isFromQuery: true,
      animations: {
        Idle: { url: '', animationIdx: 0 },
        Walking: { url: '', animationIdx: 0 },
        Running: { url: '', animationIdx: 0 },
        Falling: { url: '', animationIdx: 0 },
        Jumping: { url: '', animationIdx: 0 },
      },
    };

    // 解析动画列表
    for (const ani of params.aniList) {
      switch (ani.name) {
        case 'idle':
          modelAnimationConfig.animations.Idle = {
            url: ani.url,
            animationIdx: ani.animationIdxs[0] || 0,
          };
          break;
        case 'running':
        case 'run':
        case '跑步':
          modelAnimationConfig.animations.Running = {
            url: ani.url,
            animationIdx: ani.animationIdxs[0] || 0,
          };
          break;
        case 'walking':
        case 'walk':
        case '走路':
          modelAnimationConfig.animations.Walking = {
            url: ani.url,
            animationIdx: ani.animationIdxs[0] || 0,
          };
          break;
        case 'Falling':
          modelAnimationConfig.animations.Falling = {
            url: ani.url,
            animationIdx: ani.animationIdxs[0] || 0,
          };
          break;
        case 'jump':
        case 'jumping':
        case '跳跃':
          modelAnimationConfig.animations.Jumping = {
            url: ani.url,
            animationIdx: ani.animationIdxs[0] || 0,
          };
          break;
        default:
          break;
      }
    }

    // 没有 Falling 动画，使用走路动画
    const fallingAnim = modelAnimationConfig.animations.Falling;
    const walkingAnim = modelAnimationConfig.animations.Walking;
    if (typeof fallingAnim === 'object' && !fallingAnim.url) {
      modelAnimationConfig.animations.Falling = walkingAnim;
    }
    // 没有跑步动画，使用走路动画
    const runningAnim = modelAnimationConfig.animations.Running;
    if (typeof runningAnim === 'object' && !runningAnim.url) {
      modelAnimationConfig.animations.Running = walkingAnim;
    }

    const characterInfo: CharacterModelInfo = {
      id: 'url_character',
      name: 'URL Character',
      describe: '从 URL 参数加载的角色',
      imagePath: '',
      modelFilePath: params.avatarUrl,
      transform: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
      },
      modelTexture: params.modelTexture,
      anim: modelAnimationConfig,
      targetHeight: params.height ? Number(params.height) / 100 : TARGET_CHARACTER_HEIGHT,
    };

    return characterInfo;
  }

  /**
   * 初始化 ViewerPlugin
   * @param config 配置项
   */
  public async init(config: ViewerPluginConfig): Promise<void> {
    this.config = config;
    this.container = config.container;
    this.onUIStateChangeCallback = config.onUIStateChange;
    this.onToastCallback = config.onToast;

    if (!this.container) {
      throw new Error('ViewerPlugin: container 不能为空');
    }

    // 设置默认操作模式
    this.internalCurrentOperationMode = config.defaultOperationMode || 'dual';

    // 初始化所有管理器
    const urlParams = this.parseURLParams();
    await this.initManagers(
      config.sceneUrl || urlParams.sceneUrl || DEFAULT_SCENE_CONFIG,
      config.characterInfo,
      config.gaussianAutoLoad,
      config.extraModules,
      config.thirdPartyUrl || urlParams.thirdPartyUrl,
    );

    // 启用悬崖检测（如果配置了）
    if (config.enableCliffDetection !== false) {
      this.enableCliffDetection(config);
    }

    // 应用默认操作模式
    setTimeout(() => {
      this.setOperationMode(this.internalCurrentOperationMode, false);
    }, 100);

    console.log('✅ ViewerPlugin 初始化完成2');
  }

  /**
   * 设置操作模式
   */
  public setOperationMode(mode: 'auto' | 'single' | 'dual', showToat = true): void {
    console.log(`操作模式切换为: ${mode}`);

    if (!this.orbitControlManager) return;

    const oldMode = this.internalCurrentOperationMode;
    this.internalCurrentOperationMode = mode;
    this.notifyOperationModeListeners(mode, oldMode);

    switch (mode) {
      case 'auto':
        console.log('切换到自动模式');
        break;
      case 'single':
        if (this.internalUIState.isOrbitControlActive) {
          this.orbitControlManager.deactivate();
        }
        console.log('切换到单手模式');
        if (showToat) this.showToast('已切换到单手操作模式');
        break;
      case 'dual':
        if (!this.internalUIState.isOrbitControlActive) {
          this.orbitControlManager.activate(true);
        }
        console.log('切换到双手模式');
        if (showToat) this.showToast('已切换到双手操作模式');
        break;
    }

    this.syncUIState();
  }

  /**
   * 切换全屏
   */
  public async toggleFullscreen(): Promise<void> {
    try {
      await this.fullscreenManager?.toggle();
    } catch (error) {
      console.error('toggleFullscreen error', error);
      this.showToast('全屏功能不可用');
    }
  }

  /**
   * 设置跳跃状态
   */
  public setJumpPressed(pressed: boolean): void {
    this.internalUIState.isJumping = pressed;
    this.sceneManager?.setJumpPressed(pressed);
    console.log(`🦘 跳跃状态: ${pressed ? '按下' : '释放'}`);
  }

  /**
   * 设置自动环绕
   */
  public setAutoRotate(enabled: boolean): void {
    this.orbitControlManager?.setAutoRotate(enabled);
    console.log(`⭕ 自动环绕: ${enabled ? '开启' : '关闭'}`);
  }

  /**
   * 更新摇杆输入
   */
  public updateJoystick(data: { x: number; y: number; distance: number; edgeRatio?: number }): void {
    this.eventManager?.updateJoystickInput(data);
    const joystickData = {
      x: data.x,
      y: data.y,
      distance: data.distance,
      edgeRatio: data.edgeRatio || 0,
    };
    this.sceneManager?.updateJoystick(joystickData);
  }

  /**
   * 更新触摸增量
   */
  public updateTouchDelta(delta: { x: number; y: number }): void {
    this.eventManager?.updateTouchDelta(delta);
    this.sceneManager?.updateTouchDelta(delta);
  }

  /**
   * 更新摄像机旋转
   */
  public updateCameraRotation(rotation: number): void {
    this.eventManager?.updateCameraRotation(rotation);
  }

  /**
   * 更新摄像机旋转速度
   */
  public updateCameraRotationSpeed(speed: number): void {
    this.sceneManager?.updateCameraRotationSpeed(speed);
    const oldValue = this.internalCameraSensitivity;
    this.internalCameraSensitivity = speed;
    this.notifyCameraSensitivityListeners(speed, oldValue);
  }

  /**
   * 切换奔跑状态
   */
  public toggleRun(isRunning: boolean): void {
    this.eventManager?.toggleJoystickRun(isRunning);
    this.sceneManager?.toggleRun(isRunning);
  }

  /**
   * 切换角色模型
   */
  public async switchCharacterModel(modelId: string): Promise<void> {
    await this.sceneManager?.switchCharacterModel(modelId);
    this.debugManager?.refreshCharacterControllerVisualization();
    this.internalUIState.currentModelId = modelId;
    this.internalUIState.selectedModelId = modelId;
    this.syncUIState();
  }

  /**
   * 重置物理世界
   */
  public resetPhysics(): void {
    const physicsManager = this.sceneManager?.getPhysicsWorldManager();
    if (physicsManager) {
      physicsManager.setCharacterPosition(new THREE.Vector3(0, 0.85, 0));
      this.showToast('物理世界已重置');
    }
  }

  /**
   * 更新 Debug 配置
   */
  public updateDebugConfig(config: any): void {
    if (!this.debugManager) return;

    if (config.showColliders !== undefined) {
      this.debugManager.setColliderVisualization(config.showColliders);
    }
    if (config.showColliderSolid !== undefined) {
      this.debugManager.setColliderSolidVisualization(config.showColliderSolid);
    }
    if (config.showCharacterController !== undefined) {
      this.debugManager.setCharacterControllerVisualization(config.showCharacterController);
    }
    if (config.wireframeMode !== undefined) {
      this.debugManager.setWireframeMode(config.wireframeMode);
    }
    if (config.showTerrain !== undefined) {
      this.debugManager.setTerrainVisualization(config.showTerrain);
    }
    if (config.showCliffDetection !== undefined) {
      this.debugManager.setCliffDetectionVisualization(config.showCliffDetection);
    }

    // 高斯泼溅地块边界可视化
    if (config.showGaussianBounds !== undefined) {
      this.debugManager.setGaussianBoundsVisualization(config.showGaussianBounds);
    }

    if (config.gaussianBoundsYOffset !== undefined) {
      this.debugManager?.setGaussianBoundsYOffset(config.gaussianBoundsYOffset);
    }

    Object.assign(this.debugManager.config, config);

    // 悬崖检测功能控制
    const characterManager = this.sceneManager?.getCharacter();
    if (characterManager) {
      const activeCharacter = characterManager.getActiveCharacter();
      if (activeCharacter) {
        if (config.cliffDetectionEnabled !== undefined) {
          activeCharacter.setCliffDetection(config.cliffDetectionEnabled, config.cliffBehaviorMode || 'slide');
        }
        if (config.cliffBehaviorMode !== undefined && config.cliffDetectionEnabled !== false) {
          activeCharacter.setCliffDetection(true, config.cliffBehaviorMode);
        }
      }
    }

    const physicsManager = this.sceneManager?.getPhysicsWorldManager();
    if (physicsManager && config.cliffDetectionConfig) {
      physicsManager.setCliffDetectionConfig(config.cliffDetectionConfig);
    }
  }

  /**
   * 设置高斯泼溅边界方块的 y 轴偏移量
   * @param yOffset y 轴偏移值
   */
  public setGaussianBoundsYOffset(yOffset: number): void {
    this.debugManager?.setGaussianBoundsYOffset(yOffset);
  }

  /**
   * 打印 Debug 信息
   */
  public logDebugInfo(): void {
    this.debugManager?.logDebugInfo();
  }

  /**
   * 打印 World Origin Rebase 信息（原始世界坐标 / 渲染坐标 / 累计偏移量）
   *
   * 仅 RegionReplaceStrategy 启用 enableWorldRebase 时才有非零偏移；
   * 未启用 / 未触发 rebase 时三个坐标值一致，worldOffset 为 (0,0,0)
   */
  public logRebaseInfo(): void {
    this.debugManager?.logRebaseInfo();
  }

  // ==================== 获取管理器实例 ====================

  /**
   * 获取初始化配置
   */
  public getConfig(): ViewerPluginConfig | null {
    return this.config;
  }

  public getSceneManager(): SceneManager | null {
    return this.sceneManager;
  }

  public getWebEngine(): WebEngine | null {
    return this.webEngine;
  }

  /** 获取当前场景相机（供 H5 宿主自行实现框选等交互能力） */
  public getCamera(): THREE.PerspectiveCamera | null {
    return this.sceneManager?.getCamera() ?? null;
  }

  /** 获取当前 Three.js 渲染器 */
  public getRenderer(): THREE.WebGLRenderer | null {
    return this.sceneManager?.getRenderer() ?? null;
  }

  /** 获取当前 Three.js 场景 */
  public getScene(): THREE.Scene | null {
    return this.sceneManager?.getScene() ?? null;
  }

  /** 获取当前渲染 canvas */
  public getDomElement(): HTMLCanvasElement | null {
    return this.sceneManager?.getRenderer().domElement ?? null;
  }

  public getOrbitControlManager(): OrbitControlManager | null {
    return this.orbitControlManager;
  }

  public getEventManager(): EventManager | null {
    return this.eventManager;
  }

  public getDebugManager(): DebugManager | null {
    return this.debugManager;
  }

  public getNPCManager(): NPCManager | null {
    return this.npcManager;
  }

  public getCharacterManager(): CharacterManager | null {
    return this.sceneManager?.getCharacter() || null;
  }

  public getPhysicsWorldManager(): PhysicsWorldManager | null {
    return this.sceneManager?.getPhysicsWorldManager() || null;
  }

  /**
   * 获取角色信息
   */
  public getCharacterInfo(): CharacterModelInfo | null | undefined {
    return this.sceneManager?.getCharacterInfo();
  }

  /**
   * 同步当前模型状态
   */
  public syncCurrentModelState(): void {
    const characterManager = this.sceneManager?.getCharacter();
    if (characterManager) {
      const { currentModelId } = characterManager;
      if (currentModelId) {
        this.internalUIState.currentModelId = currentModelId;
        this.internalUIState.selectedModelId = currentModelId;
        console.log(`🔄 同步当前模型状态: ${currentModelId}`);
        this.syncUIState();
      }
    }
  }

  // ==================== 外部组件回调设置 ====================

  /**
   * 注册输入重置回调（页面失焦/切换窗口时触发）
   */
  private onInputResetCallback?: () => void;

  /**
   * 设置输入重置回调（用于页面层重置 VirtualJoystick 等外部组件）
   */
  public setInputResetCallback(callback: () => void): void {
    this.onInputResetCallback = callback;
  }

  /**
   * 重置所有输入状态（键盘、摇杆、触摸等）
   * 用于页面失焦、切换窗口等场景
   */
  public resetAllInput(): void {
    // 重置 EventManager 中的所有输入状态
    this.eventManager?.reset();

    // 重置 WebEngine 中的摇杆和触摸状态
    this.sceneManager?.updateJoystick({ x: 0, y: 0, distance: 0, edgeRatio: 0 });
    this.sceneManager?.updateTouchDelta({ x: 0, y: 0 });
    this.sceneManager?.setKeysPressed({});

    // 重置跳跃状态
    this.internalUIState.isJumping = false;
    this.sceneManager?.setJumpPressed(false);

    // 触发外部回调（用于重置 VirtualJoystick 等组件）
    this.onInputResetCallback?.();

    console.log('🔄 所有输入状态已重置（页面失焦）');
  }

  /**
   * 设置键盘边缘弧线回调（用于 VirtualJoystick）
   */
  public setKeyboardEdgeArcCallback(callback: (direction: 'left' | 'right', fadeOut: boolean) => void): void {
    this.onKeyboardEdgeArcCallback = callback;
  }

  /**
   * 设置边缘弧线淡出回调（用于 VirtualJoystick）
   */
  public setEdgeArcFadeOutCallback(callback: () => void): void {
    this.onEdgeArcFadeOutCallback = callback;
  }
  /**
   * 显示 Toast 消息
   */
  public showToast(message: string, duration = 2000): void {
    this.toastManager?.show(message, duration);
    this.onToastCallback?.(message);
  }

  // ==================== 公共 API ====================

  /**
   * 开始动画循环
   */
  public animate(): void {
    this.sceneManager?.animate();
  }
  /**
   * 添加 UI 状态变化监听器
   */
  public onUIStateChange(listener: StateChangeListener<ViewerPluginUIState>): () => void {
    this.uiStateListeners.add(listener);
    return () => this.uiStateListeners.delete(listener);
  }

  /**
   * 添加操作模式变化监听器
   */
  public onOperationModeChange(listener: StateChangeListener<'auto' | 'single' | 'dual'>): () => void {
    this.operationModeListeners.add(listener);
    return () => this.operationModeListeners.delete(listener);
  }

  /**
   * 添加摄像机灵敏度变化监听器
   */
  public onCameraSensitivityChange(listener: StateChangeListener<number>): () => void {
    this.cameraSensitivityListeners.add(listener);
    return () => this.cameraSensitivityListeners.delete(listener);
  }

  // ==================== 生命周期 ====================

  /**
   * 销毁 ViewerPlugin
   */
  public dispose(): void {
    this.eventManager?.dispose();
    this.orbitControlManager?.dispose();
    this.toastManager?.dispose();
    this.fullscreenManager?.dispose();
    this.sceneManager?.dispose();
    // v3.0.0：WebEngine 在 SceneManager 之后 dispose（释放 ECS 模块）
    this.webEngine?.dispose();

    this.eventManager = null;
    this.orbitControlManager = null;
    this.toastManager = null;
    this.fullscreenManager = null;
    this.sceneManager = null;
    this.webEngine = null;
    this.debugManager = null;
    this.npcManager = null;
    this.container = null;
    this.config = null;

    console.log('🗑️ ViewerPlugin 已销毁');
  }
  /**
   * 初始化所有管理器
   *
   * v(CORR-007)：改为 async — WebEngine 构造后需要 await webEngine.launch()
   * 完成 ECS 模块（ViewportModule/RendererModule）的异步 create/init，
   * 之后才能安全访问 getDebugManager/getNPCManager/getOrbitControlManager 等。
   *
   * v1.2.0：模块注册策略调整（见 ViewerPluginConfig.extraModules）
   * - 必装：rendererModule、viewportModule
   * - 可选：lightModule 等由调用方通过 init({ extraModules: [...] }) 传入
   */
  private async initManagers(
    configUrl: string,
    characterInfo?: CharacterModelInfo,
    gaussianAutoLoad?: boolean,
    extraModules?: IEngineModule<object>[],
    thirdPartyUrl?: string,
  ): Promise<void> {
    if (!this.container) {
      throw new Error('ViewerPlugin: container 未设置');
    }

    // 初始化事件管理器
    this.eventManager = new EventManager();

    // 初始化 Toast 管理器
    this.toastManager = new ToastManager(() => {
      this.syncUIState();
    });

    // 初始化全屏管理器
    this.fullscreenManager = new FullscreenManager(() => {
      this.syncUIState();
    });

    // 初始化场景管理器
    // v3.0.0：WebEngine（ECS 模块系统）与 SceneManager（旧 Manager 容器）拆分。
    // 1. 先 new WebEngine + 链式注册 ECS 模块（必装 renderer/viewport，可选 extraModules）
    // 2. 再 new SceneManager（注入 webEngine + configManager）+ bootstrap 完成旧 Manager 实例化
    const configManager = new ConfigManager(configUrl, thirdPartyUrl);

    // ⚠️ 顺序约束：必须先 loadConfig，再 launch。
    // 若调用方传入 lightModule（或其他依赖配置的模块），其 init 会在 launch() 内调用
    // configManager.getLightingConfig()，未加载会抛 "配置未加载，请先调用 loadConfig()"。
    // ConfigManager.loadConfig 幂等，后续 SceneManager.loadScene 内的二次调用走缓存。
    await configManager.loadConfig();

    this.webEngine = new WebEngine({
      container: this.container,
      configManager,
    });

    // 必装模块（顺序固定：renderer 先于 viewport，因 viewport 依赖 renderer state）
    let chain = this.webEngine.use(rendererModule).use(cameraModule).use(viewportModule);
    // 可选模块（按数组顺序追加）
    if (extraModules && extraModules.length > 0) {
      for (const mod of extraModules) {
        chain = chain.use(mod);
      }
    }
    // 后处理模块（自动注入）：仅当场景配置存在 renderer.postProcessing 时注册，
    // 避免创建 EffectComposer 带来的性能开销（「字段存在即启用」语义）。
    // 注册顺序在必装/可选模块之后，保证 postProcessingModule.create 时 renderer/camera state 已就绪。
    const hasPostProcessing = !!configManager.getPostProcessingConfig();
    const alreadyHasPostProcessing = extraModules?.includes(postProcessingModule) ?? false;
    if (hasPostProcessing && !alreadyHasPostProcessing) {
      chain = chain.use(postProcessingModule);
      console.log('🎬 [ViewerSDK] 检测到 renderer.postProcessing 配置，已注册 PostProcessingModule');
    }

    // ECS 模块 launch 阶段会创建 WebGLRenderer（RendererInitSystem），
    // 机型不支持 / GPU 资源不足时 new WebGLRenderer 会抛错（如 iOS 11.6 "Error creating WebGL context"）。
    // 此处 try/catch 捕获后通过 reportError 上报 fatal 错误（postMessage 给父页面），再重新抛出。
    try {
      await chain.launch();
    } catch (error) {
      reportError(error as Error, {
        code: 'WEBGL_RENDERER_INIT_FAILED',
        context: {
          stage: 'WebEngine.launch',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        },
        fatal: true,
      });
      throw error;
    }

    this.sceneManager = new SceneManager(
      this.webEngine,
      configManager,
      this.container,
      characterInfo,
      this.config?.interactionRef,
      gaussianAutoLoad,
      this.config?.mode,
      this.config?.hideDebugViewer,
    );
    // bootstrap 内部已有 try/catch + reportError（code: SCENE_INIT_FAILED），
    // 此处不再重复包裹；bootstrap 会重新抛出，由 initManagers 的调用方 ViewerSDK.init 处理。
    await this.sceneManager.bootstrap();

    // 监听场景就绪事件
    this.sceneManager.onSceneReady(() => {
      // 同步当前模型状态
      this.syncCurrentModelState();
      // 设置场景就绪状态
      this.internalUIState.isSceneReady = true;
      this.syncUIState();
      console.log('✅ 场景加载完成，角色切换功能已启用');
    });

    // 获取 Debug 管理器
    this.debugManager = this.sceneManager.getDebugManager();

    // 获取 NPC 管理器
    this.npcManager = this.sceneManager.getNPCManager();

    // 获取 OrbitControlManager
    this.orbitControlManager = this.sceneManager.getOrbitControlManager();

    // 设置状态变化回调函数
    this.orbitControlManager.setStateChangeCallback((isActive, _isManual) => {
      // const message = isActive ? this.doubleControlMessage : this.singleControlMessage;
      // this.showToast(message);
      this.syncUIState();
    });

    // 设置事件监听
    this.setupEventListeners();

    // 初始同步 UI 状态
    this.syncUIState();
  }

  /**
   * 启用悬崖检测
   */
  private enableCliffDetection(config: ViewerPluginConfig): void {
    setTimeout(() => {
      const characterManager = this.sceneManager?.getCharacter();
      const physicsManager = this.sceneManager?.getPhysicsWorldManager();

      if (characterManager && physicsManager) {
        const activeCharacter = characterManager.getActiveCharacter();
        if (activeCharacter) {
          activeCharacter.setCliffDetection(true, config.cliffDetectionMode || 'slide');
        }

        physicsManager.setCliffDetectionConfig({
          enabled: true,
          checkDistance: config.cliffDetectionConfig?.checkDistance ?? CLIFF_DETECTION_CONFIG.CHECK_DISTANCE,
          maxFallDistance: config.cliffDetectionConfig?.maxFallDistance ?? CLIFF_DETECTION_CONFIG.MAX_FALL_DISTANCE,
          safetyMargin: config.cliffDetectionConfig?.safetyMargin ?? CLIFF_DETECTION_CONFIG.SAFETY_MARGIN,
        });

        console.log('✅ 悬崖检测功能已启用');
      }
    }, 1500);
  }

  /**
   * 设置事件监听
   */
  private setupEventListeners(): void {
    if (!this.eventManager || !this.sceneManager || !this.orbitControlManager) {
      return;
    }

    const { eventManager } = this;
    const { sceneManager } = this;
    const { orbitControlManager } = this;

    // 键盘事件
    eventManager.on('keydown', ({ key }: { key: string }) => {
      sceneManager.setKeysPressed(eventManager.keysPressed.value);

      // 触发外部回调（如 VirtualJoystick 边缘弧线）
      if (key === 'keya' && this.onKeyboardEdgeArcCallback) {
        this.onKeyboardEdgeArcCallback('left', false);
      }
      if (key === 'keyd' && this.onKeyboardEdgeArcCallback) {
        this.onKeyboardEdgeArcCallback('right', false);
      }

      // 快捷键控制悬崖检测
      if (key === 'keyc' && eventManager.keysPressed.value.shiftleft) {
        const characterManager = sceneManager.getCharacter();
        if (characterManager) {
          const activeCharacter = characterManager.getActiveCharacter();
          if (activeCharacter) {
            const currentStatus = activeCharacter.getCliffDetectionStatus();
            activeCharacter.setCliffDetection(!currentStatus.enabled, 'slide');
            this.showToast(`悬崖检测: ${!currentStatus.enabled ? '启用' : '禁用'}`);
          }
        }
      }

      if (key === 'keyv' && eventManager.keysPressed.value.shiftleft) {
        if (this.debugManager) {
          const currentConfig = this.debugManager.config;
          this.debugManager.setCliffDetectionVisualization(!currentConfig.showCliffDetection);
          this.showToast(`悬崖检测可视化: ${!currentConfig.showCliffDetection ? '启用' : '禁用'}`);
        }
      }
    });

    eventManager.on('keyup', ({ key }: { key: string }) => {
      sceneManager.setKeysPressed(eventManager.keysPressed.value);
      orbitControlManager.checkKeyboardActivation(eventManager.keysPressed.value);

      if ((key === 'keya' || key === 'keyd') && this.onEdgeArcFadeOutCallback) {
        this.onEdgeArcFadeOutCallback();
      }

      // 检查自动停用（仅在自动模式下生效）
      if (this.internalCurrentOperationMode === 'auto') {
        setTimeout(() => {
          orbitControlManager.checkAutoDeactivation(eventManager.hasAnyInput.bind(eventManager));
        }, 100);
      }
    });

    // 输入重置事件（页面失焦/切换窗口时触发）
    eventManager.on('inputreset', () => {
      this.resetAllInput();
    });

    // 窗口大小变化
    eventManager.on('resize', () => {
      sceneManager.handleResize();
    });

    // 鼠标事件
    eventManager.on('mousedown', (event: MouseEvent) => {
      orbitControlManager.handleMouseDown(
        event,
        eventManager.isInJoystickArea.bind(eventManager),
        eventManager.isInCameraArea.bind(eventManager),
      );
    });

    eventManager.on('mouseup', (event: MouseEvent) => {
      orbitControlManager.handleMouseUp(event);

      // 检测是否点击了模型标签
      this.handleLabelClick(event.clientX, event.clientY);

      if (this.internalCurrentOperationMode === 'auto') {
        setTimeout(() => {
          orbitControlManager.checkAutoDeactivation(eventManager.hasAnyInput.bind(eventManager));
        }, 100);
      }
    });

    // 触摸事件
    eventManager.on('touchstart', (event: TouchEvent) => {
      orbitControlManager.handleTouchStart(
        event,
        eventManager.isInJoystickArea.bind(eventManager),
        eventManager.isInCameraArea.bind(eventManager),
      );
    });

    eventManager.on('touchmove', (event: TouchEvent) => {
      orbitControlManager.handleTouchMove(event);
    });

    eventManager.on('touchend', (event: TouchEvent) => {
      orbitControlManager.handleTouchEnd(event, eventManager.hasAnyInput.bind(eventManager));

      if (this.internalCurrentOperationMode === 'auto') {
        setTimeout(() => {
          orbitControlManager.checkAutoDeactivation(eventManager.hasAnyInput.bind(eventManager));
        }, 100);
      }
    });
  }

  /**
   * 同步 UI 状态
   */
  private syncUIState(): void {
    const oldState = { ...this.internalUIState };

    if (this.orbitControlManager) {
      this.internalUIState.isOrbitControlActive = this.orbitControlManager.isActive.value;
      this.internalUIState.isOrbitControlManuallyActivated = this.orbitControlManager.isManuallyActivated.value;
    }
    if (this.fullscreenManager) {
      this.internalUIState.isFullscreen = this.fullscreenManager.isFullscreen.value;
    }
    if (this.toastManager) {
      this.internalUIState.showToast = this.toastManager.showToast.value;
      this.internalUIState.toastMessage = this.toastManager.message.value;
    }

    // 通知监听器
    this.notifyUIStateListeners(this.internalUIState, oldState);

    // 触发外部回调
    this.onUIStateChangeCallback?.(this.internalUIState);
  }

  // ==================== 状态监听器管理 ====================

  private notifyUIStateListeners(newValue: ViewerPluginUIState, oldValue: ViewerPluginUIState): void {
    this.uiStateListeners.forEach((listener) => listener(newValue, oldValue));
  }

  private notifyOperationModeListeners(
    newValue: 'auto' | 'single' | 'dual',
    oldValue: 'auto' | 'single' | 'dual',
  ): void {
    this.operationModeListeners.forEach((listener) => listener(newValue, oldValue));
  }

  private notifyCameraSensitivityListeners(newValue: number, oldValue: number): void {
    this.cameraSensitivityListeners.forEach((listener) => listener(newValue, oldValue));
  }

  /**
   * 检测点击是否命中模型标签 Sprite
   */
  private handleLabelClick(clientX: number, clientY: number): void {
    if (!this.sceneManager) return;

    const camera = this.sceneManager.getCamera();
    if (!camera) return;

    // 将屏幕坐标转为归一化设备坐标 [-1, 1]
    const mouse = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );

    thirdPartyController.checkLabelClick(camera, mouse);
  }

  // ==================== 状态获取器 ====================

  /**
   * 获取 UI 状态（只读）
   */
  public get uiState(): Readonly<ViewerPluginUIState> {
    return this.internalUIState;
  }

  /**
   * 获取当前操作模式
   */
  public get currentOperationMode(): 'auto' | 'single' | 'dual' {
    return this.internalCurrentOperationMode;
  }

  /**
   * 获取摄像机灵敏度
   */
  public get cameraSensitivity(): number {
    return this.internalCameraSensitivity;
  }
}

// 导出常量和类型
export {
  DEFAULT_SCENE_CONFIG,
  LocalModelConfig,
  TARGET_CHARACTER_HEIGHT,
  CLIFF_DETECTION_CONFIG,
  NPC_CLIFF_DETECTION_CONFIG,
  NPCMovementPattern,
};
