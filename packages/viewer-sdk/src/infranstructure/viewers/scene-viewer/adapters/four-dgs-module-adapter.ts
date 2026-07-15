/**
 * @changelog
 * | 版本   | 变更说明                                                        | 关联                                                    |
 * | v1.0.0 | FourDGSModuleAdapter: 包装 Gracia4DGSThreeJSManager             | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { Gracia4DGSThreeJSManager } from '../gracia-4dgs-threejs-manager';

/**
 * Gracia4DGSThreeJSManager 的 IEngineModule 适配器
 * 4DGS NPC 渲染，priority = 41
 *
 * 注意：Gracia4DGSThreeJSManager.update() 不接受参数
 */
export class FourDGSModuleAdapter implements IEngineModule {
  readonly name = 'fourDGS';
  readonly priority = 41;

  constructor(private manager: Gracia4DGSThreeJSManager) {}

  update(_deltaTime: number, _context: EngineContext): void {
    this.manager.update();
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
