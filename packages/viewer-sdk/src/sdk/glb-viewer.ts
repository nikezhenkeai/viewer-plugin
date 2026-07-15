/**
 * @changelog
 * | 版本    | 变更说明                    | 关联                                          |
 * | v1.0.0  | 初始实现：GLB 模型查看器     | REQ: aigc-model-viewer  TECH: ModelViewH5 + AIGCGLTFLoader |
 * /@changelog
 *
 * @author {git_user}
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface GLBViewerOptions {
  /** 自动旋转 */
  autoRotate?: boolean;
  /** 自动旋转速度（弧度/秒），默认 0.5 */
  autoRotateSpeed?: number;
  /** 是否允许缩放，默认 true */
  enableZoom?: boolean;
  /** 是否允许平移，默认 false（仅缩放） */
  enablePan?: boolean;
  /** 环境光强度，默认 1.6 */
  ambientLightIntensity?: number;
  /** 方向光强度，默认 2.5 */
  directionalLightIntensity?: number;
  /** 背景色，默认透明 */
  backgroundColor?: string | number | null;
  /** 加载成功回调 */
  onLoad?: () => void;
  /** 加载失败回调 */
  onError?: (error: Error) => void;
  /** 加载进度（0~100） */
  onProgress?: (percent: number) => void;
  /** 是否开启阴影，默认 true */
  shadows?: boolean;
  /** 阴影地面透明度，默认 0.45；设为 0 可关闭地面 */
  groundOpacity?: number;
  /** 是否开启抗锯齿（MSAA），默认 true；iOS 老设备建议传 false 以避免 WebGL context 创建失败 */
  antialias?: boolean;
  /** 渲染器像素比上限，默认 Math.min(devicePixelRatio, 2) */
  maxPixelRatio?: number;
  /** 是否禁用模型俯仰旋转（仅允许左右旋转），默认 false */
  disableVerticalRotate?: boolean;
  /** 挂载容器；若提供则优先使用，否则查 containerSelector */
  container?: HTMLElement;
  /** 容器选择器（container 不存在时使用） */
  containerSelector?: string;
  /** Mini Program: 微信平台适配器实例（如 WechatPlatform），非 H5 环境注入 */
  platform?: any;
  /** Mini Program: 预创建的 canvas 元素 */
  canvas?: HTMLCanvasElement | any;
  /** Mini Program: three 模块（如 @tencent/three-platformize-adapt），默认标准 three */
  threeModule?: typeof THREE;
  /** Mini Program: GLTFLoader 构造器 */
  gltfLoaderCtor?: new (...args: any[]) => any;
  /** Mini Program: OrbitControls 构造器 */
  orbitControlsCtor?: new (...args: any[]) => any;
  /**
   * Mini Program: 自定义 fetch 实现，返回 ArrayBuffer。
   * 小程序没有全局 fetch，需注入基于 wx.request 的实现。
   * 签名：(url: string) => Promise<ArrayBuffer>
   */
  fetchArrayBuffer?: (url: string) => Promise<ArrayBuffer>;
}

export interface AnimationItem {
  name: string;
  url: string;
  animationIdxs?: number[];
}

const EDGE_SWIPE_THRESHOLD = 20;

export class GLBViewer {
  private options: Required<GLBViewerOptions>;
  private THREE: typeof THREE;

  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private controls: OrbitControls | any = null;
  private gltf: GLTF | null = null;
  /** 包裹模型的 pivot Group（旋转 pivot 实现模型自转） */
  private pivot: THREE.Group | null = null;
  /** 最近一次自适应得到的模型包围盒尺寸 */
  private modelBoxSize: THREE.Vector3 | null = null;
  /** 主方向光 */
  private directionalLight: THREE.DirectionalLight | null = null;
  /** 透明阴影地面 */
  private ground: THREE.Mesh | null = null;
  /** 动画混合器 */
  private mixer: THREE.AnimationMixer | null = null;
  /** 动画 actions 映射 */
  private actionsMap: Record<string, THREE.AnimationAction[]> = {};
  /** 动画循环结束切换处理器 */
  private animationLoopHandler: (() => void) | null = null;
  /** 下一个动画播放器 */
  private playNextAction: ((index: number) => void) | null = null;

