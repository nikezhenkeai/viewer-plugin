/**
 * @changelog
 * | 版本   | 变更说明                                                                                          | 关联                                                              |
 * | v1.1.0 | TOD Phase 2.1：新增 scene 级高斯整体昼夜染色管理（按 scene.uuid:type 维护单例 SplatEdit(MULTIPLY)+SplatEditSdf(ALL)）—— setGaussianTint/setGaussianTintEnabled + ensureSparkRenderer/removeSparkRenderers/disposeAll 生命周期钩子；零侵入 SparkComponent，单向由 gaussian-tint-module 经 TOD 事件驱动 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 |
 * | v1.2.0 | TOD Phase 2.2：新增 renderSceneEnvMap(scene, opts)，封装 SparkRenderer.renderEnvMap 把含程序化天空的场景烘成环境贴图（spark 知识边界留在本组件，调用方不 import spark）；无 SparkRenderer 时返回 null | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * | v1.3.0 | 新增动态点光高斯加光管理：setGaussianDynamicLightsEnabled/setGaussianDynamicLights（scene 级单例 SplatEdit(ADD_RGBA)+多 SplatEditSdf(SPHERE)，按灯光实时同步颜色/强度/位置/半径，兼容 lightSchedule/lightCulling） | REQ: 20260615-lightmesh-pointlight-gaussian-dynamiclight |
 * | v1.4.0 | 修复动态点光关闭残留：对未激活灯光与全局禁用场景，额外将 SDF.opacity 置 0（不只依赖 sdf.visible），兼容 Spark 对 visible 可能不参与 SDF 求值的实现差异 | REQ: 20260616-affectgaussian-follow-lightschedules |
 * | v1.5.0 | 彻底消除残光：当动态灯光处于关闭态（含 lightSchedules 关灯）时，直接 removeSdf 并从映射移除；重新开启时再懒创建，避免 Spark 内部缓存导致的残留求值 | REQ: 20260616-affectgaussian-follow-lightschedules |
 * | v1.6.0 | 收敛动态点光边缘扩散：下调 ADD_RGBA 模式的 softEdge/sdfSmooth 默认值，减轻中高强度下的“炸开”观感，保持局部染色更贴灯体 | REQ: 20260616-affectgaussian-follow-lightschedules |
 * | v1.7.0 | ensureSparkRenderer 透传 config.sparkRendererOption（SparkRenderer 全局渲染器级配置）到 createRenderer，仅在配置存在时传入；与 sparkOption（sparkMesh 级）严格区分 | REQ: 20260709-splatconfig-sparkrenderer-option |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import { GaussianComponentClass, GaussianComponentType, SplatConfig } from '../../../../types';
import { getRotationMatrix } from '../../../../utils';
import type { SparkComponent as SparkComponentClass } from './spark-component';
// import type { SparkModule } from './spark-component';

// type SparkRendererInstance = InstanceType<SparkModule['SparkRenderer']>;
type SparkComponentType = GaussianComponentType.Spark | GaussianComponentType.Spark2;

/**
 * Spark sparkOption 中**仅适用于 LOD（Streaming LOD / rad streaming）** 路径的字段。
 *
 * 这些字段只有在 `paged=true` 加载 .rad/.radc 走 `addSceneByStreamingLod` 时才有意义；
 * 若被铺到全局 viewerOptions 中，会污染后续非 rad 场景（loadSplatMesh 路径）的加载行为，
 * 因此 `getViewerOptions` 会从全局选项中剔除它们，由策略层在 addScene 时
 * 通过 per-scene `config.sparkOptions` 按 paged 标记动态注入。
 */
export const SPARK_LOD_OPTION_KEYS = [
  'lod',
  'enableLod',
  'lodSplatCount',
  'maxPagedSplats',
  'lodScale',
  'lodAbove',
  'behindFoveate',
  'coneFov0',
  'coneFov',
  'coneFoveate',
  'maxSh',
  'paged',
] as const;

/**
 * Spark sparkOption 中**仅适用于非 LOD（普通 splat/spz/ply）** 路径的字段。
 *
 * 同理：这些字段只在 `paged=false` 走 `loadSplatMesh` 时生效，不应作为全局默认值
 * 持久化到 viewerOptions 中，需要由策略层 per-scene 注入。
 */
export const SPARK_NON_LOD_OPTION_KEYS = ['nonLod', 'extSplats'] as const;

/**
 * Spark sparkOption 中需要从全局 viewerOptions 中剔除的所有"路径专用"字段集合。
 * 等价于 SPARK_LOD_OPTION_KEYS ∪ SPARK_NON_LOD_OPTION_KEYS。
 */
export const SPARK_PATH_SPECIFIC_OPTION_KEYS: readonly string[] = [
  ...SPARK_LOD_OPTION_KEYS,
  ...SPARK_NON_LOD_OPTION_KEYS,
];

