import { getNpcModelTypeConfig } from '../../api/index';
import { request } from '../../utils/request';
// @ts-ignore
const plugin = require('../../index');

enum AuthorizeType {
  Default = 'default',
  Login = 'login',
  Pay = 'pay',
}
enum ModelType {
  GreenHeadBaby = 'GreenHeadBaby',
  BigHeadBaby = 'BigHeadBaby',
}

interface OnShowOption extends Record<string, any> {
  authType: AuthorizeType;
  seq: string;
  modOpenId: string;
  payData?: string;
}
Page({
  data: {
    authorizeType: AuthorizeType.Default,
    showExitBtn: false,
    payResult: '',
    isPaying: false,
    isPaySuccess: false,
    isGoMini: false,
    options: {} as any,
    // 横屏
    // @ts-ignore
    isPortrait: wx.getSystemSetting().deviceOrientation === 'portrait',
    isMobile: true,
    modelType: ModelType.BigHeadBaby,
    modelTypeList: [
      {
        modelType: ModelType.GreenHeadBaby,
        imgPortraitUrl: '/static/img/activity/m.png',
        imgUrl: '/static/img/activity/m-h.png',
        imgMode: 'widthFix',
        imgPortraitMode: 'widthFix',
        buttonClassName: '',
        closeClassNamePortrait: '',
        btnText: '立即领取',
      },
      {
        modelType: ModelType.BigHeadBaby,
        imgPortraitUrl: '/static/img/activity/naixue.png',
        imgUrl: '/static/img/activity/naixue.png',
        imgMode: 'heightFix',
        imgPortraitMode: 'widthFix',
        closeClassNamePortrait: 'background-image2-big',
        buttonClassName: 'button-container-big',
        btnText: '立即点餐',
      },
    ],
    appId: '',
    openId: '',
  },

  onLoad(option: OnShowOption) {
    console.log('onLoad', option);
    this.setData({
      modelType: option?.modelType || ModelType.BigHeadBaby,
    });
    this.init();
  },

  async onShow() {
    console.log('onShow===this.data.isGoMini', this.data.isGoMini);
    this.setData({
      // @ts-ignore
      isPortrait: wx.getSystemSetting().deviceOrientation === 'portrait',
    });
    if (this.data.isGoMini) {
      this.setData({
        isGoMini: false,
      });
      wx.navigateBack();
    }
    // this.redirectToScene();
  },
  onHide() {
    console.log('onHide===');
  },
  redirectToScene() {
    if (this.data.isGoMini) {
      this.setData({
        isGoMini: false,
      });
    }
  },
  /**
   * 允许通过小程序登录
   */

  sleep(time: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve();
      }, time);
    });
  },

  exit() {
    // @ts-ignore
    wx.exitMiniProgram();
  },

  onTap2() {
    console.log('onTap', getCurrentPages());
    wx.navigateBack();
    // plugin.wxIns.authStore.setIsImageActive(true);
    plugin.wxIns.pluginEventHandler('ImageActive', { params: true });
    // plugin.testFn();
    // if (plugin.payFn && typeof plugin.payFn === 'function') {
    //   console.log('payFn');
    //   wx.navigateBack();
    //   plugin.payFn();
    // }
    // 登录
    // plugin.wxIns.login({
    //   success: async (res: any) => {
    //     const { miniProgram } = plugin.wxIns.getAccountInfoSync();
    //     // 发送 res.code 到后台换取 openId, sessionKey, unionId
    //     console.log(6666, res.code, miniProgram.appId);
    //     const loginRsp = await plugin.wxIns.pluginEventHandler('login', {
    //       url: 'https://cri-test.zplan.qq.com/mini_app/login',
    //       params: {
    //         wxcode: res.code,
    //         wxappId: miniProgram.appId,
    //       }
    //     });
    //     this.setData({
    //       appId: miniProgram.appId,
    //       openId: loginRsp.data.data.openid,
    //     });
    //     // that.data.appId = miniProgram.appId
    //     // that.data.openId = res.data.data.openid
    //     console.log('loginRsp', this.data.openId);
    //   },
    // })
  },
  back() {
    console.log('back===');
    wx.navigateBack();
  },
  async init() {
    console.log('init===');
    try {
      const res = await getNpcModelTypeConfig();
      console.log('res init', res);
      // this.setData({
      //   modelTypeList: res,
      // });
    } catch (error) {
      console.log('error', error);
    }
  },
  onTest4() {
    console.log('onTest');
    const seq = 1;
    const modOpenId = 'AE60A0389D93D79710BCB18396D34688';
    const appId = 'wx7dd995a95de8b93d';
    wx.navigateToMiniProgram({
      appId,
      path: `/miniapp-linker/pages/authorize/index?authType=login&seq=${seq}&modOpenId=${modOpenId}`,
      envVersion: 'develop',
      success(res) {
        console.log('res', res);
        // 打开成功
      },
      fail(err) {
        console.log('err', err);
      },
    });
    plugin.wxIns.onAppShow(async (option: any) => {
      console.log('onshow option===66', option);
      // const getWXcodeRes = await request.post('https://cri-test.zplan.qq.com/mini_app/get_wxcode', {
      //   seq,
      //   modOpenId,
      //   wxappId: appId,
      // });
      // console.log('getWXcodeRes', getWXcodeRes);
      // const requestResult = await request.post('https://cri-test.zplan.qq.com/mini_app/login', {
      //   // @ts-ignore
      //   wxcode: getWXcodeRes.data.wxcode,
      //   wxappId: appId,
      // });
      // console.log('requestResult===', requestResult);
      wx.navigateBack();
    });
  },
});