  // 渲染循环状态
  private animationFrameId: number | null = null;
  private clock = new THREE.Clock();
  private touching = false;
  private controlsSettling = false;
  private needsRender = false;
  private wasActive = false;

  // 触摸旋转状态
  private detachRotateGuard: (() => void) | null = null;
  private currentModelPath = '';

  // MP 平台
  private platform: any = null;
  private isMP = false;

  /** 容器 */
  private container: HTMLElement | null = null;

  /** Draco 加载器引用，用于 dispose */
  private dracoLoader: DRACOLoader | null = null;

  constructor(glbUrl: string, containerOrSelector: string | HTMLElement, options: GLBViewerOptions = {}) {
    console.log('GLBViewer===', glbUrl, options);
    this.currentModelPath = glbUrl;

    // 合并默认配置
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    this.options = {
      autoRotate: options.autoRotate ?? false,
      autoRotateSpeed: options.autoRotateSpeed ?? 0.5,
      enableZoom: options.enableZoom ?? true,
      enablePan: options.enablePan ?? false,
      ambientLightIntensity: options.ambientLightIntensity ?? 1.6,
      directionalLightIntensity: options.directionalLightIntensity ?? 2.5,
      backgroundColor: options.backgroundColor ?? null,
      onLoad: options.onLoad ?? (() => {}),
      onError: options.onError ?? (() => {}),
      onProgress: options.onProgress ?? (() => {}),
      shadows: options.shadows ?? true,
      groundOpacity: options.groundOpacity ?? 0.45,
      antialias: options.antialias ?? false,
      maxPixelRatio: options.maxPixelRatio ?? Math.min((typeof window !== 'undefined' ? window.devicePixelRatio : 2) || 1, 2),
      disableVerticalRotate: options.disableVerticalRotate ?? false,
      container: options.container ?? null,
      containerSelector: options.containerSelector ?? '',
      platform: options.platform ?? null,
      canvas: options.canvas ?? null,
      threeModule: options.threeModule ?? THREE,
      gltfLoaderCtor: options.gltfLoaderCtor ?? null,
      orbitControlsCtor: options.orbitControlsCtor ?? null,
      fetchArrayBuffer: options.fetchArrayBuffer ?? null,
    } as Required<GLBViewerOptions>;

    // 选择 Three.js 模块（支持注入 MP 适配版）
    this.THREE = this.options.threeModule || THREE;

    // 检测是否为 Mini Program
    this.isMP = !!this.options.platform;
    this.platform = this.options.platform;

    // 解析容器
    // 注意：小程序环境没有 HTMLElement，用 typeof object 判断代替 instanceof
    if (typeof containerOrSelector === 'object' && containerOrSelector !== null) {
      this.container = containerOrSelector as HTMLElement;
    } else if (typeof containerOrSelector === 'string') {
      // 如果传入了 options.container 则优先使用
      this.container = this.options.container || (typeof document !== 'undefined' ? document.querySelector(containerOrSelector) : null);
    } else {
      this.container = this.options.container ?? null;
    }
    // 小程序模式下传入伪 container 对象，不做强校验
    if (!this.container && !this.isMP) {
      throw new Error(`GLBViewer: container not found for selector "${containerOrSelector}"`);
    }
  }

  /**
   * 初始化场景、相机、渲染器，然后自动加载构造函数传入的模型地址
   */
  init(): void {
    const container = this.container!;
    const width = container.clientWidth || 300;
    const height = container.clientHeight || 300;

    if (this.isMP && this.options.canvas) {
      this.initMP(width, height);
    } else {
      this.initH5(width, height);
    }

    this.startRenderLoop();

    // init 后自动加载传入的模型
    if (this.currentModelPath) {
      // 用微任务确保渲染循环已启动，再开始下载
      // 否则 loadModel 内的 await 会提前拿到 clock 的 delta 导致首帧跳变
      setTimeout(() => {
        this.loadModel(this.currentModelPath);
      }, 0);
    }
  }

