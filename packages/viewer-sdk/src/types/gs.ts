import type * as THREE from 'three';
import type { GaussianSplats3DComponent } from '../infranstructure/viewers/scene-viewer/components/gaussian-splats-3d-component';
import type { PlayCanvasGaussianComponent } from '../infranstructure/viewers/scene-viewer/components/playcanvas-gaussian-component';
import type { SparkComponent } from '../infranstructure/viewers/scene-viewer/components/spark-component';
import { NPCsConfig } from '@/types/npc';

/**
 * @changelog
 * | 版本   | 变更说明                                                                                                   | 关联                                                                       |
 * | v1.0.0 | 初始实现：场景/区域/相机/灯光/云天等各类 config 类型汇总                                                       | REQ: 20260421-ViewerSDK-WebEngine重构                                       |
 * | v1.1.0 | Breaking：SkyConfig 删除 enabled?（ADR-7）+ 新增 SkySunConfig 子字段 sun?（D-5）；CloudConfig 删除 enabled?（D-6） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3 ADR-7 / §3.4.4 |
 * | v1.2.0 | Phase4 阴影配置扩展：新增 shadow.type/autoUpdate/defaultMap/bias/normalBias、catcher/objects、PointLightConfig.shadow、SkySunConfig.shadow 与兼容注释 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §4 |
 * | v1.3.0 | 新增 AudioConfig 系列类型（AudioListenerConfig / AudioBgmConfig / AudioSfxConfig / AudioTriggerConfig / AudioZoneConfig）；ProjectConfig 增加 audio?: AudioConfig | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-1-types-and-config.md |
 * | v1.4.0 | AudioZone 增强：新增 trigger/pause 双区触发与轨道 loadMode（always/zoneLazy）+ unloadDelayMs 配置 | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-6-panels-and-docs |
 * | v1.5.0 | TOD Phase1：新增 TodPhase / TodSkyKeyframe / TodSunKeyframe / TodAmbientKeyframe / TodKeyframe / PartialTodKeyframe / InitialTimeInput / TodConfig 类型；LightingConfig 追加可选字段 timeOfDay | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §关键设计 |
 * | v1.6.0 | TOD HDRI 过渡调整：移除未实装的 hdriTransitionMode 'dualEnvMap' 选项（收敛为 none/intensity）；TodConfig 新增 transitionAmbientCompensation（intensity 过渡补偿环境光系数，默认 1.0）与 applyThrottleHour（刷新颗粒度，默认 0.25 模拟小时） | REQ: 20260612-hdri-intensity-ambient-compensation |
 * | v1.7.0 | intensity 过渡曲线调整：transitionDuration 默认值 1.5→0.5；新增 transitionSwapAlpha（淡入淡出最暗点系数，默认 0.25，即只淡到 0.25×target 并在此换图，缓解金属/镜面物体全黑） | REQ: 20260612-hdri-intensity-ambient-compensation |
 * | v1.8.0 | TodConfig 新增 hdriAsBackground（是否把每相位 HDRI 同时作为 scene.background，默认 false） | REQ: 20260612-hdri-as-background-toggle |
 * | v1.9.0 | TodAmbientKeyframe 新增可选 iblIntensity（HDRI 模式下该相位 IBL 环境强度基准值，随 TOD 连续插值，缺省回退 intensity），使 IBL 亮度随时间变化 | REQ: 20260612-tod-ibl-intensity-curve |
 * | v1.10.0 | TOD Phase 2.2：TodConfig 新增 envMapMode('hdriUrls'|'renderEnvMap')/renderEnvMapSize/renderEnvMapHideCharacter，支持由 Spark renderEnvMap 烘焙程序化天空注入 scene.environment（与 hdriUrls 互斥） | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * | v1.11.0 | TodConfig 新增 hdriEnable（默认 true）：false 时关闭 TOD IBL 通道，环境光改由关键帧 AmbientLight 提供（随时段变化） | REQ: 20260612-tod-hdri-enable-toggle |
 * | v1.12.0 | lightMesh Phase1：新增 LightMeshTransformConfig / LightMeshConfig（含光源信息的 GLB 配置，KHR_lights_punctual）+ LightingConfig.lightMeshes 数组字段；与 shadow.lightMesh（阴影接收网格）严格区分 | REQ: 20260615-light-mesh-glb-phase1 TECH: lightmesh-glb-perf-tod-phased plan §Phase1 |
 * | v1.13.0 | lightMesh Phase2：新增 LightCullingConfig（以角色为中心的光源槽位裁剪：maxActiveLights/maxDistance/updateInterval/distanceSource）+ LightingConfig.lightCulling 字段 | REQ: 20260615-light-mesh-perf-phase2 TECH: lightmesh-glb-perf-tod-phased plan §Phase2 |
 * | v1.14.0 | lightMesh Phase3：新增 LightScheduleConfig（定时开关灯：targets/onHour/offHour/transitionDuration，支持跨午夜 + intensity 淡入淡出）+ LightingConfig.lightSchedules 字段 | REQ: 20260615-light-mesh-tod-phase3 TECH: lightmesh-glb-perf-tod-phased plan §Phase3 |
 * | v1.15.0 | 新增灯光影响高斯椭球配置：PointLightConfig/LightMeshConfig 增加 affectGaussian、gaussianRadius、gaussianStrength（用于 Spark 动态高斯局部加光） | REQ: 20260615-lightmesh-pointlight-gaussian-dynamiclight |
 * | v1.16.0 | SplatConfig 新增 sparkRendererOption?（SparkRenderer 全局渲染器级配置，如 maxPixelRadius/falloff/clipXY/focalAdjustment/sortRadial 等）；与 sparkOption（sparkMesh/单个 SplatMesh 级）严格区分，JSDoc 双向交叉引用避免混淆；配置存在即透传到 SparkComponent.createRenderer | REQ: 20260709-splatconfig-sparkrenderer-option |
 * /@changelog
 *
 * @author fancylin
 */
/**
 * SDK 运行模式
 * - viewer: 浏览模式（默认），第三人称角色控制
 * - creative: 创造模式，自由相机 + Gizmo 编辑
 */
export type ViewerMode = 'viewer' | 'creative';
/**
 * 3D 向量类型
 */
export interface Vector3D {
  x: number;
  y: number;
  z: number;
}

/**
 * 单场景配置接口
 */
export interface SingleSceneConfig {
  /** 场景文件URL */
  url: string;
  transform: {
    position: [number, number, number];
    rotation: number[];
    scale: [number, number, number];
  };
}

/**
 * 区域模块配置接口
 */
export interface RegionModule {
  /** 模块唯一标识 */
  id: string;
  /** 模块名称 */
  name: string;
  /**
   * 场景文件名列表（不含路径，可带后缀；支持字符串或字符串数组）
   *
   * 数组形式下可同时配置 .rad/.radc 与其他格式（.splat/.spz/.ply 等），
   * 由策略层按地块顺序与文件类型自行选择实际加载的文件。
   */
  ply_name?: string | string[];
  /**
   * 场景文件 URL 列表（由策略层在 loadRegionReplaceConfig 中根据 ply_name 解析得到）
   *
   * 顺序约定（v1.1）：
   * - 第 0 项：若 ply_name 中含 .rad/.radc，则为该 rad 文件的完整 URL；否则为第一个非 rad URL
   * - 后续项：所有非 rad 文件的 URL（按 ply_name 中的相对顺序）
   *
   * 使用规则：
   * - 用户首次进入加载的地块（运行时第一个，对应 RegionReplaceStrategy.firstModuleId）：
   *   若 url[0] 是 rad，则启用 paged 模式加载该 rad；否则用 url[0]（非 rad）
   * - 其余地块：强制使用第一个非 rad URL，不启用 paged
   * - 预加载：所有地块强制使用第一个非 rad URL，避免 rad streaming 配置干扰预加载
   */
  url: string[];
  /** 摩顿配置文件URL */
  mortonConfig: string;
  /** 模块中心点 */
  transform: {
    /** 模块位置 [x, y, z] */
    position: [number, number, number];
    /** 模块旋转 [x, y, z] (弧度) */
    rotation: [number, number, number];
    /** 模块缩放 [x, y, z] */
    scale: [number, number, number];
  };
  /** 模块变换信息 */
  gsInfo?: {
    /** 模块位置 [x, y, z] */
    position: [number, number, number];
    /** 模块旋转 [x, y, z] (弧度) */
    rotation: [number, number, number];
    /** 模块缩放 [x, y, z] */
    scale: [number, number, number];
  };
  /** 模块边界（用于检测用户是否进入该区域） */
  bounds: {
    /** 模块长度（X轴） */
    x: number;
    /** 模块高度（Y轴） */
    y: number;
    /** 模块宽度（Z轴） */
    z: number;
  };
  /**
   * 碰撞体 GLB 文件名数组（相对 baseUrl 拼接）。
   * 至少一个模块配置了此字段时，SceneManager 走 region-replace 碰撞加载路径，
   * 优先级高于 meta.json 的 collision 字段。
   */
  collision_name?: string[];
  /** 是否为默认模块 */
  isDefault?: boolean;
}

/**
 * 区域替换配置接口
 */
export interface RegionReplaceConfig {
  /** 配置名称 */
  baseUrl?: string;
  fileType?: string;
  morton?: boolean;
  /** 区域模块列表 */
  modules: RegionModule[];
  /** 切换配置 */
  switchConfig?: {
    /** 预加载距离（米） */
    preloadDistance?: number;
    /** 卸载距离（米） */
    unloadDistance?: number;
    /** 切换延迟（毫秒） */
    switchDelay?: number;
  };
}

export type InteractionSceneConfig = any;