/**
 * SparkRenderer 通用接口（兼容 @tencent/spark 和 @sparkjsdev/spark）
 * 只包含 GaussianComponent 实际用到的属性
 */
interface SparkRendererLike extends THREE.Object3D {
  maxStdDev: number;
}

/**
 * SparkRenderer 控制接口（rebase / warmup 等流程使用）
 * 暴露 SparkRenderer 真实实例的核心控制属性。
 * 注意：sorting / sortDirty 是运行时私有字段，未在 d.ts 中声明，调用方需通过 cast 访问。
 */
export interface SparkRendererControl extends SparkRendererLike {
  autoUpdate: boolean;
  // 兼容新旧两套 SparkRenderer：
  // - 旧版 @tencent/spark: update({ scene, viewToWorld })
  // - 新版 @sparkjsdev/spark 2.x: update({ scene, camera })  ← 必传 camera，否则内部 getWorldPosition 爆空
  update(opts: { scene: THREE.Scene; camera?: THREE.Camera; viewToWorld?: THREE.Matrix4 }): void | Promise<void>;
  // 以下为运行时存在但未在 d.ts 公开的字段，使用方需 cast 后再访问
  // sorting?: boolean;
  // sortDirty?: boolean;
}

/**
 * scene 级高斯染色 edit 条目（TOD Phase 2.1）。
 * 一个 scene+type 对应一个全局 SplatEdit（MULTIPLY）+ SplatEditSdf（type=ALL），
 * 作为「未挂在任何 SplatMesh 之下」的 globalEdit 作用于该 SparkRenderer 渲染的所有 splat。
 */
interface GaussianTintEntry {
  /** SplatEdit 实例（extends THREE.Object3D）；通过 .visible 控制启用/禁用 */
  edit: THREE.Object3D;
  /** SplatEditSdf 实例（extends THREE.Object3D），运行时改 .color 即触发重新调色 */
  sdf: THREE.Object3D & { color: THREE.Color };
}

/** scene 级染色目标状态（与 edit 解耦，支持「先设目标、后懒创建 edit」的乱序时序） */
interface GaussianTintDesired {
  enabled: boolean;
  color: THREE.Color;
}

/** 单盏动态高斯点光目标参数（由 light 模块每帧/节流同步） */
interface GaussianDynamicLightDesiredItem {
  visible: boolean;
  color: THREE.Color;
  colorOpacity: number;
  position: THREE.Vector3;
  radius: number;
  opacity: number;
}

/** scene 级动态高斯点光目标状态（scene 下共享一份，作用到其全部 SparkRenderer 类型） */
interface GaussianDynamicLightDesired {
  enabled: boolean;
  lights: Map<string, GaussianDynamicLightDesiredItem>;
}

type GaussianDynamicLightSdf = THREE.Object3D & {
  color: THREE.Color;
  opacity: number;
  radius: number;
};

interface GaussianDynamicLightEntry {
  edit: THREE.Object3D;
  sdfs: Map<string, GaussianDynamicLightSdf>;
  addSdf: (sdf: GaussianDynamicLightSdf) => void;
  removeSdf: (sdf: GaussianDynamicLightSdf) => void;
  createSdf: (opts: { radius: number; opacity: number }) => GaussianDynamicLightSdf;
}

export class GaussianComponent {
  private static sparkRenderers = new Map<string, SparkRendererLike>();

  /** 高斯染色 edit 实体表，key 与 sparkRenderers 一致（`${scene.uuid}:${type}`） */
  private static tintEdits = new Map<string, GaussianTintEntry>();

  /** 染色目标状态表，key = scene.uuid（一个 scene 共享一份目标，作用到其下全部类型的 edit） */
  private static tintDesired = new Map<string, GaussianTintDesired>();

  /** 染色 edit 在飞创建去重（避免 async import 间隙重复构造） */
  private static tintCreating = new Set<string>();

  /** 动态点光 edit 实体表，key 与 sparkRenderers 一致（`${scene.uuid}:${type}`） */
  private static dynamicLightEdits = new Map<string, GaussianDynamicLightEntry>();

  /** 动态点光目标状态表，key = scene.uuid */
  private static dynamicLightDesired = new Map<string, GaussianDynamicLightDesired>();

  /** 动态点光 edit 在飞创建去重 */
  private static dynamicLightCreating = new Set<string>();

  // FPS 监控相关
  private static currentMaxStdDev = 5;
  private static fpsCheckInterval: number | null = null;
  private static lastFrameTime: number = performance.now();
  private static frameCount = 0;
  private static currentFPS = 0;
  private static maxRecordedFPS = 0; // 记录检测到的最高 FPS
  private static fpsMultiplier = 1; // 当前最高 FPS 是 60 的几倍