  // ── 平台初始化 ──

  private initH5(width: number, height: number): void {
    const T = this.THREE as typeof THREE;

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(75, width / height, 0.1, 1000);

    this.renderer = new T.WebGLRenderer({
      antialias: this.options.antialias,
      alpha: false,
    });
    this.renderer.setPixelRatio(this.options.maxPixelRatio);
    this.renderer.setSize(width, height);
    if (this.options.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    }
    if (this.options.backgroundColor == null) {
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.renderer.setClearColor(this.options.backgroundColor as any);
    }

    this.container!.appendChild(this.renderer.domElement);
    // this.attachContextLossHandlers(this.renderer.domElement);

    this.setupLights();
    this.setupControls();

    // 初始化渲染一帧
    this.renderScene();
  }

  /** Mini Program 初始化 */
  private initMP(width: number, height: number): void {
    const T = this.THREE as any;

    // @ts-ignore
    // PLATFORM 不在 build/three.module.js 的导出里，调用方需在 new GLBViewer 前手动 PLATFORM.set
    // 这里做兼容处理，若 T.PLATFORM 存在则调用，否则跳过
    if (T.PLATFORM && typeof T.PLATFORM.set === 'function') {
      T.PLATFORM.set(this.platform);
    }
    this.platform?.enableDeviceOrientation?.('game');

    const canvas = this.options.canvas;
    if (canvas) {
      // 小程序 canvas 自带 width/height
    }

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(75, width / height, 0.1, 1000);
    this.renderer = new T.WebGLRenderer({ canvas, antialias: this.options.antialias, alpha: true });
    this.renderer!.setPixelRatio(2);
    this.renderer!.setSize(width, height);
    if (this.options.shadows) {
      this.renderer!.shadowMap.enabled = true;
      this.renderer!.shadowMap.type = T.PCFSoftShadowMap;
    }
    this.renderer!.setClearColor(0x000000, 0);

    this.setupLights();
    this.setupControls();

    this.renderScene();
  }

  // ── 光照 ──

  private setupLights(): void {
    const T = this.THREE as typeof THREE;
    if (!this.scene) return;

    const ambient = new T.AmbientLight(0xffffff, this.options.ambientLightIntensity);
    this.scene.add(ambient);

    const dirLight = new T.DirectionalLight(0xffffff, this.options.directionalLightIntensity);
    dirLight.position.set(2, 5, 3);
    if (this.options.shadows) {
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.set(256, 256);
      dirLight.shadow.camera.near = 0.1;
      dirLight.shadow.camera.far = 20;
      dirLight.shadow.camera.left = -3;
      dirLight.shadow.camera.right = 3;
      dirLight.shadow.camera.top = 3;
      dirLight.shadow.camera.bottom = -3;
      dirLight.shadow.bias = -0.001;
    }
    this.scene.add(dirLight);
    this.directionalLight = dirLight;
  }

  // ── 轨道控制 ──

  private setupControls(): void {
    if (!this.camera || !this.renderer) return;

    if (this.options.orbitControlsCtor) {
      // MP 模式
      const OCtor = this.options.orbitControlsCtor;
      this.controls = new OCtor(this.camera, this.renderer.domElement);
    } else {
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    }

    const controls = this.controls as OrbitControls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = this.options.enableZoom;
    controls.enablePan = this.options.enablePan;
    controls.enableRotate = false; // 旋转由模型自转（pivot）驱动
    controls.target.set(0, 0, 0);
    controls.update();

    controls.addEventListener('change', () => {
      this.needsRender = true;
    });

    // H5 才挂指针旋转
    if (!this.isMP) {
      this.attachRotateGuard(this.renderer.domElement);
    }
  }

  // ── WebGL 上下文丢失恢复 ──

