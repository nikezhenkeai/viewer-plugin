import * as THREE from 'three';
import { GaussianSplatLoadStrategy } from './gaussian-splat-load-strategy';
import { SingleSceneStrategy } from './single-scene-strategy';
import { RegionReplaceStrategy } from './region-replace-strategy';
import { SplatConfig } from '../../../../types';
import { PhysicsWorldManager } from '../physics-world-manager';

/**
 * 策略类型枚举
 */
export enum GaussianSplatStrategyType {
  SingleScene = 'single-scene',
  RegionReplace = 'region-replace',
}

/**
 * 高斯泼溅策略管理器
 * 负责创建和管理不同的加载策略
 */
export class GaussianSplatStrategyManager {
  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private currentStrategy: GaussianSplatLoadStrategy | null = null;
  private strategyType: GaussianSplatStrategyType | null = null;
  private physicsWorldManager: PhysicsWorldManager | null = null;
  private autoLoadEnabled: boolean;
  private camera?: THREE.Camera;
  private sceneManager?: { pauseAnimate: () => void; resumeAnimate: () => void };

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    physicsWorldManager?: PhysicsWorldManager,
    autoLoadEnabled?: boolean,
    camera?: THREE.Camera,
    sceneManager?: { pauseAnimate: () => void; resumeAnimate: () => void },
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.physicsWorldManager = physicsWorldManager || null;
    this.autoLoadEnabled = autoLoadEnabled ?? true;
    this.camera = camera;
    this.sceneManager = sceneManager;
  }

  /**
   * 根据配置自动创建策略
   */
  createStrategy(config: SplatConfig): GaussianSplatLoadStrategy {
    // 如果已有策略，先卸载
    if (this.currentStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.dispose();
      this.currentStrategy = null;
    }
    // 根据配置判断使用哪种策略
    if (config.singleSceneConfigPath) {
      console.log('使用 SingleSceneStrategy');
      this.strategyType = GaussianSplatStrategyType.SingleScene;
      this.currentStrategy = new SingleSceneStrategy(this.scene, this.renderer, config);
      return this.currentStrategy;
    }
    if (config.regionReplaceConfigPath) {
      console.log('使用 RegionReplaceStrategy');
      this.strategyType = GaussianSplatStrategyType.RegionReplace;
      // 传递 PhysicsWorldManager / camera / sceneManager 给 RegionReplaceStrategy
      this.currentStrategy = new RegionReplaceStrategy(
        this.scene,
        this.renderer,
        config,
        this.physicsWorldManager || undefined,
        this.autoLoadEnabled,
        this.camera,
        this.sceneManager,
      );

      return this.currentStrategy!;
    }
    throw new Error('No valid strategy config found. Please provide singleSceneConfigPath or regionReplaceConfigPath');
  }

  setEnablePreloadNearest(enable: boolean): void {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.setEnablePreloadNearest(enable);
    }
  }

  /**
   * 设置位置提供者（透传给 RegionReplaceStrategy）
   * 用于创造模式下以相机位置替代角色位置作为区域检测触发源
   */
  setPositionProvider(provider: (() => THREE.Vector3) | null): void {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.setPositionProvider(provider);
    }
  }

  /**
   * 更新当前策略
   */
  update(): void {
    if (this.currentStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.update();
    }
  }

  /**
   * 获取当前策略
   */
  getCurrentStrategy(): GaussianSplatLoadStrategy | null {
    return this.currentStrategy;
  }

  /**
   * 获取当前策略类型
   */
  getStrategyType(): GaussianSplatStrategyType | null {
    return this.strategyType;
  }

  /**
   * 获取viewer实例
   */
  getViewer(): any {
    return (this.currentStrategy as RegionReplaceStrategy)?.getViewer();
  }

  /**
   * 获取当前策略中所有活跃的 viewer 实例
   */
  getAllViewers(): any[] {
    return this.currentStrategy?.getAllViewers() || [];
  }

  /**
   * 获取当前策略的模块边界数据（供外部可视化使用）
   */
  getModuleBoundsData(): Array<{
    moduleId: string;
    moduleName: string;
    center: THREE.Vector3;
    halfWidth: number;
    halfHeight: number;
    halfDepth: number;
  }> | null {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      return (this.currentStrategy as RegionReplaceStrategy)?.getModuleBoundsData();
    }
    return null;
  }

  /**
   * 获取各模块的预加载状态（供可视化使用）
   */
  getPreloadStates(): Map<string, 'preloading' | 'preloaded' | 'none'> | null {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      return (this.currentStrategy as RegionReplaceStrategy)?.getPreloadStates();
    }
    return null;
  }

  /**
   * 设置边界可视化刷新回调（当世界偏移变化后触发）
   */
  setOnBoundsRefreshCallback(callback: (() => void) | null): void {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.setOnBoundsRefreshCallback(callback);
    }
  }

  /** 设置 World Origin Rebase 偏移变化回调 */
  setOnWorldOffsetChangedCallback(
    callback: ((deltaOffset: THREE.Vector3, totalWorldOffset: THREE.Vector3) => void) | null,
  ): void {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.setOnWorldOffsetChangedCallback(callback);
    }
  }

  /**
   * 设置角色位置（用于RegionReplaceStrategy）
   */
  setCharacterPosition(position: THREE.Vector3): void {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.setCharacterPosition(position);
    }
  }

  /**
   * 设置是否启用自动加载（根据用户位置自动加载/卸载模块）
   * @deprecated 使用构造函数中的 autoLoadEnabled 参数代替
   */
  setAutoLoadEnabled(enabled: boolean): void {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.setAutoLoadEnabled(enabled);
    }
  }

  /**
   * 获取自动加载状态
   */
  getAutoLoadEnabled(): boolean {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      return (this.currentStrategy as RegionReplaceStrategy)?.getAutoLoadEnabled();
    }
    return true;
  }

  /**
   * 手动加载指定模块的高斯泼溅场景
   * @param moduleName 模块名称
   */
  async manualLoadModule(moduleName: string): Promise<void> {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      await (this.currentStrategy as RegionReplaceStrategy)?.manualLoadModule(moduleName);
    }
  }

  /**
   * 手动卸载指定模块的高斯泼溅场景
   * @param moduleName 模块名称
   */
  manualUnloadModule(moduleName: string): void {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.manualUnloadModule(moduleName);
    }
  }

  /**
   * 获取指定模块是否已加载
   */
  isModuleLoaded(moduleName: string): boolean {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      return (this.currentStrategy as RegionReplaceStrategy)?.isModuleLoaded(moduleName);
    }
    return false;
  }

  /**
   * 获取所有模块列表
   */
  getModules(): any[] {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      return (this.currentStrategy as RegionReplaceStrategy)?.getModules();
    }
    return [];
  }

  /**
   * 获取当前世界偏移量（仅 RegionReplaceStrategy 启用 World Origin Rebase 时有效）
   * 未启用 / 非 RegionReplace 策略时返回 (0, 0, 0)
   *
   * 用于调试面板对照 "渲染坐标 / 真实世界坐标" 之间的差值
   */
  getWorldOffset(): THREE.Vector3 {
    if (this.currentStrategy instanceof RegionReplaceStrategy) {
      return (this.currentStrategy as RegionReplaceStrategy).getWorldOffset();
    }
    return new THREE.Vector3();
  }

  /**
   * 清理资源
   */
  dispose(): void {
    if (this.currentStrategy) {
      (this.currentStrategy as RegionReplaceStrategy)?.dispose();
      this.currentStrategy = null;
    }
    this.strategyType = null;
  }
}
