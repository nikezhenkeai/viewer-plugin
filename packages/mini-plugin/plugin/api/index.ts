import { MiniConfig, WebUrlConfig, NpcModelTypeConfig } from '../types/auth';
export const getMiniConfig = () =>
  new Promise<MiniConfig>((resolve, reject) => {
    wx.request({
      url: 'https://api.wuji.qq.com/x/api/wuji_cache/object/68c37ec1728f9a0378ccad33?appid=my_buddy_test&schemaid=mini_plugin&schemakey=fcd7776e7df54249951eb32b88a71067',
      method: 'GET',
      success: (res: any) => {
        console.log('getSceneConfig res', res);
        if (res.data.code === 200) {
          resolve(res.data.data);
        } else {
          reject({
            code: res.data.code,
          });
        }
      },
      fail: (err) => {
        console.error('getOpenidConfig err', err);
        reject(err);
      },
    });
  });
export const getWebUrlConfig = () =>
  new Promise<WebUrlConfig>((resolve, reject) => {
    wx.request({
      url: 'https://api.wuji.qq.com/x/api/wuji_cache/object/68c3c95145bfe1d1bb6ccab9?appid=my_buddy_test&schemaid=web_url&schemakey=b56deab83ca14ac0b78633a2edcd9259',
      method: 'GET',
      success: (res: any) => {
        console.log('getWebUrlConfig res', res);
        if (res.data.code === 200) {
          resolve(res.data.data);
        } else {
          reject({
            code: res.data.code,
          });
        }
      },
      fail: (err) => {
        console.error('getWebUrlConfig err', err);
        reject(err);
      },
    });
  });

export const getNpcModelTypeConfig = () =>
  new Promise<NpcModelTypeConfig[]>((resolve, reject) => {
    wx.request({
      url: 'https://api.wuji.qq.com/x/api/wuji_cache/object?appid=my_buddy_test&schemaid=npc_model_type_list&schemakey=4f00853cd46449f89a711bbbd1f811ba',
      method: 'GET',
      success: (res: any) => {
        console.log('getNpcModelTypeConfig res', res);
        if (res.data.code === 200) {
          resolve(res.data.data);
        } else {
          reject({
            code: res.data.code,
          });
        }
      },
      fail: (err) => {
        console.error('getNpcModelTypeConfig err', err);
        reject(err);
      },
    });
  });
