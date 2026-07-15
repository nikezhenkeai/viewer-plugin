/**
 * @changelog
 * | 版本   | 变更说明                                          | 关联                                                           |
 * | v1.0.0 | 初始实现：Renderer bitECS Components 定义          | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3, PRD §3.3 |
 * | v1.1.0 | Phase4：RendererConfig 扩展 shadowMapType/shadowMapAutoUpdate 字段 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * /@changelog
 *
 * @author fancylin
 */

import { defineComponent, Types } from 'bitecs';

/**
 * RendererConfig — 全局渲染器配置（单例 Entity）
 *
 * 存储 WebGLRenderer 的可配置参数。
 * 当 needsUpdate=1 时，ToneMappingSystem 将同步到 Three.js Renderer 实例。
 */
export const RendererConfig = defineComponent({
  /** 像素比 (默认 1.5) */
  pixelRatio: Types.f32,
  /** 是否启用抗锯齿 (0=false, 1=true) */
  antialias: Types.ui8,
  /** 是否启用阴影 (0=false, 1=true) */
  shadowMapEnabled: Types.ui8,
  /** 阴影贴图类型 (THREE.ShadowMapType 对应数值) */
  shadowMapType: Types.ui8,
  /** 阴影贴图是否自动更新 (0=false, 1=true) */
  shadowMapAutoUpdate: Types.ui8,
  /** ToneMapping 类型枚举值 (THREE.ToneMapping 对应的数值) */
  toneMapping: Types.ui8,
  /** ToneMapping 曝光度 */
  toneMappingExposure: Types.f32,
  /** 配置是否有变更（脏标记，1=需要同步到 Three.js 对象） */
  needsUpdate: Types.ui8,
});

/**
 * RenderStats — 渲染统计数据（单例 Entity）
 */
export const RenderStats = defineComponent({
  /** 当前 FPS */
  fps: Types.f32,
  /** Draw Calls */
  drawCalls: Types.ui32,
  /** 三角形数 */
  triangles: Types.ui32,
  /** 帧渲染时间 (ms) */
  frameTime: Types.f32,
});

/**
 * RenderPass — 渲染通道标记（可扩展为多 pass）
 * 当前只有一个主渲染 pass
 */
export const RenderPass = defineComponent({
  /** pass 类型 (0=main, 1=css2d, 未来可扩展) */
  passType: Types.ui8,
  /** 是否启用 (0=disabled, 1=enabled) */
  enabled: Types.ui8,
  /** 执行顺序 */
  order: Types.ui8,
});
