/**
 * 区域交互对话框（纯 JS 实现）
 *
 * 效果与 ZoneInteractionDialog.vue 完全一致：
 *   - 黑色半透明背景 + 白色文字 + 绿色按钮
 *   - 顶部居中定位，不遮挡 3D 场景（pointer-events: none）
 *   - 文字逐字打字机动画
 *   - 状态机管理：进出区域、点击关闭后不再重复弹
 *
 * 兼容旧版 Vue 组件的事件模型：
 *   - 按钮点击触发 onAction(modelType)，外部可监听并处理跳转逻辑
 *   - 同时支持内联 onButtonClick 回调（新用法）
 *
 * @changelog
 * | 版本    | 变更说明                                                        | 关联 |
 * | v1.0.0  | 从 ZoneInteractionDialog.vue 抽取为纯 JS 实现，供 SDK 内部使用 | -    |
 * | v1.1.0  | 兼容旧版 action 事件模型：新增 onAction、modelType 支持         | Vue |
 */

/** 对话框配置 */
export interface ZoneDialogConfig {
  /** 对话内容 */
  content: string;
  /** 按钮文案（默认 "去看看"） */
  buttonText?: string;
  /** 按钮点击回调（内联方式，优先于 onAction） */
  onButtonClick?: () => void;
  /** 文字逐字显示间隔 ms（默认 100） */
  typingSpeed?: number;
  /** 业务标识（对应旧版 Vue 的 modelType / DialogRsp.query） */
  query?: string;
}

/** action 事件 payload（与旧版 Vue emit('action', { modelType }) 一致） */
export interface ZoneActionPayload {
  modelType: string;
}

/** action 事件监听器类型 */
type ActionHandler = (payload: ZoneActionPayload) => void;

export class ZoneInteractionDialog {
  // DOM 元素引用
  private container: HTMLDivElement | null = null;
  private textElem: HTMLParagraphElement | null = null;
  private buttonElem: HTMLButtonElement | null = null;

  // 打字机动画
  private textAnimationInterval: ReturnType<typeof setInterval> | null = null;
  private currentCharIndex = 0;
  private fullText = '';
  private typingSpeed: number = 100;

  // 状态机
  private isInZoneOrigin = false;
  private closeDialog = false;
  private visible = false;

  // 当前回调
  private currentOnButtonClick: (() => void) | null = null;

  // 当前业务标识（兼容旧版 Vue 的 modelType）
  private currentModelType = '';

  // 外部 action 事件监听器（兼容旧版 Vue 的 @action 事件）
  private actionHandlers: Set<ActionHandler> = new Set();

  constructor() {
    this.createDOM();
  }

  // ============ DOM 创建 ============

  private createDOM(): void {
    // .dialog-container
    const container = document.createElement('div');
    Object.assign(container.style, {
      position: 'absolute',
      zIndex: '100',
      pointerEvents: 'none',
      left: '50%',
      top: '9%',
      transform: 'translateX(-50%)',
      display: 'none', // 初始隐藏
    });

    // .dialog-box
    const box = document.createElement('div');
    Object.assign(box.style, {
      backgroundColor: 'rgba(0, 0, 0, 0.8)',
      color: 'white',
      padding: '15px',
      borderRadius: '8px',
      maxWidth: '300px',
      minHeight: '74px',
      boxShadow: '0 4px 8px rgba(0, 0, 0, 0.3)',
      border: '1px solid rgba(255, 255, 255, 0.2)',
      pointerEvents: 'auto',
    });

    // .dialog-text
    const textElem = document.createElement('p');
    Object.assign(textElem.style, {
      margin: '0 0 15px 0',
      minHeight: '23px',
      fontSize: '16px',
      lineHeight: '1.4',
    });

    // .purchase-button
    const buttonElem = document.createElement('button');
    Object.assign(buttonElem.style, {
      backgroundColor: '#4caf50',
      color: 'white',
      border: 'none',
      padding: '8px 16px',
      borderRadius: '4px',
      cursor: 'pointer',
      fontWeight: 'bold',
      transition: 'all 0.2s ease',
      display: 'block',
      margin: '0 auto',
    });

    // 按钮悬停效果
    buttonElem.addEventListener('mouseenter', () => {
      buttonElem.style.backgroundColor = '#45a049';
      buttonElem.style.transform = 'scale(1.05)';
    });
    buttonElem.addEventListener('mouseleave', () => {
      buttonElem.style.backgroundColor = '#4caf50';
      buttonElem.style.transform = 'scale(1)';
    });

    // 按钮点击
    buttonElem.addEventListener('click', () => {
      this.onButtonClick();
    });

    box.appendChild(textElem);
    box.appendChild(buttonElem);
    container.appendChild(box);
    document.body.appendChild(container);

    this.container = container;
    this.textElem = textElem;
    this.buttonElem = buttonElem;
  }

