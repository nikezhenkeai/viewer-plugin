import * as THREE from 'three';
import { CharacterManager } from './character-manager';
import { PhysicsWorldManager } from './physics-world-manager';
import { DebugManager } from './debug-manager';
import { BackButtonManager } from './back-button';
import { CollisionManager } from './collision-manager';
import { TerrainManager } from './terrain-manager';
import { GaussianSplattingManager } from './gaussian-splatting-manager';
import { ConfigManager } from './config-manager';
import { NPCManager } from './npc-manager';
import { EventManager } from './event-manager';
import { NPCSystemManager } from './npc/npc-system-manager';
import { OrbitControlManager } from './orbit-control-manager';
import type { Gracia4DGSThreeJSManager } from './gracia-4dgs-threejs-manager';
import { CreativeModeManager } from './creative';
import {
  CharacterModelInfo,
  CameraParamsConfig,
  DialogType,
  DialogRsp,
  NPCModelDefinition,
  NPCSpawnConfig,
  NPCType,
  PlayerModelConfig,
  SplatConfig,
  ToneMappingType,
  Transform,
  ViewerMode,
  isChunkedCollision,
  CollisionModule,
} from '../../../types';
import { getElementSize } from '../../../utils/index';
import { reportError } from '../../../utils/report-error';
import { TARGET_CHARACTER_HEIGHT } from './constant';
import { LocalModelConfig, ORBIT_CONTROLS_CONFIG } from './constant/character';
import { StatsComponent } from './components/stats-component';
import { CSS2DLabelRenderer } from './css2d-label-renderer';
import { CameraParamsOverride, CapsuleManager } from './capsule-manager';
import { getModule } from './types/ecs';
import type { EngineContext } from './types/engine';
import { viewportModule, type ViewportModuleState } from './viewport';
import type { EffectComposer } from 'postprocessing';
import { cameraModule, type CameraModuleState } from './camera';
import {
  rendererModule,
  type RendererModuleState,
  postProcessingModule,
  type PostProcessingModuleState,
} from './renderer';
import { WebEngine } from './web-engine';
import { followDirectionalShadowModule } from './light/directional/follow-directional-shadow-module';
import { shadowModule } from './light/shadow/shadow-module';
import { thirdPartyController } from '../../../thirdparty/thirdparty-controller';
/**
 * @changelog
 * | 版本   | 变更说明                                                          | 关联                                                            |
 * | v1.0.0 | SceneManager → WebEngine 重命名 + 模块注册机制                     | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2, §3.3     |
 * | v1.1.0 | 集成 ViewportModule + RendererModule ECS 模块                      | REQ: 20260422-渲染视口ECS模块 TECH: tech-design ADR-004/006/007 |
 * | v1.2.0 | 适配 v2.1 IEngineModule<State>：WebEngine.register 支持 create/init 生命周期 | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-001   |
 * | v1.2.1 | CORR-002 恢复 class 写法：new ViewportModule()/new RendererModule() + 通过实例方法访问                               | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-002 |
 * | v1.2.2 | 适配 CORR-005：对外 API 调用从实例方法改为 ViewportModule/RendererModule 静态方法；unregister 传 ctx 给 module.dispose | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-005 |
 * | v1.3.0 | CORR-007 register 异步化：register 改为 async（支持 create/init 返回 Promise）；新增 registerAll(modules[]) 批量串行 await；init() 改为 async；构造函数不再直接调用 init()，改由外部 await bootstrap()（避开与主循环 start() 命名冲突）；unregister/dispose 保持同步（Q4=B） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-007 |
 * | v1.4.0 | CORR-008 scene/renderer 下沉到 RendererModule.create：构造函数删除 `new THREE.Scene()/WebGLRenderer()/CSS2DLabelRenderer()` 占位；scene/camera/renderer/labelRenderer 字段改 definite-assertion；DebugManager/NPCManager/TerrainManager/PhysicsWorldManager 实例化推迟到 init()（依赖 scene 由 RendererModule.create 创建） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-008 |
 * | v2.0.0 | 移除 Resource 机制：删除 setResource/ContainerResource 导入与调用；使用 rendererModule/viewportModule 模块单例替代 new XxxModule()；register 扩展传入 EngineContext 第三参（供 create 读取 container）；bootstrap 回填来源改为 getModule(ctx, xxxModule).state；ToneMapping/handleResize 静态方法调用点删除 instance 参 | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 ADR-001/002 Task 10-7 |
 * | v2.1.0 | 架构骨架（light-ecs 模块化 Phase 09）：新增 use(module)/launch() 链式声明 API（_pendingModules/_started 状态机）；setupSky/setupCloud 删除 config.enabled 判断（改为「字段存在即启用」语义，配合 SkyConfig/CloudConfig 删除 enabled 字段） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.7 ADR-5/D-9 / §3.4.4 ADR-7 / D-6 CORR-009 |
 * | v2.2.0 | 业务实现（light-ecs 模块化 Phase 10）：3 处 EngineContext 字面量构造（register/update/unregister）补齐 engine + configManager 字段（鸭子接口），供 LightModule 在 init 中主动 register 子模块 + 按 lighting 子字段决策 | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.2 / §3.3.7 X1 |
 * | v2.3.0 | Breaking 清理（light-ecs 模块化 Phase 10 D1）：删除 Sky 13 方法 + Cloud 14 方法 + setupAmbientLight / createDirectionalLight / createDefaultDirectionalLights / setupSky / updateSkyUniforms / setupCloud / createCloudGroup / generateCloudTexture / removeCloudGroup + private parseColorValue；setupLights 精简为仅协调 HDRI + PointLight（ambient/directional/sky/cloud 全部由 ECS 子模块自治）；删除 import Sky/SkyConfig/CloudConfig/DirectionalLightConfig/LightingConfig；删除私有字段 sky/sunPosition/skyParams/cloudGroup/cloudParams/cloudAnimationEnabled | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3 / §3.4 task-breakdown.md D1 RISK-DA001/DA002 |
 * | v2.4.0 | D2 前置：新增 public `get ctx()`（返回 GameContext），供 DebugPanel 等外部调用方获取 ctx 后调用 ECS 模块静态 API（Sky/Cloud/Ambient/Directional.setX(ctx, v)） | REQ: 20260427-light-ecs-module TECH: task-breakdown.md D2 EVOL-20260423-005 |
 * | v2.5.0 | DEC-20260427-001 D7 Breaking 清理：HDRI + PointLight 全量迁移到 HdriModule / PointLightModule。删除：12 public HDRI API（loadDebugUltraHDR/removeDebugUltraHDR/setEnvironmentIntensity/getEnvironmentIntensity/setHDRIBackground/isHDRIBackgroundEnabled/setBackgroundBlurriness/getBackgroundBlurriness/setBackgroundIntensity/getBackgroundIntensity/getHDRIConfig/hasHDRIEnvironment）+ 4 private loader（loadHDRI/loadRGBEHDR/loadUltraHDR/loadFastHDR）+ private createPointLight + private parseColor + 3 字段（debugUltraHDRTexture/originalBackground/originalEnvironment）+ setupLights 入口；loadScene 不再调用 setupLights（光照完全由 LightModule.init 自治）；import 删除 UltraHDRLoader/KTX2Loader/RGBELoader/HDRIConfig/PointLightConfig/ColorValue。外部调用方迁移：DebugPanel.vue 12 处 HDRI 调用改用 hdriModule.xxx(ctx, ...) 实例 API（D6） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md v1.2.0 §8/§9/§10 ADR-8/ADR-9 task-breakdown.md v1.2.0 D7 DEC-20260427-001 RISK-DA009/DA010/DA011/DA012 |
 * | v3.0.0 | WebEngine / SceneManager 拆分：WebEngine 独立到 web-engine.ts 承载 ECS 模块系统（register/use/launch/tickModules/start/pause）；本类改回 SceneManager，构造函数注入 webEngine + configManager；删除 world/gameContext/clock/viewportModule/rendererModule 字段（改为 this.engine.xxx 委托）；删除模块注册相关方法；animate() 改为调用 this.engine.tickModules(dt) | REQ: 20260428-WebEngine-SceneManager 拆分 |
 * | v3.1.0 | Phase2 阴影链路补全：loadSceneCollision 后对碰撞体网格统一应用 shadowModule.applyShadow(cast=false, receive=true)，确保碰撞体及其子网格具备接收阴影能力 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.3 |
 * | v3.2.0 | AudioZone 桥接：构造时向 WebEngine 注入 character provider，供音频模块读取玩家位置 | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone.md |
 * | v3.3.0 | 移除 CharacterPositionProvider 桥接：新增模块级单例 _sceneManagerInstance + getSceneManagerInstance()；新增 public getCharacterManager() 暴露内部 characterManager 引用；audioZoneModule 改用单例直读（去 WebEngine 抽象层污染，过渡方案，待 character ECS 化后切 getModule） | EVOL-20260529-001-remove-character-provider TECH: audio/plan/phase-5-audio-zone.md §4 方案 B 回滚 |
 * | v4.0.0 | Breaking: GameContext 类型合并到 EngineContext（单 ctx 模式，对齐 thirdroom BaseThreadContext）。删除 `import { GameContext }`，新增 `import type { EngineContext }`；`get ctx()` 返回类型改为 EngineContext | REQ: 20260601-engine-context-unify TECH: ADR-CTX-001（A1+类型骨架） |
 * | v4.1.0 | Region-Replace 碰撞路径：loadSceneCollision 优先走 collision_name → CollisionModule[] → initRegionMode()（独立 fetch，与 GS 完全解耦） | REQ: collision-region-replace-loading TECH: collision-region-replace-loading.md §7 |
 * | v4.2.0 | 后处理接入：bootstrap 解析缓存 postProcessingComposer；animate 纯 Three.js 分支用 composer.render 替代 renderer.render（composer 为空时零开销回退）。仅纯 Three 分支生效，PlayCanvas 混合分支不变 | REQ: 20260617-postprocessing TECH: postprocessing-pmndrs-integration |
 * | v4.3.0 | 修复后处理 exposure 被覆盖：loadScene 中后处理接管（composer 非空）时跳过原生 setupToneMapping，避免其用默认值刷回 renderer.toneMapping/exposure | REQ: 20260617-postprocessing 曝光配置 BUG: PP-EXPOSURE-001 |
 * /@changelog
 *
 * @author fancylin
 */

/**
 * SceneManager 单例引用（模块作用域，懒加载）
 *
 * 设计目的（EVOL-20260529-001）：
 * - audio-zone-module 等 ECS 模块需要每帧读取角色位置；
 * - 早期通过 EngineContext.character 注入 provider，但污染了 WebEngine 抽象层（character 不应是引擎概念）；
 * - 改为本模块作用域单例桥接 —— 与 phase-5 文档当年方案 B 一致，作为 character-manager ECS 化前的过渡方案；
 * - 待 character-manager 完成 ECS 化后，audio 模块可切到 `getModule(ctx, characterModule)` 获取，与本单例耦合度等价。
 *
 * 生命周期：
 * - SceneManager 构造函数末尾赋值 _sceneManagerInstance = this
 * - SceneManager.dispose() 末尾清空 _sceneManagerInstance = null（避免悬挂引用）
 */
let _sceneManagerInstance: SceneManager | null = null;

export function getSceneManagerInstance(): SceneManager | null {
  return _sceneManagerInstance;
}

export class SceneManager {
  /**
   * ToneMapping 类型映射表
   */
  private static readonly TONE_MAPPING_MAP: Record<ToneMappingType, THREE.ToneMapping> = {
    None: THREE.NoToneMapping,
    Linear: THREE.LinearToneMapping,
    Reinhard: THREE.ReinhardToneMapping,
    Cineon: THREE.CineonToneMapping,
    ACESFilmic: THREE.ACESFilmicToneMapping,
    AgX: THREE.AgXToneMapping,
    Neutral: THREE.NeutralToneMapping,
  };

  private stats: StatsComponent;
  // v1.4.0 (CORR-008)：scene/renderer/labelRenderer 由 RendererModule.create 实例化，
  // 在 bootstrap() 完成后从 module state 回填到本类字段（避免 60+ this.scene 使用点改签名）
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private labelRenderer!: CSS2DLabelRenderer;
  /**
   * 后处理合成器引用（仅当注册了 postProcessingModule 且配置启用时非空）。
   * 在 bootstrap 回填阶段一次性解析缓存，避免主循环每帧 getModule + try/catch 开销。
   * 为 null 时主渲染循环走原生 renderer.render（零后处理开销）。
   */
  private postProcessingComposer: EffectComposer | null = null;
  private orbitControlManager: OrbitControlManager;
  private characterManager: CharacterManager | null = null;
  private animationId = 0;

  // 主循环暂停旗标（World Origin Rebase 等需要在 SparkRenderer 预排序期间冻结主循环时使用）
  // 暂停时仍保留 requestAnimationFrame 循环，但跳过物理 / 角色 / 渲染等所有 tick，
  // 由外部（例如 RegionReplaceStrategy.performWorldOriginRebase）在准备完毕后恢复。
  private isAnimatePaused = false;

  /** WebEngine 实例 — 承载 ECS 模块系统（renderer / viewport / light 等的 register / init / update / dispose） */
  private engine: WebEngine;

  private keysPressed: Record<string, boolean> = {};
  // v1.4.0 (CORR-008)：physicsWorldManager/debugManager/terrainManager/npcManager 推迟到 init() 实例化
  //  · physicsWorldManager 本身不依赖 scene，但与下面依赖它的 Manager 一同推迟统一生命周期
  //  · debugManager/npcManager 依赖 this.scene（由 RendererModule.create 创建）
  private physicsWorldManager!: PhysicsWorldManager;
  private debugManager!: DebugManager;
  private collisionManager: CollisionManager | null = null;
  /** 分块碰撞 → shadow receiver 映射（moduleId → cloned root），由 onChunkChanged 驱动 */
  private chunkShadowRoots: Map<string, THREE.Object3D> = new Map();
  private terrainManager!: TerrainManager;
  private gaussianSplattingManager: GaussianSplattingManager | null = null;
  private configManager: ConfigManager;
  private npcManager!: NPCManager;
  private eventManager: EventManager;
  private npcSystemManager: NPCSystemManager | null = null;
  private gracia4DGSThreeJSManager: Gracia4DGSThreeJSManager | null = null;
  private creativeModeManager: CreativeModeManager | null = null;

  // NPC交互配置缓存
  private npcInteractionConfigs: Map<string, any> = new Map();

  // 人物出生变换配置（将从配置文件动态设置）

