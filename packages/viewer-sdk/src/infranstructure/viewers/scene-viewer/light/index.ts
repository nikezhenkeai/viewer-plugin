/**
 * @changelog
 * | 版本   | 变更说明                                                                       | 关联                                                                       |
 * | v0.1.0 | 骨架：5 模块桶导出 + types 导出（LightModule + Sky/Cloud/Ambient/Directional） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.1.2       |
 * | v1.2.0 | DEC-20260427-001 范围扩展：追加 HdriModule / PointLightModule 2 子模块 + HdriState / PointLightState 类型导出 | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §8 §9 |
 * | v1.3.0 | TOD Phase1：追加 TodModule / todModule 桶导出 + TodState / TodSnapshot / TodCurve / TimeChangedListener / PhaseChangedListener / TodPlaybackState 等运行时类型导出 | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §交付物 |
 * | v1.4.0 | TOD Phase1 修复：移除 CloudModule / cloudModule 桶导出（Sprite 假云模块已删除）；CloudState 类型暂保留导出（标记废弃，兼容历史引用） | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §4 |
 * | v1.5.0 | lightMesh Phase1：追加 LightMeshModule / lightMeshModule 桶导出 + LightMeshState / LightMeshGroup 类型导出 | REQ: 20260615-light-mesh-glb-phase1 TECH: lightmesh-glb-perf-tod-phased plan §Phase1 |
 * | v1.6.0 | lightMesh Phase2：追加 LightCullingModule / lightCullingModule 桶导出 + LightCullingState 类型导出 | REQ: 20260615-light-mesh-perf-phase2 TECH: lightmesh-glb-perf-tod-phased plan §Phase2 |
 * | v1.7.0 | lightMesh Phase3：追加 LightScheduleModule / lightScheduleModule 桶导出 + LightScheduleState 类型导出 | REQ: 20260615-light-mesh-tod-phase3 TECH: lightmesh-glb-perf-tod-phased plan §Phase3 |
 * /@changelog
 *
 * @author fancylin
 */

// ======================== 主模块导出 ========================
export { LightModule, lightModule } from './light-module';

// ======================== 7 子模块导出 ========================
export { AmbientModule, ambientModule } from './ambient/ambient-module';
export { DirectionalModule, directionalModule } from './directional/directional-module';
export { SkyModule, skyModule } from './sky/sky-module';
export { HdriModule, hdriModule } from './hdri/hdri-module';
export { PointLightModule, pointLightModule } from './point-light/point-light-module';
export { LightMeshModule, lightMeshModule } from './light-mesh/light-mesh-module';
export { LightCullingModule, lightCullingModule } from './light-culling/light-culling-module';
export { ShadowModule, shadowModule } from './shadow/shadow-module';
export { TodModule, todModule } from './tod/tod-module';
export { LightScheduleModule, lightScheduleModule } from './tod/light-schedule-module';
export { GaussianDynamicLightModule, gaussianDynamicLightModule } from './gaussian/gaussian-dynamic-light-module';

// ======================== State 类型导出 ========================
export type {
  LightState,
  AmbientState,
  DirectionalState,
  SkyState,
  SkyShaderUniforms,
  CloudState,
  HdriState,
  PointLightState,
  LightMeshState,
  LightMeshGroup,
  LightCullingState,
  ShadowState,
  TodState,
  LightScheduleState,
} from './types';

// ======================== TOD 运行时类型导出（配置类型见 types/gs.ts） ========================
export type {
  TodSnapshot,
  TodCurve,
  TodPlayback,
  TodPlaybackState,
  TimeChangedPayload,
  PhaseChangedPayload,
  TimeChangedListener,
  PhaseChangedListener,
} from './tod/tod-types';
