import { Env, env } from './base';

export const networkConfig = {
  reConnectTime: 5000, // 重连时间
  requestTimeoutTime: 20000, // 请求超时时间
  heartbeatTime: 5000, // 心跳间隔时间
  socketConnectTimeoutTime: 5000, // 建立websocket连接超时时间
  defaultRetryTimes: 0, // 默认重试次数
  defaultSendImmediately: false, // 默认非立马发送
  defaultSerial: false, // 默认是非串行发送
};
const HttpServerUrls: Record<Env, string> = {
  dev: 'http://10.30.227.30:8080',
  test: 'https://cri-test.zplan.qq.com',
  prod: 'https://cri.zplan.qq.com',
};
export const httpServerUrl = HttpServerUrls[env];
