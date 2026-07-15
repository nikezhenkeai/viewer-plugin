/**
 * @changelog
 * | 版本   | 变更说明                                    | 关联                                                          |
 * | v1.0.0 | 初始实现：渲染提交 System                    | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3.3        |
 * | v1.1.0 | 重构：从 World Resource 获取所有对象（ADR-003 v1.1） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4 |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：scene/renderer/labelRenderer 改用 getModule(ctx, rendererModule).state；camera 改用 getModule(ctx, viewportModule).state.camera | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 Task 10-5 |
 * /@changelog
 *
 * @author fancylin
 */

import { getModule } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import { rendererModule, type RendererModuleState } from '../renderer-module';
import { cameraModule, type CameraModuleState } from '../../camera/camera-module';

/**
 * RenderSubmitSystem — 每帧末尾提交渲染
 *
 * 职责：
 * 1. 执行 renderer.render(scene, camera) — 主渲染 pass
 * 2. 执行 labelRenderer.render(scene, camera) — CSS2D 渲染 pass
 *
 * v3.0: 从 Module.state 读取 renderer/scene/labelRenderer（替代 Resource）。
 *
 * @param ctx EngineContext
 */
export function RenderSubmitSystem(ctx: EngineContext): void {
  const rendererState = getModule<RendererModuleState>(ctx, rendererModule);
  const cameraState = getModule<CameraModuleState>(ctx, cameraModule);

  const { renderer, scene, labelRenderer } = rendererState;
  const { camera } = cameraState;

  // 主渲染 pass
  renderer.render(scene, camera);

  // CSS2D 渲染 pass（NPC 名称标签等 2D 元素）
  if (labelRenderer) {
    labelRenderer.render(scene, camera);
  }
}
