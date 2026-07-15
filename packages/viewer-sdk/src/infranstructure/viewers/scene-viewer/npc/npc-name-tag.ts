import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

/**
 * NPC名称标签配置接口
 */
export interface NPCNameTagConfig {
  /** 显示的名称 */
  name: string;
  /** 字体大小，默认 '14px' */
  fontSize?: string;
  /** 文字颜色，默认 '#ffffff' */
  color?: string;
  /** 背景颜色，默认 'rgba(0, 0, 0, 0.6)' */
  backgroundColor?: string;
  /** 标签在Y轴的偏移量（相对于NPC模型顶部），默认 0.3 */
  offsetY?: number;
  /** 是否显示，默认 true */
  visible?: boolean;
}

/**
 * NPC名称标签组件
 * 使用CSS2DObject实现2D标签在3D场景中的渲染
 * 同时支持显示交互提示
 */
export class NPCNameTag {
  private label: CSS2DObject;
  private labelDiv: HTMLDivElement;
  private nameSpan: HTMLSpanElement;
  private hintSpan: HTMLSpanElement;
  private config: Required<NPCNameTagConfig>;
  private isHintVisible = false;
  private hintText = '';
  private animationFrame: number | null = null;

  // 点击回调
  private onHintClickCallback?: () => void;

  constructor(config: NPCNameTagConfig) {
    // 设置默认值
    this.config = {
      name: config.name,
      fontSize: config.fontSize || '14px',
      color: config.color || '#ffffff',
      backgroundColor: config.backgroundColor || 'rgba(0, 0, 0, 0.6)',
      offsetY: config.offsetY ?? 0.3,
      visible: config.visible ?? true,
    };

    // 创建标签DOM元素
    const elements = this.createLabelElement();
    this.labelDiv = elements.container;
    this.nameSpan = elements.nameSpan;
    this.hintSpan = elements.hintSpan;

    // 创建CSS2DObject
    this.label = new CSS2DObject(this.labelDiv);
    this.label.position.set(0, this.config.offsetY, 0);
    this.label.visible = this.config.visible;

    // 设置标签层级，确保不被其他元素遮挡
    this.label.layers.set(0);
  }

  /**
   * 获取CSS2DObject实例
   */
  public getObject(): CSS2DObject {
    return this.label;
  }

  /**
   * 将标签附加到父对象
   * @param parent 父Object3D对象（通常是NPC模型）
   * @param modelTopY 模型顶部的Y坐标（相对于模型原点），用于计算标签位置
   */
  public attach(parent: THREE.Object3D, modelTopY: number): void {
    // 设置标签位置在模型顶部上方
    const finalY = modelTopY + this.config.offsetY;
    this.label.position.set(0, finalY, 0);
    parent.add(this.label);
  }

  /**
   * 从父对象移除标签
   */
  public detach(): void {
    if (this.label.parent) {
      this.label.parent.remove(this.label);
    }
  }

  /**
   * 设置名称
   */
  public setName(name: string): void {
    this.config.name = name;
    this.nameSpan.textContent = name;
  }

  /**
   * 获取名称
   */
  public getName(): string {
    return this.config.name;
  }

  /**
   * 设置可见性
   */
  public setVisible(visible: boolean): void {
    this.config.visible = visible;
    this.label.visible = visible;
    this.labelDiv.style.display = visible ? 'flex' : 'none';
  }

  /**
   * 获取可见性
   */
  public isVisible(): boolean {
    return this.config.visible;
  }

  /**
   * 设置Y轴偏移
   */
  public setOffsetY(offsetY: number): void {
    this.config.offsetY = offsetY;
    this.label.position.y = offsetY;
  }

  /**
   * 更新样式
   */
  public updateStyle(style: Partial<Pick<NPCNameTagConfig, 'fontSize' | 'color' | 'backgroundColor'>>): void {
    if (style.fontSize) {
      this.config.fontSize = style.fontSize;
      this.nameSpan.style.fontSize = style.fontSize;
    }
    if (style.color) {
      this.config.color = style.color;
      this.nameSpan.style.color = style.color;
    }
    if (style.backgroundColor) {
      this.config.backgroundColor = style.backgroundColor;
      this.labelDiv.style.background = style.backgroundColor;
    }
  }

