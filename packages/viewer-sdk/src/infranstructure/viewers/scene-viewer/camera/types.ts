/**
 * @changelog
 * | 版本   | 变更说明                                    | 关联                                                      |
 * | v1.0.0 | 初始实现：CameraModule 配置类型             | REQ: 20260603-camera-to-ecs TECH: 相机提取为独立ECS模块  |
 * /@changelog
 *
 * @author fancylin
 */

/**
 * CameraModule 初始化配置
 */
export interface CameraModuleConfig {
  /** 初始 FOV（横屏） */
  fovLandscape?: number;
  /** 初始 FOV（竖屏） */
  fovPortrait?: number;
  /** 近裁面 */
  near?: number;
  /** 远裁面 */
  far?: number;
}
