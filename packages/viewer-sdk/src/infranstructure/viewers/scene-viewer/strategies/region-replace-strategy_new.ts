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

  // checkRegionsWithPosition 重入保护（仅保护同步段，不阻塞异步加载）
  private isCheckRunning = false;

  // 当前唯一的"目标地块后台加载任务"（容量=1，抢占式）。
  //
  // ═══ 调度优先级不变量 ═══
  // 1. 用户踏进地块的加载 > 预加载队列（预加载绝不能抢占 targetLoadTask 的带宽）
  // 2. 只有用户踏进「新的未加载地块」时，才能抢占上一个 targetLoadTask
  // 3. 预加载在 targetLoadTask 存在期间完全暂停（!this.targetLoadTask 才放行）
  // 4. 文件已在缓存中的地块（preloadedModuleIds）走轻量路径，不 abort 任何已有任务
  //
  // 仅在用户进入"未加载地块"时创建；进入"已加载地块"不创建任务，但若已存在的任务目标
  // 与新目标不一致也不会取消（让其后台跑完，避免反复重传）。
  private targetLoadTask: {
    moduleId: string;
    promise: Promise<void>;
    aborted: boolean;
  } | null = null;

  private airWallIds: string[] = []; // 存储空气墙的碰撞体ID
  private airWallForModuleId: string | null = null; // 当前空气墙所属的模块ID（幂等判断）

  private physicsWorldBoxTag = 'region_replace-airwall';
  private enablePreloadNearest = false; // 标记是否已加载第一个场景
  private autoLoadEnabled = true; // 是否启用自动加载（根据位置自动加载/卸载模块）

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

  // RADC 空闲判定的"持续空闲"去抖：
  // 仅当 RADC 通道连续 RADC_IDLE_DEBOUNCE_MS 毫秒都满足"真空闲"条件时，才视为可以放行预加载。
  // 用以规避 SplatPager.autoDrive 在 fetcher.finally → then 之间的微任务窗口、
  // 以及帧间 fetchPriority 整段重写导致的"瞬时为 0、下一 tick 又冒出 fetchers"的抖动。
  private readonly RADC_IDLE_DEBOUNCE_MS = 400;
  private radcIdleSinceMs: number | null = null;

  // 地块边界可视化刷新回调（当世界偏移变化后需要刷新）
  private onBoundsRefreshCallback: (() => void) | null = null;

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

    // 抢占式取消正在进行的目标加载任务
    if (this.targetLoadTask) {
      this.abortTargetLoad();
      this.targetLoadTask = null;
    }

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
    if (!this.regionConfig || !this.physicsWorldManager?.isCharacterAndCollidersReady()) return;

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
   *                 仅当 isFirstScene === true 时允许使用 rad + paged 路径；其余一律走非 rad。
   * - forPreload: 是否用于预加载；预加载与 isFirstScene 无关，强制走非 rad URL（避免 rad streaming 配置）
   *
   * 返回：
   * - url: 实际加载用的完整 URL，找不到时为 null
   * - paged: 是否启用 Streaming LOD（仅当 isFirstScene && !forPreload && url[0] 是 rad 时为 true）
   *
   * 设计：
   *   首场景 → rad（paged=true）；非首场景 → 非 rad（paged=false）。
   *   不再依赖 this.firstModuleId 反推"是否首块"，由调用方显式传入语义更清晰、可测。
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

    // 非首场景 / 预加载 / url[0] 不是 rad：取第一个非 rad URL；若全是 rad（极端情况），保留原 url[0] 但 paged=false
    const nonRad = urls.find((u) => !isRadFile(u));
    return { url: nonRad ?? urls[0], paged: false };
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
    if (!this.physicsWorldManager || !this.config) return;
    let characterPosition = this.physicsWorldManager.getCharacterPosition();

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

    // ─── 空气墙：独立于加载流程，每帧根据相邻地块加载状态判断 ───
    this.updateAirWalls(worldPosition);

    if (this.isCheckRunning) return;
    try {
      this.isCheckRunning = true;
      const isFirstScene = this.currentModuleIds.size === 0;

      const regionsWithDistance: Array<{ moduleId: string; distance: number; module: RegionModule }> = [];

      // 检查用户在哪些区域内，并计算距离（使用真实世界坐标）
      this.moduleInfos.forEach((info, moduleId) => {
        const isInRegion = this.isPositionInModule(worldPosition, info.module);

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
        this.config.onFirstSceneProgress?.('', 100);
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

        // 按距离排序，取最近的 12 块地块进行可达性检查（减少射线检测开销）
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

            // 首场景：保持原同步路径（涉及 onFirstSceneProgress 与首场景空气墙特殊兜底）
            const info = this.moduleInfos.get(targetModuleId);
            if (info && !info.isLoaded) {
              await this.onEnterModule(targetModuleId, targetModule);
              const isFirstModuleWithRad = this.firstModuleUsedRad;
              if (!isFirstModuleWithRad && !this.preloadedModuleIds.has(targetModuleId)) {
                this.preloadedModuleIds.add(targetModuleId);
              }
            }
            // 首场景仅在 viewer 就绪后才更新 currentModuleIds
            if (this.viewers.has(targetModuleId)) {
              this.currentModuleIds.clear();
              this.currentModuleIds.add(targetModuleId);
              this.reachabilityChecker.invalidateCache();
            }
          } else {
            // 非首场景：状态机分流
            const targetInfo = this.moduleInfos.get(targetModuleId);
            const isCurrentlyDisplayed = this.currentModuleIds.has(targetModuleId);
            const targetViewerReady = this.viewers.has(targetModuleId) && targetInfo?.isLoaded === true;

            if (isCurrentlyDisplayed) {
              // 用户仍在当前显示中的地块上 —— 无需任何切换
              // (no-op，落入预加载)
            } else if (targetViewerReady) {
              // 已加载：立即同步切换显示 + dispose 旧场景
              // 注意：不取消可能存在的异目标 targetLoadTask（让其后台跑完，避免反复重传）
              this.switchToLoadedModule(targetModuleId);
              // 若存在的后台任务正好就是这个 target，说明它的工作已被本次同步切换完成 —— abort 掉以释放句柄
              if (this.targetLoadTask?.moduleId === targetModuleId) {
                this.abortTargetLoad();
              }
            } else {
              // 未加载（viewer 不在）：分三种情况处理
              const isAlreadyDownloaded = this.preloadedModuleIds.has(targetModuleId);

              if (this.targetLoadTask?.moduleId === targetModuleId) {
                // 情况 1：该目标正在加载中（targetLoadTask），等待原任务完成
              } else if (isAlreadyDownloaded) {
                // 情况 2：文件已下载完成（preloadedModuleIds 中有记录），但 viewer 被卸载过了。
                // 此时 onEnterModule → addScene 会从 fileLoaderManager 缓存秒返回，
                // 不占网络带宽，因此不需要 abort 任何已有任务、不暂停预加载。
                this.startTargetLoadLight(targetModuleId, targetModule);
              } else if (this.preloadingPromises.has(targetModuleId)) {
                // 情况 3：该地块正在预加载中 → 复用预加载下载，不 abort 重建，提升为目标加载任务
                if (this.targetLoadTask) {
                  this.abortTargetLoad();
                }
                this.promotePreloadToTarget(targetModuleId, targetModule);
              } else {
                // 情况 4：文件未下载，需要全新加载
                if (this.targetLoadTask) {
                  this.abortTargetLoad();
                }
                this.startTargetLoad(targetModuleId, targetModule);
              }
            }
          }

          // 预加载最近的模块（排除当前目标模块）
          // 核心原则：用户当前所在地块的加载优先级最高，预加载不得抢占其带宽。
          // 当 targetLoadTask 存在时意味着用户脚下的地块正在加载中，此时完全跳过预加载，
          // 把全部网络带宽留给目标地块；等目标加载完成后（targetLoadTask = null），
          // 下次 check 循环自然会恢复预加载。
          // 另外还必须等 RADC Streaming LOD 通道"持续空闲"才放行，避免：
          //   - fetchers/fetched 瞬时为 0、autoDrive 下一 tick 又补出新请求的抖动
          //   - 角色/相机轻微移动触发 lodDirty 时下一帧又重写 fetchPriority
          // 详见 isRadcSteadyIdle / isRadcStreamingActive 注释。
          if (this.enablePreloadNearest && !this.targetLoadTask && this.isRadcSteadyIdle()) {
            this.preloadNearestModules(nearestModules, targetModuleId);
          }
        } else {
          if (!this.physicsWorldManager.isCharacterAndCollidersReady()) return;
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
      this.isCheckRunning = false;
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
          if (!mesh.position.equals(targetPosition)) {
            mesh.position.copy(targetPosition);
            mesh.updateVersion();
          }
          if (isEntering) {
            mesh.opacity = 1;
          } else if (this.autoLoadEnabled) {
            mesh.opacity = 0;
          }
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
   * 检查是否有 RADC Streaming LOD chunk 正在加载中。
   *
   * 仅看 `pager.fetchers.length === 0` 是不够的 —— 这只代表"此刻并发飞行中的请求数为 0"：
   *   1. `SplatPager.autoDrive` 在 `fetcher.finally` 里把当前请求从 `fetchers` 移除后，
   *      要等到 `.then` 微任务才会重新 `driveFetchers()` 补位，期间会出现"瞬时为 0"窗口；
   *   2. 只要 `pager.fetchPriority` 中还有 chunk 没拿到对应 page，就意味着"通道还想加载"；
   *   3. 下游 `fetched / newUploads / readyUploads` 不空时，虽然不抢带宽，但仍在挤 CPU/GPU；
   *   4. `renderer.lodDirty === true` 表示下一帧就会重写 `fetchPriority`，立刻又会触发一轮 fetch。
   *
   * 任一条件满足即视为"通道忙"。
   */
  private isRadcStreamingActive(): boolean {
    const renderers = this.collectActiveSparkRenderers();
    for (const r of renderers) {
      const ra = r as unknown as {
        lodDirty?: boolean;
        pager?: {
          fetchers?: unknown[];
          fetched?: unknown[];
          newUploads?: unknown[];
          readyUploads?: unknown[];
          fetchPriority?: Array<{ splats: unknown; chunk: unknown }>;
          getSplatsChunk?: (splats: unknown, chunk: unknown) => unknown;
        };
      };
      const { pager } = ra;
      if (!pager) continue;

      // 1) 飞行中的请求
      if (pager.fetchers && pager.fetchers.length > 0) return true;
      // 2) 已下载但未上传 GPU 的解码结果
      if (pager.fetched && pager.fetched.length > 0) return true;
      // 3) 下游上传队列未排空
      if (pager.newUploads && pager.newUploads.length > 0) return true;
      if (pager.readyUploads && pager.readyUploads.length > 0) return true;
      // 4) LOD 决策待重算 —— 下一帧会重写 fetchPriority 并继续 fetch
      if (ra.lodDirty === true) return true;
      // 5) "期望列表"尚未完全满足：fetchPriority 中存在仍未拿到 page 的 chunk
      const fp = pager.fetchPriority;
      const getChunk = pager.getSplatsChunk;
      if (fp && fp.length > 0 && typeof getChunk === 'function') {
        for (const item of fp) {
          if (!item) continue;
          try {
            if (!getChunk.call(pager, item.splats, item.chunk)) {
              return true;
            }
          } catch {
            // getSplatsChunk 异常时保守视为忙
            return true;
          }
        }
      } else if (fp && fp.length > 0) {
        // 拿不到 getSplatsChunk 时，只要 fetchPriority 不空就保守视为忙
        return true;
      }
    }
    return false;
  }

  /**
   * RADC 通道是否"持续空闲足够久"（去抖判定）。
   *
   * 在 `isRadcStreamingActive()` 的瞬时判定基础上，再叠加"连续空闲 ≥ RADC_IDLE_DEBOUNCE_MS"
   * 的时间窗口，避免在 autoDrive 微任务窗口 / 帧间抖动里被误判为空闲。
   *
   * 返回 true 时才允许启动新的预加载。
   */
  private isRadcSteadyIdle(): boolean {
    const now = performance.now();
    if (this.isRadcStreamingActive()) {
      this.radcIdleSinceMs = null;
      return false;
    }
    if (this.radcIdleSinceMs === null) {
      this.radcIdleSinceMs = now;
      return false;
    }
    return now - this.radcIdleSinceMs >= this.RADC_IDLE_DEBOUNCE_MS;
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
   * 计算用户位置到模块中心的距离（内联计算，避免创建临时 Vector3）
   */
  private getDistanceToModuleCenter(position: THREE.Vector3, module: RegionModule): number {
    const { position: modulePos } = module.transform;
    const dx = position.x - modulePos[0];
    const dy = position.y - modulePos[1];
    const dz = position.z - modulePos[2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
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
          // 首场景加载时立即创建空气墙（此时 updateAirWalls 尚无 currentModuleIds）
          if (this.autoLoadEnabled && isFirstScene) {
            this.createAirWallsForCurrentScenes([moduleId]);
            this.airWallForModuleId = moduleId;
          }
          // 非首场景的空气墙由 updateAirWalls 独立管理，不在此处创建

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
          // - isFirstScene === false：强制使用第一个非 rad URL，paged=false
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
                        // 二次校验：异步加载场景下，加载完成时用户可能已离开该地块，
                        // 此时若仍执行 rebase 会把世界中心错位到一个用户不在的地块上，
                        // 触发严重的视觉漂移。仅当用户当前实际所在地块仍是本地块时才 rebase。
                        // 例外：首场景（firstModuleId === moduleId）必须 rebase，否则后续坐标系全错。
                        const userCurrentId = this.computeUserCurrentModuleId();
                        const isFirstSceneRebase = this.firstModuleId === moduleId;
                        const willBecomeCurrent = userCurrentId === moduleId;
                        if (!isFirstSceneRebase && !willBecomeCurrent) {
                          resolve();
                          return;
                        }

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
    });
  }

  /**
   * 独立的空气墙状态管理方法。
   * 每帧调用（跟随 checkRegionsWithPosition 的 300ms 节流）。
   *
   * 判断逻辑（基于用户实时位置）：
   * - 根据用户实时位置检测用户在哪个已加载的地块上
   * - 检查该地块的相邻可达地块是否都已加载完
   * - 只要有任意一个相邻可达地块未加载完 → 在用户所在地块上创建 1.5 倍空气墙
   * - 当所有相邻可达地块都已加载完 → 移除空气墙
   * - 首场景正在加载时（currentModuleIds 为空）由 onEnterModule 处理，此处跳过
   */
  private updateAirWalls(worldPosition: THREE.Vector3): void {
    if (!this.physicsWorldManager || !this.autoLoadEnabled) return;

    // 首场景正在加载中，空气墙由 onEnterModule 创建，此处不干预
    if (this.currentModuleIds.size === 0) return;

    // 根据用户实时位置，找到用户当前所在的已加载地块
    const userModuleId = this.findUserModule(worldPosition);
    if (!userModuleId) return; // 用户不在任何已加载地块内，保持现状

    const userInfo = this.moduleInfos.get(userModuleId);
    if (!userInfo) return;

    // 判断是否有相邻可达地块尚未加载完
    const needWall = this.hasUnloadedAdjacentModule(worldPosition, userModuleId, userInfo.module);

    if (needWall) {
      // 需要空气墙：幂等检查，避免重复创建
      if (this.airWallForModuleId !== userModuleId) {
        this.removeAirWalls();
        this.createAirWallsForCurrentScenes([userModuleId]);
        this.airWallForModuleId = userModuleId;
      }
    } else {
      // 所有相邻可达地块都已加载完 → 移除空气墙
      if (this.airWallIds.length > 0) {
        this.removeAirWalls();
        this.airWallForModuleId = null;
      }
    }
  }

  /**
   * 根据用户实时位置找到用户当前所在的已加载地块。
   * 优先匹配已加载完成（preloaded / isLoaded）的地块；
   * 如果用户在多个地块范围内，取距离最近的。
   */
  private findUserModule(worldPosition: THREE.Vector3): string | null {
    let bestModuleId: string | null = null;
    let bestDistance = Infinity;

    for (const [moduleId, info] of this.moduleInfos) {
      // 只考虑已加载完成的地块
      if (!this.preloadedModuleIds.has(moduleId) && !info.isLoaded) continue;

      if (this.isPositionInModule(worldPosition, info.module)) {
        const distance = this.getDistanceToModuleCenter(worldPosition, info.module);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestModuleId = moduleId;
        }
      }
    }

    return bestModuleId;
  }

  /**
   * 判断当前地块是否有相邻可达但尚未加载完成的地块
   */
  private hasUnloadedAdjacentModule(
    worldPosition: THREE.Vector3,
    currentModuleId: string,
    currentModule: RegionModule,
  ): boolean {
    const currentCenter = this.getModuleCenter(currentModule);
    const currentBounds = this.getModuleBounds(currentModule);
    // 相邻判定阈值：当前地块对角线长度的 2 倍范围内视为相邻候选
    const adjacentThreshold = Math.sqrt(currentBounds.width ** 2 + currentBounds.depth ** 2) * 2;

    // 射线检测坐标系（考虑世界偏移）—— 复用预分配向量
    const rayOrigin = this.enableWorldRebase
      ? this._tmpRayOrigin.copy(worldPosition).sub(this.worldOffset)
      : worldPosition;

    for (const [moduleId, info] of this.moduleInfos) {
      if (moduleId === currentModuleId) continue;

      // 距离过滤：只检查距离在阈值范围内的地块
      const moduleCenter = this.getModuleCenter(info.module);
      const distance = currentCenter.distanceTo(moduleCenter);
      if (distance > adjacentThreshold) continue;

      // 可达性过滤：排除被实体墙隔开的不可达地块
      const rayTarget = this.enableWorldRebase
        ? this._tmpRayTarget.copy(moduleCenter).sub(this.worldOffset)
        : moduleCenter;
      const { halfWidth, halfDepth } = this.getModuleBounds(info.module);
      const reachable = this.reachabilityChecker.isReachable(rayOrigin, rayTarget, currentModuleId, moduleId, {
        halfWidth,
        halfDepth,
      });
      if (!reachable) continue;

      // 该地块相邻且可达，检查是否已加载完成
      if (!this.preloadedModuleIds.has(moduleId) && !info.isLoaded) {
        return true; // 存在未加载完的相邻可达地块
      }
    }

    return false; // 所有相邻可达地块都已加载完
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
   * 同步切换显示到一个"已加载完成"的目标地块。
   *
   * 调用前提：
   * - viewers.has(targetModuleId) === true 且 moduleInfos.get(targetModuleId).isLoaded === true
   * - 调用方已确认 targetModuleId !== 当前显示中的 moduleId
   *
   * 行为：
   * - 立即 dispose 当前显示中的旧 viewer（释放显存），并 abortBatch 旧 module.url
   * - 更新 currentModuleIds 为 { targetModuleId }
   * - 清空可达性缓存（角色实质切换地块）
   *
   * 注意：本方法不接管 targetLoadTask —— 即便存在不同目标的后台加载任务，也让其继续跑完。
   */
  private switchToLoadedModule(targetModuleId: string): void {
    if (!this.viewers.has(targetModuleId)) {
      console.warn(`⚡ switchToLoadedModule: 目标 ${targetModuleId} viewer 不存在，跳过`);
      return;
    }

    // 卸载所有非目标地块（实际上 currentModuleIds 始终最多 1 个）
    this.currentModuleIds.forEach((moduleId) => {
      if (moduleId !== targetModuleId) {
        this.onLeaveModule(moduleId);
        const moduleUrls = this.moduleInfos.get(moduleId)?.module.url;
        if (moduleUrls && moduleUrls.length > 0) {
          fileLoaderManager.abortBatch(moduleUrls);
        }
      }
    });

    this.currentModuleIds.clear();
    this.currentModuleIds.add(targetModuleId);
    // 角色切换地块，清空可达性缓存
    this.reachabilityChecker.invalidateCache();
  }

  /**
   * 轻量版目标加载：用于文件已下载完成（preloadedModuleIds 中有记录）但 viewer 被卸载过的场景。
   *
   * 与 startTargetLoad 的区别：
   * - 不调用 pauseAllPreloads（文件已在缓存中，onEnterModule 不占网络带宽）
   * - 不 abort 已有的 targetLoadTask（若存在的话让其继续跑完）
   * - onEnterModule → addScene 会从 fileLoaderManager 缓存秒返回
   *
   * 适用场景：用户回到一个之前已加载过但后来被 onLeaveModule 卸载 viewer 的地块。
   */
  private startTargetLoadLight(moduleId: string, module: RegionModule): void {
    const task: { moduleId: string; promise: Promise<void>; aborted: boolean } = {
      moduleId,
      aborted: false,
      promise: Promise.resolve(),
    };

    task.promise = (async () => {
      try {
        await this.onEnterModule(moduleId, module);
      } catch (err) {
        if (!task.aborted) {
          console.error(`🎯 startTargetLoadLight ${moduleId} 失败:`, err);
        }
        const halfViewer = this.viewers.get(moduleId);
        if (halfViewer) {
          try {
            halfViewer.dispose();
          } catch {
            // ignore
          }
          this.viewers.delete(moduleId);
        }
        const info = this.moduleInfos.get(moduleId);
        if (info) {
          info.viewer = null;
          info.sceneId = null;
          info.isLoaded = false;
        }
        return;
      }

      if (task.aborted) {
        const halfViewer = this.viewers.get(moduleId);
        if (halfViewer) {
          try {
            halfViewer.dispose();
          } catch {
            // ignore
          }
          this.viewers.delete(moduleId);
        }
        const info = this.moduleInfos.get(moduleId);
        if (info) {
          info.viewer = null;
          info.sceneId = null;
          info.isLoaded = false;
        }
        return;
      }

      // 文件本就在 preloadedModuleIds 中，无需再次 add

      // 二次校验用户位置
      const targetNow = this.computeUserCurrentModuleId();
      if (targetNow === moduleId) {
        if (!this.currentModuleIds.has(moduleId)) {
          this.switchToLoadedModule(moduleId);
        }
      } else {
      }
    })().finally(() => {
      if (this.targetLoadTask === task) {
        this.targetLoadTask = null;
      }
    });

    // 注意：如果已有 targetLoadTask（异目标正在加载），不覆盖它——
    // 轻量加载秒完成，不需要独占 targetLoadTask 槽位来阻止预加载。
    // 但我们仍需要一个句柄让 check 循环下次能识别"该目标正在处理中"。
    // 若已有 targetLoadTask 且目标不同，将 light task 放到独立字段中追踪不太值当——
    // 鉴于 onEnterModule 在缓存命中时是近乎同步完成的，直接赋值 targetLoadTask 即可，
    // 由于上面不 abort 旧 task，旧 task 的 promise.finally 不会把 targetLoadTask 清空
    // （finally 中有 `if (this.targetLoadTask === task)` 自我校验）。
    this.targetLoadTask = task;
  }

  /**
   * 将正在进行的预加载任务"提升"为目标加载任务（复用下载，不重建）。
   *
   * 场景：用户刚好走进一个正在预加载中的地块，此时不需要 abort 预加载再重新下载，
   * 而是直接等预加载完成（文件已下载到 fileLoaderManager 缓存），再执行 onEnterModule
   * 创建 viewer（addScene 时 fileLoaderManager 会命中缓存/已完成状态，秒返回）。
   *
   * 行为：
   * - 暂停其他预加载任务（让出带宽给当前地块）
   * - 等待目标地块的预加载 promise resolve
   * - 预加载完成后走 onEnterModule → 创建 viewer → 切换显示
   * - 写入 targetLoadTask 句柄，确保后续 check 循环正确感知"正在加载中"
   */
  private promotePreloadToTarget(moduleId: string, module: RegionModule): void {
    const preloadPromise = this.preloadingPromises.get(moduleId);
    if (!preloadPromise) {
      // 防御：预加载已经在本次调用前完成了（竞态），退回普通 startTargetLoad
      this.startTargetLoad(moduleId, module);
      return;
    }

    // 从预加载簿记中移除（避免被后续 preloadNearestModules 误操作）
    this.prepareToPreloadedModuleIds.delete(moduleId);
    this.preloadingPromises.delete(moduleId);

    // 暂停其他预加载任务，让出带宽
    this.pauseAllPreloads();

    const task: { moduleId: string; promise: Promise<void>; aborted: boolean } = {
      moduleId,
      aborted: false,
      promise: Promise.resolve(),
    };

    task.promise = (async () => {
      // 第一步：等预加载下载完成（文件进入 fileLoaderManager 缓存）
      try {
        await preloadPromise;
      } catch {
        // 预加载失败（网络错误等），降级为重新发起完整加载
        if (task.aborted) return;
        console.warn(`🎯 promotePreloadToTarget: 预加载 ${moduleId} 失败，降级为重新加载`);
      }

      if (task.aborted) return;

      // 第二步：执行 onEnterModule 创建 viewer（文件已在缓存中，几乎秒返回）
      try {
        await this.onEnterModule(moduleId, module);
      } catch (err) {
        if (!task.aborted) {
          console.error(`🎯 promotePreloadToTarget ${moduleId} onEnterModule 失败:`, err);
        }
        // 半成品清理（与 startTargetLoad 一致）
        const halfViewer = this.viewers.get(moduleId);
        if (halfViewer) {
          try {
            halfViewer.dispose();
          } catch {
            // ignore
          }
          this.viewers.delete(moduleId);
        }
        const info = this.moduleInfos.get(moduleId);
        if (info) {
          info.viewer = null;
          info.sceneId = null;
          info.isLoaded = false;
        }
        return;
      }

      if (task.aborted) {
        // 被抢占：回收 viewer
        const halfViewer = this.viewers.get(moduleId);
        if (halfViewer) {
          try {
            halfViewer.dispose();
          } catch {
            // ignore
          }
          this.viewers.delete(moduleId);
        }
        const info = this.moduleInfos.get(moduleId);
        if (info) {
          info.viewer = null;
          info.sceneId = null;
          info.isLoaded = false;
        }
        return;
      }

      // 标记已加载
      if (!this.preloadedModuleIds.has(moduleId)) {
        this.preloadedModuleIds.add(moduleId);
      }

      // 二次校验用户位置，决定是否切换显示
      const targetNow = this.computeUserCurrentModuleId();
      if (targetNow === moduleId) {
        if (!this.currentModuleIds.has(moduleId)) {
          this.switchToLoadedModule(moduleId);
        }
      } else {
      }
    })().finally(() => {
      if (this.targetLoadTask === task) {
        this.targetLoadTask = null;
      }
    });

    this.targetLoadTask = task;
  }

  /**
   * 启动一个后台异步加载任务（不 await，写入 targetLoadTask）。
   *
   * 关键约束：
   * - 加载期间用户视野保留旧场景（不切换 currentModuleIds）
   * - 加载完成时根据"用户当前所在地块是否仍是 moduleId"决定是否触发 switchToLoadedModule
   * - 被抢占（aborted=true）时清理半成品 viewer 与状态，不切换显示
   * - 启动时暂停所有预加载，确保带宽完全让给目标地块
   */
  private startTargetLoad(moduleId: string, module: RegionModule): void {
    if (this.targetLoadTask) {
      console.warn(`🎯 startTargetLoad: 已有任务 ${this.targetLoadTask.moduleId} 在跑，先 abort`);
      this.abortTargetLoad();
    }

    // 该地块进入了"目标加载"通道，从预加载簿记中移除（避免被 preloadNearestModules 误取消）
    this.prepareToPreloadedModuleIds.delete(moduleId);

    // 核心原则：用户当前所在地块的加载优先级最高，预加载不得抢占其带宽。
    // 暂停所有正在进行的预加载下载，把网络带宽完全让给目标地块。
    // 预加载会在目标加载完成后（targetLoadTask = null）的下次 check 循环中自动恢复。
    this.pauseAllPreloads();

    const task: { moduleId: string; promise: Promise<void>; aborted: boolean } = {
      moduleId,
      aborted: false,
      // promise 占位，下面立即赋值
      promise: Promise.resolve(),
    };

    task.promise = (async () => {
      try {
        await this.onEnterModule(moduleId, module);
      } catch (err) {
        if (!task.aborted) {
          console.error(`🎯 startTargetLoad ${moduleId} 加载失败:`, err);
        }
        // 半成品 viewer 清理：若中途 createViewer 已成功但 addScene 未完成，需要清理
        const halfViewer = this.viewers.get(moduleId);
        if (halfViewer) {
          try {
            halfViewer.dispose();
          } catch {
            // ignore
          }
          this.viewers.delete(moduleId);
        }
        const info = this.moduleInfos.get(moduleId);
        if (info) {
          info.viewer = null;
          info.sceneId = null;
          info.isLoaded = false;
        }
        // abort 时丢弃已下载数据
        if (task.aborted) {
          const urls = module.url;
          if (urls && urls.length > 0) {
            fileLoaderManager.abortBatch(urls);
          }
        }
        return;
      }

      // 加载已 resolve（成功完成）
      if (task.aborted) {
        // 已被抢占：onEnterModule 即便完成了也要回收 viewer，避免内存泄漏
        const halfViewer = this.viewers.get(moduleId);
        if (halfViewer) {
          try {
            halfViewer.dispose();
          } catch {
            // ignore
          }
          this.viewers.delete(moduleId);
        }
        const info = this.moduleInfos.get(moduleId);
        if (info) {
          info.viewer = null;
          info.sceneId = null;
          info.isLoaded = false;
        }
        return;
      }

      // 标记为已加载（与原 isFirstModuleWithRad 逻辑一致：首场景 RAD 路径不计入预加载缓存）
      const isFirstModuleWithRad = moduleId === this.firstModuleId && this.firstModuleUsedRad;
      if (!isFirstModuleWithRad && !this.preloadedModuleIds.has(moduleId)) {
        this.preloadedModuleIds.add(moduleId);
      }

      // 二次校验：用户当前实际所在地块是否仍是这个 moduleId？
      // 若是 → 切换显示；若否 → 仅完成加载簿记，让旧场景继续显示
      const targetNow = this.computeUserCurrentModuleId();
      if (targetNow === moduleId) {
        // 仅当当前显示的不是该目标时才切（避免重复 switch）
        if (!this.currentModuleIds.has(moduleId)) {
          this.switchToLoadedModule(moduleId);
        } else {
        }
      } else {
      }
    })().finally(() => {
      // 清理任务句柄（仅当当前 task 仍是自己时；若已被新任务覆盖则不动）
      if (this.targetLoadTask === task) {
        this.targetLoadTask = null;
      }
    });

    this.targetLoadTask = task;
  }

  /**
   * 抢占式取消当前后台加载任务。
   *
   * - 调用 abortBatch 终止所有在飞 fetch
   * - 标记 task.aborted = true，让 startTargetLoad 内部的 then/catch 走清理路径
   * - 不立即清空 targetLoadTask（等 promise.finally 来清），避免与 startTargetLoad 内部的判定竞态
   *
   * 注意：本方法不重置 currentModuleIds、不动可达性缓存（角色实际位置未变）。
   */
  private abortTargetLoad(): void {
    const task = this.targetLoadTask;
    if (!task) return;

    task.aborted = true;

    const urls = this.moduleInfos.get(task.moduleId)?.module.url;
    if (urls && urls.length > 0) {
      fileLoaderManager.abortBatch(urls);
    }
  }

  /**
   * 计算用户当前实际所在地块 id（基于实时位置）。
   * 与 checkRegionsWithPosition 内的目标计算保持一致：
   * - 在多地块重叠时取距离最近的
   * - 不考虑 isLoaded 状态（用于"是否需要切显示"判定时由调用方再校验 viewers.has）
   */
  private computeUserCurrentModuleId(): string | null {
    if (!this.physicsWorldManager) return null;
    let pos = this.physicsWorldManager.getCharacterPosition();
    if (pos.x === 0 && pos.y === 0 && pos.z === 0 && this.config.startPoint) {
      pos = this.config.startPoint;
    }
    const worldPosition = this.enableWorldRebase ? pos.clone().add(this.worldOffset) : pos.clone();

    let bestId: string | null = null;
    let bestDist = Infinity;
    this.moduleInfos.forEach((info, moduleId) => {
      if (this.isPositionInModule(worldPosition, info.module)) {
        const d = this.getDistanceToModuleCenter(worldPosition, info.module);
        if (d < bestDist) {
          bestDist = d;
          bestId = moduleId;
        }
      }
    });
    return bestId;
  }

  /**
   * 暂停所有正在进行的预加载下载，为目标地块加载让出网络带宽。
   *
   * 行为：
   * - abort 所有 preloadingPromises 中正在飞行的下载
   * - 清空 preloadingPromises 与 prepareToPreloadedModuleIds
   * - 不影响已完成的预加载（preloadedModuleIds 不动）
   *
   * 恢复时机：
   * - targetLoadTask 完成后（finally 清空句柄），下次 checkRegionsWithPosition 循环中
   *   preloadNearestModules 会被正常调用，重新发起预加载
   */
  private pauseAllPreloads(): void {
    if (this.preloadingPromises.size === 0) return;

    // 收集所有正在预加载的模块 URL，批量 abort
    const urlsToAbort: string[] = [];
    this.preloadingPromises.forEach((_promise, moduleId) => {
      const urls = this.moduleInfos.get(moduleId)?.module.url ?? [];
      urlsToAbort.push(...urls.filter((u): u is string => !!u));
    });

    if (urlsToAbort.length > 0) {
      fileLoaderManager.abortBatch(urlsToAbort);
    }

    // 清空预加载状态（等目标加载完成后下次 check 循环自动重建）
    this.preloadingPromises.clear();
    this.prepareToPreloadedModuleIds.clear();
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
    // 当预加载候选因方向/距离/角度变化而改变时，不在新列表中的旧下载应被取消，
    // 让出有限的下载窗口给优先级更高的新候选。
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
          console.warn(`⚠️ 模块 ${moduleId} 没有可用于预加载的非 rad URL，跳过`);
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
