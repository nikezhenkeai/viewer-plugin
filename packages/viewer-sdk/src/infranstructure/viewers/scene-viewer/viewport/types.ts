/**
 * @changelog
 * | 版本   | 变更说明                              | 关联                                                    |
 * | v1.0.0 | 初始实现：ViewportModule 内部类型定义  | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4    |
 * /@changelog
 *
 * @author fancylin
 */

/**
 * ViewportModule 初始化配置
 *
 * 相机相关配置（fovLandscape、fovPortrait、near、far）已迁移至 CameraModuleConfig
 */
export interface ViewportModuleConfig {
  /** 初始相机距离（用于 OrbitControls 距离限制计算） */
  initialCameraDistance?: number;
}

/**
 * Resize 事件数据
 */
export interface ResizeData {
  width: number;
  height: number;
  dpr: number;
  renderScale: number;
}
