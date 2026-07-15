import { appid } from '../../config/index';
import { getQueryString, extractSceneUrl } from '../../utils/util';
import { authStore } from '../../stores/auth';
import { operators } from '../../libs/rxjs/index';

import { authService } from '../../services/index';
import { ScenePosConfig } from '../../types/auth';

// index.ts
Page({
  data: {
    url: '',
    options: {} as { modelUrl?: string },
    isAuth: false,
    sceneList: [] as ScenePosConfig[],
  },

  onLoad(options) {
    console.log('webviewpage3', options);
    // let url = `http://10.31.46.20:8080/#/viewer?sceneUrl=${modelUrl}`;
    const url = `https://res.cymini.qq.com/team6-base/gs-viewer3/index.html#/viewer2?sceneUrl=${
      options.sceneUrl
    }&avatarUrl=${options.avatarUrl}&modelTexture=${options.modelTexture}&aniList=${options.aniList}&height=${
      options.height
    }&t=${Date.now()}`;
    console.log('url', url);
    this.setData({
      url,
    });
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
    authStore.props.sceneList
      .pipe(
        operators.tap((v) => {
          console.log('index sceneList==', v);
          this.setData({
            // @ts-ignore
            sceneList: v,
          });
        }),
      )
      .subscribe();
  },
  onShow() {},
  getShareImageUrl(url: string) {
    console.log('this.data.options', this.data.options);
    if (url && url?.indexOf('castle') > 0) {
      return 'https://image.mogs.qq.com/mogs/timi-activity/gs-viewer/gs-mp/v1/img/share/share_gothic_castle.png';
    }
    return 'https://image.mogs.qq.com/mogs/timi-activity/gs-viewer/gs-mp/v1/img/share/share.png';
  },
  // @ts-ignore
  async onShareAppMessage(res) {
    const rsp = await authService.createActivityId(appid);
    console.log('rsp', rsp);
    wx.updateShareMenu({
      withShareTicket: true,
      isPrivateMessage: true,
      activityId: rsp?.activityId,
    });
    console.log('onShareAppMessage res', res);
    const sceneUrl = extractSceneUrl(res.webViewUrl!, 'sceneUrl');
    const itemInfo = this.data.sceneList.find((item) => item.modelUrl === sceneUrl);
    const query = getQueryString(res.webViewUrl!);
    console.log('query', query, 'sceneUrl', sceneUrl, 'itemInfo', itemInfo);
    return {
      title: itemInfo?.shareName,
      path: `/pages/index/index?${query}`,
      imageUrl: itemInfo?.imgUrl,
      query,
    };
  },
  onMessage(e: any) {
    console.log(999992, e.detail.data);
    if (e.detail.data.length > 0) {
      authStore.setModelType(e.detail.data[0].modelType);
    }
    // globalData.isFromH5 = true;
    // this.payHandle();
  },
});
