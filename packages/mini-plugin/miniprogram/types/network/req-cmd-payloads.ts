import { ReqCmd } from './cmd-code';
import {} from '../../types/index';
export interface ReqCmdPayloads {
  [ReqCmd.Login]: { wxappId: string; wxcode: string };
  [ReqCmd.GetOpenidConfig]: {};
  [ReqCmd.CreateActivityId]: { appid: string };
}
