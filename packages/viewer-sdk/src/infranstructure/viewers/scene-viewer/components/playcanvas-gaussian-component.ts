/**
 * @changelog
 * | 版本   | 变更说明                              | 关联                                                       |
 * | v1.0.0 | 初始实现：PlayCanvas 高斯泼溅组件       | REQ: 20260421-playcanvas-gaussian-component TECH: §3 Layer1 |
 * /@changelog
 *
 * @author viewer-plugin
 */

import * as THREE from 'three';
import { GaussianAbstractComponent, GaussianSplatConfig, LoaderStatus } from './gaussian-abstract-component';

// 动态加载 PlayCanvas，确保按需加载
let _pc: any = null;
async function getPlayCanvas(): Promise<any> {
  if (!_pc) {
    _pc = await import('playcanvas');
  }
  return _pc;
}

/**
 * PlayCanvas 场景配置
 */
export interface PlayCanvasSceneConfig {
  /** 场景文件 URL */
  url: string;
  /** Morton 配置文件 URL */
  mortonConfig?: string;
  /** 位置 [x, y, z] */
  position?: number[];
  /** 旋转 [x, y, z] */
  rotation?: number[];
  /** 缩放 [x, y, z] */
  scale?: number[];
  /** Splat 缩放因子 */
  splatScale?: number;
  /** 进度回调 */
  onProgress?: (progress: number, status: LoaderStatus) => void;
}

/**
 * PlayCanvas Gaussian Splatting 组件
 *
 * 使用 PlayCanvas 引擎渲染高斯泼溅场景。
 * 与 Three.js 实现不同，PlayCanvas 使用独立的渲染管线，
 * 通过共享 Three.js 的 canvas + GL context 叠加渲染。
 *
 * 使用场景：
 * - 当配置 gaussianComponentType: "playcanvas" 时使用
 * - 需要 PlayCanvas 渲染器来加载高斯场景（.ply / .splat / .ksplat）
 */
export class PlayCanvasGaussianComponent extends GaussianAbstractComponent<any> {
  private options: any;
  /** PlayCanvas 应用实例 */
  private app: any = null;
  /** PlayCanvas 模块 */
  private pc: any = null;
  /** 相机实体 */
  private camera: any = null;
  /** Three.js 相机引用（用于同步） */
  private threeCamera: THREE.PerspectiveCamera | null = null;
  /** Three.js renderer 引用（用于共享 canvas） */
  private threeRenderer: THREE.WebGLRenderer | null = null;
  /** Canvas 元素（与 Three.js 共享） */
  private canvas: HTMLCanvasElement | null = null;
  /** 是否已初始化 */
  private initialized = false;
  /** 保存原始的 tick 方法引用（用于手动调用） */
  private originalTick: ((ms?: number) => void) | null = null;
  /** 已加载的场景 */
  private scenes: Map<string, any> = new Map();
  /** 当前场景 ID 计数器 */
  private sceneIdCounter = 0;
  /** 默认 Splat 缩放 */
  private readonly DEFAULT_SPLAT_SCALE = 1.0;

  constructor(options?: any) {
    super();
    this.options = options || {};
  }

  /**
   * 初始化 PlayCanvas 引擎（与 Three.js 共享同一个 canvas）
   * @param threeRenderer Three.js WebGLRenderer 实例（用于共享 canvas 和 GL context）
   */
  async init(threeRenderer?: THREE.WebGLRenderer): Promise<void> {
    if (this.initialized) {
      return;
    }

    this.pc = await getPlayCanvas();

    // 使用 Three.js 的 canvas 和 GL context
    if (threeRenderer) {
      this.threeRenderer = threeRenderer;
      this.canvas = threeRenderer.domElement;
    } else {
      // 降级：创建独立 canvas（不推荐，会导致人物遮挡问题）
      console.warn('[PlayCanvasGaussianComponent] 未提供 Three.js renderer，创建独立 canvas');
      this.canvas = document.createElement('canvas');
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    }

    // 创建 PlayCanvas 应用（共享 GL context）
    await this.createPlayCanvasApp();

    // 设置相机和灯光
    this.setupCamera();
    this.setupLights();

    this.initialized = true;

    console.log('[PlayCanvasGaussianComponent] 初始化完成（共享 canvas 模式）');
  }