/**
 * 对话框配置
 */
export interface DialogConfig {
  /** 对话框内容 */
  content: string;
  /** 是否显示取消按钮（默认 false） */
  showCancel?: boolean;
  /** 取消按钮文字 */
  cancelText?: string;
  /** 取消按钮颜色 */
  cancelColor?: string;
  /** 确认按钮文字 */
  confirmText?: string;
  /** 确认按钮颜色 */
  confirmColor?: string;
  /** 确认回调，格式："thirdPartyName.functionName" */
  confirmCallback?: string;
}

/** 头顶标签配置 */
export interface ZoneLabelConfig {
  /** 标签文本内容（默认使用 zone key 转换的名称） */
  text?: string;
  /** 是否可见，默认 false */
  visible?: boolean;
  /** 标签相对模型位置的垂直偏移（世界坐标，单位米，默认 1.2） */
  yOffset?: number;
  /** 文字大小（px，默认 18） */
  fontSize?: number;
  /** 文字颜色（默认 #ffffff） */
  color?: string;
}

/** 模型胶囊碰撞体配置（覆盖默认半径/高度/位置偏移） */
export interface ModelCollisionConfig {
  /** 胶囊半径（默认 0.4） */
  radius?: number;
  /** 胶囊圆柱段长度，不含两端半球（默认 1.0） */
  height?: number;
  /** 碰撞体完整 transform，优先于旧 position 字段 */
  transform?: TransformConfig;
  /** @deprecated 改用 transform.position */
  position?: [number, number, number];
}

/** 完整 transform 配置（position/rotation/scale），供 geometryTransform / modelTransform 复用 */
export interface TransformConfig {
  /** 位置 [x, y, z]（默认 [0,0,0]） */
  position?: [number, number, number];
  /** 旋转角度（单位：度，默认 [0,0,0]） */
  rotation?: [number, number, number];
  /** 缩放（默认 [1,1,1]） */
  scale?: [number, number, number];
}

export interface InteractionZone {
  geometry: number[];
  /** @deprecated 改用 geometryTransform.position */
  geometryPos: number[];
  /** @deprecated 改用 geometryTransform.rotation */
  geometryRotation?: [number, number, number];
  /** @deprecated 改用 geometryTransform.scale */
  geometryScale?: [number, number, number];
  /** 碰撞区域完整 transform（position/rotation/scale），优先于 geometryPos/Rotation/Scale */
  geometryTransform?: TransformConfig;
  /** @deprecated 改用 modelTransform.position */
  modelPos: number[];
  model: string;
  /** 模型完整 transform（position/rotation/scale），优先于 modelPos/scale/rotation/transform */
  modelTransform?: TransformConfig;
  /** @desperate 模型文件的基础路径（优先于 model 字段的路径提取） */
  setPath?: string;
  /** @desperate 模型缩放（优先于 transform.scale，默认 [1,1,1]） */
  scale?: [number, number, number];
  /** @desperate 模型旋转角度（单位：度，优先于 transform.rotation，默认 [0,0,0]） */
  rotation?: [number, number, number];
  /** 嵌套格式（旧版兼容）：transform 下配置 scale/rotation */
  transform?: {
    scale?: [number, number, number];
    rotation?: [number, number, number];
  };
  /** 触发回调，格式："thirdPartyName.functionName" */
  triggerCallback?: string;
  /** 对话框配置（字符串或对象） */
  dialog?: DialogConfig;
  /** @desperate */
  query?: string;
  /** @desperate */
  buttonText?: string;
  /** 头顶标签配置（字符串=快捷方式设文本并显示，对象=完整配置，不设置/false=不显示） */
  label?: string | ZoneLabelConfig | false;
  /** 模型胶囊碰撞体配置（覆盖默认半径/高度/位置，适配配置了 model 的实际尺寸） */
  modelCollision?: ModelCollisionConfig;
  /** 是否启用模型胶囊碰撞体，默认 true */
  modelCollisionEnable?: boolean;
}
export type SparkCompatibilityMode = 'auto' | 'native-only' | 'legacy-fallback';

export enum GaussianComponentType {
  Spark = 'spark',
  Spark2 = 'spark2.0',
  GaussianSplats3D = 'gaussian-splats-3d',
  PlayCanvas = 'playcanvas',
}

/**
 * 玩家角色模型动画配置
 */
export interface PlayerModelAnimationInfo {
  /** 动画文件URL（如果是外部动画文件） */
  url?: string;
  /** 动画在文件中的索引（用于GLB/FBX内置动画） */
  animationIdx?: number;
  /** 动画名称（用于按名称查找） */
  animationName?: string;
}

/**
 * 玩家角色模型动画映射配置
 */
export interface PlayerModelAnimationConfig {
  /** 是否为内置动画（GLB/FBX文件内包含的动画）*/
  isBuiltIn?: boolean;
  /** 动画映射 */
  animations: {
    /** 待机动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Idle?: PlayerModelAnimationInfo | string;
    /** 行走动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Walking?: PlayerModelAnimationInfo | string;
    /** 奔跑动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Running?: PlayerModelAnimationInfo | string;
    /** 下落动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Falling?: PlayerModelAnimationInfo | string;
    /** 跳跃动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Jumping?: PlayerModelAnimationInfo | string;
    /** 自定义动画 */
    [key: string]: PlayerModelAnimationInfo | string | undefined;
  };
}

/**
 * 玩家角色半透明材质字段配置
 */
export interface PlayerCharacterMaterialFlagsConfig {
  transparent?: boolean;
  alphaTest?: number;
  depthWrite?: boolean;
}

/**
 * 玩家角色指定材质规则（按材质名）
 */
export interface PlayerCharacterMaterialRuleConfig extends PlayerCharacterMaterialFlagsConfig {
  name: string;
}

/**
 * 玩家角色半透明材质处理策略
 */
export interface PlayerCharacterTransparentMaterialPolicy {
  /** 总开关；false 时不处理 transparent 材质 */
  enabled?: boolean;
  /** 默认规则（仅对初始 transparent=true 的材质生效） */
  defaults?: PlayerCharacterMaterialFlagsConfig;
  /** 单独按材质名覆盖规则 */
  materials?: PlayerCharacterMaterialRuleConfig[];
}

/**
 * 玩家角色模型配置（用于从配置文件动态加载角色模型）
 */
export interface PlayerModelConfig {
  /** 模型名称（用于在模型选择器中显示） */
  name?: string;
  /** 模型文件URL（支持 .glb, .fbx 格式） */
  url: string;
  /** 目标高度（米），用于自动缩放模型 */
  targetHeight?: number;
  /** 模型变换配置 */
  transform?: {
    /** 模型位置偏移 */
    position?: Vector3D;
    /** 模型旋转（角度） */
    rotation?: Vector3D;
    /** 模型缩放（如果设置了targetHeight，此项将被忽略） */
    scale?: number;
  };
  /** 动画配置 */
  anim?: PlayerModelAnimationConfig;
  /** 模型贴图配置（可选） */
  modelTexture?: Array<{
    name: string;
    url: string;
  }>;
  /** 模型预览图路径（可选，用于模型选择器显示） */
  imagePath?: string;
  /** 透明材质处理策略（用于头发等 transparent 材质） */
  transparentMaterialPolicy?: PlayerCharacterTransparentMaterialPolicy;
}

export interface GaussianComponentClass {
  [GaussianComponentType.Spark]: SparkComponent;
  [GaussianComponentType.Spark2]: SparkComponent;
  [GaussianComponentType.GaussianSplats3D]: GaussianSplats3DComponent;
  [GaussianComponentType.PlayCanvas]: PlayCanvasGaussianComponent;
}

/** 旧版单文件碰撞配置（向后兼容） */
export interface LegacyCollision {
  /** 模型文件URL */
  url: string;
  /** 变换信息 */
  transform: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  };
  opacity?: number;
  /** 是否 clone 碰撞体作为阴影接收 lightMesh（默认 false） */
  cloneAsLightMesh?: boolean;
}

/** 单个 collision 分块定义 */
export interface CollisionModule {
  /** 分块唯一标识（直接作为 PhysicsWorldManager.rigidBodies 的 key） */
  id: string;
  /** GLB 文件名（相对 baseUrl 拼接，或绝对 URL） */
  file: string;
  /** OBB 中心点世界坐标 */
  center: [number, number, number];
  /** OBB 长宽高（旋转前的本地尺寸） */
  size: [number, number, number];
  /** OBB 欧拉旋转角度（度），XYZ 顺序 */
  rotation: [number, number, number];
}

/** 分块加载策略配置 */
export interface CollisionLoadConfig {
  /** 紧邻块距离阈值（米） */
  neighborDistance: number;
  /** 是否强制保留角色脚下块（防坠落），默认 true */
  keepFootChunk?: boolean;
  /** 卸载延迟（ms），块离开紧邻范围后延迟卸载 */
  unloadDelay?: number;
}

/** 分块碰撞配置 */
export interface ChunkedCollision {
  /** GLB URL 前缀（可选，用于拼接 module.file） */
  baseUrl?: string;
  /** 所有分块定义 */
  modules: CollisionModule[];
  /** 加载策略配置 */
  loadConfig: CollisionLoadConfig;
}

/** Collision 为 LegacyCollision 或 ChunkedCollision 的联合类型 */
export type Collision = LegacyCollision | ChunkedCollision;

/** 类型守卫：判断是否为分块碰撞配置 */
export function isChunkedCollision(c: Collision): c is ChunkedCollision {
  return 'modules' in c && Array.isArray((c as ChunkedCollision).modules);
}
/**
 * 高斯点云场景配置接口
 */
