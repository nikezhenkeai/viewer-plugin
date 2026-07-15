// @ts-nocheck
Component({
  properties: {},

  data: {
    items: [],
    isOfficalImgClick: false,
    args: {
      withCredentials: true,
      lang: 'zh_CN',
    },
  },
  lifetimes: {
    attached() {
      console.log('attached', wx.getLaunchOptionsSync(), 'origin1');
      // 在组件实例进入页面节点树时执行
    },
    detached() {
      // 在组件实例被从页面节点树移除时执行
    },
  },
  ready() {
    console.log('ready===', wx.getLaunchOptionsSync());
  },
  pageLifetimes: {
    show(options) {
      const { query } = wx.getLaunchOptionsSync();
      console.log('onShow111111', options, query);
    },
    hide() {
      // 页面被隐藏
      console.log('hide', wx.getLaunchOptionsSync());
      if (this.data.isOfficalImgClick) {
        this.setData({
          isOfficialBack: true,
          isOfficalImgClick: false,
        });
      }
    },
    resize(size) {
      // 页面尺寸变化
    },
  },

  methods: {
    // 调用外部实现的 openWebview
    openExternalWebview(url) {
      this.triggerEvent('openWebview', { url, data: { sceneUrl: '123', appId: 'wx9bf133f8fb32ed75' } });
    },
    onClickSomeBtn() {
      this.openExternalWebview('https://res.cymini.qq.com/team6-base/gs-viewer/viewer/index.html');
      // wx.navigateToMiniProgram({
      //   // appId: 'wx7dd995a95de8b93d',
      //   // path: '/pages/index/index',
      //   appId: 'wx25f982a55e60a540',
      //   path: '/activity/pages/coupon/index?p=McSaver',
      //   envVersion: 'release',
      //   success: (res) => {
      //     // 打开成功
      //     console.log('res===', res);
      //     this.setData({
      //       isGoMini: true,
      //     });
      //   },
      //   fail(err) {
      //     console.log('err===', err); // 打开失败
      //   },
      // });
    },
    launchAppError(res) {
      console.log('launchAppError', res);
    },
    onlongpress() {
      this.setData({
        isOfficalImgClick: true,
      });
    },
    test() {
      console.log('test');
      wx.navigateToMiniProgram({
        appId: 'wxf722beac911a6047',
        path: '/pages/index/index',
        envVersion: 'trial',
        success(res) {
          console.log('res', res);
          // 打开成功
        },
        fail(err) {
          console.log('err', err);
        },
      });
    },
    loginSuccess(res) {
      console.log(res.detail);
    },
    loginFail(res) {
      console.log(res);
    },
    pay() {
      console.log(666333);
    },
  },
});
