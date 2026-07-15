/**
 * @changelog
 * | 版本   | 变更说明                                                                   | 关联                                                                  |
 * | v1.0.0 | 初始实现：CameraModule — PerspectiveCamera 管理（从 ViewportModule 提取）  | REQ: 20260603-camera-to-ecs TECH: 相机提取为独立ECS模块              |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../types/engine';
import { removeModuleState } from '../types/ecs';
import { CameraInitSystem } from './systems/camera-init-system';
import { CameraConfigSystem } from './systems/camera-config-system';
import { CameraConfig } from './components/camera-components';
import { ensureSingletonEntity } from '../types/ecs';

// ======================== CameraModuleState ========================

/**
 * CameraModule 的运行时状态
 *
 * 持有 THREE.PerspectiveCamera 实例和 CameraConfig 组件的 EID。
 * 通过 `getModule(ctx, cameraModule).camera` 访问。
 */
export interface CameraModuleState {
  /** 透视相机（由 CameraInitSystem 在 create 中创建） */
  camera: THREE.PerspectiveCamera;
  /** CameraConfig 单例 Entity ID（缓存） */
  configEid: number;
}

// ======================== CameraModule（class 实现 IEngineModule<State>） ========================

/**
 * CameraModule — 相机管理 ECS 模块
 *
 * 职责：
 * - PerspectiveCamera 的创建和配置管理
 * - 相机参数（fov/near/far/aspect）的脏标记同步到 Three.js Camera
 * - 提供相机实例供其他模块（ViewportModule、RenderSubmitSystem 等）使用
 *
 * 设计要点：
 * - **单例模式**：文件末尾导出 `export const cameraModule = new CameraModule()`
 * - **priority=0**：早于 ViewportModule(priority=1)，保证相机在视口依赖前就绪
 * - 相机配置通过 ECS Component（CameraConfig）脏标记驱动，遵循标准 dirty-flag 模式
 */
export class CameraModule implements IEngineModule<CameraModuleState> {
  readonly name = 'camera';

  readonly priority = 0; // 最先执行，早于 ViewportModule(priority=1)

  /**
   * 构建模块状态：创建 Camera、初始化 CameraConfig Component
   */
  create(ctx: EngineContext, _loader: ModuleLoader, _engineCtx?: EngineContext): CameraModuleState {
    // 初始化 Camera（内部初始化 CameraConfig Component，并返回 camera 实例）
    const camera = CameraInitSystem(ctx);

    // 缓存 configEid（CameraInitSystem 内部已初始化 CameraConfig，此处幂等读取）
    const configEid = ensureSingletonEntity(ctx.world, CameraConfig);

    console.log('[CameraModule] state 已创建');
    return {
      camera,
      configEid,
    };
  }

  /**
   * 依赖初始化 — 无跨模块依赖，返回 noop cleanup
   */
  init(_context: EngineContext): () => void {
    console.log('[CameraModule] 初始化完成');
    return () => {};
  }

  /**
   * 每帧更新 — 调用 CameraConfigSystem 同步相机配置脏标记
   */
  update(_deltaTime: number, context: EngineContext): void {
    // 同步相机参数（fov/near/far/aspect）
    CameraConfigSystem(context);
  }

  /**
   * 销毁模块
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, cameraModule);
    console.log('[CameraModule] 已销毁');
  }

  // ====================================================================
  // 业务 API（实例方法）
  // 后续可根据需要添加 setFov / setNearFar 等方法
  // ====================================================================
}

// ======================== 模块单例导出 ========================

/**
 * CameraModule 全局单例
 *
 * 所有 System/Adapter 通过导入此单例引用使用 `getModule(ctx, cameraModule).camera`。
 */
export const cameraModule = new CameraModule();
