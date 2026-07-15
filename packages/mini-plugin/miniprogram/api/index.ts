import { ScenePosConfig, NpcModelTypeConfig } from '../types/auth';
export const getSceneConfig = () =>
  new Promise<ScenePosConfig[]>((resolve, reject) => {
    wx.request({
      url: 'https://api.wuji.qq.com/x/api/wuji_cache/object?appid=my_buddy_test&schemaid=scene_pos_config_v2&schemakey=31bfc3054bb54a299ccf2c06a33162d9',
      method: 'POST',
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
