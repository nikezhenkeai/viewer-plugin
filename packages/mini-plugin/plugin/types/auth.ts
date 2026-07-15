export interface GetOpenidConfigRsp {
  data: {
    code: number;
    data: OpenidList;
  };
}
export interface OpenidList {
  openid: string;
}

export interface LoginRsp {
  openid: string;
  sessionKey: string;
}

export interface MiniConfig {
  appid: string;
  path: string;
}

export interface WebUrlConfig {
  webUrl: string;
}
export enum ModelType {
  GreenHeadBaby = 'GreenHeadBaby',
  BigHeadBaby = 'BigHeadBaby',
}
export interface NpcModelTypeConfig {
  modelType: ModelType.GreenHeadBaby;
  imgPortraitUrl: string;
  imgUrl: string;
  imgMode: string;
  imgPortraitMode: string;
  buttonClassName: string;
  closeClassNamePortrait: string;
  btnText: string;
}
