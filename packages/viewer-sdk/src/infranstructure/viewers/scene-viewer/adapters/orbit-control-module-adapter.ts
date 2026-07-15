/**
 * @changelog
 * | 版本   | 变更说明                                                      | 关联                                                    |
 * | v1.0.0 | OrbitControlModuleAdapter: 包装 OrbitControlManager           | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { OrbitControlManager } from '../orbit-control-manager';

/**
 * OrbitControlManager 的 IEngineModule 适配器
 * 轨道控制器更新，priority = 50
 *
 * 注意：OrbitControlManager 自身没有 update() 方法，
 * 实际调用的是 Three.js OrbitControls.update()
 */
export class OrbitControlModuleAdapter implements IEngineModule {
  readonly name = 'orbitControl';
  readonly priority = 50;

  constructor(private manager: OrbitControlManager) {}

  update(_deltaTime: number, _context: EngineContext): void {
    const orbitControls = this.manager.getOrbitControls();
    if (orbitControls) {
      orbitControls.update();
    }
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
