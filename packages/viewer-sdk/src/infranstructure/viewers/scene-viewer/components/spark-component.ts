/**
 * @changelog
 * | 版本   | 变更说明                                                                                          | 关联                                              |
 * | v1.0.0 | createRenderer 支持透传 SplatConfig.sparkRendererOption（SparkRenderer 全局渲染器级配置）：作基底先展开、内部计算字段（renderer/encodeLinear/maxStdDev/minAlpha/enableLod/lodSplatCount/maxPagedSplats）在后覆盖，保证 FPS 自适应与 LOD 权威性；未配置时零回归 | REQ: 20260709-splatconfig-sparkrenderer-option |
 * /@changelog
 *
 * @author fancylin
 */
import * as THREE from 'three';
import type { GsplatModifier, PackedSplats, SplatFileType, SplatMesh } from '@tencent/spark';
import { GaussianAbstractComponent, GaussianSplatConfig, LoaderStatus } from './gaussian-abstract-component';
import { GaussianComponent } from './gaussian-component';
import type { SparkRendererControl } from './gaussian-component';
import { GaussianComponentType } from '../../../../types';
import { sleep } from '../../../../utils';
import { fileLoaderManager } from '../../../managers/file-loader-manager';

// Streaming LOD 相关类型（来自 @sparkjsdev/spark）
// type PagedSplatsType = InstanceType<typeof import('@sparkjsdev/spark').PagedSplats>;
type PagedSplatsType = InstanceType<typeof import('@tencent/spark2.0').PagedSplats>;

const CHUNK_THRESHOLD = 262144; // 256KB threshold
const BYTES_PER_SPLAT = 32; // Each splat is 32 bytes

enum SplatFullFileType {
  PLY = 'ply',
  SPZ = 'spz',
  SPLAT = 'splat',
  KSPLAT = 'ksplat',
  PCSOGS = 'pcsogs',
  PCSOGSZIP = 'pcsogszip',
  RAD = 'rad',
}

// export interface SparkModule {
//   SparkRenderer: new (options: Record<string, any>) => { maxStdDev: number };
//   SplatMesh: new (options?: Record<string, any>) => SplatMesh;
//   PackedSplats: new (options?: Record<string, any>) => PackedSplats;
//   SplatFileType: {
//     SPLAT: SplatFullFileType;
//     [key: string]: any;
//   };
// }

type SparkViewerOptions = {
  fileBytes?: Uint8Array | ArrayBuffer;
  // Override file type
  fileType?: SplatFileType;
  // Use PackedSplats object as source
  packedSplats?: PackedSplats;
  // Reserve space for at least this many splats for construction
  maxSplats?: number;
  // Constructor callback to create splats
  constructSplats?: (splats: PackedSplats) => Promise<void> | void;
  // Callback for when mesh initialization is complete
  onLoad?: (mesh: SplatMesh) => Promise<void> | void;
  // Toggle controls whether SplatEdits have an effect, default true
  editable?: boolean;
  // Frame callback to update mesh. Call mesh.updateVersion() if we need to re-generate
  onFrame?: ({ mesh, time, deltaTime }: { mesh: SplatMesh; time: number; deltaTime: number }) => void;
  // Object-space and world-space splat modifiers to apply
  objectModifier?: GsplatModifier;
  worldModifier?: GsplatModifier;
};

interface LoadProgressivelyOptions {
  url: string;
  container: SplatMesh;
  headers?: Record<string, string>;
  onLoad?: (receivedBytes: number, totalBytes: number) => void;
  onProgress?: (receivedBytes: number, totalBytes: number) => void;
}
interface LoadMeshConfig {
  position?: number[];
  rotation?: number[];
  scale?: number[];
  renderOrder?: number;
  onProgress?: (receivedBytes: number, totalBytes: number, loaderStatus: LoaderStatus) => void;
  renderCallback?: () => void;
  showLoadingUI?: boolean;
  // Spark 特有配置
  sparkOptions?: any;
  sphericalHarmonicsDegree?: number;
}

/**
 * Spark 库的 Gaussian Splatting 组件实现
 * 封装 @tencent/spark 库
 */
export class SparkComponent extends GaussianAbstractComponent<SplatMesh> {
  static async getSparkSdk(type: GaussianComponentType): Promise<typeof import('@tencent/spark')> {
    if (type === GaussianComponentType.Spark) {
      return await import('@tencent/spark');
    }
    if (type === GaussianComponentType.Spark2) {
      // return (await import('@sparkjsdev/spark')) as unknown as typeof import('@tencent/spark');
      return (await import('@tencent/spark2.0')) as unknown as typeof import('@tencent/spark');
    }
    return await import('@tencent/spark');
  }

