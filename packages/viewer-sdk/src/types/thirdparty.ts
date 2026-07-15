import type * as THREE from 'three';
import { InteractionZone } from './gs';

/**
 * 第三方 API 接口（可选实现）
 * 只需要实现 init 方法，其他方法可根据需要添加
 */
export interface ThirdPartyApi {
  init: (scene: THREE.Scene) => void;
  [key: string]: any; // 允许任意方法，供 triggerCallback/confirmCallback 调用
}

export interface ThirdPartyApiRsp {
  thirdPartyApi: ThirdPartyApi;
}
