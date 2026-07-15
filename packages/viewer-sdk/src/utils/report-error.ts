/**
 * ViewerSDK 错误上报核心（多通道）
 *
 * 三种上报通道：
 * 1. console.error / console.warn — 本地调试可见
 * 2. window.parent.postMessage — 通知父页面（iframe 跨域场景，父页面通过 message 事件接收）
 * 3. window.dispatchEvent('viewer-error' | 'viewer-fatal') — 通知同窗口订阅者
 *
 * 父页面集成示例（捕获跨域子页面错误）：
 * ```ts
 * window.addEventListener('message', (e) => {
 *   const data = e.data;
 *   if (data && data.__viewerSdk && typeof data.type === 'string' && data.type.startsWith('viewer-')) {
 *     // data.type: 'viewer-error' | 'viewer-fatal'
 *     // data.code: 错误码
 *     // data.message: 错误描述
 *     // data.context: 设备/上下文信息
 *     console.error('[父页面收到子页面 ViewerSDK 错误]', data);
 *   }
 * });
 * ```
 *
 * @changelog
 * | 版本    | 变更说明                                                            | 关联                            |
 * | v1.0.0  | 初始实现：reportError / onViewerError / ViewerErrorPayload           | REQ: 20260713-设备能力预检+错误上报 |
 * /@changelog
 */

/** ViewerSDK 错误类型 */
export type ViewerErrorType = 'viewer-error' | 'viewer-fatal';

/** 错误 payload（postMessage 序列化、CustomEvent detail 都用这个） */
export interface ViewerErrorPayload {
  /** 固定为 'viewer-error' 或 'viewer-fatal' */
  type: ViewerErrorType;
  /** 错误码（用于分类和上报），如 'GS_UNSUPPORTED' / 'WEBGL_CONTEXT_LOST' */
  code: string;
  /** 错误描述 */
  message: string;
  /** 上下文信息（设备、扩展、原因列表等） */
  context?: Record<string, any>;
  /** 时间戳（ms） */
  timestamp: number;
  /** 浏览器 UA */
  userAgent: string;
  /** 当前页 URL */
  url: string;
}

export interface ReportErrorOptions {
  /** 错误码，默认 'VIEWER_UNKNOWN' */
  code?: string;
  /** 上下文信息（设备能力、参数等） */
  context?: Record<string, any>;
  /** 是否致命错误（fatal 走 console.error + viewer-fatal 事件，error 走 console.warn + viewer-error 事件） */
  fatal?: boolean;
  /** true: 不输出 console，仅上报到 postMessage 和事件 */
  silent?: boolean;
}

/**
 * 上报一个错误（多通道）：
 * 1. console.error / console.warn
 * 2. window.parent.postMessage（iframe 跨域，父页面通过 addEventListener('message', ...) 接收）
 * 3. window.dispatchEvent('viewer-error' | 'viewer-fatal')
 *
 * 该函数永不抛错（postMessage 在不安全的 window.parent 上可能抛错，会被吞掉），
 * 调用方无需 try/catch。
 */
export function reportError(error: Error | string, options: ReportErrorOptions = {}): void {
  if (typeof window === 'undefined') return;

  const message = typeof error === 'string' ? error : error?.message || String(error);
  const isFatal = options.fatal ?? false;
  const payload: ViewerErrorPayload = {
    type: isFatal ? 'viewer-fatal' : 'viewer-error',
    code: options.code ?? 'VIEWER_UNKNOWN',
    message,
    context: options.context,
    timestamp: Date.now(),
    userAgent: (typeof navigator !== 'undefined' && navigator.userAgent) || '',
    url: window.location.href,
  };

  // 1. console 输出
  if (!options.silent) {
    const tag = `[ViewerSDK ${payload.type}]`;
    const args: any[] = [tag, `[${payload.code}]`, payload.message];
    if (payload.context) args.push(payload.context);
    if (isFatal) {
      // eslint-disable-next-line no-console
      console.error(...args);
    } else {
      // eslint-disable-next-line no-console
      console.warn(...args);
    }
  }

  // 2. postMessage 到父页面（iframe 跨域场景）
  try {
    if (window.parent && window.parent !== window) {
      // 跨域必须用 '*'，否则父页面跨域时会抛 SecurityError
      window.parent.postMessage({ __viewerSdk: true, ...payload }, '*');
    }
  } catch {
    // postMessage 在不安全的 window.parent 上会抛错，静默吞掉
  }

  // 3. 同窗口 CustomEvent
  try {
    window.dispatchEvent(new CustomEvent(payload.type, { detail: payload }));
  } catch {
    // 静默
  }
}

/**
 * 订阅 ViewerSDK 错误事件（同窗口内）。
 * 默认监听 viewer-error，fatalOnly=true 时只监听 viewer-fatal。
 *
 * @returns 取消订阅函数
 */
export function onViewerError(
  handler: (payload: ViewerErrorPayload) => void,
  options: { fatalOnly?: boolean } = {},
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const eventName = options.fatalOnly ? 'viewer-fatal' : 'viewer-error';
  const listener = (e: Event) => {
    const ce = e as CustomEvent<ViewerErrorPayload>;
    if (ce.detail) handler(ce.detail);
  };
  window.addEventListener(eventName, listener);
  return () => window.removeEventListener(eventName, listener);
}
