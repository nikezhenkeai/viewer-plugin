import {
  ProjectConfig,
  SplatConfig,
  NPCsConfig,
  NPCSpawnConfig,
  NPCModelDefinition,
  PlayerModelConfig,
  LightingConfig,
  CameraConfig,
  CameraParamsConfig,
  RendererConfig,
  SkyConfig,
  CloudConfig,
  AudioConfig,
  isChunkedCollision,
  PostProcessingConfig,
} from '../../../types';
import { DialogueOptionConfig } from '../../../types/npc';

/**
 * @changelog
 * | 版本   | 变更说明                                                                                            | 关联                                                                                  |
 * | v1.1.0 | Hotfix BUG-001：loadConfig 幂等 + 并发去重（避免 LightModule.init 并发调用 getLightingConfig 抛错） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.2 CORR-010          |
 * | v1.2.0 | 实现 getAudioConfig() 透出 ProjectConfig.audio                                                      | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-1-types-and-config.md             |
 * | v1.3.0 | 修复 audio 相对路径解析：bgm/sfx URL 统一走 resolveUrl，避免远端 meta 下 decodeAudioData 失败         | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-6-panels-and-docs.md BUG: BGM-001 |
 * | v1.4.0 | 新增 getPostProcessingConfig()：透出 renderer.postProcessing，供 PostProcessingModule 按需注册        | REQ: 20260617-postprocessing TECH: postprocessing-pmndrs-integration |
 * /@changelog
 *
 * @author fancylin
 */

/**
 * NPC完整配置（从外部文件加载）
 */
export interface NPCFileConfig {
  /** NPC模型定义列表 */
  models?: NPCModelDefinition[];
  /** NPC生成列表 */
  list?: NPCSpawnConfig[];
}

/**
 * 配置管理器
 * 负责加载和管理项目配置
 */
export class ConfigManager {
  private config: ProjectConfig | null = null;
  private configUrl: string;
  /** meta.json 所在目录的 URL，用于解析相对路径 */
  private baseUrl: string;
  /**
   * 第三方 meta.json URL（来自 URL 查询参数 ?third-party=...）
   * 加载原场景配置后，会将此 JSON 的字段深度合并到 config 中
   */
  private thirdPartyUrl?: string;

  constructor(configUrl: string, thirdPartyUrl?: string) {
    this.configUrl = configUrl;
    this.thirdPartyUrl = thirdPartyUrl;
    // 先把 configUrl 解析为绝对 URL（相对路径时以浏览器当前页面为基准），
    // 保证 baseUrl 始终是绝对 URL，避免后续 new URL(path, base) 抛错回退到字符串拼接，
    // 导致下游 loader 把相对路径误解析到当前站点根目录。
    let absoluteConfigUrl: string;
    try {
      absoluteConfigUrl = new URL(configUrl, window.location.href).href;
    } catch {
      absoluteConfigUrl = configUrl;
    }
    this.baseUrl = this.extractBaseUrl(absoluteConfigUrl);
    console.log('⚙️ ConfigManager 初始化完成, baseUrl:', this.baseUrl, ', thirdPartyUrl:', thirdPartyUrl || '(无)');
  }

  /**
   * 从文件 URL 中提取目录 URL
   * 例如: "https://cdn.com/proj/config/meta.json" => "https://cdn.com/proj/config/"
   * 例如: "./config/meta.json" => "./config/"
   */
  public extractBaseUrl(fileUrl: string): string {
    const lastSlashIndex = fileUrl.lastIndexOf('/');
    if (lastSlashIndex >= 0) {
      return fileUrl.substring(0, lastSlashIndex + 1);
    }
    return './';
  }