export interface SplatConfig {
  renderOrder: number;
  sphericalHarmonicsDegree: number;
  showLoadingUI: boolean;
  // /** 高斯泼溅文件URL */
  // url: string;
  // /** 高斯泼溅选项 */
  // option: {
  //   sharedMemoryForWorkers?: boolean;
  //   sphericalHarmonicsDegree?: number;
  //   ignoreDevicePixelRatio?: boolean;
  //   enableSIMDInSort?: boolean;
  //   integerBasedSort?: boolean;
  //   splatSortDistanceMapPrecision?: number;
  //   halfPrecisionCovariancesOnGPU?: boolean;
  //   dynamicScene?: boolean;
  //   renderMode?: number;
  //   antialiased?: boolean;
  //   [key: string]: any;
  // };
  // 单场景配置文件URL
  singleSceneConfigPath?: string;
  // 区域替换配置文件URL
  regionReplaceConfigPath?: string;
  // @mkkellogg/gaussian-splats-3d 高斯泼溅选项
  gaussianComponentType: GaussianComponentType;
  gaussianSplats3DOption?: {
    sharedMemoryForWorkers?: boolean;
    sphericalHarmonicsDegree?: number;
    ignoreDevicePixelRatio?: boolean;
    enableSIMDInSort?: boolean;
    integerBasedSort?: boolean;
    splatSortDistanceMapPrecision?: number;
    halfPrecisionCovariancesOnGPU?: boolean;
    dynamicScene?: boolean;
    renderMode?: number;
    antialiased?: boolean;
    /** 渲染分辨率上限，如 [1024, 768]，视口面积超过 width*height 时自动缩放 */
    renderSize?: [number, number];
    [key: string]: any;
  };
  /**
   * @sparkdev 高斯泼溅选项 —— 作用于 **sparkMesh（单个 `SplatMesh`）**。
   *
   * 这些字段最终经 `getViewerOptions` 铺给 `new SplatMesh(...)`，控制单个网格的
   * 加载/LOD/paged 等行为。
   *
   * ⚠️ 请勿与 {@link SplatConfig.sparkRendererOption} 混淆：后者作用于
   * **SparkRenderer（全局渲染器）**，是两个不同层级、不同去向的配置。
   */
  sparkOption?: {
    lod?: boolean | number;
    paged?: boolean;
    nonLod?: boolean;
    extSplats?: boolean;
    enableLod?: boolean;
    lodScale?: number;
    lodAbove?: number;
    behindFoveate?: number;
    coneFov0?: number;
    coneFov?: number;
    coneFoveate?: number;
    compatibilityMode?: SparkCompatibilityMode;
    lodSplatCount?: number;
    maxPagedSplats?: number;
    /**
     * 是否让 SparkRenderer 输出线性颜色（传给 `new SparkRenderer({ encodeLinear })`）。
     *
     * - 开启后处理（renderer.postProcessing）时**须设为 `true`**：使高斯输出 linear，匹配 EffectComposer
     *   的 linear 中间 buffer，避免末尾再做一次 sRGB 编码导致高斯椭球发白（double 编码）。
     * - 不开后处理时保持 `false`（默认）：SparkRenderer 直接输出 sRGB 上屏，颜色正确。
     */
    encodeLinear?: boolean;
    [key: string]: any;
  };
  /** SparkRenderer 深度写入配置 */
  depthWrite?: boolean;

  /**
   * **SparkRenderer（全局渲染器）** 级渲染参数配置。
   *
   * 对应 `@sparkjsdev/spark` / `@tencent/spark` 的 `SparkRendererOptions`，配置存在时
   * 透传到 `SparkComponent.createRenderer` → `new SparkRenderer({...})` 生效。
   * 未配置（`undefined`）时行为与现状完全一致（零回归）。
   *
   * ⚠️ 请勿与 {@link SplatConfig.sparkOption} 混淆：
   * - `sparkRendererOption`：作用于 **SparkRenderer（全局渲染器，整个场景共享一个）**；
   * - `sparkOption`：作用于 **sparkMesh（单个 `SplatMesh` 网格）**。
   *
   * 说明：内部动态管理的字段（受 FPS 监控动态调整的 `maxStdDev`、`minAlpha`、
   * 由 `sparkOption` 决定的 `encodeLinear`/`lodSplatCount`/`maxPagedSplats`、以及
   * `renderer` 本身）保持权威，会覆盖此处的同名配置，因此这里仅建议配置
   * 那些不与上述动态字段冲突的渲染器参数。
   */
  sparkRendererOption?: {
    /** 是否预乘 alpha（默认 true） */
    premultipliedAlpha?: boolean;
    /** 单个 splat 屏幕像素半径上限（默认 512），限制近处巨大 splat 的绘制开销 */
    maxPixelRadius?: number;
    /** 单个 splat 屏幕像素半径下限，剔除过小 splat */
    minPixelRadius?: number;
    /** 高斯边缘衰减系数（默认 1） */
    falloff?: number;
    /** 裁剪范围（默认 1.4），越小裁剪越紧 */
    clipXY?: number;
    /** 焦距调整（默认 1，设 2.0 匹配 PlayCanvas 观感） */
    focalAdjustment?: number;
    /** 景深光圈角度（默认 0，即关闭景深） */
    apertureAngle?: number;
    /** 景深对焦距离 */
    focalDistance?: number;
    /** 预模糊量（默认 0） */
    preBlurAmount?: number;
    /** 模糊量 */
    blurAmount?: number;
    /** 是否使用径向排序（默认 true） */
    sortRadial?: boolean;
    /** 两次排序之间的最小间隔（毫秒，默认 0，即每帧可排序） */
    minSortIntervalMs?: number;
    /** 是否每帧自动更新（默认 true） */
    autoUpdate?: boolean;
    /** 兜底扩展：兼容 @tencent/spark（旧版）与 @sparkjsdev/spark（新版）两套 SDK 的其余渲染器参数 */
    [key: string]: any;
  };

  // PlayCanvas 高斯泼溅选项
  playCanvasOption?: {
    /** Splat 缩放因子 */
    splatScale?: number;
    /** Morton 配置文件 URL */
    mortonConfig?: string;
    /** 渲染容器元素（可选，默认自动创建） */
    container?: HTMLElement;
    /** 是否使用 Gracia SDK */
    useGraciaSDK?: boolean;
    /** 相机配置 */
    camera?: {
      fov?: number;
      near?: number;
      far?: number;
      clearColor?: [number, number, number, number];
    };
    [key: string]: any;
  };

  // @tencent/web-sdk 4DGS 人物模型选项
  gracia4dgsOption?: {
    /** 数据源配置 */
    source?: {
      id: string;
      label: string;
      url: string;
      token?: string;
      audio?: string;
      initialTransform?: any;
    };
    /** 是否自动播放 */
    autoPlay?: boolean;
    /** 音频 URL */
    audioUrl?: string;
    /** 缩放因子 */
    splatScale?: number;
    /** 位置偏移 */
    splatPosition?: [number, number, number];
    /** 启用 mesh 模式 */
    enableMesh?: boolean;
    /** 环境光照配置 */
    envLighting?: {
      sh: number[];
      lightDir: { x: number; y: number; z: number };
      scale?: number;
      ambientBoost?: number;
    };
    /**
     * 是否使用 Gracia SDK（用于 PlayCanvasStatic 类型）
     * - true: 初始化 Gracia SDK，支持 streaming 4DGS 和静态文件
     * - false: 只使用 PlayCanvas 原生 gsplat 组件，仅支持静态文件（.ply, .splat, .ksplat）
     * 默认: PlayCanvasStatic 类型默认为 false
     */
    useGraciaSDK?: boolean;
    [key: string]: any;
  };

  /** 变换信息 */
  transform: {
    position: [number, number, number];
    rotation: number[];
    scale: [number, number, number];
  };
  startPoint?: THREE.Vector3;

  // 每个场景加载进度回调
  onScenesProgress?: (sceneUrl: string, progress: number) => void;
  // 第一个场景加载进度回调
  onFirstSceneProgress?: (sceneUrl: string, progress: number) => void;
}

/**
 * 摄像机参数接口（单方向的具体参数，用于横屏或竖屏）
 */
export interface CameraParamsConfig {
  /** 摄像机视场角 FOV（度，默认 60） */
  fov?: number;
  /** 摄像机远裁剪面距离（默认 1000） */
  far?: number;
  /** 摄像机近裁剪面距离（默认 0.1） */
  near?: number;
  /** OrbitControls 最大极角（度，默认 135，即 Math.PI/2 + 0.8 弧度） */
  maxPolarAngle?: number;
  /** OrbitControls 最小极角（度，默认 0） */
  minPolarAngle?: number;
  /** 摄像机距离（米，覆盖基于角色高度自动计算的默认距离） */
  cameraDistance?: number;
  /** 弹簧臂最大距离/目标臂长（米，默认 5.0） */
  springArmMaxDistance?: number;
  /** 弹簧臂最小距离（米，默认 0.5） */
  springArmMinDistance?: number;
  /** 弹簧臂探测半径（米，默认 0.3） */
  springArmProbeRadius?: number;
  /** 弹簧臂碰撞恢复速度（默认 3.0） */
  springArmRecoverySpeed?: number;
  /** 弹簧臂碰撞收缩速度（默认 15.0） */
  springArmShrinkSpeed?: number;
  /** 是否启用弹簧臂碰撞检测（默认 true） */
  springArmCollisionEnabled?: boolean;
  /**
   * 摄像机注视点的水平偏移（米）
   * 正值向右偏移（角色在屏幕左侧），负值向左偏移（角色在屏幕右侧）
   * 用于将角色置于屏幕一侧，为场景留出更多空间
   * 默认 0（角色在屏幕中央）
   */
  lookAtOffsetX?: number;
  /**
   * 摄像机注视点的Y轴偏移（米）
   * 覆盖基于角色高度自动计算的默认值（默认 1.5，按角色高度比例缩放）
   * 用于调整摄像机注视点的垂直高度
   */
  lookAtOffsetY?: number;
  /**
   * 摄像机注视点的Z轴偏移（米）
   * 基于摄像机朝向的前后方向偏移
   * 正值向摄像机前方偏移，负值向后方偏移
   * 默认 0（无前后偏移）
   */
  lookAtOffsetZ?: number;
}

