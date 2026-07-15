/**
 * @changelog
 * | 版本   | 变更说明                                          | 关联                                                    |
 * | v1.0.0 | NPCSystemModuleAdapter: 包装 NPCSystemManager     | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { NPCSystemManager } from '../npc/npc-system-manager';

/**
 * NPCSystemManager 的 IEngineModule 适配器
 * NPC 交互系统（距离检测、交互提示等），priority = 31
 */
export class NPCSystemModuleAdapter implements IEngineModule {
  readonly name = 'npcSystem';
  readonly priority = 31;

  constructor(private manager: NPCSystemManager) {}

  update(deltaTime: number, _context: EngineContext): void {
    this.manager.update(deltaTime);
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
