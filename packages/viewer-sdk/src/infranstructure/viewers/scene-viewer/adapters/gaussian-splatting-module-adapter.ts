/**
 * @changelog
 * | 版本   | 变更说明                                                           | 关联                                                    |
 * | v1.0.0 | GaussianSplattingModuleAdapter: 包装 GaussianSplattingManager     | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { GaussianSplattingManager } from '../gaussian-splatting-manager';

/**
 * GaussianSplattingManager 的 IEngineModule 适配器
 * 高斯泼溅渲染，priority = 40
 *
 * 注意：GaussianSplattingManager.update() 不接受参数
 */
export class GaussianSplattingModuleAdapter implements IEngineModule {
  readonly name = 'gaussianSplatting';
  readonly priority = 40;

  constructor(private manager: GaussianSplattingManager) {}

  update(_deltaTime: number, _context: EngineContext): void {
    this.manager.update();
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
