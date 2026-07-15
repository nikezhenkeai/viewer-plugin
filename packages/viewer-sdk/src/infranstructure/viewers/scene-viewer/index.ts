// SceneManager（旧 Manager 容器；持有 WebEngine 实例）+ WebEngine（ECS 模块系统）
// v3.0.0: WebEngine 拆分到独立文件，SceneManager 改回原名
export { SceneManager } from './scene-manager';
export { WebEngine } from './web-engine';
export { ConfigManager } from './config-manager';
export type { IEngineModule, EngineContext, BaseThreadContext } from './types/engine';
export type { EngineWorld } from './types/ecs';
export { createEngineWorld, ensureSingletonEntity, getModule } from './types/ecs';
export * from './adapters';

// ECS Modules — Renderer & Viewport & Camera（仅导出对外可注册的模块单例）
// Components / Systems / ModuleState / ModuleConfig 仅供 ECS 模块内部相互访问，
// 通过 `import xxx from './renderer/...'` 等相对路径即可，不再从 SDK 顶层暴露
export { rendererModule } from './renderer';
export { viewportModule } from './viewport';
export { cameraModule } from './camera';

// 后处理模块（可选，仅当 renderer.postProcessing 配置存在时由调用方 use 注入）
// DebugPanel 通过 usePostProcessingParams composable 调用 postProcessingModule 实例 API
export { postProcessingModule } from './renderer';
export type { ResolvedPostProcessingConfig } from './renderer';

// ECS Modules — Light（v20260427-light-ecs-module Phase 10 B7）
// 使用方：sdk 入口 use(lightModule)；DebugPanel 调用各子模块实例 API（skyModule.setX(ctx, v) 等）
// v1.2.0 (DEC-20260427-001): 追加 hdriModule / pointLightModule（scene-manager setupLights + HDRI + PointLight 合并）
// 仅导出模块单例（小写）；ModuleClass / State 类型仅供 ECS 模块内部相对路径互访
export { lightModule } from './light/light-module';
export type { LightState } from './light/types';
export { ambientModule } from './light/ambient/ambient-module';
export { skyModule } from './light/sky/sky-module';
export { directionalModule } from './light/directional/directional-module';
export { hdriModule } from './light/hdri/hdri-module';
export { pointLightModule } from './light/point-light/point-light-module';
// LightMesh（Phase1）：含光源信息的 GLB 加载与管理（DebugPanel lightMesh 面板消费）
export { lightMeshModule } from './light/light-mesh/light-mesh-module';
export type { LightMeshState, LightMeshGroup } from './light/light-mesh/light-mesh-module';
// LightCulling（Phase2）：以角色为中心的光源槽位裁剪（DebugPanel 裁剪面板消费）
export { lightCullingModule } from './light/light-culling/light-culling-module';
export type { LightCullingState } from './light/light-culling/light-culling-module';
// LightSchedule（Phase3）：与 TOD 联动定时开关灯（DebugPanel 调度面板消费）
export { lightScheduleModule } from './light/tod/light-schedule-module';
export type { LightScheduleState } from './light/tod/light-schedule-module';
// GaussianDynamicLight（Phase4）：点光源影响 Spark 高斯局部加光
export { gaussianDynamicLightModule } from './light/gaussian/gaussian-dynamic-light-module';
export type { GaussianDynamicLightState } from './light/gaussian/gaussian-dynamic-light-module';
// TOD（Time of Day）：时间系统模块单例 + 运行时类型（DebugPanel TOD 面板消费）
export { todModule } from './light/tod/tod-module';
export type {
  TodSnapshot,
  TodCurve,
  TodPlaybackState,
  TimeChangedPayload,
  PhaseChangedPayload,
  TimeChangedListener,
  PhaseChangedListener,
} from './light/tod/tod-types';

// ECS Modules — Audio（同上：仅暴露单例 + 外部 DebugPanel 实际消费的快照类型）
export { audioModule } from './audio/audio-module';
export type { AudioDebugTrackSnapshot, AudioDebugZoneSnapshot, AudioDebugSnapshot } from './audio/audio-module';
export { listenerModule } from './audio/listener/listener-module';
export { bgmModule } from './audio/bgm/bgm-module';
export { sfxModule } from './audio/sfx/sfx-module';
export { audioZoneModule } from './audio/audio-zone/audio-zone-module';

// Scene Viewer Managers
export { OrbitControlManager } from './orbit-control-manager';
export { ToastManager } from './toast-manager';
export { FullscreenManager } from './fullscreen-manager';
export { EventManager } from './event-manager';
export { PhysicsWorldManager } from './physics-world-manager';
export { DebugManager } from './debug-manager';
export type { DebugConfig, PerformanceStats } from './debug-manager';
export { TerrainManager } from './terrain-manager';
export { NPCManager } from './npc-manager';
export type { NPCInstance, NPCConfig } from './npc-manager';
export { CharacterCameraManager, CameraFollowMode } from './character-camera-manager';

// Character System
export { BaseCharacter } from './base-character';
export { Character } from './character';
export { NPC } from './npc';
export { CharacterManager } from './character-manager';

// Capsule Manager
export { CapsuleManager } from './capsule-manager';
export { calculateCapsuleParams, getRecommendedCapsuleParams, getDefaultCapsuleParams } from './capsule-manager';
export type { CapsuleParams, CameraParams } from './capsule-manager';

// Components
export type { GaussianAbstractComponent, GaussianSplatConfig, LoadResult } from './components';
export { LoaderStatus } from './components';
// Gaussian Splatting
export { GaussianSplattingManager } from './gaussian-splatting-manager';
export type { ModuleLocationInfo, ModuleLocationChangeCallback } from './gaussian-splatting-manager';

// Strategies
export * from './strategies/gaussian-splat-load-strategy';
export * from './strategies/gaussian-splat-strategy-manager';

// CSS2D Label Renderer
export { CSS2DLabelRenderer } from './css2d-label-renderer';

// NPC System (交互、导航、寻路)
export * from './npc';

// Constants
export {
  TARGET_CHARACTER_HEIGHT,
  CHARACTER_HEIGHT_PRESETS,
  CAPSULE_RADIUS_RATIO,
  CAMERA_CONFIG,
  ORBIT_CONTROLS_CONFIG,
  DEFAULT_SCENE_CONFIG,
  LocalModelConfig,
  CLIFF_DETECTION_CONFIG,
  NPC_CLIFF_DETECTION_CONFIG,
  HUMANOID_MODELS,
  NON_HUMANOID_MODELS,
} from './constant/character';

export type { CharacterType, TypedCharacterModelInfo } from './constant/character';

export { NPC_VELOCITY_CONFIG, NPC_CULLING_CONFIG, NPC_INTERACTION_CONFIG } from './constant/npc';