  static async create<T extends GaussianComponentType>(
    type: T,
    config: SplatConfig,
    globalScene: THREE.Scene,
    globalRenderer?: THREE.WebGLRenderer,
  ): Promise<GaussianComponentClass[T]> {
    const viewerOptions = this.getViewerOptions(config);

    switch (type) {
      case GaussianComponentType.Spark:
      case GaussianComponentType.Spark2: {
        const { SparkComponent } = await import('./spark-component');
        await this.ensureSparkRenderer(type, SparkComponent, globalScene, globalRenderer, config);
        console.log(`创建 ${type} SparkComponent`);
        return new SparkComponent(viewerOptions, globalScene, type) as GaussianComponentClass[T];
      }

      case GaussianComponentType.GaussianSplats3D: {
        const { GaussianSplats3DComponent } = await import('./gaussian-splats-3d-component');
        console.log('创建 GaussianSplats3DComponent');
        const gsComponent = new GaussianSplats3DComponent(viewerOptions, globalScene);
        await gsComponent.init();
        return gsComponent as GaussianComponentClass[T];
      }

      case GaussianComponentType.PlayCanvas: {
        const { PlayCanvasGaussianComponent } = await import('./playcanvas-gaussian-component');
        console.log('创建 PlayCanvasGaussianComponent');
        const pcComponent = new PlayCanvasGaussianComponent(viewerOptions);

        // 传入 Three.js renderer 以共享同一个 canvas 和 GL context
        await pcComponent.init(globalRenderer);

        // 绑定 Three.js 相机用于同步
        const threeCamera = config.playCanvasOption?._threeCamera;
        if (threeCamera) {
          pcComponent.setThreeCamera(threeCamera);
        }

        return pcComponent as GaussianComponentClass[T];
      }
      default:
        throw new Error(`Unknown gaussian component type: ${type}`);
    }
  }

  private static async ensureSparkRenderer(
    type: SparkComponentType,
    sparkComponent: typeof SparkComponentClass,
    globalScene: THREE.Scene,
    globalRenderer?: THREE.WebGLRenderer,
    config?: SplatConfig,
  ): Promise<void> {
    if (!globalRenderer) {
      return;
    }

    const rendererKey = `${globalScene.uuid}:${type}`;
    if (this.sparkRenderers.has(rendererKey)) {
      return;
    }

    // 从配置读取 depthWrite，默认为 false
    const depthWrite = config?.depthWrite ?? false;
    const lodSplatCount = config?.sparkOption?.lodSplatCount ?? 700000;
    const maxPagedSplats = config?.sparkOption?.maxPagedSplats ?? 2000000;
    console.log(`[SparkRenderer] lodSplatCount: ${lodSplatCount}, maxPagedSplats: ${maxPagedSplats}`);

    // 线性输出开关：开启后处理时须为 true（匹配 EffectComposer linear 工作流），由场景配置 sparkOption.encodeLinear 控制
    const encodeLinear = config?.sparkOption?.encodeLinear ?? false;

    const sparkRenderer = await sparkComponent.createRenderer(globalRenderer!, {
      maxStdDev: Math.sqrt(this.currentMaxStdDev),
      minAlpha: 5 * (1.0 / 255.0),
      type,
      depthWrite,
      encodeLinear,
      // @ts-ignore
      enableLod: true,
      lodSplatCount,
      maxPagedSplats,
      // SparkRenderer（全局渲染器）级用户自定义配置：仅在配置存在时透传，作 new SparkRenderer 的基底，
      // 由 createRenderer 内部计算字段覆盖同名项。与 sparkOption（sparkMesh 级）严格区分、去向不同。
      ...(config?.sparkRendererOption ? { sparkRendererOption: config.sparkRendererOption } : {}),
    });

    this.sparkRenderers.set(rendererKey, sparkRenderer as unknown as SparkRendererLike);
    globalScene.add(sparkRenderer as unknown as THREE.Object3D);

    // TOD Phase 2.1：若该 scene 已被开启高斯染色（gaussian-tint-module 先于场景加载 init 的乱序场景），
    // 在新 SparkRenderer 就绪后补建对应类型的染色 edit，保证「模块先开 / 场景后载」也能生效。
    if (this.tintDesired.get(globalScene.uuid)?.enabled) {
      void this.ensureTintEdit(globalScene, type);
    }

    // 动态点光高斯加光：同样支持「模块先开 / 场景后载」乱序，SparkRenderer 就绪后补建 edit。
    if (this.dynamicLightDesired.get(globalScene.uuid)?.enabled) {
      void this.ensureDynamicLightEdit(globalScene, type);
    }

    if (!this.fpsCheckInterval) {
      this.startFPSMonitoring();
    }
  }

