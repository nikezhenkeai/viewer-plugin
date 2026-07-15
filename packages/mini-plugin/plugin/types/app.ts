export interface Plugin {
  init(wxIns: any): void;
}
export enum AuthorizeType {
  Default = 'default',
  Login = 'login',
  Pay = 'pay',
}
export enum EnvVersion {
  Develop = 'develop',
  Trial = 'trial',
  Release = 'release',
}
export interface PluginOptions {
  webviewUrl: string; // 给定的webview页面url
  metaUrl: string; // meta.json路径
  authUrl: string; // 权跳转其他小程序的页面路径
  hostMiniOpenId?: string;
}
export interface NavigateToMiniPageReq {
  appid: string;
  version: EnvVersion;
  path: string;
  query?: Record<string, string | number>;
}