/**
 * 摄像机配置接口（包含横屏和竖屏两套参数）
 * 每个 CameraConfig 代表一套完整的相机配置，通过 id 标识
 */
export interface CameraConfig {
  /** 摄像机配置唯一标识 */
  id: string;
  /** 配置名称（可选，用于调试显示） */
  name?: string;
  /** 横屏参数 */
  landscape: CameraParamsConfig;
  /** 竖屏参数 */
  portrait: CameraParamsConfig;
}

/**
 * 项目配置接口
 */
export interface ProjectConfig {
  /** 项目名称 */
  name: string;
  /** 渲染器缩放 */
  rendererScale: number;
  /** 是否启用调试器 */
  debugger: boolean;
  /** 米制缩放 */
  meterScale: number;
  /** 高斯泼溅配置 */
  gaussianSplatting: SplatConfig;
  /** 网格模型配置 */
  collision: Collision;

  interactive: {
    /** 模型文件URL */
    url: string;
    /** 变换信息 */
    transform: {
      position: [number, number, number];
      rotation: [number, number, number];
      scale: [number, number, number];
    };
  };
  /** 地形配置 */
  terrain?: {
    /** 高度图URL */
    url: string;
    /** 变换信息 */
    transform: {
      locationCM: [number, number, number];
      rotation: [number, number, number];
      scale: [number, number, number];
    };
    /** 分辨率信息 */
    resolution: {
      totalVertices: [number, number];
      componentVertices: [number, number];
      componentSections: [number, number];
    };
  };
  /**
   * 摄像机配置（可选，不配置则使用默认值）
   * 多套相机配置数组，每套包含横屏和竖屏参数
   */
  camera?: CameraConfig[];
  /** 初始化配置 */
  initial: {
    /** 角色初始化 */
    player: {
      position: Vector3D;
      rotation: Vector3D;
      /**
       * 预设角色ID（可选，对应 LocalModelConfig 中的预设角色 ID）
       * 当配置此字段时，将忽略 model 字段，使用预设角色
       * 可选值如: 'ch03', 'soldier', 'burger', 'erika', 'human_ani' 等
       */
      characterId?: string;
      /** 角色模型配置（可选，用于从配置文件动态加载角色模型） */
      model?: PlayerModelConfig;
      /** 是否隐藏角色模型（默认 false，设为 true 则不显示角色模型） */
      hidden?: boolean;
    };
    /**
     * 摄像机初始配置
     * 指定使用的摄像机配置 ID
     */
    camera?: string;
  };
  interaction?: InteractionZone;
  /** 
   * 交互区域配置
   * 新格式：对象，键为区域名称，值为 InteractionZone
   * 旧格式：InteractionZone 数组
   */
  interactionZones?: Record<string, InteractionZone> | InteractionZone[];
  /** NPC配置 */
  npcs?: NPCsConfig;
  /**
   * 第三方配置
   * 新格式：对象，键为第三方名称，值为 meta.json URL
   * 旧格式：字符串数组，每个元素为 meta.json URL
   */
  'third-party'?: Record<string, string> | string[];
  /** 光照配置（可选，不配置则使用默认光照） */
  lighting?: LightingConfig;
  /** 渲染器配置（可选，不配置则使用默认渲染设置） */
  renderer?: RendererConfig;
  /** 音频配置（可选，不配置则不启用音频模块） */
  audio?: AudioConfig;
  /**
   * 区域交互对话框按钮点击后的跳转配置
   * 支持字符串（固定 URL）或函数（根据 modelType 动态生成）
   * 默认值: '/pages/authorize/index?modelType=${modelType}'
   * 配置后 SDK 内部自动完成 wx 跳转，业务模板无需额外处理
   */
  zoneNavigateUrl?: string | ((modelType: string) => string);
}

export interface ThirdPartyMeta {
  mainJS: string;
  mainPage: string;
}

// ==================== 光照配置类型 ====================

/**
 * 颜色类型 - 支持十六进制字符串或数字
 */
export type ColorValue = string | number;

/**
 * 环境光配置
 */
export interface AmbientLightConfig {
  /** 光源颜色（十六进制，如 "#ffffff" 或 0xffffff） */
  color?: ColorValue;
  /** 光源强度（0-1，默认 0.8） */
  intensity?: number;
}

/**
 * HDRI 环境贴图配置（使用 UltraHDRLoader）
 */
export interface HDRIConfig {
  /** HDRI 贴图文件 URL（支持 .hdr.jpg UltraHDR 格式） */
  url: string;
  /** 环境光强度（默认 1.0） */
  intensity?: number;
  /** 是否将 HDRI 作为场景背景（默认 false） */
  background?: boolean;
  /** 背景模糊度（0-1，仅当 background 为 true 时生效） */
  backgroundBlurriness?: number;
  /** 背景强度（默认 1.0） */
  backgroundIntensity?: number;
  /** 曝光度（默认 1.0，用于色调映射） */
  exposure?: number;
}

/**
 * 阴影配置
 *
 * 字段优先级（Phase-4）：
 * - 光源层显式字段优先
 * - 未提供字段回填 `lighting.shadow.default*`
 * - 仍未提供时回退内置默认值（兼容历史行为）
 */
export interface ShadowConfig {
  /** 是否启用阴影 */
  enabled?: boolean;
  /** 阴影贴图尺寸（默认 2048） */
  mapSize?: number;
  /** 阴影相机配置 */
  camera?: {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
    near?: number;
    far?: number;
  };
  /** 阴影偏移（减少阴影失真，默认 -0.0005） */
  bias?: number;
  /** 法线偏移（默认 0） */
  normalBias?: number;
}

/** 阴影贴图类型（映射到 THREE.*ShadowMap） */
export type ShadowMapType = 'PCFSoft' | 'PCF' | 'VSM' | 'Basic';

/** ShadowCatcher 配置 */
export interface ShadowCatcherConfig {
  /** 初始可见性（默认 false） */
  visible?: boolean;
  /** ShadowCatcher 高度（默认 0） */
  y?: number;
  /** ShadowCatcher 边长（默认 200） */
  size?: number;
  /** ShadowCatcher 透明度（默认 0.3） */
  opacity?: number;
}

/** 对象层阴影批量策略 */
export interface ShadowObjectsConfig {
  /** 批量应用时 castShadow 默认值（默认 true） */
  defaultCast?: boolean;
  /** 批量应用时 receiveShadow 默认值（默认 true） */
  defaultReceive?: boolean;
  /** 名称白名单（可选） */
  includes?: string[];
  /** 名称黑名单（可选，后处理） */
  excludes?: string[];
}

/** 阴影接收 lightMesh 配置 */
export interface ShadowLightMeshConfig {
  /** 是否启用 lightMesh（默认 true） */
  enabled?: boolean;
  /** 独立 lightMesh 模型 URL；存在时优先于 collision.cloneAsLightMesh */
  url?: string;
  /** lightMesh 变换；未配置时回退 collision.transform */
  transform?: {
    position?: [number, number, number];
    rotation?: [number, number, number];
    scale?: [number, number, number];
  };
  /** 调试可见性（默认 false） */
  visible?: boolean;
  /** World Origin Rebase 时是否跟随偏移（默认 true） */
  followWorldOffset?: boolean;
}

/** 跟随人物的阴影方向光配置 */
export interface FollowDirectionalShadowConfig {
  /** 是否启用跟随人物方向光 */
  enabled?: boolean;
  /** 光源名称 */
  name?: string;
  /** 光源颜色 */
  color?: ColorValue;
  /** 光源强度 */
  intensity?: number;
  /** 相对人物位置偏移 */
  offset?: [number, number, number];
  /** 相对人物目标点偏移 */
  targetOffset?: [number, number, number];
  /** 阴影参数 */
  shadow?: ShadowConfig;
}

/** lighting.shadow 配置 */
export interface LightingShadowConfig {
  /**
   * 全局阴影总开关（默认 true，兼容历史行为）
   * 关闭后应同步关闭 renderer.shadowMap.enabled。
   */
  enabled?: boolean;
  /** 阴影贴图类型（默认 PCFSoft，兼容历史行为） */
  type?: ShadowMapType;
  /** 阴影贴图是否自动更新（默认 true） */
  autoUpdate?: boolean;
  /** 全局默认 mapSize（用于回填 per-light 缺省字段） */
  defaultMapSize?: number;
  /** 全局默认 bias（用于回填 per-light 缺省字段） */
  defaultBias?: number;
  /** 全局默认 normalBias（用于回填 per-light 缺省字段） */
  defaultNormalBias?: number;
  /** 阴影颜色（默认黑色） */
  color?: ColorValue;
  /** 阴影透明度（默认 0.3） */
  opacity?: number;
  /** ShadowCatcher 调试参数 */
  catcher?: ShadowCatcherConfig;
  /** 对象层批量投射/接收策略 */
  objects?: ShadowObjectsConfig;
  /** 阴影接收 lightMesh 配置 */
  lightMesh?: ShadowLightMeshConfig;
  /** 跟随人物的方向光配置 */
  followDirectional?: FollowDirectionalShadowConfig;
}

