import { ReqCmd } from './cmd-code';
import { LoginRsp } from '../../types/index';
export interface ResCmdPayloads {
  [ReqCmd.Login]: LoginRsp;
  [ReqCmd.GetOpenidConfig]: string[];
  [ReqCmd.CreateActivityId]: { activityId: string };
}