  static async createRenderer(
    globalRenderer: THREE.WebGLRenderer,
    options: {
      maxStdDev: number;
      minAlpha: number;
      type: GaussianComponentType;
      /** 是否输出线性颜色（开启后处理时须为 true，匹配 EffectComposer 的 linear 工作流；默认 false 输出 sRGB 直接上屏） */
      encodeLinear?: boolean;
      /** @deprecated 仅用于旧版 @tencent/spark 的 stochastic 模式 */
      stochastic?: boolean;
      /** 是否写入深度缓冲（新版 Spark 2.0 直接支持） */
      depthWrite?: boolean;
      /** 是否启用深度测试（新版 Spark 2.0 直接支持） */
      depthTest?: boolean;
      /** 是否透明渲染（新版 Spark 2.0 直接支持） */
      transparent?: boolean;
      enableLod?: boolean;
      lodSplatCount?: number;
      maxPagedSplats?: number;
      /**
       * **SparkRenderer（全局渲染器）** 级用户自定义配置（来自 `SplatConfig.sparkRendererOption`）。
       *
       * 作为构造 `new SparkRenderer({...})` 的**基底先展开**，随后由本函数内部计算的权威字段
       * （`renderer`/`encodeLinear`/`maxStdDev`/`minAlpha`/`enableLod`/`lodSplatCount`/`maxPagedSplats`）
       * **覆盖在后**，以保证 FPS 自适应与跨场景 LOD 逻辑不被用户配置意外破坏。
       *
       * ⚠️ 与 sparkMesh 用的 sparkOption 无关，两者去向不同（此处为渲染器级、非网格级）。
       */
      sparkRendererOption?: Record<string, any>;
    },
  ) {
    const { SparkRenderer } = await this.getSparkSdk(options.type);
    const sparkRenderer = new SparkRenderer({
      // 用户自定义 SparkRenderer 配置作基底先展开；下方内部计算字段会覆盖同名项以保持权威。
      // 未配置时展开为空对象，构造入参与现状逐字节一致（零回归）。
      ...(options.sparkRendererOption ?? {}),
      renderer: globalRenderer,
      // 线性输出：开启后处理时须为 true（匹配 EffectComposer 的 linear 中间 buffer，避免 double sRGB 编码发白）；
      // 不开后处理时为 false，SparkRenderer 直接输出 sRGB 上屏。默认 false，由 gaussianSplatting.sparkOption.encodeLinear 控制。
      encodeLinear: options.encodeLinear ?? false,
      maxStdDev: options.maxStdDev || 10,
      minAlpha: options.minAlpha || 0,
      ...(options.enableLod ? { enableLod: true } : {}),
      lodSplatCount: options.lodSplatCount ?? 500000,
      maxPagedSplats: options.maxPagedSplats ?? 4194304,
    } as any);
    // 如果需要深度遮挡（depthWrite 选项为 true），设置深度后写入 pass
    if (options.depthWrite) {
      SparkComponent.setupDepthAfterRenderPass(sparkRenderer, globalRenderer);
    }
    return sparkRenderer;
  }

  // private readonly sparkModule: SparkModule;
  private viewerOptions: SparkViewerOptions;

  /**
   * 深度后写入（Depth-After-Render Pass）策略
   *
   * 原理：
   *   Gaussian Splatting 是半透明渲染，依赖 back-to-front 排序 + alpha blending。
   *   直接在主材质上开启 depthWrite 会导致远处 splat 先写入深度，
   *   近处 splat 被错误 discard（画面模糊）。
   *
   * 做法：
   *   1. SparkRenderer 正常渲染（depthWrite=false），画质不受影响
   *   2. 渲染完成后（onAfterRender），直接操作 WebGL 状态：
   *      - gl.colorMask(false) + gl.depthMask(true) + 禁用 blend
   *      - 用当前已绑定的 shader/VAO/uniforms 重绘相同几何体（instanced）
   *      - 仅将深度值写入缓冲
   *   3. 后续 Gracia NPC（renderOrder=1）渲染时，depthTest 读取到场景深度，实现遮挡
   *
   * 注意：
   *   SparkRenderer 的 SplatGeometry 继承自 THREE.InstancedBufferGeometry，
   *   使用 QUAD_VERTICES(4顶点) + QUAD_INDICES(6索引) + instanceCount 进行 instanced rendering。
   *   因此 depth-only pass 也需要使用 drawElementsInstanced。
   */
  private static setupDepthAfterRenderPass(sparkRenderer: any, _globalRenderer: THREE.WebGLRenderer): void {
    // eslint-disable-next-line no-param-reassign
    sparkRenderer.onAfterRender = (renderer: THREE.WebGLRenderer, _scene: THREE.Scene, _camera: THREE.Camera) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const geometry = sparkRenderer.geometry as THREE.InstancedBufferGeometry;

      if (!geometry) return;

      // 获取 instanceCount（当前激活的 splat 数量）
      const { instanceCount } = geometry;
      if (!instanceCount || instanceCount <= 0) return;

      // 切换到 depth-only 模式
      // 此时 WebGL 的 shader program、VAO、uniforms 都还保持着刚才渲染 SparkRenderer 时的状态
      gl.colorMask(false, false, false, false); // 不写颜色
      gl.depthMask(true); // 写入深度
      gl.disable(gl.BLEND); // 禁用混合

      // 重绘 instanced 几何体
      // SplatGeometry 使用 index buffer (QUAD_INDICES: 6个索引) + instanced attributes
      const { index } = geometry;
      if (index) {
        // 使用 drawElementsInstanced（与 Three.js 内部渲染一致）
        gl.drawElementsInstanced(
          gl.TRIANGLES,
          index.count, // 6（quad 的 2 个三角形）
          gl.UNSIGNED_SHORT, // QUAD_INDICES 使用 Uint16Array
          0,
          instanceCount,
        );
      }

      // 恢复 WebGL 状态
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.enable(gl.BLEND);

      // 重置 Three.js 的内部状态缓存
      // Three.js 缓存了 WebGL 状态，直接操作 gl 后需要同步缓存
      const { state } = renderer as any;
      if (state) {
        state.buffers?.color?.setMask(true);
        state.buffers?.depth?.setMask(false);
      }
    };