/**
 * 方向光配置
 */
export interface DirectionalLightConfig {
  /** 光源名称（可选，用于调试） */
  name?: string;
  /** 光源颜色 */
  color?: ColorValue;
  /** 光源强度（默认 1.0） */
  intensity?: number;
  /** 光源方向向量（会自动归一化） */
  direction?: Vector3D;
  /** 光源位置（如果提供，将覆盖 direction） */
  position?: Vector3D;
  /** 光源到原点的距离（与 direction 配合使用） */
  distance?: number;
  /** 阴影配置 */
  shadow?: ShadowConfig;
}

/**
 * 灯光影响高斯椭球（Spark 动态局部加光）配置。
 *
 * 说明：
 * - affectGaussian=true 时，运行时会为对应灯光同步一个 `SplatEditSdfType.SPHERE`；
 * - 颜色取灯光 color，强度取灯光 intensity（经归一映射）并乘 gaussianStrength；
 * - 半径默认取灯光 distance（distance<=0 时使用模块兜底半径），可由 gaussianRadius 覆盖。
 */
export interface GaussianDynamicLightConfig {
  /** 是否让该灯光影响 Spark 高斯椭球（默认 false） */
  affectGaussian?: boolean;
  /** 高斯发光球半径（米）。未配置时默认回退到灯光 distance */
  gaussianRadius?: number;
  /** 高斯发光强度系数（0-1，默认 1） */
  gaussianStrength?: number;
}

/**
 * 点光源配置
 */
export interface PointLightConfig extends GaussianDynamicLightConfig {
  /** 光源名称（可选，用于调试） */
  name?: string;
  /** 光源颜色 */
  color?: ColorValue;
  /** 光源强度（默认 1.0） */
  intensity?: number;
  /** 光源位置 */
  position: Vector3D;
  /** 光源照射距离（0 表示无限远，默认 0） */
  distance?: number;
  /** 光源衰减系数（默认 2，物理正确值） */
  decay?: number;
  /**
   * @deprecated 兼容字段，请改用 shadow.enabled
   * 历史行为：castShadow=true 且 shadow 缺失时，等价于 shadow.enabled=true。
   */
  castShadow?: boolean;
  /** 点光阴影配置（缺省字段回填自 lighting.shadow.default*） */
  shadow?: ShadowConfig;
}

/**
 * 含光源信息的 GLB（lightMesh）变换。
 *
 * 与 `ShadowLightMeshConfig.transform` 同构（position/rotation/scale 三元组数组，
 * rotation 单位为「度」，运行时经 `convertRotationToRadians` 转弧度），单独定义以保持类型自洽。
 */
export interface LightMeshTransformConfig {
  /** 位置 [x, y, z]，缺省 [0,0,0] */
  position?: [number, number, number];
  /** 旋转 [x, y, z]，单位「度」，缺省 [0,0,0] */
  rotation?: [number, number, number];
  /** 缩放 [x, y, z]，缺省 [1,1,1] */
  scale?: [number, number, number];
}

/**
 * 含光源信息的 GLB 配置（对应 `lighting.lightMeshes[]`）。
 *
 * ⚠️ 与 `lighting.shadow.lightMesh`（{@link ShadowLightMeshConfig}，「阴影接收网格」）是**完全不同的概念**，
 * 切勿混淆：本配置加载的 GLB 携带内嵌光源（KHR_lights_punctual），由 GLTFLoader 自动解析为
 * THREE 灯光，LightMeshModule 负责还原并按组索引管理；而 `shadow.lightMesh` 仅作为阴影投射/接收的几何代理。
 *
 * 字段存在（数组非空）即启用 LightMeshModule（DA-7 A 方案：字段存在 = register 信号）。
 */
export interface LightMeshConfig extends GaussianDynamicLightConfig {
  /**
   * 组名（可选，用于按组索引/显隐/移除）。
   * 缺省时自动生成 `__lightmesh_<idx>`；重名后者覆盖前者并打印 warn（对齐 directional/point 的 D-7 语义）。
   */
  name?: string;
  /** GLB 资源 URL（必填）。GLTFLoader 加载后内嵌灯光自动解析为 THREE.Light 子节点 */
  url: string;
  /** 基础变换（position/rotation/scale）。应用到整个 gltf.scene 根节点 */
  transform?: LightMeshTransformConfig;
  /** 是否启用该 lightMesh（默认 true）；false 时跳过加载，不创建任何灯光/几何 */
  enabled?: boolean;
}

/**
 * 多光源性能优化配置（Phase 2，对应 `lighting.lightCulling`）。
 *
 * three.js 同屏可用光源数量受限，开启后由 LightCullingModule 以「角色为中心」做槽位裁剪：
 * 每隔 `updateInterval` 收集场景内可裁剪光源（PointLight/SpotLight，含 lightMesh 提取灯光与 lighting.points），
 * 按到角色的距离排序，仅启用最近 `maxActiveLights` 盏（其余 `visible=false`）。方向光/环境光/HDRI 不参与裁剪。
 *
 * `enabled === true` 时才注册 LightCullingModule（性能特性显式 opt-in）。
 */
export interface LightCullingConfig {
  /** 是否启用裁剪（默认 false）。仅 true 时注册模块 */
  enabled?: boolean;
  /** 最大同时启用的可裁剪光源数（槽位数，默认 8） */
  maxActiveLights?: number;
  /** 超过该距离（米）的光源一律关闭；`0` = 不做距离上限（仅按槽位数裁剪）。默认 0 */
  maxDistance?: number;
  /** 裁剪刷新节流（毫秒，默认 200）。越小越跟手、越大越省 */
  updateInterval?: number;
  /** 距离来源：本期固定 `'character'`（以角色为中心）；`'camera'` 预留扩展。默认 'character' */
  distanceSource?: 'character' | 'camera';
}

/**
 * 定时开关灯调度配置（Phase 3，对应 `lighting.lightSchedules[]`）。
 *
 * 与 TOD 系统联动：LightScheduleModule 订阅 TOD 时间事件，按 `[onHour, offHour)` 判定目标光源「应亮/应灭」，
 * 开关瞬间对 intensity 做淡入淡出（不硬切）。仅在 `lighting.timeOfDay` 存在（TOD 启用）且本数组非空时注册。
 *
 * - 调度只驱动 intensity（亮度），裁剪（lightCulling）只切 visible，二者正交、互不覆盖。
 * - 作用对象为手动光源（point/directional）与 lightMesh 灯光，方向光默认光、SkySun、HDRI 不建议纳入。
 */
export interface LightScheduleConfig {
  /** 调度名称（可选，用于调试） */
  name?: string;
  /**
   * 目标标识数组：可为光源 `name`（point/directional 的 name，或 lightMesh 内嵌灯光的 name）
   * 或 lightMesh 组名（`lighting.lightMeshes[].name`，整组灯光一起开关）。
   */
  targets: string[];
  /** 开灯时刻（0–24 含小数） */
  onHour: number;
  /** 关灯时刻（0–24 含小数）。`offHour < onHour` 视为跨午夜（如 18→6 表示 18:00 开、次日 6:00 关） */
  offHour: number;
  /** 开/关瞬间 intensity 淡入淡出时长（秒，默认 1.0）。`0` = 硬切 */
  transitionDuration?: number;
}

/**
 * 完整光照配置
 */
export interface LightingConfig {
  /** 环境光配置 */
  ambient?: AmbientLightConfig;
  /** HDRI 环境贴图配置 */
  hdri?: HDRIConfig;
  /** 方向光配置数组 */
  directional?: DirectionalLightConfig[];
  /** 点光源配置数组 */
  points?: PointLightConfig[];
  /**
   * 含光源信息的 GLB（lightMesh）配置数组（Phase 1）。
   * 字段存在且非空即启用 LightMeshModule：逐项加载 GLB、应用 transform、还原内嵌光源并按组管理。
   * 注意与 `shadow.lightMesh`（阴影接收网格）区分。
   */
  lightMeshes?: LightMeshConfig[];
  /**
   * 多光源性能优化（Phase 2）。`enabled === true` 时注册 LightCullingModule，
   * 以角色为中心仅启用最近 N 盏可裁剪光源（PointLight/SpotLight），远处自动关闭。
   */
  lightCulling?: LightCullingConfig;
  /**
   * 定时开关灯调度数组（Phase 3）。与 TOD 联动按时段平滑开关目标光源。
   * 仅 `timeOfDay` 存在且本数组非空时注册 LightScheduleModule。
   */
  lightSchedules?: LightScheduleConfig[];
  /** 天空配置（程序化天空和太阳） */
  sky?: SkyConfig;
  /** 云配置 */
  cloud?: CloudConfig;
  /** 阴影扩展配置 */
  shadow?: LightingShadowConfig;
  /**
   * TOD（Time of Day）协调配置。
   *
   * 字段存在即启用 todModule（DA-7 A 方案）；缺省时完全不注册 TOD，零侵入。
   * 详细设计见 `light/tod/plan/tod-phase-1-mvp.md`。
   */
  timeOfDay?: TodConfig;
}

// ==================== TOD（Time of Day）配置 ====================

/**
 * 24 小时 5 段制 phase 枚举（与 `light/tod/tod-types.ts` 中 TodPhase 保持一致）。
 *
 * - midnight：00:00 子夜
 * - dawn    ：05:30 黎明日出
 * - day     ：09:00 白天
 * - dusk    ：18:30 黄昏日落
 * - night   ：20:30 入夜
 */
export type TodPhase = 'midnight' | 'dawn' | 'day' | 'dusk' | 'night';

