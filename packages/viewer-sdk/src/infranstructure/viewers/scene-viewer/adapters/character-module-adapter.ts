/**
 * @changelog
 * | 版本   | 变更说明                                           | 关联                                                    |
 * | v1.0.0 | CharacterModuleAdapter: 包装 CharacterManager      | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §3.2    |
 * /@changelog
 *
 * @author fancylin
 */

import { IEngineModule, EngineContext } from '../types/engine';
import { CharacterManager } from '../character-manager';

/**
 * CharacterManager 的 IEngineModule 适配器
 *
 * CharacterManager.update() 需要额外参数 (keysPressed, isOrbitControlActive)，
 * 通过构造时注入 getter 函数来提供这些参数。
 *
 * priority = 20（依赖物理结果，在 physics 之后执行）
 */
export class CharacterModuleAdapter implements IEngineModule {
  readonly name = 'character';
  readonly priority = 20;

  constructor(
    private manager: CharacterManager,
    /** 获取当前按键状态的函数 */
    private getKeysPressed: () => Record<string, boolean>,
    /** 获取轨道控制器是否激活的函数 */
    private getOrbitControlActive: () => boolean,
  ) {}

  update(deltaTime: number, _context: EngineContext): void {
    this.manager.update(deltaTime, this.getKeysPressed(), this.getOrbitControlActive());
  }

  dispose(_ctx: EngineContext): void {
    this.manager.dispose();
  }
}
