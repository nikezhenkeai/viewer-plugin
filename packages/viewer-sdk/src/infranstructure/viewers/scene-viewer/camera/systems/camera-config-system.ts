/**
 * @changelog
 * | 版本   | 变更说明                                          | 关联                                                          |
 * | v1.0.0 | 初始实现：Camera 配置同步 System                    | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4.3        |
 * | v1.1.0 | 重构：从 World Resource 获取 camera（ADR-003 v1.1） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4          |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：camera 改用 getModule(ctx, viewportModule).state.camera | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 Task 10-6 |
 * /@changelog
 *
 * @author fancylin
 */

import { defineQuery } from 'bitecs';
import { CameraConfig } from '../components/camera-components';
import { getModule } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import { cameraModule, type CameraModuleState } from '../camera-module';

const cameraConfigQuery = defineQuery([CameraConfig]);

/**
 * CameraConfigSystem — 每帧检查 CameraConfig 脏标记，同步到 Three.js Camera
 *
 * 检查 CameraConfig.needsUpdate 或 projectionNeedsUpdate，
 * 如果有变更则同步 fov/near/far 到 Three.js Camera 并调用 updateProjectionMatrix()。
 *
 * v1.2.0: camera 从 CameraModule.state 读取。
 *
 * @param ctx EngineContext
 */
export function CameraConfigSystem(ctx: EngineContext): void {
  const { camera } = getModule<CameraModuleState>(ctx, cameraModule);
  const entities = cameraConfigQuery(ctx.world);

  for (const eid of entities) {
    const needsUpdate = CameraConfig.needsUpdate[eid];
    const projNeedsUpdate = CameraConfig.projectionNeedsUpdate[eid];

    if (needsUpdate || projNeedsUpdate) {
      // 同步 fov/near/far 到 Three.js Camera
      if (needsUpdate) {
        camera.fov = CameraConfig.fov[eid];
        camera.near = CameraConfig.near[eid];
        camera.far = CameraConfig.far[eid];
        CameraConfig.needsUpdate[eid] = 0;
      }

      // 同步 aspect ratio + updateProjectionMatrix
      if (projNeedsUpdate) {
        camera.aspect = CameraConfig.aspectRatio[eid];
        CameraConfig.projectionNeedsUpdate[eid] = 0;
      }

      camera.updateProjectionMatrix();
    }
  }
}
