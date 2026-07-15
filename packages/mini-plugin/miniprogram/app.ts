// app.ts
import './libs/miniapp-linker-sdk/index';
import { authService } from './services/index';
import { authStore } from './stores/auth';
import { myModelInfo } from './config/index';
App<IAppOption>({
  globalData: {
    openId: '',
    appId: '',
    auth: '',
    invite: '',
    isQQEnv: false,
    modelInfo: null,
  },
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  async onLaunch(options: WechatMiniprogram.App.LaunchShowOption) {
    console.log(1, options);
    this.init();
    const info = wx.getAccountInfoSync();
    console.log('info', info, 'isQQEnv', this.globalData.isQQEnv);
    // 确认是否是qq环境

    if (info.miniProgram.envVersion === 'develop') {
      console.log('envVersion', info.miniProgram.envVersion);
      authStore.setAuth(true);
      return;
    }
    // 都走登录逻辑
    wx.showLoading({
      title: '登录中...',
      mask: true,
    });
    const res = await authService.login();
    console.log('res', res);
    const openidConfigRsp = await authService.getOpenidConfig();
    console.log('getOpenidConfigRsp', openidConfigRsp);
    wx.hideLoading();

    // pc上禁止小程序的分享
    const systemInfo = wx.getSystemInfoSync();
    const isMobile = systemInfo.platform === 'android' || systemInfo.platform === 'ios';
    // 如果是手q环境 触发页面正常访问
    if (this.globalData.isQQEnv) {
      authStore.setAuth(true);
      if (isMobile) {
        authStore.setRoot(true);
      }
      return;
    }
    // 触发页面正常访问
    // 设置root权限
    if (openidConfigRsp?.length && res.openid && openidConfigRsp.includes(res.openid)) {
      authStore.setAuth(true);
      if (isMobile) {
        authStore.setRoot(true);
      }
    } else {
      const visitorData = wx.getStorageSync('visitor') || '';
      if (visitorData) {
        authStore.setAuth(true);
      } else {
        wx.authPrivateMessage({
          shareTicket: options.shareTicket,
          success(res) {
            console.log('authPrivateMessage success', res);
            wx.setStorageSync('visitor', true);
            authStore.setAuth(true);
          },
          fail(res) {
            console.log('authPrivateMessage fail', res);
            wx.redirectTo({
              url: '/pages/blank/index',
            });
          },
        });
      }
    }
  },
  onShow(options) {
    console.log('app onShow===', options);
    if (options?.referrerInfo?.extraData?.miniApi === 'GetMyModel') {
      console.log('app onShow init===', options.referrerInfo.extraData.model.glbUrl);
      myModelInfo.init(options.referrerInfo.extraData.model);
    }
  },
  onShareAppMessage() {
    return {
      title: 'hihi小世界',
      path: '/pages/list/index',
      imageUrl: 'https://image.mogs.qq.com/mogs/timi-activity/gs-viewer/gs-mp/v1/img/share/share.png',
    };
  },
  init() {
    console.log('app init123');
    authStore.setSceneList();
    authStore.setNpcModelTypeList();
    wx.getSystemInfo({
      success: (res) => {
        console.log('res=====', res, res.screenWidth);
        // res.platform
        // 可能值："android" "ios" "windows" "mac" "devtools"
        if (res.platform === 'android' || res.platform === 'ios') {
          console.log('用户是手机端');
          // 手机设备
        } else {
          console.log('用户是PC端');
          if (res.platform === 'devtools') {
            console.log('用户是开发工具端');
            // authStore.setIsMobile(false);
          } else {
            authStore.setIsMobile(false);
          }
        }
      },
    });
  },
});
