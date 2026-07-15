/**
 * 返回按钮 UI 组件（纯 JS DOM 实现）
 *
 * 职责：
 * - 创建并返回按钮 DOM 元素
 * - 管理按钮的样式、交互事件
 * - 提供销毁方法清理 DOM 和事件监听
 *
 */

export interface BackButtonOptions {
  /** 容器元素 */
  container: HTMLElement;
  /** 返回按钮点击回调 */
  onBack?: () => void;
  /** 自定义返回 URL（不配置则使用 history.back()） */
  backUrl?: string;
}

/**
 * 返回按钮管理器
 */
export class BackButtonManager {
  private button: HTMLElement | null = null;
  private options: BackButtonOptions;

  // 存储绑定后的事件处理函数引用（用于正确移除监听器）
  private boundHandleClick: (() => void) | null = null;
  private boundHandleMouseEnter: (() => void) | null = null;
  private boundHandleMouseLeave: (() => void) | null = null;

  constructor(options: BackButtonOptions) {
    this.options = options;
  }

  /**
   * 创建并返回按钮
   */
  public create(): void {
    if (this.button) {
      console.warn('⚠️ 返回按钮已创建');
      return;
    }

    // 创建按钮容器
    this.button = document.createElement('div');
    this.button.className = 'viewer-back-button';

    // 设置内联样式
    Object.assign(this.button.style, {
      position: 'absolute',
      top: '20px',
      left: '16px',
      zIndex: '1000',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      padding: '8px 14px',
      backgroundColor: 'rgba(255, 255, 255, 0.95)',
      borderRadius: '12px',
      border: '1px solid rgba(200, 195, 185, 0.5)',
      boxShadow: '0 4px 12px rgba(91, 67, 35, 0.1)',
      cursor: 'pointer',
      fontSize: '15px',
      fontWeight: '600',
      color: '#4c3412',
      userSelect: 'none' as const,
      WebkitUserSelect: 'none' as const,
      transition: 'transform 0.2s ease, box-shadow 0.2s ease',
    });

    // 创建 SVG 左箭头图标
    const arrowIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrowIcon.setAttribute('width', '18');
    arrowIcon.setAttribute('height', '18');
    arrowIcon.setAttribute('viewBox', '0 0 24 24');
    arrowIcon.setAttribute('fill', 'none');
    arrowIcon.setAttribute('stroke', '#4c3412');
    arrowIcon.setAttribute('stroke-width', '2.5');
    arrowIcon.setAttribute('stroke-linecap', 'round');
    arrowIcon.setAttribute('stroke-linejoin', 'round');
    arrowIcon.innerHTML = '<path d="M19 12H5M12 19l-7-7 7-7"/>';

    // 创建文字
    const textSpan = document.createElement('span');
    textSpan.textContent = '返回';

    // 组装按钮
    this.button.appendChild(arrowIcon);
    this.button.appendChild(textSpan);

    // 绑定事件处理函数（存储引用以便后续移除）
    this.boundHandleClick = () => this.handleClick();
    this.boundHandleMouseEnter = () => this.handleMouseEnter();
    this.boundHandleMouseLeave = () => this.handleMouseLeave();

    // 添加点击事件
    this.button.addEventListener('click', this.boundHandleClick);

    // 悬停效果
    this.button.addEventListener('mouseenter', this.boundHandleMouseEnter);
    this.button.addEventListener('mouseleave', this.boundHandleMouseLeave);

    // 添加到容器
    this.options.container.appendChild(this.button);

    console.log('✅ 返回按钮已创建');
  }

  /**
   * 处理点击事件
   */
  private handleClick(): void {
    // 优先使用自定义回调
    if (this.options.onBack) {
      this.options.onBack();
      return;
    }

    // 其次使用自定义 URL
    if (this.options.backUrl) {
      window.location.href = this.options.backUrl;
      return;
    }
    // 默认行为：返回上一页
    if (window.history.length > 1) {
      window.history.back();
    } else {
      // window.location.href = '/#/activity';
    }
  }

  /**
   * 处理鼠标进入
   */
  private handleMouseEnter(): void {
    if (this.button) {
      this.button.style.transform = 'translateY(-1px)';
      this.button.style.boxShadow = '0 6px 16px rgba(91, 67, 35, 0.15)';
    }
  }

  /**
   * 处理鼠标离开
   */
  private handleMouseLeave(): void {
    if (this.button) {
      this.button.style.transform = 'translateY(0)';
      this.button.style.boxShadow = '0 4px 12px rgba(91, 67, 35, 0.1)';
    }
  }

  /**
   * 显示按钮
   */
  public show(): void {
    if (this.button) {
      this.button.style.display = 'flex';
    }
  }

  /**
   * 隐藏按钮
   */
  public hide(): void {
    if (this.button) {
      this.button.style.display = 'none';
    }
  }

  /**
   * 销毁按钮（清理 DOM 和事件）
   */
  public dispose(): void {
    if (this.button) {
      // 移除事件监听器（使用存储的引用）
      if (this.boundHandleClick) {
        this.button.removeEventListener('click', this.boundHandleClick);
      }
      if (this.boundHandleMouseEnter) {
        this.button.removeEventListener('mouseenter', this.boundHandleMouseEnter);
      }
      if (this.boundHandleMouseLeave) {
        this.button.removeEventListener('mouseleave', this.boundHandleMouseLeave);
      }

      // 从 DOM 中移除
      if (this.button.parentNode) {
        this.button.parentNode.removeChild(this.button);
      }

      this.button = null;
      this.boundHandleClick = null;
      this.boundHandleMouseEnter = null;
      this.boundHandleMouseLeave = null;
      console.log('✅ 返回按钮已销毁');
    }
  }
}