  private characterSpawnTransform: Transform = {
    position: { x: 0, y: 15, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
  };
  private characterTargetHeight = TARGET_CHARACTER_HEIGHT; // 目标角色高度
  private characterInfo?: CharacterModelInfo; // 动态角色信息
  private hideCharacter = false; // 是否隐藏角色模型
  private cameraParamsOverride?: CameraParamsOverride; // 摄像机参数覆盖（来自配置）
  // 交互区
  private interactionRef?: DialogType;

  private interactionStateChecker?: () => void; // 交互状态检查器

  private firstGaussianSplatIsLoaded = false;
  private gaussianAutoLoad: boolean; // 是否启用高斯泼溅自动加载
  private container: HTMLElement;

  // 渲染分辨率缩放相关
  private rendererScale = 1;
  private renderSizeLimit?: [number, number]; // 来自 gaussianSplats3DOption.renderSize

  // 运行模式
  private mode: ViewerMode = 'viewer';

  // 返回按钮管理器
  private backButtonManager: BackButtonManager | null = null;

  // Debug HDR 相关
  // v2.5.0 (DEC-20260427-001 D7)：debugUltraHDRTexture/originalBackground/originalEnvironment
  //   已迁移到 HdriModule.state，由 hdriModule.loadDebugUltraHDR / removeDebugUltraHDR 管理。
  private debugTorusMesh: THREE.Mesh | null = null;
  private debugSphereGray: THREE.Mesh | null = null;
  private debugSphereWhite: THREE.Mesh | null = null;

  // ========== v20260427-light-ecs-module（Phase 10 D1 Breaking）==========
  // Sky/Cloud 私有状态已迁移到 SkyModule.state / CloudModule.state（getModule 访问）
  // 原私有字段 sky/sunPosition/skyParams/cloudGroup/cloudParams/cloudAnimationEnabled 全部删除

  // 场景就绪标志和回调
  private _isSceneReady = false;
  private _onSceneReadyCallbacks: Array<() => void> = [];

  /** 引擎是否正在运行（驱动 SceneManager 自身 RAF 循环） */
  private _isRunning = false;

  constructor(
    engine: WebEngine,
    configManager: ConfigManager,
    container: HTMLElement,
    characterInfo?: CharacterModelInfo,
    interactionRef?: DialogType,
    gaussianAutoLoad?: boolean,
    mode?: ViewerMode,
    hideStats?: boolean,
  ) {
    this.engine = engine;
    this.configManager = configManager;
    this.container = container;
    this.stats = new StatsComponent(container, hideStats ?? false);
    this.orbitControlManager = new OrbitControlManager();

    // @ts-ignore
    this.eventManager = new EventManager(container);
    this.characterInfo = characterInfo;
    this.interactionRef = interactionRef;
    this.gaussianAutoLoad = gaussianAutoLoad ?? true;
    this.mode = mode ?? 'viewer'; // 默认浏览模式

    // 注意：WebEngine 的 ECS 模块（renderer/viewport/light）已由调用方完成 use(...).launch()。
    // SceneManager.bootstrap() 只负责回填 scene/camera/renderer/labelRenderer 字段、
    // 实例化依赖 scene 的旧 Manager（physics/character/npc/debug/gaussian-splatting 等）。

    // EVOL-20260529-001：登记单例引用，供 audio-zone-module 等 ECS 模块通过
    // getSceneManagerInstance() 直读 characterManager（过渡方案，详见类外文档）
    _sceneManagerInstance = this;
  }

  /**
   * 初始化场景：回填 scene/camera/renderer/labelRenderer，实例化依赖 scene 的旧 Manager，加载场景。
   *
   * v3.0.0：拆分后，ECS 模块（renderer/viewport/light）的 register 由调用方
   * 在 WebEngine 上完成（new WebEngine().use(...).launch()），SceneManager 不再持有 use/launch/register API。
   *
   * 必须在 `new SceneManager(...)` 之后、任何 `getXxx()` 访问器之前调用，
   * 且必须在 `webEngine.launch()` 完成后调用。
   *
   * 初始化失败（机型不支持高斯泼溅 / WebGL context 创建失败 / GPU 资源不足等）时，
   * 会通过 `reportError` 上报 fatal 错误（console.error + postMessage 给父页面 +
   * viewer-fatal 事件），然后重新抛出原始异常供上层感知。
   *
   * @throws 传播 init 中抛出的异常（上报后重新抛出）
   */
  public async bootstrap(): Promise<void> {
    try {
      console.log('SceneManager bootstrap==');
      await this.init();
    } catch (error) {
      console.error('SceneManager bootstrap failed:', error);
      // 统一错误上报：postMessage 到父页面（iframe 跨域）+ console.error + viewer-fatal 事件
      // 父页面监听 message 事件即可捕获跨域子页面错误，触发降级 UI
      reportError(error as Error, {
        code: 'SCENE_INIT_FAILED',
        context: {
          stage: 'SceneManager.bootstrap',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        },
        fatal: true,
      });
      throw error;
    }
  }

  public animate() {
    this.stats.begin();
    this.animationId = requestAnimationFrame(() => this.animate());

    // 暂停态：保持 rAF 循环不被打断，但跳过所有 tick / 渲染。
    // 由外部（如 RegionReplaceStrategy 的 World Origin Rebase 流程）通过 pauseAnimate / resumeAnimate 控制。
    // 必须在 engine.animate(...) 之前判断，否则 ECS 模块（含 RenderSubmitSystem）会在 rebase 期间继续提交渲染，
    // 在 SparkRenderer.autoUpdate=false + warmup 中途就出帧，导致花屏。
    if (this.isAnimatePaused) {
      this.stats.end();
      return;
    }

    const mixerUpdateDelta = this.engine.clock.getDelta();

    // ========== 驱动 WebEngine 中所有已注册 ECS 模块的 update（按 priority 排序） ==========
    this.engine.animate(mixerUpdateDelta);

    // ========== 原有硬编码 update 调用（渐进迁移到 ECS 模块后可逐步移除） ==========

    // 更新物理世界
    this.physicsWorldManager.update(mixerUpdateDelta);

    // 更新碰撞分块按需加载（每帧驱动，仅分块模式下有效）
    if (this.collisionManager) {
      const charPos = this.physicsWorldManager.getCharacterPosition();
      const worldOffset = this.physicsWorldManager.getWorldOffset();     // 累计偏移量
      const originalWorldPos = new THREE.Vector3(
        charPos.x + worldOffset.x,
        charPos.y + worldOffset.y,
        charPos.z + worldOffset.z,
      );
      if (charPos && originalWorldPos && this.physicsWorldManager.isCharacterAndCollidersReady()) {
        this.collisionManager.update(originalWorldPos);
      }
    }

    // 更新debug管理器
    this.debugManager.update(mixerUpdateDelta);

    if (this.mode === 'creative') {
      // === 创造模式更新 ===
      this.creativeModeManager?.update(mixerUpdateDelta);
      this.gaussianSplattingManager?.update();
    } else {
      // === 浏览模式更新（默认） ===
      // 更新NPC管理器
      this.npcManager?.update(mixerUpdateDelta);

      // 更新NPC系统管理器（距离检测、交互提示等）
      if (this.npcSystemManager) {
        this.npcSystemManager.update(mixerUpdateDelta);
      }

      // 检查交互状态变化（用于控制对话UI显示/隐藏）
      if (this.interactionStateChecker) {
        this.interactionStateChecker();
      }

      if (this.characterManager) {
        const isOrbitControlActive = this.orbitControlManager?.isActive?.value || false;
        this.characterManager.update(mixerUpdateDelta, this.getKeysPressed(), isOrbitControlActive);
        this.syncFollowDirectionalShadow();
      }
      this.gaussianSplattingManager?.update();

      // 更新 4DGS NPC (Three.js 版本)
      this.gracia4DGSThreeJSManager?.update();

      // 将玩家角色位置同步到 4DGS AudioListener，使空间音频基于角色位置计算
      if (this.gracia4DGSThreeJSManager && this.characterManager) {
        const activeCharacter = this.characterManager.getActiveCharacter();
        if (activeCharacter) {
          const charPos = activeCharacter.getPosition();
          this.gracia4DGSThreeJSManager.updateListenerPosition(charPos);
        }
      }
    }

    // 更新云动画 — v20260427-light-ecs-module D1：已迁移到 CloudModule.update（自动通过 ECS 调度）
    if (this.mode !== 'creative') {
      const orbitControls = this.orbitControlManager.getOrbitControls();
      if (orbitControls) {
        orbitControls.update();
      }
    }
    // ========== 渲染流程 ==========
    // orbitControls.update() → 已迁移到 ViewportModule (OrbitControlsSystem)
    //
    // 渲染提交（v20260511 防花屏修复，对齐 master 时序）：
    // - 必须在所有 update（含 character-manager.update 改写 camera）完成之后再 render；
    //   不能依赖 RendererModule.update 内的 RenderSubmitSystem 自动提交，因为 ECS 调度按 priority
    //   排序，RendererModule(priority=999) 跑在 character-manager（仍是硬编码 update）之**前**，
    //   导致渲染用的 camera 落后一帧；World Origin Rebase 场景下表现为高斯点错位花屏。
    // - 因此 RenderSubmitSystem 已被从 RendererModule.update 中拿掉，改由本处统一驱动：
    //     · 无 PlayCanvas：直接 renderer.render + labelRenderer.render
    //     · 有 PlayCanvas：走下方混合渲染分支
    // ── 渲染开关（安装一次，PlayCanvas / 非 PlayCanvas 两分支共享） ──
    const g: any = globalThis as any;
    if (!g.__skipRenderHelperInstalled) {
      g.__skipRenderHelperInstalled = true;
      g.skipThreeRender = () => {
        g.__skipThreeRender = true;
        console.log('[SceneManager] ✋ 已跳过 Three.js 渲染');
      };
      g.resumeThreeRender = () => {
        g.__skipThreeRender = false;
        console.log('[SceneManager] ▶️ 已恢复 Three.js 渲染');
      };
      g.skipPlayCanvasRender = () => {
        g.__skipPlayCanvasRender = true;
        console.log('[SceneManager] ✋ 已跳过 PlayCanvas 渲染');
      };
      g.resumePlayCanvasRender = () => {
        g.__skipPlayCanvasRender = false;
        console.log('[SceneManager] ▶️ 已恢复 PlayCanvas 渲染');
      };
      console.log(
        '[SceneManager] 🔬 渲染开关已就绪：skipThreeRender() / resumeThreeRender() / skipPlayCanvasRender() / resumePlayCanvasRender()',
      );
    }

    if (this.gaussianSplattingManager?.hasPlayCanvasComponents()) {
      // ─────────────────────────────────────────────────────────────
      // 渲染流程（Three.js 控制 canvas + WebGL context + clear 顺序）
      //   PlayCanvas 作为「渲染插件」被动渲染高斯场景
      //
      //   1) Three.js 正常渲染：Sky / Cloud / 场景 / 人物 / NPC（autoClear=true，自己清颜色+深度）
      //   2) resetState：让 Three.js 下次 render 时重新 push WebGL state（避免 PlayCanvas 改了 state 后 Three.js 不知情）
      //   3) PlayCanvas 渲染高斯场景（不 clear 颜色；清/不清深度取决于是否想与 Three.js 做深度叠加）
      //
      // ── 1) Three.js 正常渲染（autoClear=true，clear 颜色 + 深度）────────
      this.renderer.autoClear = true;
      if (!g.__skipThreeRender) {
        this.renderer.render(this.scene, this.camera);
      }

      // ── 2) 通知 Three.js 重置其 WebGL state cache ──────────────────
      //     PlayCanvas 接下来会接管 GL state（program/VAO/blend/depthMask/viewport 等），
      //     而 Three.js 的 WebGLState 不知情。resetState() 让 Three.js 下次 render 时重新 push 所有 state。
      this.renderer.resetState();

      // ── 3) PlayCanvas 渲染高斯场景（叠加在 Three.js 像素之上）─────────
      //     PlayCanvas 相机已配置：clearColorBuffer=false, clearDepthBuffer=false
      //     → 颜色保留 Three.js 的，深度也保留（若希望高斯强制盖过人物，保持此配置即可：
      //       因为不清深度时，PlayCanvas 仍会进行深度测试；但高斯在近处时会正常覆盖人物）
      if (!g.__skipPlayCanvasRender) {
        this.gaussianSplattingManager.preRender();
      }

      // 渲染CSS2D标签（NPC名称等）— PlayCanvas 分支下需手动调用
      this.labelRenderer.render(this.scene, this.camera);
    } else {
      // 无 PlayCanvas 组件：直接 Three.js 渲染（与 master 行为一致）
      // 必须放在 character-manager.update / gaussianSplattingManager.update 之后，
      // 确保 SparkRenderer 已基于最新 camera 视角完成排序，避免 rebase 场景下的高斯点错位花屏。
      // 受 __skipThreeRender 控制：iframe 内嵌 GLBViewer 时可跳过主场景渲染
      if (!g.__skipThreeRender) {
        //
        // 后处理（第一期仅纯 Three.js 分支生效）：
        // - postProcessingComposer 非空 → 用 composer.render 替代 renderer.render（含 AA/Bloom/SSAO/ToneMapping）
        // - 为空（未配置/未注册）→ 走原生 renderer.render，零额外开销
        if (this.postProcessingComposer) {
          this.postProcessingComposer.render(mixerUpdateDelta);
        } else {
          this.renderer.render(this.scene, this.camera);
        }
        this.labelRenderer.render(this.scene, this.camera);
      }
      this.stats.end();
    }
  }

  /**
   * 暂停主渲染循环。
   * 保留 requestAnimationFrame 循环但跳过物理 / 角色 / 渲染 tick。
   * 用于 World Origin Rebase 等需要冻结主循环以做 SparkRenderer 预排序的场景。
   * 多次调用幂等。
   */
  public pauseAnimate(): void {
    if (this.isAnimatePaused) return;
    this.isAnimatePaused = true;
    console.log('[SceneManager] ⏸️ 主循环已暂停');
  }

  /**
   * 恢复主渲染循环。
   * 多次调用幂等。
   */
  public resumeAnimate(): void {
    if (!this.isAnimatePaused) return;
    this.isAnimatePaused = false;
    // 重置 clock，避免暂停期间累积的大 delta 在恢复后第一帧引发跳变
    this.engine.clock.getDelta();
    console.log('[SceneManager] ▶️ 主循环已恢复');
  }

  /**
   * 当前主循环是否处于暂停状态。
   */
  public isPaused(): boolean {
    return this.isAnimatePaused;
  }

  public handleResize() {
    // ADR-006: 由 ViewportModule 统一处理完整 resize 流程
    viewportModule.handleResize(this.engine.ctx, this.container, this.renderer);

    // 相机配置：横竖屏切换时应用对应方向的完整参数（业务逻辑仍在 SceneManager）
    if (this.configManager.isNewCameraConfigFormat()) {
      const params = this.configManager.getActiveCameraParams();
      if (params) {
        this.applyCameraParams(params);
      }
    }
  }

  /**
   * 应用渲染分辨率缩放
   * 根据 renderSizeLimit 配置，对大分辨率屏幕做渲染降分辨率处理
   * canvas 通过 CSS scale 放大回原始视觉尺寸
   */
  private applyRenderScale(): void {
    const size = getElementSize(this.container || document.body);
    if (this.renderSizeLimit) {
      const maxArea = this.renderSizeLimit[0] * this.renderSizeLimit[1];
      this.rendererScale = Math.min(1, Math.sqrt(maxArea / (size.width * size.height)));
    } else {
      this.rendererScale = 1;
    }

    // canvas 用 CSS scale 放大回原始视觉尺寸
    this.renderer.domElement.style.transform = `scale(${1 / this.rendererScale})`;
    this.renderer.domElement.style.transformOrigin = '0 0';

    // 实际渲染尺寸 = 视口 × scale
    const width = size.width * this.rendererScale;
    const height = size.height * this.rendererScale;
    this.renderer.setSize(width, height);

    // 容器也要同步尺寸
    this.container.style.width = `${width}px`;
    this.container.style.height = `${height}px`;
    this.container.style.transformOrigin = '0 0';

    // 同步 label renderer
    this.labelRenderer.resize(width, height);

    if (this.rendererScale < 1) {
      console.log(
        `🖥️ 渲染缩放已应用: scale=${this.rendererScale.toFixed(4)}, renderSize=${width.toFixed(0)}x${height.toFixed(0)}`,
      );
    }
  }

  public updateJoystick(data: { x: number; y: number; distance: number; edgeRatio: number }) {
    if (this.characterManager) {
      this.characterManager.updateJoystick(data);
    }
  }

  public updateTouchDelta(delta: { x: number; y: number }) {
    if (this.characterManager) {
      this.characterManager.updateTouchDelta(delta);
    }
  }

  public updateCameraRotationSpeed(speed: number) {
    if (this.characterManager) {
      this.characterManager.updateCameraRotationSpeed(speed);
    }
  }

  public toggleRun(_isRunning: boolean) {
    if (this.characterManager) {
      this.characterManager.switchRunToggle();
    }
  }

  public setKeysPressed(keys: Record<string, boolean>) {
    this.keysPressed = keys;
  }

  public setJumpPressed(isPressed: boolean) {
    // 设置空格键状态来模拟跳跃，使用正确的键名
    this.keysPressed = { ...this.keysPressed, space: isPressed };
  }

  public getOrbitControls() {
    return this.orbitControlManager.getOrbitControls();
  }

  public getOrbitControlManager(): OrbitControlManager {
    return this.orbitControlManager;
  }

  public getCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  public getCharacter() {
    return this.characterManager;
  }

  public getRenderer(): THREE.WebGLRenderer {
    return this.renderer;
  }

  public getScene(): THREE.Scene {
    return this.scene;
  }

  /** 获取当前运行模式 */
  public getMode(): ViewerMode {
    return this.mode;
  }

  /** 获取创造模式管理器（仅在 creative 模式下可用） */
  public getCreativeModeManager(): CreativeModeManager | null {
    return this.creativeModeManager;
  }

  /**
   * 初始化创造模式（仅在 mode='creative' 时调用）
   * 创建 CreativeModeManager 并启动其子系统
   */
  private initCreativeMode(): void {
    if (!this.gaussianSplattingManager) {
      console.warn('⚠️ 创造模式初始化失败：GaussianSplattingManager 未就绪');
      return;
    }

    // 禁用 OrbitControls：创造模式使用 FlyCamera 自主控制相机，
    // OrbitControls 的事件监听器（左键/滚轮等）会与 FlyCamera 冲突。
    // 先将 OrbitControlManager 标记为手动激活状态（isActive=true, isManuallyActivated=true），
    // 这样后续鼠标 mousedown 事件不会触发 OrbitControlManager.activate() 重新启用 OrbitControls。
    this.orbitControlManager.activate(true);
    const orbitControls = this.orbitControlManager.getOrbitControls();
    if (orbitControls) {
      orbitControls.enabled = false;
      console.log('🎨 创造模式：已禁用 OrbitControls（OrbitControlManager 锁定为手动激活状态）');
    }

    this.creativeModeManager = new CreativeModeManager({
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      domElement: this.renderer.domElement,
      gaussianSplattingManager: this.gaussianSplattingManager,
    });
    this.creativeModeManager.init();
    console.log('🎨 CreativeModeManager 已初始化');
  }

  public getConfigManager(): ConfigManager {
    return this.configManager;
  }

  public getPhysicsWorldManager(): PhysicsWorldManager {
    return this.physicsWorldManager;
  }

  public getCollisionManager(): CollisionManager | null {
    return this.collisionManager;
  }

  public getDebugManager(): DebugManager {
    return this.debugManager;
  }

  public getGaussianSplattingManager(): GaussianSplattingManager | null {
    return this.gaussianSplattingManager;
  }

  public getNPCManager(): NPCManager {
    return this.npcManager;
  }

  /**
   * 获取当前角色信息
   */
  public getCharacterInfo(): CharacterModelInfo | null {
    return this.characterInfo || null;
  }

  /**
   * 切换角色模型
   * @param modelId 新模型的ID
   */
  public async switchCharacterModel(modelId: string): Promise<void> {
    if (!this.characterManager) {
      throw new Error('角色管理器未初始化');
    }

    try {
      console.log(`🔄 开始切换角色模型: ${modelId}`);

      // 保存当前角色状态
      const currentPosition = this.physicsWorldManager.getCharacterPosition();
      const currentKeys = { ...this.keysPressed };

      // 保存当前的动态配置
      const dynamicConfigs = this.characterManager.getDynamicModelConfigs();

      // 销毁当前角色
      this.characterManager.dispose();

      const orbitControls = this.orbitControlManager.getOrbitControls();
      if (!orbitControls) {
        throw new Error('OrbitControls 未初始化');
      }

      this.characterManager = new CharacterManager(
        this.scene,
        this.physicsWorldManager,
        new THREE.Vector3(currentPosition.x, currentPosition.y - 0.85, currentPosition.z), // 调整为模型位置
        orbitControls,
        this.camera,
        this.characterTargetHeight,
        this.cameraParamsOverride,
      );

      // 设置新模型的ID
      // this.characterManager.setModelId(modelId); // 移除这行，使用新的API

      // 恢复动态配置
      dynamicConfigs.forEach((config, _key) => {
        this.characterManager!.addDynamicModelConfig(config);
        this.npcManager.addDynamicModelConfig(config);
      });

      // 创建新角色（使用指定的模型ID）
      await this.characterManager.createCharacter({
        modelId,
        spawnPoint: new THREE.Vector3(currentPosition.x, currentPosition.y - 0.85, currentPosition.z),
        setAsActive: true,
      });

      // 重新设置弹簧臂碰撞检测
      this.setupSpringArmCollision();

      // 恢复按键状态
      this.keysPressed = currentKeys;

      console.log(`✅ 角色模型切换成功: ${modelId}`);
    } catch (error) {
      console.error(`❌ 角色模型切换失败: ${modelId}`, error);
      throw error;
    }
  }

  public dispose() {
    this._isRunning = false;

    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }

    // 清理返回按钮管理器
    this.backButtonManager?.dispose();
    this.backButtonManager = null;

    // v3.0.0：ECS 模块的 dispose 已转移到 WebEngine.dispose（由调用方驱动）。
    // SceneManager 仅清理自身持有的旧 Manager。

    // 清理创造模式管理器（必须在 gaussianSplattingManager 之前，ADR-005/RISK-DA004）
    this.creativeModeManager?.dispose();
    this.creativeModeManager = null;

    // 清理各个管理器
    this.physicsWorldManager.dispose();
    this.gaussianSplattingManager?.dispose();
    this.debugManager.dispose();
    this.terrainManager.dispose();
    this.configManager.dispose();
    this.npcManager.dispose();

    // 清理分块阴影接收体（必须在 collisionManager.dispose 之前）
    this.chunkShadowRoots.forEach((_root, moduleId) => this.removeChunkShadowReceiver(moduleId));
    this.chunkShadowRoots.clear();

    if (this.collisionManager) {
      this.collisionManager.dispose();
    }

    // 清理 4DGS 管理器
    this.gracia4DGSThreeJSManager?.dispose();
    this.gracia4DGSThreeJSManager = null;

    // 清理CSS2D标签渲染器
    this.labelRenderer.dispose();

    this.renderer.dispose();
    this.scene.clear();

    // EVOL-20260529-001：清空模块级单例引用，避免悬挂引用
    // 必须放在所有清理流程之后，避免清空后被其它清理逻辑反向访问
    if (_sceneManagerInstance === this) {
      _sceneManagerInstance = null;
    }
    thirdPartyController.dispose();
  }

