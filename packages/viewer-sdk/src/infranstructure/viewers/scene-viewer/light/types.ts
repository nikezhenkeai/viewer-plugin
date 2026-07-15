/**
 * @changelog
 * | 版本   | 变更说明                                                                                         | 关联                                                                 |
 * | v1.0.0 | 骨架：LightState / SkyState / CloudState / AmbientState / DirectionalState 类型定义（IMPL_ARCHITECT） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.1 |
 * | v1.1.0 | DEC-20260427-001 范围扩展：追加 HdriState / PointLightState 类型（对应 §8.3 / §9.3）              | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §8 §9  |
 * | v1.2.0 | Phase1 阴影架构：追加 ShadowState 类型汇总导出                                                   | REQ: 20260519-light-shadow-phase1 TECH: phase-1 plan §交付物          |
 * | v1.3.0 | TOD Phase1：追加 TodState 类型汇总导出（运行时状态；配置类型 TodConfig 等位于 types/gs.ts）        | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §交付物      |
 * | v1.4.0 | TOD Phase1 修复：SkyShaderUniforms 增 showSunDisc（圆盘显隐）+ 云五参数占位（cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation）；CloudState 标记废弃（Sprite 假云移除） | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §4 §5 |
 * | v1.5.0 | 方案A：Sky 类型来源由 three/examples/jsm/objects/Sky.js 改为项目 vendored 的 ./sky/sky-shader（带 fbm 云的新版 Sky） | REQ: 20260612-sky-vendor-clouds |
 * | v1.6.0 | TOD Phase 2.2：追加 GaussianEnvMapState 类型汇总导出（renderEnvMap 反射桥接运行时状态） | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * | v1.7.0 | lightMesh Phase1：追加 LightMeshState / LightMeshGroup 类型汇总导出（含光源信息 GLB 的组聚合运行时状态） | REQ: 20260615-light-mesh-glb-phase1 TECH: lightmesh-glb-perf-tod-phased plan §Phase1 |
 * | v1.8.0 | lightMesh Phase2：追加 LightCullingState 类型汇总导出（光源槽位裁剪运行时状态） | REQ: 20260615-light-mesh-perf-phase2 TECH: lightmesh-glb-perf-tod-phased plan §Phase2 |
 * | v1.9.0 | lightMesh Phase3：追加 LightScheduleState 类型汇总导出（定时开关灯运行时状态） | REQ: 20260615-light-mesh-tod-phase3 TECH: lightmesh-glb-perf-tod-phased plan §Phase3 |
 * | v1.10.0 | 新增 GaussianDynamicLightState 类型汇总导出（动态点光高斯加光运行时状态） | REQ: 20260615-lightmesh-pointlight-gaussian-dynamiclight |
 * /@changelog
 *
 * @author fancylin
 */

import type * as THREE from 'three';
import type { Sky } from './sky/sky-shader';
import type { CloudConfig } from '../../../../types/gs';

// 重新导出新增子模块的 State 类型（保持 types.ts 作为「Light 层所有 State 类型汇总」的语义）
export type { HdriState } from './hdri/hdri-module';
export type { PointLightState } from './point-light/point-light-module';
export type { LightMeshState, LightMeshGroup } from './light-mesh/light-mesh-module';
export type { LightCullingState } from './light-culling/light-culling-module';
export type { ShadowState } from './shadow/shadow-module';
export type { TodState } from './tod/tod-types';
export type { LightScheduleState } from './tod/light-schedule-module';
export type { GaussianTintState } from './tod/gaussian-tint-module';
export type { GaussianEnvMapState } from './tod/gaussian-envmap-module';

// ======================== LightModule（主） ========================

/**
 * LightModule 主模块 state
 *
 * 设计说明（§3.3.2）：
 * - 仅持 `lightGroup` 一个 Three.js Group 容器，挂载到 scene
 * - 4 个子模块（Ambient/Sky/Directional/Cloud）各自的光学物体全部挂到该 group 下
 * - 销毁时整 group 卸载，保证光照层完整清理
 */
