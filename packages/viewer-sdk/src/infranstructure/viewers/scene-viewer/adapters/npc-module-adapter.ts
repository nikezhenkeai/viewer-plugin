/**
 * @changelog
 * | 版本   | 变更说明                            | 关联                                                    |
 * | v1.0.0 | NPCModuleAdapter: 包装 NPCManager   | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { NPCManager } from '../npc-manager';

/**
 * NPCManager 的 IEngineModule 适配器
 * NPC 动画更新，priority = 30
 */
export class NPCModuleAdapter implements IEngineModule {
  readonly name = 'npc';
  readonly priority = 30;

  constructor(private manager: NPCManager) {}

  update(deltaTime: number, _context: EngineContext): void {
    this.manager.update(deltaTime);
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
