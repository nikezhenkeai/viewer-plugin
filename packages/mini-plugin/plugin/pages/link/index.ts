import { AuthorizeType, EnvVersion } from '../../types/index';

interface OnShowOption extends Record<string, any> {
  authType: AuthorizeType;
  seq: string;
  modOpenId: string;
  payData?: string;
  appId: string;
  envVersion?: EnvVersion;
  path: string;
}
Page({
  data: {
    authorizeType: AuthorizeType.Default,
    isGoMini: false,
    options: {} as unknown as OnShowOption,
  },

  onLoad(option: OnShowOption) {
    console.log('link onLoad', option);
    this.setData({ authorizeType: option.authType, options: option });
  },

  async onShow() {
    console.log('onShow');
    if (this.data.isGoMini) {
      this.setData({
        isGoMini: false,
      });
      wx.navigateBack();
    }
  },
  async onAuth() {
    try {
      console.log('onTest2', this.data.options);
      const { appId, authType, envVersion, payData, path: basePath = '/pages/list/index' } = this.data.options;
      let path = `${basePath}?authType=${authType}`;
      if (authType === AuthorizeType.Pay && payData) {
        console.log('data===', payData);
        path += `&payData=${payData}`;
      }
      wx.navigateToMiniProgram({
        appId,
        path,
        envVersion,
        success: (res) => {
          console.log('res', res);
          this.setData({
            isGoMini: true,
          });
        },
        fail(err) {
          console.log('err', err);
        },
      });
    } catch (error) {
      console.log('onAuth error', error);
    }
  },
});
