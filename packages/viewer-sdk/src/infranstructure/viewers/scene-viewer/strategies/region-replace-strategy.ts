import * as THREE from 'three';
import { SplatMesh } from '@tencent/spark';
import { GaussianSplatLoadStrategy } from './gaussian-splat-load-strategy';
import { SplatConfig, RegionReplaceConfig, RegionModule } from '../../../../types';
import { PhysicsWorldManager } from '../physics-world-manager';
import { GaussianComponent, SPARK_LOD_OPTION_KEYS, SPARK_NON_LOD_OPTION_KEYS } from '../components/gaussian-component';
import type { SparkRendererControl } from '../components/gaussian-component';
import type { GaussianAbstractComponent } from '../components/gaussian-abstract-component';
import { LoaderStatus } from '../components/gaussian-abstract-component';
import { fileLoaderManager } from '../../../managers/file-loader-manager';
import { VelocityTracker, DirectionScorer, AIMDWindow, ReachabilityChecker } from './preload-scheduler';

const MORTON_FILE_TYPE = '_config.json';

/**
 * 判断给定文件名/URL 是否为 .rad 或 .radc 文件
 *
 * 注意：会先剥离 query string，避免 `xxx.rad?token=...` 误判失败
 */
function isRadFile(name: string): boolean {
  const lower = (name || '').split('?')[0].toLowerCase();
  return lower.endsWith('.rad') || lower.endsWith('.radc');
}

/**
 * 空气墙方向枚举
 */
enum AirWallDirection {
  North = 'north',
  South = 'south',
  East = 'east',
  West = 'west',
}

/**
 * 区域模块信息
 */
interface ModuleInfo {
  module: RegionModule;
  viewer: GaussianAbstractComponent<unknown> | null; // 存储该区域的 viewer
  sceneId: string | null;
  isLoaded: boolean;
}

/**
 * 区域替换加载策略
 * 根据用户位置动态加载/卸载场景
 * 用户进入区域时加载该区域的场景，存储在 viewers 中
 * 用户离开区域时卸载该区域的场景
 * 自动预加载距离最近的4个模块
 */

export class RegionReplaceStrategy extends GaussianSplatLoadStrategy {
  private renderer: THREE.WebGLRenderer | null = null;
  private regionConfig: RegionReplaceConfig | null = null;
  private viewers: Map<string, GaussianAbstractComponent<unknown>> = new Map(); // 存储每个区域的 viewer
  private moduleInfos: Map<string, ModuleInfo> = new Map(); // 模块信息映射
  private currentModuleIds: Set<string> = new Set(); // 当前用户所在的区域ID集合
  private characterPosition: THREE.Vector3 = new THREE.Vector3();
  private lastCheckTime = 0;
  private checkInterval = 300; // 检查间隔（毫秒）
  private physicsWorldManager: PhysicsWorldManager | null = null;

  private isLoading = false;
  private airWallIds: string[] = []; // 存储空气墙的碰撞体ID

  private physicsWorldBoxTag = 'region_replace-airwall';
  private enablePreloadNearest = false; // 标记是否已加载第一个场景
  private autoLoadEnabled = true; // 是否启用自动加载（根据位置自动加载/卸载模块）
  private positionProvider: (() => THREE.Vector3) | null = null; // 位置提供者（创造模式下使用相机位置）

  // 世界原点重置（World Origin Rebasing）
  // 当第一个RegionModule含有gsInfo时启用：所有模块的splat数据已经预处理拉到原点，gsInfo.position是恢复到原位的偏移量
  // 当第一个RegionModule不含gsInfo时禁用：按用户位置直接渲染高斯，无需偏移
  // 启用时：
  //   当用户进入一个地块时，检查该地块中心点距离原点是否超过100m
  //   如果超过100m，则将当前地块渲染在原点附近，然后偏移用户、碰撞体等
  //   渲染位置 = gsInfo.position - worldOffset
  private enableWorldRebase = false; // 是否启用世界原点重置方案（取决于第一个模块是否含有gsInfo）
  private worldOffset: THREE.Vector3 = new THREE.Vector3(); // 累计的世界偏移量
  private readonly REBASE_THRESHOLD = 100; // 触发原点重置的距离阈值（米）
  private isRebasing = false; // 是否正在执行重置操作

  // rebase 计数器，用于调试追踪
  private rebaseCount = 0;

  // 预加载管理

  private prepareToPreloadedModuleIds: Set<string> = new Set(); // 当前预加载的模块ID集合
  private preloadedModuleIds: Set<string> = new Set(); // 已完成加载
  private preloadingPromises: Map<string, Promise<ArrayBuffer | void>> = new Map(); // 正在下载的 Promise 缓存

  // RADC 视锥就绪判定阈值与去抖窗口：进度 ≥ RATIO 且持续 DEBOUNCE_MS 才算"视锥就绪"。
  // 详见 SparkComponent.getStreamingProgress 中的进度计算说明。
  private readonly RADC_READY_RATIO = 0.3;
  private readonly RADC_READY_DEBOUNCE_MS = 400;
  private radcReadySinceMs: number | null = null;

  // 地块边界可视化刷新回调（当世界偏移变化后需要刷新）
  private onBoundsRefreshCallback: (() => void) | null = null;
  private onWorldOffsetChangedCallback: ((deltaOffset: THREE.Vector3, totalWorldOffset: THREE.Vector3) => void) | null =
    null;

  private currentId: string | null = null;

  private firstModuleId: string | null = null;

  // 首场景是否使用了 RAD 渐进式加载（paged）；若是，则其非 RAD 格式文件未预加载，回来时需要重新加载
  private firstModuleUsedRad = false;

  // 预加载调度器子模块
  private velocityTracker = new VelocityTracker();
  private directionScorer = new DirectionScorer();
  private aimdWindow = new AIMDWindow();
  private reachabilityChecker = new ReachabilityChecker();

  // ─── 预分配的临时向量（避免热路径 300ms/次 反复 new THREE.Vector3 产生 GC 压力） ───
  private readonly _tmpWorldPos = new THREE.Vector3();
  private readonly _tmpRayOrigin = new THREE.Vector3();
  private readonly _tmpRayTarget = new THREE.Vector3();
  private readonly _tmpCameraDir = new THREE.Vector3();

  // 主相机引用（来自 GaussianSplattingManager），用于 World Origin Rebase 的 SparkRenderer 预排
  private camera?: THREE.Camera;