/**
 * Sky 关键帧字段（TOD 配置使用）
 */
export interface TodSkyKeyframe {
  /** 太阳高度角（度，0=地平线，90=天顶） */
  elevation: number;
  /** 太阳方位角（度，-180~180） */
  azimuth: number;
  /** 大气浑浊度 */
  turbidity: number;
  /** 瑞利散射系数 */
  rayleigh: number;
  /** 米氏散射系数（0-0.1，缺省 0.005）— 控制太阳周围光晕强度。v1.1.0 接入 TOD 驱动 */
  mieCoefficient?: number;
  /** 米氏方向性（0-1，缺省 0.8）— 控制太阳光晕集中程度。v1.1.0 接入 TOD 驱动 */
  mieDirectionalG?: number;
}

/**
 * 太阳光关键帧字段
 */
export interface TodSunKeyframe {
  color: ColorValue;
  intensity: number;
  /**
   * 太阳圆盘（Sky shader sundisk）显隐，缺省沿用默认 true。
   * v1.1.0：随 phase 控制（如 night/midnight 段隐藏圆盘）。仅作用于视觉圆盘，不影响 SkySun 平行光打光。
   */
  showSunDisc?: boolean;
}

/**
 * 环境光关键帧字段
 */
export interface TodAmbientKeyframe {
  color: ColorValue;
  intensity: number;
  /**
   * HDRI 模式下该相位的 IBL 环境强度（scene.environmentIntensity 的基准值，随 TOD 时间连续插值）。
   * 缺省时回退到 `intensity`（二者同为「环境光亮度」语义；HDRI 模式下 AmbientLight 被关闭，由 IBL 单一供光）。
   * 仅 HDRI 模式生效；非 HDRI 模式 `intensity` 仍驱动 AmbientLight，本字段忽略。
   */
  iblIntensity?: number;
}

/**
 * 完整关键帧定义（DEFAULT_KEYFRAMES 元素类型）。
 */
export interface TodKeyframe {
  /** 0–24 小时（含小数） */
  hour: number;
  phase: TodPhase;
  sky: TodSkyKeyframe;
  sun: TodSunKeyframe;
  ambient: TodAmbientKeyframe;
  /**
   * 该 phase 的 HDRI URL（可选）。
   * 优先级：keyframe.hdriUrl > config.hdriUrls[phase]；都缺省时不切换 HDRI。
   */
  hdriUrl?: string;
}

/**
 * 用户配置形态：部分关键帧（深合并到 DEFAULT_KEYFRAMES）。
 *
 * - phase 为合并主键（必填，非 hour）
 * - sky / sun / ambient 子对象支持字段级 partial 覆盖
 */
export interface PartialTodKeyframe {
  phase: TodPhase;
  hour?: number;
  sky?: Partial<TodSkyKeyframe>;
  sun?: Partial<TodSunKeyframe>;
  ambient?: Partial<TodAmbientKeyframe>;
  hdriUrl?: string;
}

/**
 * `initialTime` 多形态输入。
 *
 * - number       ：0–24（含小数，如 6.5 = 06:30）
 * - 'HH:mm'      ：24h 字符串（如 '06:30'）
 * - {hour, minute}: 显式分钟
 * - 'system'     ：读取本地系统时间 hour + minute/60
 */
export type InitialTimeInput = number | string | { hour: number; minute: number } | 'system';

/**
 * TOD 配置（对应 `lighting.timeOfDay`）。
 *
 * 所有字段均为可选；缺省时 todModule 使用内置 DEFAULT_KEYFRAMES + 默认运行参数。
 */
export interface TodConfig {
  /**
   * 初始时间（多形态）。
   * @default 12（正午）
   */
  initialTime?: InitialTimeInput;
  /**
   * 启动后是否自动 play。
   * @default false
   */
  autoPlay?: boolean;
  /**
   * 时间流速倍率。
   *
   * `1.0` = 真实时间流逝（真实 86400 秒走完游戏内 24 小时）；
   * 想 N 秒走完一天设 `86400 / N`（如 3600 → 24 秒一天）。
   * @default 1.0
   */
  speed?: number;
  /**
   * 用户自定义关键帧（按 phase 主键深合并到 DEFAULT_KEYFRAMES）。
   */
  keyframes?: PartialTodKeyframe[];
  /**
   * 是否启用 TOD 的 IBL（HDRI 环境光）通道。默认 `true`。
   *
   * - `true`：按 `envMapMode`（hdriUrls 懒加载 / renderEnvMap 烘焙）提供 scene.environment 作为环境光，
   *   并关闭关键帧 AmbientLight（IBL 单源，避免双计）。
   * - `false`：彻底关闭 IBL（不注册 hdri / gaussianEnvMap、忽略 hdriUrls / envMapMode），
   *   环境光改由关键帧 `ambient`（color/intensity）驱动的 AmbientLight 提供，随时段连续变化。
   *
   * 仅 TOD 模式生效。
   * @default true
   */
  hdriEnable?: boolean;
  /**
   * HDRI URL 映射（phase → url），优先级低于 keyframe.hdriUrl。
   */
  hdriUrls?: Partial<Record<TodPhase, string>>;
  /**
   * HDRI LRU 缓存峰值；当前显示中的 phase 永不淘汰。
   * @default 2
   */
  maxCachedPhases?: number;
  /**
   * 跨 phase 切换 HDRI 时的过渡模式：
   * - `'none'`：硬切（直接替换 scene.environment，瞬跳）
   * - `'intensity'`：环境强度淡入淡出（先把 environmentIntensity 降到 0，在最暗处换图，再升回目标值，平滑且零 shader 侵入；
   *   过渡中可由 `transitionAmbientCompensation` 配置一盏补偿环境光反向补足整体亮度，消除 PBR 物体先暗后亮的突变）
   *
   * 仅 TOD 模式生效；非 TOD 路径零影响。
   * @default 'intensity'
   */
  hdriTransitionMode?: 'none' | 'intensity';
  /**
   * 跨 phase 时 HDRI 过渡时长（秒）。`'intensity'` 模式下为「淡出 + 淡入」总时长。
   * 仅 TOD 模式生效。
   * @default 0.5
   */
  transitionDuration?: number;
  /**
   * `'intensity'` 过渡淡入淡出的「最暗点」系数（0~1）：过渡中点 environmentIntensity 不再降到 0，
   * 而是只降到 `transitionSwapAlpha × 目标 environmentIntensity`，并在此最暗点完成贴图 swap。
   * 值越小越暗（换图越不易察觉，但金属/镜面物体越接近全黑）；值越大越亮（金属物体不易变暗，但换图瞬间 pop 越明显）。
   * 设为 0 等价于旧行为（淡到全黑再换图）。仅 `'intensity'` 模式 + TOD 模式生效。
   * @default 0.25
   */
  transitionSwapAlpha?: number;
  /**
   * `'intensity'` 过渡的补偿环境光系数。过渡中 IBL 环境强度从目标值降到 0 再升回，
   * 期间会以白色 AmbientLight 反向补光，峰值强度 = `transitionAmbientCompensation × 目标 environmentIntensity`
   * （落在 IBL 最暗的中点时刻），用于消除 PBR 物体（如人物）受光「先暗后亮」的突变。
   * 设为 0 关闭补偿。仅 `'intensity'` 模式 + TOD 模式生效。
   * @default 1.0
   */
  transitionAmbientCompensation?: number;
  /**
   * TOD 刷新颗粒度：相邻两次 applyTime（驱动 sky/sun/ambient/hdri）的最小模拟小时间隔。
   * 值越小切换越平滑（`0` = 每帧刷新），越大越省。单位为模拟小时（`0.25` = 15 模拟分钟）。
   * 仅 TOD 模式生效。
   * @default 0.25
   */
  applyThrottleHour?: number;
  /**
   * 是否把每个相位的 HDRI 环境贴图同时作为 scene.background 显示。
   * 开启后切相位时背景跟随 HDRI 一起淡入淡出；关闭则只用作 IBL 环境光、不显示为背景。
   * 仅 TOD 模式生效。
   * @default false
   */
  hdriAsBackground?: boolean;
  /**
   * TOD 太阳光方向模式（仅当存在 `shadow.followDirectional` 时生效）。
   *
   * TOD 模式下会由 TOD 接管「跟随玩家、投射阴影」的方向光（复用 followDirectional 的阴影/跟随参数），
   * 并隐藏 SkySun 的冗余平行光。该开关决定这盏被接管的太阳光的**方向**：
   * - `true`（默认）：固定为 `shadow.followDirectional.offset` 的方向角度（阴影角度稳定、不随昼夜旋转）。
   * - `false`：跟随 TOD 的 `elevation/azimuth`（阴影方向随昼夜旋转，与天空太阳一致）。
   *
   * 注：无论该开关取值，太阳光的**颜色/强度**都由 TOD 关键帧（sun.color/intensity）驱动。
   * @default true
   */
  sunUseFixedAngle?: boolean;
  /**
   * 高斯整体昼夜染色（Phase 2.1）总开关。
   *
   * 开启后，TOD 经事件总线驱动一个 scene 级全局染色（Spark `SplatEdit(MULTIPLY)` + `SplatEditSdf(type=ALL)`），
   * 让高斯泼溅主体随昼夜整体偏色 + 夜晚压暗，与天空/光照氛围一致。
   * 高斯无 PBR 受光管线，此处为「体积式调色」而非物理受光。
   *
   * 染色 = 「色相轴」×「亮度轴」（二者正交、各自可独立调强度）：
   *   rawChroma  = mix(sun.color, ambient.color, gaussianTintAmbientWeight)
   *   hue        = rawChroma / max(r,g,b)                                   // 峰值归一：只保留色偏、剥离亮度（避免夜晚二次压暗）
   *   colorCast  = lerp(white, hue, gaussianTintColorStrength)              // 色相轴
   *   nightMul   = lerp(gaussianTintNightDarkness, 1, clamp01(L / maxL))    // L = sun.intensity + ambient.intensity
   *   brightness = lerp(1, nightMul, gaussianTintDarknessStrength)          // 亮度轴
   *   finalTint  = colorCast × brightness（MULTIPLY 下发）
   *
   * 仅 TOD 模式（`lighting.timeOfDay` 存在）生效；显式设为 `false` 即关闭，不创建任何 SplatEdit。
   * @default true
   */
  gaussianTint?: boolean;
  /**
   * 色源的 sun/ambient 混合权重 `w`：`rawChroma = mix(sun.color, ambient.color, w)`。
   * `0` = 完全取太阳色；`1` = 完全取环境色。
   * 仅 `gaussianTint` 开启时生效。
   * @default 0.5
   */
  gaussianTintAmbientWeight?: number;
  /**
   * 【色相轴强度，0–1】用户对「整体偏色」影响的最终调节。
   * 在白色（无色偏）与归一化色相 `hue` 之间 lerp：`colorCast = lerp(white, hue, 本值)`。
   * `0` = 完全不染色（仅保留夜晚压暗的灰度）；`1` = 完全使用色偏。
   * 调小可缓解 dawn/dusk 因关键帧 HSL 色相过渡而显得过绿/过红的问题。
   * 仅 `gaussianTint` 开启时生效。
   * @default 0.6
   */
  gaussianTintColorStrength?: number;
  /**
   * 【亮度轴强度，0–1】用户对「夜晚压暗」影响的最终调节。
   * 在「不压暗(1)」与「按时段压暗 nightMul」之间 lerp：`brightness = lerp(1, nightMul, 本值)`。
   * `0` = 完全不压暗（高斯始终保持原亮度）；`1` = 完全按 nightMul 压暗。
   * 仅 `gaussianTint` 开启时生效。
   * @default 0.7
   */
  gaussianTintDarknessStrength?: number;
  /**
   * 夜晚压暗的「最暗地板」系数（0–1）：最暗时刻（光照强度 0）的 `nightMul` 下限。
   * `nightMul = lerp(gaussianTintNightDarkness, 1, clamp01(L / maxL))`。
   * 值越小夜晚理论上越黑（最终还受 `gaussianTintDarknessStrength` 缩放）。
   * 仅 `gaussianTint` 开启时生效。
   * @default 0.25
   */
  gaussianTintNightDarkness?: number;
  /**
   * 环境贴图（IBL / scene.environment）来源模式（Phase 2.2）：
   * - `'hdriUrls'`（默认）：维持 Phase 1 行为，HDRI 由 `timeOfDay.hdriUrls` 按相位懒加载驱动。
   * - `'renderEnvMap'`：忽略 `hdriUrls`，改由 Spark `SparkRenderer.renderEnvMap` 在每次 phase 跨界时把
   *   「含程序化天空的当前场景」烘焙成环境贴图注入 `scene.environment`，使 PBR mesh 反射随昼夜实时变化。
   *
   * 两种模式互斥（`renderEnvMap` 时即使配了 hdriUrls 也不加载）。仅 TOD 模式生效。
   * @default 'hdriUrls'
   */
  envMapMode?: 'hdriUrls' | 'renderEnvMap';
  /**
   * `envMapMode='renderEnvMap'` 时的烘焙立方图分辨率（单面像素）。越大反射越清晰但越耗显存/耗时。
   * 仅 `renderEnvMap` 模式生效。
   * @default 256
   */
  renderEnvMapSize?: number;
  /**
   * `envMapMode='renderEnvMap'` 时烘焙是否排除「角色」对象（`userData.isCharacter === true` 的 Object3D 子树），
   * 避免把角色自身烤进反射环境。
   * 仅 `renderEnvMap` 模式生效。
   * @default true
   */
  renderEnvMapHideCharacter?: boolean;
}

