type RequestOption = WechatMiniprogram.RequestOption<string | WechatMiniprogram.IAnyObject | ArrayBuffer>;
export type SuccessResponse = WechatMiniprogram.RequestSuccessCallbackResult & {
  config: RequestOption;
  isSuccess: boolean;
};
export type ErrorResponse = WechatMiniprogram.GeneralCallbackResult & {
  config: RequestOption;
  isSuccess: boolean;
};
type Response = ErrorResponse | SuccessResponse;
type DefaultRequestOption = RequestOption & {
  baseUrl?: string;
};

/**
 * 封装wx.request
 */
export class WxRequest {
  defaults: DefaultRequestOption = {
    baseUrl: '',
    url: '',
    data: {},
    method: 'GET',
    header: {
      'content-type': 'application/json',
    },
    timeout: 60000,
    dataType: 'json',
    responseType: 'text',
  };

  interceptors: {
    request: (config: DefaultRequestOption) => DefaultRequestOption;
    response: (response: Response) => any;
  } = {
    request: (config) => config,
    response: (response) => response,
  };

  constructor(params?: Partial<DefaultRequestOption>) {
    this.defaults = {
      ...this.defaults,
      ...params,
    };
  }

  /**
   * 发送请求
   * @param options 请求参数
   * @returns
   */
  request(options: DefaultRequestOption): Promise<Response> {
    options = { ...this.defaults, ...options };
    options = this.interceptors.request(options);
    options.url = `${options.baseUrl}${options.url}`;

    return new Promise((resolve, reject) => {
      wx.request({
        ...options,
        success: (res) => {
          const mergeRes = Object.assign({}, res, { config: options, isSuccess: true });
          resolve(this.interceptors.response(mergeRes)?.data);
        },
        fail: (err) => {
          const mergeErr = Object.assign({}, err, { config: options, isSuccess: false });
          reject(this.interceptors.response(mergeErr));
        },
      });
    });
  }
  /**
   * get请求
   * @param url
   * @param data
   * @param config
   * @returns
   */
  get(url: string, data: Record<string, any>, config: Partial<RequestOption> = {}) {
    return this.request({
      url,
      data,
      method: 'GET',
      ...config,
    });
  }
  /**
   * post请求
   * @param url
   * @param data
   * @param config
   * @returns
   */
  post(url: string, data: Record<string, any>, config: Partial<RequestOption> = {}) {
    return this.request({
      url,
      data,
      method: 'POST',
      ...config,
    });
  }
}

export const request = new WxRequest();
