Page({
  miniAppAuth: null as null,
  onLoad() {
    wx.showModal({
      title: '未授权',
      content: '本小程序仅限受邀人员访问',
      showCancel: false,
      confirmText: '我知道了',
      success(res) {
        if (res.confirm) {
          // @ts-ignore
          wx.exitMiniProgram();
        }
      },
    });
  },
});