  /**
   * 设置 Three.js 相机引用（用于每帧自动同步）
   * @param camera Three.js 透视相机
   */
  setThreeCamera(camera: THREE.PerspectiveCamera): void {
    this.threeCamera = camera;
    console.log('[PlayCanvasGaussianComponent] Three.js 相机已绑定，将每帧同步');
  }

  /**
   * 将 Three.js 相机的位置和朝向同步到 PlayCanvas 相机
   * 每帧在 renderFrame() 之前调用
   *
   * 注意：
   * - Three.js 和 PlayCanvas 都是右手坐标系 Y-up，相机默认朝 -Z
   * - 使用 quaternion 同步，避免欧拉角 order 不一致导致的旋转错误
   *   （Three.js 默认 order='XYZ'，而 PlayCanvas setEulerAngles 使用 'ZYX'）
   */
  private syncCameraFromThree(): void {
    if (!this.threeCamera || !this.camera) {
      return;
    }

    // 确保 Three.js 相机的世界矩阵是最新的
    this.threeCamera.updateMatrixWorld(true);

    // 从 Three.js world matrix 提取世界位置和 quaternion
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    const worldScale = new THREE.Vector3();
    this.threeCamera.matrixWorld.decompose(worldPos, worldQuat, worldScale);

    // 同步位置（世界坐标）
    this.camera.setPosition(worldPos.x, worldPos.y, worldPos.z);

    // 同步旋转（使用 quaternion，避免欧拉角 order 问题）
    this.camera.setRotation(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w);

    // 同步 FOV 和近远裁剪面
    if (this.camera.camera) {
      this.camera.camera.fov = this.threeCamera.fov;
      this.camera.camera.nearClip = this.threeCamera.near;
      this.camera.camera.farClip = this.threeCamera.far;
      // 同步宽高比（PlayCanvas 默认走 canvas 比例，这里兜底）
      this.camera.camera.aspectRatio = this.threeCamera.aspect;
      this.camera.camera.aspectRatioMode = 0; // AUTO=1, MANUAL=0
    }
  }