  // ============ 打字机动画 ============

  private animateText = (): void => {
    if (!this.textElem) return;
    if (this.currentCharIndex < this.fullText.length) {
      this.textElem.textContent = this.fullText.substring(0, this.currentCharIndex + 1);
      this.currentCharIndex++;
    } else if (this.textAnimationInterval) {
      clearInterval(this.textAnimationInterval);
      this.textAnimationInterval = null;
    }
  };

  private startTextAnimation(): void {
    this.currentCharIndex = 0;
    if (this.textElem) {
      this.textElem.textContent = '';
    }
    this.stopTextAnimation();
    this.textAnimationInterval = setInterval(this.animateText, this.typingSpeed);
  }

  private stopTextAnimation(): void {
    if (this.textAnimationInterval) {
      clearInterval(this.textAnimationInterval);
      this.textAnimationInterval = null;
    }
  }

  // ============ 按钮点击 ============

  /**
   * 按钮点击处理
   * 兼容旧版 Vue 逻辑：先 hide() 再触发回调
   * 触发顺序：hide() → onAction (旧版事件) → onButtonClick (新内联回调)
   */
  private onButtonClick(): void {
    // 与 Vue 组件一致：点击后立即关闭并标记 closeDialog
    this.hide();

    // 1. 触发 action 事件（兼容旧版 Vue emit('action', { modelType })）
    const payload: ZoneActionPayload = { modelType: this.currentModelType };
    this.actionHandlers.forEach((handler) => handler(payload));

    // 2. 触发内联回调（新用法，如第三方函数调用）
    this.currentOnButtonClick?.();
  }

  // ============ 公共 API ============

  /**
   * 更新玩家所在区域状态
   * @param isInZone 玩家是否在交互区域内
   * @param config 对话框配置（仅在进入区域时使用）
   */
  updateZoneState(isInZone: boolean, config?: ZoneDialogConfig): void {
    // 已经主动关闭对话框 + 仍在区域内 + 状态没变 → 不再重复弹
    if (this.closeDialog && isInZone && this.isInZoneOrigin !== isInZone) return;
    // 状态没变化 → 不重复处理
    if (isInZone === this.isInZoneOrigin) return;

    if (isInZone && !this.visible && config) {
      this.fullText = config.content;
      this.typingSpeed = config.typingSpeed ?? 100;
      this.currentOnButtonClick = config.onButtonClick ?? null;
      this.currentModelType = config.query || ''; // 记录业务标识（兼容旧版 modelType）
      if (this.buttonElem) {
        this.buttonElem.textContent = config.buttonText ?? '去看看';
      }
      this.visible = true;
      if (this.container) {
        this.container.style.display = '';
      }
      this.startTextAnimation();
    } else if (!isInZone && this.visible) {
      this.visible = false;
      this.stopTextAnimation();
      if (this.container) {
        this.container.style.display = 'none';
      }
    }

    this.isInZoneOrigin = isInZone;
    this.closeDialog = false;
  }

  /**
   * 主动隐藏对话框（不重置区域状态机），常用于按钮点击后主动关闭
   */
  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.closeDialog = true;
    this.stopTextAnimation();
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  /**
   * 重置整个状态（清空区域记忆）
   */
  reset(): void {
    this.visible = false;
    this.closeDialog = false;
    this.isInZoneOrigin = false;
    this.fullText = '';
    this.currentModelType = '';
    if (this.textElem) {
      this.textElem.textContent = '';
    }
    this.stopTextAnimation();
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  /** 当前是否可见 */
  isVisible(): boolean {
    return this.visible;
  }

  /** 获取当前 modelType（兼容旧版 Vue getModelType()） */
  getModelType(): string {
    return this.currentModelType;
  }

  /**
   * 监听按钮点击的 action 事件（兼容旧版 Vue @action）
   * @param handler 回调，接收 { modelType }
   * @returns 取消订阅函数
   *
   * 用法示例：
   * ```ts
   * const unsubscribe = dialog.onAction((payload) => {
   *   console.log('用户点击了按钮, modelType:', payload.modelType);
   *   wx.miniProgram.navigateTo({ url: `/pages/detail?id=${payload.modelType}` });
   * });
   * // 不再需要时取消订阅
   * unsubscribe();
   * ```
   */
  onAction(handler: ActionHandler): () => void {
    this.actionHandlers.add(handler);
    // 返回取消订阅函数
    return () => this.actionHandlers.delete(handler);
  }

  /**
   * 销毁对话框（移除 DOM）
   */
  destroy(): void {
    this.stopTextAnimation();
    this.actionHandlers.clear();
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.textElem = null;
    this.buttonElem = null;
  }
}
