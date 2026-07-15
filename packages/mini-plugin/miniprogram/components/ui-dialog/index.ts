import { base } from '../../data-center/shared-stores/index';

export interface DialogOption {
  show?: boolean;
  title?: string;
  content?: string;
  showCancel?: boolean;
  cancelText?: string;
  cancelColor?: string;
  cancelBg?: string;
  confirmText?: string;
  confirmColor?: string;
  confirmBg?: string;
  success?: string;
}
Component({
  properties: {
    dialogOption: {
      type: Object,
      value: {
        show: false,
        title: '',
        content: '',
        showCancel: false,
        cancelText: '取消',
        cancelColor: '#fff',
        cancelBg: '#83859E',
        confirmText: '确认',
        confirmColor: '#fff',
        confirmBg: '#13C5FF',
        success: '',
      },
    },
  },
  observers: {
    dialogOption(value) {
      if (value.show) {
        this.setData({
          curZIndex: base.getCurZindex(),
        });
      }
    },
  },
  data: {
    curZIndex: 100,
  },
  lifetimes: {},
  /**
   * 组件的方法列表
   */
  methods: {
    hideDialog() {
      this.setData({
        dialogOption: {
          show: false,
          title: '',
          content: '',
          showCancel: false,
          cancelText: '取消',
          cancelColor: '#fff',
          cancelBg: '#83859E',
          confirmText: '确认',
          confirmColor: '#fff',
          confirmBg: '#13C5FF',
        },
      });
    },
    comfirmFunc() {
      this.triggerEvent('success', { comfirm: true });
      this.hideDialog();
    },
    cancelFunc() {
      this.triggerEvent('success', { comfirm: false });
      this.hideDialog();
    },
  },
});