export interface LightState {
  /** 聚合所有光学物体的容器；LightModule.init 中被挂载到 RendererModule.state.scene */
  lightGroup: THREE.Group;
}

// ======================== SkyModule（D-5 含 sun） ========================

/**
 * Sky shader uniforms 运行时快照
 *
 * 设计说明（§3.3.3 / ADR-4）：
 * - `elevation/azimuth` 单位为 degree；`sunPosition` 为球→笛卡尔换算结果
 * - 仅在 `setElevation/setAzimuth/updateUniforms` 调用时重算 `sunPosition`
 *   （SkyModule 不实现 `update`，避免每帧无意义计算）
 */
export interface SkyShaderUniforms {
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  /** degree — 0 为地平线，90 为天顶 */
  elevation: number;
  /** degree — 水平方向 */
  azimuth: number;
  /** 单位球面上的太阳方向；由 elevation/azimuth 计算得出 */
  sunPosition: THREE.Vector3;
  /** 视觉太阳圆盘显隐（vendored Sky 原生 showSunDisc uniform，1=显示/0=隐藏）。v1.4.0 新增 */
  showSunDisc: boolean;
  /** 云噪声尺度（vendored Sky fbm 云 GLSL 消费）。v1.4.0 新增 */
  cloudScale: number;
  /** 云流动速度（配合每帧 time uniform 漂移）。v1.4.0 新增 */
  cloudSpeed: number;
  /** 云覆盖度（0=无云）。v1.4.0 新增 */
  cloudCoverage: number;
  /** 云浓度（云与天空混合权重）。v1.4.0 新增 */
  cloudDensity: number;
  /** 云高度（云投影平面 + 地平线淡出）。v1.4.0 新增 */
  cloudElevation: number;
}

/**
 * SkyModule state — Sky shader + 跟随太阳方向的 DirectionalLight
 */
export interface SkyState {
  /** Three.js examples 的 Sky shader 对象 */
  sky: Sky;
  /** 跟随 elevation/azimuth 的太阳光；挂到 LightState.lightGroup */
  sun: THREE.DirectionalLight;
  /** shader uniforms 的内部快照 */
  uniforms: SkyShaderUniforms;
}

// ======================== CloudModule ========================

/**
 * CloudModule state
 *
 * @deprecated v1.4.0（20260611-tod-system-phase1-fix）：Sprite 假云模块（CloudModule）已删除，本类型不再被任何模块使用。
 *   暂保留类型定义仅为兼容历史 import / 桶导出，后续可随 CloudConfig 一并清理。
 *
 * 设计说明（§3.3.4 / D-6）：
 * - `cloudParams` 类型 = `Required<Omit<CloudConfig, never>>`，
 *   由 create 时用默认值补齐（CloudConfig 已不含 enabled，OmitKey = never）
 * - `animationEnabled` 控制 update 每帧位移/边界回绕是否执行
 */
export interface CloudState {
  /** 云精灵容器；挂到 LightState.lightGroup */
  cloudGroup: THREE.Group;
  /** 各项云参数（全部必填，create 时用默认值补齐） */
  cloudParams: Required<CloudConfig>;
  /** 动画开关（对应旧 setCloudAnimate） */
  animationEnabled: boolean;
}

// ======================== AmbientModule ========================

/**
 * AmbientModule state
 */
export interface AmbientState {
  /** 环境光；挂到 LightState.lightGroup */
  ambientLight: THREE.AmbientLight;
}

// ======================== DirectionalModule（D-7 Map 管理） ========================

/**
 * DirectionalModule state
 *
 * 设计说明（§3.3.6 / D-7）：
 * - 以 `config.name` 为 key 管理多个方向光
 * - `addLight` 遇到 name 重复时，console.warn 后覆盖前者并 dispose 旧 light
 */
export interface DirectionalState {
  /** key = config.name；重复时后者覆盖前者并触发 warn */
  lights: Map<string, THREE.DirectionalLight>;
}