  /**
   * 仅确保 SparkRenderer 已创建（不创建 SparkComponent）
   * 用于 Streaming LOD 模式，避免创建多余的组件和就地修改 config
   */
  static async ensureSparkRendererOnly(
    type: GaussianComponentType,
    globalScene: THREE.Scene,
    globalRenderer: THREE.WebGLRenderer,
    config?: SplatConfig,
  ): Promise<void> {
    const { SparkComponent } = await import('./spark-component');
    await this.ensureSparkRenderer(type as SparkComponentType, SparkComponent, globalScene, globalRenderer, config);
    if (!this.fpsCheckInterval) {
      this.startFPSMonitoring();
    }
  }

  /**
   * 获取指定 scene 上已创建的 SparkRenderer 控制句柄。
   * - 若不传 type，则返回该 scene 上已注册的所有 SparkRenderer。
   * - 若传 type，则返回唯一匹配项（不存在时返回 null）。
   * 用于 World Origin Rebase 等需要直接控制 SparkRenderer.autoUpdate / update / sorting 的流程。
   */
  static getSparkRenderer(
    scene: THREE.Scene,
    type?: SparkComponentType,
  ): SparkRendererControl | SparkRendererControl[] | null {
    if (type) {
      const r = this.sparkRenderers.get(`${scene.uuid}:${type}`);
      return (r as unknown as SparkRendererControl) || null;
    }
    const list: SparkRendererControl[] = [];
    const prefix = `${scene.uuid}:`;
    this.sparkRenderers.forEach((renderer, key) => {
      if (key.startsWith(prefix)) {
        list.push(renderer as unknown as SparkRendererControl);
      }
    });
    return list.length > 0 ? list : null;
  }

  // ==================== 高斯 envMap 烘焙（TOD Phase 2.2） ====================

  /**
   * 用该 scene 上的 SparkRenderer 把「含程序化天空的当前场景」烘焙成环境贴图（PMREM 预滤波）。
   *
   * spark 知识边界保留在本组件内（调用方 GaussianEnvMapModule 不直接 import spark）。
   * 取该 scene 上任一已注册的 SparkRenderer（envMap 烘焙与具体 splat type 无关）；无 SparkRenderer
   * （高斯未加载）时返回 null，由调用方跳过本次注入。
   *
   * @param scene 目标场景（= 高斯所在 globalScene）
   * @param opts.worldCenter 烘焙视点（默认场景原点）；opts.size 立方图分辨率（默认 256）；
   *        opts.hideObjects 烘焙时临时隐藏的对象（如角色，避免烤进反射）
   * @returns 烘焙得到的 THREE.Texture（可直接赋给 scene.environment）；无渲染器时 null
   */
  static async renderSceneEnvMap(
    scene: THREE.Scene,
    opts: { worldCenter?: THREE.Vector3; size?: number; hideObjects?: THREE.Object3D[] } = {},
  ): Promise<THREE.Texture | null> {
    const found = this.getSparkRenderer(scene);
    const renderer = Array.isArray(found) ? found[0] : found;
    if (!renderer) return null;

    const r = renderer as unknown as {
      renderEnvMap?: (o: {
        scene: THREE.Scene;
        worldCenter: THREE.Vector3;
        size?: number;
        hideObjects?: THREE.Object3D[];
        update?: boolean;
      }) => Promise<THREE.Texture>;
    };
    if (typeof r.renderEnvMap !== 'function') {
      console.warn('[GaussianComponent] 当前 SparkRenderer 不支持 renderEnvMap，跳过 envMap 烘焙');
      return null;
    }

    return r.renderEnvMap({
      scene,
      worldCenter: opts.worldCenter ?? new THREE.Vector3(0, 0, 0),
      size: opts.size ?? 256,
      hideObjects: opts.hideObjects ?? [],
      update: true,
    });
  }

  // ==================== 高斯整体昼夜染色（TOD Phase 2.1） ====================

  /**
   * 开启 / 关闭某个 scene 的高斯整体染色（scene 级单例 edit）。
   *
   * - `enabled=true`：为该 scene 上每个已注册的 SparkRenderer 类型懒创建染色 edit 并设为可见；
   *   若此刻高斯尚未加载（无 SparkRenderer），仅记录目标，待 `ensureSparkRenderer` 时补建。
   * - `enabled=false`：把已存在的 edit 设为不可见（不销毁，便于再次开启时零重建）。
   *
   * 设计：染色 edit 不挂在任何 SplatMesh 之下 → 被 SparkRenderer 收集为 globalEdit，
   * 以 `MULTIPLY` + `SplatEditSdfType.ALL` 作用于该 scene 渲染的全部 splat（整体调色，不叠乘）。
   */
  static setGaussianTintEnabled(scene: THREE.Scene, enabled: boolean): void {
    const desired = this.getOrCreateTintDesired(scene);
    desired.enabled = enabled;

    const prefix = `${scene.uuid}:`;
    this.sparkRenderers.forEach((_renderer, key) => {
      if (!key.startsWith(prefix)) return;
      const type = key.slice(prefix.length) as SparkComponentType;
      if (enabled) {
        void this.ensureTintEdit(scene, type);
      } else {
        const entry = this.tintEdits.get(key);
        if (entry) entry.edit.visible = false;
      }
    });
  }