  /**
   * 创建 PlayCanvas 应用（与 Three.js 共享 WebGL context）
   */
  private async createPlayCanvasApp(): Promise<void> {
    const { pc } = this;
    if (!this.canvas) {
      throw new Error('[PlayCanvasGaussianComponent] Canvas 未创建');
    }

    // 从 Three.js renderer 获取已有的 WebGL2 context
    const gl = this.threeRenderer
      ? (this.threeRenderer.getContext() as WebGL2RenderingContext)
      : this.canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, stencil: true });

    if (!gl) {
      throw new Error('[PlayCanvasGaussianComponent] 无法获取 WebGL2 context');
    }

    // 创建 PlayCanvas GraphicsDevice，传入已有的 GL context
    // ⚠️ 关键：不设置 alpha/antialias/depth/stencil，这些参数仅在 PlayCanvas 自己创建 context 时生效
    //         我们复用 Three.js 的 context，这些已经被 Three.js 决定好了
    const device = new pc.WebglGraphicsDevice(this.canvas, {
      gl,
      // 与 Three.js renderer 的 alpha: true 保持一致，确保 blend 正确
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true, // 关键：让 Three.js 后续渲染不会清掉 PlayCanvas 的结果
      depth: true,
      stencil: true,
    });

    // 创建 AppBase 并用自定义 device 初始化
    this.app = new pc.AppBase(this.canvas);

    const appOptions = new pc.AppOptions();
    appOptions.graphicsDevice = device;

    // 注册必要的组件系统
    appOptions.componentSystems = [
      pc.CameraComponentSystem,
      pc.LightComponentSystem,
      pc.RenderComponentSystem,
      pc.GSplatComponentSystem,
    ].filter(Boolean);

    // 注册资源处理器
    appOptions.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler, pc.GSplatHandler].filter(Boolean);

    this.app.init(appOptions);

    // ─────────────────────────────────────────────────────────────
    // 策略：PlayCanvas 不自主驱动渲染循环（符合"不调用 app.start()"的语义）
    //
    // 但 PlayCanvas 内部有大量状态必须通过 start() 中的 systems.fire 初始化，
    // 否则 ForwardRenderer / Layer / GSplat 组件无法正常工作。
    //
    // 做法：
    //   1) 先拦截 tick：把 app.tick 替换为空函数，防止 start() 里启动 rAF 循环
    //   2) 再调用 start()：完成组件系统 initialize/postInitialize
    //   3) 最后保存一个"真正的 tick"（绕过空函数拦截），供外部手动触发
    //
    // 这样既等效"不让 PlayCanvas 自主驱动渲染"，又保证了内部状态完整初始化。
    // ─────────────────────────────────────────────────────────────

    // 1) 保存原始 tick 引用（必须在 start 之前，因为 start 会调用 tick 启动 rAF）
    this.originalTick = this.app.tick.bind(this.app);

    // 2) 先拦截 tick，让 start() 内部的 rAF 调度变成 no-op
    this.app.tick = () => {
      // 空：阻止 PlayCanvas 自主 rAF 循环
    };

    // 3) 关闭 autoRender，避免 start() 触发首帧渲染产生 clear
    this.app.autoRender = false;

    // 4) 调用 start()：完成组件系统 initialize/postInitialize（必须！）
    //    此时 tick 已被拦截，start() 内部的 rAF 循环不会真正运行
    try {
      this.app.start();
    } catch (err) {
      console.warn('[PlayCanvasGaussianComponent] app.start() 异常（已捕获）:', err);
    }

    // 5) 再次确保 tick 是空函数（start 可能重置了）
    this.app.tick = () => {};

    console.log('[PlayCanvasGaussianComponent] PlayCanvas 应用已创建（共享 GL context，外部驱动模式）');
  }

  /**
   * 设置相机
   *
   * ⚠️ 关键：PlayCanvas 相机的 clearColorBuffer 和 clearDepthBuffer 都必须为 false，
   *    因为按照整体策略，clear 操作由 Three.js 统一控制（autoClear = true + clearDepth）。
   *    如果 PlayCanvas 也 clear，会清掉 Three.js 的渲染结果（或者反过来）。
   */
  private setupCamera(): void {
    const { pc } = this;
    const cameraEntity = new pc.Entity('camera');
    const cameraOpts = this.options.camera || {};

    cameraEntity.addComponent('camera', {
      fov: cameraOpts.fov ?? 60,
      nearClip: cameraOpts.near ?? 0.1,
      farClip: cameraOpts.far ?? 1000,
      // 明确关闭 PlayCanvas 相机的 clear，交由 Three.js 控制
      clearColorBuffer: false,
      clearDepthBuffer: false,
      clearStencilBuffer: false,
      // clearColor 仅作为占位，实际不会被使用（clearColorBuffer=false）
      clearColor: new pc.Color(0, 0, 0, 0),
    });

    this.app.root.addChild(cameraEntity);
    this.camera = cameraEntity;

    // ⚠️ 关键修复：确保 camera 被登记到 scene.layers 的每个 layer.cameras 数组
    //
    //   PlayCanvas 的 CameraComponent.onEnable() 会自动调用 addCameraToLayers()，
    //   前提是 entity 在 onEnable 时就已 enabled。但当我们按"先 addComponent('camera')
    //   再 addChild"的顺序操作，onEnable 触发时机可能早于 entity 真正进入可用层次，
    //   导致 layer.cameras 为空 → renderComposition 不会为这些 layer 创建 renderAction
    //   → 渲染器完全跳过这些 layer → gsplat 的 meshInstance 永远不会进入 cull →
    //   mi.visibleThisFrame 永远为 false，即便资源和 layer 挂载都正确。
    //
    //   这里强制走一遍 addCameraToLayers，等价于"重新应用一次 layers 属性"。
    try {
      const cam = cameraEntity.camera;
      if (cam && typeof cam.addCameraToLayers === 'function') {
        cam.addCameraToLayers();
      }
    } catch (err) {
      console.warn('[PlayCanvasGaussianComponent] setupCamera 诊断失败:', err);
    }
  }

  /**
   * 设置灯光
   */
  private setupLights(): void {
    const { pc } = this;

    // 方向光
    const light = new pc.Entity('directionalLight');
    light.addComponent('light', {
      type: 'directional',
      color: new pc.Color(1, 1, 1),
      intensity: 1,
    });
    light.setEulerAngles(45, 30, 0);
    this.app.root.addChild(light);

    // 环境光
    const ambientLight = new pc.Entity('ambientLight');
    ambientLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.3, 0.3, 0.3),
      intensity: 0.5,
    });
    this.app.root.addChild(ambientLight);
  }

  /**
   * 添加高斯场景
   * @param url 场景文件 URL
   * @param config 配置参数
   * @param id 可选的场景 ID
   * @returns 场景 ID
   */
  async addScene(url: string, config?: Partial<GaussianSplatConfig>, id?: string): Promise<string> {
    if (!this.initialized) {
      throw new Error('[PlayCanvasGaussianComponent] 未初始化，请先调用 init()');
    }

    // eslint-disable-next-line no-plusplus
    const sceneId = id || `playcanvas-scene-${this.sceneIdCounter++}`;

    try {
      const { pc } = this;
      const splatScale = this.options.splatScale ?? this.DEFAULT_SPLAT_SCALE;

      // 创建场景实体
      const sceneEntity = new pc.Entity(`gs-scene-${sceneId}`);

      // 设置位置和缩放（缩放 4 倍与 viewer-sdk 保持一致）
      if (config?.position) {
        sceneEntity.setLocalPosition(config.position[0], config.position[1], config.position[2]);
      } else {
        sceneEntity.setLocalPosition(0, 0, 0);
      }

      if (config?.scale) {
        sceneEntity.setLocalScale(
          config.scale[0] * splatScale,
          config.scale[1] * splatScale,
          config.scale[2] * splatScale,
        );
      } else {
        sceneEntity.setLocalScale(splatScale, splatScale, splatScale);
      }

      // 旋转：兼容两种输入格式（由上游 region-replace-strategy 决定走哪条分支）：
      //   - 3 元素 [x, y, z]：欧拉角（度），来自 config.transform.rotation
      //   - 4 元素 [x, y, z, w]：四元数，来自 module.gsInfo.rotation（enableWorldRebase 分支）
      // 注意：不再叠加硬编码的 180°/0° 翻转；场景的坐标系校正应完全由外部 config 控制，
      //      与 spark 路径保持语义一致，避免两条管线视角不一致。
      if (config?.rotation) {
        const r = config.rotation;
        if (r.length >= 4) {
          // quaternion [x, y, z, w]
          sceneEntity.setLocalRotation(r[0], r[1], r[2], r[3]);
        } else {
          // euler (degrees) [x, y, z]
          sceneEntity.setLocalEulerAngles(r[0], r[1] ?? 0, r[2] ?? 0);
        }
      } else {
        sceneEntity.setLocalEulerAngles(0, 0, 0);
      }

      // 使用 PlayCanvas 原生 GSplat 组件加载
      await this.loadWithNativeGsplat(url, sceneEntity, config);

      this.app.root.addChild(sceneEntity);
      this.scenes.set(sceneId, sceneEntity);

      // 进度回调 - 加载完成
      config?.onProgress?.(1, LoaderStatus.Done);
      config?.renderCallback?.();

      console.log(`[PlayCanvasGaussianComponent] 场景已加载: ${sceneId}`);
      return sceneId;
    } catch (error) {
      console.error(`[PlayCanvasGaussianComponent] 场景加载失败: ${sceneId}`, error);
      throw error;
    }
  }

  /**
   * 使用 PlayCanvas 原生 gsplat 组件加载
   * 支持静态文件格式（.ply, .splat, .ksplat）
   */
  private async loadWithNativeGsplat(url: string, entity: any, config?: Partial<GaussianSplatConfig>): Promise<void> {
    const { pc } = this;

    // 通知进度：下载中
    config?.onProgress?.(0, LoaderStatus.Downloading);

    // ---------------------------------------------------------------
    // 按文件格式分流加载：
    //   - .ply / .sog / .meta.json / .lod-meta.json → PlayCanvas 原生 gsplat asset 直接吃
    //   - .splat（antimatter15 二进制）           → 原生 gsplat handler 不认识，
    //                                                运行时转成 PLY，再以 Blob URL 方式喂给 asset
    // 说明：
    //   · 之前这里把 url 参数丢了、硬编码了一个调试 URL，顺手修掉
    //   · 不直接用 pc.GSplatData / pc.GSplatResource，因为它们在官方 d.ts 里标注 @ignore，
    //     非公开 API，后续升级有断裂风险；走"转 PLY"这条路保证只依赖稳定的 asset 管线
    // ---------------------------------------------------------------
    const loadUrl = await this.resolveGsplatAssetUrl(url, config);

    // 使用 PlayCanvas 资源系统加载（.ply / .sog / .meta.json / blob-PLY）
    // 注意：asset name 用稳定字符串，不要把 url 拼进去导致重复
    const asset = new pc.Asset(`gsplat-${this.sceneIdCounter}-${Date.now()}`, 'gsplat', {
      url: loadUrl,
      filename: this.getGsplatAssetFilename(url),
    });
    this.app.assets.add(asset);

    // 创建子实体承载 gsplat
    const staticSplatEntity = new pc.Entity(`gsplat-static-${this.sceneIdCounter}`);
    entity.addChild(staticSplatEntity);

    return new Promise<void>((resolve, reject) => {
      // 先注册事件监听，再触发加载
      asset.once('load', (loadedAsset: any) => {
        try {
          // 关键：asset 加载完成后再添加 gsplat 组件，直接传 asset 实例
          // 这样 gsplat 组件初始化时就能拿到完整资源，而不是先给 null 再赋值 id
          if (!staticSplatEntity.gsplat) {
            staticSplatEntity.addComponent('gsplat', {
              asset: loadedAsset,
            });
          } else {
            // 如果组件已存在（防御性代码）
            staticSplatEntity.gsplat.asset = loadedAsset;
          }
          config?.onProgress?.(1, LoaderStatus.Done);
          resolve();
        } catch (err) {
          console.error('[PlayCanvasGaussianComponent] 添加 gsplat 组件失败:', err);
          reject(err);
        }
      });

      asset.once('error', (err: any) => {
        console.error('[PlayCanvasGaussianComponent] 原生 gsplat 加载失败:', err, 'url:', url);
        reject(err);
      });

      // 进度报告
      asset.on('progress', (received: number, total: number) => {
        if (total > 0) {
          config?.onProgress?.(received / total, LoaderStatus.Downloading);
        }
      });

      // 触发加载
      this.app.assets.load(asset);
    });
  }

  /**
   * 从 URL 中提取"裸文件名"（去掉 query/hash），供 pc.Asset 识别扩展名。
   *
   * 之所以要显式传 filename：当我们把 .splat 转成 PLY 再塞给 Blob URL 时，
   * Blob URL 形如 `blob:http://xxx/uuid`，完全没有扩展名，
   * PlayCanvas 原生 gsplat handler 是按扩展名分流解析器的，
   * 必须通过 asset 的 file.filename 强制告诉它"按 .ply 解析"。
   */
  private getGsplatAssetFilename(originalUrl: string): string {
    const lower = originalUrl.toLowerCase().split('?')[0].split('#')[0];
    // .splat 在 loader 侧已经转成了 PLY，所以这里统一对外声称 .ply
    if (lower.endsWith('.splat')) return 'converted.ply';
    // 其余保持原始后缀（取 url 末尾一段即可）
    const tail = lower.split('/').pop() || 'scene.ply';
    return tail;
  }

  /**
   * 判断 URL 指向的是不是 antimatter15 `.splat` 二进制格式。
   */
  private isSplatBinaryUrl(url: string): boolean {
    return url.toLowerCase().split('?')[0].split('#')[0].endsWith('.splat');
  }

  /**
   * 解析最终喂给 PlayCanvas `gsplat` asset 的 URL。
   *
   * - `.ply` / `.sog` / `.meta.json` / `.lod-meta.json`：PlayCanvas 原生支持，原样返回。
   * - `.splat`：PlayCanvas 2.x 的 gsplat handler 不支持该格式，
   *   这里先下载 ArrayBuffer，在浏览器里转成等价的 PLY 二进制，
   *   再用 `URL.createObjectURL` 包成 blob URL 返回——
   *   对上层完全透明，而且不依赖 PlayCanvas 未公开的内部类。
   */
  private async resolveGsplatAssetUrl(url: string, config?: Partial<GaussianSplatConfig>): Promise<string> {
    if (!this.isSplatBinaryUrl(url)) {
      return url;
    }
    // ---- 拉 .splat 二进制 ----
    const resp = await fetch(url, { credentials: 'omit' });
    if (!resp.ok) {
      throw new Error(`[PlayCanvasGaussianComponent] 下载 .splat 失败: ${resp.status} ${url}`);
    }
    // 进度简报：下载完成，进入转换阶段
    config?.onProgress?.(0.5, LoaderStatus.Downloading);

    const splatBuffer = await resp.arrayBuffer();

    // ---- .splat → PLY 二进制（binary_little_endian 1.0）----
    const plyBuffer = this.convertSplatToPly(splatBuffer);

    // ---- 包成 Blob URL，让 PlayCanvas 走 PLY 分支 ----
    const blob = new Blob([plyBuffer], { type: 'application/octet-stream' });
    return URL.createObjectURL(blob);
  }

  /**
   * 将 antimatter15 `.splat` 二进制格式转换为 PlayCanvas gsplat 能识别的 PLY 二进制。
   *
   * .splat 格式（每个 splat 固定 32 字节）：
   *   offset  0..11  position(xyz)     3 × float32
   *   offset 12..23  scale(xyz)        3 × float32（已经是 exp 之后的真实 scale）
   *   offset 24..27  color(rgba)       4 × uint8（0..255，线性颜色）
   *   offset 28..31  rotation(wxyz)    4 × uint8（以 128 为中心偏移的量化四元数，(v-128)/128）
   *
   * PLY (3DGS 约定，binary_little_endian 1.0) 每个 splat 字段：
   *   x y z              float32
   *   f_dc_0/1/2         float32（颜色的 SH DC 项，转换：(c/255 - 0.5) / 0.28209479177387814）
   *   opacity            float32（sigmoid 反变换：logit(a/255)）
   *   scale_0/1/2        float32（log(真实scale)）
   *   rot_0/1/2/3        float32（wxyz，归一化四元数）
   *
   * 参考：https://github.com/antimatter15/splat 的 splat2ply.py
   */
  private convertSplatToPly(splatBuffer: ArrayBuffer): ArrayBuffer {
    const SPLAT_STRIDE = 32;
    const count = Math.floor(splatBuffer.byteLength / SPLAT_STRIDE);

    // PLY 每行 float 字段数：3(pos) + 3(f_dc) + 1(opacity) + 3(scale) + 4(rot) = 14
    const FLOATS_PER_VERTEX = 14;
    const PLY_VERTEX_BYTES = FLOATS_PER_VERTEX * 4;

    // header 文本（不含 SH 高阶项，够 PlayCanvas GSplatData 直接用）
    const header =
      'ply\n' +
      'format binary_little_endian 1.0\n' +
      `element vertex ${count}\n` +
      'property float x\n' +
      'property float y\n' +
      'property float z\n' +
      'property float f_dc_0\n' +
      'property float f_dc_1\n' +
      'property float f_dc_2\n' +
      'property float opacity\n' +
      'property float scale_0\n' +
      'property float scale_1\n' +
      'property float scale_2\n' +
      'property float rot_0\n' +
      'property float rot_1\n' +
      'property float rot_2\n' +
      'property float rot_3\n' +
      'end_header\n';
    const headerBytes = new TextEncoder().encode(header);

    const out = new ArrayBuffer(headerBytes.byteLength + count * PLY_VERTEX_BYTES);
    new Uint8Array(out).set(headerBytes, 0);

    const src = new DataView(splatBuffer);
    const dst = new DataView(out, headerBytes.byteLength);
    const SH_C0 = 0.28209479177387814;

    for (let i = 0; i < count; i++) {
      const sOff = i * SPLAT_STRIDE;
      const dOff = i * PLY_VERTEX_BYTES;

      // position
      const px = src.getFloat32(sOff + 0, true);
      const py = src.getFloat32(sOff + 4, true);
      const pz = src.getFloat32(sOff + 8, true);

      // scale (already exp'd) → log for PLY
      const sx = src.getFloat32(sOff + 12, true);
      const sy = src.getFloat32(sOff + 16, true);
      const sz = src.getFloat32(sOff + 20, true);

      // color (uint8 0..255) → f_dc (SH DC basis) + opacity (logit)
      const cr = src.getUint8(sOff + 24);
      const cg = src.getUint8(sOff + 25);
      const cb = src.getUint8(sOff + 26);
      const ca = src.getUint8(sOff + 27);

      // rotation (uint8, (v-128)/128), normalize just in case
      const r0 = (src.getUint8(sOff + 28) - 128) / 128;
      const r1 = (src.getUint8(sOff + 29) - 128) / 128;
      const r2 = (src.getUint8(sOff + 30) - 128) / 128;
      const r3 = (src.getUint8(sOff + 31) - 128) / 128;
      const rLen = Math.hypot(r0, r1, r2, r3) || 1;

      // opacity: splat 里是 0..255 的 sigmoid 之后的 alpha；PLY 存 pre-sigmoid logit
      // 夹紧到 (eps, 1-eps) 防止 log(0)
      const alpha = Math.min(Math.max(ca / 255, 1e-6), 1 - 1e-6);
      const opacityLogit = Math.log(alpha / (1 - alpha));

      // f_dc = (color_linear - 0.5) / SH_C0
      // 注：antimatter15 的 .splat 里 color 是"已经渲染到的 sRGB/linear 0..255"，
      //     这里沿用社区通用反算式，视觉上与原始 3DGS PLY 对齐
      const dc0 = (cr / 255 - 0.5) / SH_C0;
      const dc1 = (cg / 255 - 0.5) / SH_C0;
      const dc2 = (cb / 255 - 0.5) / SH_C0;

      dst.setFloat32(dOff + 0, px, true);
      dst.setFloat32(dOff + 4, py, true);
      dst.setFloat32(dOff + 8, pz, true);
      dst.setFloat32(dOff + 12, dc0, true);
      dst.setFloat32(dOff + 16, dc1, true);
      dst.setFloat32(dOff + 20, dc2, true);
      dst.setFloat32(dOff + 24, opacityLogit, true);
      dst.setFloat32(dOff + 28, Math.log(Math.max(sx, 1e-20)), true);
      dst.setFloat32(dOff + 32, Math.log(Math.max(sy, 1e-20)), true);
      dst.setFloat32(dOff + 36, Math.log(Math.max(sz, 1e-20)), true);
      // rot: PLY 3DGS 约定字段顺序是 rot_0..rot_3 对应 wxyz
      dst.setFloat32(dOff + 40, r0 / rLen, true);
      dst.setFloat32(dOff + 44, r1 / rLen, true);
      dst.setFloat32(dOff + 48, r2 / rLen, true);
      dst.setFloat32(dOff + 52, r3 / rLen, true);
    }

    console.log(
      `[PlayCanvasGaussianComponent] .splat → PLY 转换完成: ${count} splats, ${(out.byteLength / 1024 / 1024).toFixed(2)}MB`,
    );
    return out;
  }

  /**
   * 移除场景
   * @param sceneId 场景 ID
   */
  removeScene(sceneId: string): void {
    const entity = this.scenes.get(sceneId);
    if (entity) {
      entity.destroy();
      this.scenes.delete(sceneId);
      console.log(`[PlayCanvasGaussianComponent] 场景已移除: ${sceneId}`);
    }
    // 同时清理基类的 loadedMeshes
    super.removeScene(sceneId);
  }

  /**
   * 更新相机位置（同步 Three.js 相机）
   * @param position 位置
   * @param target 目标点
   */
  updateCamera(position: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }): void {
    if (!this.camera) {
      return;
    }
    this.camera.setPosition(position.x, position.y, position.z);
    this.camera.lookAt(target.x, target.y, target.z);
  }

  /**
   * 获取 PlayCanvas 应用实例
   */
  getApp(): any {
    return this.app;
  }

  /**
   * 获取相机实体
   */
  getCamera(): any {
    return this.camera;
  }

  /**
   * 设置 Canvas 可见性（共享模式下通过控制场景实体可见性实现）
   */
  setVisible(visible: boolean): void {
    this.scenes.forEach((entity) => {
      entity.enabled = visible;
    });
  }

  /**
   * 设置 Canvas 是否接收鼠标事件
   * （共享 canvas 模式下此方法不再需要，保留接口兼容性）
   */
  setPointerEvents(_enabled: boolean): void {
    // 共享 canvas 模式下无需操作，鼠标事件由 Three.js canvas 统一处理
  }

  /**
   * 手动触发 PlayCanvas 渲染一帧
   *
   * 按照整体策略：
   *   - Three.js 拥有 canvas + WebGL context
   *   - PlayCanvas 只作为「渲染插件」被动接收渲染指令
   *   - Three.js 控制 clear 和渲染顺序
   *   - PlayCanvas 不启动自主渲染循环，由此处手动驱动
   *
   * 调用顺序（由 SceneManager.animate() 控制）：
   *   1) Three.js clear（colorBuffer + depthBuffer）
   *   2) PlayCanvas renderFrame() ← 此方法，渲染高斯场景
   *   3) Three.js render（autoClear=false，仅画人物/NPC 叠加）
   */
  renderFrame(): void {
    // debugger;
    if (!this.app || !this.initialized || !this.originalTick) {
      return;
    }

    // 1) 同步 Three.js 相机到 PlayCanvas（每帧）
    this.syncCameraFromThree();
    try {
      // ⚠️ 关键修复：PlayCanvas 和 Three.js 共享 GL context 时，
      //    Three.js 在此前已改过 gl.useProgram / bindBuffer / bindVertexArray / bindFramebuffer 等，
      //    但 PlayCanvas 的 GraphicsDevice 仍缓存着它自己上一帧的状态（this.shader / boundVao / activeFramebuffer …）。
      //    下一步 PlayCanvas 认为"当前 program 已是 X"而跳过 useProgram，
      //    但 GL 真正的 current program 是 Three 刚设的，
      //    结果调 uniform1ui / uniformMatrix4fv 时 GL 报:
      //      "INVALID_OPERATION: uniform location is not from the associated program"
      //
      //    修复：渲染前强制清空 PlayCanvas 的状态缓存，让它下一次设 shader/vao/fbo 时走真正的 GL 调用。
      const device = this.app.graphicsDevice as any;
      if (device && typeof device.initializeContextCaches === 'function') {
        device.initializeContextCaches();
      }
      try {
        this.app.render();
      } catch (e) {
        console.error('[PlayCanvasGaussianComponent] ❌ app.render() 抛异常:', e);
      }
    } catch (err) {
      console.warn('[PlayCanvasGaussianComponent] PlayCanvas 渲染失败:', err);
    }

    // 4) PlayCanvas 渲染会修改大量 WebGL 状态（shader、VAO、blend、framebuffer 绑定等）
    //    必须调用 Three.js 的 resetState() 重置状态，否则 Three.js 后续渲染异常
    if (this.threeRenderer) {
      this.threeRenderer.resetState();
    }
  }

  /**
   * 清理所有资源
   */
  dispose(): void {
    // 清理所有场景实体
    this.scenes.forEach((entity, sceneId) => {
      entity.destroy();
      console.log(`[PlayCanvasGaussianComponent] 场景已销毁: ${sceneId}`);
    });
    this.scenes.clear();

    // 清理 PlayCanvas 应用（不销毁 canvas，因为是 Three.js 所有）
    if (this.app) {
      try {
        this.app.destroy();
      } catch (err) {
        // 静默处理
      }
      this.app = null;
    }

    // 恢复 Three.js GL 状态
    if (this.threeRenderer) {
      this.threeRenderer.resetState();
      this.threeRenderer = null;
    }

    this.canvas = null;
    this.camera = null;
    this.threeCamera = null;
    this.originalTick = null;
    this.initialized = false;
    this.sceneIdCounter = 0;

    // 调用基类清理
    super.dispose();

    console.log('[PlayCanvasGaussianComponent] 资源已清理');
  }
}
