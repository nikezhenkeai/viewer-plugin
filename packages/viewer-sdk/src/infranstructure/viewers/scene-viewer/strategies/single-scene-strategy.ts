import * as THREE from 'three';
import { GaussianSplatLoadStrategy } from './gaussian-splat-load-strategy';
import { SplatConfig } from '../../../../types';
import { GaussianComponent } from '../components/gaussian-component';

/**
 * 单场景加载策略
 * 只创建一个viewer，加载一个scene，使用config.transform作为场景变换
 * 加载模式由 SparkComponent 内部自动判断：
 * - 普通模式：一次性下载完整文件（PackedSplats + SplatMesh）
 * - Streaming LOD 模式：按需分级加载 .rad 文件（PagedSplats + SplatMesh paged）
 */
export class SingleSceneStrategy extends GaussianSplatLoadStrategy {
  private renderer: THREE.WebGLRenderer | null = null;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, config: SplatConfig) {
    super(scene, config);
    this.renderer = renderer;
  }

  /**
   * 加载场景
   */
  async load(): Promise<void> {
    try {
      // 1. 创建viewer组件（GaussianComponent.create 内部确保 SparkRenderer 初始化）
      this.viewer = await GaussianComponent.create(
        this.config.gaussianComponentType,
        this.config,
        this.scene,
        this.renderer!,
      );

      if (!this.viewer) {
        throw new Error('Failed to create viewer');
      }

      // 2. 添加场景（SparkComponent.addScene 内部自动判断是否走 Streaming LOD 路径）
      await this.viewer.addScene(this.config.singleSceneConfigPath!, {
        position: this.config.transform.position,
        rotation: this.config.transform.rotation,
        scale: this.config.transform.scale,
        paged: this.config.sparkOption?.paged,
        showLoadingUI: this.config.showLoadingUI,
        onProgress: (progress: number) => {
          this.config.onFirstSceneProgress?.(this.config.singleSceneConfigPath!, progress);
          this.config.onScenesProgress?.(this.config.singleSceneConfigPath!, progress);
        },
      });

      console.log('SingleSceneStrategy: 场景加载完成');
    } catch (error) {
      console.error('SingleSceneStrategy: 加载失败', error);
      this.dispose();
      throw error;
    }
  }

  /**
   * 卸载场景
   */
  dispose(): void {
    console.log('SingleSceneStrategy: 开始卸载');

    GaussianComponent.stopFPSMonitoring();

    if (this.viewer) {
      this.viewer.dispose();
      this.viewer = null;
    }

    console.log('SingleSceneStrategy: 卸载完成');
  }

  /**
   * 更新策略（单场景策略不需要动态更新）
   */
  update(): void {
    // 单场景策略不需要每帧更新
    // Streaming LOD 模式下 SparkRenderer 会自动驱动分页获取
  }
}
