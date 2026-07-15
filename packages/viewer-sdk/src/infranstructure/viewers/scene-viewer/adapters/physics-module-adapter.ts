/**
 * @changelog
 * | 版本   | 变更说明                                        | 关联                                                    |
 * | v1.0.0 | PhysicsModuleAdapter: 包装 PhysicsWorldManager  | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { PhysicsWorldManager } from '../physics-world-manager';

/**
 * PhysicsWorldManager 的 IEngineModule 适配器
 * 物理世界需最先 update，priority = 10
 */
export class PhysicsModuleAdapter implements IEngineModule {
  readonly name = 'physics';
  readonly priority = 10;

  constructor(private manager: PhysicsWorldManager) {}

  update(deltaTime: number, _context: EngineContext): void {
    this.manager.update(deltaTime);
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
