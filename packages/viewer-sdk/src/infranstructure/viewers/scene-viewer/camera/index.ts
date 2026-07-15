/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                            | 关联                                                    |
 * | v1.0.0 | 初始实现：CameraModule 导出桶                                                                                                       | REQ: 20260603-camera-to-ecs TECH: 相机提取为独立ECS模块 |
 * | v2.0.0 | 收敛桶导出：仅暴露跨模块所需的 cameraModule 单例 + CameraModuleState 类型；ModuleClass / Components / Types 一律由消费方相对路径直引（外部 ts 全无消费） | YAGNI / 内聚                                            |
 * /@changelog
 *
 * @author fancylin
 */

// 跨模块所需：模块单例 + state 类型（其他 ECS 模块用 getModule<CameraModuleState>(ctx, cameraModule)）
export { cameraModule } from './camera-module';
export type { CameraModuleState } from './camera-module';
