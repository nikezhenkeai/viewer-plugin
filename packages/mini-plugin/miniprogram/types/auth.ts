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

export interface ScenePosConfig {
  geometry: string;
  geometryPos: string;
  id: string;
  modelPos: string;
  modelUrl: string;
  modelUrlV2: string;
  name: string;
  shareName: string;
  imgUrl: string;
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