  // SceneManager 句柄（结构类型，避免循环依赖），用于 rebase 期间暂停 / 恢复主渲染循环
  private sceneManager?: { pauseAnimate: () => void; resumeAnimate: () => void };

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    config: SplatConfig,
    physicsWorldManager?: PhysicsWorldManager,
    autoLoadEnabled?: boolean,
    camera?: THREE.Camera,
    sceneManager?: { pauseAnimate: () => void; resumeAnimate: () => void },
  ) {
    super(scene, config);
    this.renderer = renderer;
    this.physicsWorldManager = physicsWorldManager || null;
    this.autoLoadEnabled = autoLoadEnabled ?? true;
    this.camera = camera;
    this.sceneManager = sceneManager;
    this.reachabilityChecker.setPhysicsWorldManager(physicsWorldManager || null);
  }

  setEnablePreloadNearest(enable: boolean): void {
    this.enablePreloadNearest = enable;
  }

  /**
   * 设置是否启用自动加载（根据用户位置自动加载/卸载模块）
   * 禁用时，只能通过 manualLoadModule / manualUnloadModule 手动控制
   * @deprecated 使用构造函数中的 autoLoadEnabled 参数代替
   */
  setAutoLoadEnabled(enabled: boolean): void {
    this.autoLoadEnabled = enabled;
  }

  /**
   * 获取自动加载状态
   */
  getAutoLoadEnabled(): boolean {
    return this.autoLoadEnabled;
  }

  /**
   * 手动加载指定模块的高斯泼溅场景
   * @param moduleName 模块名称
   */
  async manualLoadModule(moduleName: string): Promise<void> {
    const info = this.moduleInfos.get(moduleName);
    if (!info) {
      console.warn(`RegionReplaceStrategy: 未找到模块 ${moduleName}`);
      return;
    }
    // if (info.isLoaded) {
    //   console.log(`RegionReplaceStrategy: 模块 ${moduleName} 已加载`);
    //   return;
    // }

    await this.onEnterModule(moduleName, info.module);
    this.currentModuleIds.add(moduleName);
  }

  /**
   * 手动卸载指定模块的高斯泼溅场景
   * @param moduleName 模块名称
   */
  manualUnloadModule(moduleName: string): void {
    const info = this.moduleInfos.get(moduleName);
    if (!info) {
      console.warn(`RegionReplaceStrategy: 未找到模块 ${moduleName}`);
      return;
    }
    if (!info.isLoaded) {
      return;
    }

    this.onLeaveModule(moduleName);
    this.currentModuleIds.delete(moduleName);
  }

  /**
   * 获取指定模块是否已加载
   */
  isModuleLoaded(moduleName: string): boolean {
    return this.moduleInfos.get(moduleName)?.isLoaded || false;
  }

  /**
   * 加载场景（创建所有区域的碰撞体）
   */
  async load(): Promise<void> {
    try {
      // 1. 加载配置文件
      await this.loadRegionReplaceConfig();

      if (!this.regionConfig?.modules.length) {
        throw new Error('No modules defined in config');
      }
      // 2. 初始化模块信息
      this.initializeModuleInfos();

      // 3. 地块边界可视化（默认不显示，通过DebugPanel控制）
    } catch (error) {
      console.error('RegionReplaceStrategy: 加载失败', error);
      this.dispose();
      throw error;
    }
  }

  /**
   * 卸载场景
   */
  dispose(): void {
    // 清理边界刷新回调
    this.onBoundsRefreshCallback = null;
    this.onWorldOffsetChangedCallback = null;

    // 抢占式取消正在进行的目标加载任务
    // if (this.targetLoadTask) {
    //   this.abortTargetLoad();
    //   this.targetLoadTask = null;
    // }

    // 移除所有空气墙
    this.removeAirWalls();

    // 卸载所有已加载的 viewers
    this.viewers.forEach((viewer) => {
      viewer.dispose();
    });
    this.viewers.clear();

    // 清理模块信息

    this.moduleInfos.clear();
    this.currentModuleIds.clear();
    this.preloadingPromises.clear();
    this.regionConfig = null;
    GaussianComponent.stopFPSMonitoring();

    // 清理预加载调度器状态
    this.velocityTracker.reset();
    this.aimdWindow.reset();
    this.reachabilityChecker.invalidateCache();
  }

  /**
   * 更新策略（检查角色位置，必要时加载/卸载区域）
   */
  update(): void {
    if (!this.regionConfig) return;
    // 有 positionProvider（如创造模式）时不需要等角色和碰撞体就绪
    if (!this.positionProvider && !this.physicsWorldManager?.isCharacterAndCollidersReady()) return;

    const now = Date.now();

    // 限制自动加载检查频率（300ms）
    if (now - this.lastCheckTime < this.checkInterval) {
      return;
    }
    this.lastCheckTime = now;

    // 使用传统的位置检测
    this.checkRegionsWithPosition();
  }

  /**
   * 设置角色位置（供外部调用）
   */
  setCharacterPosition(position: THREE.Vector3): void {
    this.characterPosition.copy(position);
  }

  /**
   * 设置位置提供者（覆盖默认的 physicsWorldManager.getCharacterPosition）
   * 用于创造模式下以相机位置作为区域检测触发源
   */
  setPositionProvider(provider: (() => THREE.Vector3) | null): void {
    this.positionProvider = provider;
  }

  /**
   * 获取当前所在的模块ID列表
   */
  getCurrentModuleIds(): string[] {
    return Array.from(this.currentModuleIds);
  }

  /**
   * 获取已加载的场景数量
   */
  getLoadedSceneCount(): number {
    return this.viewers.size;
  }

  /**
   * 获取所有活跃的 viewer 实例（覆写基类方法）
   * 返回所有已加载区域的 viewer
   */
  getAllViewers(): GaussianAbstractComponent<unknown>[] {
    return Array.from(this.viewers.values());
  }

  /**
   * 获取所有模块列表
   */
  getModules(): RegionModule[] {
    return this.regionConfig?.modules || [];
  }

  /**
   * 获取当前世界偏移量（供外部调试使用）
   */
  getWorldOffset(): THREE.Vector3 {
    return this.worldOffset.clone();
  }

  /**
   * 获取所有模块的边界数据（供外部可视化使用）
   */
  public getModuleBoundsData(): Array<{
    moduleId: string;
    moduleName: string;
    center: THREE.Vector3;
    halfWidth: number;
    halfHeight: number;
    halfDepth: number;
  }> {
    const result: Array<{
      moduleId: string;
      moduleName: string;
      center: THREE.Vector3;
      halfWidth: number;
      halfHeight: number;
      halfDepth: number;
    }> = [];

    this.moduleInfos.forEach((info, moduleId) => {
      const { module } = info;
      const { halfWidth, halfHeight, halfDepth } = this.getModuleBounds(module);
      const center = this.getModuleCenter(module);

      // 计算渲染坐标系下的中心点（考虑世界偏移）
      const offsetCenter = this.enableWorldRebase
        ? new THREE.Vector3(center.x - this.worldOffset.x, center.y - this.worldOffset.y, center.z - this.worldOffset.z)
        : center.clone();

      result.push({
        moduleId,
        moduleName: module.name,
        center: offsetCenter,
        halfWidth,
        halfHeight,
        halfDepth,
      });
    });

    return result;
  }

  /**
   * 获取各模块的预加载状态（供可视化使用）
   * @returns 每个 moduleId 对应的预加载状态：'preloading' | 'preloaded' | 'none'
   */
  public getPreloadStates(): Map<string, 'preloading' | 'preloaded' | 'none'> {
    const states = new Map<string, 'preloading' | 'preloaded' | 'none'>();
    this.moduleInfos.forEach((_, moduleId) => {
      if (this.preloadedModuleIds.has(moduleId)) {
        states.set(moduleId, 'preloaded');
      } else if (this.prepareToPreloadedModuleIds.has(moduleId) || this.preloadingPromises.has(moduleId)) {
        states.set(moduleId, 'preloading');
      } else {
        states.set(moduleId, 'none');
      }
    });
    return states;
  }

  /**
   * 设置边界可视化刷新回调（当世界偏移变化后触发）
   */
  public setOnBoundsRefreshCallback(callback: (() => void) | null): void {
    this.onBoundsRefreshCallback = callback;
  }

  /** 设置 World Origin Rebase 偏移变化回调 */
  public setOnWorldOffsetChangedCallback(
    callback: ((deltaOffset: THREE.Vector3, totalWorldOffset: THREE.Vector3) => void) | null,
  ): void {
    this.onWorldOffsetChangedCallback = callback;
  }

  /**
   * 加载区域替换配置文件
   */
  private async loadRegionReplaceConfig(): Promise<void> {
    if (!this.config.regionReplaceConfigPath) {
      throw new Error('regionReplaceConfigPath is required for RegionReplaceStrategy');
    }

    try {
      const response = await fetch(this.config.regionReplaceConfigPath);
      if (!response.ok) {
        throw new Error(`Failed to load config: ${response.statusText}`);
      }
      this.regionConfig = await response.json();

      // 以 region-replace-config.json 所在目录为基准，解析 baseUrl 相对路径
      const configBaseUrl = this.extractBaseUrl(this.config.regionReplaceConfigPath);
      let { baseUrl } = this.regionConfig!;

      // 如果 baseUrl 是相对路径，基于 region-replace-config.json 所在目录解析
      baseUrl = this.resolveUrl(baseUrl || './', configBaseUrl);
      // 确保 baseUrl 以 / 结尾
      if (!baseUrl.endsWith('/')) baseUrl += '/';

      this.regionConfig?.modules.forEach((module) => {
        // -------- 收集 ply_name 中的所有候选文件名 --------
        // 兼容三种来源形态：
        //  1) 数组：保留原顺序，过滤空值
        //  2) 字符串：单元素数组
        //  3) 缺省：回退到 module.name 作为唯一候选
        let plyNameList: string[];
        if (Array.isArray(module.ply_name)) {
          plyNameList = module.ply_name.filter((n): n is string => typeof n === 'string' && n.length > 0);
          if (plyNameList.length === 0) plyNameList = [module.name];
        } else if (typeof module.ply_name === 'string' && module.ply_name) {
          plyNameList = [module.ply_name];
        } else {
          plyNameList = [module.name];
        }

        // -------- 按"rad 优先 / 非 rad 在后"排序，便于消费方按下标取用 --------
        // 顺序约定：url[0] = rad（若存在）；其余为非 rad；rad 不存在时第 0 项即第一个非 rad
        const radList = plyNameList.filter((n) => isRadFile(n));
        const nonRadList = plyNameList.filter((n) => !isRadFile(n));
        const orderedList = radList.length > 0 ? [radList[0], ...nonRadList] : [...nonRadList];

        // 兜底：若过滤后为空（极端情况），保留原始第一项
        const finalList = orderedList.length > 0 ? orderedList : [plyNameList[0]];

        // -------- 将每个文件名段解析为完整 URL --------
        module.url = finalList.map((seg) => this.resolveFileSegToUrl(seg, baseUrl));

        if (this.regionConfig?.morton) {
          module.mortonConfig = baseUrl + module.name + MORTON_FILE_TYPE;
        }
      });
    } catch (error) {
      console.error('加载区域替换配置失败:', error);
      throw error;
    }
  }

  /**
   * 从文件 URL 提取目录 URL
   * 例如: "https://cdn.com/proj/config.json" => "https://cdn.com/proj/"
   */
  private extractBaseUrl(fileUrl: string): string {
    const lastSlashIndex = fileUrl.lastIndexOf('/');
    return lastSlashIndex >= 0 ? fileUrl.substring(0, lastSlashIndex + 1) : './';
  }

  /**
   * 解析路径：绝对 URL 原样返回，相对路径基于 base 解析
   */
  private resolveUrl(path: string, base: string): string {
    if (!path) return path;
    if (/^(https?:\/\/|data:|blob:)/i.test(path)) return path;
    try {
      return new URL(path, base).href;
    } catch {
      return base + path;
    }
  }

  /**
   * 将 ply_name 中的单个文件段（含可能的 ./、../、相对/绝对路径）解析为完整 URL。
   *
   * 规则：
   * - 绝对 URL（http(s)/data/blob）原样返回
   * - 相对路径：先消化前导 './' 与 '../'（每个 '../' 将 baseUrl 上溯一层）
   * - 缺省扩展名：按 regionConfig.fileType 拼接，再无则使用默认 '.splat'
   */
  private resolveFileSegToUrl(fileSeg: string, baseUrl: string): string {
    let seg = fileSeg;
    let resolvedBase = baseUrl;

    if (!/^(https?:\/\/|data:|blob:)/i.test(seg)) {
      // 去掉前导 './'
      while (seg.startsWith('./')) {
        seg = seg.slice(2);
      }
      // 处理前导 '../'：每出现一次，将 resolvedBase 上溯一层
      while (seg.startsWith('../')) {
        seg = seg.slice(3);
        const trimmed = resolvedBase.endsWith('/') ? resolvedBase.slice(0, -1) : resolvedBase;
        const idx = trimmed.lastIndexOf('/');
        resolvedBase = idx >= 0 ? `${trimmed.slice(0, idx + 1)}` : trimmed;
      }
    }

    const lastSlash = seg.lastIndexOf('/');
    const baseName = lastSlash >= 0 ? seg.slice(lastSlash + 1) : seg;
    const hasExt = baseName.includes('.');
    const ext = this.regionConfig?.fileType ? `.${this.regionConfig.fileType}` : '.splat';

    const isAbsolute = /^(https?:\/\/|data:|blob:)/i.test(seg);
    return (isAbsolute ? seg : resolvedBase + seg) + (hasExt ? '' : ext);
  }

  /**
   * 选择模块加载使用的 URL 与 paged 模式。
   *
   * 入参：
   * - module: 目标模块（其 url 数组在 loadRegionReplaceConfig 中已按"rad 优先 / 非 rad 在后"排序）
   * - isFirstScene: 当前加载是否为"首场景"（即 currentModuleIds.size === 0 时的那次加载）
   * - forPreload: 是否用于预加载；预加载强制走非 rad URL，无非 rad URL 则返回 url=null（由调用方跳过）
   *
   * 返回：
   * - url: 实际加载用的完整 URL，找不到时为 null
   * - paged: 是否启用 Streaming LOD（仅当最终选中的是 rad URL 时为 true）
   *
   * 设计：
   *   1. 首场景 + 非预加载 + url[0] 是 rad → rad + paged=true（Streaming LOD）
   *   2. 非首场景 / url[0] 不是 rad → 优先取第一个非 rad URL（paged=false）
   *   3. 非首场景且模块没有非 rad URL：
   *      - 正式加载（forPreload=false）→ 回退 rad + paged=true（与首场景一致，避免 rad+paged=false 的半残状态）
   *      - 预加载（forPreload=true）→ 返回 url=null，由调用方按"跳过预加载"分支处理
   *   不依赖 this.firstModuleId 反推"是否首块"，由调用方显式传入语义更清晰、可测。
   */
  private pickModuleUrl(
    module: RegionModule,
    isFirstScene: boolean,
    forPreload = false,
  ): { url: string | null; paged: boolean } {
    const urls = Array.isArray(module.url) ? module.url : [];
    if (urls.length === 0) return { url: null, paged: false };

    // 首场景 + 非预加载：若 url[0] 是 rad，则启用 paged 加载该 rad
    if (isFirstScene && !forPreload && isRadFile(urls[0])) {
      return { url: urls[0], paged: true };
    }

    // 优先取第一个非 rad URL（非首场景的常规路径，预加载也走这里）
    const nonRad = urls.find((u) => !isRadFile(u));
    if (nonRad) {
      return { url: nonRad, paged: false };
    }

    // 没有非 rad URL：
    // - 预加载场景：返回 null，由调用方（preloadNearestModules）按"跳过预加载"分支处理
    // - 正式加载场景：回退 rad + paged=true（Streaming LOD），避免 rad+paged=false 的半残加载
    if (forPreload) {
      return { url: null, paged: false };
    }
    return { url: urls[0], paged: true };
  }

  /**
   * 根据本次加载是否启用 paged（Streaming LOD），从全局 sparkOption 中分流出
   * 适用于本次 addScene 的 per-scene sparkOptions 透传字段。
   *
   * 分流规则：
   * - paged === true（rad streaming 路径）：透传 LOD 相关字段
   *   · lod / enableLod / lodSplatCount / maxPagedSplats
   *   · lodScale / lodAbove / behindFoveate / coneFov0 / coneFov / coneFoveate
   *   并显式剔除 nonLod，避免与 LOD 路径冲突
   * - paged === false（普通 splat/spz/ply 路径）：透传非 LOD 相关字段
   *   · nonLod / extSplats
   *   并显式剔除 lod / enableLod / lodSplatCount / maxPagedSplats 等 LOD 字段，
   *   避免底层误启用 LOD
   *
   * 共享字段（如 compatibilityMode、coneFov 之外的渲染调优）按需保留：
   * 这里只对"明确归属 LOD 或非 LOD"的字段做分流，其余字段不传，
   * 由 viewerOptions（构造时的全局 sparkOption）统一兜底。
   *
   * 返回的对象会被作为 GaussianSplatConfig.sparkOptions 透传，
   * 由 SparkComponent.addSceneByStreamingLod / loadSplatMesh 内部按需读取。
   */
  private pickSparkOptionForScene(paged: boolean): Record<string, unknown> {
    const sparkOption = (this.config as { sparkOption?: Record<string, unknown> }).sparkOption ?? {};

    // 仅取存在于全局 sparkOption 中的字段，避免把 undefined 误传过去导致覆写默认值
    const pickDefined = (keys: readonly string[]): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      keys.forEach((k) => {
        if (sparkOption[k] !== undefined) {
          out[k] = sparkOption[k];
        }
      });
      return out;
    };

    if (paged) {
      // LOD（Streaming LOD）路径需要的字段，键集与 GaussianComponent.SPARK_LOD_OPTION_KEYS 保持单一来源
      return {
        ...pickDefined(SPARK_LOD_OPTION_KEYS),
        // 显式关闭非 LOD 行为（即便用户 sparkOption 里写了 nonLod=true 也覆写为 false）
        nonLod: false,
      };
    }

    // 非 LOD 路径需要的字段，键集与 GaussianComponent.SPARK_NON_LOD_OPTION_KEYS 保持单一来源
    return {
      ...pickDefined(SPARK_NON_LOD_OPTION_KEYS),
      // 显式关闭 LOD 行为，避免底层误启用 streaming
      lod: false,
      enableLod: false,
    };
  }

  /**
   * 创建viewer组件（根据gaussianComponentType）
   */
  private async createViewer(): Promise<GaussianAbstractComponent<unknown>> {
    const viewer = await GaussianComponent.create(
      this.config.gaussianComponentType,
      this.config,
      this.scene,
      this.renderer!,
    );
    return viewer;
  }

  /**
   * 初始化所有模块信息
   * 根据第一个模块是否含有gsInfo来决定是否启用世界原点重置方案
   */
  private initializeModuleInfos(): void {
    if (!this.regionConfig) return;

    // 检查第一个模块是否含有gsInfo，决定是否启用世界原点重置方案
    const firstModule = this.regionConfig.modules[0];
    if (firstModule?.gsInfo) {
      this.enableWorldRebase = true;
    } else {
      this.enableWorldRebase = false;
    }

    for (const module of this.regionConfig.modules) {
      this.moduleInfos.set(module.name, {
        module,
        viewer: null,
        sceneId: null,
        isLoaded: false,
      });
    }
  }

  /**
   * 使用简单距离计算检查所有区域
   * 检测用户进入/离开哪些区域，并加载/卸载对应的场景
   * 规则：
   * 1. 如果用户在多个区域内，只加载距离最近的那个场景
   * 2. 保持至少有一个场景存在，不能全部清空
   * 3. 自动预加载距离最近的4个模块
   */
  private async checkRegionsWithPosition(): Promise<void> {
    if ((!this.physicsWorldManager && !this.positionProvider) || this.isLoading || !this.config) return;
    let characterPosition = this.positionProvider
      ? this.positionProvider()
      : this.physicsWorldManager!.getCharacterPosition();

    if (characterPosition.x === 0 && characterPosition.y === 0 && characterPosition.z === 0 && this.config.startPoint) {
      characterPosition = this.config.startPoint;
    }

    // 计算角色在真实世界中的坐标
    // 启用世界原点重置时：真实世界坐标 = 渲染坐标 + 累计世界偏移（用于区域检测）
    // 未启用时：直接使用角色位置
    const worldPosition = this._tmpWorldPos.copy(characterPosition);
    if (this.enableWorldRebase) {
      worldPosition.add(this.worldOffset);
    }

    // 采样角色位置用于速度追踪（预加载方向预测）
    this.velocityTracker.recordPosition(worldPosition, performance.now());

    if (this.isLoading) return;
    try {
      this.isLoading = true;
      const isFirstScene = this.currentModuleIds.size === 0;

      const regionsWithDistance: Array<{ moduleId: string; distance: number; module: RegionModule }> = [];

      // 检查用户在哪些区域内，并计算距离（使用真实世界坐标）
      this.moduleInfos.forEach((info, moduleId) => {
        // 创造模式（有 positionProvider）使用 XZ 平面检测，忽略 Y 轴
        // 因为自由飞行相机可在任意高度飞行，区域检测不应受模块包围盒 Y 范围限制
        const isInRegion = this.positionProvider
          ? this.isPositionInModuleXZ(worldPosition, info.module)
          : this.isPositionInModule(worldPosition, info.module);

        if (isInRegion) {
          // 计算用户到区域中心的距离（使用真实世界坐标）
          const distance = this.getDistanceToModuleCenter(worldPosition, info.module);
          regionsWithDistance.push({
            moduleId,
            distance,
            module: info.module,
          });
        }
      });

      // 如果用户在多个区域内，按距离排序，只保留最近的那个
      let targetModuleId: string | null = null;
      let targetModule: RegionModule | null = null;

      if (regionsWithDistance.length > 0) {
        // 按距离排序（从近到远）
        regionsWithDistance.sort((a, b) => a.distance - b.distance);

        // 只加载最近的那个区域
        targetModuleId = regionsWithDistance[0].moduleId;
        targetModule = regionsWithDistance[0].module;
      }

      // 第一个场景兜底：当角色不在任何区域内时，直接返回
      if (!targetModuleId && isFirstScene && this.autoLoadEnabled) {
        this.config.onFirstSceneProgress?.('', 1);
        return;
      }

      // 注意：世界原点重置已移至 onEnterModule 中触发（基于地块中心点距离原点的判断）

      // 计算所有模块到用户的距离，通过方向加权评分+可达性过滤确定预加载候选
      let nearestModules: Array<{ moduleId: string; module: RegionModule; distance: number }> = [];

      if (targetModule) {
        const allModulesWithDistance: Array<{ moduleId: string; module: RegionModule; distance: number }> = [];

        // 计算所有模块到用户的距离（使用真实世界坐标），排除当前所在地块
        this.moduleInfos.forEach((info, moduleId) => {
          if (moduleId === targetModuleId) return; // 当前地块无需预加载
          const distance = this.getDistanceToModuleCenter(worldPosition, info.module);
          allModulesWithDistance.push({
            moduleId,
            module: info.module,
            distance,
          });
        });

        // 按距离排序，取最近的 8 块地块进行可达性检查（减少射线检测开销）
        allModulesWithDistance.sort((a, b) => a.distance - b.distance);
        const nearestHalf = allModulesWithDistance.slice(0, 8);
        // 可达性过滤：剔除被实体墙壁隔开的不可达地块
        // 注意：物理碰撞体经 offsetAllBodies 后处于渲染坐标系，
        // 射线检测需要在渲染坐标系中进行（世界坐标 - worldOffset）
        const rayOrigin = this.enableWorldRebase
          ? this._tmpRayOrigin.copy(worldPosition).sub(this.worldOffset)
          : worldPosition;
        const reachableModules = nearestHalf.filter((item) => {
          const moduleCenter = this.getModuleCenter(item.module);
          const rayTarget = this.enableWorldRebase
            ? this._tmpRayTarget.copy(moduleCenter).sub(this.worldOffset)
            : moduleCenter;
          const { halfWidth, halfDepth } = this.getModuleBounds(item.module);
          const reachable = this.reachabilityChecker.isReachable(
            rayOrigin,
            rayTarget,
            targetModuleId || '',
            item.moduleId,
            { halfWidth, halfDepth },
          );
          return reachable;
        });
        // 方向加权评分排序（混合移动方向 + 摄像头朝向）
        const velocity = this.velocityTracker.getSmoothedVelocity();
        const cameraForward = this.camera ? this.camera.getWorldDirection(this._tmpCameraDir) : null;
        const scoredModules = this.directionScorer.scoreModules(
          worldPosition,
          velocity,
          reachableModules,
          cameraForward,
        );

        // 按 AIMD 窗口大小截取预加载候选数量
        const windowSize = this.aimdWindow.getWindowSize();
        nearestModules = scoredModules.slice(0, windowSize);
      }

      // 处理场景加载/卸载
      if (targetModuleId && targetModule) {
        if (this.autoLoadEnabled) {
          if (isFirstScene) {
            this.firstModuleId = targetModuleId;
            // 记录首场景是否使用了 RAD 渐进式加载
            const { paged } = this.pickModuleUrl(targetModule, true, false);
            this.firstModuleUsedRad = paged;
          }
          // 自动加载模式：执行完整的加载/卸载/预加载策略

          // 预先取本次目标地块实际选用的 paged 模式（与 onEnterModule 内部 pickModuleUrl 一致）
          // 用于决定卸载旧地块前是否需要等 RADC 通道持续空闲
          const { paged: targetPaged } = this.pickModuleUrl(targetModule, isFirstScene, false);

          // 如果目标区域未加载，则加载它
          let newSceneLoaded = false;
          if (!this.currentModuleIds.has(targetModuleId)) {
            const info = this.moduleInfos.get(targetModuleId);
            if (info && !info.isLoaded) {
              // console.warn(`[FileLoaderManager]📦 加载区域场景: ${targetModuleId}`);
              await this.onEnterModule(targetModuleId, targetModule);
              // 首场景使用 RAD 加载时，非 RAD 格式文件并未下载，不计入预加载缓存；
              // 这样预加载器后续会正确地为首场景预加载非 RAD 文件，供回来时使用。
              // 首场景未使用 RAD 或非首场景：正常标记为已预加载。
              const isFirstModuleWithRad = isFirstScene && this.firstModuleUsedRad;
              if (!isFirstModuleWithRad && !this.preloadedModuleIds.has(targetModuleId)) {
                this.preloadedModuleIds.add(targetModuleId);
              }
              newSceneLoaded = true;
            }
          }

          // 非首场景且本次走 rad（Streaming LOD）：等"新地块 B 自己的 chunk 全部就位"再卸载旧地块。
          // 原因：`await onEnterModule` 仅代表初始 chunk Done，后续 chunk 仍在共享 SplatPager 通道里 streaming；
          // 若此时立即卸载旧地块，会出现"新 rad 还很糊、旧地块已被卸载"的视觉空窗。
          // 精度说明：SplatPager 是 per-scene 共享的（多个地块的 PagedSplats 同时挂在它的 fetchers/fetched/
          // fetchPriority 上），单纯等"整通道空闲"会被 A 地块的尾巴卡住。这里通过 `pagedSplatsInstance` 引用
          // 仅过滤"splats === target"的项，精确等 B 自己的 chunk 全部命中 page。
          // 约束：仅 `newSceneLoaded`（本次确实进了加载分支）才需要等；首场景没有旧地块可卸，跳过。
          // 防御性兜底：理论上 targetPaged=true ⇒ SparkComponent.pagedSplatsInstance 必非空
          //   （pickModuleUrl→addSceneByStreamingLod→line 418 赋值 的链路保证）。
          //   但若未来 viewer 实现切换、或 rad 加载失败回退到 packed，引用拿不到时退化为整通道 steady idle，
          //   保证保守安全。代价仅一次 optional chain，零运行成本。
          // 等待期间外层 `isLoading=true` 已天然阻断下一帧 `checkRegionsWithPosition`，无需额外加锁。
          if (!isFirstScene && targetPaged && newSceneLoaded) {
            const targetViewer = this.moduleInfos.get(targetModuleId)?.viewer as
              | { getPagedSplatsInstance?: () => unknown }
              | undefined;
            const targetPagedSplats = targetViewer?.getPagedSplatsInstance?.() ?? null;
            if (targetPagedSplats) {
              await this.waitTargetSplatsReady(targetPagedSplats);
            }
          }

          // 确保新场景的 viewer 已实际存入后，再卸载旧场景
          // 保底逻辑：如果新场景未成功加载（viewer 不存在），保留旧场景不卸载
          const newViewerReady = this.viewers.has(targetModuleId);
          if (newViewerReady || this.currentModuleIds.has(targetModuleId)) {
            // 卸载其他已加载的区域（除了目标区域）
            this.currentModuleIds.forEach((moduleId) => {
              if (moduleId !== targetModuleId) {
                this.onLeaveModule(moduleId);
                // module.url 现在是数组（rad + 非 rad），全部一并中止下载
                const moduleUrls = this.moduleInfos.get(moduleId)?.module.url;
                if (moduleUrls && moduleUrls.length > 0) {
                  fileLoaderManager.abortBatch(moduleUrls);
                }
              }
            });

            // 更新当前所在区域集合（只包含目标区域）
            this.currentModuleIds.clear();
            this.currentModuleIds.add(targetModuleId);
            // 角色切换地块，清空可达性缓存
            this.reachabilityChecker.invalidateCache();
          } else if (newSceneLoaded) {
            // 新场景 onEnterModule 已 resolve 但 viewer 尚未存入（异常情况）
            // 保留旧场景，仅将目标区域加入集合，等下次检查时再处理
            console.warn(`⚠️ 目标区域 ${targetModuleId} 加载已完成但 viewer 未就绪，保留旧场景`);
            this.currentModuleIds.add(targetModuleId);
          }
          // console.warn(`🚶 当前所在区域: ${Array.from(this.currentModuleIds).join(', ')}`);
          // 持续检查：如果当前有空气墙，且目标模块已预加载完成，则移除空气墙
          if (this.preloadedModuleIds.has(targetModuleId) && targetModuleId !== this.firstModuleId) {
            this.removeAirWalls([targetModuleId]);
          }

          // 预加载最近的模块（排除当前目标模块）
          // 必须等 RADC Streaming LOD 通道"所有已加载 paged 地块视锥就绪"才放行，避免：
          //   - 个别地块的 chunk 还在视锥内未命中、新预加载抢了它的带宽
          //   - 角色/相机轻微移动触发 lodDirty 时下一帧又重写 fetchPriority
          // 详见 isRadcSteadyReady / isRadcChannelReady / getTargetSplatsProgress 注释。
          if (this.enablePreloadNearest && this.isRadcSteadyReady()) {
            this.preloadNearestModules(nearestModules, targetModuleId);
          }
        } else {
          if (!this.physicsWorldManager?.isCharacterAndCollidersReady()) return;
          // 禁用自动加载模式：不执行预加载和卸载策略，仅检测用户进入的地块并执行世界原点重置

          // 用户进入了新地块，仅执行世界原点重置检查（不加载模块）
          if (this.currentId !== targetModuleId) {
            this.currentId = targetModuleId;
            await this.onEnterModuleRebaseOnly(targetModuleId, targetModule);
          }
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      this.isLoading = false;
    }
  }

  /**
   * 仅执行世界原点重置检查的进入模块处理（禁用自动加载时使用）
   * 不做任何模块加载操作，仅检查进入的地块是否需要触发世界原点重置
   * @param moduleId 模块ID
   * @param module 进入的地块模块
   */
  private async onEnterModuleRebaseOnly(_moduleId: string, module: RegionModule): Promise<void> {
    // 检查进入的地块是否需要触发世界原点重置
    if (this.needsWorldOriginRebase(module) && !this.isRebasing) {
      await this.performWorldOriginRebase(module);
    }
  }

  /**
   * 检查进入的地块是否需要触发世界原点重置
   * 当地块中心点距离原点超过阈值时，需要将场景渲染在原点附近并偏移物理实体
   * @param module 进入的地块模块
   * @returns 是否需要执行世界原点重置
   */
  private needsWorldOriginRebase(module: RegionModule): boolean {
    if (!this.enableWorldRebase) return false;

    // 获取地块中心点（原始世界坐标）
    const moduleCenter = this.getModuleCenter(module);
    // 计算偏移后的地块中心点（当前渲染坐标系中的位置）
    const offsetCenter = moduleCenter.clone().sub(this.worldOffset);
    // 计算偏移后的地块中心点距离原点的水平距离
    const distanceFromOrigin = Math.sqrt(offsetCenter.x * offsetCenter.x + offsetCenter.z * offsetCenter.z);

    return distanceFromOrigin > this.REBASE_THRESHOLD;
  }

  /**
   * 执行世界原点重置（World Origin Rebase）—— 预渲染 + Warmup + 原子切换 流程
   *
   * 参考 test-kd-tree/归档/src/main.js 的 performAtomicSwap 思路：
   * 让 SparkRenderer 在切换前以"目标位姿 + 目标 opacity"完成一次排序，
   * 避免切换那一帧因排序滞后而出现的高斯点闪烁 / 错位。
   *
   * 关键观察：
   *   - 新地块在 onEnterModule 加载时已直接以 `gsInfo.position - worldOffset`
   *     作为渲染位置（即"rebase 后坐标系"中的目标位置），加载完成时 viewer 处的
   *     SplatMesh 已经在正确位置，无需额外搬运。
   *   - 真正的"相机移到原点"在本项目里等价于 `offsetAllBodies(deltaOffset)`：
   *     角色被反向平移，相机由 character-manager 每帧 follow 自动跟进。
   *   - 因此 rebase 的"原子提交"动作 = `worldOffset.copy + offsetAllBodies + onBoundsRefresh`。
   *
   * 流程：
   *   0) 前置检查：人物 / 碰撞体未就绪则跳过本次（等下次 update 再触发）。
   *   1) 暂停主渲染循环（SceneManager.pauseAnimate）。
   *   2) 关闭所有 SparkRenderer.autoUpdate。
   *   3) 切 opacity：进入的新地块 → 1，其它已加载地块 → 0；同时刷新所有旧地块
   *      mesh.position 为"基于 newWorldOffset 的目标位置"（这一步对应 main.js 中
   *      "新场景已经在 TARGET_OFFSET"的前提；新地块本身位置已经正确，无需变更）。
   *   4) Warmup 预排：用"目标相机位姿"克隆一个 camera，循环 spark.update 直到
   *      `!sorting && !sortDirty`（带最大循环次数与超时双保险）。
   *   5) 原子提交：worldOffset.copy → offsetAllBodies → onBoundsRefresh。
   *   6) 恢复 SparkRenderer.autoUpdate 与主渲染循环（finally 兜底）。
   *
   * @param module 进入的地块模块
   */
  private async performWorldOriginRebase(module: RegionModule): Promise<void> {
    if (!this.physicsWorldManager || this.isRebasing) return;

    // 0) 前置检查：人物 / 碰撞体未就绪则跳过（不阻塞，等下次 update 再触发）
    if (!this.physicsWorldManager.isCharacterAndCollidersReady()) {
      return;
    }

    this.isRebasing = true;
    this.rebaseCount += 1;
    const currentRebaseId = this.rebaseCount;

    // 即将进入的地块 id（用于 opacity 切换时定位"新地块"）
    let enteringModuleId: string | null = null;
    this.moduleInfos.forEach((info, id) => {
      if (info.module === module) enteringModuleId = id;
    });

    // 在 try 之外声明，finally 中恢复 autoUpdate / 主循环时也能访问
    const renderers = this.collectActiveSparkRenderers();
    const previousAutoUpdate = new Map<SparkRendererControl, boolean>();
    let mainLoopPaused = false;

    try {
      // 计算目标偏移
      const moduleCenter = this.getModuleCenter(module);
      const newWorldOffset = new THREE.Vector3(moduleCenter.x, 0, moduleCenter.z);
      const deltaOffset = newWorldOffset.clone().sub(this.worldOffset);

      // 1) 暂停主渲染循环
      if (this.sceneManager) {
        this.sceneManager.pauseAnimate();
        mainLoopPaused = true;
      }

      // 2) 关闭 SparkRenderer.autoUpdate
      for (const r of renderers) {
        previousAutoUpdate.set(r, r.autoUpdate);
        r.autoUpdate = false;
      }

      // 3) 切 opacity + 同步所有 viewer 的 mesh.position 到"基于 newWorldOffset 的目标位置"
      //    - 新地块（enteringModuleId）：opacity = 1
      //    - 其它已加载地块：
      //        · 自动加载模式：opacity = 0（后续 onLeaveModule 会真正卸载）
      //        · 手动加载模式：保持当前 opacity 不变（用户显式 manualLoadModule 的场景应当继续可见，
      //          仅需同步其 mesh.position 到新坐标系，使其在 rebase 后仍与世界对齐）
      //    两种模式下 position 都必须同步，这是 rebase 的核心——否则已加载地块会与新 worldOffset
      //    错位一个 deltaOffset，出现视觉漂移或不可见。
      //    SplatMesh.opacity setter 内部会自动触发 updateVersion，无需显式调用。
      this.viewers.forEach((viewer, moduleId) => {
        const info = this.moduleInfos.get(moduleId);
        if (!info) return;
        if (!viewer.viewer) {
          // 警戒：正常流程下 rebase 触发前 viewer.viewer 应该已就绪。
          // 若走到这里，说明存在 onProgress(Done) → 立即 rebase 的时序竞态（应由 waitViewerReady 兜底）。
          console.warn(
            `⚠️ [#${currentRebaseId}] 地块 [${moduleId}] 的 viewer.viewer 尚未就绪，跳过其 opacity/position 同步（可能导致该地块不显示或错位）`,
          );
          return;
        }

        const meshes: SplatMesh[] = Array.isArray(viewer.viewer)
          ? (viewer.viewer as SplatMesh[])
          : [viewer.viewer as SplatMesh];

        // 计算该 viewer 在新坐标系中的目标位置
        const basePosition = info.module?.gsInfo?.position || [0, 0, 0];
        const targetPosition = new THREE.Vector3(
          basePosition[0] - newWorldOffset.x,
          -basePosition[1] - newWorldOffset.y,
          -basePosition[2] - newWorldOffset.z,
        );

        const isEntering = moduleId === enteringModuleId;

        for (const mesh of meshes) {
          if (!mesh) continue;
          // 位置仅在与目标位置不一致时才更新（避免重复 updateVersion）
          if (!mesh.position.equals(targetPosition)) {
            mesh.position.copy(targetPosition);
            mesh.updateVersion();
          }
          // 切 opacity：
          //   - 新地块始终 → 1
          //   - 旧地块：自动模式 → 0；手动模式保持原值（用户显式 load 的场景应保持可见）
          if (isEntering) {
            mesh.opacity = 1;
          } else if (this.autoLoadEnabled) {
            mesh.opacity = 0;
          }
          // 手动模式下旧地块：不改 opacity，保持当前值（通常为 1，始终可见）
        }
      });

      // 4) Warmup 预排：用"目标相机位姿"克隆一个 camera 触发 SparkRenderer 排序
      if (renderers.length > 0) {
        const warmupCamera = this.buildWarmupCamera(deltaOffset);
        await this.warmupSort(renderers, warmupCamera, /* maxIter */ 60, /* timeoutMs */ 500);
      }

      // 5) 原子提交：先应用 worldOffset，再偏移所有刚体（角色+碰撞体），最后通知边界刷新
      this.worldOffset.copy(newWorldOffset);
      this.physicsWorldManager.offsetAllBodies(deltaOffset);
      this.onWorldOffsetChangedCallback?.(deltaOffset.clone(), newWorldOffset.clone());
      this.onBoundsRefreshCallback?.();
    } catch (error) {
      console.error(`🌍 [#${currentRebaseId}] ❌ World Origin Rebase 失败:`, error);
    } finally {
      // 6) 恢复 SparkRenderer.autoUpdate
      previousAutoUpdate.forEach((prev, r) => {
        // eslint-disable-next-line no-param-reassign
        r.autoUpdate = prev;
      });
      // 6) 恢复主渲染循环
      if (mainLoopPaused && this.sceneManager) {
        this.sceneManager.resumeAnimate();
      }
      this.isRebasing = false;
    }
  }

  /**
   * 收集当前 scene 上所有 SparkRenderer 实例。
   * 通过 GaussianComponent.getSparkRenderer 获取。
   */
  private collectActiveSparkRenderers(): SparkRendererControl[] {
    const result = GaussianComponent.getSparkRenderer(this.scene);
    if (!result) return [];
    return Array.isArray(result) ? result : [result];
  }

  /**
   * 计算"指定 PagedSplats（即某个具体地块）的视锥就绪进度"。
   *
   * 实现已下沉到 `SparkComponent.getStreamingProgress(scene)`：
   *   - 单地块的 ratio/busy 只与"本 PagedSplats 在共享 pager 中的 chunk"相关，是地块级语义；
   *   - 把它放在持有 PagedSplats 的 SparkComponent 上，与 `getPagedSplatsInstance()` 同处一类，
   *     职责更内聚；本策略只保留"通道级"判定（遍历多 viewer + 去抖窗口）。
   *
   * 本方法现在是薄包装：用 target（PagedSplats 实例）反向定位到持有它的 viewer，
   * 然后调 `viewer.getStreamingProgress(this.scene)`。找不到 viewer 时（地块刚被卸载或还没建好）
   * 保守返回 `{ ratio: 0, busy: true }`，与原实现"启动期兜底"行为一致。
   */
  private getTargetSplatsProgress(target: unknown): { ratio: number; busy: boolean } {
    if (!target) return { ratio: 0, busy: true };

    // 反向定位：在 viewers 中找出 PagedSplats === target 的那个 SparkComponent
    type StreamingViewer = {
      getPagedSplatsInstance?: () => unknown;
      getStreamingProgress?: (scene: THREE.Scene) => { ratio: number; busy: boolean };
    };
    let owner: StreamingViewer | null = null;
    for (const viewer of this.viewers.values()) {
      const v = viewer as unknown as StreamingViewer;
      if (typeof v.getPagedSplatsInstance === 'function' && v.getPagedSplatsInstance() === target) {
        owner = v;
        break;
      }
    }

    if (!owner || typeof owner.getStreamingProgress !== 'function') {
      // 找不到对应的 viewer / viewer 不支持该方法 → 启动期或刚卸载，保守视为忙
      return { ratio: 0, busy: true };
    }

    return owner.getStreamingProgress(this.scene);
  }

  /**
   * 单地块瞬时就绪判定：视锥就绪比例 ≥ RADC_READY_RATIO 且无启动期兜底命中。
   * 替换原 `!isTargetSplatsStreamingActive(target)`，行为在默认 readyRatio = 1.0 时与原实现等价。
   */
  private isTargetSplatsReady(target: unknown): boolean {
    const { ratio, busy } = this.getTargetSplatsProgress(target);
    if (busy) return false;
    return ratio >= this.RADC_READY_RATIO;
  }

  /**
   * 整通道瞬时就绪判定：遍历当前所有已加载 paged 地块，全部 `isTargetSplatsReady` 才算通道就绪。
   *
   * 替换原 `!isRadcStreamingActive()`。比原实现"任一 pager 字段非空即忙"更精确：
   *   - 不会被已卸载地块的 LRU 残留误伤；
   *   - 业务地块数通常 ≤ 5，遍历开销可忽略。
   *
   * 没有任何 paged 地块时（例如全部是 packed 格式）视为就绪 —— 与"无业务可等"语义一致，
   * 调用方（preloadNearestModules 放行）也只在 paged 场景下需要严格判定。
   */
  private isRadcChannelReady(): boolean {
    // 没有任何 paged 地块（例如全部是 packed 格式）视为就绪 —— 与"无业务可等"语义一致。
    for (const viewer of this.viewers.values()) {
      const ps = (viewer as unknown as { getPagedSplatsInstance?: () => unknown }).getPagedSplatsInstance?.();
      if (ps && !this.isTargetSplatsReady(ps)) return false;
    }
    return true;
  }

  /**
   * 整通道带去抖：连续 RADC_READY_DEBOUNCE_MS 都满足 isRadcChannelReady 才视为稳定就绪。
   * 替换原 `isRadcSteadyIdle()`，沿用 `radcReadySinceMs` 实例字段（preload 放行点同步调用）。
   */
  private isRadcSteadyReady(): boolean {
    const now = performance.now();
    if (!this.isRadcChannelReady()) {
      this.radcReadySinceMs = null;
      return false;
    }
    if (this.radcReadySinceMs === null) {
      this.radcReadySinceMs = now;
      return false;
    }
    return now - this.radcReadySinceMs >= this.RADC_READY_DEBOUNCE_MS;
  }

  /**
   * 阻塞等待"指定 PagedSplats 实例"达到稳定就绪状态。
   *
   * 在 `isTargetSplatsReady(target)` 的瞬时判定上叠加 RADC_READY_DEBOUNCE_MS 去抖窗口，
   * 避免 autoDrive 微任务窗口 / 帧间抖动里被误判为已就绪。
   *
   * 适用场景：非首场景加载的目标地块为 rad（Streaming LOD）格式时，
   * 卸载旧地块前必须等"新地块 B 自己的 chunk"在视锥内全部就位（A 的尾巴不阻塞）。
   * 等待期间外层 `isLoading=true` 已天然阻断下一帧 `checkRegionsWithPosition`。
   */
  private async waitTargetSplatsReady(target: unknown, timeoutMs = 60000): Promise<void> {
    const tStart = performance.now();
    let readySinceMs: number | null = null;

    while (true) {
      const now = performance.now();
      if (!this.isTargetSplatsReady(target)) {
        readySinceMs = null;
      } else if (readySinceMs === null) {
        readySinceMs = now;
      } else if (now - readySinceMs >= this.RADC_READY_DEBOUNCE_MS) {
        return;
      }
      if (now - tStart > timeoutMs) {
        console.warn(`⚠️ waitTargetSplatsReady 超时 ${timeoutMs}ms，强制放行卸载`);
        return;
      }
      await new Promise<void>((res) => requestAnimationFrame(() => res()));
    }
  }

  /**
   * 构造一个用于 Warmup 预排的临时 camera。
   * 思路：rebase 完成后，character 会被 offsetAllBodies 偏移 -delta（X/Z 方向），
   * 相机由 character-manager 每帧 follow 自动跟到新位置；
   * 因此预排时使用"当前相机位姿沿 -delta 平移"的克隆 camera，
   * 等价于在 rebase 后的目标相机位姿下对 SparkRenderer 做一次排序。
   *
   * 若主相机不可用，则返回 null（外层会跳过 warmup，仅做基础 update）。
   */
  private buildWarmupCamera(deltaOffset: THREE.Vector3): THREE.Camera {
    const baseCamera = this.camera;
    if (!baseCamera) {
      // 没有 camera 时，构造一个临时 camera 使其指向 worldOffset 的目标位姿
      const tmp = new THREE.PerspectiveCamera();
      tmp.position.set(-deltaOffset.x, 0, -deltaOffset.z);
      tmp.lookAt(0, 0, 0);
      tmp.updateMatrixWorld(true);
      return tmp;
    }
    const cloned = baseCamera.clone(true) as THREE.Camera;
    // offsetAllBodies 对刚体执行 `pos - delta`，camera follow 后亦在 X/Z 方向减 delta
    cloned.position.sub(new THREE.Vector3(deltaOffset.x, 0, deltaOffset.z));
    cloned.updateMatrixWorld(true);
    return cloned;
  }

  /**
   * 对所有 SparkRenderer 执行 Warmup 预排。
   * 反复调用 `update({ scene, camera })` 直到所有 renderer 的运行时私有字段
   * `sorting === false && sortDirty === false`，或达到最大循环次数 / 超时上限。
   *
   * 注：
   * - `sorting` / `sortDirty` 未在 SparkRenderer 的公开 d.ts 中声明，使用 cast 访问。
   * - 新版 `@sparkjsdev/spark` 2.x 的 update 签名是 `{ scene, camera }`（必传 camera，
   *   内部会调用 camera.getWorldPosition）。旧版 `@tencent/spark` 接收 `viewToWorld`
   *   用于兼容，这里两个字段都传，任一版本都能正常工作。
   * - 新版 update 返回 Promise，这里 await 确保排序真正推进后再检查 sorting/sortDirty。
   *
   * @param renderers   要 warmup 的 SparkRenderer 列表
   * @param camera      预排时使用的 camera（目标位姿）
   * @param maxIter     最多循环次数（默认 60）
   * @param timeoutMs   总超时时间（默认 500ms）
   */
  private async warmupSort(
    renderers: SparkRendererControl[],
    camera: THREE.Camera,
    maxIter = 60,
    timeoutMs = 500,
  ): Promise<void> {
    const tStart = performance.now();
    let iter = 0;
    // viewToWorld：使用 camera.matrixWorld（即 view → world 的变换），让旧版 spark 用目标视角排序
    const viewToWorld = camera.matrixWorld.clone();

    while (iter < maxIter) {
      iter += 1;
      let allDone = true;
      for (const r of renderers) {
        try {
          await r.update({ scene: this.scene, camera, viewToWorld });
        } catch (e) {
          console.warn(`🌍 [warmup] SparkRenderer.update 异常（忽略，继续轮询）:`, e);
        }
        // sorting / sortDirty 是运行时存在但未公开的字段，使用 any 访问
        const ra = r as unknown as { sorting?: boolean | object | null; sortDirty?: boolean };
        // 新版 spark 中 sorting 可能是对象（{viewToWorld}），非 null/false 即视为排序中
        if (ra.sorting || ra.sortDirty === true) {
          allDone = false;
        }
      }
      if (allDone) break;

      if (performance.now() - tStart > timeoutMs) {
        console.warn(`🌍 [warmup] 超时 ${timeoutMs}ms，已循环 ${iter} 次，强制结束`);
        break;
      }

      // 让出主线程一帧，让 spark 内部异步排序任务有机会推进
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    // 额外多 tick 1~2 次，确保最终排序结果上传到 GPU buffer
    for (let i = 0; i < 2; i += 1) {
      for (const r of renderers) {
        try {
          await r.update({ scene: this.scene, camera, viewToWorld });
        } catch {
          // ignore
        }
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }

  /**
   * 计算模块的边界尺寸（考虑缩放）
   */
  private getModuleBounds(module: RegionModule, scale = 1) {
    const moduleScale = module.transform.scale || this.config.transform.scale;
    const { x: width, y: depth, z: height } = module.bounds;

    return {
      halfWidth: ((width * moduleScale[0]) / 2) * scale,
      halfHeight: ((height * moduleScale[1]) / 2) * scale,
      halfDepth: ((depth * moduleScale[2]) / 2) * scale,
      width: width * moduleScale[0] * scale,
      height: height * moduleScale[1] * scale,
      depth: depth * moduleScale[2] * scale,
    };
  }

  /**
   * 获取模块中心位置（Vector3格式）
   */
  private getModuleCenter(module: RegionModule): THREE.Vector3 {
    const { position } = module.transform;
    return new THREE.Vector3(position[0], position[1], position[2]);
  }

  /**
   * 检查位置是否在指定模块内
   */
  private isPositionInModule(position: THREE.Vector3, module: RegionModule): boolean {
    const { position: modulePos } = module.transform;
    const { halfWidth, halfHeight, halfDepth } = this.getModuleBounds(module);

    // 计算边界框
    const minX = modulePos[0] - halfWidth;
    const maxX = modulePos[0] + halfWidth;
    const minY = modulePos[1] - halfHeight;
    const maxY = modulePos[1] + halfHeight;
    const minZ = modulePos[2] - halfDepth;
    const maxZ = modulePos[2] + halfDepth;

    // 检查位置是否在边界内
    return (
      position.x >= minX &&
      position.x <= maxX &&
      position.y >= minY &&
      position.y <= maxY &&
      position.z >= minZ &&
      position.z <= maxZ
    );
  }

  /**
   * 检查位置是否在指定模块内（仅 XZ 平面，忽略 Y 轴）
   * 用于创造模式：自由飞行相机可以在任意高度飞行，区域检测不应受 Y 限制
   */
  private isPositionInModuleXZ(position: THREE.Vector3, module: RegionModule): boolean {
    const { position: modulePos } = module.transform;
    const { halfWidth, halfDepth } = this.getModuleBounds(module);

    const minX = modulePos[0] - halfWidth;
    const maxX = modulePos[0] + halfWidth;
    const minZ = modulePos[2] - halfDepth;
    const maxZ = modulePos[2] + halfDepth;

    return position.x >= minX && position.x <= maxX && position.z >= minZ && position.z <= maxZ;
  }

  /**
   * 计算用户位置到模块中心的距离
   */
  private getDistanceToModuleCenter(position: THREE.Vector3, module: RegionModule): number {
    return position.distanceTo(this.getModuleCenter(module));
  }

  /**
   * 进入模块事件处理
   */
  private async onEnterModule(moduleId: string, module: RegionModule): Promise<void> {
    return new Promise((resolve, reject) => {
      const info = this.moduleInfos.get(moduleId);
      if (!info) {
        resolve();
        return;
      }

      // 使用立即执行的 async 函数来处理异步逻辑
      (async () => {
        try {
          // 如果是第一个场景，预加载文件并报告进度
          const isFirstScene = this.currentModuleIds.size === 0;
          // 如果当前有已加载的场景，为其创建空气墙（仅在禁用自动加载时）
          if (this.autoLoadEnabled && !this.preloadedModuleIds.has(moduleId) && !isFirstScene) {
            this.createAirWallsForCurrentScenes([moduleId]);
          } else if (this.autoLoadEnabled && isFirstScene) {
            this.createAirWallsForCurrentScenes([moduleId]);
          }

          // 创建该区域的 viewer
          const viewer = await this.createViewer();
          const sceneOption: { mortonConfig?: string; mortonCenter?: THREE.Vector3 } = {};
          if (this.currentModuleIds.size <= 0 && this.regionConfig?.morton) {
            sceneOption.mortonConfig = module.mortonConfig;
            sceneOption.mortonCenter = this.config.startPoint;
          }
          // 计算场景渲染位置
          let renderPosition: [number, number, number];
          let renderRotation: number[];
          let renderScale: [number, number, number];

          if (this.enableWorldRebase) {
            // 启用世界原点重置方案：
            // gsInfo.position 是将拉到原点的splat恢复到原位的偏移量
            // 渲染位置 = gsInfo.position - worldOffset
            const basePosition = module?.gsInfo?.position || [0, 0, 0];
            renderPosition = [
              basePosition[0] - this.worldOffset.x,
              -basePosition[1] - this.worldOffset.y,
              -basePosition[2] - this.worldOffset.z,
            ];
            renderRotation = module?.gsInfo?.rotation || [1, 0, 0, 0];
            renderScale = module?.gsInfo?.scale || [1, 1, 1];
          } else {
            // 直接渲染方案：使用模块的transform信息直接渲染
            renderPosition = [0, 0, 0];
            renderRotation = module.transform.rotation;
            renderScale = module.transform.scale;
          }

          // 加载场景（使用计算后的渲染位置）
          // 通过 pickModuleUrl 选择实际加载的 URL 与 paged 模式：
          // - isFirstScene === true：若 url[0] 是 rad，则用 rad + paged=true；否则用第一个非 rad + paged=false
          // - isFirstScene === false：优先用第一个非 rad URL（paged=false）；若模块没有非 rad URL，则回退 rad + paged=true
          const { url: targetUrl, paged: pagedForThisModule } = this.pickModuleUrl(module, isFirstScene, false);
          if (!targetUrl) {
            const errMsg = `Module ${moduleId} 没有可用的 URL（url 数组为空），跳过加载`;
            console.error(errMsg);
            reject(new Error(errMsg));
            return;
          }
          // 根据 paged 标记分流 LOD / 非 LOD 字段，作为本次 addScene 的 per-scene sparkOptions：
          // - paged=true → LOD 字段（lod / enableLod / lodSplatCount / maxPagedSplats / lodScale 等）
          // - paged=false → 非 LOD 字段（nonLod / extSplats），并显式关闭 lod
          const sparkOptionsForThisScene = this.pickSparkOptionForScene(pagedForThisModule);
          await viewer.addScene(targetUrl, {
            ...sceneOption,
            paged: pagedForThisModule,
            sparkOptions: sparkOptionsForThisScene,
            position: renderPosition,
            rotation: renderRotation,
            scale: renderScale,
            renderOrder: this.config.renderOrder,
            sphericalHarmonicsDegree: this.config.sphericalHarmonicsDegree,
            showLoadingUI: this.config.showLoadingUI,
            onProgress: (progress: number, loaderStatus: LoaderStatus) => {
              if (isFirstScene) {
                this.config.onFirstSceneProgress?.(targetUrl, progress);
              }
              this.config.onScenesProgress?.(targetUrl, progress);
              if (loaderStatus === LoaderStatus.Done) {
                // 先同步存储 viewer 和更新模块信息，确保外层 await 完成时 viewer 已就绪
                this.viewers.set(moduleId, viewer);
                info.viewer = viewer;
                info.sceneId = module.id;
                info.isLoaded = true;

                // 使用同步回调 + IIFE 包装异步逻辑，避免向异步任务直接传入 async 函数
                // 导致返回 Promise 被吞、unhandled rejection 的问题
                void (async () => {
                  try {
                    // ⚠️ 重要时序说明：onProgress(Done) 是在 loadSplatMesh 内部触发的，
                    // 此时外层 `viewer.viewer = splatMesh` 尚未赋值（splat-component.ts addScene 的
                    // `this.viewer = splatMesh` 在 loadSplatMesh await resolve 之后才执行）。
                    // 因此这里不能立即同步访问 viewer.viewer，必须让出 microtask，
                    // 等 loadSplatMesh resolve 后 `this.viewer = splatMesh` 执行完毕再继续。
                    // 使用轮询（RAF + 超时兜底）确保 viewer.viewer 已就绪，否则 rebase 的
                    // viewers.forEach 会 early-return，导致新地块 mesh.position 未同步到目标坐标，
                    // 首个高斯场景不显示。
                    const waitViewerReady = async (): Promise<void> => {
                      const tStart = performance.now();
                      const MAX_WAIT = 2000; // ms
                      // 先让出一个 microtask，绝大多数情况下足够
                      await Promise.resolve();
                      while (!viewer.viewer && performance.now() - tStart < MAX_WAIT) {
                        await new Promise<void>((r) => requestAnimationFrame(() => r()));
                      }
                      if (!viewer.viewer) {
                        console.warn(`⚠️ [${module.name}] viewer.viewer 在 ${MAX_WAIT}ms 内未就绪，rebase 可能异常`);
                      }
                    };

                    // 检查进入的地块是否需要触发世界原点重置
                    // 当地块中心距离原点超过阈值时，按 main.js 的预渲染+warmup+原子切换流程：
                    //   - 自动加载模式：先把新地块 opacity 置 0（避免当前帧看到尚未对齐的新地块），
                    //     立即 await performWorldOriginRebase，由其内部完成预排+原子切换+偏移人物；
                    //   - 手动加载模式（autoLoadEnabled=false）：用户显式 manualLoadModule 加载的场景
                    //     不应隐身——保持加载完成时的默认 opacity（可见），rebase 由后续
                    //     onEnterModuleRebaseOnly 显式触发；此时 mesh.position 仍处于原始（未 rebase）
                    //     坐标系，需要等 rebase 流程内统一同步到新坐标系。
                    if (this.enableWorldRebase && this.needsWorldOriginRebase(module) && !this.isRebasing) {
                      // 等 viewer.viewer（即 GaussianComponent.viewer = SplatMesh）就绪
                      await waitViewerReady();

                      if (this.autoLoadEnabled) {
                        // 自动模式：rebase 前先把新地块隐身，避免可见到未对齐的中间帧
                        if (viewer.viewer) {
                          const meshes: SplatMesh[] = Array.isArray(viewer.viewer)
                            ? (viewer.viewer as SplatMesh[])
                            : [viewer.viewer as SplatMesh];
                          for (const mesh of meshes) {
                            if (mesh) mesh.opacity = 0;
                          }
                        }
                        await this.performWorldOriginRebase(module);
                      } else {
                        // 手动模式：保持新地块可见（不改 opacity），等 onEnterModuleRebaseOnly 触发 rebase
                      }
                    }
                    resolve();
                  } catch (err) {
                    console.error(`❌ 世界原点重置检查失败: ${module.name}`, err);
                    reject(err);
                  }
                })();
              }
            },
          });
        } catch (error) {
          console.error(`❌ 加载区域场景失败: ${module.name}`, error);
          // 加载失败也要移除空气墙
          this.removeAirWalls();
          reject(error);
        }
      })();
    });
  }

  /**
   * 创建单面空气墙
   */
  private createSingleWall(wallId: string, size: THREE.Vector3, position: THREE.Vector3): void {
    // const wallId = `${this.physicsWorldBoxTag}_${moduleId}_${direction}`;
    this.physicsWorldManager?.createBox(wallId, size, position, true);
    this.airWallIds.push(wallId);
  }

  /**
   * 为当前已加载的场景创建空气墙
   */
  private createAirWallsForCurrentScenes(moduleIds?: string[]): void {
    if (!this.physicsWorldManager) return;

    // 空气墙参数
    const wallThickness = 0.1; // 厚度0.1米
    const wallHeight = 100; // 高度50米
    const wallScale = 1.5; // 墙体缩放系数

    // 为每个当前所在区域的场景创建空气墙
    // 注意：第一个场景加载过程中 isLoaded 还为 false，但此时也需要建墙防止用户走出边界
    // 因此只要 moduleId 在 currentModuleIds 中且有模块信息即可，不要求 isLoaded 为 true
    (moduleIds || this.currentModuleIds).forEach((moduleId) => {
      const info = this.moduleInfos.get(moduleId);
      if (!info) return;

      const { module } = info;
      const { position: modulePos } = module.transform;
      const { halfWidth, halfDepth, width, depth } = this.getModuleBounds(module, wallScale);
      const wallY = modulePos[1]; // 空气墙的Y坐标（底部对齐地面）

      // 计算空气墙位置（启用世界原点重置时需要考虑worldOffset偏移）
      const offsetX = this.enableWorldRebase ? modulePos[0] - this.worldOffset.x : modulePos[0];
      const offsetZ = this.enableWorldRebase ? modulePos[2] - this.worldOffset.z : modulePos[2];

      // 创建四面空气墙的配置
      const walls = [
        {
          direction: AirWallDirection.North,
          size: new THREE.Vector3(width + wallThickness * 2, wallHeight, wallThickness),
          position: new THREE.Vector3(offsetX, wallY, offsetZ + halfDepth + wallThickness / 2),
        },
        {
          direction: AirWallDirection.South,
          size: new THREE.Vector3(width + wallThickness * 2, wallHeight, wallThickness),
          position: new THREE.Vector3(offsetX, wallY, offsetZ - halfDepth - wallThickness / 2),
        },
        {
          direction: AirWallDirection.East,
          size: new THREE.Vector3(wallThickness, wallHeight, depth),
          position: new THREE.Vector3(offsetX + halfWidth + wallThickness / 2, wallY, offsetZ),
        },
        {
          direction: AirWallDirection.West,
          size: new THREE.Vector3(wallThickness, wallHeight, depth),
          position: new THREE.Vector3(offsetX - halfWidth - wallThickness / 2, wallY, offsetZ),
        },
      ];
      // 批量创建墙体
      walls.forEach(({ direction, size, position }) => {
        const wallId = `${this.physicsWorldBoxTag}_${moduleId}_${direction}`;
        this.createSingleWall(wallId, size, position);
      });
      this.removeAirWalls([moduleId]);
    });
  }

  /**
   * 移除空气墙
   * @param excludeModuleIds 需要保留空气墙的模块ID列表（不传则移除所有）
   */
  private removeAirWalls(excludeModuleIds: string[] = []): void {
    if (this.airWallIds.length === 0) return;

    // 根据模块ID和方向枚举生成需要保留的 wallId 集合
    const excludeWallIds = new Set<string>();
    for (const moduleId of excludeModuleIds) {
      for (const direction of Object.values(AirWallDirection)) {
        excludeWallIds.add(`${this.physicsWorldBoxTag}_${moduleId}_${direction}`);
      }
    }

    // 移除物理碰撞体（排除需要保留的）
    if (this.physicsWorldManager) {
      this.airWallIds.forEach((wallId) => {
        if (!excludeWallIds.has(wallId)) {
          this.physicsWorldManager!.removeRigidBody(wallId);
        }
      });
    }
    this.airWallIds = this.airWallIds.filter((id) => excludeWallIds.has(id));
  }

  /**
   * 离开模块事件处理
   *
   * 关键时序：
   *   1. **先** purgePagedSplatsFromPager —— 若该 viewer 是 paged（rad/radc Streaming LOD）模式，
   *      主动从 SparkRenderer.pager 中清掉与该 PagedSplats 关联的所有运行时状态
   *      （fetchPriority / fetched / page 映射 / lodIds 等），停止后续 RADC chunk 加载。
   *      必须在 dispose 之前做，否则 SparkComponent.dispose 会把 pagedSplatsInstance 置 null，
   *      届时 getPagedSplats() 返回 null，无法取到引用做清理。
   *   2. **再** scene.remove + viewer.dispose —— 实际从场景移除并释放资源。
   *
   * 注意：scene.remove 这一行其实是冗余的（SparkComponent.dispose 内部会自己处理），
   * 但保留它对其他非 spark viewer 子类是兼容的，且对 spark 来说也是 no-op（同一个 mesh
   * 已不在 scene 中），故不做改动以免破坏其他实现。
   */
  private onLeaveModule(moduleId: string): void {
    const info = this.moduleInfos.get(moduleId);
    if (!info?.isLoaded) return;

    // 从 viewers 中获取该区域的 viewer
    const viewer = this.viewers.get(moduleId);
    if (viewer) {
      this.scene.remove(viewer.viewer as unknown as THREE.Object3D);
      viewer.dispose();
      this.viewers.delete(moduleId);
    }

    // 更新模块信息
    info.viewer = null;
    info.sceneId = null;
    info.isLoaded = false;
  }

  /**
   * 预加载最近的模块
   * @param nearestModules 最近的模块列表
   * @param excludeModuleId 要排除的模块ID（当前目标模块）
   */
  private async preloadNearestModules(
    nearestModules: Array<{ moduleId: string; module: RegionModule; distance: number }>,
    excludeModuleId: string | null,
  ): Promise<void> {
    // 过滤掉当前目标模块和已完成预加载的模块
    const modulesToPreload = nearestModules
      .filter((item) => item.moduleId !== excludeModuleId && !this.preloadedModuleIds.has(item.moduleId))
      .sort((a, b) => a.distance - b.distance); // 按距离从近到远排序

    // 获取新的预加载模块ID集合
    const newPreloadIds = new Set(modulesToPreload.map((item) => item.moduleId));

    // 找出需要取消的模块（在旧集合中但不在新集合中，且未完成下载）
    const modulesToCancel = Array.from(this.prepareToPreloadedModuleIds).filter(
      (id) => !newPreloadIds.has(id) && !this.preloadedModuleIds.has(id),
    );

    // 取消不再需要的下载
    if (modulesToCancel.length > 0) {
      // module.url 现在是数组（rad + 非 rad），全部 URL 一并中止
      const urlsToCancel = modulesToCancel
        .flatMap((id) => this.moduleInfos.get(id)?.module.url ?? [])
        .filter((url): url is string => !!url);

      if (urlsToCancel.length > 0) {
        // console.log(`[FileLoaderManager]🛑 取消预加载: ${modulesToCancel.join(', ')}`);
        fileLoaderManager.abortBatch(urlsToCancel);

        // 清理被取消模块的 Promise 缓存
        modulesToCancel.forEach((id) => {
          this.preloadingPromises.delete(id);
        });
      }
    }

    // 更新预加载模块集合
    this.prepareToPreloadedModuleIds = newPreloadIds;

    // 开始预加载新模块
    if (modulesToPreload.length > 0) {
      // console.log(`[FileLoaderManager]开始预加载: ${modulesToPreload.map((item) => item.moduleId).join(', ')}`);
      // 异步预加载，不阻塞主流程
      modulesToPreload.forEach((item, index) => {
        const { moduleId, module } = item;

        // 检查是否已经有正在进行的下载
        if (this.preloadingPromises.has(moduleId)) {
          return;
        }

        // 预加载强制走非 rad URL：预加载与 isFirstScene 无关（且预加载本身意味着"非首场景将要加载的目标"），
        // 由 pickModuleUrl(isFirstScene=false, forPreload=true) 选择第一个非 rad URL；若不存在则直接跳过预加载
        const { url: preloadUrl } = this.pickModuleUrl(module, false, true);
        if (!preloadUrl) {
          return;
        }

        // 创建下载 Promise 并缓存
        const downloadPromise = fileLoaderManager
          .load(preloadUrl, {
            priority: modulesToPreload.length - index > 9 ? 9 : modulesToPreload.length - index,
            timeout: 180000,
          })
          .then(() => {
            // 下载成功，标记为已完成
            this.preloadedModuleIds.add(moduleId);
            // AIMD 窗口：加性增
            this.aimdWindow.onSuccess();
          })
          .catch((error) => {
            // 下载失败，记录错误
            console.warn(`❌ 预加载失败: ${moduleId}`, error);
            // AIMD 窗口：乘性减
            this.aimdWindow.onFailure();
          })
          .finally(() => {
            // 无论成功或失败，都清理 Promise 缓存
            this.preloadingPromises.delete(moduleId);
          });

        // 缓存 Promise
        this.preloadingPromises.set(moduleId, downloadPromise);
      });
    }
  }
}
