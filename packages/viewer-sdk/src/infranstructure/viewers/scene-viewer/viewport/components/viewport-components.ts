/**
 * @changelog
 * | 版本   | 变更说明                                                                      | 关联                                                      |
 * | v1.0.0 | 初始实现：Viewport bitECS Components 定义                                      | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4, PRD §3.4 |
 * | v1.1.0 | CameraConfig 已迁移至 CameraModule（camera/components/camera-components.ts）  | REQ: 20260603-camera-to-ecs                             |
 * /@changelog
 *
 * @author fancylin
 */

import { defineComponent, Types } from 'bitecs';

/**
 * ViewportSize — 视口尺寸（单例 Entity）
 *
 * 存储当前渲染视口的尺寸和设备像素比。
 * 由 ResizeViewportSystem 在窗口 resize 时更新。
 */
export const ViewportSize = defineComponent({
  /** 视口宽度 (像素) */
  width: Types.f32,
  /** 视口高度 (像素) */
  height: Types.f32,
  /** 设备像素比 */
  dpr: Types.f32,
  /** 是否需要更新 (0=不需要, 1=需要) */
  needsUpdate: Types.ui8,
});

/**
 * OrbitControlsConfig — 轨道控制器配置（单例 Entity）
 *
 * 存储 OrbitControls 的可配置参数。
 */
export const OrbitControlsConfig = defineComponent({
  /** 是否启用阻尼 (0=false, 1=true) */
  enableDamping: Types.ui8,
  /** 是否启用平移 (0=false, 1=true) */
  enablePan: Types.ui8,
  /** 最大极角 (弧度) */
  maxPolarAngle: Types.f32,
  /** 最小极角 (弧度) */
  minPolarAngle: Types.f32,
  /** 最小距离 */
  minDistance: Types.f32,
  /** 最大距离 */
  maxDistance: Types.f32,
  /** 是否自动旋转 (0=false, 1=true) */
  autoRotate: Types.ui8,
  /** 配置是否有变更（脏标记） */
  needsUpdate: Types.ui8,
});

/**
 * CanvasContainer — DOM 容器管理（单例 Entity）
 *
 * 存储画布容器的渲染缩放参数。
 */
export const CanvasContainer = defineComponent({
  /** 渲染分辨率缩放因子 (0~1, 默认 1) */
  renderScale: Types.f32,
  /** 渲染分辨率上限宽度 (0 = 不限制) */
  renderSizeLimitWidth: Types.ui16,
  /** 渲染分辨率上限高度 (0 = 不限制) */
  renderSizeLimitHeight: Types.ui16,
  /** 配置是否有变更（脏标记） */
  needsUpdate: Types.ui8,
});