  private attachContextLossHandlers(canvas: HTMLCanvasElement): void {
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        console.warn('[GLBViewer] WebGL context lost');
      },
      false,
    );

    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        console.warn('[GLBViewer] WebGL context restored, re-initializing');
        this.rebuild();
      },
      false,
    );
  }

  private async rebuild(): Promise<void> {
    this.destroyRenderer();
    if (this.controls) {
      (this.controls as OrbitControls).dispose();
      this.controls = null;
    }
    this.detachRotateGuard?.();
    if (!this.container) return;
    const { clientWidth, clientHeight } = this.container;
    if (!clientWidth || !clientHeight) return;

    if (this.isMP && this.options.canvas) {
      this.initMP(clientWidth, clientHeight);
    } else {
      this.initH5(clientWidth, clientHeight);
    }

    if (this.currentModelPath) {
      await this.loadModel(this.currentModelPath);
    }
  }

  // ── 加载模型 ──

  async loadModel(url: string): Promise<void> {
    this.currentModelPath = url;

    // 如果 scene 尚未初始化，先 init
    if (!this.scene) {
      this.init();
    }
    if (!this.scene) return;

    // 清空旧模型
    this.clearCurrentModel();

    // 获取 loader 构造器（支持 MP 注入）
    let loader: any;
    if (this.options.gltfLoaderCtor) {
      const Lctor = this.options.gltfLoaderCtor;
      loader = new Lctor();
    } else {
      loader = new GLTFLoader();
    }

    // Draco & Meshopt
    this.dracoLoader?.dispose();
    if (!this.options.gltfLoaderCtor) {
      this.dracoLoader = new DRACOLoader();
      this.dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.179.1/examples/jsm/libs/draco/');
      loader!.setDRACOLoader(this.dracoLoader);
    }
    // @ts-ignore
    loader!.setMeshoptDecoder(MeshoptDecoder);

    try {
      let arrayBuffer: ArrayBuffer;
      if (this.options.fetchArrayBuffer) {
        console.log('[GLBViewer] use custom fetchArrayBuffer:', url);
        arrayBuffer = await this.options.fetchArrayBuffer(url);
      } else {
        console.log('[GLBViewer] use fetch:', url);
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`模型下载失败: ${response.status}`);
        }
        arrayBuffer = await response.arrayBuffer();
      }
      console.log('[GLBViewer] model arrayBuffer loaded:', arrayBuffer?.byteLength || 0);
      const resourcePath = this.getResourcePath(url);
      console.log('[GLBViewer] parse model with resourcePath:', resourcePath);

      const gltf = await new Promise<GLTF>((resolve, reject) => {
        loader!.parse(arrayBuffer, resourcePath, resolve, reject);
      });

      console.log('[GLBViewer] parse success');
      await this.onModelLoaded(gltf);
      this.options.onLoad?.();

    } catch (error) {
      console.error('[GLBViewer] 模型加载失败:', error);
      this.options.onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** 模型加载完成后的处理 */
  private async onModelLoaded(gltf: GLTF): Promise<void> {
    const T = this.THREE as typeof THREE;
    if (!this.scene || !this.camera) return;

    this.gltf = gltf;

    // 模型 mesh 开启阴影
    gltf.scene.traverse((node: THREE.Object3D) => {
      const m = node as THREE.Mesh;
      const sm = node as THREE.SkinnedMesh;
      if (m.isMesh || sm.isSkinnedMesh) {
        if (this.options.shadows) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
      }
    });

    // 用 pivot Group 包裹模型
    this.pivot = new T.Group();
    this.pivot.add(gltf.scene);
    this.scene.add(this.pivot);

    // 自适应到画布
    this.adaptiveModelToCanvas(gltf.scene);

    // 加阴影地面
    if (this.options.groundOpacity > 0) {
      this.addGround(gltf.scene);
    }

    // 方向光跟随模型
    this.attachLightToPivot();

    this.renderScene();
    this.needsRender = true;
  }

  // ── 自适应模型到画布 ──

  private adaptiveModelToCanvas(model: THREE.Object3D): void {
    const T = this.THREE as typeof THREE;
    if (!this.camera || !this.container) return;

    const canvasWidth = this.container.clientWidth;
    const canvasHeight = this.container.clientHeight;

    model.updateMatrixWorld(true);

    // 统计 Mesh 类型
    let skinnedMeshCount = 0;
    model.traverse((node: THREE.Object3D) => {
      if ((node as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshCount++;
    });

    // 包围盒计算
    const vertexBox = new T.Box3();
    const tempVertex = new T.Vector3();

    if (skinnedMeshCount > 0) {
      vertexBox.setFromObject(model);
    } else {
      model.traverse((node: THREE.Object3D) => {
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          const positionAttr = mesh.geometry.getAttribute('position');
          if (positionAttr) {
            for (let i = 0; i < positionAttr.count; i++) {
              tempVertex.fromBufferAttribute(positionAttr, i);
              mesh.localToWorld(tempVertex);
              vertexBox.expandByPoint(tempVertex);
            }
          }
        }
      });
    }

    // boneBox
    const boneBox = new T.Box3();
    model.traverse((node: THREE.Object3D) => {
      if ((node as THREE.Bone).isBone) {
        const worldPos = new T.Vector3();
        node.getWorldPosition(worldPos);
        boneBox.expandByPoint(worldPos);
      }
    });

    // 选包围盒
    let box: THREE.Box3;
    if (!vertexBox.isEmpty()) {
      const vertexSize = vertexBox.getSize(new T.Vector3());
      const boneSize = boneBox.isEmpty() ? new T.Vector3() : boneBox.getSize(new T.Vector3());

      if (!boneBox.isEmpty()) {
        const vertexDiag = vertexSize.length();
        const boneDiag = boneSize.length();
        if (vertexDiag > boneDiag * 3) {
          const boneCenter = boneBox.getCenter(new T.Vector3());
          boneCenter.y += boneSize.y * 0.15;
          box = new T.Box3();
          box.setFromCenterAndSize(boneCenter, boneSize.clone().multiplyScalar(1.6));
        } else {
          box = vertexBox;
        }
      } else {
        box = vertexBox;
      }
    } else if (!boneBox.isEmpty()) {
      const boneCenter = boneBox.getCenter(new T.Vector3());
      const boneSize = boneBox.getSize(new T.Vector3());
      boneCenter.y += boneSize.y * 0.15;
      box = new T.Box3();
      box.setFromCenterAndSize(boneCenter, boneSize.clone().multiplyScalar(1.6));
    } else {
      box = new T.Box3().setFromObject(model);
    }

    const geoCenter = box.getCenter(new T.Vector3());
    const bodyAxis = this.getBodyAxisXZ(model);
    const rotateCenter = bodyAxis ? new T.Vector3(bodyAxis.x, geoCenter.y, bodyAxis.z) : geoCenter.clone();

    // 平移模型使旋转中心落到 pivot 原点
    model.position.sub(rotateCenter);

    this.modelBoxSize = box.getSize(new T.Vector3());

    // 更新相机
    this.camera.aspect = canvasWidth / canvasHeight;
    this.camera.updateProjectionMatrix();
    this.fitCameraToSize(this.modelBoxSize);
  }

  /** 根据包围盒尺寸计算相机距离 */
  private fitCameraToSize(size: THREE.Vector3): void {
    if (!this.camera) return;

    const horizontalSpan = Math.sqrt(size.x ** 2 + size.z ** 2);
    const verticalSpan = size.y;

    const fov = this.camera.fov * (Math.PI / 180);
    const horizontalFov = 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect);

    let effectiveVerticalSpan = verticalSpan;
    if (this.camera.aspect < 1) {
      const MIN_HEIGHT_RATIO = 0.01;
      const heightRatio = MIN_HEIGHT_RATIO + (1 - MIN_HEIGHT_RATIO) * this.camera.aspect;
      effectiveVerticalSpan = verticalSpan / heightRatio;
    }

    const distForVertical = effectiveVerticalSpan / 2 / Math.tan(fov / 2);
    const distForHorizontal = horizontalSpan / 2 / Math.tan(horizontalFov / 2);
    const cameraZ = Math.max(distForVertical, distForHorizontal);
    const safetyMargin = Math.max(horizontalSpan, verticalSpan) * 0.22;

    this.camera.position.set(0, 0, cameraZ + safetyMargin);
    this.camera.lookAt(0, 0, 0);

    const controls = this.controls as OrbitControls;
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
      const currentDistance = this.camera.position.distanceTo(controls.target);
      controls.minDistance = currentDistance * 0.5;
      controls.maxDistance = currentDistance * 2;
    }
  }

  /** 获取身体中轴水平位置 */
  private getBodyAxisXZ(model: THREE.Object3D): { x: number; z: number } | null {
    const T = this.THREE as typeof THREE;
    const bones: THREE.Object3D[] = [];
    model.traverse((node: THREE.Object3D) => {
      if ((node as THREE.Bone).isBone) bones.push(node);
    });
    if (!bones.length) return null;

    const keywords = ['センター', 'center', '下半身', '腰', 'hips', 'pelvis', 'waist', 'spine', '上半身'];
    for (const kw of keywords) {
      const lower = kw.toLowerCase();
      const bone = bones.find((b) => b.name.toLowerCase().includes(lower));
      if (bone) {
        const pos = new T.Vector3();
        bone.getWorldPosition(pos);
        return { x: pos.x, z: pos.z };
      }
    }
    return null;
  }

  // ── 阴影地面 ──

  private addGround(model: THREE.Object3D): void {
    const T = this.THREE as typeof THREE;
    if (!this.scene || !this.pivot) return;

    const box = new T.Box3().setFromObject(model);
    const size = new T.Vector3();
    box.getSize(size);
    const radius = Math.max(size.x, size.z) * 4 || 4;

    const geometry = new T.PlaneGeometry(radius * 2, radius * 2);
    const material = new T.ShadowMaterial({
      transparent: true,
      opacity: this.options.groundOpacity,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = box.min.y;
    mesh.receiveShadow = true;

    this.pivot.add(mesh);
    this.ground = mesh;
  }

  // ── 方向光跟随 pivot ──

  private attachLightToPivot(): void {
    if (!this.directionalLight || !this.pivot) return;
    this.pivot.add(this.directionalLight);
    this.pivot.add(this.directionalLight.target);
  }

  // ── 指针旋转（H5） ──

  private attachRotateGuard(canvas: HTMLCanvasElement): void {
    const activePointers = new Set<number>();
    let rotating = false;
    let rotateBlocked = false;
    let lastX = 0;
    let lastY = 0;
    let resumeBaseline = false;

    const onPointerDown = (event: PointerEvent) => {
      activePointers.add(event.pointerId);
      if (activePointers.size === 1) {
        if (event.pointerType !== 'mouse' && event.clientX <= EDGE_SWIPE_THRESHOLD) {
          rotateBlocked = true;
          rotating = false;
          return;
        }
        rotateBlocked = false;
        rotating = true;
        lastX = event.clientX;
        lastY = event.clientY;
        this.touching = true;
        this.needsRender = true;
      } else {
        rotating = false;
        this.touching = true;
        this.needsRender = true;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!rotating || rotateBlocked) return;
      if (activePointers.size !== 1) return;
      if (resumeBaseline) {
        resumeBaseline = false;
        lastX = event.clientX;
        lastY = event.clientY;
        return;
      }
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      this.rotateModel(dx, dy);
    };

    const onPointerFinish = (event: PointerEvent) => {
      activePointers.delete(event.pointerId);
      if (activePointers.size === 0) {
        rotating = false;
        rotateBlocked = false;
        this.touching = false;
        resumeBaseline = false;
      } else if (activePointers.size === 1) {
        rotating = true;
        resumeBaseline = true;
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerFinish);
    canvas.addEventListener('pointercancel', onPointerFinish);

    this.detachRotateGuard = () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerFinish);
      canvas.removeEventListener('pointercancel', onPointerFinish);
      this.touching = false;
      this.detachRotateGuard = null;
    };
  }

  // ── 模型旋转（公开 API，MP 触摸时调用） ──

  rotateModel(deltaX: number, deltaY: number): void {
    if (!this.pivot) return;
    const ROT_SPEED = 0.01;
    this.pivot.rotation.y += deltaX * ROT_SPEED;
    if (!this.options.disableVerticalRotate) {
      const MAX_PITCH = Math.PI / 2 - 0.01;
      const MIN_PITCH = -0.2;
      const next = this.pivot.rotation.x + deltaY * ROT_SPEED;
      this.pivot.rotation.x = Math.max(MIN_PITCH, Math.min(MAX_PITCH, next));
    }
    this.needsRender = true;
  }

  // ── 动画 ──

  isAnimating(): boolean {
    if (!this.mixer) return false;
    return Object.values(this.actionsMap).some((actions) => actions.some((action) => action.isRunning()));
  }

  /**
   * 并发下载动画 GLB 并绑定 clip
   * @returns 第一个动画的 name
   */
  async loadAnimations(animationList: AnimationItem[]): Promise<string> {
    if (!this.gltf?.scene || animationList.length === 0) return '';
    const T = this.THREE as typeof THREE;

    this.mixer = new T.AnimationMixer(this.gltf.scene);

    let firstName = '';

    for (const item of animationList) {
      try {
        const actionGltf = await new GLTFLoader().loadAsync(item.url);
        const clips = actionGltf.animations;
        if (!clips || clips.length === 0) continue;

        const selectedClips =
          item.animationIdxs && item.animationIdxs.length > 0
            ? item.animationIdxs.filter((idx) => idx >= 0 && idx < clips.length).map((idx) => clips[idx])
            : clips;

        if (selectedClips.length === 0) continue;

        const clipActions = selectedClips.map((clip) => this.mixer!.clipAction(clip));
        this.actionsMap[item.name] = clipActions;

        if (!firstName) firstName = item.name;
      } catch (err) {
        console.warn(`[GLBViewer] 动画 ${item.name} 加载失败:`, err);
      }
    }

    return firstName;
  }

  playAnimation(name: string): void {
    const actions = this.actionsMap[name];
    if (!actions || actions.length === 0) {
      console.warn(`[GLBViewer] 动画 "${name}" 未找到`);
      return;
    }
    if (!this.mixer) return;

    // 解绑旧循环处理器
    if (this.animationLoopHandler) {
      this.mixer.removeEventListener('finished', this.animationLoopHandler);
    }

    // 停止旧动画
    this.stopAllActions();

    let currentIndex = 0;

    this.animationLoopHandler = () => {
      currentIndex = (currentIndex + 1) % actions.length;
      this.playNextAction?.(currentIndex);
    };

    this.mixer.addEventListener('finished', this.animationLoopHandler);

    this.playNextAction = (index: number) => {
      const action = actions[index];
      if (!action) return;
      action.reset();
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
    };

    this.playNextAction(currentIndex);
    this.needsRender = true;
  }

  stopAnimation(name: string): void {
    const actions = this.actionsMap[name];
    if (!actions) return;

    if (this.animationLoopHandler && this.mixer) {
      this.mixer.removeEventListener('finished', this.animationLoopHandler);
    }
    this.animationLoopHandler = null;
    this.playNextAction = null;

    actions.forEach((action) => action.stop());
    this.needsRender = true;
  }

  stopAllActions(): void {
    Object.values(this.actionsMap).forEach((actions) => {
      actions.forEach((action) => action.stop());
    });
  }

  // ── 设置自动旋转 ──

  setAutoRotate(enabled: boolean, speed?: number): void {
    this.options.autoRotate = enabled;
    if (speed !== undefined) this.options.autoRotateSpeed = speed;
  }

  // ── 渲染循环 ──

  /** 兼容小程序：优先用 three-platformize-adapt 注入的 $requestAnimationFrame，fallback 到全局（需绑定 window 避免 Illegal invocation） */
  private get raf(): (cb: FrameRequestCallback) => number {
    return (this.THREE as any).$requestAnimationFrame ?? requestAnimationFrame.bind(window);
  }
  private get caf(): (id: number) => void {
    return (this.THREE as any).$cancelAnimationFrame ?? cancelAnimationFrame.bind(window);
  }

  private startRenderLoop(): void {
    const animate = () => {
      this.animationFrameId = this.raf(animate);

      // 自动旋转
      if (this.options.autoRotate && this.pivot) {
        this.pivot.rotation.y += this.options.autoRotateSpeed * this.clock.getDelta();
        this.needsRender = true;
      }

      const animating = this.isAnimating();
      const active = this.touching || animating || this.controlsSettling || this.needsRender;

      if (!active) {
        this.wasActive = false;
        return;
      }

      if (!this.wasActive) {
        this.clock.getDelta();
      }
      this.wasActive = true;

      const controls = this.controls as OrbitControls;
      const controlChanged = controls ? controls.update() : false;
      if (this.mixer) {
        this.mixer.update(this.clock.getDelta());
      }

      this.renderScene();
      this.needsRender = false;
      this.controlsSettling = !this.touching && controlChanged;
      // 自动旋转时保持渲染
      if (this.options.autoRotate) {
        this.needsRender = true;
      }
    };

    animate();
  }

  private renderScene(): void {
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // ── 清空 ──

  private clearCurrentModel(): void {
    if (!this.scene || !this.gltf?.scene) return;

    if (this.animationLoopHandler && this.mixer) {
      this.mixer.removeEventListener('finished', this.animationLoopHandler);
    }
    this.animationLoopHandler = null;
    this.playNextAction = null;

    this.stopAllActions();

    if (this.pivot) {
      this.scene.remove(this.pivot);
    } else {
      this.scene.remove(this.gltf.scene);
    }

    this.disposeObject(this.gltf.scene);
    this.pivot = null;
    this.modelBoxSize = null;

    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.gltf.scene);
    }
    this.mixer = null;

    if (this.ground) {
      this.ground.parent?.remove(this.ground);
      this.ground.geometry.dispose();
      (this.ground.material as THREE.Material).dispose();
      this.ground = null;
    }

    Object.keys(this.actionsMap).forEach((key) => delete this.actionsMap[key]);
    this.gltf = null;

    // 重置方向光位置
    if (this.directionalLight) {
      this.scene.add(this.directionalLight);
      this.scene.add(this.directionalLight.target);
      this.directionalLight.position.set(2, 5, 3);
    }
  }

  private disposeObject(object: THREE.Object3D): void {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      const material = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
      if (material) {
        if (Array.isArray(material)) {
          material.forEach((m) => this.disposeMaterial(m));
        } else {
          this.disposeMaterial(material);
        }
      }
    });
  }

  private disposeMaterial(material: THREE.Material): void {
    Object.values(material).forEach((value) => {
      if (value instanceof THREE.Texture) {
        value.dispose();
      }
    });
    material.dispose();
  }

  private destroyRenderer(): void {
    if (this.renderer) {
      try {
        this.renderer.dispose();
        this.renderer.forceContextLoss();
      } catch (e) {
        console.warn('[GLBViewer] renderer dispose error:', e);
      }
      const canvas = this.renderer.domElement;
      if (canvas.parentElement) {
        canvas.parentElement.removeChild(canvas);
      }
    }
    this.renderer = null;
    this.camera = null;
    this.scene = null;
  }

  // ── 工具 ──

  private getResourcePath(url: string): string {
    try {
      const parsed = new URL(url, window.location.href);
      const dirPath = parsed.pathname.substring(0, parsed.pathname.lastIndexOf('/') + 1);
      return `${parsed.origin}${dirPath}`;
    } catch {
      const i = url.lastIndexOf('/');
      return i >= 0 ? url.slice(0, i + 1) : '';
    }
  }

  // ── 销毁 ──

  dispose(): void {
    if (this.animationFrameId !== null) {
      this.caf(this.animationFrameId);
      this.animationFrameId = null;
    }

    this.detachRotateGuard?.();

    this.clearCurrentModel();

    if (this.controls) {
      (this.controls as OrbitControls).dispose();
      this.controls = null;
    }

    this.destroyRenderer();

    this.dracoLoader?.dispose();
    this.dracoLoader = null;

    this.container = null;
  }
}