/**
 * 云配置（基于粒子/精灵云）
 *
 * @deprecated v1.1.0（20260611-tod-system-phase1-fix）：Sprite 假云模块已移除，本配置不再被任何模块消费。
 *   保留类型仅为兼容历史场景 JSON 反序列化（含 `lighting.cloud` 字段不报错）；运行期会打印一次 deprecation warn 并忽略。
 *   云相关参数请改用 `lighting.sky` 的 cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation（当前为 uniform 占位）。
 */
export interface CloudConfig {
  /** 云的数量（10-500，默认 100）*/
  count?: number;
  /** 云的高度（默认 200）*/
  height?: number;
  /** 云的高度变化范围（默认 50）*/
  heightVariation?: number;
  /** 云的分布范围（默认 1000）*/
  spread?: number;
  /** 云的透明度（0-1，默认 0.6）*/
  opacity?: number;
  /** 云的缩放（默认 1）*/
  scale?: number;
  /** 云的颜色（支持十六进制数字如 0xffffff 或字符串如 '#e8eeee'，默认白色）*/
  color?: number | string;
  /** 云的移动速度（默认 0.5）*/
  speed?: number;
  /** 是否启用云的动画（默认 true）*/
  animate?: boolean;
}

/**
 * 天空配置（基于 Three.js Sky Shader）
 * 参考: https://github.com/mrdoob/three.js/blob/master/examples/webgl_shaders_sky.html
 * 注意: 配置了 sky 对象即视为启用天空，enabled 字段可选（用于显式禁用）
 */
/**
 * 天空下的太阳配置（SkyModule D-5 / §3.3.3）
 *
 * 说明：
 * - `position` 字段被**忽略**，始终由 `SkyConfig.elevation / azimuth` 经球→笛卡尔换算得出。
 *   保留该字段仅为兼容历史 JSON，不作为输入参数。
 * - SkyModule 创建的 `THREE.DirectionalLight` 跟随 Sky shader 的 sunPosition 同步。
 */
export interface SkySunConfig {
  /** 太阳光颜色（默认 0xffffff） */
  color?: number | string;
  /** 太阳光强度（默认 1） */
  intensity?: number;
  /** SkySun 平行光（DirectionalLight）显隐，默认 true。关闭后停止打光与投影，但不影响视觉太阳圆盘。v1.1.0 新增 */
  visible?: boolean;
  /** @deprecated 被忽略 — 始终由 SkyConfig.elevation/azimuth 计算 */
  position?: Vector3D;
  /** 太阳光阴影配置（缺省字段回填自 lighting.shadow.default*） */
  shadow?: ShadowConfig;
}

export interface SkyConfig {
  // v20260427-light-ecs-module（ADR-7 / DA-4）：已删除 enabled 字段；
  // 采用「字段存在性 = register 信号」语义，配置了 sky 对象即视为启用。

  /** 浑浊度（0-20，默认 10）- 大气浑浊程度，数值越高天空越雾蒙蒙 */
  turbidity?: number;
  /** 瑞利散射系数（0-4，默认 3）- 影响天空蓝色深浅 */
  rayleigh?: number;
  /** 米氏散射系数（0-0.1，默认 0.005）- 控制太阳周围光晕强度 */
  mieCoefficient?: number;
  /** 米氏方向性（0-1，默认 0.7）- 控制太阳光晕集中程度 */
  mieDirectionalG?: number;
  /** 太阳高度角（0-90度，默认 2）- 0度为地平线，90度为天顶 */
  elevation?: number;
  /** 太阳方位角（-180到180度，默认 180）- 太阳水平方向 */
  azimuth?: number;
  /** 视觉太阳圆盘（Sky shader sundisk）显隐，默认 true。v1.1.0 新增，独立于 SkySun 平行光 */
  showSunDisc?: boolean;
  /**
   * 云噪声尺度（默认 0.0002）。v1.1.0 新增：uniform 占位，当前 Sky 着色器不消费，无可见云效果，仅打通数据链路。
   */
  cloudScale?: number;
  /** 云流动速度（默认 0.0001）。uniform 占位，同上。 */
  cloudSpeed?: number;
  /** 云覆盖度（默认 0.4）。uniform 占位，同上。 */
  cloudCoverage?: number;
  /** 云浓度（默认 0.4）。uniform 占位，同上。 */
  cloudDensity?: number;
  /** 云高度（默认 0.5）。uniform 占位，同上。 */
  cloudElevation?: number;
  /** 太阳 DirectionalLight 配置（D-5 新增） */
  sun?: SkySunConfig;
}

/**
 * ToneMapping 类型枚举
 * 参考: https://threejs.org/docs/#api/en/constants/Renderer
 */
export type ToneMappingType = 'None' | 'Linear' | 'Reinhard' | 'Cineon' | 'ACESFilmic' | 'AgX' | 'Neutral';

/**
 * ToneMapping 配置
 */
export interface ToneMappingConfig {
  /** ToneMapping 类型（默认 'ACESFilmic'） */
  type?: ToneMappingType;
  /** 曝光度（默认 1.0，范围 0-5） */
  exposure?: number;
}

/**
 * 渲染器配置
 */
export interface RendererConfig {
  /** ToneMapping 配置（Three.js 原生，renderer.toneMapping） */
  toneMapping?: ToneMappingConfig;
  /**
   * 后处理配置（基于 pmndrs/postprocessing）
   *
   * 「字段存在即启用」语义：省略 postProcessing 字段即完全不创建 EffectComposer，
   * 主渲染循环维持原生 renderer.render，零额外开销。
   */
  postProcessing?: PostProcessingConfig;
}

