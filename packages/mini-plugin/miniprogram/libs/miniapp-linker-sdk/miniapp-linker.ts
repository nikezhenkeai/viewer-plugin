export class MiniAppLinker {
  private appId: string;
  // private sessionId: string;
  private modOpenId: string;
  private seq: string;

  constructor(option: { modOpenId: string; seq: string }) {
    this.appId = wx.getAccountInfoSync().miniProgram.appId;
    // this.sessionId = option.sessionId;
    this.modOpenId = option.modOpenId;
    this.seq = option.seq;
  }

  setSeq(seq: string) {
    this.seq = seq;
  }

  async acceptMiniAppLogin() {
    return new Promise(async (resolve, reject) => {
      try {
        const code = await this.wxlogin();
        console.log('acceptMiniAppLogin', code, this.modOpenId, this.appId, this.seq);
        wx.request({
          url: 'https://cri-test.zplan.qq.com/mini_app/set_wxcode',
          method: 'POST',
          data: {
            wxcode: code,
            modOpenId: this.modOpenId,
            wxappId: this.appId,
            seq: this.seq,
          },
          success: (res) => {
            console.log(res.data);
            resolve(res.data);
          },
          fail: (res) => {
            console.error('request:error', res);
            reject(res.errMsg);
          },
          complete: () => {
            console.log('complete');
          },
        });
      } catch (e) {
        console.error('acceptMiniAppLogin:error', e);
        reject(e);
      }
    });
  }

  async acceptMiniAppPay(data: string, cb?: (res: 'success' | 'fail') => void) {
    const payData = JSON.parse(decodeURIComponent(data));
    wx.requestPayment({
      ...payData,
      success() {
        cb?.('success');
      },
      fail() {
        cb?.('fail');
      },
    });
  }

  sendMessageToApp(message: string) {
    if (this.seq === '') throw new Error('no seq');
    return new Promise(async (resolve, reject) => {
      wx.request({
        url: 'https://cri-test.zplan.qq.com/mini_app/set_command',
        method: 'POST',
        data: {
          command: message,
          modOpenId: this.modOpenId,
          wxappId: this.appId,
          seq: this.seq,
        },
        success: (res) => {
          resolve(res.data);
        },
        fail: (res) => {
          console.error('request:error', res);
          reject(res.errMsg);
        },
      });
    });
  }

  private async wxlogin() {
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
  }
}