  /**
   * 显示交互提示
   */
  public showInteractionHint(text: string, backgroundColor?: string): void {
    if (this.isHintVisible && this.hintText === text) return;

    this.hintText = text;
    this.hintSpan.textContent = text;

    // 根据类型设置不同的渐变色
    if (backgroundColor) {
      this.hintSpan.dataset.bgColor = backgroundColor;
      // 解析颜色并创建渐变
      this.hintSpan.style.background = backgroundColor;
    }

    this.hintSpan.style.display = 'block';
    this.isHintVisible = true;

    // 入场动画 - 从下方淡入
    this.hintSpan.style.transform = 'translateY(8px) scale(0.9)';
    this.hintSpan.style.opacity = '0';

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.hintSpan.style.opacity = '1';
        this.hintSpan.style.transform = 'translateY(0) scale(1)';
      });
    });
  }

  /**
   * 设置交互提示点击回调
   */
  public setOnHintClick(callback: () => void): void {
    this.onHintClickCallback = callback;
  }

  /**
   * 隐藏交互提示
   */
  public hideInteractionHint(): void {
    if (!this.isHintVisible) return;

    this.isHintVisible = false;

    // 淡出动画
    this.hintSpan.style.opacity = '0';

    // 停止浮动动画
    this.stopFloatAnimation();

    // 延迟隐藏
    setTimeout(() => {
      if (!this.isHintVisible) {
        this.hintSpan.style.display = 'none';
      }
    }, 300);
  }

  /**
   * 获取交互提示是否可见
   */
  public isInteractionHintVisible(): boolean {
    return this.isHintVisible;
  }

  /**
   * 销毁标签
   */
  public dispose(): void {
    // 停止动画
    this.stopFloatAnimation();

    // 从父对象移除
    this.detach();

    // 移除DOM元素
    if (this.labelDiv.parentNode) {
      this.labelDiv.parentNode.removeChild(this.labelDiv);
    }
  }
  /**
   * 创建标签DOM元素
   */
  private createLabelElement(): { container: HTMLDivElement; nameSpan: HTMLSpanElement; hintSpan: HTMLSpanElement } {
    const div = document.createElement('div');
    div.className = 'npc-name-tag';

    // 创建名称元素 - 现代简约风格
    const nameSpan = document.createElement('span');
    nameSpan.className = 'npc-name';
    nameSpan.textContent = this.config.name;
    nameSpan.style.cssText = `
      display: block;
      color: #ffffff;
      font-size: 13px;
      font-family: "Microsoft YaHei", "微软雅黑", "PingFang SC", -apple-system, sans-serif;
      font-weight: 600;
      letter-spacing: 0.5px;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
      white-space: nowrap;
      text-align: center;
      padding: 0 2px;
    `;

    // 创建交互提示按钮 - 游戏风格悬浮按钮
    const hintSpan = document.createElement('span');
    hintSpan.className = 'npc-interaction-hint';
    hintSpan.style.cssText = `
      display: none;
      margin-top: 6px;
      padding: 5px 12px;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      border: 1px solid rgba(255, 255, 255, 0.3);
      border-radius: 14px;
      color: #ffffff;
      font-size: 11px;
      font-family: "Microsoft YaHei", "微软雅黑", "PingFang SC", -apple-system, sans-serif;
      font-weight: 600;
      letter-spacing: 0.5px;
      white-space: nowrap;
      text-align: center;
      box-shadow:
        0 3px 10px rgba(102, 126, 234, 0.4),
        0 1px 3px rgba(0, 0, 0, 0.2),
        inset 0 1px 0 rgba(255, 255, 255, 0.2);
      opacity: 0;
      transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
      cursor: pointer;
      pointer-events: auto;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
      transform: translateY(5px);
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
      user-select: none;
      -webkit-user-select: none;
      z-index: 10000;
    `;

    // 添加悬停效果
    hintSpan.addEventListener('mouseenter', () => {
      hintSpan.style.transform = 'translateY(0) scale(1.05)';
      hintSpan.style.boxShadow = `
        0 4px 12px rgba(102, 126, 234, 0.5),
        0 2px 4px rgba(0, 0, 0, 0.25),
        inset 0 1px 0 rgba(255, 255, 255, 0.3)
      `;
      hintSpan.style.borderColor = 'rgba(255, 255, 255, 0.5)';
    });
    hintSpan.addEventListener('mouseleave', () => {
      hintSpan.style.transform = 'translateY(0) scale(1)';
      hintSpan.style.boxShadow = `
        0 3px 10px rgba(102, 126, 234, 0.4),
        0 1px 3px rgba(0, 0, 0, 0.2),
        inset 0 1px 0 rgba(255, 255, 255, 0.2)
      `;
      hintSpan.style.borderColor = 'rgba(255, 255, 255, 0.3)';
    });

    // 添加点击效果
    hintSpan.addEventListener('mousedown', () => {
      hintSpan.style.transform = 'translateY(0) scale(0.95)';
    });
    hintSpan.addEventListener('mouseup', () => {
      hintSpan.style.transform = 'translateY(0) scale(1.05)';
    });

    // 添加触摸事件处理（移动端优先）
    let isTouchActive = false;
    hintSpan.addEventListener(
      'touchstart',
      (e) => {
        e.stopPropagation();
        e.preventDefault(); // 阻止默认行为，防止触发摇杆
        isTouchActive = true;
        hintSpan.style.transform = 'translateY(0) scale(0.95)';
      },
      { passive: false },
    );

    hintSpan.addEventListener(
      'touchend',
      (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (isTouchActive) {
          isTouchActive = false;
          hintSpan.style.transform = 'translateY(0) scale(1)';
          // 触发点击回调
          if (this.onHintClickCallback) {
            this.onHintClickCallback();
          }
        }
      },
      { passive: false },
    );

    hintSpan.addEventListener('touchcancel', (e) => {
      e.stopPropagation();
      isTouchActive = false;
      hintSpan.style.transform = 'translateY(0) scale(1)';
    });

    // 添加点击事件（PC端）
    hintSpan.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onHintClickCallback) {
        this.onHintClickCallback();
      }
    });

    // 应用容器样式 - 透明背景，更简洁
    div.style.cssText = `
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 6px 12px;
      background: linear-gradient(180deg, rgba(0, 0, 0, 0.5) 0%, rgba(0, 0, 0, 0.3) 100%);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      pointer-events: none;
      user-select: none;
      transform: translateX(-50%);
      text-align: center;
    `;

    div.appendChild(nameSpan);
    div.appendChild(hintSpan);

    return { container: div, nameSpan, hintSpan };
  }

  /**
   * 开始浮动动画
   */
  private startFloatAnimation(): void {
    if (this.animationFrame !== null) return;

    let time = 0;
    const animate = () => {
      if (!this.isHintVisible) return;

      time += 0.05;
      const offset = Math.sin(time) * 2;
      this.hintSpan.style.transform = `translateY(${offset}px)`;

      this.animationFrame = requestAnimationFrame(animate);
    };

    this.animationFrame = requestAnimationFrame(animate);
  }

  /**
   * 停止浮动动画
   */
  private stopFloatAnimation(): void {
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
    this.hintSpan.style.transform = 'translateY(0)';
  }
}