  /**
   * 写入某个 scene 的高斯染色颜色（O(1) 热路径，供 TOD onTimeChanged 每次回调调用）。
   *
   * 仅更新已存在 edit 的 SDF 颜色 + 记录目标颜色（供后续懒创建的 edit 同步初值）；
   * 不触发任何 async import / 重建。颜色经 `setRGB` 写入，规避跨 three 实例的 Color 兼容问题。
   */
  static setGaussianTint(scene: THREE.Scene, color: THREE.Color): void {
    const desired = this.getOrCreateTintDesired(scene);
    desired.color.copy(color);

    const prefix = `${scene.uuid}:`;
    this.tintEdits.forEach((entry, key) => {
      if (key.startsWith(prefix)) {
        entry.sdf.color.setRGB(color.r, color.g, color.b);
      }
    });
  }

  private static getOrCreateTintDesired(scene: THREE.Scene): GaussianTintDesired {
    let desired = this.tintDesired.get(scene.uuid);
    if (!desired) {
      desired = { enabled: false, color: new THREE.Color(1, 1, 1) };
      this.tintDesired.set(scene.uuid, desired);
    }
    return desired;
  }

  /**
   * 懒创建某个 scene+type 的染色 edit（async：需按 type 路由动态 import 对应 Spark SDK，
   * 保证 `SplatEdit` 实例类与该 SparkRenderer 的 `instanceof` 校验一致）。幂等 + 并发去重。
   */
  private static async ensureTintEdit(scene: THREE.Scene, type: SparkComponentType): Promise<void> {
    const key = `${scene.uuid}:${type}`;
    const existing = this.tintEdits.get(key);
    if (existing) {
      existing.edit.visible = this.tintDesired.get(scene.uuid)?.enabled ?? false;
      return;
    }
    if (this.tintCreating.has(key)) return;
    this.tintCreating.add(key);
    try {
      const { SparkComponent } = await import('./spark-component');
      const sdk = await SparkComponent.getSparkSdk(type);
      // async 间隙可能已被并发创建或场景已卸载，二次校验
      if (this.tintEdits.has(key) || !this.sparkRenderers.has(key)) return;

      const desired = this.getOrCreateTintDesired(scene);
      const sdf = new sdk.SplatEditSdf({
        type: sdk.SplatEditSdfType.ALL,
        color: new THREE.Color(1, 1, 1),
      }) as unknown as GaussianTintEntry['sdf'];
      sdf.color.setRGB(desired.color.r, desired.color.g, desired.color.b);

      const edit = new sdk.SplatEdit({ rgbaBlendMode: sdk.SplatEditRgbaBlendMode.MULTIPLY });
      edit.name = 'TodGaussianTint';
      (edit as unknown as { addSdf(s: unknown): void }).addSdf(sdf);
      edit.visible = desired.enabled;

      scene.add(edit as unknown as THREE.Object3D);
      this.tintEdits.set(key, { edit: edit as unknown as THREE.Object3D, sdf });
    } catch (err) {
      console.warn(`[GaussianComponent] 创建高斯染色 edit 失败（${key}）：`, err);
    } finally {
      this.tintCreating.delete(key);
    }
  }

  /**
   * 移除某个 scene 的全部染色 edit（从 scene 移除 + 清表）。供场景卸载时调用。
   */
  private static removeTintEdits(scene: THREE.Scene): void {
    const prefix = `${scene.uuid}:`;
    const keysToDelete: string[] = [];
    this.tintEdits.forEach((entry, key) => {
      if (key.startsWith(prefix)) {
        scene.remove(entry.edit);
        keysToDelete.push(key);
      }
    });
    keysToDelete.forEach((key) => this.tintEdits.delete(key));
    this.tintDesired.delete(scene.uuid);
  }

  // ==================== 动态点光高斯加光（PointLight / lightMesh） ====================

  /** 开启 / 关闭某个 scene 的动态点光高斯加光。 */
  static setGaussianDynamicLightsEnabled(scene: THREE.Scene, enabled: boolean): void {
    const desired = this.getOrCreateDynamicLightDesired(scene);
    desired.enabled = enabled;

    const prefix = `${scene.uuid}:`;
    this.sparkRenderers.forEach((_renderer, key) => {
      if (!key.startsWith(prefix)) return;
      const type = key.slice(prefix.length) as SparkComponentType;
      if (enabled) {
        void this.ensureDynamicLightEdit(scene, type);
      } else {
        const entry = this.dynamicLightEdits.get(key);
        if (!entry) return;
        entry.edit.visible = false;
        entry.sdfs.forEach((sdf) => {
          sdf.visible = false;
          sdf.opacity = 0;
        });
      }
    });
  }

