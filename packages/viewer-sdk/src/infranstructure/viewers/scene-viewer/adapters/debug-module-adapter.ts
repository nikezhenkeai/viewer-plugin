/**
 * @changelog
 * | 版本   | 变更说明                                | 关联                                                    |
 * | v1.0.0 | DebugModuleAdapter: 包装 DebugManager   | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { DebugManager } from '../debug-manager';

/**
 * DebugManager 的 IEngineModule 适配器
 * 调试工具，priority = 90
 */
export class DebugModuleAdapter implements IEngineModule {
  readonly name = 'debug';
  readonly priority = 90;

  constructor(private manager: DebugManager) {}

  update(deltaTime: number, _context: EngineContext): void {
    this.manager.update(deltaTime);
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