    console.log('✅ SparkRenderer 深度后写入 pass 已设置');
  }

  private packedSplats: PackedSplats | PackedSplats[] | null = null;
  private pagedSplatsInstance: PagedSplatsType | null = null; // Streaming LOD 模式的 PagedSplats 引用
  private globalScene: any;
  private componentType: GaussianComponentType;

  /**
   * 暴露当前 SparkComponent 持有的 PagedSplats 实例。
   *
   * 仅在 Streaming LOD（rad）路径下非空；普通模式返回 null。
   * 调用方典型用例：上层策略需要识别本地块在共享 SplatPager 中"自己的 chunk"，
   * 以判定本地块是否真的全部 streaming 完毕（vs. 共享通道里其它地块的尾巴）。
   */
  getPagedSplatsInstance(): PagedSplatsType | null {
    return this.pagedSplatsInstance;
  }

  /**
   * 计算"本 SparkComponent 持有的 PagedSplats"在共享 SparkRenderer 中的视锥就绪进度。
   *
   * 仅 Streaming LOD（rad/radc + paged + Spark2）路径有效；非 paged 模式无 PagedSplats，
   * 直接返回 `{ ratio: 1, busy: false }`（视为已就绪，调用方不会卡住）。
   *
   * 输出语义（与原 strategy 内 `getTargetSplatsProgress` 完全一致）：
   *   - ratio: 本 PagedSplats 在 pager.fetchPriority 中已命中 page 的比例（0~1）。
   *   - busy:  是否处于"必须视为忙"的启动期 / 上传期兜底状态（无视 ratio，强制不就绪）。
   *
   * 兜底（任一命中即 busy = true，含义详见原策略层注释）：
   *   1) 没有任何可用 pager（启动期 LOD 还没把 pager 挂上）；
   *   2) `fetchers / fetched / newUploads / readyUploads` 含本 target 项；
   *   3) 整通道 `fetchPriority` 为空 / 不含 target 项（LOD 重算未跑过 / 未纳入期望列表）；
   *   4) `getSplatsChunk` 不可调用。
   *
   * 注：之所以放在 SparkComponent 上，是因为 ratio/busy 计算只与"本地块自己的 PagedSplats"
   * 相关；策略层的"通道级"判定（遍历多 viewer / 去抖窗口）仍由策略持有，本方法是其底层原子。
   */
  getStreamingProgress(scene: THREE.Scene): { ratio: number; busy: boolean } {
    const target = this.pagedSplatsInstance;
    // 非 paged：视为已就绪
    if (!target) return { ratio: 1, busy: false };

    const result = GaussianComponent.getSparkRenderer(scene);
    const renderers: SparkRendererControl[] = !result ? [] : Array.isArray(result) ? result : [result];

    let ratio = 0;
    let busy = false;
    let sawAnyPager = false;

    for (const r of renderers) {
      const ra = r as unknown as {
        pager?: {
          lodDirty?: boolean;
          fetchers?: Array<{ splats: unknown; chunk: unknown }>;
          fetched?: Array<{ splats: unknown; chunk: unknown }>;
          newUploads?: Array<{ splats: unknown; chunk: unknown }>;
          readyUploads?: Array<{ splats: unknown; chunk: unknown }>;
          fetchPriority?: Array<{ splats: unknown; chunk: unknown }>;
          getSplatsChunk?: (splats: unknown, chunk: unknown) => unknown;
        };
      };
      const { pager } = ra;
      if (!pager) continue;
      sawAnyPager = true;

      // 兜底 (2)(3)(4)：上传/下载队列里有 target 的元素 → 忙
      if (pager.fetchers?.some((it) => it?.splats === target)) busy = true;
      if (pager.fetched?.some((it) => it?.splats === target)) busy = true;
      if (pager.newUploads?.some((it) => it?.splats === target)) busy = true;
      if (pager.readyUploads?.some((it) => it?.splats === target)) busy = true;

      const fp = pager.fetchPriority;
      const getChunk = pager.getSplatsChunk;

      // 兜底 (5)：整通道 fp 为空 → 启动期，忙
      if (!fp || fp.length === 0) {
        busy = true;
        continue;
      }
      // 兜底 (7)：getSplatsChunk 不可用 → 保守视为忙
      if (typeof getChunk !== 'function') {
        busy = true;
        continue;
      }

      // 计算 target 自己的命中比例（视锥就绪进度）
      let need = 0;
      let have = 0;
      for (const item of fp) {
        if (item?.splats !== target) continue;
        need += 1;
        try {
          if (getChunk.call(pager, item.splats, item.chunk)) have += 1;
        } catch {
          // getSplatsChunk 异常：保守视为该项未命中
        }
      }

      // 兜底 (6)：fp 非空但无 target 项 → LOD 还没把 target 纳入期望列表，忙
      if (need <= 1) {
        busy = true;
        continue;
      }

      // 多 pager 时取最差比例（最严格，保证全部 pager 都达标才算就绪）
      const r0 = have / need;
      ratio = sawAnyPager && ratio > 0 ? Math.min(ratio, r0) : r0;
    }

    // 兜底 (1)：完全没有可用 pager → 启动期，忙
    if (!sawAnyPager) busy = true;

    return { ratio, busy };
  }

  /**
   * 单地块瞬时就绪判定。便捷封装，等价于 `getStreamingProgress(scene)` 的 `!busy && ratio >= readyRatio`。
   *
   * @param scene      所在 THREE.Scene
   * @param readyRatio 视锥就绪比例阈值，默认 1.0（与 fetchPriority 中 target 项全部命中等价）
   */
  isStreamingReady(scene: THREE.Scene, readyRatio = 1.0): boolean {
    const { ratio, busy } = this.getStreamingProgress(scene);
    if (busy) return false;
    return ratio >= readyRatio;
  }

  constructor(
    // sparkModule: SparkModule,
    viewerOptions: SparkViewerOptions = {},
    globalScene?: any,
    componentType: GaussianComponentType = GaussianComponentType.Spark,
  ) {
    super();
    // this.sparkModule = sparkModule;
    this.viewerOptions = viewerOptions;
    this.globalScene = globalScene;
    this.componentType = componentType;
  }

  /**
   * 添加场景
   * @param url 场景文件URL
   * @param config 配置参数
   * @param id 可选的唯一标识符
   * @returns Promise<string> 返回场景ID
   */
  async addScene(url: string, config?: Partial<GaussianSplatConfig>): Promise<SplatMesh | SplatMesh[]> {
    try {
      // Streaming LOD 模式：.rad/.radc + paged + Spark2
      if (this.shouldUseStreamingLod(url, config)) {
        return await this.addSceneByStreamingLod(url, config);
      }

      if (this.shouldUseLegacyMorton(config)) {
        return await this.addSceneByLegacyMorton(url, config);
      }

      // 直接加载splat大文件
      const { packedSplats, splatMesh } = await this.loadSplatMesh(
        { url },
        {
          ...config,
          onProgress: (receivedBytes: number, totalBytes?: number, loaderStatus?: LoaderStatus) => {
            const progress = receivedBytes / totalBytes!;
            config?.onProgress?.(progress, LoaderStatus.Downloading);
            if (loaderStatus === LoaderStatus.Done) {
              config?.onProgress?.(1, LoaderStatus.Done);
            }
          },
        },
      );
      this.viewer = splatMesh;
      this.packedSplats = packedSplats || null;
      this.globalScene?.add(splatMesh);
      // debugger;
      // 深度写入说明：
      // - Spark 1.0：不设置 depthWrite，避免场景模糊。Spark 1.0 的 stochastic 模式
      //   在 createRenderer 中已通过构造参数设置，无需额外干预。
      // - Spark 2.0：通过 setupDepthAfterRenderPass（在 createRenderer 中设置）实现
      //   depth-only 后写入 pass，不需要调用 enableDepthWrite。
      // 两个版本都不再调用 enableDepthWrite()。

      // 调用渲染回调
      config?.renderCallback?.();
      return this.viewer!;
    } catch (error) {
      console.error('Failed to add Spark scene:', error);
      throw error;
    }
  }

  /**
   * 重写dispose方法，清理viewer
   */
  dispose(): void {
    // 从场景中移除 viewer mesh
    if (this.viewer && this.globalScene) {
      if (Array.isArray(this.viewer)) {
        this.viewer.forEach((v) => {
          if (v) this.globalScene.remove(v);
        });
      } else {
        this.globalScene.remove(this.viewer);
      }
    }

    // 处理 viewer
    if (this.viewer) {
      if (Array.isArray(this.viewer)) {
        this.viewer.forEach((v) => v?.dispose());
      } else {
        this.viewer.dispose();
      }
      this.viewer = null;
    }

    // 处理 pagedSplats（Streaming LOD 模式）
    if (this.pagedSplatsInstance) {
      this.pagedSplatsInstance.dispose();
      this.pagedSplatsInstance = null;
    }

    // 处理 packedSplats（普通模式）
    if (this.packedSplats) {
      if (Array.isArray(this.packedSplats)) {
        this.packedSplats.forEach((ps) => ps?.dispose());
      } else {
        this.packedSplats.dispose();
      }
      this.packedSplats = null;
    }

    super.dispose();
  }

  private isSpark2Mode() {
    return this.componentType === GaussianComponentType.Spark2;
  }

  private shouldUseSpark2Native() {
    return this.isSpark2Mode();
  }

  /**
   * 判断是否走 Spark 2.0 渐进式渲染路径。
   *
   * 条件（全部满足）：
   * 1. Spark 2.0 模式
   * 2. URL 加载（非 fileBytes）
   * 3. 格式为 PLY 或 .splat（SPZ 不支持渐进式）
   * 4. 无自定义 headers（morton tiles 的 Range headers 走旧路径）
   * 5. 非 LoD 模式（LoD 构建阶段不渐进）
   * 6. progressive 未被显式关闭（undefined=自动 / true=强制）
   *
   * 判定边界：仅检查 config.sparkOptions.lod，未检查全局 viewerOptions.lod。
   * 若全局 viewerOptions 开启了 LoD，会在 loadSplatMeshSpark2Progressive 中通过
   * ...this.viewerOptions 混入 splatMeshOptions，此时以 Spark 2.0 内部行为为准
   * （LoD 优先，构建阶段不渐进）。
   *
   * @changelog
   * | 版本   | 变更说明                                          | 关联 |
   * | v1.0.0 | 新增 Spark 2.0 渐进式渲染判定方法                 | REQ: spark2-progressive TECH: spark2-progressive |
   * /@changelog
   * @author v_djlzhou
   */
  private shouldUseSpark2Progressive(
    option: { url?: string; headers?: Record<string, string> },
    config?: Partial<LoadMeshConfig>,
  ): boolean {
    if (!this.isSpark2Mode()) return false;
    if (!option.url) return false;

    const fileType = this.detectResourceHint(option.url);
    if (fileType !== SplatFullFileType.PLY && fileType !== SplatFullFileType.SPLAT && fileType !== SplatFullFileType.KSPLAT) return false;

    // morton tiles 等场景带 Range headers，走旧路径
    if (option.headers) return false;

    const sparkOptions = (config?.sparkOptions as Record<string, unknown>) ?? {};
    if (sparkOptions.lod === true) return false;
    if (sparkOptions.progressive === false) return false;

    return true;
  }

  private shouldUseLegacyMorton(config?: Partial<GaussianSplatConfig>) {
    return Boolean(config?.mortonConfig);
  }

  /**
   * 判断是否应使用 Streaming LOD 模式
   * 条件：componentType === Spark2 && url 为 .rad/.radc && (config.paged 或 viewerOptions.paged) === true
   */
  private shouldUseStreamingLod(url: string, config?: Partial<GaussianSplatConfig>): boolean {
    const normalizedUrl = (url || '').split('?')[0].toLowerCase();
    const isRad = normalizedUrl.endsWith('.rad') || normalizedUrl.endsWith('.radc');
    const isPaged = config?.paged === true || (this.viewerOptions as any)?.paged === true;
    const isSpark2 = this.componentType === GaussianComponentType.Spark2;
    return isRad && isPaged && isSpark2;
  }

  /**
   * Streaming LOD 模式加载
   * 创建 PagedSplats + SplatMesh(paged)，由 SparkRenderer 自动驱动 LOD 更新
   * 无需等待完整文件下载，进度立即报告 100%
   */
  private async addSceneByStreamingLod(url: string, config?: Partial<GaussianSplatConfig>): Promise<SplatMesh> {
    const sparkSdk = await SparkComponent.getSparkSdk(this.componentType);
    const { SplatMesh: SplatMeshClass } = sparkSdk;
    // PagedSplats 仅在 @sparkjsdev/spark 中可用
    // const { PagedSplats } = await import('@sparkjsdev/spark');
    const { PagedSplats } = await import('@tencent/spark2.0');

    // per-scene sparkOptions 优先级高于 viewerOptions（构造时全局），允许策略层按地块覆写 LOD 配置
    // 例如：region-replace-strategy 在 paged=true 时会通过 pickSparkOptionForScene 传入 LOD 字段
    const opts = { ...(this.viewerOptions as any), ...((config?.sparkOptions as any) ?? {}) };

    // 创建 PagedSplats（SparkRenderer 内部会自动分配其内置的 pager）
    const pagedSplats = new PagedSplats({
      rootUrl: url,
      requestHeader: opts.requestHeader,
      withCredentials: opts.withCredentials,
      maxSh: opts.maxSh ?? 3,
    });

    // 创建 SplatMesh（paged 模式，传入 PagedSplats 实例）
    // paged/lod 等字段来自 @sparkjsdev/spark，与 @tencent/spark 的 SplatMeshOptions 类型不完全兼容
    const splatMesh = new SplatMeshClass({
      paged: pagedSplats,
      lod: opts.lod ?? true,
      enableLod: opts.enableLod ?? true,
      lodScale: opts.lodScale,
      lodAbove: opts.lodAbove,
      behindFoveate: opts.behindFoveate ?? 0.5,
      coneFov0: opts.coneFov0 ?? 120,
      coneFov: opts.coneFov ?? 180.0,
      coneFoveate: opts.coneFoveate ?? 0.7,
      extSplats: opts.extSplats,
      onProgress: (e: ProgressEvent)=>{
        const progress = e.loaded / e.total;
        if(progress === 1){
          config?.onProgress?.(1, LoaderStatus.Done);
          return;
        }
        config?.onProgress?.(e.loaded/e.total, LoaderStatus.Processing);
      },
      onLoad: () => {
          // config?.onProgress?.(1, LoaderStatus.Done);
      },
    } as any) as unknown as SplatMesh;

    // 设置位置
    if (config?.position) {
      splatMesh.position.set(config.position[0], config.position[1], config.position[2]);
    }

    // 设置旋转
    if (config?.rotation) {
      if (config.rotation.length === 4) {
        splatMesh.quaternion.set(config.rotation[0], config.rotation[1], config.rotation[2], config.rotation[3]);
      } else if (config.rotation.length === 3) {
        splatMesh.rotation.set(
          THREE.MathUtils.degToRad(config.rotation[0]),
          THREE.MathUtils.degToRad(config.rotation[1]),
          THREE.MathUtils.degToRad(config.rotation[2]),
        );
      }
    }

    // 设置缩放
    if (config?.scale) {
      splatMesh.scale.set(config.scale[0], config.scale[1], config.scale[2]);
    }

    // 设置渲染顺序
    if (config?.renderOrder !== undefined) {
      splatMesh.renderOrder = config.renderOrder;
    }

    // 添加到场景
    this.globalScene?.add(splatMesh);

    // 存储引用
    this.viewer = splatMesh;
    this.pagedSplatsInstance = pagedSplats as unknown as PagedSplatsType;
    // Streaming LOD 立即完成，无需等待完整下载
    // config?.onProgress?.(1, LoaderStatus.Done);

    // 调用渲染回调
    config?.renderCallback?.();

    console.log(`SparkComponent: Streaming LOD 模式加载完成 ${url}`);
    return splatMesh;
  }

  private detectResourceHint(url: string): SplatFullFileType | 'unknown' {
    // if (this.viewerOptions.resourceFormatHint) {
    // return this.viewerOptions.resourceFormatHint;
    // }

    const normalizedUrl = url.split('?')[0].toLowerCase();
    if (normalizedUrl.endsWith('.rad') || normalizedUrl.endsWith('.radc')) {
      return SplatFullFileType.RAD;
    }
    if (normalizedUrl.endsWith('.spz')) {
      return SplatFullFileType.SPZ;
    }
    if (normalizedUrl.endsWith('.ply')) {
      return SplatFullFileType.PLY;
    }
    if (normalizedUrl.endsWith('.ksplat')) {
      return SplatFullFileType.KSPLAT;
    }
    if (normalizedUrl.endsWith('.splat')) {
      return SplatFullFileType.SPLAT;
    }
    if (normalizedUrl.endsWith('.sog')) {
      return SplatFullFileType.PCSOGSZIP;
    }
    return 'unknown';
  }

  private async addSceneByLegacyMorton(url: string, config?: Partial<GaussianSplatConfig>): Promise<SplatMesh[]> {
    const response = await fetch(config?.mortonConfig!);
    const mortonConfig = await response.json();

    this.viewer = [];
    this.packedSplats = [];
    const totalSize = mortonConfig?.tiles?.reduce((acc: number, tile: any) => acc + tile[2], 0) || 0;
    let currentDownloadSize = 0;

    // 如果提供了 mortonCenter，则根据距离排序 tiles
    let tiles = mortonConfig?.tiles || [];
    if (config?.mortonCenter) {
      const { x: centerX, y, z } = config.mortonCenter;
      const centerY = -y;
      const centerZ = -z;

      // 为每个 tile 计算中心点和距离
      const tilesWithDistance = tiles.map((tile: any) => {
        // tile[4] 是最小值 [minX, minY, minZ]
        // tile[5] 是最大值 [maxX, maxY, maxZ]
        const min = tile[4];
        const max = tile[5];

        // 计算 tile 的中心点
        const centerX_tile = (min[0] + max[0]) / 2;
        const centerY_tile = (min[1] + max[1]) / 2;
        const centerZ_tile = (min[2] + max[2]) / 2;

        // 计算中心点到 mortonCenter 的欧几里得距离
        const dx = centerX_tile - centerX;
        const dy = centerY_tile - centerY;
        const dz = centerZ_tile - centerZ;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        // 判断 tile 的范围是否包含 mortonCenter
        const containsCenter =
          centerX >= min[0] &&
          centerX <= max[0] &&
          centerY >= min[1] &&
          centerY <= max[1] &&
          centerZ >= min[2] &&
          centerZ <= max[2];

        return {
          tile,
          center: [centerX_tile, centerY_tile, centerZ_tile],
          minBound: tile[4],
          maxBound: tile[5],
          distance,
          containsCenter,
        };
      });

      // 两级排序：
      // 1. 包含 mortonCenter 的 tile 排在前面
      // 2. 按距离从近到远排序
      tilesWithDistance.sort((a: any, b: any) => {
        // 第一级排序：包含中心点的优先
        if (a.containsCenter && !b.containsCenter) return -1;
        if (!a.containsCenter && b.containsCenter) return 1;

        // 第二级排序：按距离从近到远
        return a.distance - b.distance;
      });

      // 提取排序后的 tiles
      tiles = tilesWithDistance.map((item: any) => item.tile);
    }
    // 并发加载 tiles，最多同时 3 个请求
    let completedCount = 0;

    const loadTile = (tile: any): Promise<void> =>
      new Promise((resolve, reject) => {
        // Create SplatMesh with explicit fileType and fileBytes
        const splatMeshConfig = {
          position: config?.position,
          rotation: config?.rotation,
          scale: config?.scale,
          showLoadingUI: config?.showLoadingUI,
        };

        this.loadSplatMesh(
          {
            url,
            headers: {
              Range: `bytes=${tile?.[1]}-${tile?.[1] + tile[2] - 1}`,
              'cache-control': 'max-age=172800',
            },
          },
          {
            ...splatMeshConfig,
            onProgress: (receivedBytes: number, totalBytes: number, loaderStatus: LoaderStatus) => {
              if (loaderStatus === LoaderStatus.Done) {
                currentDownloadSize += receivedBytes;
                config?.onProgress?.(
                  Math.round((currentDownloadSize / totalSize) * 100) / 100,
                  LoaderStatus.Downloading,
                );
                resolve();
              }
            },
          },
        )
          .then(({ packedSplats, splatMesh }) => {
            (this.viewer as SplatMesh[])?.push(splatMesh);
            (this.packedSplats as PackedSplats[])?.push(packedSplats!);
            this.globalScene?.add(splatMesh);
            completedCount++;
          })
          .catch(reject);
      });
    // 使用并发控制加载 tiles，每个任务间隔 200ms
    const loadTasks: Promise<void>[] = [];

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];

      // 创建一个包含延迟的任务
      const task = (async () => {
        // 如果不是第一个任务，先等待 200ms
        if (i > 0) {
          await sleep(200);
        }
        // 执行 loadTile
        await loadTile(tile);
      })();

      loadTasks.push(task);
    }

    // 等待所有任务（包括 loadTile 和延迟）完成
    await Promise.all(loadTasks);

    config?.onProgress?.(1, LoaderStatus.Done);
    // 调用渲染回调
    config?.renderCallback?.();
    return this.viewer as SplatMesh[];
  }
  /**
   * Spark 2.0 渐进式渲染加载。
   *
   * 将 url + progressive 传入 SplatMesh 构造函数，由 Spark 2.0 内部处理：
   * - fetch → ReadableStream → Worker decoder.push → pop_incremental
   * - 增量解码结果写入 packedSplats.packedArray
   * - 按 progressiveInterval 节流更新 numSplats + needsUpdate（触发 GPU 纹理重传）
   *
   * 与旧 loadProgressively 的区别：
   * - 旧路径：手动按 256KB 切块 → 每块 new PackedSplats → appendPackedArray（仅 Spark1 + .splat）
   * - 新路径：Spark 2.0 Worker 内部增量解码（PLY + .splat 均支持，格式自适应）
   *
   * 时序设计（fire-and-forget，对齐 Spark 1.0 loadProgressively 模式）：
   * - 不 await splatMesh.initialized，立即返回空 splatMesh
   * - addScene 将 splatMesh 加入 THREE.js 场景 → 渐进式渲染可见
   * - splatMesh.initialized 在后台 resolve 时触发 onProgress(Done)
   * - 上层 onEnterModule 的 Promise 在 onProgress(Done) 时才 resolve，
   *   确保旧模块在新模块加载完成后才卸载
   *
   * packedSplats 可用性：SplatMesh 构造函数内部已创建 packedSplats（SplatMesh.ts:356），
   * 无需等待 initialized。
   *
   * 双重 dispose 说明：返回的 packedSplats 是 splatMesh 内部持有的同一对象引用。
   * addScene 存入 this.packedSplats 后，dispose() 会先经 viewer.dispose() 再经
   * this.packedSplats.dispose() 对同一对象 dispose 两次。已验证 PackedSplats.dispose()
   * 幂等（所有字段有 null 守卫），不会崩溃。
   *
   * @changelog
   * | 版本   | 变更说明                                    | 关联 |
   * | v1.0.0 | 新增 Spark 2.0 渐进式渲染加载路径           | REQ: spark2-progressive TECH: spark2-progressive |
   * | v1.1.0 | 改为 fire-and-forget 模式，不 await initialized | REQ: spark2-progressive TECH: spark2-progressive §fix-blank-period |
   * /@changelog
   * @author v_djlzhou
   */
  private async loadSplatMeshSpark2Progressive(
    option: { url: string },
    config?: Partial<LoadMeshConfig>,
  ): Promise<{ splatMesh: SplatMesh; packedSplats?: PackedSplats }> {
    const { SplatMesh: SplatMeshClass } = await SparkComponent.getSparkSdk(this.componentType);

    const sparkOptions = (config?.sparkOptions as Record<string, unknown>) ?? {};

    // 构造 SplatMesh 选项：url + progressive 交给 Spark 2.0 内部处理
    const splatMeshOptions: Record<string, unknown> = {
      ...this.viewerOptions,
      ...sparkOptions,
      url: option.url,
      progressive: sparkOptions.progressive ?? true, // 默认开启
      // progressiveInterval 不传则 Spark 2.0 默认 100ms
      onProgress: (event: ProgressEvent) => {
        const receivedBytes = event.loaded;
        const totalBytes = event.total || 0;
        config?.onProgress?.(receivedBytes, totalBytes, LoaderStatus.Downloading);
      },
      onLoad: () => {
          config?.onProgress?.(1, 1, LoaderStatus.Done);
      },
    };

    console.log('splatMeshOptions:', splatMeshOptions)
    const splatMesh = new SplatMeshClass(splatMeshOptions) as unknown as SplatMesh;

    // 设置位置/旋转/缩放/渲染顺序（与现有 loadSplatMesh 一致）
    if (config?.position) {
      splatMesh.position.set(config.position[0], config.position[1], config.position[2]);
    }
    if (config?.rotation) {
      splatMesh.quaternion.set(config.rotation[0], config.rotation[1], config.rotation[2], config.rotation[3]);
    }
    if (config?.scale) {
      splatMesh.scale.set(config.scale[0], config.scale[1], config.scale[2]);
    }
    if (config?.renderOrder !== undefined) {
      splatMesh.renderOrder = config.renderOrder;
    }

    return {
      splatMesh,
      packedSplats: splatMesh.packedSplats,
    };
  }

  /**
   * 加载高斯泼溅文件
   * @param option 加载选项
   * @param config
   * @returns
   */
  private async loadSplatMesh(
    option: {
      url?: string;
      headers?: Record<string, string>;
      fileBytes?: Uint8Array | ArrayBuffer;
      fileType?: SplatFileType;
    },
    config?: Partial<LoadMeshConfig>,
  ): Promise<{ splatMesh: SplatMesh; packedSplats?: PackedSplats }> {
    try {
      

      const { PackedSplats, SplatMesh } = await SparkComponent.getSparkSdk(this.componentType);
      
      // ── Spark 2.0 渐进式渲染路径 ──
      if (this.shouldUseSpark2Progressive(option, config)) {
        return await this.loadSplatMeshSpark2Progressive({ url: option.url! }, config);
      }
      // 创建 SplatMesh
      // per-scene config.sparkOptions 优先级高于 viewerOptions（构造时全局），允许策略层按地块覆写
      // 例如：region-replace-strategy 在 paged=false 时会通过 pickSparkOptionForScene 显式关闭 LOD
      const splatMesh = new SplatMesh({
        ...this.viewerOptions,
        ...((config?.sparkOptions as Record<string, unknown> | undefined) ?? {}),
      });

      // 设置位置
      if (config?.position) {
        splatMesh.position.set(config.position[0], config.position[1], config.position[2]);
      }

      // 设置旋转（在默认旋转基础上）
      if (config?.rotation) {
        splatMesh.quaternion.set(config.rotation[0], config.rotation[1], config.rotation[2], config.rotation[3]);
      }

      // 设置缩放
      if (config?.scale) {
        splatMesh.scale.set(config.scale[0], config.scale[1], config.scale[2]);
      }

      // 设置渲染顺序
      if (config?.renderOrder !== undefined) {
        splatMesh.renderOrder = config.renderOrder;
      }
      // 如果传入的是url
      if (option.url) {
        const fileType = this.detectResourceHint(option.url);
        // 当使用的spark1.0才有渐进式
        if (fileType === SplatFullFileType.SPLAT && this.componentType === GaussianComponentType.Spark) {
          // console.log('loadSplatMesh渐进式', option.url,fileType);

          // 仅 splat 格式使用渐进式加载
          const loadOption: LoadProgressivelyOptions = { url: option.url, container: splatMesh };
          option.headers && (loadOption.headers = option.headers);
          this.loadProgressively({
            ...loadOption,
            onLoad: (receivedBytes: number, totalBytes: number) => {
              config?.onProgress?.(receivedBytes, totalBytes, LoaderStatus.Done);
            },
            onProgress: (receivedBytes: number, totalBytes: number) => {
              config?.onProgress?.(receivedBytes, totalBytes, LoaderStatus.Downloading);
            },
          });
        } else {
          console.log('loadSplatMesh非渐进式', option.url, fileType);

          // 非 splat 格式（如 .ply、.spz、.ksplat 等）
          // 使用 fileLoaderManager 下载完整数据（可复用预加载缓存），再用 PackedSplats 解析
          const fileData = await fileLoaderManager.load(option.url, {
            priority: 10,
            timeout: 180000,
            headers: option.headers,
            onProgress: (receivedBytes: number, totalBytes: number) => {
              config?.onProgress?.(receivedBytes, totalBytes, LoaderStatus.Downloading);
            },
          });

          if (!fileData) {
            throw new Error(`Failed to download file: ${option.url}`);
          }

          const fileName = option.url.split('/').pop()?.split('?')[0] || '';
          const packedSplats = new PackedSplats({
            fileBytes: fileData,
            fileName,
          });
          await packedSplats.initialized;
          splatMesh.packedSplats = packedSplats;
          config?.onProgress?.(1, 1, LoaderStatus.Done);
          return {
            packedSplats,
            splatMesh,
          };
        }
      } else {
        // 如果传入的是fileBytes，则直接加载
        splatMesh.packedSplats = new PackedSplats({
          fileBytes: option.fileBytes,
          fileType: option.fileType as unknown as SplatFileType,
        });
        await splatMesh.packedSplats.initialized;
      }
      return {
        splatMesh,
        packedSplats: splatMesh.packedSplats,
      };
    } catch (error) {
      throw error;
    }
  }

  private async loadProgressively(option: LoadProgressivelyOptions) {
    let receivedBytes = 0;
    let chunks: Uint8Array[] = [];
    let accumulatedBytes = 0;

    // ============ 串行执行队列 ============
    // onChunk 是同步调用的（上层未 await），多个 onChunk 会并发触发。
    // processChunk 是异步的，如果不做串行控制，多个 processChunk 会并发操作 splatMesh.packedSplats，
    // 导致 appendPackedArray 执行顺序不可控，甚至数据覆盖。
    // 使用 Promise 链确保任务严格按入队顺序依次执行。
    let processQueue: Promise<void> = Promise.resolve();
    const enqueueProcessChunk = (data: Uint8Array, container: SplatMesh): void => {
      processQueue = processQueue.then(() => this.processChunk(data, true, container));
    };

    await fileLoaderManager.load(option.url, {
      headers: option.headers,
      priority: 10,
      timeout: 180000,
      saveChunks: false, // 不需要 fileLoaderManager 保存完整数据，渐进式加载逐块处理即可
      onChunk: (chunk: Uint8Array, totalReceived: number, totalBytes: number | undefined) => {

        receivedBytes = totalReceived;
        // ⚠️ 关键：复制 chunk 数据，防止 ReadableStream 底层 buffer 被复用覆盖
        chunks.push(chunk.slice());
        accumulatedBytes += chunk.length;

        // 当累积数据超过 CHUNK_THRESHOLD 时处理
        if (accumulatedBytes > CHUNK_THRESHOLD) {
          // 合并所有 chunks
          const combinedData = new Uint8Array(accumulatedBytes);
          let offset = 0;
          for (const c of chunks) {
            combinedData.set(c, offset);
            offset += c.length;
          }

          // 计算对齐字节数（必须是 BYTES_PER_SPLAT 的倍数）
          const numSplatsAvailable = Math.floor(accumulatedBytes / BYTES_PER_SPLAT);
          const alignedBytes = numSplatsAvailable * BYTES_PER_SPLAT;

          // 处理对齐的数据 —— 放入串行队列
          const dataToProcess = combinedData.slice(0, alignedBytes);
          enqueueProcessChunk(dataToProcess, option.container);

          // 保留剩余未处理的数据
          const remainingBytes = accumulatedBytes - alignedBytes;
          if (remainingBytes > 0) {
            const remainingData = combinedData.slice(alignedBytes);
            chunks = [remainingData];
            accumulatedBytes = remainingBytes;
          } else {
            chunks = [];
            accumulatedBytes = 0;
          }

          option?.onProgress?.(receivedBytes, totalBytes || 0);
        }
      },
    });

    // 下载完成后，处理剩余数据
    if (chunks.length > 0 && accumulatedBytes > 0) {
      const remainingData = new Uint8Array(accumulatedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        remainingData.set(chunk, offset);
        offset += chunk.length;
      }

      // 确保剩余数据对齐到 BYTES_PER_SPLAT 字节
      const alignedLength = Math.floor(remainingData.length / BYTES_PER_SPLAT) * BYTES_PER_SPLAT;
      if (alignedLength > 0) {
        const alignedData = remainingData.slice(0, alignedLength);
        enqueueProcessChunk(alignedData, option.container);
      }
    }

    // 等待队列中所有 processChunk 任务执行完毕
    await processQueue;
    option?.onLoad?.(receivedBytes, receivedBytes);
  }

  private async processChunk(data: Uint8Array, isFinal: boolean, splatMesh: SplatMesh) {
    try {
      const BYTES_PER_SPLAT = 32;
      const numSplats = Math.floor(data.length / BYTES_PER_SPLAT);

      if (numSplats === 0) return;
      const { PackedSplats } = await SparkComponent.getSparkSdk(this.componentType);

      // Create new PackedSplats from chunk data
      const packedSplats = new PackedSplats({
        fileBytes: data,
        fileType: SplatFullFileType.SPLAT as unknown as SplatFileType,
      });

      // Wait for PackedSplats to initialize
      await packedSplats.initialized;

      // Add the new splats to existing SplatMesh
      if (splatMesh.packedSplats) {
        // Append new splats to existing PackedSplats
        (splatMesh.packedSplats as any).appendPackedArray?.(packedSplats.packedArray!, true);
      } else {
        // First chunk - set the PackedSplats directly
        splatMesh.packedSplats = packedSplats;
      }
    } catch (e) {
      console.error('❌ [processChunk] Error processing chunk:', e);
    }
  }
}
