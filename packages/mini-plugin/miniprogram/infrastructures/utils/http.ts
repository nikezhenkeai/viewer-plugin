import { httpServerUrl } from '../configs/index';
import { convertKeysToCamelCase } from '../../utils/index';
import { ReqCmd, ReqCmdPayloads, ResCmdPayloads } from '../../types/index';

type Method = 'OPTIONS' | 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE' | 'TRACE' | 'CONNECT';
/**
 * 供外部get请求调用
 */
function get<T extends ReqCmd>(url: T, params: Partial<ReqCmdPayloads[T]>): Promise<ResCmdPayloads[T]> {
  return request(url, params, 'GET') as unknown as Promise<ResCmdPayloads[T]>;
}

/**
 * 供外部post请求调用
 */
function post<T extends ReqCmd>(url: T, params: Partial<ReqCmdPayloads[T]>): Promise<ResCmdPayloads[T]> {
  return request(url, params, 'POST') as unknown as Promise<ResCmdPayloads[T]>;
}

/**
 * function: 封装网络请求
 * @url URL地址
 * @params 请求参数
 * @method 请求方式：GET/POST
 */
async function request(url: string, params: any, method: Method) {
  console.log('request', params);
  return new Promise<void>((resolve, reject) => {
    wx.request({
      url: httpServerUrl + url,
      data: params,
      method,
      success(res: any) {
        console.log('响应', res.data);
        if (res.data) {
          if (res.data.code === 0) {
            resolve(convertKeysToCamelCase(res.data.data));
          } else {
            const msg = '服务未发布或正在维护，请稍后再试';
            wx.showToast({
              title: msg,
              icon: 'none',
            });
            reject(msg);
          }
        }
      },
      fail(error: any) {
        console.log('request fail', error);
        reject(error);
      },
    });
  });
}

export const http = {
  post,
  get,
};