  /**
   * 批量同步 scene 的动态点光参数。
   *
   * `lights` 为当前帧（或节流帧）的完整快照：
   * - 已存在 id：更新位置/颜色/半径/强度
   * - 新 id：懒创建 SDF(SPHERE)
   * - 消失 id：移除对应 SDF
   */
  static setGaussianDynamicLights(
    scene: THREE.Scene,
    lights: ReadonlyArray<{
      id: string;
      visible: boolean;
      position: THREE.Vector3;
      color: THREE.Color;
      colorOpacity: number;
      radius: number;
      opacity: number;
    }>,
  ): void {
    const desired = this.getOrCreateDynamicLightDesired(scene);
    desired.lights.clear();

    lights.forEach((item) => {
      desired.lights.set(item.id, {
        visible: item.visible,
        color: item.color.clone(),
        colorOpacity: item.colorOpacity,
        position: item.position.clone(),
        radius: item.radius,
        opacity: item.opacity,
      });
    });

    const prefix = `${scene.uuid}:`;
    this.dynamicLightEdits.forEach((entry, key) => {
      if (key.startsWith(prefix)) {
        this.applyDynamicLightDesiredToEntry(scene.uuid, entry);
      }
    });
  }

  private static getOrCreateDynamicLightDesired(scene: THREE.Scene): GaussianDynamicLightDesired {
    let desired = this.dynamicLightDesired.get(scene.uuid);
    if (!desired) {
      desired = { enabled: false, lights: new Map() };
      this.dynamicLightDesired.set(scene.uuid, desired);
    }
    return desired;
  }

  private static async ensureDynamicLightEdit(scene: THREE.Scene, type: SparkComponentType): Promise<void> {
    const key = `${scene.uuid}:${type}`;
    if (this.dynamicLightEdits.has(key) || this.dynamicLightCreating.has(key)) return;
    this.dynamicLightCreating.add(key);

    try {
      const { SparkComponent } = await import('./spark-component');
      const sdk = await SparkComponent.getSparkSdk(type);
      if (this.dynamicLightEdits.has(key) || !this.sparkRenderers.has(key)) return;

      const edit = new sdk.SplatEdit({
        rgbaBlendMode: sdk.SplatEditRgbaBlendMode.ADD_RGBA,
        // 收敛体积边缘：减轻高强度时颜色向外扩散的“炸开”感。
        sdfSmooth: 0.08,
        softEdge: 0.9,
      }) as unknown as THREE.Object3D;
      edit.name = 'DynamicGaussianPointLights';

      const entry: GaussianDynamicLightEntry = {
        edit,
        sdfs: new Map<string, GaussianDynamicLightSdf>(),
        addSdf: (sdf) => {
          const target = edit as THREE.Object3D & { addSdf?: (v: unknown) => void };
          if (typeof target.addSdf === 'function') {
            target.addSdf(sdf);
          } else {
            target.add(sdf);
          }
        },
        removeSdf: (sdf) => {
          const target = edit as THREE.Object3D & { removeSdf?: (v: unknown) => void };
          if (typeof target.removeSdf === 'function') {
            target.removeSdf(sdf);
          } else {
            target.remove(sdf);
          }
        },
        createSdf: ({ radius, opacity }) =>
          new sdk.SplatEditSdf({
            type: sdk.SplatEditSdfType.SPHERE,
            color: new THREE.Color(1, 1, 1),
            radius,
            opacity,
          }) as GaussianDynamicLightSdf,
      };

      scene.add(edit);
      this.dynamicLightEdits.set(key, entry);
      this.applyDynamicLightDesiredToEntry(scene.uuid, entry);
    } catch (err) {
      console.warn(`[GaussianComponent] 创建动态点光高斯 edit 失败（${key}）：`, err);
    } finally {
      this.dynamicLightCreating.delete(key);
    }
  }

