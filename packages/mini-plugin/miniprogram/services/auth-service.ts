import { ReqCmd, LoginRsp } from '../types/index';
import { http } from '../infrastructures/utils/index';
import { appid } from '../config/index';

class AuthService {
  // 登录
  async login() {
    return new Promise<LoginRsp>((resolve, reject) => {
      wx.login({
        success: async (res) => {
          console.log('login success', res);
          try {
            const result = await http.post(ReqCmd.Login, { wxappId: appid, wxcode: res.code });
            console.log('login', result);
            resolve(result);
          } catch (error) {
            reject('登录失败');
          }
        },
        fail: (err) => {
          console.log('login fail', err);
          reject(err);
        },
      });
    });
  }
  // 无极openid配置
  async getOpenidConfig(): Promise<string[] | void> {
    try {
      const result = await http.get(ReqCmd.GetOpenidConfig, {});
      console.log('getOpenidConfig', result);
      return result;
    } catch (error) {
      console.error('getOpenidConfig fail');
    }
  }
  // 创建activityId
  async createActivityId(appid: string): Promise<{ activityId: string } | void> {
    try {
      console.log('createActivityId==', appid);
      const result = await http.post(ReqCmd.CreateActivityId, { appid });
      console.log('createActivityId', result);
      return result;
    } catch (error) {
      console.error('createActivityId fail');
    }
  }
}

export const authService = new AuthService();
