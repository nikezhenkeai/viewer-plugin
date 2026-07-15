import { getWebUrlConfig } from './api/index';
import { PluginOptions, NavigateToMiniPageReq } from './types';
class Plugin {
  wxIns: WechatMiniprogram.Wx;
  baseUrl: string;
  pluginOptions: null | PluginOptions;
  constructor() {
    this.wxIns = null as unknown as WechatMiniprogram.Wx;
    this.baseUrl = '';
    this.pluginOptions = null;
  }
  init(wx: any, options: PluginOptions) {
    console.log('init', options);
    this.wxIns = wx;
    this.pluginOptions = options;
  }
  async initConfig() {
    console.log('initConfig');
    try {
      const res = await getWebUrlConfig();
      this.baseUrl = res.webUrl;
      console.log('res', res, this.baseUrl);
    } catch (error) {
      console.log('error', error);
    }
  }
  // 打开webview页面接口
  async navigateToWebview(webviewUrl?: string) {
    console.log('navigateToWebview invoke', this.pluginOptions);
    if (this.wxIns) {
      this.wxIns.navigateTo({
        url: webviewUrl ?? this.pluginOptions!.webviewUrl!,
        success: () => {
          console.log('跳转到webview成功');
        },
        fail: (err: any) => {
          console.error('跳转到webview失败', err);
        },
      });
    }
  }
  // 跳转指定小程序指定页面的接口
  navigateToMiniProgramPage(params: NavigateToMiniPageReq): Promise<any> {
    console.log('navigateToMiniPage invoke', 'wxIns', this.wxIns, 'params', params);
    return new Promise<any>((resolve, reject) => {
      if (this.wxIns) {
        let url = params.path;
        if (params.query) {
          const result = Object.entries(params.query)
            .map(([key, value]) => `${key}=${value}`)
            .join('&');
          url = `${url}?${result}`;
        }
        this.wxIns.navigateToMiniProgram({
          appId: params.appid,
          path: url,
          envVersion: params.version,
          success: (res) => {
            console.log('跳转指定小程序指定页面成功', res);
            resolve(res);
          },
          fail(err) {
            console.log('跳转指定小程序指定页面失败', err);
            reject(err);
          },
        });
      }
    });
  }
  // 路由返回场景运营方webview页面接口
  backToSceneWebview(extraData?: Record<string, any>) {
    console.log('backSceneOperator invoke', 'wxIns', this.wxIns);
    if (this.wxIns) {
      this.wxIns.navigateBackMiniProgram({
        extraData,
        success(res) {
          console.log('success', res);
        },
        fail(err) {
          console.log('fail', err);
        },
      });
    }
  }
  // async onOpenWebviewAsync(sceneUrl: string, cb: (appId: string, path: string) => void) {
  //   try {
  //     console.log('onOpenWebviewAsync', sceneUrl);
  //     const res = await getMiniConfig();
  //     console.log('getMiniConfig', res);
  //     cb(res.appid, `${res.path}?sceneUrl=${sceneUrl}`);
  //   } catch (error) {
  //     console.log('error', error);
  //   }
  // },
  // 获取h5全地址
  getWebFullUrl(sceneUrl: string, openId?: string) {
    console.log('getWebFullUrl', sceneUrl, 'openId', openId);
    // const base = this.baseUrl || 'https://res.cymini.qq.com/team6-base/gs-viewer/viewer/index.html';
    // console.log('base', base);
    // return `${base}#/viewer?sceneUrl=${sceneUrl}&openId=${openId}`;
    return `https://res.cymini.qq.com/team6-base/gs-viewer/viewer/view/index.html#/viewer?sceneUrl=${sceneUrl}&openId=${openId}`;
    // 父页面
    // return `http://10.30.227.52:8081`;
    // return 'http://192.168.1.108:8080/';
  }
}
module.exports = new Plugin();