  /**
   * 解析路径：将相对路径转换为绝对路径
   * - 绝对 URL (http://, https://, data:, blob:) => 原样返回
   * - Root-relative (/path/to/file) => origin + path（如果 base 是绝对 URL）
   * - 相对路径 (./xxx 或 xxx) => baseUrl + path
   *
   * @param path 原始路径
   * @param referenceBaseUrl 参考基准 URL（默认使用 meta.json 的 baseUrl）
   */
  public resolveUrl(path: string, referenceBaseUrl?: string): string {
    if (!path) return path;

    // 绝对 URL：直接返回
    if (/^(https?:\/\/|data:|blob:)/i.test(path)) {
      return path;
    }

    const base = referenceBaseUrl || this.baseUrl;

    // Root-relative 路径（以 / 开头）
    if (path.startsWith('/')) {
      try {
        const url = new URL(base);
        return url.origin + path;
      } catch {
        // base 不是绝对 URL，直接返回原始路径
        return path;
      }
    }

    // 相对路径：基于 baseUrl 解析
    try {
      return new URL(path, base).href;
    } catch {
      // 如果 base 也是相对路径（本地开发时），拼接处理
      return base + path;
    }
  }

  /**
   * 内部进行中的 loadConfig Promise —— 用于幂等 & 并发去重
   *
   * v20260427 light-ecs-module（Hotfix-001 / BUG-001）：
   * LightModule.init 在 WebEngine.launch 内被 register 时会调 `getLightingConfig()`，
   * 若此时 `loadScene()` 内的 `loadConfig()` 仍在 fetch JSON，会抛「配置未加载」。
   * 改造策略：loadConfig 幂等化 —— 已加载直接返回缓存；并发调用共享同一 Promise。
   */
  private loadingPromise: Promise<ProjectConfig> | null = null;

  /**
   * 加载配置文件（幂等 + 并发去重）
   *
   * 语义：
   * - 首次调用：发起 fetch，缓存 Promise 以便并发调用共享
   * - 加载中再次调用：返回同一进行中的 Promise
   * - 加载成功后再次调用：直接返回已缓存的 config
   * - 加载失败后再次调用：重新尝试（loadingPromise 已在 catch 中清空）
   *
   * @returns Promise<ProjectConfig>
   */
  public async loadConfig(): Promise<ProjectConfig> {
    // 幂等：已加载则直接返回缓存
    if (this.config) {
      return this.config;
    }
    // 并发去重：加载中则复用同一 Promise
    if (this.loadingPromise) {
      return this.loadingPromise;
    }
    this.loadingPromise = this.doLoadConfig();
    try {
      const result = await this.loadingPromise;
      return result;
    } finally {
      // 无论成功失败都清空 loadingPromise；成功时 this.config 已赋值，后续调用走幂等分支
      this.loadingPromise = null;
    }
  }

  /**
   * 实际执行配置加载（内部方法，不做幂等检查）
   */
  private async doLoadConfig(): Promise<ProjectConfig> {
    try {
      console.log('🔄 开始加载项目配置...');
      console.log('📍 配置URL:', this.configUrl);

      const response = await fetch(this.configUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const config: ProjectConfig = await response.json();

      // 统一解析配置中的相对路径
      this.resolveConfigPaths(config);

      // 从 configUrl 查询参数覆盖 sparkOption（测试用）
      this.applyUrlOverrides(config);

      // 合并第三方 meta.json（如果 thirdPartyUrl 存在）
      if (this.thirdPartyUrl) {
        await this.mergeThirdPartyConfig(config);
      }

      this.config = config;

      console.log('✅ 项目配置加载成功:');
      console.log(`   项目名称: ${config.name}`);
      console.log(`   渲染器缩放: ${config.rendererScale}`);
      console.log(`   调试模式: ${config.debugger ? '开启' : '关闭'}`);
      console.log(`   米制缩放: ${config.meterScale}`);
      console.log(`   网格模型URL: ${config.collision && !isChunkedCollision(config.collision) ? config.collision.url : '(chunked)'}`);

      console.log(`   地形URL: ${config.terrain?.url}`);
      console.log(
        `   角色初始位置: (${config.initial.player.position.x}, ${config.initial.player.position.y}, ${config.initial.player.position.z})`,
      );

      return config;
    } catch (error) {
      console.error('❌ 配置加载失败:', error);
      throw error;
    }
  }

  /**
   * 获取当前配置
   * @returns ProjectConfig | null
   */
  public getConfig(): ProjectConfig | null {
    return this.config;
  }

  /**
   * 获取高斯泼溅配置
   * @returns 高斯泼溅配置对象
   */
  public getGaussianSplattingConfig(): SplatConfig {
    return this.config!.gaussianSplatting;
  }

  /**
   * 获取地形配置
   * @returns 地形配置对象
   */
  public getTerrainConfig() {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    const { terrain } = this.config;
    if (!terrain) return undefined;
    return {
      url: terrain.url,
      unrealConfig: {
        transform: {
          locationCM: terrain.transform.locationCM,
          rotation: terrain.transform.rotation,
          scale: terrain.transform.scale,
        },
        resolution: {
          totalVertices: terrain.resolution.totalVertices,
          componentVertices: terrain.resolution.componentVertices,
          componentSections: terrain.resolution.componentSections,
        },
      },
    };
  }

  /**
   * 获取网格模型配置
   * @returns 网格模型配置对象
   */
  public getCollisionConfig() {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.collision;
  }

  /**
   * 获取角色初始化配置
   * @returns 角色初始化配置
   */
  public getPlayerInitialConfig() {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    const { player } = this.config.initial;
    return {
      position: {
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
      },
      rotation: {
        x: player.rotation.x,
        y: player.rotation.y,
        z: player.rotation.z,
      },
    };
  }

  /**
   * 获取玩家角色模型配置
   * @returns 玩家模型配置或undefined（如果未配置）
   */
  public getPlayerModelConfig(): PlayerModelConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    return this.config.initial.player.model;
  }

