import type { InteractionZone } from '../types/gs';
import { GLBViewer } from '../sdk/glb-viewer';
import { onViewerError, reportError, type ViewerErrorPayload, type ReportErrorOptions } from '../utils/report-error';

/**
 * 交互区域配置扩展类型（允许第三方自定义字段）
 */
export interface ZoneConfig extends InteractionZone {
  [key: string]: any;
}

/**
 * 第三方 API 基类（抽象类）
 *
 * 所有第三方脚本应继承此基类，确保与 ViewerSDK 的接口兼容。
 * 基类提供了生命周期钩子和常用工具方法，子类按需覆写即可。
 *
 * @example
 * ```ts
 * import { BaseThirdPartyApi } from '@tencent/viewer-sdk';
 *
 * class MyThirdPartyApi extends BaseThirdPartyApi {
 *   init(scene: any): void {
 *     console.log('初始化我的第三方脚本', scene);
 *     // 自定义初始化逻辑...
 *   }
 * }
 *
 * export const thirdPartyApi = new MyThirdPartyApi();
 * export default { thirdPartyApi };
 * ```
 */
export abstract class BaseThirdPartyApi {
  /**
   * 初始化（由 ThirdPartyController 在加载脚本后自动调用）
   * @param scene THREE.Scene 场景实例，可用于操作 3D 场景
   */
  abstract init(scene: any): void;

  /**
   * 暂停宿主场景的 Three.js 渲染，释放 GPU 给当前弹窗/Viewer 使用。
   *
   * 由 SceneManager 在渲染循环中安装到 globalThis（见 scene-manager.ts），
   * 第三方脚本可直接通过 `this.skipThreeRender()` 调用，替代
   * `(window as any).skipThreeRender()`。
   *
   * 使用场景：第三方弹窗内启动新的 WebGL 渲染（如 GLBViewer）时，
   * 先调用本方法暂停宿主 Three.js 渲染，避免多 context 争抢 GPU 资源
   * （尤其在 iOS 11/12 老设备上极易导致 WebGL context 创建失败）。
   */
  skipThreeRender(): void {
    const g = globalThis as any;
    if (typeof g.skipThreeRender === 'function') {
      g.skipThreeRender();
    } else {
      console.warn('[BaseThirdPartyApi] skipThreeRender 未就绪：SceneManager 渲染开关尚未安装');
    }
  }

  /**
   * 恢复宿主场景的 Three.js 渲染。
   *
   * 与 `skipThreeRender` 配对使用：弹窗关闭 / Viewer 销毁后调用，
   * 让宿主场景继续渲染。
   */
  resumeThreeRender(): void {
    const g = globalThis as any;
    if (typeof g.resumeThreeRender === 'function') {
      g.resumeThreeRender();
    } else {
      console.warn('[BaseThirdPartyApi] resumeThreeRender 未就绪：SceneManager 渲染开关尚未安装');
    }
  }

  /**
   * 订阅 ViewerSDK 错误事件（如设备不支持高斯泼溅、WebGL context 丢失等）。
   *
   * 当 SDK 检测到致命错误时，会：
   * 1. console.error 输出
   * 2. window.parent.postMessage 通知父页面（iframe 跨域场景）
   * 3. 派发 viewer-error / viewer-fatal CustomEvent
   *
   * 通过本方法注册的回调仅在同窗口内触发。父页面跨域接收需要在父页面
   * 监听 `message` 事件，识别 `e.data.__viewerSdk === true` 的消息。
   *
   * @example
   * ```ts
   * class MyThirdPartyApi extends BaseThirdPartyApi {
   *   init(scene: any): void {
   *     this.onViewerError((payload) => {
   *       if (payload.code === 'GS_UNSUPPORTED') {
   *         showUnsupportedHint();  // 业务降级 UI
   *       }
   *     }, { fatalOnly: true });
   *   }
   * }
   * ```
   *
   * @returns 取消订阅函数
   */
  onViewerError(
    handler: (payload: ViewerErrorPayload) => void,
    options: { fatalOnly?: boolean } = {},
  ): () => void {
    return onViewerError(handler, options);
  }

  /**
   * 主动上报一个错误（用于第三方检测到业务级异常时统一上报通道）。
   *
   * 等价于直接调用 `reportError`，会自动走 console + postMessage + CustomEvent 三通道。
   */
  reportError(error: Error | string, options?: ReportErrorOptions): void {
    reportError(error, options);
  }
}
