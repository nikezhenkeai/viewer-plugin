import { Store } from '../infrastructures/data-manager/store';
import { getSceneConfig, getNpcModelTypeConfig } from '../api/index';
import { ScenePosConfig, NpcModelTypeConfig } from '../types/auth';

interface AuthProps {
  isAuth: boolean;
  isRoot: boolean;
  isInvite: boolean;
  isMobile: boolean;
  modelType: string;
  sceneList: ScenePosConfig[];
  npcModelTypeList: NpcModelTypeConfig[];
}

class Auth extends Store<AuthProps> {
  constructor() {
    super({
      isAuth: false,
      isRoot: false,
      isInvite: false,
      isMobile: true,
      modelType: 'BigHeadBaby',
      sceneList: [],
      npcModelTypeList: [],
    });
  }
  // 页面访问权限
  setAuth(isAuth: boolean) {
    this.controllers.isAuth.next(isAuth);
  }
  // 超级用户
  setRoot(isRoot: boolean) {
    this.controllers.isRoot.next(isRoot);
  }
  // 邀请用户
  setInvite(isInvite: boolean) {
    this.controllers.isInvite.next(isInvite);
  }
  setIsMobile(isMobile: boolean) {
    this.controllers.isMobile.next(isMobile);
  }
  setModelType(modelType: string) {
    this.controllers.modelType.next(modelType);
  }
  async setSceneList() {
    const res = await getSceneConfig();
    console.log('setSceneList', res);
    this.controllers.sceneList.next(res);
  }
  async setNpcModelTypeList() {
    const res = await getNpcModelTypeConfig();
    console.log('setNpcModelTypeList', res);
    this.controllers.npcModelTypeList.next(res);
  }
}
export const authStore = new Auth();
