// 内部类型导出（只在 scene-viewer 内部使用）
export * from '../types';

// 交互模块导出
export { RaycastManager, NPCInteractionHandler, NPCProximityDetector } from './interaction';

// 导航模块导出
export { DynamicObstacleManager, NavMesh, EnhancedPathFinding } from './navigation';

// 系统管理器导出
// @ts-ignore
export { NPCSystemManager, NPCSystemConfig, DEFAULT_NPC_SYSTEM_CONFIG } from './npc-system-manager';

// 名称标签组件导出
// @ts-ignore
export { NPCNameTag, NPCNameTagConfig } from './npc-name-tag';
