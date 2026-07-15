import { PageStateChangeRsp, EnvRsp, PlatformAdapter, PlatformType } from '../types';
import { loadWxJsSdk } from '../utils';

export const getPlatformAdapter = (type?: PlatformType): PlatformAdapter => {
  console.log('get platform adapter', type);
  const adapter: PlatformAdapter = {
    wechat: {
      initWxSdk(sdkUrl: string) {
        loadWxJsSdk(sdkUrl);
      },
      onPageStateChange(cb: (res: PageStateChangeRsp) => void) {
        if (!window.WeixinJSBridge?.invoke) {
          document.addEventListener(
            'WeixinJSBridgeReady',
            () => {
              if (window.WeixinJSBridge) {
                window.WeixinJSBridge.on('onPageStateChange', (res: PageStateChangeRsp) => {
                  cb(res);
                });
              }
            },
            false,
          );
        }
      },
      navigateTo(url) {
        window.wx.miniProgram.navigateTo(url);
      },
      navigateBack() {
        window.wx.miniProgram.navigateBack();
      },
      switchTab(url) {
        window.wx.miniProgram.switchTab(url);
      },
      reLaunch(url) {
        window.wx.miniProgram.reLaunch(url);
      },
      redirectTo(url) {
        window.wx.miniProgram.redirectTo(url);
      },
      postMessage(data: Record<string, any>) {
        window.wx.miniProgram.postMessage(data);
      },
      getEnv(cb: (res: EnvRsp) => void) {
        window.wx.miniProgram.getEnv(cb);
      },
    },
  };
  // todo 针对不同平台返回不同的适配器
  return adapter;
};
