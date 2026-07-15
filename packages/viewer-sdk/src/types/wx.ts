export interface PageStateChangeRsp {
  active: boolean;
}
export interface EnvRsp {
  miniprogram: boolean;
}
export interface PlatformWechat {
  // 初始化微信sdk
  initWxSdk(sdkUrl: string): void;
  // 监听小程序是否在前台
  onPageStateChange(cb: (res: PageStateChangeRsp) => void): void;
  // 跳转到小程序页面
  navigateTo(url: { url: string }): void;
  // 返回上一页
  navigateBack(): void;
  switchTab(url: { url: string }): void;
  reLaunch(url: { url: string }): void;
  redirectTo(url: { url: string }): void;
  postMessage(data: Record<string, any>): void;
  getEnv(cb: (res: EnvRsp) => void): void;
}
export interface PlatformAdapter {
  wechat: PlatformWechat;
}
