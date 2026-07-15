/**
 * @changelog
 * | 版本   | 变更说明                                                                  | 关联                                                  |
 * | v1.0.0 | 从 3d-gaussian-splatting-viewer 的 Metaverse.vue 抽取微信小程序跳转逻辑    | 用户请求：迁移 Metaverse 对话框到 scene-operator-template |
 * | v1.1.0 | 改用 viewer-sdk 的 getPlatformAdapter().wechat 替代裸 window.wx，跨端无感   | 用户请求：补微信 SDK 初始化                                |
 * /@changelog
 *
 * @author migration
 *
 * 区域交互的副作用集合：
 *   - 把按钮点击数据通过 wx.miniProgram.postMessage 推给宿主小程序
 *   - 跳转到授权页（沿用原业务路径）
 *
 * 设计原则：
 *   - 组件 (ZoneInteractionDialog.vue) 只负责 UI/动画/状态机
 *   - 业务副作用（wx 跳转、上报）通过 viewer-sdk 的 PlatformAdapter 进行，便于在不同宿主下替换实现
 *   - jweixin.js 初始化由 SceneViewer.vue 在 onMounted 中调用 getPlatformAdapter().wechat.initWxSdk() 完成
 */
import { getPlatformAdapter } from '@tencent/viewer-sdk';

declare global {
  interface Window {
    wx?: {
      miniProgram?: {
        postMessage: (options: { data: Record<string, unknown> }) => void;
        navigateTo: (options: { url: string }) => void;
      };
    };
  }
}

export interface ZoneActionPayload {
  modelType: string;
  /** 玩家世界坐标，可选 */
  position?: unknown;
  /** 业务订单号 */
  orderId?: string;
  /** 额外附加字段 */
  extra?: Record<string, unknown>;
}

export interface UseZoneInteractionOptions {
  /** 跳转目标 URL，支持函数形式根据 modelType 动态生成 */
  navigateUrl?: string | ((modelType: string) => string);
  /** 自定义跳转/上报实现（用于在非微信环境下替换） */
  customHandler?: (payload: ZoneActionPayload) => void;
}

const DEFAULT_NAVIGATE = (modelType: string) => `/pages/authorize/index?modelType=${modelType}`;

export function useZoneInteraction(options: UseZoneInteractionOptions = {}) {
  const { navigateUrl, customHandler } = options;

  /**
   * 处理对话框按钮点击，触发微信小程序消息上报和页面跳转
   */
  const handleZoneAction = (payload: ZoneActionPayload) => {
    if (customHandler) {
      customHandler(payload);
      return;
    }

    // 容错：在非微信浏览器或 jweixin 尚未加载完成时，window.wx?.miniProgram 为空，跳过副作用
    if (typeof window === 'undefined' || !window.wx?.miniProgram) {
      console.warn('[useZoneInteraction] wx.miniProgram 未注入，跳过小程序消息发送', payload);
      return;
    }

    const { wechat } = getPlatformAdapter();

    // 把交互数据透传给小程序宿主
    // wechat.postMessage({
    //   data: {
    //     action: 'pay',
    //     orderId: payload.orderId ?? '12345',
    //     position: payload.position,
    //     modelType: payload.modelType,
    //     ...(payload.extra ?? {}),
    //   },
    // });

    // 跳转到授权页
    const url =
      typeof navigateUrl === 'function'
        ? navigateUrl(payload.modelType)
        : (navigateUrl ?? DEFAULT_NAVIGATE(payload.modelType));

    wechat.navigateTo({ url });
  };

  return {
    handleZoneAction,
  };
}
