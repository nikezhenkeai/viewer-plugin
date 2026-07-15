/// <reference path="./types/index.d.ts" />

interface IAppOption {
  globalData: {
    userInfo?: WechatMiniprogram.UserInfo,
    openId: string,
    appId: string,
    platform?: 'ios' | 'android',
    isPay?: boolean,
    isFromH5?: boolean,
    webviewUrl?: string,
    isGoMini?: boolean,
    curSceneId?: string,
    auth?: string,
    invite?: string,
    curModelConfig?: any,
    isQQEnv?: boolean,
    avatarUrl?: string,
    modelInfo: IModelInfo | null
  }
  userInfoReadyCallback?: WechatMiniprogram.GetUserInfoSuccessCallback,
  onShareAppMessage?: () => void,
  onShareTimeline?: () => void,
  init: () => void,
}

interface IMusic {
  src: string, singer: string, name: string, time: string, isNeedVip: boolean
}

interface PlanBaseInfo {
  height: number;
}
interface IModelInfo  {
  glbUrl: string;
  imgUrl: string;
  modelTexture: {
    textures: {
      category: string;
      color: number;
      meshes: string;
    }[];
  };
  planId: string;
  planType: number;
  animationList: {name: string,url: string, animationIdxs: number[]}[],
  planBaseInfo: PlanBaseInfo;
}