  /**
   * 获取内部 CharacterManager 引用（EVOL-20260529-001）
   *
   * 供 audio-zone-module 等 ECS 模块通过 `getSceneManagerInstance()?.getCharacterManager()` 直读角色位置。
   * 过渡方案：character-manager 完成 ECS 化后，调用方应改用 `getModule(ctx, characterModule)`。
   *
   * @returns CharacterManager 实例；未 bootstrap 或 loadScene 完成前返回 null
   */
  public getCharacterManager(): CharacterManager | null {
    return this.characterManager;
  }

  /**
   * 动态设置 ToneMapping 类型
   * @param type ToneMapping 类型
   */
  public setToneMappingType(type: ToneMappingType): void {
    rendererModule.setToneMappingType(this.engine.ctx, type);
  }

  /**
   * 动态设置 ToneMapping 曝光度
   * @param exposure 曝光度（0-5）
   */
  public setToneMappingExposure(exposure: number): void {
    rendererModule.setToneMappingExposure(this.engine.ctx, exposure);
  }

  /**
   * 获取当前 ToneMapping 类型
   */
  public getToneMappingType(): ToneMappingType {
    return rendererModule.getToneMappingType(this.engine.ctx);
  }

  /**
   * 获取当前 ToneMapping 曝光度
   */
  public getToneMappingExposure(): number {
    return rendererModule.getToneMappingExposure(this.engine.ctx);
  }

  /**
   * 获取 EngineContext — 供外部（DebugPanel 等）调用 ECS 模块静态 API。
   *
   * v20260427 light-ecs-module（D2）：静态 API 范式要求首参 ctx（EVOL-20260423-005），
   * DebugPanel 等外部调用方通过 `webEngine.ctx` 取到 EngineContext，
   * 然后调用 `skyModule.setTurbidity(ctx, v)` / `cloudModule.setCount(ctx, v)` 等。
   *
   * ⚠️ 仅在 launch() 完成后调用模块 API 有效（此时 ctx.__modules 已填充所有模块 state）。
   *
   * v4.0.0：返回类型从 GameContext 改为 EngineContext（单 ctx 合并）。
   */
  public get ctx(): EngineContext {
    return this.engine.ctx;
  }

  /**
   * 注册场景就绪回调
   * 如果场景已就绪，则立即执行回调
   * @param callback 回调函数
   */
  public onSceneReady(callback: () => void): void {
    if (this._isSceneReady) {
      // 场景已就绪，立即执行
      callback();
    } else {
      // 场景未就绪，注册回调
      this._onSceneReadyCallbacks.push(callback);
    }
  }

  // ========== 主循环控制（驱动 SceneManager 自身 RAF 循环） ==========

  /**
   * 引擎是否正在运行
   */
  public get isRunning(): boolean {
    return this._isRunning;
  }

  /**
   * 启动主循环
   * 如果已在运行则忽略
   */
  public start(): void {
    if (this._isRunning) return;
    this._isRunning = true;
    this.animate();
  }

