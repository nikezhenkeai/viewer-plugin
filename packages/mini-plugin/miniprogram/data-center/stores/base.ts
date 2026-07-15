import { dataCenter } from '../../infrastructures/index';

export interface SafeAreaInset {
  /** 安全区距离上边缘距离（单位 px） */
  top: number;
  /** 安全区距离下边缘距离（单位 px） */
  bottom: number;
  /** 安全区距离左边缘距离（单位 px） */
  left: number;
  /** 安全区距离右边缘距离（单位 px） */
  right: number;
}
// 玩家信息
interface BaseProps extends Record<string, unknown> {
  /**
   * 安全区信息
   *
   * @description 数据来源于 {@link wx.getSystemInfo}。
   */
  safeAreaInset: SafeAreaInset;
  baseText: string;
}
/**
 * 用户额外信息 Store
 */

class Base extends dataCenter.Store<BaseProps> {
  constructor() {
    super({
      safeAreaInset: {
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
      },
      baseText: 'hello',
    });
  }

  setBaseData(data: string): void {
    this.controllers.baseText.next(data);
  }
}

export const base = new Base();