  private static applyDynamicLightDesiredToEntry(sceneUuid: string, entry: GaussianDynamicLightEntry): void {
    const desired = this.dynamicLightDesired.get(sceneUuid);
    const enabled = desired?.enabled ?? false;
    entry.edit.visible = enabled;

    // 删除已失效灯光
    const removeIds: string[] = [];
    entry.sdfs.forEach((_sdf, id) => {
      if (!desired?.lights.has(id)) removeIds.push(id);
    });
    removeIds.forEach((id) => {
      const sdf = entry.sdfs.get(id);
      if (!sdf) return;
      entry.removeSdf(sdf);
      entry.sdfs.delete(id);
    });

    if (!enabled || !desired) {
      entry.sdfs.forEach((sdf) => {
        sdf.visible = false;
        sdf.opacity = 0;
      });
      return;
    }

    desired.lights.forEach((item, id) => {
      let sdf = entry.sdfs.get(id);

      // 彻底关灯：直接从 edit 中移除 SDF，规避部分 Spark 版本对 visible/opacity 的残留求值。
      if (!item.visible) {
        if (sdf) {
          entry.removeSdf(sdf);
          entry.sdfs.delete(id);
        }
        return;
      }

      if (!sdf) {
        sdf = entry.createSdf({ radius: item.radius, opacity: item.opacity });
        entry.addSdf(sdf);
        entry.sdfs.set(id, sdf);
      }
      const colorOpacity = Math.min(Math.max(item.colorOpacity, 0), 1);
      sdf.visible = true;
      sdf.position.copy(item.position);
      sdf.color.setRGB(item.color.r * colorOpacity, item.color.g * colorOpacity, item.color.b * colorOpacity);
      sdf.radius = item.radius;
      sdf.opacity = item.opacity;
    });
  }

  /** 移除某个 scene 的全部动态点光 edit（从 scene 移除 + 清表）。 */
  private static removeDynamicLightEdits(scene: THREE.Scene): void {
    const prefix = `${scene.uuid}:`;
    const keysToDelete: string[] = [];
    this.dynamicLightEdits.forEach((entry, key) => {
      if (key.startsWith(prefix)) {
        scene.remove(entry.edit);
        keysToDelete.push(key);
      }
    });
    keysToDelete.forEach((key) => this.dynamicLightEdits.delete(key));
    this.dynamicLightDesired.delete(scene.uuid);
  }

  static getViewerOptions(config: SplatConfig) {
    let options = {};

    switch (config.gaussianComponentType) {
      case GaussianComponentType.Spark:
      case GaussianComponentType.Spark2: {
        // 仅保留 rad / 非 rad 通用字段（如 requestHeader / withCredentials / maxSh /
        // compatibilityMode / depthWrite 等），剔除 LOD 专用与非 LOD 专用字段。
        // 原因：getViewerOptions 的结果会作为 SparkComponent.viewerOptions 长期持有，
        // 若把 LOD 字段（如 lod / enableLod / lodSplatCount / maxPagedSplats / lodScale ...）
        // 铺到全局，首次加载 rad 后这些字段会成为后续所有非 rad 场景 `new SplatMesh({...viewerOptions})`
        // 的默认底色，造成跨场景污染。
        // 路径专用字段统一由 region-replace-strategy.pickSparkOptionForScene 按 paged 标记
        // 通过 per-scene `config.sparkOptions` 注入，在 addSceneByStreamingLod / loadSplatMesh 内覆写。
        const sparkOption = (config.sparkOption ?? {}) as Record<string, unknown>;
        const sharedOption: Record<string, unknown> = {};
        Object.keys(sparkOption).forEach((key) => {
          if (!SPARK_PATH_SPECIFIC_OPTION_KEYS.includes(key)) {
            sharedOption[key] = sparkOption[key];
          }
        });
        options = sharedOption;
        break;
      }

      case GaussianComponentType.GaussianSplats3D:
        options = {
          ...config.gaussianSplats3DOption,
        };
        break;

      case GaussianComponentType.PlayCanvas:
        options = {
          ...config.playCanvasOption,
        };
        break;

      default:
        throw new Error(`Unknown gaussian component type: ${config.gaussianComponentType}`);
    }

    if (config?.transform?.rotation?.length === 3) {
      config.transform.rotation = getRotationMatrix(config.transform.rotation)!;
    }

    return options;
  }

  /**
   * 启动 FPS 监控
   * 每两分钟检查一次 FPS 并调整 maxStdDev
   */
  static startFPSMonitoring() {
    // 清除之前的定时器（如果存在）
    if (this.fpsCheckInterval) {
      clearInterval(this.fpsCheckInterval);
    }

    // 启动帧率计算
    this.updateFPS();

    // 每两分钟检查一次 FPS 并调整
    this.fpsCheckInterval = window.setInterval(() => {
      this.adjustMaxStdDevBasedOnFPS();
    }, 2 * 1000); // 2秒

    console.log('FPS 监控已启动，初始 maxStdDev:', this.currentMaxStdDev);
  }

  /**
   * 停止 FPS 监控
   */
  static stopFPSMonitoring() {
    if (this.fpsCheckInterval) {
      clearInterval(this.fpsCheckInterval);
      this.fpsCheckInterval = null;
    }
  }

