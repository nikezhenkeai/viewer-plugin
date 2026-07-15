const globalApp = getApp();
Component({
  properties: {
    // Header 标题
    title: {
      type: String,
      value: '',
    },
    // 是否需要 fixed to top (页面超过一屏时候需要)
    fixed: {
      type: Boolean,
      value: false,
    },
    // 导航左上角返回路径
    target: {
      type: String,
      value: '',
    },
    // 强制显示返回上一页
    forceRequireBack: {
      type: String,
      value: '',
    },
    roomMode: {
      type: String,
      value: '',
    },
    background: {
      type: String,
      value: '#fff',
    },
    titleAlign: {
      type: String,
      value: 'center',
    },
    titleColor: {
      type: String,
      value: '#191A45',
    },
    paddingBottom: {
      type: Number,
      value: 0,
    },
  },
  data: {
    requireBack: true,
    backLevel: 1,
    navHeight: 64,
    navTitleHeight: 32,
    marginTop: 26,
  },
  lifetimes: {
    created() {},
    attached() {
      const data = wx.getMenuButtonBoundingClientRect();
      const { top, height } = data;
      this.setData({
        navHeight: height + top + this.data.paddingBottom,
        navTitleHeight: height,
        marginTop: top,
      });
    },
    ready() {
      this._policyIconBtn(); // 根据页面栈策略显示左上角按钮图标
    },
  },
  /**
   * 组件的方法列表
   */
  methods: {
    navBack() {
      // 派对房间有自己的返回事件，这里直接返回，不作处理
      if (this.data.roomMode === 'party') {
        this.triggerEvent('partyRoomBack');
        return;
      }
      // 指定返回某个路径
      const pageList = getCurrentPages();
      if (this.data.target !== '') {
        const targetIndex: any = pageList.findIndex((item) => item.route === this.data.target);
        if (targetIndex >= 1) {
          wx.navigateBack({
            delta: pageList.length - targetIndex - 1,
          });
        } else if (targetIndex < 0) {
          wx.navigateTo({ url: this.data.target });
        }
        // 要不然默认返回上一页
      } else if (pageList.length > 1) {
        wx.navigateBack({
          delta: 1,
        });
      } else {
        wx.reLaunch({ url: `/pages/index/index?returnInfo=${globalApp.globalData.returnInfo}` });
      }
    },
    _policyIconBtn() {
      const pageList = getCurrentPages(); // 当前页面堆栈
      let requireBack = false;
      if (this.data.forceRequireBack === '') {
        requireBack = !(pageList.length <= 1);
      } else {
        requireBack = this.data.forceRequireBack === 'yes';
      }
      this.setData({
        requireBack,
      });
    },
  },
});
