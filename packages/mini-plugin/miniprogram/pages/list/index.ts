import { appid, myModelInfo } from '../../config/index';
import { operators } from '../../libs/rxjs/index';
import { authService } from '../../services/index';
import { authStore } from '../../stores/auth';
import { ScenePosConfig } from '../../types/auth';
import { seqManager } from '../../utils/index';
const { globalData } = getApp<IAppOption>();
Page({
  data: {
    debug: true, // 全屏预览开关状态
    sceneList: [] as ScenePosConfig[],
    isAuth: false,
    options: {} as { auth?: string; invite?: string },
    isMobile: true,
  },
  onLoad(options: any) {
    this.setData({
      options,
    });
    authStore.props.isAuth
      .pipe(
        operators.tap((v) => {
          console.log('isAuth==', v);
          this.setData({
            isAuth: v,
          });
        }),
      )
      .subscribe();
    authStore.props.isRoot
      .pipe(
        operators.tap((v) => {
          console.log('isRoot==', v);
          if (v) {
            wx.showShareMenu({
              withShareTicket: true,
              menus: ['shareAppMessage'],
            });
          } else {
            wx.hideShareMenu();
          }
        }),
      )
      .subscribe();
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
    authStore.props.sceneList
      .pipe(
        operators.tap((v) => {
          console.log('list sceneList==', v);
          this.setData({
            // @ts-ignore
            sceneList: v,
          });
        }),
      )
      .subscribe();
  },
  onShow() {
    console.log('onShow', 111111);
  },
  // 全屏预览开关切换
  onFullscreenToggle(e: any) {
    const debug = e.detail.value;
    this.setData({
      debug,
    });
  },

  // 跳转到首页（支持全屏参数）
  async navigateToIndex(e: any) {
    if (!globalData.modelInfo) {
      console.log(globalData.modelInfo);
      this.getMyModel();
    }
    const myModel = await myModelInfo.ready;
    // globalData.avatarUrl = myModel.avatarUrl;
    globalData.modelInfo = myModel;
    const { id } = e.currentTarget.dataset;
    const { debug } = this.data;
    const base = '/pages/index/index';
    const itemInfo = this.data.sceneList.find((item) => item.id === id);
    console.log('itemInfo==', itemInfo);
    if (!itemInfo) return;
    // const url = `${base}?debug=${debug ? 'true' : 'false'}&sceneUrl=${itemInfo.modelUrl}&avatarUrl=${
    //   globalData.avatarUrl
    // }`;
    let modelTexture = '';
    if (globalData?.modelInfo?.modelTexture?.textures) {
      modelTexture = JSON.stringify(globalData.modelInfo.modelTexture.textures);
    }
    const url = `${base}?debug=${debug ? 'true' : 'false'}&sceneUrl=${itemInfo.modelUrlV2}&avatarUrl=${
      globalData.modelInfo.glbUrl
    }&modelTexture=${modelTexture}&aniList=${JSON.stringify(globalData.modelInfo.animationList)}&height=${
      globalData.modelInfo.planBaseInfo.height
    }`;
    globalData.webviewUrl = url;
    globalData.curSceneId = id;
    globalData.curModelConfig = itemInfo;
    wx.navigateTo({
      url,
      success: () => {
        console.log('跳转到首页成功', { debug });
      },
      fail: (err) => {
        console.error('跳转到首页失败', err);
        wx.showToast({
          title: '跳转失败',
          icon: 'error',
        });
      },
    });
  },

  // 跳转到模型页面
  navigateToSimpleViewer() {
    wx.navigateTo({
      url: '/pages/model/index',
      success: () => {
        console.log('跳转到模型页面成功');
      },
      fail: (err) => {
        console.error('跳转到模型页面失败', err);
        wx.showToast({
          title: '跳转失败',
          icon: 'error',
        });
      },
    });
  },

  // 通用页面跳转方法
  navigateToPage(e: any) {
    const { path } = e.currentTarget.dataset;
    if (path) {
      wx.navigateTo({
        url: path,
        success: () => {
          console.log(`跳转到 ${path} 成功`);
        },
        fail: (err) => {
          console.error(`跳转到 ${path} 失败`, err);
          wx.showToast({
            title: '跳转失败',
            icon: 'error',
          });
        },
      });
    }
  },
  async onShareAppMessage() {
    console.log('onShareAppMessage=');
    const res = await authService.createActivityId(appid);
    console.log('res', res);
    wx.updateShareMenu({
      withShareTicket: true,
      isPrivateMessage: true,
      activityId: res?.activityId,
    });
    return {
      title: 'hihi小世界',
      path: '/pages/list/index',
      imageUrl: 'https://image.mogs.qq.com/mogs/timi-activity/gs-viewer/gs-mp/v1/img/share/share.png',
    };
  },
  getMyModel() {
    console.log('GetMyModel');
    wx.navigateToMiniProgram({
      appId: 'wxf722beac911a6047',
      path: `/pages/index/index?miniApi=GetMyModel&seq=${seqManager.getSeq()}`,
      envVersion: 'trial',
      // envVersion: 'develop',
      success() {
        console.log(' navigateToMiniProgram success');
      },
      fail(err) {
        console.log(' navigateToMiniProgram fail', err);
      },
    });
  },
});
