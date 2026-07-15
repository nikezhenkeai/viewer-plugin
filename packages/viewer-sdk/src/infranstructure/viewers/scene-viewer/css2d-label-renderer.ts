import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

/**
 * CSS2D标签渲染器封装类
 * 管理CSS2DRenderer实例，处理渲染循环集成
 */
export class CSS2DLabelRenderer {
  private renderer: CSS2DRenderer;
  private container: HTMLElement | null = null;
  private isInitialized = false;

  constructor() {
    this.renderer = new CSS2DRenderer();
  }

  /**
   * 初始化渲染器
   * @param container 渲染器的DOM容器
   */
  public init(container: HTMLElement): void {
    if (this.isInitialized) {
      console.warn('⚠️ CSS2DLabelRenderer 已经初始化');
      return;
    }

    this.container = container;

    // 设置渲染器尺寸
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    // 配置渲染器DOM元素样式
    const { domElement } = this.renderer;
    domElement.style.position = 'absolute';
    domElement.style.top = '0px';
    domElement.style.left = '0px';
    domElement.style.pointerEvents = 'none'; // 容器不拦截鼠标事件，但内部元素可以
    domElement.style.zIndex = '1001'; // 确保在摇杆等UI元素之上（摇杆z-index为1000）

    // 添加到容器
    container.appendChild(domElement);

    this.isInitialized = true;
    console.log('✅ CSS2DLabelRenderer 初始化完成');
  }

  /**
   * 渲染标签
   * @param scene 场景
   * @param camera 相机
   */
  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.isInitialized) {
      return;
    }
    this.renderer.render(scene, camera);
  }

  /**
   * 调整渲染器尺寸
   * @param width 宽度
   * @param height 高度
   */
  public resize(width: number, height: number): void {
    if (!this.isInitialized) {
      return;
    }
    this.renderer.setSize(width, height);
  }

  /**
   * 获取渲染器DOM元素
   */
  public getDomElement(): HTMLElement {
    return this.renderer.domElement;
  }

  /**
   * 检查是否已初始化
   */
  public getIsInitialized(): boolean {
    return this.isInitialized;
  }

  /**
   * 销毁渲染器
   */
  public dispose(): void {
    if (!this.isInitialized) {
      return;
    }

    // 从容器中移除DOM元素
    if (this.container && this.renderer.domElement.parentNode) {
      this.container.removeChild(this.renderer.domElement);
    }

    this.container = null;
    this.isInitialized = false;
    console.log('🗑️ CSS2DLabelRenderer 已销毁');
  }
}
