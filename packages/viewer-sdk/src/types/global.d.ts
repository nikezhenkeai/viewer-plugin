interface Window {
  WeixinJSBridge: any,
  __wxjs_environment: any,
  wx: any;
}

declare module '*?url' {
  const url: string;
  export default url;
}