  /**
   * 暂停主循环
   */
  public pause(): void {
    this._isRunning = false;
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = 0;
    }
  }

  /**
   * 显示 Debug TorusKnot 网格
   */
  public showDebugTorusMesh(): void {
    // 如果已存在，直接返回
    if (this.debugTorusMesh) {
      console.log('⚠️ Debug TorusKnot 网格已存在');
      return;
    }

    // 创建 TorusKnot 几何体
    const geometry = new THREE.TorusKnotGeometry(0.5, 0.15, 100, 16);

    // 创建带有金属质感的标准材质，以展示 HDR 环境反射
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 1.0,
      roughness: 0.0,
      envMapIntensity: 1.0,
    });

    this.debugTorusMesh = new THREE.Mesh(geometry, material);
    this.debugTorusMesh.name = 'DebugTorusMesh';

    // 获取角色位置，将 Torus 放置在角色前方
    const characterPosition = this.physicsWorldManager?.getCharacterPosition();
    if (characterPosition) {
      this.debugTorusMesh.position.set(characterPosition.x, characterPosition.y + 1.5, characterPosition.z + 2);
    } else {
      // 默认位置
      this.debugTorusMesh.position.set(0, 2, 3);
    }

    this.scene.add(this.debugTorusMesh);
    console.log('✅ Debug TorusKnot 网格已显示');
  }

  /**
   * 隐藏 Debug TorusKnot 网格
   */
  public hideDebugTorusMesh(): void {
    if (this.debugTorusMesh) {
      this.scene.remove(this.debugTorusMesh);
      this.debugTorusMesh.geometry.dispose();
      (this.debugTorusMesh.material as THREE.Material).dispose();
      this.debugTorusMesh = null;
      console.log('✅ Debug TorusKnot 网格已隐藏');
    }
  }

  /**
   * 显示 Debug 球体（灰球和白球，用于 HDR 光照校准）
   * 灰球：RGB(128, 128, 128)，白球：RGB(255, 255, 255)
   * 两个球都是粗糙度为1，自发光为0
   */
  public showDebugSpheres(): void {
    // 如果已存在，直接返回
    if (this.debugSphereGray && this.debugSphereWhite) {
      console.log('⚠️ Debug 球体已存在');
      return;
    }

    // 创建球体几何体
    const geometry = new THREE.SphereGeometry(0.3, 32, 32);

    // 灰球材质 - RGB(128, 128, 128)，粗糙度1，自发光0
    const grayMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(128 / 255, 128 / 255, 128 / 255),
      metalness: 0,
      roughness: 1,
      emissive: new THREE.Color(0, 0, 0),
      emissiveIntensity: 0,
    });

    // 白球材质 - RGB(255, 255, 255)，粗糙度1，自发光0
    const whiteMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(1, 1, 1),
      metalness: 0,
      roughness: 1,
      emissive: new THREE.Color(0, 0, 0),
      emissiveIntensity: 0,
    });

    this.debugSphereGray = new THREE.Mesh(geometry.clone(), grayMaterial);
    this.debugSphereGray.name = 'DebugSphereGray';

    this.debugSphereWhite = new THREE.Mesh(geometry.clone(), whiteMaterial);
    this.debugSphereWhite.name = 'DebugSphereWhite';

    // 获取角色位置，将球体放置在角色两侧
    const characterPosition = this.physicsWorldManager?.getCharacterPosition();
    if (characterPosition) {
      // 灰球放在角色左侧
      this.debugSphereGray.position.set(characterPosition.x - 1, characterPosition.y + 1, characterPosition.z);
      // 白球放在角色右侧
      this.debugSphereWhite.position.set(characterPosition.x + 1, characterPosition.y + 1, characterPosition.z);
    } else {
      // 默认位置
      this.debugSphereGray.position.set(-1, 1.5, 0);
      this.debugSphereWhite.position.set(1, 1.5, 0);
    }

    this.scene.add(this.debugSphereGray);
    this.scene.add(this.debugSphereWhite);
    console.log('✅ Debug 球体已显示（灰球 RGB128 + 白球 RGB255）');
  }

  /**
   * 隐藏 Debug 球体
   */
  public hideDebugSpheres(): void {
    if (this.debugSphereGray) {
      this.scene.remove(this.debugSphereGray);
      this.debugSphereGray.geometry.dispose();
      (this.debugSphereGray.material as THREE.Material).dispose();
      this.debugSphereGray = null;
    }
    if (this.debugSphereWhite) {
      this.scene.remove(this.debugSphereWhite);
      this.debugSphereWhite.geometry.dispose();
      (this.debugSphereWhite.material as THREE.Material).dispose();
      this.debugSphereWhite = null;
    }
    console.log('✅ Debug 球体已隐藏');
  }

  // ========== v2.5.0 (DEC-20260427-001 D7) HDRI API 全量迁移到 HdriModule ==========
  // 已删除 12 个 public API（外部调用改用 hdriModule.xxx(ctx, ...) 实例 API）：
  //   loadDebugUltraHDR / removeDebugUltraHDR
  //   setEnvironmentIntensity / getEnvironmentIntensity
  //   setHDRIBackground / isHDRIBackgroundEnabled
  //   setBackgroundBlurriness / getBackgroundBlurriness
  //   setBackgroundIntensity / getBackgroundIntensity
  //   getHDRIConfig / hasHDRIEnvironment
  // 调用方迁移：
  //   - SDK 内部：通过 LightModule.init 按 lighting.hdri 字段存在性自动 register HdriModule
  //   - 外部调用：DebugPanel.vue 改用 hdriModule.xxx(ctx, ...) 实例 API（D6）
  // 关联文档：04_design_tech-design.md v1.2.0 §8/§10 ADR-8 task-breakdown.md v1.2.0 D7
  //

  // ========== v20260427-light-ecs-module（Phase 10 D1 Breaking 删除）==========
  // 已下方法/字段全部 Breaking 删除（迁移到 SkyModule / CloudModule 静态 API）：
  //   Sky 13 方法：enableSky / disableSky / isSkyEnabled / setSkyTurbidity / getSkyTurbidity /
  //                setSkyRayleigh / getSkyRayleigh / setSkyMieCoefficient / getSkyMieCoefficient /
  //                setSkyMieDirectionalG / getSkyMieDirectionalG / setSkyElevation / getSkyElevation /
  //                setSkyAzimuth / getSkyParams / setSkyParams + private updateSkyUniforms
  //   Cloud 14 方法：enableCloud / disableCloud / isCloudEnabled /
  //                  setCloudCount / setCloudHeight / setCloudHeightVariation / setCloudSpread /
  //                  setCloudOpacity / setCloudScale / setCloudColor / setCloudSpeed / setCloudAnimate /
  //                  getCloudParams / setCloudParams + private updateCloudAnimation /
  //                  createCloudGroup / removeCloudGroup / generateCloudTexture
  //   Common：private parseColorValue（已抽到 light/color-utils.ts）
  // 调用方迁移：
  //   - SDK 内部：通过 LightModule/SkyModule/CloudModule.init 自动注册（B1+B2..B5）
  //   - 外部调用：DebugPanel.vue 改用 skyModule.setX(ctx, v) / cloudModule.setX(ctx, v) 实例 API（D2）
  // 关联文档：04_design_tech-design.md ADR-2/ADR-6 / RISK-DA001 用户决策 B（Breaking）
  //

  /**
   * 应用摄像机参数到当前摄像机和控制器
   * @param params 要应用的摄像机参数
   */
  private applyCameraParams(params: CameraParamsConfig): void {
    // 更新 FOV
    if (params.fov !== undefined) {
      this.camera.fov = params.fov;
    }

    // 更新 near/far
    if (params.near !== undefined) {
      this.camera.near = params.near;
    }
    if (params.far !== undefined) {
      this.camera.far = params.far;
    }

    this.camera.updateProjectionMatrix();

    // 更新 OrbitControls 极角限制
    const orbitControls = this.orbitControlManager.getOrbitControls();
    if (orbitControls) {
      if (params.maxPolarAngle !== undefined) {
        orbitControls.maxPolarAngle = THREE.MathUtils.degToRad(params.maxPolarAngle);
      }
      if (params.minPolarAngle !== undefined) {
        orbitControls.minPolarAngle = THREE.MathUtils.degToRad(params.minPolarAngle);
      }
    }

    // 更新摄像机距离覆盖
    const override: CameraParamsOverride = {};
    if (params.cameraDistance !== undefined) {
      override.distance = params.cameraDistance;
    } else if (params.springArmMaxDistance !== undefined) {
      override.distance = params.springArmMaxDistance;
    }
    if (params.lookAtOffsetX !== undefined) {
      override.lookAtOffsetX = params.lookAtOffsetX;
    }
    if (params.lookAtOffsetY !== undefined) {
      override.lookAtOffsetY = params.lookAtOffsetY;
    }
    if (params.lookAtOffsetZ !== undefined) {
      override.lookAtOffsetZ = params.lookAtOffsetZ;
    }
    if (Object.keys(override).length > 0) {
      this.cameraParamsOverride = override;
    }

    // 更新弹簧臂配置
    if (this.characterManager) {
      const springArmConfig: Record<string, number | boolean> = {};
      if (params.springArmMaxDistance !== undefined) {
        springArmConfig.targetArmLength = params.springArmMaxDistance;
      }
      if (params.springArmMinDistance !== undefined) {
        springArmConfig.minArmLength = params.springArmMinDistance;
      }
      if (params.springArmProbeRadius !== undefined) {
        springArmConfig.probeRadius = params.springArmProbeRadius;
      }
      if (params.springArmCollisionEnabled !== undefined) {
        springArmConfig.enableCollision = params.springArmCollisionEnabled;
      }
      if (params.springArmRecoverySpeed !== undefined) {
        springArmConfig.collisionRecoverySpeed = params.springArmRecoverySpeed;
      }
      if (params.springArmShrinkSpeed !== undefined) {
        springArmConfig.collisionShrinkSpeed = params.springArmShrinkSpeed;
      }
      if (Object.keys(springArmConfig).length > 0) {
        this.characterManager.updateSpringArmConfig(springArmConfig);
      }
    }

    console.log('📷 摄像机参数已应用:', JSON.stringify(params));
  }

  /**
   * 触发场景就绪事件（内部使用）
   */
  private triggerSceneReady(): void {
    this._isSceneReady = true;
    console.log('🎉 场景就绪，触发回调...');
    this._onSceneReadyCallbacks.forEach((callback) => callback());
    this._onSceneReadyCallbacks = []; // 清空回调列表
  }

  /**
   * 解析颜色值
   * v2.5.0 (DEC-20260427-001 D7)：parseColor 仅被 createPointLight 使用，已随之迁移到 PointLightModule（light/point-light/point-light-module.ts createPointLight 内联实现）。
   */

  /**
   * 加载 HDRI 环境贴图
   * v2.5.0 (DEC-20260427-001 D7)：已迁移到 HdriModule（light/hdri/hdri-module.ts），
   *   含 loadHDRI / loadRGBEHDR / loadUltraHDR / loadFastHDR 4 个 loader（改造为 Promise 返回）。
   *   原 SDK 内部调用点（setupLights）已删除；hdriModule.init 在 lighting.hdri 字段存在时自动加载。
   */

  /**
   * 创建方向光
   * v20260427 light-ecs-module（D1）：已迁移到 DirectionalModule（light/directional/directional-module.ts），删除原 private createDirectionalLight。
   */

  /**
   * 创建点光源
   * v2.5.0 (DEC-20260427-001 D7)：已迁移到 PointLightModule（light/point-light/point-light-module.ts createPointLight 纯函数），
   *   由 pointLightModule.init 在 lighting.points 字段存在且非空时遍历创建。
   */

  /**
   * 创建默认方向光（兼容无配置情况）
   * v20260427 light-ecs-module（D1）：已由 DirectionalModule/AmbientModule 通过默认值托管（lighting 子字段缺省即不 register），删除原兜底实现。
   */

  private async loadScene() {
    try {
      console.log(`🚀 开始加载所有模型和资源... (mode=${this.mode})`);

      // 0. 加载配置文件
      await this.loadConfig();

      // 1. 设置光照
      // v2.5.0 (DEC-20260427-001 D7)：setupLights 入口已彻底删除。
      //   光照（ambient/directional/sky/cloud/hdri/pointLight）全部由 LightModule.init 自治：
      //   按 lighting 子字段存在性决策 register 各 ECS 子模块（HdriModule/AmbientModule/SkyModule/
      //   DirectionalModule/PointLightModule/CloudModule），LightModule 在 bootstrap 阶段已注册。

      // 1.1 设置 ToneMapping（直接调底层，避免无意义的中间转发层）
      // 后处理接管时（postProcessingComposer 非空）：色调映射由 postProcessingModule 全权管理
      //（renderer.toneMapping 已置 NoToneMapping、exposure 由 pmndrsToneMapping.exposure 接管），
      // 此处必须跳过，否则 setupToneMapping 会用原生默认值覆盖后处理设置（如 exposure 被刷回 1.0）。
      if (!this.postProcessingComposer) {
        const tone = this.configManager.getToneMappingConfig()?.toneMapping;
        rendererModule.setupToneMapping(this.engine.ctx, tone?.type || 'None', tone?.exposure ?? 1.0);
      }

      // 2. 设置摄像机初始位置
      this.setupInitialCamera();

      // 2. 加载高斯点云
      const gaussianLoadPromise = this.loadGaussianSplatsStep();

      // 3. 加载场景碰撞模型
      await this.loadSceneCollision();

      // 4. 加载地形
      await this.loadTerrain();

      if (this.mode === 'viewer') {
        // === 浏览模式：完整流程 ===

        // 5. 加载角色模型
        await this.loadCharacter();

        // 6. 必须等高斯链初始化到位（preload / springArm / NPC 都依赖它）
        await gaussianLoadPromise;
        // 6. 开启预加载最近的高斯点云, 需要在人物出现之后再开启
        this.gaussianSplattingManager?.setEnablePreloadNearest(true);

        // 7. 设置弹簧臂碰撞
        this.setupSpringArmCollision();

        // 8. 加载NPC
        await this.loadNPCs();
      } else if (this.mode === 'creative') {
        // === 创造模式：跳过角色/NPC/弹簧臂，初始化 CreativeModeManager ===
        console.log('🎨 创造模式：跳过角色/NPC 加载，初始化 CreativeModeManager');

        // 设置相机位置作为场景动态加载的触发源（替代角色位置）
        this.gaussianSplattingManager?.setPositionProvider(() => this.camera.position.clone());

        // 开启高斯泼溅预加载（基于相机位置进行区域检测和预加载）
        this.gaussianSplattingManager?.setEnablePreloadNearest(true);

        // 初始化创造模式管理器
        this.initCreativeMode();
      }

      console.log('✅ 所有模型和资源加载完成！');

      // 9. 初始化第三方控制器与区域交互检查器
      // —— 时序约束：必须在 await gaussianLoadPromise 之后执行，确保高斯泼溅首块已加载，
      //    interactionZones 的位置判断（往往依赖高斯地块所在世界坐标）才有意义。
      // —— 与 NPC 状态检查器复用 interactionStateChecker 槽位（NPC 与区域交互二选一场景下足够）。
      setTimeout(() => {
        thirdPartyController.init(this.configManager.getConfig()!, this.scene);
        this.installZoneInteractionChecker();
        this.installZoneCollisions();
      }, 800);

      // 10. 触发场景就绪事件
      this.triggerSceneReady();
    } catch (error) {
      console.error('❌ 模型加载失败:', error);
    }
  }

  /**
   * 步骤0: 加载配置文件并初始化相关设置
   */
  private async loadConfig(): Promise<void> {
    console.log('⚙️ 第0步: 加载项目配置...');
    await this.configManager.loadConfig();

    // 更新角色出生变换（位置和旋转）
    const playerConfig = this.configManager.getPlayerInitialConfig();
    this.characterSpawnTransform = {
      position: { x: playerConfig.position.x, y: playerConfig.position.y, z: playerConfig.position.z },
      rotation: { x: playerConfig.rotation.x, y: playerConfig.rotation.y, z: playerConfig.rotation.z },
    };
    console.log(
      `🎮 角色出生变换已更新: 位置(${this.characterSpawnTransform.position!.x}, ${this.characterSpawnTransform.position!.y}, ${this.characterSpawnTransform.position!.z}), 旋转(${this.characterSpawnTransform.rotation!.x}, ${this.characterSpawnTransform.rotation!.y}, ${this.characterSpawnTransform.rotation!.z})`,
    );

    // 如果没有外部传入的 characterInfo，检查配置文件中的角色配置
    if (!this.characterInfo) {
      // 优先使用 characterId（预设角色ID）
      const characterId = this.configManager.getCharacterId();
      if (characterId) {
        const presetCharacter = LocalModelConfig.models.find((model) => model.id === characterId);
        if (presetCharacter) {
          this.characterInfo = presetCharacter;
          console.log(`🎭 使用配置文件中的预设角色: ${presetCharacter.name} (ID: ${characterId})`);
        } else {
          console.warn(`⚠️ 未找到配置文件中指定的预设角色 ID: ${characterId}，将尝试使用 model 配置`);
        }
      }

      // 如果没有 characterId 或未找到对应角色，则使用 model 配置
      if (!this.characterInfo) {
        const playerModelConfig = this.configManager.getPlayerModelConfig();
        if (playerModelConfig) {
          this.characterInfo = this.buildCharacterInfoFromPlayerModelConfig(playerModelConfig);
          console.log(`🎭 从配置文件加载玩家模型: ${playerModelConfig.url}`);
        }
      }
    }

    // 读取是否隐藏角色配置
    this.hideCharacter = this.configManager.getHideCharacter();
    if (this.hideCharacter) {
      console.log('🎭 配置中设置了隐藏角色模型');
    }

    // 更新摄像机参数覆盖（来自配置）
    const cameraConfig = this.configManager.getCameraConfig();
    console.log('📷 摄像机配置原始数据:', JSON.stringify(cameraConfig));

    if (this.configManager.isNewCameraConfigFormat()) {
      const activeConfig = this.configManager.getActiveCameraConfig();
      if (activeConfig) {
        const isLandscape = window.innerWidth > window.innerHeight;
        const params = isLandscape ? activeConfig.landscape : activeConfig.portrait;
        console.log(`📷 使用相机配置: ${activeConfig.name || activeConfig.id} (${isLandscape ? '横屏' : '竖屏'})`);

        // 应用参数
        this.applyCameraParams(params);
      }
    }

    // 更新渲染器设置
    const rendererConfig = this.configManager.getRendererConfig();
    this.renderer.setPixelRatio(rendererConfig.scale);
    console.log(`🖥️ 渲染器缩放已设置: ${rendererConfig.scale}`);

    // 读取 renderSize 配置并应用渲染分辨率缩放
    const gsConfig = this.configManager.getGaussianSplattingConfig();
    if (gsConfig?.gaussianSplats3DOption?.renderSize) {
      this.renderSizeLimit = gsConfig.gaussianSplats3DOption.renderSize;
      console.log(`🖥️ renderSize 配置已读取: ${this.renderSizeLimit[0]}x${this.renderSizeLimit[1]}`);
      this.applyRenderScale();
    }

    // 等待物理世界初始化
    await this.physicsWorldManager.waitForInitialization();

    // 设置物理世界到debug管理器
    this.debugManager.setPhysicsWorldManager(this.physicsWorldManager);
  }

  /**
   * 安装区域交互状态检查器
   *
   * 与 NPC interactionStateChecker 不同：
   *   - NPC 交互检查器由 setupNPCInteractionCallbacks 安装，监听 npcSystemManager.isInteracting
   *   - 区域交互检查器由 thirdPartyController 驱动，每帧检测玩家世界坐标是否进入 InteractionZone
   *
   * 当前实现：覆盖 interactionStateChecker（NPC 与区域二选一场景下足够）；
   * 若未来需要并存，应在 animate() 中改为分别调用两个独立的 checker 字段。
   */
  private installZoneInteractionChecker(): void {
    // 没有配置任何 zone 时，不安装 checker，避免每帧空转
    const zones = this.configManager.getConfig()?.interactionZones;
    if (
      !zones ||
      (Array.isArray(zones) && zones.length === 0) ||
      (!Array.isArray(zones) && Object.keys(zones).length === 0)
    ) {
      return;
    }
    // 没有提供区域对话框 ref 时，仍然安装 checker（仅打日志），便于上层调试
    this.interactionStateChecker = () => {
      if (!this.characterManager) return;
      const ids = this.characterManager.getAllCharacterIds();
      if (!ids?.length) return;
      const character = this.characterManager.getCharacter(ids[0]);
      const position = character?.getPosition();
      if (!position) return;
      // 由 thirdPartyController 内部的 ZoneInteractionDialog 处理对话框显示
      thirdPartyController.checkInteractionZone(position);
    };
  }

  /**
   * 为每个 InteractionZone 加载的模型在 (geometryPos + modelPos) 处创建一个静态胶囊碰撞体，
   * 让玩家走过来时被挡住、不会穿过 NPC 模型。
   *
   * 设计要点：
   *   - 不依赖 sandbox（gs-thirdparty-script）的 GLB 加载完成。配置里位置已知，直接预先建即可。
   *   - 用 `createStaticRigidBody`（fixed body）：玩家撞了不会推动，比 dynamic 更稳。
   *   - 半径/高度用一组适合"人形 NPC"的默认值（半径 0.4m / 圆柱段高度 1.0m，整体高度约 1.8m），
   *     胶囊底部对齐 zone 地面 = `geometryPos.y + modelPos.y`，胶囊中心 y 上浮 (h/2 + r)。
   *   - 句柄缓存到 zoneCollisionHandles，便于 dispose 时统一清理。
   *
   * 与 NPC 主刚体（NPCManager.createDynamicRigidBody）相互独立：sandbox 加载的 NPC 没走 NPCManager，
   * 所以这里需要单独建一组挡墙；后续若把 sandbox NPC 收编到 NPCManager，可移除本方法。
   */
  private zoneCollisionHandles: number[] = [];
  private installZoneCollisions(): void {
    const zonesConfig = this.configManager.getConfig()?.interactionZones;
    if (!zonesConfig) return;
    // 转换为数组格式（支持新旧两种格式）
    const zones = Array.isArray(zonesConfig) ? zonesConfig : Object.values(zonesConfig);
    if (zones.length === 0) return;

    // 幂等：若已建过，先清理旧的（防御性处理热更新 / 重复调用）
    if (this.zoneCollisionHandles.length) {
      for (const h of this.zoneCollisionHandles) {
        this.physicsWorldManager.removeRigidBodyByHandle(h);
      }
      this.zoneCollisionHandles = [];
    }

    // 默认胶囊参数（适合人形 NPC，足以阻挡玩家胶囊）；可被 zone.modelCollision 覆盖
    const DEFAULT_RADIUS = 0.4;
    const DEFAULT_HEIGHT = 1.0; // 胶囊圆柱段长度（不含两端半球）

    for (const zone of zones) {
      // modelCollisionEnable 默认 true，显式 false 才跳过该 zone 的碰撞体
      if (zone.modelCollisionEnable === false) continue;

      // 读取 zone 基础位置：优先 geometryTransform，回退 geometryPos
      const gt = zone.geometryTransform;
      const geoBase = gt?.position ?? zone.geometryPos ?? [];
      const gx = geoBase[0] || 0, gy = geoBase[1] || 0, gz = geoBase[2] || 0;

      // 读取模型偏移：优先 modelTransform.position，回退 modelPos
      const mt = zone.modelTransform;
      const modelOffset = mt?.position ?? zone.modelPos ?? [];
      const mx = modelOffset[0] || 0, my = modelOffset[1] || 0, mz = modelOffset[2] || 0;

      // 读取碰撞体配置，覆盖默认值
      const collision = zone.modelCollision;
      const RADIUS = collision?.radius ?? DEFAULT_RADIUS;
      const CYLINDER_HEIGHT = collision?.height ?? DEFAULT_HEIGHT;
      const ct = collision?.transform;
      const collOffset = ct?.position ?? collision?.position ?? [];
      const ox = collOffset[0] || 0, oy = collOffset[1] || 0, oz = collOffset[2] || 0;
      const TOTAL_HALF = CYLINDER_HEIGHT / 2 + RADIUS; // 整体半高

      // 胶囊中心位置：基础位置 + 模型偏移 + 碰撞偏移
      const center = new THREE.Vector3(gx + mx + ox, gy + my + TOTAL_HALF + oy, gz + mz + oz);

      const handle = this.physicsWorldManager.createStaticRigidBody(center, RADIUS, CYLINDER_HEIGHT);
      this.zoneCollisionHandles.push(handle);

      console.log(
        `🧱 InteractionZone 胶囊碰撞体: model=${zone.model} center=(${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}) r=${RADIUS} h=${CYLINDER_HEIGHT}`,
      );
    }
  }

  /**
   * 从玩家模型配置构建 CharacterModelInfo
   * 支持 .glb 和 .fbx 格式
   */
  private buildCharacterInfoFromPlayerModelConfig(config: PlayerModelConfig): CharacterModelInfo {
    // 从URL提取文件名和确定模型类型
    const modelUrl = config.url;
    const fileName = modelUrl.split('/').pop() || 'config_model';
    const fileExtension = fileName.split('.').pop()?.toLowerCase();

    // 验证模型格式
    if (fileExtension !== 'glb' && fileExtension !== 'fbx') {
      console.warn(`⚠️ 不支持的模型格式: ${fileExtension}，仅支持 .glb 和 .fbx`);
    }

    // 使用配置中的 name，如果没有则从文件名提取
    const modelName = config.name || fileName.replace(/\.[^/.]+$/, '');
    const modelId = `config_${modelName.replace(/\s+/g, '_')}`;
    console.log(`📁 配置模型: ${modelName} (${fileExtension}), ID: ${modelId}`);

    // 构建动画配置
    let animConfig: CharacterModelInfo['anim'];
    if (config.anim) {
      animConfig = {
        isBuiltIn: config.anim.isBuiltIn,
        animations: {
          Idle: this.convertAnimationInfo(config.anim.animations.Idle),
          Walking: this.convertAnimationInfo(config.anim.animations.Walking),
          Running: this.convertAnimationInfo(config.anim.animations.Running),
          Falling: this.convertAnimationInfo(config.anim.animations.Falling),
          Jumping: this.convertAnimationInfo(config.anim.animations.Jumping),
        },
      };
    }

    return {
      id: modelId,
      name: modelName,
      describe: '从配置文件加载的角色模型',
      imagePath: config.imagePath || '',
      modelFilePath: modelUrl,
      modelTexture: config.modelTexture,
      transform: config.transform
        ? {
            position: config.transform.position,
            rotation: config.transform.rotation,
            scale: config.transform.scale,
          }
        : undefined,
      anim: animConfig,
      targetHeight: config.targetHeight,
      transparentMaterialPolicy: config.transparentMaterialPolicy
        ? {
            enabled: config.transparentMaterialPolicy.enabled,
            defaults: config.transparentMaterialPolicy.defaults
              ? {
                  transparent: config.transparentMaterialPolicy.defaults.transparent,
                  alphaTest: config.transparentMaterialPolicy.defaults.alphaTest,
                  depthWrite: config.transparentMaterialPolicy.defaults.depthWrite,
                }
              : undefined,
            materials: config.transparentMaterialPolicy.materials?.map((materialRule) => ({
              name: materialRule.name,
              transparent: materialRule.transparent,
              alphaTest: materialRule.alphaTest,
              depthWrite: materialRule.depthWrite,
            })),
          }
        : undefined,
    };
  }

  /**
   * 转换动画信息格式
   */
  private convertAnimationInfo(
    info: { url?: string; animationIdx?: number; animationName?: string } | string | undefined,
  ): { url: string; animationIdx: number } | string {
    if (!info) return '';
    if (typeof info === 'string') return info;
    return {
      url: info.url || '',
      animationIdx: info.animationIdx ?? 0,
    };
  }

  /**
   * 步骤1: 根据角色出生点设置摄像机初始位置
   * 使用与 CharacterCameraManager.updateCameraTarget 相同的计算逻辑
   */
  private setupInitialCamera(): void {
    console.log('📷 第1步: 设置摄像机初始位置.');

    // 根据角色高度计算正确的摄像机参数（传入配置覆盖）
    const capsuleManager = new CapsuleManager(this.characterTargetHeight, false, this.cameraParamsOverride);
    const cameraParams = capsuleManager.getCameraParams();

    const spawnPos = this.characterSpawnTransform.position!;
    const spawnRot = this.characterSpawnTransform.rotation!;

    // 使用角色初始旋转的 Y 轴作为 cameraYaw
    // 旋转值通常是角度，需要转换为弧度
    const cameraYaw = THREE.MathUtils.degToRad(spawnRot.y);

    // 使用与 CharacterCameraManager.updateCameraTarget 相同的计算逻辑
    const initialCameraPosition = new THREE.Vector3(
      spawnPos.x - Math.sin(cameraYaw) * cameraParams.distance,
      spawnPos.y + cameraParams.height,
      spawnPos.z - Math.cos(cameraYaw) * cameraParams.distance,
    );

    this.camera.position.copy(initialCameraPosition);
    console.log(
      `📷 摄像机位置已更新: (${this.camera.position.x.toFixed(2)}, ${this.camera.position.y.toFixed(2)}, ${this.camera.position.z.toFixed(2)})`,
    );
    console.log(
      `📷 摄像机参数: height=${cameraParams.height}, distance=${cameraParams.distance}, lookAtOffsetY=${cameraParams.lookAtOffsetY}, lookAtOffsetZ=${cameraParams.lookAtOffsetZ}, yaw=${cameraYaw.toFixed(2)}rad`,
    );

    // 更新 OrbitControls 的距离限制和 target
    const orbitControls = this.orbitControlManager.getOrbitControls();
    if (orbitControls) {
      // 更新距离限制
      this.orbitControlManager.updateDistanceLimits(cameraParams.distance);

      // 更新 target 为角色注视点（含三轴偏移）
      const lookAtTarget = new THREE.Vector3(spawnPos.x, spawnPos.y + cameraParams.lookAtOffsetY, spawnPos.z);
      // Z轴偏移（前后方向）
      if (cameraParams.lookAtOffsetZ !== 0) {
        const forwardX = -Math.sin(cameraYaw);
        const forwardZ = -Math.cos(cameraYaw);
        lookAtTarget.x += forwardX * cameraParams.lookAtOffsetZ;
        lookAtTarget.z += forwardZ * cameraParams.lookAtOffsetZ;
      }
      // X轴偏移（横向）
      if (cameraParams.lookAtOffsetX !== 0) {
        const rightX = Math.cos(cameraYaw);
        const rightZ = -Math.sin(cameraYaw);
        lookAtTarget.x += rightX * cameraParams.lookAtOffsetX;
        lookAtTarget.z += rightZ * cameraParams.lookAtOffsetX;
      }
      orbitControls.target.copy(lookAtTarget);
      orbitControls.update();
    }
  }

  /**
   * 步骤2: 加载高斯点云, 在
   */
  private async loadGaussianSplatsStep(): Promise<void> {
    return new Promise<void>((resolve) => {
      void (async () => {
        console.log('✨ 第2步: 加载高斯点云...');
        await this.loadGaussianSplats({
          onScenesProgress: (sceneUrl, progress) => {
            console.log(`📦 高斯点云加载进度: ${sceneUrl} - ${Math.floor(progress * 100)}%`);
          },
          onFirstSceneProgress: (_sceneUrl, progress) => {
            // console.log(`📦 第一个高斯点云场景加载进度: ${sceneUrl} - ${Math.round(progress * 100)}%`);
            if (progress >= 0 && !this.firstGaussianSplatIsLoaded) {
              this.firstGaussianSplatIsLoaded = true;
              resolve();
            }
          },
        });
        if (!this.gaussianAutoLoad) {
          resolve();
        }
      })();
    });
  }

  /**
   * 步骤3: 加载场景碰撞模型
   *
   * 加载优先级：
   *   1. Region-Replace collision_name（独立 fetch region-replace-config.json）
   *   2. meta.json collision（Legacy / Chunked）
   * 两者都不存在时跳过，后续 loadTerrain 会加载默认平面地形。
   */
  private async loadSceneCollision(): Promise<void> {
    console.log('📦 第3步: 加载场景碰撞模型...');
    this.collisionManager = new CollisionManager(this.scene, this.physicsWorldManager);

    try {
      // ═══════════ 路径 A：region-replace collision_name ═══════════
      const regionModules = await this.tryLoadRegionCollisionModules();
      if (regionModules && regionModules.length > 0) {
        const playerConfig = this.configManager.getPlayerInitialConfig();
        const spawnPos = new THREE.Vector3(
          playerConfig.position.x,
          playerConfig.position.y,
          playerConfig.position.z,
        );
        await this.collisionManager.initRegionMode(regionModules, spawnPos);
        this.registerCollisionChunkChangedHandler();
        console.log(`✅ region-replace 碰撞路径：${regionModules.length} 个碰撞模块`);

        // Phase2：补齐碰撞体阴影接收调用链
        const hasShadowModule = this.engine.getRegisteredModule('shadow');
        if (hasShadowModule) {
          await shadowModule.setupLightMesh(this.ctx, {
            //@ts-ignore
            collision: { cloneAsLightMesh: true }, // region-replace 没有单一的 collision config
            collisionRoot: this.collisionManager.getCollisionModel(),
            shadow: this.configManager.getLightingConfig()?.shadow,
          });
        }
        return;
      }

      // ═══════════ 路径 B：meta.json collision（Legacy / Chunked）═══════════
      const collisionConfig = this.configManager.getCollisionConfig();
      if (!collisionConfig) return;
      if (isChunkedCollision(collisionConfig)) {
        // 分块模式：传入角色出生点用于首屏块预定位
        const playerConfig = this.configManager.getPlayerInitialConfig();
        const spawnPos = new THREE.Vector3(
          playerConfig.position.x,
          playerConfig.position.y,
          playerConfig.position.z,
        );
        await this.collisionManager.loadSceneCollisionFromUrl(collisionConfig, spawnPos);

        // 注册块变化回调（Fallback 弹簧臂刷新 + 分块阴影同步）
        this.registerCollisionChunkChangedHandler();
        // 初始同步：为已加载的分块创建阴影接收体
        this.syncChunkShadows();
      } else {
        // Legacy 模式：整体加载
        await this.collisionManager.loadSceneCollisionFromUrl(collisionConfig);
      }

      // Phase2：补齐碰撞体阴影接收调用链。
      // 说明：collisionManager 维护的是已遍历收集的 mesh 列表（含子网格），
      // 逐个 applyShadow(cast=false, receive=true) 可确保碰撞体只接收阴影不投射阴影。
      const hasShadowModule = this.engine.getRegisteredModule('shadow');
      if (!hasShadowModule) {
        console.warn('[SceneManager] shadow 模块未注册，跳过碰撞体 receiveShadow 应用');
        return;
      }

      await shadowModule.setupLightMesh(this.ctx, {
        collision: collisionConfig,
        collisionRoot: this.collisionManager.getCollisionModel(),
        shadow: this.configManager.getLightingConfig()?.shadow,
      });
    } catch (error) {
      console.warn('⚠️ 场景碰撞加载失败，已降级为无碰撞继续后续流程:', error);
      this.collisionManager?.dispose();
      this.collisionManager = null;
    }
  }

  /**
   * 从 region-replace-config.json 中提取带 collision_name 的模块，
   * 转换为 CollisionModule[] 格式。
   *
   * 独立 fetch，不依赖 GS 策略层的加载状态。
   * 与 RegionReplaceStrategy 完全解耦，仅共享同一份 config 文件。
   *
   * @returns CollisionModule[] 或 null（无 region-replace 配置或无 collision_name）
   */
  private async tryLoadRegionCollisionModules(): Promise<CollisionModule[] | null> {
    try {
      const gsConfig = this.configManager.getGaussianSplattingConfig();
      const configPath = gsConfig?.regionReplaceConfigPath;
      if (!configPath) return null;

      console.log('🔍 检测到 region-replace 配置，检查 collision_name...');
      const response = await fetch(configPath);
      if (!response.ok) {
        console.warn(`⚠️ 无法加载 region-replace 配置: ${response.statusText}`);
        return null;
      }

      const regionConfig: {
        baseUrl?: string;
        modules?: Array<{
          name: string;
          transform: { position: [number, number, number]; rotation: number[]; scale: [number, number, number] };
          bounds: { x: number; y: number; z: number };
          collision_name?: string[];
        }>;
      } = await response.json();

      if (!regionConfig.modules?.length) return null;

      // 解析 baseUrl：相对路径基于 config 文件所在目录
      let baseUrl = this.resolveRegionCollisionBaseUrl(regionConfig.baseUrl || './', configPath);
      // 确保 baseUrl 以 / 结尾（new URL('../', base) 的 base 必须有尾部斜杠表示目录语义）
      if (!baseUrl.endsWith('/')) baseUrl += '/';

      // 过滤有 collision_name 的模块，转换为 CollisionModule[]
      const modules: CollisionModule[] = [];
      for (const m of regionConfig.modules) {
        if (!m.collision_name?.length) continue;

        // 每个 GLB 文件作为一个独立 CollisionModule
        for (let i = 0; i < m.collision_name.length; i++) {
          const collisionPath = m.collision_name[i];
          const url = this.resolveRegionCollisionBaseUrl(collisionPath, baseUrl);
          const uniqueId = m.collision_name.length > 1 ? `${m.name}_${i}` : m.name;


          modules.push({
            id: uniqueId,
            file: url, // 完整 URL，不需要 baseUrl 再拼接
            center: [
              m.transform.position[0],
              m.transform.position[1],
              m.transform.position[2],
            ],
            size: [m.bounds.x, m.bounds.z, m.bounds.y],
            rotation: [0, 0, 0], // region-replace 模块通常无旋转
          });
        }
      }

      return modules.length > 0 ? modules : null;
    } catch (error) {
      console.warn('⚠️ 获取 region-replace collision 模块失败，降级到 meta.json collision:', error);
      return null;
    }
  }

  /**
   * 解析 region-replace 碰撞 GLB 的 baseUrl
   * 规则与 RegionReplaceStrategy.resolveUrl 一致：
   *   - 绝对 URL 原样返回
   *   - 相对路径基于 config 文件所在目录解析
   */
  private resolveRegionCollisionBaseUrl(baseUrl: string, configPath: string): string {
    if (/^(https?:\/\/|data:|blob:)/i.test(baseUrl)) return baseUrl;

    const configDir = configPath.substring(0, configPath.lastIndexOf('/') + 1);
    try {
      return new URL(baseUrl, configDir).href;
    } catch {
      return configDir + baseUrl;
    }
  }

  /**
   * 步骤4: 加载地形
   */
  private async loadTerrain(): Promise<void> {
    console.log('🏔️ 第4步: 加载地形...');
    const rendererConfig = this.configManager.getRendererConfig();
    const terrainConfig = this.configManager.getTerrainConfig();
    const collisionConfig = this.configManager.getCollisionConfig();

    if (terrainConfig) {
      const terrainPhysics = await this.physicsWorldManager.loadTerrain(terrainConfig.url, terrainConfig.unrealConfig, {
        friction: 0.8,
        restitution: 0.1,
        debug: rendererConfig.debugger,
      });

      // 自动启用地形碰撞可视化（如果启用调试模式）
      if (terrainPhysics && rendererConfig.debugger) {
        console.log('🎨 自动启用地形碰撞可视化...');
        this.debugManager.setTerrainVisualization(true);
      }
    } else if (!collisionConfig) {
      // 如果没有地形配置，也没有场景碰撞配置，创建默认平面地形
      console.log('🏔️ 未找到地形配置，也没配置场景碰撞，创建默认平面地形...');
      await this.physicsWorldManager.loadDefaultTerrain(this.scene, { debug: rendererConfig.debugger });

      if (rendererConfig.debugger) {
        console.log('🎨 自动启用默认地形碰撞可视化...');
        this.debugManager.setTerrainVisualization(true);
      }
    }
  }

  /**
   * 步骤5: 加载角色模型
   */
  private async loadCharacter(): Promise<void> {
    console.log('🎮 第5步: 加载角色模型...');

    const orbitControls = this.orbitControlManager.getOrbitControls();
    if (!orbitControls) {
      throw new Error('OrbitControls 未初始化');
    }

    // 角色出生位置始终使用配置文件中的 initial.player.position
    // characterInfo.transform 仅用于模型本身的偏移，不用于设置出生点
    const spawnTransform: Transform = this.characterSpawnTransform;
    console.log(
      `🎮 使用配置文件中的出生点: 位置(${spawnTransform.position!.x}, ${spawnTransform.position!.y}, ${spawnTransform.position!.z}), 旋转(${spawnTransform.rotation!.x}, ${spawnTransform.rotation!.y}, ${spawnTransform.rotation!.z})`,
    );

    const spawnPoint = new THREE.Vector3(
      spawnTransform.position!.x,
      spawnTransform.position!.y,
      spawnTransform.position!.z,
    );

    this.characterManager = new CharacterManager(
      this.scene,
      this.physicsWorldManager,
      spawnPoint,
      orbitControls,
      this.camera,
      this.characterTargetHeight,
      this.cameraParamsOverride,
    );

    // 如果有动态角色信息，使用它；否则使用默认模型
    if (this.characterInfo) {
      console.log('🎭 使用动态角色信息加载模型:', this.characterInfo.name);
      await this.loadDynamicCharacter(this.characterInfo);
    } else {
      console.log('🎭 使用默认角色模型');
      await this.characterManager.init();
    }

    // 应用角色初始旋转
    const activeCharacter = this.characterManager.getActiveCharacter();
    if (activeCharacter?.getModel()) {
      const spawnRot = spawnTransform.rotation!;

      // 角色系统主要使用 Y 轴旋转来控制朝向
      // 配置中的 Y 轴旋转值是角度，需要转换为弧度
      const yawRadians = THREE.MathUtils.degToRad(spawnRot.y);

      // 使用角色系统的旋转轴 (0, 1, 0) 创建旋转四元数
      const rotateAxis = new THREE.Vector3(0, 1, 0);
      const targetQuaternion = new THREE.Quaternion().setFromAxisAngle(rotateAxis, yawRadians);

      // 获取当前四元数并应用旋转
      const currentQuaternion = activeCharacter.getModel()!.quaternion.clone();
      const finalQuaternion = currentQuaternion.multiply(targetQuaternion);

      // 直接设置最终的四元数
      activeCharacter.getModel()!.quaternion.copy(finalQuaternion);

      console.log(`🎮 角色初始旋转已应用: Y轴旋转 ${spawnRot.y}° (${yawRadians.toFixed(3)} 弧度)`);
      // 同步设置摄像机管理器的 cameraYaw，使相机初始位置与角色朝向一致
      // 避免第一帧 updateCameraTarget 使用 cameraYaw=0 覆盖 setupInitialCamera 设置的正确位置
      const cameraManager = activeCharacter.getCameraManager();
      cameraManager.setCameraYaw(yawRadians);
      console.log(`📷 摄像机 cameraYaw 已同步为角色出生旋转: ${yawRadians.toFixed(3)} 弧度`);
    }

    this.bindFollowDirectionalShadowTarget();

    // 设置角色管理器到debug管理器（用于获取角色朝向）
    // 必须在 characterManager 创建并初始化之后才能设置
    this.debugManager.setCharacterManager(this.characterManager);

    // 根据配置隐藏角色模型
    if (this.hideCharacter) {
      const character = this.characterManager.getActiveCharacter();
      if (character) {
        character.setVisible(false);
        console.log('🎭 角色模型已根据配置隐藏');
      }
    }
  }

  private bindFollowDirectionalShadowTarget(): void {
    if (!this.engine.getRegisteredModule('followDirectionalShadow')) return;
    followDirectionalShadowModule.setTargetGetter(
      this.ctx,
      () => this.characterManager?.getActiveCharacter()?.getPosition() ?? null,
    );
    followDirectionalShadowModule.syncToTarget(this.ctx);
  }

  private syncFollowDirectionalShadow(): void {
    if (!this.engine.getRegisteredModule('followDirectionalShadow')) return;
    followDirectionalShadowModule.syncToTarget(this.ctx);
  }

  /**
   * 步骤8: 加载NPC
   */
  private async loadNPCs(): Promise<void> {
    console.log('🤖 第8步: 加载NPC...');

    try {
      // 获取NPC配置
      const npcsConfig = this.configManager.getNPCsConfig();
      if (!npcsConfig?.enabled) {
        console.log('⚙️ NPC配置未启用，跳过NPC加载');
        return;
      }

      // 加载NPC配置（包含模型定义和生成列表）
      const npcFileConfig = await this.configManager.loadNPCsConfigFile();
      const { models, list } = npcFileConfig;

      // 注册模型定义到NPCManager
      if (models && models.length > 0) {
        console.log(`🎭 注册 ${models.length} 个NPC模型定义...`);
        for (const modelDef of models) {
          this.registerNPCModelDefinition(modelDef);
        }
      }

      if (!list || list.length === 0) {
        console.log('⚙️ 没有NPC需要加载');
        return;
      }

      // 先初始化NPC系统管理器，这样每个NPC创建完成后就能立即交互
      this.initNPCSystemManager();

      console.log(`🤖 开始创建 ${list.length} 个NPC...`);

      // 批量创建NPC，每个NPC创建完成后立即注册交互配置
      for (const spawnConfig of list) {
        const spawnPos = new THREE.Vector3(spawnConfig.position.x, spawnConfig.position.y, spawnConfig.position.z);

        if (this.collisionManager?.isChunkedModeEnabled()) {
          const readyModuleId = await this.collisionManager.ensureChunkReadyAtPosition(spawnPos);
          if (!readyModuleId) {
            console.warn(
              `⚠️ [SceneManager] 跳过 NPC 创建（${spawnConfig.id || '未命名'}）：出生点无可用碰撞分块或分块加载失败`,
              spawnPos,
            );
            continue;
          }
        }

        await this.createNPCFromConfig(spawnConfig, models || []);
      }


      console.log(`✅ NPC加载完成，共创建 ${this.npcManager.getNPCCount()} 个NPC`);
    } catch (error) {
      console.error('❌ NPC加载失败:', error);
      // NPC加载失败不应该影响其他功能
    }
  }

  /**
   * 初始化NPC系统管理器
   * 负责NPC交互、距离检测、交互提示等
   * 提前初始化，使每个NPC创建完成后就能立即交互
   */
  private initNPCSystemManager(): void {
    // 如果已经初始化过，跳过
    if (this.npcSystemManager) {
      return;
    }

    // 计算场景边界
    const bounds = new THREE.Box3(new THREE.Vector3(-100, -10, -100), new THREE.Vector3(100, 50, 100));

    // 创建NPC系统管理器
    this.npcSystemManager = new NPCSystemManager(
      this.npcManager,
      this.eventManager,
      this.camera,
      this.container,
      bounds,
    );

    // 设置玩家位置获取函数
    this.npcSystemManager.setPlayerPositionGetter(() => this.physicsWorldManager.getCharacterPosition());

    // 设置交互回调 - 连接到对话UI
    this.setupNPCInteractionCallbacks();

    console.log(`🎮 NPC系统管理器初始化完成，等待NPC创建后注册交互配置`);
  }

  /**
   * 为单个NPC注册交互配置
   * 在每个NPC创建完成后调用
   */
  private registerNPCInteraction(npcId: string, config: any): void {
    if (!this.npcSystemManager) {
      console.warn(`⚠️ NPC系统管理器未初始化，无法注册交互配置: ${npcId}`);
      return;
    }

    const interactionHandler = this.npcSystemManager.getInteractionHandler();

    // 注册交互配置到InteractionHandler（这会同时注册到距离检测器）
    interactionHandler.registerNPCInteractionConfig(npcId, config);

    // 创建交互提示
    this.npcSystemManager.createInteractionHint(npcId, config);

    console.log(`💬 NPC ${npcId} 交互配置注册完成，可以开始交互`);
  }

  /**
   * 设置NPC交互回调
   * 通过监听 NPCSystemManager 的响应式状态来控制对话UI，
   * 而不是直接覆盖 InteractionHandler 的回调
   */
  private setupNPCInteractionCallbacks(): void {
    if (!this.npcSystemManager || !this.interactionRef) {
      return;
    }

    // 监听交互状态变化
    // 使用 Vue 的 watch 或直接在更新循环中检查
    // 这里我们使用定期检查的方式，避免引入额外的 Vue 依赖
    let lastInteractingState = false;

    // 每帧检查状态变化

    // 将检查函数添加到更新循环
    this.interactionStateChecker = () => {
      if (!this.npcSystemManager) return;

      const currentInteracting = this.npcSystemManager.isInteracting.value;
      const currentData = this.npcSystemManager.currentInteractionData.value;

      // 检测交互开始
      if (currentInteracting && !lastInteractingState && currentData) {
        console.log(`🗣️ [WebEngine] 检测到交互开始: ${currentData.npcName}`);
        if (this.interactionRef) {
          this.interactionRef.show(currentData);
        }
      }

      // 检测交互结束
      if (!currentInteracting && lastInteractingState) {
        console.log(`👋 [WebEngine] 检测到交互结束`);
        if (this.interactionRef) {
          this.interactionRef.hide();
        }
      }

      lastInteractingState = currentInteracting;
    };
  }

  /**
   * 注册NPC模型定义到NPCManager
   */
  private registerNPCModelDefinition(modelDef: NPCModelDefinition): void {
    // 将NPCModelDefinition转换为CharacterModelInfo格式
    const characterModelInfo: CharacterModelInfo = {
      id: modelDef.id,
      name: modelDef.name,
      describe: modelDef.describe || '',
      modelFilePath: modelDef.modelFilePath || '',
      imagePath: modelDef.imagePath || '',
      targetHeight: modelDef.targetHeight,
      transform: modelDef.transform
        ? {
            position: modelDef.transform.position,
            rotation: modelDef.transform.rotation,
            scale: modelDef.transform.scale,
          }
        : undefined,
      // @ts-ignore
      anim: modelDef.anim
        ? {
            isBuiltIn: modelDef.anim.isBuiltIn,
            animations: {
              Idle: modelDef.anim.animations.Idle || '',
              Walking: modelDef.anim.animations.Walking || '',
              Running: modelDef.anim.animations.Running || '',
              Falling: modelDef.anim.animations.Falling || '',
              Jumping: modelDef.anim.animations.Jumping || '',
            },
          }
        : undefined,
    };

    this.npcManager.addDynamicModelConfig(characterModelInfo);
    console.log(`🎭 注册NPC模型: ${modelDef.name} (${modelDef.id})`);
  }

  /**
   * 根据配置创建单个NPC
   */
  private async createNPCFromConfig(
    spawnConfig: NPCSpawnConfig,
    modelDefinitions: NPCModelDefinition[],
  ): Promise<void> {
    try {
      // 确定 NPC 类型
      const modelId = spawnConfig.model?.id || spawnConfig.modelId;
      const modelDef = modelId ? modelDefinitions.find((m) => m.id === modelId) || spawnConfig.model : undefined;

      // 判断 NPC 类型
      const npcType =
        spawnConfig.type ||
        modelDef?.type ||
        (spawnConfig.gracia4dgs || modelDef?.gracia4dgs ? NPCType.GRACIA_4DGS : NPCType.MODEL);

      if (npcType === NPCType.GRACIA_4DGS) {
        // 创建 4DGS NPC
        await this.createGracia4DGSNPC(spawnConfig, modelDef);
        return;
      }

      // 创建传统模型 NPC
      const position = new THREE.Vector3(spawnConfig.position.x, spawnConfig.position.y, spawnConfig.position.z);

      // 如果有内联模型定义，先注册它
      if (spawnConfig.model) {
        this.registerNPCModelDefinition(spawnConfig.model);
      }

      const npcId = await this.npcManager.createNPC({
        id: spawnConfig.id,
        position,
        rotation: spawnConfig.rotation,
        modelId,
        scale: spawnConfig.scale ?? modelDef?.transform?.scale,
        targetHeight: spawnConfig.targetHeight ?? modelDef?.targetHeight,
      });

      // 获取创建的NPC实例
      const npcInstance = this.npcManager.getNPC(npcId);
      if (npcInstance?.npc) {
        // 设置移动模式（isInitial=true 标记为初始设置）
        if (spawnConfig.movementPattern) {
          npcInstance.npc.setMovementPattern(spawnConfig.movementPattern, true);
        }

        // 设置漫游参数
        const wanderRadius = spawnConfig.wanderRadius ?? 5;
        const wanderSpeed = spawnConfig.wanderSpeed ?? 0.5;
        npcInstance.npc.setWanderParams(wanderRadius, wanderSpeed);

        // 设置巡逻路径
        if (spawnConfig.patrolPoints && spawnConfig.patrolPoints.length > 0) {
          const patrolPath = spawnConfig.patrolPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z));
          npcInstance.npc.setPatrolPoints(patrolPath);
        }

        // 存储并立即注册交互配置（如果有）
        if (spawnConfig.interaction) {
          this.npcInteractionConfigs.set(npcId, spawnConfig.interaction);
          // 立即注册交互配置，使该NPC可以立即进行交互
          this.registerNPCInteraction(npcId, spawnConfig.interaction);
        }

        console.log(
          `✅ NPC创建成功: ${npcId} (模型: ${modelId || '随机'}, 模式: ${spawnConfig.movementPattern || 'wander'})`,
        );
      }
    } catch (error) {
      console.error(`❌ 创建NPC失败:`, error);
    }
  }

  /**
   * 创建 4DGS NPC（使用 Gracia 4DGS - Three.js 版本）
   */
  private async createGracia4DGSNPC(
    spawnConfig: NPCSpawnConfig,
    modelDef: NPCModelDefinition | undefined,
  ): Promise<void> {
    const gracia4dgsConfig = spawnConfig.gracia4dgs || modelDef?.gracia4dgs;

    if (!gracia4dgsConfig) {
      console.error(`❌ 4DGS NPC 配置缺失: ${spawnConfig.id || '未知'}`);
      return;
    }
    if (!this.gracia4DGSThreeJSManager) {
      const { Gracia4DGSThreeJSManager } = await import('./gracia-4dgs-threejs-manager');
      this.gracia4DGSThreeJSManager = new Gracia4DGSThreeJSManager(this.scene, this.camera, this.renderer);
      await this.gracia4DGSThreeJSManager.init();
      console.log('🎭 Gracia 4DGS Three.js 管理器初始化完成');
    }

    const npcName = modelDef?.name || spawnConfig.id || '4DGS NPC';
    const npcId = await this.gracia4DGSThreeJSManager.createNPC({
      id: spawnConfig.id,
      name: npcName,
      config: gracia4dgsConfig,
      position: spawnConfig.position,
      rotation: spawnConfig.rotation,
      scale: spawnConfig.scale ?? modelDef?.transform?.scale,
    });

    // 为 4DGS NPC 创建胶囊碰撞体，防止玩家穿模
    //
    // 策略（事件驱动，二选一）：
    //   ① 用户在 json 显式配置了 gracia4dgs.collider.offset
    //      → 立即按用户配置创建（向后兼容老配置/手调过的特殊场景）
    //   ② 未配置 offset（默认情况）
    //      → 注册 onPlayerReady 回调，等 SDK 加载完成、bbox 准备好后，用真实 bbox 创建
    //      → 优点：精准包住实际渲染高斯体，不需要 magic number
    const colliderCfg = gracia4dgsConfig.collider;
    const targetHeight = modelDef?.targetHeight ?? 1.8;
    const colliderRadius = colliderCfg?.radius ?? 0.5;
    const colliderTotalHeight = targetHeight * (colliderCfg?.heightScale ?? 1.0);
    const colliderCylinderHeight = Math.max(colliderTotalHeight - 2 * colliderRadius, 0);
    const userOverrodeOffset = colliderCfg?.offset !== undefined;

    const colliderId = `4dgs_npc_collider_${npcId}`;

    if (userOverrodeOffset) {
      // === 路径 ① 立即创建（用户手动配置覆盖） ===
      const colliderOffsetX = colliderCfg?.offset?.x ?? 0;
      const colliderOffsetY = colliderCfg?.offset?.y ?? 0;
      const colliderOffsetZ = colliderCfg?.offset?.z ?? 0;

      const initialTransform = gracia4dgsConfig.source?.initialTransform;
      const npcScale = spawnConfig.scale ?? modelDef?.transform?.scale ?? 1;
      let colliderX = spawnConfig.position.x;
      let colliderZ = spawnConfig.position.z;
      if (initialTransform?.translation) {
        colliderX += initialTransform.translation.x * npcScale;
        colliderZ += initialTransform.translation.z * npcScale;
      }
      const colliderPosition = new THREE.Vector3(
        colliderX + colliderOffsetX,
        spawnConfig.position.y + colliderTotalHeight / 2 + colliderOffsetY,
        colliderZ + colliderOffsetZ,
      );

      this.create4DGSDebugMeshAndCollider(colliderId, colliderRadius, colliderCylinderHeight, colliderPosition);
      console.log(`✋ 4DGS NPC ${npcId} 用户配置 offset 立即创建碰撞体`, colliderPosition);
    } else {
      // === 路径 ② 等 player ready，用真实 bbox 创建 ===
      // SDK 在 player.open 后会异步加载 4DGS 数据，加载完成后回调 onReady
      // 这时 splatsMesh.geometry.boundingBox 已被 SDK 写入，可以直接拿来算紧贴的胶囊
      const unsubscribe = this.gracia4DGSThreeJSManager.onPlayerReady((readyNpcId) => {
        // 4DGS 单 mesh 架构：onReady 触发时 activeNpcId 是当前激活的 NPC
        // 我们只关心当前要建的那个 NPC，其他 NPC 由各自的监听器处理
        if (readyNpcId !== npcId) return;

        const bboxInfo = this.gracia4DGSThreeJSManager?.getSplatsBoundingBox();
        if (!bboxInfo) {
          console.warn(`⚠️ 4DGS NPC ${npcId} player ready 但 bbox 仍为 null，回退到 fallback 估算`);
        } else {
          // bbox 真实数据：center / size
          const { center, size } = bboxInfo;
          const newTotalHeight = size.y;
          const newCylinderHeight = Math.max(newTotalHeight - 2 * colliderRadius, 0);

          this.create4DGSDebugMeshAndCollider(colliderId, colliderRadius, newCylinderHeight, center.clone());
        }

        // 一次性：处理完立即解绑，避免 NPC 切换时重复建碰撞体
        unsubscribe();
      });

      console.log(`⏳ 4DGS NPC ${npcId} 已注册 onPlayerReady，等待 bbox 就绪后创建碰撞体...`);
    }

    console.log(`✅ 4DGS NPC (Three.js) 创建成功: ${npcId} (${npcName})`);
  }

  private create4DGSDebugMeshAndCollider(
    colliderId: string,
    radius: number,
    cylinderHeight: number,
    position: THREE.Vector3,
  ): void {
    this.physicsWorldManager.createCapsule(colliderId, radius, cylinderHeight, position, true);
  }

  /**
   * 加载动态角色
   */
  private async loadDynamicCharacter(characterInfo: CharacterModelInfo): Promise<void> {
    if (!this.characterManager) {
      throw new Error('角色管理器未初始化');
    }

    try {
      console.log(`🎭 开始加载角色: ${characterInfo.name}`);
      console.log(`📦 模型URL: ${characterInfo.modelFilePath}`);

      // 检查是否是预设角色（来自 LocalModelConfig.models）
      const isPresetCharacter = LocalModelConfig.models.some((model) => model.id === characterInfo.id);

      // 获取出生点
      const spawnPos = this.characterSpawnTransform.position!;
      const spawnPoint = new THREE.Vector3(spawnPos.x, spawnPos.y, spawnPos.z);

      if (isPresetCharacter) {
        // 预设角色：直接使用原始 ID，不需要添加动态配置
        console.log(`🎭 使用预设角色: ${characterInfo.name} (ID: ${characterInfo.id})`);

        await this.characterManager.createCharacter({
          modelId: characterInfo.id,
          spawnPoint,
          setAsActive: true,
        });

        console.log(`✅ 预设角色加载成功: ${characterInfo.name} (ID: ${characterInfo.id})`);
      } else {
        // 动态角色：使用 dynamic_ 前缀并添加动态配置
        const modelUrl = characterInfo.modelFilePath;
        const dynamicModelId = `dynamic_${characterInfo.name}`;

        console.log(`📁 动态模型ID: ${dynamicModelId}`);

        // 创建动态模型配置
        const dynamicModelConfig: CharacterModelInfo = {
          describe: characterInfo.describe || '自定义角色',
          imagePath: characterInfo.imagePath || '',
          modelTexture: characterInfo.modelTexture,
          id: dynamicModelId,
          name: characterInfo.name,
          modelFilePath: modelUrl,
          transform: characterInfo.transform || {
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
          },
          anim: characterInfo.anim,
          targetHeight: characterInfo.targetHeight,
          transparentMaterialPolicy: characterInfo.transparentMaterialPolicy,
        };

        // 将动态配置添加到角色管理器和NPC管理器
        this.characterManager.addDynamicModelConfig(dynamicModelConfig);
        this.npcManager.addDynamicModelConfig(dynamicModelConfig);

        await this.characterManager.createCharacter({
          modelId: dynamicModelId,
          spawnPoint,
          setAsActive: true,
        });

        console.log(`✅ 动态角色加载成功: ${characterInfo.name} (ID: ${dynamicModelId})`);
      }
    } catch (error) {
      console.error('❌ 角色加载失败:', error);
      throw error;
    }
  }

  /**
   * 加载高斯点云场景（使用配置文件中的参数）
   * @param options 加载选项
   * @param options.onScenesProgress 每个场景加载进度回调
   * @param options.onFirstSceneProgress 第一个场景加载进度回调
   */
  private async loadGaussianSplats(options?: {
    onScenesProgress?: (sceneUrl: string, progress: number) => void;
    onFirstSceneProgress?: (sceneUrl: string, progress: number) => void;
  }): Promise<void> {
    try {
      // 从配置管理器获取高斯泼溅配置
      const splatConfig = this.configManager.getGaussianSplattingConfig();
      if (!splatConfig) return Promise.resolve();

      const spawnPos = this.characterSpawnTransform.position!;
      const startPoint = new THREE.Vector3(spawnPos.x, spawnPos.y, spawnPos.z);

      const splatSceneConfig: { id: string; config: SplatConfig } = {
        id: 'main-scene',
        config: {
          ...splatConfig,
          startPoint,
          onFirstSceneProgress: options?.onFirstSceneProgress,
          onScenesProgress: options?.onScenesProgress,
        },
      };

      console.log(`🌟 开始加载高斯点云场景: ${splatSceneConfig.id}`);
      console.log(`📐 位置: [${splatConfig.transform.position?.join(', ')}]`);
      console.log(`🔄 旋转: [${splatConfig.transform.rotation?.join(', ')}]`);
      console.log(`📏 缩放: [${splatConfig.transform.scale?.join(', ')}]`);
      await this.gaussianSplattingManager?.loadSplatScene(splatSceneConfig.id, splatSceneConfig.config);

      this.gaussianSplattingManager?.setOnWorldOffsetChangedCallback((deltaOffset, totalWorldOffset) => {
        // chunk shadow receiver 跟随 worldOffset：保持与物理体（-worldOffset）同坐标系，
        // 否则 rebase 后跟随光 shadow camera 框不到 receiver，影子会从某些 chunk 上消失。
        if (this.chunkShadowRoots.size > 0) {
          this.chunkShadowRoots.forEach((shadowRoot) => {
            shadowRoot.position.sub(deltaOffset);
            shadowRoot.updateMatrixWorld(true);
          });
        }

        if (!this.engine.getRegisteredModule('shadow')) return;
        shadowModule.onWorldOffsetChanged(this.ctx, deltaOffset, totalWorldOffset);
      });

      // 兜底：如果首个地块加载期间已经触发过 rebase（回调注册晚于触发），
      // 这里用当前累计 worldOffset 做一次追平，避免 lightMesh 停留在旧坐标。
      if (this.engine.getRegisteredModule('shadow')) {
        const worldOffset = this.gaussianSplattingManager?.getWorldOffset();
        if (worldOffset && worldOffset.lengthSq() > 0) {
          shadowModule.onWorldOffsetChanged(this.ctx, worldOffset.clone(), worldOffset.clone());
        }
      }

      console.log(`✅ 高斯点云场景加载成功: ${splatSceneConfig.id}`);
      console.log('✨ 高斯点云加载完成');
    } catch (error) {
      console.error('❌ 高斯点云加载失败:', error);
      // 高斯点云加载失败不应该影响其他功能
    }
  }
  /**
   * 设置弹簧臂碰撞对象
   * 使用 Rapier 物理世界进行碰撞检测（与角色使用相同的碰撞体）
   */
  private setupSpringArmCollision(): void {
    if (!this.characterManager) {
      console.warn('⚠️ 角色管理器未初始化，跳过弹簧臂碰撞设置');
      return;
    }

    const activeCharacter = this.characterManager.getActiveCharacter();
    if (!activeCharacter) {
      console.warn('⚠️ 没有活跃角色，跳过弹簧臂碰撞设置');
      return;
    }

    // 应用摄像机配置中的弹簧臂参数
    const cameraConfig = this.configManager.getCameraConfig();
    if (cameraConfig) {
      const springArmConfig: {
        targetArmLength?: number;
        minArmLength?: number;
        probeRadius?: number;
        enableCollision?: boolean;
        collisionRecoverySpeed?: number;
        collisionShrinkSpeed?: number;
      } = {};

      if (cameraConfig.springArmMaxDistance !== undefined) {
        springArmConfig.targetArmLength = cameraConfig.springArmMaxDistance;
      }
      if (cameraConfig.springArmMinDistance !== undefined) {
        springArmConfig.minArmLength = cameraConfig.springArmMinDistance;
      }
      if (cameraConfig.springArmProbeRadius !== undefined) {
        springArmConfig.probeRadius = cameraConfig.springArmProbeRadius;
      }
      if (cameraConfig.springArmCollisionEnabled !== undefined) {
        springArmConfig.enableCollision = cameraConfig.springArmCollisionEnabled;
      }
      if (cameraConfig.springArmRecoverySpeed !== undefined) {
        springArmConfig.collisionRecoverySpeed = cameraConfig.springArmRecoverySpeed;
      }
      if (cameraConfig.springArmShrinkSpeed !== undefined) {
        springArmConfig.collisionShrinkSpeed = cameraConfig.springArmShrinkSpeed;
      }

      if (Object.keys(springArmConfig).length > 0) {
        this.characterManager.updateSpringArmConfig(springArmConfig);
        console.log('🎯 弹簧臂配置已从摄像机配置应用:', springArmConfig);
      }
    }

    // 获取 Rapier 物理世界
    const rapierWorld = this.physicsWorldManager.getWorld();
    console.log('🔍 检查 Rapier 物理世界:', rapierWorld ? '已初始化' : '未初始化');

    if (rapierWorld) {
      // 设置弹簧臂使用 Rapier 物理世界
      this.characterManager.setSpringArmRapierWorld(rapierWorld);
      console.log('✅ 弹簧臂已连接到 Rapier 物理世界（使用与角色相同的碰撞体）');

      // 设置角色碰撞体（用于排除自身碰撞）
      const characterCollider = this.physicsWorldManager.getCharacterCollider();
      console.log('🔍 检查角色碰撞体:', characterCollider ? '已创建' : '未创建');
      if (characterCollider) {
        this.characterManager.setSpringArmCharacterCollider(characterCollider);
        console.log('✅ 弹簧臂已设置排除角色碰撞体');
      }
    } else {
      console.warn('⚠️ Rapier 物理世界未初始化，弹簧臂将使用 THREE.js 碰撞检测');
      // 备用方案：使用 THREE.js 碰撞检测
      this.setupSpringArmCollisionFallback();
    }
  }

  /**
   * 备用方案：使用 THREE.js 碰撞检测
   */
  private setupSpringArmCollisionFallback(): void {
    if (!this.characterManager) return;

    const collisionObjects: THREE.Object3D[] = [];

    // 从碰撞管理器获取碰撞网格
    if (this.collisionManager) {
      const collisionMeshes = this.collisionManager.getCollisionMeshes();
      console.log(`🔍 碰撞管理器网格数量: ${collisionMeshes?.length ?? 0}`);
      if (collisionMeshes && collisionMeshes.length > 0) {
        collisionObjects.push(...collisionMeshes);
        console.log(`🎯 添加碰撞管理器网格: ${collisionMeshes.length} 个`);
      }
    }

    // 从物理世界管理器获取地形网格
    const terrainMesh = this.physicsWorldManager.getTerrainMesh();
    if (terrainMesh) {
      collisionObjects.push(terrainMesh);
      console.log('🎯 添加地形网格');
    }

    // 遍历场景收集所有 Mesh
    this.scene.traverse((object) => {
      if (object.userData.isCharacter || object.userData.isHelper) return;
      if (object instanceof THREE.Mesh && object.geometry) {
        if (!collisionObjects.includes(object)) {
          collisionObjects.push(object);
        }
      }
    });

    if (collisionObjects.length > 0) {
      this.characterManager.setSpringArmCollisionObjects(collisionObjects);
      console.log(`✅ 弹簧臂碰撞对象设置完成（THREE.js）: ${collisionObjects.length} 个`);
    }
  }

  /**
   * 注册碰撞分块变化回调：分块加载/卸载时刷新弹簧臂 Fallback 碰撞对象
   * 50ms trailing throttle 避免短时间内多次触发
   */
  private registerCollisionChunkChangedHandler(): void {
    if (!this.collisionManager) return;

    let throttleTimer: ReturnType<typeof setTimeout> | null = null;

    this.collisionManager.onChunkChanged(() => {
      if (throttleTimer) return;
      throttleTimer = setTimeout(() => {
        throttleTimer = null;
        // 仅在 Fallback 模式（无 Rapier world）时需要刷新
        const rapierWorld = this.physicsWorldManager.getWorld();
        if (!rapierWorld) {
          this.setupSpringArmCollisionFallback();
        }
        // 同步分块阴影接收体
        this.syncChunkShadows();
      }, 50);
    });
  }

  /**
   * 同步分块阴影接收体：对比 collisionManager 的已加载分块列表与 chunkShadowRoots，
   * 为新增分块创建 shadow receiver，为已卸载分块清理 shadow receiver。
   *
   * 由 onChunkChanged throttle 驱动（50ms trailing），不依赖 shadowModule 内部状态清理。
   */
  private syncChunkShadows(): void {
    if (!this.collisionManager || !this.collisionManager.isChunkedModeEnabled()) return;

    const hasShadowModule = this.engine.getRegisteredModule('shadow');
    if (!hasShadowModule) return;

    const loadedIds = new Set(this.collisionManager.getLoadedModuleIdentifiers());

    // 移除已卸载分块的阴影接收体
    this.chunkShadowRoots.forEach((_root, moduleId) => {
      if (!loadedIds.has(moduleId)) {
        this.removeChunkShadowReceiver(moduleId);
      }
    });

    // 为新增分块创建阴影接收体
    loadedIds.forEach((moduleId) => {
      if (this.chunkShadowRoots.has(moduleId)) return;
      const root = this.collisionManager!.getModuleRoot(moduleId);
      if (!root) return;
      this.setupChunkShadowReceiver(moduleId, root);
    });
  }

  /**
   * 为单个分块创建阴影接收体
   *
   * 流程：
   * 1. clone 该块的 GLTF root（保留原始几何体，不会影响物理碰撞）
   * 2. 调用 shadowModule.applyShadow 创建双 Pass shadow receiver
   * 3. 挂到 renderer scene
   */
  private setupChunkShadowReceiver(moduleId: string, root: THREE.Object3D): void {
    const shadowRoot = root.clone(true);
    shadowRoot.name = `ChunkShadow_${moduleId}`;
    shadowRoot.visible = true;

    // 关键：与 collision-manager.doLoadChunk 中物理体的 position 对齐
    // —— GLB scene 的 transform 默认是文件原始世界坐标，未经过 World Origin Rebase 修正。
    //   物理体在 Rapier 世界里通过 position=-worldOffset 平移到 rebase 后的坐标系；
    //   shadow receiver 也必须做同样平移，否则会停留在 rebase 前的世界坐标，
    //   导致跟随光 shadow camera（以 rebase 后局部坐标跟随玩家）框不到 receiver，影子缺失。
    const worldOffset = this.physicsWorldManager.getWorldOffset();
    shadowRoot.position.set(-worldOffset.x, -worldOffset.y, -worldOffset.z);
    shadowRoot.updateMatrixWorld(true);

    this.scene.add(shadowRoot);
    shadowModule.applyShadow(this.ctx, shadowRoot, { cast: false, receive: true });
    this.chunkShadowRoots.set(moduleId, shadowRoot);
    console.log(`🌓 分块阴影接收体已创建: ${moduleId}`);
  }

  /**
   * 移除单个分块的阴影接收体（不清理 shadowModule 内部 Maps）
   */
  private removeChunkShadowReceiver(moduleId: string): void {
    const shadowRoot = this.chunkShadowRoots.get(moduleId);
    if (!shadowRoot) return;

    this.scene.remove(shadowRoot);
    shadowRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else if (mesh.material) {
          mesh.material.dispose();
        }
      }
    });

    this.chunkShadowRoots.delete(moduleId);
    console.log(`🌓 分块阴影接收体已清理: ${moduleId}`);
  }

  /**
   * Debug HDR 三种格式 loader（loadRGBEHDR / loadUltraHDR / loadFastHDR）
   * v2.5.0 (DEC-20260427-001 D7)：已迁移到 HdriModule（light/hdri/hdri-module.ts），
   *   改造为 Promise 返回的实例方法 loader，由 hdriModule.loadDebugUltraHDR 调用。
   */

  private getKeysPressed(): Record<string, boolean> {
    return this.keysPressed;
  }

  private async init(): Promise<void> {
    // ========== ECS 模块由 WebEngine 负责注册（v3.0.0 拆分） ==========
    //
    // SceneManager.init 的职责（拆分后）：
    //  1. 从 WebEngine 的 RendererModule.state / ViewportModule.state 读出 scene/camera/renderer/labelRenderer
    //  2. 设置 scene.background
    //  3. 实例化依赖 this.scene 的旧 Manager（PhysicsWorldManager / DebugManager / TerrainManager / NPCManager）
    //  4. 其余 scene 相关初始化（OrbitControls 距离限制、GaussianSplattingManager 等）
    //
    // 前置条件：调用方必须先 `await webEngine.use(rendererModule).use(viewportModule).use(lightModule).launch()`，
    //   保证 RendererModule/ViewportModule 已 create+init 完成。

    const { ctx } = this.engine;

    // 1. 回填本类字段（从 Module.state 读取）
    const rendererState = getModule<RendererModuleState>(ctx, rendererModule);
    this.scene = rendererState.scene;
    this.renderer = rendererState.renderer;
    this.labelRenderer = rendererState.labelRenderer;
    const cameraState = getModule<CameraModuleState>(ctx, cameraModule);
    this.camera = cameraState.camera;

    // 解析后处理合成器（可选模块）：未注册或配置缺失时保持 null，主循环回退原生渲染
    try {
      this.postProcessingComposer = getModule<PostProcessingModuleState>(ctx, postProcessingModule).composer;
    } catch {
      this.postProcessingComposer = null;
    }

    // 2. 设置场景背景（SCENE - 设置为黑色背景）
    this.scene.background = new THREE.Color(0x000000);

    // 3. 实例化依赖 this.scene 的 Manager（推迟自构造函数 — CORR-008 Q3=A）
    this.physicsWorldManager = new PhysicsWorldManager();
    this.physicsWorldManager.init();
    this.debugManager = new DebugManager(this.scene);
    this.terrainManager = new TerrainManager();
    this.npcManager = new NPCManager(this.scene, this.physicsWorldManager);

    // 4. 准备 initialCameraDistance（供 OrbitControls 距离限制使用）
    const capsuleManager = new CapsuleManager(this.characterTargetHeight);
    const cameraParams = capsuleManager.getCameraParams();

    // 5. 回填 initialCameraDistance 并重写 OrbitControls 距离限制
    viewportModule.setInitialCameraDistance(ctx, cameraParams.distance);
    const viewportState = getModule<ViewportModuleState>(ctx, viewportModule);
    const { orbitControls } = viewportState;
    if (orbitControls) {
      const d = cameraParams.distance;
      const { ABSOLUTE_MIN_DISTANCE, MIN_DISTANCE_RATIO, MAX_DISTANCE_RATIO } = ORBIT_CONTROLS_CONFIG;
      orbitControls.minDistance = Math.max(ABSOLUTE_MIN_DISTANCE, d * MIN_DISTANCE_RATIO);
      orbitControls.maxDistance = d * MAX_DISTANCE_RATIO;
      orbitControls.update();
      console.log(
        `🎮 [SceneManager] OrbitControls 距离限制回填: min=${orbitControls.minDistance.toFixed(2)}, max=${orbitControls.maxDistance.toFixed(2)}`,
      );
    }

    // 6. 同步 OrbitControls 到 OrbitControlManager（向后兼容）
    if (orbitControls) {
      this.orbitControlManager.setOrbitControls(orbitControls);
    }

    // 高斯点云管理器
    this.gaussianSplattingManager = new GaussianSplattingManager({
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      physicsWorldManager: this.physicsWorldManager,
      autoLoadEnabled: this.gaussianAutoLoad,
      sceneManager: this,
      onProgress: (_progress: number) => {
        // console.log(`高斯点云加载进度: ${(progress * 100).toFixed(1)}%`);
      },
      onSceneLoaded: (sceneId: string) => {
        console.log(`高斯点云场景加载完成: ${sceneId}`);
      },
      onSceneDisposed: (sceneId: string) => {
        console.log(`高斯点云场景已卸载: ${sceneId}`);
      },
    });

    // 将高斯泼溅管理器注入到调试管理器，用于边界可视化
    this.debugManager.setGaussianSplattingManager(this.gaussianSplattingManager);

    // OrbitControls 已由 ViewportModule 创建
    const orbitControlsInstance = this.orbitControlManager.getOrbitControls();
    if (orbitControlsInstance) {
      orbitControlsInstance.update();
    }

    // 加载模型和场景（光照会在配置加载后统一设置）
    this.loadScene();

    // 创建返回按钮管理器（默认隐藏，showBack=1 时显示，兼容 hash 路由和普通 query）
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.split('?')[1] || '');
    const showBack = searchParams.get('showBack') || hashParams.get('showBack');
    if (showBack === '1' || showBack === 'true') {
      this.backButtonManager = new BackButtonManager({
        container: this.container,
      });
      this.backButtonManager.create();
    }
  }

  /**
   * 设置光照（根据配置或使用默认值）
   * v20260427 light-ecs-module（D1）：ambient / directional / sky / cloud 全部迁移到 ECS 子模块
   * v2.5.0 (DEC-20260427-001 D7)：HDRI + PointLight 也已迁移到 HdriModule / PointLightModule，
   *   由 LightModule.init() 按 lighting.hdri / lighting.points 字段存在性决策 register。
   *   setupLights 已彻底删除，loadScene 不再调用。
   */
}
