import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { SplatConfig } from '../../../types';
import { ColorUtils } from '../../../utils/color';
import { PhysicsWorldManager } from './physics-world-manager';
import { GaussianSplatStrategyManager } from './strategies/gaussian-splat-strategy-manager';
import { GaussianSplatLoadStrategy } from './strategies/gaussian-splat-load-strategy';

/**
 * 当前所在模块信息（通过回调通知外部 Vue 层）
 */
export interface ModuleLocationInfo {
  /** 模块 ID */
  moduleId: string;
  /** 模块名称 */
  moduleName: string;
  /** 模块是否已加载 */
  isLoaded: boolean;
  /** 模块对应的颜色（边界线框颜色） */
  color: string;
}

/** 模块位置变化回调类型 */
export type ModuleLocationChangeCallback = (info: ModuleLocationInfo | null) => void;

interface GaussianSplatScene {
  id: string;
  config: SplatConfig;
  isLoaded: boolean;
  strategy?: GaussianSplatLoadStrategy; // 关联的策略
}

interface GaussianSplatsOptions {
  scene: THREE.Scene;
  camera?: THREE.Camera;
  renderer?: THREE.WebGLRenderer;
  physicsWorldManager?: PhysicsWorldManager;
  autoLoadEnabled?: boolean;
  /**
   * 主渲染循环控制句柄（来自 SceneManager）。
   * 用于 RegionReplaceStrategy 在 World Origin Rebase 期间暂停 / 恢复主循环。
   * 使用结构类型而非直接引用 SceneManager，避免循环依赖。
   */
  sceneManager?: { pauseAnimate: () => void; resumeAnimate: () => void };
  onProgress?: (progress: number) => void;
  onSceneLoaded?: (sceneId: string) => void;
  onSceneDisposed?: (sceneId: string) => void;
}