// ==================== 后处理配置类型（pmndrs/postprocessing） ====================

/**
 * pmndrs ToneMapping 模式枚举
 * 对应 postprocessing 库的 ToneMappingMode；命名为 pmndrsToneMapping 以区分 Three.js 原生 toneMapping。
 */
export type PmndrsToneMappingMode =
  | 'Linear'
  | 'Reinhard'
  | 'Reinhard2'
  | 'Reinhard2Adaptive'
  | 'Uncharted2'
  | 'OptimizedCineon'
  | 'Cineon'
  | 'ACESFilmic'
  | 'AgX'
  | 'Neutral';

/** SMAA 抗锯齿质量预设 */
export type SmaaQuality = 'low' | 'medium' | 'high' | 'ultra';

/**
 * 抗锯齿（Antialiasing / SMAA）配置
 */
export interface AntialiasingConfig {
  /** 是否启用（默认 false，需显式开启） */
  enabled?: boolean;
  /** SMAA 质量预设（默认 'high'） */
  preset?: SmaaQuality;
}

/**
 * 泛光（Bloom）配置
 */
export interface BloomConfig {
  /** 是否启用（默认 false，需显式开启） */
  enabled?: boolean;
  /** 泛光强度（默认 1.0） */
  intensity?: number;
  /** 亮度阈值，越高越只有高亮区域泛光（默认 0.9，范围 0-1） */
  luminanceThreshold?: number;
  /** 亮度阈值平滑度（默认 0.025） */
  luminanceSmoothing?: number;
  /** 模糊半径，仅 mipmapBlur 时生效（默认 0.85） */
  radius?: number;
  /** 是否启用 mipmap 模糊（默认 true） */
  mipmapBlur?: boolean;
}

/**
 * 屏幕空间环境光遮蔽（SSAO）配置
 */
export interface SSAOConfig {
  /** 是否启用（默认 false，需显式开启） */
  enabled?: boolean;
  /** 每像素采样数（默认 9） */
  samples?: number;
  /** 采样螺旋圈数，建议质数（默认 7） */
  rings?: number;
  /** 采样半径，相对分辨率的比例（默认 0.1825，范围 1e-6 ~ 1.0） */
  radius?: number;
  /** 遮蔽强度（默认 1.0） */
  intensity?: number;
  /** 遮蔽偏置，消除深度不连续伪影（默认 0.025） */
  bias?: number;
  /** 阴影平滑度，越低对比越高（默认 0.01） */
  fade?: number;
  /** 渲染分辨率缩放（默认 1.0，降低可提升性能） */
  resolutionScale?: number;
}

/**
 * pmndrs ToneMapping 配置（后处理色调映射，独立于 Three.js renderer.toneMapping）
 */
export interface PmndrsToneMappingConfig {
  /** 是否启用（默认 true，颜色基础项；后处理启用后原生 toneMapping 被旁路，由其接管避免画面偏亮） */
  enabled?: boolean;
  /** 色调映射模式（默认 'ACESFilmic'） */
  mode?: PmndrsToneMappingMode;
  /**
   * 曝光（默认 1.0，对齐原生 renderer.toneMappingExposure）。
   *
   * 注意：postprocessing 的 ToneMappingEffect 无独立 exposure 参数，曝光通过全局
   * renderer.toneMappingExposure 生效；本模块在接管期间将其设为此值，dispose 时还原。
   */
  exposure?: number;
}

/**
 * 后处理总配置（挂在 renderer.postProcessing，与 toneMapping 同级）
 *
 * 第一期支持 Antialiasing / Bloom / SSAO / pmndrsToneMapping 四种效果。
 */
export interface PostProcessingConfig {
  /** 后处理总开关（默认 true；置 false 等价于不创建 composer） */
  enabled?: boolean;
  /** MSAA 多重采样数，需 WebGL2（默认 0 关闭） */
  multisampling?: number;
  /** 抗锯齿（SMAA） */
  antialiasing?: AntialiasingConfig;
  /** 泛光 */
  bloom?: BloomConfig;
  /** 屏幕空间环境光遮蔽 */
  ssao?: SSAOConfig;
  /** pmndrs 后处理色调映射 */
  pmndrsToneMapping?: PmndrsToneMappingConfig;
}

// ==================== 音频配置类型（v1.3.0 / audio-ecs-module Phase 1）====================

/**
 * 音频总配置（与 LightingConfig / SkyConfig 同层）
 *
 * 设计：「字段存在即启用」（ADR-7 / D-6），不包含 enabled 字段；
 * 省略 audio 字段即不启用音频模块。
 */
export interface AudioConfig {
  /** Listener 全局音量与静音 */
  listener?: AudioListenerConfig;
  /** 背景音乐（默认 2D） */
  bgm?: AudioBgmConfig[];
  /** 音效（支持 2D / 3D） */
  sfx?: AudioSfxConfig[];
  /** 音频触发空间定义（被 sfx/bgm 通过 trigger.zoneId 引用） */
  audioZones?: AudioZoneConfig[];
}

/**
 * AudioListener 全局音量与静音配置
 */
export interface AudioListenerConfig {
  /** 总主音量 0-1（默认 1） */
  masterVolume?: number;
  /** BGM 类音量 0-1（默认 1） */
  bgmMasterVolume?: number;
  /** SFX 类音量 0-1（默认 1） */
  sfxMasterVolume?: number;
  /** 全局静音 */
  muted?: boolean;
}

/**
 * 背景音乐轨道配置（语义上为 2D 全场覆盖）
 */
export interface AudioBgmConfig {
  /** 轨道唯一 ID */
  id: string;
  /** 音频资源 URL */
  url: string;
  /** BGM 默认 2D（语义清晰，为编辑器提示；实现侧按 2D 处理） */
  kind?: '2d';
  /** 是否循环播放（默认 true） */
  loop?: boolean;
  /** 单条音轨音量 0-1（默认 1） */
  volume?: number;
  /** trigger.type==='always' 时进入场景立即播放 */
  autoPlay?: boolean;
  /** 加载模式：always=始终加载，zoneLazy=按 zone 触发懒加载并离区后延迟卸载 */
  loadMode?: AudioLoadMode;
  /** loadMode='zoneLazy' 时离开暂停区后的延迟卸载时间（ms，默认 15000） */
  unloadDelayMs?: number;
  /** 触发配置 */
  trigger: AudioTriggerConfig;
}

/**
 * 音效轨道配置（支持 2D 全局 / 3D 空间音效）
 */
export interface AudioSfxConfig {
  /** 轨道唯一 ID */
  id: string;
  /** 音频资源 URL */
  url: string;
  /** 必填：2d 全局 / 3d 空间音效 */
  kind: '2d' | '3d';
  /** 是否循环播放（默认 false） */
  loop?: boolean;
  /** 单条音轨音量 0-1（默认 1） */
  volume?: number;
  /** 是否自动播放 */
  autoPlay?: boolean;
  /** 加载模式：always=始终加载，zoneLazy=按 zone 触发懒加载并离区后延迟卸载 */
  loadMode?: AudioLoadMode;
  /** loadMode='zoneLazy' 时离开暂停区后的延迟卸载时间（ms，默认 15000） */
  unloadDelayMs?: number;
  // ===== 3D-only =====
  /** 参考距离（默认 1，单位 m），refDistance 内为最大音量 */
  refDistance?: number;
  /** 衰减系数（默认 1，越大衰减越快） */
  rolloffFactor?: number;
  /** 最远可听距离（默认 10000） */
  maxDistance?: number;
  /** Web Audio 衰减模型（默认 'inverse'） */
  distanceModel?: 'linear' | 'inverse' | 'exponential';
  /** 3D 自定义音源世界坐标（与 trigger.zoneId 二选一；都缺时退化为 listener 位置即等同 2D） */
  position?: Vector3D;
  /**
   * 仅对 trigger.type==='audioZone' 生效：离开 zone 后再次进入时的播放头策略
   * - restart：每次回区都从头播
   * - resume：从离区时位置续播
   * - continuous：按离区时长推进播放头，模拟“声音一直在后台流逝”
   * - 默认值（未配置时）：loop=true → continuous；loop=false → restart
   */
  reenterPlayheadMode?: AudioZoneReenterPlayheadMode;
  /** 触发配置 */
  trigger: AudioTriggerConfig;
}

/** audioZone 触发音轨的回区播放头策略 */
export type AudioZoneReenterPlayheadMode = 'restart' | 'resume' | 'continuous';

/** 轨道加载模式 */
export type AudioLoadMode = 'always' | 'zoneLazy';

/**
 * audioZone 触发细粒度配置
 * - zoneId：兼容旧字段，等价于 triggerZoneId/pauseZoneId 都使用该值
 * - triggerZoneId：进入该区开始播放
 * - pauseZoneId：离开该区暂停（并可触发延迟卸载）
 */
export interface AudioZoneTriggerConfig {
  type: 'audioZone';
  zoneId?: string;
  triggerZoneId?: string;
  pauseZoneId?: string;
}

/**
 * 音频触发配置
 * - always：进入场景 + 首次手势后立即播放
 * - audioZone：玩家进入 triggerZone 才播放，离开 pauseZone 才暂停
 */
export type AudioTriggerConfig = { type: 'always' } | AudioZoneTriggerConfig;

/**
 * 音频触发空间配置（区分联合，TS 可按 shape 自动收窄）
 *
 * 注意：box 的 size 按 AABB 全尺寸语义（size.x = 完整 X 长度），不是半边长。
 */
export type AudioZoneConfig =
  | { id: string; shape: 'sphere'; center: Vector3D; radius: number }
  | { id: string; shape: 'box'; center: Vector3D; size: Vector3D };
