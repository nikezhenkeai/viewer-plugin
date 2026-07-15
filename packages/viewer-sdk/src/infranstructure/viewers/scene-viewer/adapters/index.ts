/**
 * @changelog
 * | 版本   | 变更说明                                  | 关联                                                    |
 * | v1.0.0 | Adapter barrel export                     | REQ: 20260421-ViewerSDK-WebEngine重构 TECH: PRD §4.3    |
 * | v1.1.0 | 删除 CloudAnimationModuleAdapter 导出（职责已由 CloudModule.update 吸收 — ADR-3） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.4 task-breakdown.md D3 |
 * /@changelog
 *
 * @author fancylin
 */

export { PhysicsModuleAdapter } from './physics-module-adapter';
export { DebugModuleAdapter } from './debug-module-adapter';
export { NPCModuleAdapter } from './npc-module-adapter';
export { NPCSystemModuleAdapter } from './npc-system-module-adapter';
export { CharacterModuleAdapter } from './character-module-adapter';
export { GaussianSplattingModuleAdapter } from './gaussian-splatting-module-adapter';
export { FourDGSModuleAdapter } from './four-dgs-module-adapter';
export { OrbitControlModuleAdapter } from './orbit-control-module-adapter';