  /**
   * 移除指定 scene 上的所有 SparkRenderer 并释放 GPU 资源。
   * 当 RegionReplaceStrategy.dispose() 或场景销毁时调用。
   */
  static removeSparkRenderers(scene: THREE.Scene): void {
    const prefix = `${scene.uuid}:`;
    const keysToDelete: string[] = [];

    this.sparkRenderers.forEach((renderer, key) => {
      if (key.startsWith(prefix)) {
        keysToDelete.push(key);
        // 从场景中移除并 dispose
        scene.remove(renderer as unknown as THREE.Object3D);
        if (typeof (renderer as any).dispose === 'function') {
          (renderer as any).dispose();
        }
      }
    });

    keysToDelete.forEach((key) => this.sparkRenderers.delete(key));

    // TOD Phase 2.1：同步清理该 scene 的染色 edit（随 SparkRenderer 同生命周期）
    this.removeTintEdits(scene);
    // 动态点光高斯加光：同步清理该 scene 的 edit 与目标状态
    this.removeDynamicLightEdits(scene);
  }

  /**
   * 清除所有 SparkRenderer 引用（应用销毁时调用）
   */
  static disposeAll(): void {
    this.stopFPSMonitoring();
    this.sparkRenderers.forEach((renderer) => {
      if (typeof (renderer as any).dispose === 'function') {
        (renderer as any).dispose();
      }
    });
    this.sparkRenderers.clear();
    // TOD Phase 2.1：染色 edit 随 SparkRenderer 释放（edit 无独立 GPU 资源，清引用即可）
    this.tintEdits.clear();
    this.tintDesired.clear();
    this.tintCreating.clear();
    // 动态点光高斯加光：与 SparkRenderer 同生命周期
    this.dynamicLightEdits.clear();
    this.dynamicLightDesired.clear();
    this.dynamicLightCreating.clear();
  }

  /**
   * 更新 FPS 计算
   * 使用 requestAnimationFrame 持续计算当前 FPS
   */
  static updateFPS() {
    // 监控已停止时退出 rAF 循环，避免永不停止的递归
    if (!this.fpsCheckInterval) return;

    const now = performance.now();
    this.frameCount += 1;

    // 每秒更新一次 FPS
    if (now >= this.lastFrameTime + 1000) {
      this.currentFPS = Math.round((this.frameCount * 1000) / (now - this.lastFrameTime));
      this.frameCount = 0;
      this.lastFrameTime = now;

      // 更新最高 FPS 记录，并计算是 60fps 的几倍
      if (this.currentFPS > this.maxRecordedFPS) {
        this.maxRecordedFPS = this.currentFPS;
        this.fpsMultiplier = Math.max(1, Math.round(this.maxRecordedFPS / 60));
        console.log(`检测到新的最高 FPS: ${this.maxRecordedFPS}，是 60fps 的 ${this.fpsMultiplier} 倍`);
      }
    }

    // 持续监控
    requestAnimationFrame(() => this.updateFPS());
  }

  /**
   * 根据 FPS 调整 maxStdDev
   * 动态阈值 = 最高FPS - 10 * 倍数
   */
  static adjustMaxStdDevBasedOnFPS() {
    const fps = this.currentFPS;
    let newMaxStdDev = this.currentMaxStdDev;

    // 计算动态阈值：最高FPS - 5 * x（x 是 60fps 的倍数）
    const dynamicThreshold = this.maxRecordedFPS - 5 * this.fpsMultiplier;

    // console.log(
    //   `当前 FPS: ${fps}, 最高 FPS: ${this.maxRecordedFPS}, 倍数: ${this.fpsMultiplier}, 动态阈值: ${dynamicThreshold}, 当前 maxStdDev: ${this.currentMaxStdDev}`,
    // );

    // FPS 低于动态阈值且大于 0，降低质量以提升性能
    if (fps < dynamicThreshold && fps > 0) {
      newMaxStdDev = Math.max(2.5, this.currentMaxStdDev - 0.5);
      // console.log(`FPS (${fps}) 低于动态阈值 (${dynamicThreshold})，降低 maxStdDev 至 ${newMaxStdDev}`);
    }
    // FPS 高于或等于动态阈值，提升质量
    else if (fps >= dynamicThreshold && dynamicThreshold > 0) {
      newMaxStdDev = Math.min(8, this.currentMaxStdDev + 0.5);
      // console.log(`FPS (${fps}) 高于或等于动态阈值 (${dynamicThreshold})，提升 maxStdDev 至 ${newMaxStdDev}`);
    }
    // else {
    //   console.log('FPS 在正常范围或阈值无效，保持 maxStdDev 不变');
    // }

    // 如果值发生变化，更新渲染器
    if (newMaxStdDev !== this.currentMaxStdDev) {
      this.currentMaxStdDev = newMaxStdDev;
      this.sparkRenderers.forEach((sparkRenderer) => {
        sparkRenderer.maxStdDev = Math.sqrt(this.currentMaxStdDev);
      });
      // console.log(`已更新 maxStdDev 为: ${this.currentMaxStdDev}`);
    }
  }
}
