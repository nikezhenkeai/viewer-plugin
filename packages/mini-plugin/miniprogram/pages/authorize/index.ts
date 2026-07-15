// index.ts
import { authStore } from '../../stores/auth';
import { MiniAppLinker } from '../../libs/miniapp-linker-sdk/miniapp-linker';
import { operators } from '../../libs/rxjs/index';

enum AuthorizeType {
  Default = 'default',
  Login = 'login',
  Pay = 'pay',
}
enum ModelType {
  GreenHeadBaby = 'GreenHeadBaby',
  BigHeadBaby = 'BigHeadBaby',
}
const baseUrl = 'https://res.cymini.qq.com/web/gs_viewer_h5/viewer/index.html#/metaverse';
// const baseUrl = 'http://localhost:5173#/';

interface OnShowOption extends Record<string, any> {
  authType: AuthorizeType;
  seq: string;
  modOpenId: string;
  payData?: string;
}
const { globalData } = getApp<IAppOption>();
Page({
  miniAppAuth: null as null | MiniAppLinker,
  data: {
    authorizeType: AuthorizeType.Default,
    showExitBtn: false,
    payResult: '',
    isPaying: false,
    isPaySuccess: false,
    url: `${baseUrl}?interaction=true`,
    isGoMini: false,
    options: {} as any,
    // 横屏
    // @ts-ignore
    isPortrait: wx.getSystemSetting().deviceOrientation === 'portrait',
    isMobile: true,
    modelType: ModelType.BigHeadBaby,
    modelTypeList: [],
  },

  onLoad(option: OnShowOption) {
    console.log('onLoad======1112', option);
    // const itemInfo = this.data.appIdConfigList.find(item=> item.id === globalData.curSceneId);
    this.setData({
      options: option,
      modelType: option?.modelType || ModelType.BigHeadBaby,
      // curAppIdConfig: itemInfo
    });
    wx.onWindowResize((res: any) => {
      console.log('onWindowResize', res);
      if (res.deviceOrientation === 'portrait') {
        this.setData({
          isPortrait: true,
        });
      } else {
        this.setData({
          isPortrait: false,
        });
      }
    });
    authStore.props.isMobile
      .pipe(
        operators.tap((v) => {
          console.log('isMobile==', v);
          this.setData({
            isMobile: v,
          });
        }),
      )
      .subscribe();
    authStore.props.npcModelTypeList
      .pipe(
        operators.tap((v) => {
          console.log('authorize npcModelTypeList==', v);
          this.setData({
            // @ts-ignore
            modelTypeList: v,
          });
        }),
      )
      .subscribe();
    // wx.navigateToMiniProgram({
    //   appId: 'wx25f982a55e60a540',
    //   path: '/product/pages/selectCoupon/couponList',
    //   envVersion: 'release',
    //   success: (res) => {
    //     // 打开成功
    //     console.log('res===', res);
    //     this.setData({
    //       isGoMini: true,
    //     });
    //   },
    //   fail: (err)=> {
    //     this.redirectToScene();
    //   },
    // });
    if (option.isPay) {
      this.setData({
        url: `${baseUrl}?isPay=${option.isPay}&interaction=true`,
      });
    }
  },

  async onShow() {
    console.log('onShow===', globalData.webviewUrl);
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
      console.log('globalData.webviewUrl===', globalData.webviewUrl);
      if (globalData.webviewUrl) {
        let url = globalData.webviewUrl;
        if (this.data.options.modelPos) {
          url += `&modelPos=${this.data.options.modelPos}`;
        }
        wx.redirectTo({
          url,
        });
      }
    }
  },
  wxlogin() {
    return new Promise((resolve, reject) => {
      wx.login({
        success(res) {
          if (res.code) {
            resolve(res.code);
          } else {
            reject(res.errMsg);
          }
        },
      });
    });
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

  onTap(e: any) {
    console.log('onTap==', e.currentTarget.dataset);
    const { appid, path } = e.currentTarget.dataset;
    wx.navigateToMiniProgram({
      appId: appid,
      path,
      envVersion: 'release',
      success: (res) => {
        // 打开成功
        console.log('res===', res);
        this.setData({
          isGoMini: true,
        });
      },
      fail(err) {
        console.log('err===', err); // 打开失败
      },
    });
  },
  back() {
    console.log('back===');
    wx.navigateBack();
  },
});
