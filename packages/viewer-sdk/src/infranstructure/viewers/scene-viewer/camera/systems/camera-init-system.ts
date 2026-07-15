/**
 * @changelog
 * | 版本   | 变更说明                                    | 关联                                                          |
 * | v1.0.0 | 初始实现：Camera 初始化 System               | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4.3        |
 * | v1.1.0 | 重构：创建后自动 setResource 到 World（ADR-003 v1.1） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4 |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：删除 setResource(CameraResource) 副作用，camera 仅通过返回值交给 ViewportModule.state 持有 | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 ADR-004 Task 10-2 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import { CameraConfig } from '../components/camera-components';
import { ensureSingletonEntity } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import { DEFAULT_FOV_LANDSCAPE, DEFAULT_FOV_PORTRAIT } from '../../constant/character';

/**
 * CameraInitSystem — 初始化相机和对应的 ECS Component 数据
 *
 * 只在 CameraModule.create() 中调用一次。
 * v1.2.0(CameraModule独立)：不再初始化 ViewportSize（已移至 ViewportModule）。
 *
 * @param ctx EngineContext
 * @returns 创建好的 PerspectiveCamera 实例
 */
export function CameraInitSystem(ctx: EngineContext): THREE.PerspectiveCamera {
  // 根据横竖屏选择初始 FOV
  const isLandscape = window.innerWidth > window.innerHeight;
  const initialFov = isLandscape ? DEFAULT_FOV_LANDSCAPE : DEFAULT_FOV_PORTRAIT;

  // 创建相机
  const camera = new THREE.PerspectiveCamera(initialFov, window.innerWidth / window.innerHeight, 0.1, 1000);

  // 初始化 CameraConfig Component
  const cameraEid = ensureSingletonEntity(ctx.world, CameraConfig);
  CameraConfig.fov[cameraEid] = initialFov;
  CameraConfig.aspectRatio[cameraEid] = window.innerWidth / window.innerHeight;
  CameraConfig.near[cameraEid] = 0.1;
  CameraConfig.far[cameraEid] = 1000;
  CameraConfig.projectionNeedsUpdate[cameraEid] = 0;
  CameraConfig.needsUpdate[cameraEid] = 0;

  console.log(
    `📷 CameraInitSystem: camera created (fov=${initialFov}, aspect=${(window.innerWidth / window.innerHeight).toFixed(2)})`,
  );

  return camera;
}
