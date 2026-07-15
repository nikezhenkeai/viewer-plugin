/**
 * @changelog
 * | 版本   | 变更说明                                                        | 关联                                                      |
 * | v1.0.0 | 初始实现：Camera ECS Components（从 ViewportModule 迁移）       | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4     |
 * | v1.0.1 | CameraModule 独立：CameraConfig 从 viewport-components 迁移至此 | REQ: 20260603-camera-to-ecs TECH: 相机提取为独立ECS模块  |
 * /@changelog
 *
 * @author fancylin
 */

import { defineComponent, Types } from 'bitecs';

/**
 * CameraConfig — 相机配置（单例 Entity）
 *
 * 存储 PerspectiveCamera 的可配置参数。
 * 当 needsUpdate=1 时，CameraConfigSystem 将同步到 Three.js Camera 实例。
 */
export const CameraConfig = defineComponent({
  /** 视场角 (度) */
  fov: Types.f32,
  /** 宽高比 */
  aspectRatio: Types.f32,
  /** 近裁面 */
  near: Types.f32,
  /** 远裁面 */
  far: Types.f32,
  /** 投影矩阵是否需要更新 (0=不需要, 1=需要) */
  projectionNeedsUpdate: Types.ui8,
  /** 配置是否有变更（脏标记） */
  needsUpdate: Types.ui8,
});
