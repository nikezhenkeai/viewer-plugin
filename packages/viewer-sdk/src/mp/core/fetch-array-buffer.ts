export function createWXRequestArrayBuffer() {
  return (url: string) =>
    new Promise<ArrayBuffer>((resolve, reject) => {
      if (typeof wx === 'undefined' || typeof wx.request !== 'function') {
        reject(new Error('当前环境不支持 wx.request')); 
        return;
      }
      wx.request({
        url,
        method: 'GET',
        responseType: 'arraybuffer',
        success: (res) => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(res.data as ArrayBuffer);
          } else {
            reject(new Error(`模型下载失败: ${res.statusCode}`));
          }
        },
        fail: (err) => reject(new Error((err as WechatMiniprogram.GeneralCallbackResult)?.errMsg || '网络请求失败')),
      });
    });
}