  /**
   * 获取预设角色ID配置
   * @returns 预设角色ID或undefined（如果未配置）
   */
  public getCharacterId(): string | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    return this.config.initial.player.characterId;
  }

  /**
   * 获取是否隐藏角色配置
   * @returns 是否隐藏角色（默认 false）
   */
  public getHideCharacter(): boolean {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    return this.config.initial.player.hidden ?? false;
  }

  /**
   * 获取摄像机配置（新版数组格式）
   *
   * camera 为 CameraConfig[] 数组，每个元素包含 id/landscape/portrait
   *
   * @returns 当前横竖屏方向对应的摄像机参数
   */
  public getCameraConfig(): CameraParamsConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    const isLandscape = window.innerWidth > window.innerHeight;

    if (Array.isArray(this.config.camera)) {
      const activeConfig = this.getActiveCameraConfig();
      if (!activeConfig) return undefined;
      return isLandscape ? activeConfig.landscape : activeConfig.portrait;
    }

    return undefined;
  }

  /**
   * 判断是否使用新版相机配置格式
   */
  public isNewCameraConfigFormat(): boolean {
    return Array.isArray(this.config?.camera);
  }

  /**
   * 获取所有相机配置
   * @returns 相机配置数组
   */
  public getCameraConfigs(): CameraConfig[] {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    if (Array.isArray(this.config.camera)) {
      return this.config.camera;
    }

    return [];
  }

  /**
   * 根据 ID 获取指定的相机配置
   * @param id 相机配置 ID
   * @returns 对应的相机配置，未找到返回 undefined
   */
  public getCameraConfigById(id: string): CameraConfig | undefined {
    const configs = this.getCameraConfigs();
    return configs.find((c) => c.id === id);
  }

  /**
   * 获取当前激活的相机配置
   * 优先使用 initial.camera 指定的 ID，否则使用数组第一个
   * @returns 当前激活的 CameraConfig
   */
  public getActiveCameraConfig(): CameraConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    const configs = this.getCameraConfigs();
    if (configs.length === 0) return undefined;

    // 如果 initial.camera 是字符串（ID），查找对应配置
    if (typeof this.config.initial?.camera === 'string') {
      const found = configs.find((c) => c.id === this.config!.initial.camera);
      if (found) return found;
      console.warn(`⚠️ 未找到指定的相机配置 ID: ${this.config.initial.camera}，使用第一个配置`);
    }

    // 默认使用第一个配置
    return configs[0];
  }

  /**
   * 根据当前横竖屏方向获取活跃的相机参数
   * @param isLandscape 是否横屏（可选，不传则自动检测）
   * @returns 当前方向对应的相机参数
   */
  public getActiveCameraParams(isLandscape?: boolean): CameraParamsConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    const landscape = isLandscape ?? window.innerWidth > window.innerHeight;

    // 新版格式
    if (Array.isArray(this.config.camera)) {
      const activeConfig = this.getActiveCameraConfig();
      if (!activeConfig) return undefined;
      return landscape ? activeConfig.landscape : activeConfig.portrait;
    }

    // 旧版格式
    return this.getCameraConfig();
  }

  /**
   * 获取渲染器配置
   * @returns 渲染器配置
   */
  public getRendererConfig() {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    return {
      scale: this.config.rendererScale,
      debugger: this.config.debugger,
      meterScale: this.config.meterScale,
    };
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    this.config = null;
    console.log('⚙️ ConfigManager 资源已清理');
  }

  /**
   * 获取NPC配置
   * @returns NPC配置对象或undefined
   */
  public getNPCsConfig(): NPCsConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.npcs;
  }

  /**
   * 获取光照配置
   * @returns 光照配置对象或undefined（使用默认值）
   */
  public getLightingConfig(): LightingConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.lighting;
  }

  /**
   * 获取音频配置（v1.2.0）
   * @returns 音频配置对象或 undefined（未配置音频时不启用音频模块）
   */
  public getAudioConfig(): AudioConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.audio;
  }

  /**
   * 获取 ToneMapping 配置
   */
  public getToneMappingConfig(): RendererConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.renderer;
  }

  /**
   * 获取后处理配置（renderer.postProcessing）
   *
   * 「字段存在即启用」语义：返回 undefined 时调用方应跳过 PostProcessingModule 注册，
   * 避免创建 EffectComposer 带来的性能开销。
   *
   * @returns 后处理配置对象或 undefined（未配置后处理）
   */
  public getPostProcessingConfig(): PostProcessingConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.renderer?.postProcessing;
  }

  /**
   * 获取天空配置
   */
  public getSkyConfig(): SkyConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.lighting?.sky;
  }

  /**
   * 获取云配置
   */
  public getCloudConfig(): CloudConfig | undefined {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }
    return this.config.lighting?.cloud;
  }

  /**
   * 加载NPC配置文件
   * 如果npcs.configFile存在，则加载外部配置文件
   * @returns NPC完整配置（包含模型定义和生成列表）
   */
  public async loadNPCsConfigFile(): Promise<NPCFileConfig> {
    if (!this.config) {
      throw new Error('配置未加载，请先调用 loadConfig()');
    }

    const npcsConfig = this.config.npcs;
    if (!npcsConfig?.enabled) {
      console.log('⚙️ NPC配置未启用');
      return { models: [], list: [] };
    }

    // 如果有外部配置文件，加载它
    if (npcsConfig.configFile) {
      try {
        console.log(`🔄 加载NPC配置文件: ${npcsConfig.configFile}`);
        const response = await fetch(npcsConfig.configFile);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const npcFileConfig: NPCFileConfig = await response.json();

        // 以 NPC 配置文件所在目录为基准，解析外部配置中的路径
        const npcConfigBaseUrl = this.extractBaseUrl(npcsConfig.configFile);
        this.resolveNPCFileConfigPaths(npcFileConfig, npcConfigBaseUrl);

        // 合并内联配置和外部配置
        const models = [...(npcsConfig.models || []), ...(npcFileConfig.models || [])];

        // 支持两种格式：直接数组或包含list字段的对象
        let externalList: NPCSpawnConfig[];
        if (Array.isArray(npcFileConfig)) {
          externalList = npcFileConfig;
        } else if (npcFileConfig.list && Array.isArray(npcFileConfig.list)) {
          externalList = npcFileConfig.list;
        } else {
          externalList = [];
        }

        const list = [...(npcsConfig.list || []), ...externalList];

        console.log(`✅ NPC配置加载成功，共 ${models.length} 个模型定义，${list.length} 个NPC`);
        return { models, list };
      } catch (error) {
        console.error('❌ NPC配置文件加载失败:', error);
        // 返回内联配置
        return {
          models: npcsConfig.models || [],
          list: npcsConfig.list || [],
        };
      }
    }

    // 没有外部配置文件，使用内联配置
    console.log(
      `⚙️ 使用内联NPC配置，共 ${npcsConfig.models?.length || 0} 个模型定义，${npcsConfig.list?.length || 0} 个NPC`,
    );
    return {
      models: npcsConfig.models || [],
      list: npcsConfig.list || [],
    };
  }

  /**
   * 从 URL 查询参数覆盖 gaussianSplatting.sparkOption（测试用）
   * 同时从 configUrl 和浏览器顶层 URL（含 hash 参数）读取
   * 支持的参数：maxPagedSplats, lodSplatCount
   *
   * 使用方式（任选其一）：
   * 1. configUrl 上加参数：meta.json?maxPagedSplats=16777216&lodSplatCount=2500000
   * 2. 浏览器 URL hash 参数：#/Viewer?sceneUrl=xxx&maxPagedSplats=16777216&lodSplatCount=2500000
   */
  private applyUrlOverrides(config: ProjectConfig): void {
    try {
      // 收集所有来源的参数，浏览器 URL 优先级最高
      const overrides: Record<string, string> = {};

      // 来源1：configUrl 上的查询参数
      try {
        const configUrlObj = new URL(this.configUrl, window.location.href);
        const configParams = configUrlObj.searchParams;
        const configMaxPaged = configParams.get('maxPagedSplats');
        const configLodSplat = configParams.get('lodSplatCount');
        if (configMaxPaged) overrides.maxPagedSplats = configMaxPaged;
        if (configLodSplat) overrides.lodSplatCount = configLodSplat;
      } catch {
        // configUrl 可能是相对路径无法解析为 URL，忽略
      }

      // 来源2：浏览器顶层 URL 的 search 参数
      const searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get('maxPagedSplats')) overrides.maxPagedSplats = searchParams.get('maxPagedSplats')!;
      if (searchParams.get('lodSplatCount')) overrides.lodSplatCount = searchParams.get('lodSplatCount')!;

      // 来源3：浏览器顶层 URL 的 hash 参数（如 #/Viewer?sceneUrl=xxx&maxPagedSplats=xxx）
      const { hash } = window.location;
      const hashQueryIndex = hash.indexOf('?');
      if (hashQueryIndex >= 0) {
        const hashParams = new URLSearchParams(hash.substring(hashQueryIndex));
        if (hashParams.get('maxPagedSplats')) overrides.maxPagedSplats = hashParams.get('maxPagedSplats')!;
        if (hashParams.get('lodSplatCount')) overrides.lodSplatCount = hashParams.get('lodSplatCount')!;
      }

      if (!overrides.maxPagedSplats && !overrides.lodSplatCount) return;

      if (config.gaussianSplatting) {
        if (!config.gaussianSplatting.sparkOption) {
          config.gaussianSplatting.sparkOption = {};
        }

        if (overrides.maxPagedSplats) {
          const value = Number(overrides.maxPagedSplats);
          if (!isNaN(value) && value > 0) {
            config.gaussianSplatting.sparkOption.maxPagedSplats = value;
            console.log(`🔧 [URL Override] maxPagedSplats = ${value}`);
          }
        }

        if (overrides.lodSplatCount) {
          const value = Number(overrides.lodSplatCount);
          if (!isNaN(value) && value > 0) {
            config.gaussianSplatting.sparkOption.lodSplatCount = value;
            console.log(`🔧 [URL Override] lodSplatCount = ${value}`);
          }
        }
      }
    } catch {
      // 忽略解析异常
    }
  }

  /**
   * 加载并合并第三方 meta.json 配置
   *
   * third-party URL 指向的 JSON 文件会与原场景配置进行深度合并，
   * 支持的字段包括（但不限于）：
   * - `third-party`: 对象合并，用于覆盖或新增第三方 JS 入口
   * - `interactionZones`: 对象/数组合并，用于覆盖或新增交互区域
   * - 其他顶层字段也会被合并
   *
   * @param config 原始场景配置（会被就地修改）
   */
  private async mergeThirdPartyConfig(config: ProjectConfig): Promise<void> {
    try {
      console.log(`🔄 开始加载第三方配置: ${this.thirdPartyUrl}`);

      // 把 thirdPartyUrl 解析为绝对 URL（相对路径时以浏览器当前页面为基准），
      // 否则 extractBaseUrl 得到相对路径，后续 resolveUrl 的 new URL(path, base) 会抛错回退到拼接，
      // 导致下游 GLTFLoader 把相对路径误解析到当前站点根目录。
      let absoluteThirdPartyUrl: string;
      try {
        absoluteThirdPartyUrl = new URL(this.thirdPartyUrl!, window.location.href).href;
      } catch {
        absoluteThirdPartyUrl = this.thirdPartyUrl!;
      }

      const response = await fetch(absoluteThirdPartyUrl);
      if (!response.ok) {
        console.warn(`⚠️ 第三方配置加载失败: HTTP ${response.status} ${response.statusText}，跳过合并`);
        return;
      }

      const thirdPartyConfig = await response.json();
      console.log('📦 第三方配置内容:', thirdPartyConfig);

      // 以 third-party meta.json 所在目录为基准，解析第三方配置中的相对路径
      const thirdPartyBaseUrl = this.extractBaseUrl(absoluteThirdPartyUrl);
      console.log('📂 第三方配置 baseUrl:', thirdPartyBaseUrl);

      // 先解析第三方配置自身的 interactionZones 模型路径（基准 = thirdPartyUrl 所在目录）
      this.resolveInteractionZonePaths(thirdPartyConfig, thirdPartyBaseUrl);

      // 深度合并且修改原配置
      this.deepMerge(config, thirdPartyConfig);

      // 解析合并后 third-party JS URL（基准 = thirdPartyUrl 所在目录）
      this.resolveThirdPartyJsUrls(config, thirdPartyBaseUrl);

      console.log('✅ 第三方配置已合并到场景配置中');
    } catch (error) {
      // 合并失败不阻塞主流程
      console.warn('⚠️ 第三方配置加载/合并异常，使用原始场景配置:', error);
    }
  }

  /**
   * 解析第三方 meta.json 中引入的相对路径
   *
   * 支持的字段：
   * - `third-party` 对象中的 JS URL 值（如 "./bundle.js"）
   *
   * @param config 已合并的完整配置
   * @param thirdPartyBaseUrl 第三方 meta.json 所在目录 URL
   */
  /**
   * 解析 third-party JS URL 中可能存在的相对路径
   *
   * 统一处理两个来源的路径解析：
   * - 原场景 meta.json（resolveConfigPaths 中调用，基准 = meta.json 所在目录）
   * - 第三方 meta.json（mergeThirdPartyConfig 中调用，基准 = thirdPartyUrl 所在目录）
   */
  private resolveThirdPartyJsUrls(config: ProjectConfig, baseUrl: string): void {
    // third-party JS URL
    if (config['third-party'] && typeof config['third-party'] === 'object' && !Array.isArray(config['third-party'])) {
      for (const key of Object.keys(config['third-party'])) {
        const value = config['third-party'][key];
        if (typeof value === 'string' && !value.match(/^(https?:\/\/|data:|blob:)/i)) {
          config['third-party'][key] = this.resolveUrl(value, baseUrl);
        }
      }
    }
  }

  /**
   * 深度合并两个对象
   *
   * 规则：
   * - 源对象中的 undefined 值不会覆盖目标（保留目标原有值）
   * - 数组：源数组完全替换目标数组（非逐元素合并）
   * - 纯对象：递归合并每个属性
   * - 其他类型（string/number/boolean/null）：直接替换
   *
   * @param target 目标对象（会被修改）
   * @param source 源对象（提供要合并的值）
   */
  private deepMerge(target: Record<string, any>, source: Record<string, any>): void {
    for (const key of Object.keys(source)) {
      const sourceValue = source[key];
      const targetValue = target[key];

      if (sourceValue === undefined) {
        // undefined 不覆盖目标
        continue;
      }

      if (
        typeof sourceValue === 'object' &&
        sourceValue !== null &&
        !Array.isArray(sourceValue) &&
        typeof targetValue === 'object' &&
        targetValue !== null &&
        !Array.isArray(targetValue)
      ) {
        // 两者都是纯对象 → 递归深合并
        this.deepMerge(targetValue, sourceValue);
      } else {
        // 数组 / 基本类型 / 类型不匹配 → 直接替换
        target[key] = sourceValue;
      }
    }
  }

  // ==================== 路径解析相关方法 ====================

  /**
   * 解析 meta.json 配置中所有路径字段的相对路径
   * 以 meta.json 自身所在 COS 目录为基准
   */
  private resolveConfigPaths(config: ProjectConfig): void {
    // 1. gaussianSplatting 相关路径
    if (config.gaussianSplatting) {
      const gs = config.gaussianSplatting;
      if (gs.regionReplaceConfigPath) {
        gs.regionReplaceConfigPath = this.resolveUrl(gs.regionReplaceConfigPath);
      }
      if (gs.singleSceneConfigPath) {
        gs.singleSceneConfigPath = this.resolveUrl(gs.singleSceneConfigPath);
      }
    }

    // 2. collision URL 解析
    if (config.collision) {
      if (isChunkedCollision(config.collision)) {
        // 分块模式：只 resolve baseUrl，module.file 是相对于 baseUrl 的文件名
        if (config.collision.baseUrl) {
          config.collision.baseUrl = this.resolveUrl(config.collision.baseUrl);
        }
      } else if (config.collision.url) {
        config.collision.url = this.resolveUrl(config.collision.url);
      }
    }

    // 3. interactive.url
    if (config.interactive?.url) {
      config.interactive.url = this.resolveUrl(config.interactive.url);
    }

    // 4. terrain.url
    if (config.terrain?.url) {
      config.terrain.url = this.resolveUrl(config.terrain.url);
    }

    // 5. lighting.hdri.url / lighting.shadow.lightMesh.url / lighting.lightMeshes[].url
    if (config.lighting?.hdri?.url) {
      config.lighting.hdri.url = this.resolveUrl(config.lighting.hdri.url);
    }
    if (config.lighting?.shadow?.lightMesh?.url) {
      config.lighting.shadow.lightMesh.url = this.resolveUrl(config.lighting.shadow.lightMesh.url);
    }
    if (config.lighting?.lightMeshes?.length) {
      config.lighting.lightMeshes.forEach((item) => {
        if (item.url) item.url = this.resolveUrl(item.url);
      });
    }

    // 6. audio.bgm/sfx URL（避免远端 meta 下相对路径被错误解析为当前站点路径）
    if (config.audio?.bgm) {
      config.audio.bgm.forEach((track) => {
        if (track.url) track.url = this.resolveUrl(track.url);
      });
    }
    if (config.audio?.sfx) {
      config.audio.sfx.forEach((track) => {
        if (track.url) track.url = this.resolveUrl(track.url);
      });
    }

    // 7. initial.player.model 路径
    if (config.initial?.player?.model) {
      this.resolvePlayerModelPaths(config.initial.player.model);
    }

    // 8. npcs.configFile
    if (config.npcs?.configFile) {
      config.npcs.configFile = this.resolveUrl(config.npcs.configFile);
    }

    // 9. npcs 内联模型路径（直接写在 meta.json 中的 NPC 配置）
    if (config.npcs?.models) {
      config.npcs.models.forEach((model) => this.resolveNPCModelPaths(model));
    }
    if (config.npcs?.list) {
      config.npcs.list.forEach((spawn) => {
        if (spawn.model) this.resolveNPCModelPaths(spawn.model);
      });
    }

    // 10. third-party JS URL（支持相对路径 ./xxx.js 或 xxx.js）
    this.resolveThirdPartyJsUrls(config, this.baseUrl);

    // 11. interactionZones 模型路径（以 meta.json 所在目录为基准）
    this.resolveInteractionZonePaths(config, this.baseUrl);
  }

  /**
   * 解析 interactionZones 中的相对路径（model / setPath）
   *
   * 支持对象格式 `Record<string, InteractionZone>` 和数组格式 `InteractionZone[]`。
   * 已是绝对 URL (http/https/data/blob) 的路径原样返回。
   *
   * @param config 配置对象（会被就地修改）
   * @param baseUrl 基准 URL（meta.json 所在目录）
   */
  private resolveInteractionZonePaths(config: Record<string, any>, baseUrl: string): void {
    const zones = config.interactionZones;
    if (!zones) return;

    const resolveZone = (zone: any) => {
      if (!zone) return;
      if (typeof zone.model === 'string') {
        zone.model = this.resolveUrl(zone.model, baseUrl);
      }
      if (typeof zone.setPath === 'string') {
        zone.setPath = this.resolveUrl(zone.setPath, baseUrl);
      }
    };

    if (Array.isArray(zones)) {
      zones.forEach(resolveZone);
    } else if (typeof zones === 'object' && zones !== null) {
      Object.values(zones).forEach(resolveZone);
    }
  }

  /**
   * 解析玩家模型配置中的路径
   */
  private resolvePlayerModelPaths(model: PlayerModelConfig): void {
    if (model.url) model.url = this.resolveUrl(model.url);
    if (model.imagePath) model.imagePath = this.resolveUrl(model.imagePath);
    if (model.modelTexture) {
      model.modelTexture.forEach((t) => {
        if (t.url) t.url = this.resolveUrl(t.url);
      });
    }
    if (model.anim?.animations) {
      this.resolveAnimationPaths(model.anim.animations);
    }
  }

  /**
   * 解析 NPC 模型定义中的路径
   */
  private resolveNPCModelPaths(model: NPCModelDefinition, baseUrl?: string): void {
    if (model.modelFilePath) model.modelFilePath = this.resolveUrl(model.modelFilePath, baseUrl);
    if (model.imagePath) model.imagePath = this.resolveUrl(model.imagePath, baseUrl);
    if (model.anim?.animations) {
      this.resolveAnimationPaths(model.anim.animations, baseUrl);
    }
  }

  /**
   * 解析动画路径映射（支持 string 和对象两种格式）
   * 只对看起来像文件路径的字符串值做解析，避免误处理动画名称
   */
  private resolveAnimationPaths(animations: Record<string, any>, baseUrl?: string): void {
    for (const key of Object.keys(animations)) {
      const value = animations[key];
      if (typeof value === 'string' && this.isPathLike(value)) {
        animations[key] = this.resolveUrl(value, baseUrl);
      } else if (value && typeof value === 'object' && value.url) {
        value.url = this.resolveUrl(value.url, baseUrl);
      }
    }
  }

  /**
   * 判断字符串是否像一个文件路径（区分动画名称 "Idle" 和文件路径 "./anim/Idle.fbx"）
   */
  private isPathLike(value: string): boolean {
    return value.includes('/') || value.includes('\\') || value.startsWith('.') || /\.\w+$/.test(value);
  }

  /**
   * 解析 NPC 外部配置文件中的路径
   * @param config NPC 配置
   * @param npcConfigBaseUrl NPC 配置文件所在目录 URL
   */
  private resolveNPCFileConfigPaths(config: NPCFileConfig, npcConfigBaseUrl: string): void {
    if (config.models) {
      config.models.forEach((model) => this.resolveNPCModelPaths(model, npcConfigBaseUrl));
    }
    if (config.list) {
      config.list.forEach((spawn) => {
        if (spawn.model) {
          this.resolveNPCModelPaths(spawn.model, npcConfigBaseUrl);
        }
        // 对话音频路径
        if (spawn.interaction?.dialogues) {
          this.resolveDialoguePaths(spawn.interaction.dialogues, npcConfigBaseUrl);
        }
      });
    }
  }

  /**
   * 解析对话中的音频路径
   */
  private resolveDialoguePaths(dialogues: DialogueOptionConfig[], baseUrl: string): void {
    for (const dialogue of dialogues) {
      if (dialogue.audio) dialogue.audio = this.resolveUrl(dialogue.audio, baseUrl);
      if (dialogue.responses) {
        for (const resp of dialogue.responses) {
          if (resp.audio) resp.audio = this.resolveUrl(resp.audio, baseUrl);
        }
      }
    }
  }
}