/**
 * GaussianSplattingManager — 高斯泼溅场景管理器
 *
 * 负责管理高斯泼溅场景的加载、卸载、模块检测和 transform 更新等。
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>新增 updateModuleTransform 方法，支持创造模式 Gizmo 实时变换同步</td>
 *     <td>REQ: 20260422-创造模式<br/>TECH: 04_design_tech-design.md §3.3.5</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
export class GaussianSplattingManager {
  /** 预定义的边界线框颜色列表，每个地块循环使用不同颜色 */
  private static readonly boundColors = [
    0x0066ff, // 蓝色
    0xff3333, // 红色
    0xff9900, // 橙色
    // 0xcc33ff, // 紫色
    0x00cccc, // 青色
    0xffcc00, // 黄色
    0xff66b2, // 粉色
    0x3399ff, // 浅蓝
    0xff6633, // 珊瑚色
    // 0x9966ff, // 淡紫
  ];

  private readonly scene: THREE.Scene;
  private renderer?: THREE.WebGLRenderer;
  private camera?: THREE.Camera;
  private physicsWorldManager?: PhysicsWorldManager;
  private splatScenes: Map<string, GaussianSplatScene> = new Map();
  private readonly onProgress?: (progress: number) => void;
  private readonly onSceneLoaded?: (sceneId: string) => void;
  private readonly onSceneDisposed?: (sceneId: string) => void;
  private strategyManager: GaussianSplatStrategyManager | null = null; // 策略管理器
  private autoLoadEnabled: boolean; // 是否启用自动加载

  // 地块边界可视化
  private boundsDebugGroup: THREE.Group | null = null;
  private boundsVisible = false;
  private boundsYOffset = 0; // 边界方块在 y 轴上的偏移量
  // 上次更新高亮时的用户位置，用于节流
  private lastHighlightUserPos: THREE.Vector3 = new THREE.Vector3();
  // 上次检测模块位置时的用户位置，用于节流
  private lastDetectUserPos: THREE.Vector3 = new THREE.Vector3();
  // 缓存 boundsData 用于每帧检测
  private cachedBoundsData: Array<{
    moduleId: string;
    moduleName: string;
    center: THREE.Vector3;
    halfWidth: number;
    halfHeight: number;
    halfDepth: number;
  }> | null = null;
  // 当前人物所在模块的 ID（用于通知外部 Vue 层）
  private moduleHeadCurrentModuleId: string | null = null;
  // 当前显示齐平线框的模块ID集合（为所有模块绘制齐平线框）
  private currentHorizModuleIds: Set<string> = new Set();
  // 当前人物所在模块的 ID（用于边界高亮可视化）
  private insideModuleIdForBounds: string | null = null;
  // 模块颜色映射（moduleId -> 颜色hex字符串）
  private moduleColorMap: Map<string, string> = new Map();
  // 模块位置变化回调（通知外部 Vue 层）
  private moduleLocationChangeCallback: ModuleLocationChangeCallback | null = null;
  // PlayCanvas 组件引用集合（用于在 Three.js 渲染前手动触发 PlayCanvas 渲染）
  private playCanvasComponents: Set<any> = new Set();
  // 地块名称和预加载状态的 Sprite 标签映射（moduleId -> Sprite）
  private moduleLabelSprites: Map<string, THREE.Sprite> = new Map();
  // 上次预加载状态快照（用于检测变化，避免无谓更新）
  private lastPreloadStatesSnapshot: string = '';
  // 位置提供者（创造模式下使用相机位置替代角色位置）
  private positionProvider: (() => THREE.Vector3) | null = null;

  /**
   * 根据基础颜色生成临近色相的多个变体颜色。
   * 在色相环上围绕基础色相做小范围偏移（±30°），同时轻微变化亮度和饱和度，
   * 让每条边颜色明显可区分但整体仍属于同一色调范围。
   *
   * 使用交错映射确保相邻索引的颜色差异最大化。
   *
   * @param baseColor 基础颜色（0xRRGGBB）
   * @param count 需要生成的颜色数量
   * @returns 交错排列的临近色相变体颜色数组
   */
  private static generateColorVariants(baseColor: number, count: number): number[] {
    const { h, s, l } = ColorUtils.rgbIntToHsl(baseColor);
    const raw: number[] = [];
    // 色相偏移范围：基础色相 ± 30°，总跨度 60°
    const hueRange = 30;
    const lightnessRange = 0.2;
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0.5;
      // 色相从 h - 30° 到 h + 30° 均匀分布
      const hueOffset = -hueRange / 2 + t * hueRange;
      const newH = h + hueOffset;
      // 亮度在 l 附近交替上下波动（正弦波），确保相邻颜色差异更明显
      const lightnessOffset = Math.sin(t * Math.PI * 2.5) * (lightnessRange / 2);
      const newL = Math.max(0.3, Math.min(0.75, l + lightnessOffset));
      // 饱和度保持较高，轻微波动
      const newS = Math.max(0.5, Math.min(1.0, s + Math.cos(t * Math.PI * 2) * 0.15));
      raw.push(ColorUtils.hslToRgbInt(newH, newS, newL));
    }
    // 交错排列：让相邻索引拿到色相跨度较大的颜色
    // 例如 count=12 时：[0,4,8,1,5,9,2,6,10,3,7,11]
    const groups = Math.min(count, 3);
    const result: number[] = new Array(count);
    for (let i = 0; i < count; i++) {
      const srcIdx = (i % groups) * Math.ceil(count / groups) + Math.floor(i / groups);
      result[i] = raw[Math.min(srcIdx, count - 1)];
    }
    return result;
  }

  constructor(options: GaussianSplatsOptions) {
    this.scene = options.scene;
    this.renderer = options.renderer;
    this.camera = options.camera;
    this.physicsWorldManager = options.physicsWorldManager;
    this.onProgress = options.onProgress;
    this.onSceneLoaded = options.onSceneLoaded;
    this.onSceneDisposed = options.onSceneDisposed;
    this.autoLoadEnabled = options.autoLoadEnabled ?? true;
    // 初始化策略管理器，传递 PhysicsWorldManager / autoLoadEnabled / camera / sceneManager
    // camera 与 sceneManager 用于 RegionReplaceStrategy 的 World Origin Rebase 流程
    this.strategyManager = new GaussianSplatStrategyManager(
      this.scene,
      this.renderer!,
      this.physicsWorldManager,
      this.autoLoadEnabled,
      this.camera,
      options.sceneManager,
    );
  }

  setEnablePreloadNearest(enable: boolean): void {
    this.strategyManager?.setEnablePreloadNearest(enable);
  }

  /**
   * 设置位置提供者（覆盖默认的 physicsWorldManager.getCharacterPosition）
   * 用于创造模式下以相机位置作为区域检测和边界高亮的触发源
   */
  setPositionProvider(provider: (() => THREE.Vector3) | null): void {
    this.positionProvider = provider;
    this.strategyManager?.setPositionProvider(provider);
  }

  /**
   * 加载高斯泼溅场景
   * @param sceneId 场景唯一标识
   * @param config 场景配置
   * @returns Promise<void>
   */
  async loadSplatScene(sceneId: string, config: SplatConfig): Promise<void> {
    console.log(`开始加载高斯泼溅场景: ${sceneId}`, config);

    // 如果场景已存在，先卸载
    if (this.splatScenes.has(sceneId)) {
      await this.disposeSplatScene(sceneId);
    }

    // 将 Three.js camera 和 renderer 注入配置，便于 PlayCanvas 组件共享 canvas 和同步相机
    if (config.gaussianComponentType === 'playcanvas' && this.camera) {
      config.playCanvasOption = {
        ...config.playCanvasOption,
        _threeCamera: this.camera,
        _threeRenderer: this.renderer,
      };
    }

    try {
      // 判断使用哪种加载策略
      await this.loadWithStrategy(sceneId, config);

      console.log(`高斯泼溅场景加载完成: ${sceneId}`);
      this.onSceneLoaded?.(sceneId);
    } catch (error) {
      console.error(`加载高斯泼溅场景失败: ${sceneId}`, error);
      throw error;
    }
  }

  /**
   * 卸载指定的高斯泼溅场景
   * @param sceneId 场景ID
   */
  async disposeSplatScene(sceneId: string): Promise<void> {
    const splatScene = this.splatScenes.get(sceneId);
    if (!splatScene) {
      console.warn(`场景 ${sceneId} 不存在，无法卸载`);
      return;
    }

    try {
      console.log(`开始卸载高斯泼溅场景: ${sceneId}`);

      // 如果使用了策略，通过策略清理
      if (splatScene.strategy) {
        splatScene.strategy.dispose();
      }

      // 从管理器中移除
      this.splatScenes.delete(sceneId);

      console.log(`高斯泼溅场景卸载完成: ${sceneId}`);
      this.onSceneDisposed?.(sceneId);
    } catch (error) {
      console.error(`卸载高斯泼溅场景失败: ${sceneId}`, error);
      throw error;
    }
  }

  /**
   * 批量卸载场景，保留指定的场景
   * @param sceneIdsToKeep 需要保留的场景ID数组
   */
  async disposeScenesExcept(sceneIdsToKeep: string[]): Promise<void> {
    console.log('开始批量卸载场景，保留:', sceneIdsToKeep);

    const keepSet = new Set(sceneIdsToKeep);
    const scenesToDispose: string[] = [];

    // 找出需要卸载的场景
    this.splatScenes.forEach((_scene, sceneId) => {
      if (!keepSet.has(sceneId)) {
        scenesToDispose.push(sceneId);
      }
    });

    // 批量卸载
    for (const sceneId of scenesToDispose) {
      await this.disposeSplatScene(sceneId);
    }

    console.log(`批量卸载完成，剩余场景数量: ${this.splatScenes.size}`);
  }

  /**
   * 卸载所有场景
   */
  async disposeAllScenes(): Promise<void> {
    console.log('开始卸载所有高斯泼溅场景');

    const sceneIds = Array.from(this.splatScenes.keys());
    for (const sceneId of sceneIds) {
      await this.disposeSplatScene(sceneId);
    }

    console.log('所有高斯泼溅场景已卸载');
  }

  /**
   * 获取指定场景
   * @param sceneId 场景ID
   * @returns 场景对象或undefined
   */
  getSplatScene(sceneId: string): GaussianSplatScene | undefined {
    return this.splatScenes.get(sceneId);
  }

  /**
   * 获取所有已加载的场景ID
   * @returns 场景ID数组
   */
  getLoadedSceneIds(): string[] {
    return Array.from(this.splatScenes.keys());
  }

  /**
   * 检查场景是否已加载
   * @param sceneId 场景ID
   * @returns 是否已加载
   */
  isSceneLoaded(sceneId: string): boolean {
    const scene = this.splatScenes.get(sceneId);
    return scene?.isLoaded || false;
  }

  /**
   * 获取场景统计信息
   * @returns 统计信息
   */
  getStats() {
    return {
      totalScenes: this.splatScenes.size,
      loadedScenes: Array.from(this.splatScenes.values()).filter((scene) => scene.isLoaded).length,
      sceneIds: this.getLoadedSceneIds(),
    };
  }

  /**
   * 更新策略（每帧调用）
   * @param deltaTime 时间增量
   */
  update(): void {
    this.strategyManager?.update();
    // 每帧检测人物所在模块（独立于边界可视化，确保回调始终生效）
    if ((this.physicsWorldManager || this.positionProvider) && this.moduleLocationChangeCallback) {
      this.detectCurrentModule();
    }
    // 如果边界可视化开启，实时更新高亮状态
    if (this.boundsVisible && this.boundsDebugGroup && (this.physicsWorldManager || this.positionProvider)) {
      this.updateBoundsHighlight();
      // 标签独立于距离节流更新，确保预加载状态变化时立即反映
      this.updateModuleLabels(this.physicsWorldManager?.getCharacterPosition().y);
    }
  }

  /**
   * 注册 PlayCanvas 组件（用于每帧手动预渲染）
   * @param component PlayCanvasGaussianComponent 实例
   */
  registerPlayCanvasComponent(component: any): void {
    this.playCanvasComponents.add(component);
  }

  /**
   * 注销 PlayCanvas 组件
   * @param component PlayCanvasGaussianComponent 实例
   */
  unregisterPlayCanvasComponent(component: any): void {
    this.playCanvasComponents.delete(component);
  }

  /**
   * 在 Three.js 渲染前调用，手动触发所有 PlayCanvas 组件渲染。
   * 确保 PlayCanvas 高斯场景先渲染到共享 canvas 的 framebuffer，
   * 然后 Three.js 的人物/对象在其上方正确叠加。
   *
   * 注意：此方法必须在 Three.js renderer.render() 之前调用。
   */
  preRender(): void {
    // 同时遍历注册的组件和策略管理器中的所有 viewer
    this.playCanvasComponents.forEach((component) => {
      try {
        if (typeof component.renderFrame === 'function') {
          component.renderFrame();
        }
      } catch (err) {
        console.warn('[GaussianSplattingManager] PlayCanvas preRender 失败:', err);
      }
    });

    // 也检查策略中的动态 viewer（如 RegionReplaceStrategy 的多区域 viewer）
    const viewers = this.strategyManager?.getAllViewers() || [];
    for (const viewer of viewers) {
      // 避免重复渲染已注册的组件
      if (this.playCanvasComponents.has(viewer)) continue;
      try {
        if (typeof (viewer as any).renderFrame === 'function') {
          (viewer as any).renderFrame();
        }
      } catch (err) {
        console.warn('[GaussianSplattingManager] PlayCanvas viewer preRender 失败:', err);
      }
    }
  }

  /**
   * 检查是否有 PlayCanvas 组件需要预渲染
   */
  hasPlayCanvasComponents(): boolean {
    if (this.playCanvasComponents.size > 0) return true;
    // 也检查策略中动态创建的 PlayCanvas viewer
    const viewers = this.strategyManager?.getAllViewers() || [];
    return viewers.some((v) => typeof (v as any).renderFrame === 'function');
  }

  /**
   * 获取策略管理器
   */
  getStrategyManager(): GaussianSplatStrategyManager | null {
    return this.strategyManager;
  }

  /**
   * 获取当前世界偏移量（World Origin Rebase 累计偏移）
   * 仅 RegionReplaceStrategy 启用 enableWorldRebase 时有效，否则返回 (0, 0, 0)
   *
   * 用于调试面板对照角色 "渲染坐标 / 真实世界坐标"：
   *   真实世界坐标 = 渲染坐标 + worldOffset
   */
  getWorldOffset(): THREE.Vector3 {
    return this.strategyManager?.getWorldOffset() ?? new THREE.Vector3();
  }

  /** 设置 World Origin Rebase 偏移变化回调 */
  setOnWorldOffsetChangedCallback(
    callback: ((deltaOffset: THREE.Vector3, totalWorldOffset: THREE.Vector3) => void) | null,
  ): void {
    this.strategyManager?.setOnWorldOffsetChangedCallback(callback);
  }

  /**
   * 设置是否启用自动加载（根据用户位置自动加载/卸载模块）
   * 禁用时，只能通过 manualLoadModule / manualUnloadModule 手动控制
   * @deprecated 使用构造函数中的 autoLoadEnabled 参数代替
   */
  setAutoLoadEnabled(enabled: boolean): void {
    this.strategyManager?.setAutoLoadEnabled(enabled);
  }

  /**
   * 获取自动加载状态
   */
  getAutoLoadEnabled(): boolean {
    return this.strategyManager?.getAutoLoadEnabled() ?? true;
  }

  /**
   * 手动加载指定模块的高斯泼溅场景
   * @param moduleName 模块名称
   */
  async manualLoadModule(moduleName: string): Promise<void> {
    await this.strategyManager?.manualLoadModule(moduleName);
  }

  /**
   * 手动卸载指定模块的高斯泼溅场景
   * @param moduleName 模块名称
   */
  manualUnloadModule(moduleName: string): void {
    this.strategyManager?.manualUnloadModule(moduleName);
  }

  /**
   * 获取指定模块是否已加载
   */
  isModuleLoaded(moduleName: string): boolean {
    return this.strategyManager?.isModuleLoaded(moduleName) ?? false;
  }

  /**
   * 获取所有模块列表
   */
  getModules(): any[] {
    return this.strategyManager?.getModules() ?? [];
  }

  /**
   * 更新模块的 transform（用于创造模式 Gizmo 实时变换）
   *
   * 同时更新：
   * 1. 模块配置对象的 transform（持久化）
   * 2. 已加载的渲染 mesh 的 position/rotation/scale（视觉同步）
   *
   * @param moduleId 模块 ID
   * @param position 新位置 [x, y, z]
   * @param rotation 新旋转（欧拉角，弧度） [x, y, z]
   * @param scale 新缩放 [x, y, z]
   * @returns 是否更新成功
   *
   * @remarks 对应需求 REQ: 20260422-创造模式 / TECH §3.3.5
   */
  updateModuleTransform(
    moduleId: string,
    position: [number, number, number],
    rotation: [number, number, number],
    scale: [number, number, number],
  ): boolean {
    const modules = this.getModules();
    const target = modules.find((m) => m.id === moduleId);
    if (!target) {
      console.warn(`⚠️ updateModuleTransform: 模块 ${moduleId} 不存在`);
      return false;
    }

    // 1. 更新配置对象（持久化）
    if (target.transform) {
      target.transform.position = [position[0], position[1], position[2]];
      target.transform.rotation = [rotation[0], rotation[1], rotation[2]];
      target.transform.scale = [scale[0], scale[1], scale[2]];
    }

    // 2. 更新已加载的渲染 mesh（视觉同步）
    //    遍历所有 splatScenes 查找 sceneId 以 moduleId 开头的场景
    this.splatScenes.forEach((splatScene, sceneId) => {
      if (sceneId === moduleId || sceneId.startsWith(`${moduleId}_`) || sceneId.endsWith(`_${moduleId}`)) {
        const strategy = splatScene.strategy;
        if (!strategy) return;
        try {
          // 通过策略获取渲染 mesh 并更新
          // 不同策略实现不同，这里使用通用的 scene 对象查找
          const matches: THREE.Object3D[] = [];
          this.scene.traverse((obj: THREE.Object3D) => {
            if (obj.name && (obj.name === moduleId || obj.name.includes(moduleId))) {
              matches.push(obj);
            }
          });
          matches.forEach((obj) => {
            obj.position.set(position[0], position[1], position[2]);
            obj.rotation.set(rotation[0], rotation[1], rotation[2]);
            obj.scale.set(scale[0], scale[1], scale[2]);
          });
        } catch (e) {
          console.warn(`⚠️ updateModuleTransform: 无法更新渲染 mesh (moduleId=${moduleId})`, e);
        }
      }
    });

    return true;
  }



  /**
   * 注册模块位置变化回调（当人物进入/离开某个模块时触发）
   * @param callback 回调函数，参数为当前所在模块信息，为 null 表示人物不在任何模块内
   */
  onModuleLocationChange(callback: ModuleLocationChangeCallback | null): void {
    this.moduleLocationChangeCallback = callback;
    // 注册后立即执行一次位置检测，确保当前所在模块信息能立刻通知到外部
    if (callback) {
      this.detectCurrentModule(true);
    }
  }

  /**
   * 设置高斯泼溅边界方块在 y 轴上的偏移量，并重绘
   */
  setGaussianBoundsYOffset(yOffset: number): void {
    this.boundsYOffset = yOffset;
    // 如果当前正在显示边界，则重绘
    if (this.boundsVisible) {
      this.showModuleBounds();
    }
  }

  /**
   * 设置高斯泼溅地块边界可视化
   */
  setGaussianBoundsVisible(visible: boolean): void {
    this.boundsVisible = visible;
    if (visible) {
      this.showModuleBounds();
      // 注册世界偏移变化后的刷新回调
      this.strategyManager?.setOnBoundsRefreshCallback(() => {
        if (this.boundsVisible) {
          this.showModuleBounds();
        }
      });
    } else {
      this.hideModuleBounds();
      // 清除刷新回调
      this.strategyManager?.setOnBoundsRefreshCallback(null);
    }
  }

  /**
   * 显示所有地块的边界线框
   */
  showModuleBounds(): void {
    // 先清除已有的可视化
    this.hideModuleBounds();

    const boundsData = this.strategyManager?.getModuleBoundsData();
    if (!boundsData || boundsData.length === 0) return;

    this.boundsDebugGroup = new THREE.Group();
    this.boundsDebugGroup.name = 'ModuleBoundsDebug';

    // 获取人物当前 y 坐标，用于绘制齐平线框和标签
    const characterY = this.physicsWorldManager?.getCharacterPosition()?.y ?? 0;

    // 插入一个不可见的辅助 Mesh，它会在所有边界对象之前渲染，
    // 利用 onBeforeRender 回调清除深度缓冲区，
    // 这样后续的方块和线框不会被高斯泼溅的深度遮挡，
    // 同时方块之间仍保持正确的前后遮挡关系（depthTest: true）。
    const depthClearHelper = new THREE.Mesh(
      new THREE.BufferGeometry(), // 空几何体，不会渲染任何像素
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    depthClearHelper.name = 'DepthClearHelper';
    depthClearHelper.renderOrder = 1001; // 确保在所有边界对象之前渲染
    depthClearHelper.frustumCulled = false; // 始终触发渲染（不被视锥剔除）
    depthClearHelper.onBeforeRender = (renderer) => {
      renderer.clearDepth();
    };
    this.boundsDebugGroup.add(depthClearHelper);

    boundsData.forEach((data, moduleIndex) => {
      const { moduleId, center: offsetCenter, halfWidth, halfHeight, halfDepth } = data;

      const hw = halfWidth;
      const hh = halfHeight;
      const hd = halfDepth;

      // 底面4个顶点（z轴下半部分：从 -hd 到 0）
      const yOff = this.boundsYOffset;
      const b0 = new THREE.Vector3(offsetCenter.x - hw, yOff - hh, offsetCenter.z - hd);
      const b1 = new THREE.Vector3(offsetCenter.x + hw, yOff - hh, offsetCenter.z - hd);
      const b2 = new THREE.Vector3(offsetCenter.x + hw, yOff - hh, offsetCenter.z + hd);
      const b3 = new THREE.Vector3(offsetCenter.x - hw, yOff - hh, offsetCenter.z + hd);

      // 顶面4个顶点（z轴下半部分：从 -hd 到 0）
      const t0 = new THREE.Vector3(offsetCenter.x - hw, yOff + hh, offsetCenter.z - hd);
      const t1 = new THREE.Vector3(offsetCenter.x + hw, yOff + hh, offsetCenter.z - hd);
      const t2 = new THREE.Vector3(offsetCenter.x + hw, yOff + hh, offsetCenter.z + hd);
      const t3 = new THREE.Vector3(offsetCenter.x - hw, yOff + hh, offsetCenter.z + hd);

      // 用 12 条线段绘制完整的长方体边框，每条使用同色系临近色
      const edges = [
        [b0, b1],
        [b1, b2],
        [b2, b3],
        [b3, b0], // 底面
        [t0, t1],
        [t1, t2],
        [t2, t3],
        [t3, t0], // 顶面
        [b0, t0],
        [b1, t1],
        [b2, t2],
        [b3, t3], // 竖直连线
      ];

      const colorIndex = moduleIndex % GaussianSplattingManager.boundColors.length;
      const baseColor = GaussianSplattingManager.boundColors[colorIndex];
      // 生成 12 个临近色相变体（已交错排列），每条边颜色不同
      const colorVariants = GaussianSplattingManager.generateColorVariants(baseColor, edges.length);

      edges.forEach(([start, end], edgeIndex) => {
        const edgeGeometry = new LineSegmentsGeometry();
        edgeGeometry.setPositions([start.x, start.y, start.z, end.x, end.y, end.z]);
        const edgeMaterial = new LineMaterial({
          color: colorVariants[edgeIndex],
          linewidth: 3,
          resolution: new THREE.Vector2(window.innerWidth, window.innerHeight),
        });
        const edgeLines = new LineSegments2(edgeGeometry, edgeMaterial);
        edgeLines.name = `ModuleBound_${moduleId}`;
        edgeLines.renderOrder = 1001;
        edgeLines.computeLineDistances();
        this.boundsDebugGroup!.add(edgeLines);
      });

      // 记录模块颜色映射
      this.moduleColorMap.set(
        moduleId,
        `#${GaussianSplattingManager.boundColors[colorIndex].toString(16).padStart(6, '0')}`,
      );
    });

    // 缓存 boundsData 用于每帧高亮检测
    this.cachedBoundsData = boundsData;
    this.scene.add(this.boundsDebugGroup);
    console.log(`📐 已绘制 ${boundsData.length} 个地块边界`);

    // 立即执行一次高亮检测，避免初次显示时所有模块都是全亮状态
    this.updateBoundsHighlight(true);
  }

  /**
   * 隐藏地块边界可视化
   */
  hideModuleBounds(): void {
    if (this.boundsDebugGroup) {
      this.boundsDebugGroup.traverse((child) => {
        if (child instanceof THREE.Line) {
          child.geometry.dispose();
          if (child.material instanceof THREE.Material) {
            child.material.dispose();
          }
        }
        if (child instanceof LineSegments2) {
          child.geometry.dispose();
          if (child.material instanceof LineMaterial) {
            child.material.dispose();
          }
        }
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (child.material instanceof THREE.Material) {
            child.material.dispose();
          }
        }
        if (child instanceof THREE.Sprite) {
          if (child.material.map) {
            child.material.map.dispose();
          }
          child.material.dispose();
        }
      });
      this.scene.remove(this.boundsDebugGroup);
      this.boundsDebugGroup = null;
    }
    this.cachedBoundsData = null;
    this.currentHorizModuleIds.clear();
    this.insideModuleIdForBounds = null;
    this.moduleColorMap.clear();
    this.moduleLabelSprites.clear();
    this.lastPreloadStatesSnapshot = '';
  }

  /**
   * 清理管理器资源
   */
  dispose(): void {
    console.log('开始清理GaussianSplatsManager');
    this.hideModuleBounds();
    this.disposeAllScenes();
    this.strategyManager?.dispose();
    this.splatScenes.clear();
  }

  /**
   * 使用策略模式加载场景
   * @param sceneId 场景ID
   * @param config 场景配置
   */
  private async loadWithStrategy(sceneId: string, config: SplatConfig): Promise<void> {
    console.log('使用策略模式加载场景');

    // 使用策略管理器加载
    const strategy = await this.strategyManager?.createStrategy(config);

    if (!strategy) {
      // throw new Error('Failed to create strategy');
      return;
    }

    // 创建场景记录
    const splatScene: GaussianSplatScene = {
      id: sceneId,
      config,
      isLoaded: true,
      strategy, // 保存策略引用
    };

    this.splatScenes.set(sceneId, splatScene);
    await strategy.load();

    // 加载完成后，检查 viewer 是否为 PlayCanvas 组件并注册到预渲染列表
    const viewer = strategy.getViewer();
    if (viewer && typeof (viewer as any).renderFrame === 'function') {
      this.registerPlayCanvasComponent(viewer);
      console.log(`[GaussianSplattingManager] PlayCanvas 组件已注册到预渲染列表: ${sceneId}`);
    }
  }

  /**
   * 检测相机位于哪个地块中，并更新高亮状态
   *
   * 规则：
   * - 用户所在模块：保持当前的边框绘制方式（12条边高亮） + 齐平水平线框
   * - 用户不在的模块：仅绘制齐平水平线框（边框完全隐藏）
   * - 人物不在任何模块中：不创建任何线框
   */
  private updateBoundsHighlight(forceUpdate = false): void {
    if (!this.cachedBoundsData || (!this.physicsWorldManager && !this.positionProvider) || !this.boundsDebugGroup) return;

    // 优先使用 positionProvider（创造模式），否则使用角色位置
    const userPos = this.positionProvider
      ? this.positionProvider()
      : this.physicsWorldManager!.getCharacterPosition();

    // 用户移动距离小于阈值时跳过更新，避免每帧遍历（forceUpdate 时跳过节流）
    if (!forceUpdate && userPos.distanceTo(this.lastHighlightUserPos) < 0.5) return;
    this.lastHighlightUserPos.copy(userPos);

    let insideModuleId: string | null = null;

    for (const data of this.cachedBoundsData) {
      // 创造模式（有 positionProvider）使用 XZ 平面检测，忽略 Y 轴
      const isInside = this.positionProvider
        ? this.isInsideModuleXZ(userPos, data)
        : this.isInsideModule(userPos, data);
      if (isInside) {
        insideModuleId = data.moduleId;
        break;
      }
    }

    // 管理人物齐平水平线框：
    // - 人物在某个模块中时，为所有模块绘制齐平水平线框
    // - 人物不在任何模块中时，不创建任何线框
    // 注意：必须先调用 updateHorizHighlight（此时 insideModuleIdForBounds 还是旧值），
    // 这样才能正确检测模块切换并重建齐平线框
    this.updateHorizHighlight(insideModuleId, userPos.y);

    // 更新记录当前人物所在模块（在 updateHorizHighlight 之后更新）
    this.insideModuleIdForBounds = insideModuleId;

    // 遍历所有子对象，更新材质
    // 为每个模块维护一个 edgeIndex 计数器，高亮时给每条线段分配不同的临近色变体
    const moduleEdgeCounters = new Map<string, number>();
    this.boundsDebugGroup.traverse((child) => {
      // 更新线框（排除人物齐平线框）
      if (
        child instanceof LineSegments2 &&
        child.name.startsWith('ModuleBound_') &&
        !child.name.startsWith('ModuleBoundHoriz_')
      ) {
        const childModuleId = child.name.replace('ModuleBound_', '');
        const isHighlighted = childModuleId === insideModuleId;
        const mat = child.material as LineMaterial;
        if (isHighlighted) {
          // 用户所在模块：保持当前的边框绘制方式，恢复临近色变体颜色，每条边不同
          const edgeIdx = moduleEdgeCounters.get(childModuleId) ?? 0;
          moduleEdgeCounters.set(childModuleId, edgeIdx + 1);
          const baseColorHex = this.moduleColorMap.get(childModuleId);
          const baseColor = baseColorHex ? parseInt(baseColorHex.replace('#', ''), 16) : 0xffffff;
          const variants = GaussianSplattingManager.generateColorVariants(baseColor, 12);
          mat.color.set(variants[edgeIdx % 12]);
          mat.linewidth = 5;
          mat.opacity = 1.0;
          mat.transparent = false;
          mat.visible = true; // 恢复可见（从非高亮状态切换回来时需要）
          child.visible = true;
        } else {
          // 用户不在的模块：边框完全隐藏（仅显示齐平水平线框）
          child.visible = false;
        }
        mat.needsUpdate = true;
      }
    });
  }

  /**
   * 管理人物齐平的水平线框：
   * - 人物在某个模块中时，为所有模块绘制齐平水平线框
   *   - 用户所在模块的齐腰方框颜色与该模块边框保持同一色系临近色
   *   - 用户不在的模块，仅绘制齐平水平线框，颜色使用该模块同色系临近色
   * - 人物不在任何模块中时，不创建任何线框
   * - 人物在同一模块内上下移动时，更新齐平线框的 y 位置
   */
  private updateHorizHighlight(insideModuleId: string | null, characterY: number): void {
    if (!this.boundsDebugGroup || !this.cachedBoundsData) return;

    // 如果人物不在任何模块中，移除所有齐平线框和标签
    if (!insideModuleId) {
      this.removeAllHorizLines();
      this.removeAllModuleLabels();
      return;
    }

    // 计算当前需要绘制齐平线框的模块ID集合（所有模块）
    const targetModuleIds = new Set(this.cachedBoundsData.map((d) => d.moduleId));

    // 如果人物所在模块没有变化，只需更新所有齐平线框的 y 位置
    if (insideModuleId === this.insideModuleIdForBounds && this.currentHorizModuleIds.size > 0) {
      // 检查是否需要增减模块（cachedBoundsData 可能因为刷新而变化）
      const needsRebuild =
        targetModuleIds.size !== this.currentHorizModuleIds.size ||
        [...targetModuleIds].some((id) => !this.currentHorizModuleIds.has(id));
      if (!needsRebuild) {
        // 仅更新 y 位置
        this.cachedBoundsData.forEach((data) => {
          let horizEdgeIdx = 0;
          this.boundsDebugGroup!.traverse((child) => {
            if (child instanceof LineSegments2 && child.name === `ModuleBoundHoriz_${data.moduleId}`) {
              this.updateHorizLineY(child, data.moduleId, characterY, horizEdgeIdx);
              horizEdgeIdx++;
            }
          });
        });
        return;
      }
    }

    // 移除旧的所有齐平线框
    this.removeAllHorizLines();

    // 为所有模块创建齐平水平线框
    this.cachedBoundsData.forEach((data, moduleIndex) => {
      const { moduleId, center: offsetCenter, halfWidth: hw, halfDepth: hd } = data;

      // 在人物齐平的 y 位置创建水平线框，使用内缩（类似 CSS outline-offset 负值）避免重叠
      const horizY = characterY;
      // 每个模块按比例向内缩进不同距离，形成嵌套内轮廓效果
      const minHalf = Math.min(hw, hd);
      const inset = Math.min(moduleIndex * minHalf * 0.0001, minHalf * 0.8);
      const h0 = new THREE.Vector3(offsetCenter.x - hw + inset, horizY, offsetCenter.z - hd + inset);
      const h1 = new THREE.Vector3(offsetCenter.x + hw - inset, horizY, offsetCenter.z - hd + inset);
      const h2 = new THREE.Vector3(offsetCenter.x + hw - inset, horizY, offsetCenter.z + hd - inset);
      const h3 = new THREE.Vector3(offsetCenter.x - hw + inset, horizY, offsetCenter.z + hd - inset);

      const horizEdges = [
        [h0, h1],
        [h1, h2],
        [h2, h3],
        [h3, h0],
      ];

      // 使用该模块同色系临近色，与边框保持同一色系
      // 优先从 moduleColorMap 获取该模块的基础色（与边框一致），否则回退到 boundColors
      const baseColorHex = this.moduleColorMap.get(moduleId);
      const baseColor = baseColorHex
        ? parseInt(baseColorHex.replace('#', ''), 16)
        : GaussianSplattingManager.boundColors[moduleIndex % GaussianSplattingManager.boundColors.length];
      // 生成 16 个临近色变体（12条边框 + 4条齐平线），齐平线框使用第 13~16 个变体，确保与边框同色系
      const allVariants = GaussianSplattingManager.generateColorVariants(baseColor, 16);
      const horizColorVariants = allVariants.slice(12, 16);

      const isInsideThis = moduleId === insideModuleId;

      horizEdges.forEach(([start, end], edgeIndex) => {
        const horizGeometry = new LineSegmentsGeometry();
        horizGeometry.setPositions([start.x, start.y, start.z, end.x, end.y, end.z]);
        const horizMaterial = new LineMaterial({
          color: horizColorVariants[edgeIndex],
          linewidth: isInsideThis ? 5 : 1,
          resolution: new THREE.Vector2(window.innerWidth, window.innerHeight),
          transparent: !isInsideThis,
          opacity: isInsideThis ? 1.0 : 1,
        });
        const horizLines = new LineSegments2(horizGeometry, horizMaterial);
        horizLines.name = `ModuleBoundHoriz_${moduleId}`;
        horizLines.renderOrder = 1001 + moduleIndex; // 内层模块 renderOrder 更高，渲染在上方
        horizLines.computeLineDistances();
        this.boundsDebugGroup!.add(horizLines);
      });

      this.currentHorizModuleIds.add(moduleId);
    });
  }

  /**
   * 移除所有模块的齐平水平线框
   */
  private removeAllHorizLines(): void {
    if (!this.boundsDebugGroup) return;
    const toRemove: THREE.Object3D[] = [];
    this.boundsDebugGroup.traverse((child) => {
      if (child.name.startsWith('ModuleBoundHoriz_')) {
        toRemove.push(child);
      }
    });
    toRemove.forEach((obj) => {
      if (obj instanceof LineSegments2) {
        obj.geometry.dispose();
        if (obj.material instanceof LineMaterial) {
          obj.material.dispose();
        }
      }
      this.boundsDebugGroup!.remove(obj);
    });
    this.currentHorizModuleIds.clear();
  }

  /**
   * 创建 Canvas 纹理 Sprite 文字标签
   * @param text 显示文本
   * @param color 文本颜色（CSS 格式）
   * @param bgColor 背景颜色（CSS 格式）
   */
  private createTextSprite(text: string, color: string, bgColor: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const fontSize = 48;
    const padding = 16;

    ctx.font = `bold ${fontSize}px Arial`;
    const metrics = ctx.measureText(text);
    const textWidth = metrics.width;

    canvas.width = textWidth + padding * 2;
    canvas.height = fontSize + padding * 2;

    // 背景圆角矩形
    ctx.fillStyle = bgColor;
    const radius = 8;
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(canvas.width - radius, 0);
    ctx.quadraticCurveTo(canvas.width, 0, canvas.width, radius);
    ctx.lineTo(canvas.width, canvas.height - radius);
    ctx.quadraticCurveTo(canvas.width, canvas.height, canvas.width - radius, canvas.height);
    ctx.lineTo(radius, canvas.height);
    ctx.quadraticCurveTo(0, canvas.height, 0, canvas.height - radius);
    ctx.lineTo(0, radius);
    ctx.quadraticCurveTo(0, 0, radius, 0);
    ctx.closePath();
    ctx.fill();

    // 文字
    ctx.font = `bold ${fontSize}px Arial`;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      sizeAttenuation: true,
    });
    const sprite = new THREE.Sprite(material);
    // 根据 canvas 宽高比设置 sprite 尺寸（世界坐标单位）
    const aspect = canvas.width / canvas.height;
    const spriteHeight = 1.2;
    sprite.scale.set(spriteHeight * aspect, spriteHeight, 1);
    sprite.renderOrder = 1100;
    return sprite;
  }

  /**
   * 更新地块名称和预加载状态标签
   * 在地块边界中心，与人物齐平的高度显示文字
   */
  private updateModuleLabels(characterY?: number): void {
    if (!this.boundsDebugGroup || !this.cachedBoundsData || !characterY) return;

    // 获取预加载状态
    const preloadStates = this.strategyManager?.getPreloadStates() ?? null;

    // 构建当前状态快照用于比较
    const currentSnapshot = preloadStates
      ? JSON.stringify(Array.from(preloadStates.entries()).sort())
      : '';

    // 检测状态是否有变化（如果无变化且标签已存在，只更新 Y 位置）
    const stateChanged = currentSnapshot !== this.lastPreloadStatesSnapshot;
    this.lastPreloadStatesSnapshot = currentSnapshot;

    for (const data of this.cachedBoundsData) {
      const { moduleId, moduleName, center: offsetCenter } = data;
      const existingSprite = this.moduleLabelSprites.get(moduleId);

      if (stateChanged || !existingSprite) {
        // 状态变化或标签不存在，重建标签
        if (existingSprite) {
          // 清理旧 sprite
          if (existingSprite.material.map) existingSprite.material.map.dispose();
          existingSprite.material.dispose();
          this.boundsDebugGroup!.remove(existingSprite);
        }

        // 确定预加载状态文本和颜色
        const state = preloadStates?.get(moduleId) ?? 'none';
        let statusText = '';
        let bgColor = 'rgba(0, 0, 0, 0.7)';
        let textColor = '#ffffff';
        if (state === 'preloading') {
          statusText = ' [预加载中...]';
          bgColor = 'rgba(255, 153, 0, 0.85)';
          textColor = '#ffffff';
        } else if (state === 'preloaded') {
          statusText = ' [已预加载]';
          bgColor = 'rgba(0, 180, 80, 0.85)';
          textColor = '#ffffff';
        }

        const displayText = `${moduleName}${statusText}`;
        const sprite = this.createTextSprite(displayText, textColor, bgColor);
        sprite.name = `ModuleLabel_${moduleId}`;
        sprite.position.set(offsetCenter.x, characterY + 0.5, offsetCenter.z);
        this.boundsDebugGroup!.add(sprite);
        this.moduleLabelSprites.set(moduleId, sprite);
      } else {
        // 仅更新 Y 位置
        existingSprite.position.y = characterY + 0.5;
      }
    }
  }

  /**
   * 移除所有地块标签 Sprites
   */
  private removeAllModuleLabels(): void {
    if (!this.boundsDebugGroup) return;
    this.moduleLabelSprites.forEach((sprite) => {
      if (sprite.material.map) sprite.material.map.dispose();
      sprite.material.dispose();
      this.boundsDebugGroup!.remove(sprite);
    });
    this.moduleLabelSprites.clear();
    this.lastPreloadStatesSnapshot = '';
  }

  /**
   * 更新已有齐平线框中某条线段的坐标（当人物在同一模块内上下移动时）
   * 使用内缩方式（类似 CSS outline-offset 负值），所有线框在同一 y 高度
   * @param horizLine 要更新的线段对象
   * @param moduleId 模块 ID
   * @param characterY 人物当前 y 坐标
   * @param edgeIndex 该线段在齐平线框中的索引（0~3），对应 h0→h1, h1→h2, h2→h3, h3→h0
   */
  private updateHorizLineY(horizLine: LineSegments2, moduleId: string, characterY: number, edgeIndex: number): void {
    const moduleData = this.cachedBoundsData?.find((d) => d.moduleId === moduleId);
    if (!moduleData) return;

    // 使用内缩方式（与 updateHorizHighlight 创建时保持一致）
    const moduleIndex = this.cachedBoundsData?.findIndex((d) => d.moduleId === moduleId) ?? 0;
    const horizY = characterY;

    const { center: offsetCenter, halfWidth: hw, halfDepth: hd } = moduleData;

    // 计算内缩距离（与 updateHorizHighlight 中创建时保持一致）
    const minHalf = Math.min(hw, hd);
    const inset = Math.min(moduleIndex * minHalf * 0.0001, minHalf * 0.8);

    // 4 条齐平线的端点定义（与 updateHorizHighlight 中创建时保持一致）
    const corners = [
      new THREE.Vector3(offsetCenter.x - hw + inset, horizY, offsetCenter.z - hd + inset), // h0
      new THREE.Vector3(offsetCenter.x + hw - inset, horizY, offsetCenter.z - hd + inset), // h1
      new THREE.Vector3(offsetCenter.x + hw - inset, horizY, offsetCenter.z + hd - inset), // h2
      new THREE.Vector3(offsetCenter.x - hw + inset, horizY, offsetCenter.z + hd - inset), // h3
    ];
    const start = corners[edgeIndex];
    const end = corners[(edgeIndex + 1) % 4];

    const positions = [start.x, start.y, start.z, end.x, end.y, end.z];

    (horizLine.geometry as LineSegmentsGeometry).setPositions(positions);
    horizLine.computeLineDistances();
  }

  /**
   * 检测人物当前所在模块，并在模块变化时通知外部 Vue 层
   * 独立于边界可视化，只要注册了回调就会生效
   */
  private detectCurrentModule(forceNotify = false): void {
    if (!this.physicsWorldManager && !this.positionProvider) return;

    // 获取模块边界数据（优先使用缓存的，没有则实时获取）
    const boundsData = this.cachedBoundsData || this.strategyManager?.getModuleBoundsData();
    if (!boundsData || boundsData.length === 0) return;

    // 优先使用 positionProvider（创造模式），否则使用角色位置
    const userPos = this.positionProvider
      ? this.positionProvider()
      : this.physicsWorldManager!.getCharacterPosition();

    // 节流：人物移动距离不足时跳过（forceNotify 时跳过节流）
    if (!forceNotify && userPos.distanceTo(this.lastDetectUserPos) < 0.5) return;
    this.lastDetectUserPos.copy(userPos);

    let insideModuleId: string | null = null;
    for (const data of boundsData) {
      // 创造模式（有 positionProvider）使用 XZ 平面检测，忽略 Y 轴
      const isInside = this.positionProvider
        ? this.isInsideModuleXZ(userPos, data)
        : this.isInsideModule(userPos, data);
      if (isInside) {
        insideModuleId = data.moduleId;
        break;
      }
    }

    // 模块变化时通知外部
    if (forceNotify || insideModuleId !== this.moduleHeadCurrentModuleId) {
      this.moduleHeadCurrentModuleId = insideModuleId;

      // 如果没有缓存颜色映射且 boundsData 可用，临时构建颜色映射
      if (this.moduleColorMap.size === 0 && boundsData.length > 0) {
        this.buildModuleColorMap(boundsData);
      }

      this.notifyModuleLocationChange();
    }
  }

  /**
   * 根据 boundsData 构建模块颜色映射
   */
  private buildModuleColorMap(
    boundsData: Array<{
      moduleId: string;
      moduleName: string;
      center: THREE.Vector3;
      halfWidth: number;
      halfHeight: number;
      halfDepth: number;
    }>,
  ): void {
    boundsData.forEach((data, index) => {
      if (!this.moduleColorMap.has(data.moduleId)) {
        const colorIndex = index % GaussianSplattingManager.boundColors.length;
        this.moduleColorMap.set(
          data.moduleId,
          `#${GaussianSplattingManager.boundColors[colorIndex].toString(16).padStart(6, '0')}`,
        );
      }
    });
  }

  /**
   * 判断指定位置是否在模块的 AABB 包围盒内
   * @param position 待检测的世界坐标位置
   * @param moduleData 模块边界数据（中心点和半尺寸）
   * @returns 是否在包围盒内
   */
  private isInsideModule(
    position: THREE.Vector3,
    moduleData: { center: THREE.Vector3; halfWidth: number; halfHeight: number; halfDepth: number },
  ): boolean {
    const { center, halfWidth, halfHeight, halfDepth } = moduleData;
    return (
      position.x >= center.x - halfWidth &&
      position.x <= center.x + halfWidth &&
      position.y >= center.y - halfHeight &&
      position.y <= center.y + halfHeight &&
      position.z >= center.z - halfDepth &&
      position.z <= center.z + halfDepth
    );
  }

  /**
   * 判断指定位置是否在模块的 XZ 平面范围内（忽略 Y 轴）
   * 用于创造模式：自由飞行相机可在任意高度飞行，不受模块 Y 范围限制
   */
  private isInsideModuleXZ(
    position: THREE.Vector3,
    moduleData: { center: THREE.Vector3; halfWidth: number; halfDepth: number },
  ): boolean {
    const { center, halfWidth, halfDepth } = moduleData;
    return (
      position.x >= center.x - halfWidth &&
      position.x <= center.x + halfWidth &&
      position.z >= center.z - halfDepth &&
      position.z <= center.z + halfDepth
    );
  }

  /**
   * 通知外部当前所在模块变化
   */
  private notifyModuleLocationChange(): void {
    if (!this.moduleLocationChangeCallback) return;

    if (!this.moduleHeadCurrentModuleId) {
      this.moduleLocationChangeCallback(null);
      return;
    }

    // 优先使用缓存的 boundsData，没有则实时获取
    const boundsData = this.cachedBoundsData || this.strategyManager?.getModuleBoundsData();
    if (!boundsData) {
      this.moduleLocationChangeCallback(null);
      return;
    }

    const moduleData = boundsData.find((d) => d.moduleId === this.moduleHeadCurrentModuleId);
    if (!moduleData) {
      this.moduleLocationChangeCallback(null);
      return;
    }

    const { moduleName } = moduleData;
    const isLoaded = this.isModuleLoaded(moduleName);
    const color = this.moduleColorMap.get(this.moduleHeadCurrentModuleId) || '#ffffff';

    this.moduleLocationChangeCallback({
      moduleId: this.moduleHeadCurrentModuleId,
      moduleName,
      isLoaded,
      color,
    });
  }
}
