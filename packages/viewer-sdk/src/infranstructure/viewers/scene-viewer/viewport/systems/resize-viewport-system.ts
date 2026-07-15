/**
 * @changelog
 * | 版本   | 变更说明                                        | 关联                                                          |
 * | v1.0.0 | 初始实现：Resize 视口同步 System                  | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4.3        |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * /@changelog
 *
 * @author fancylin
 */

import { defineQuery } from 'bitecs';
import { ViewportSize } from '../components/viewport-components';
import { CameraConfig } from '../../camera/components/camera-components';
import type { EngineContext } from '../../types/engine';

const viewportSizeQuery = defineQuery([ViewportSize]);

/**
 * ResizeViewportSystem — 检查 ViewportSize.needsUpdate 脏标记
 *
 * 当 needsUpdate=1 时：
 * 1. 更新 CameraConfig.aspectRatio + 设置 projectionNeedsUpdate
 * 2. 由调用方（ViewportModule）额外处理 renderer.setSize 和 CSS transform
 *
 * ADR-006: resize 是原子操作，由 ViewportModule.handleResize() 统一处理
 *
 * v2.0: 签名从 (world: EngineWorld) 升级为 (ctx: EngineContext)。
 *
 * @param ctx EngineContext
 * @returns 如果发生了 resize 返回 true
 */
export function ResizeViewportSystem(ctx: EngineContext): boolean {
  const entities = viewportSizeQuery(ctx.world);
  let resized = false;

  for (const eid of entities) {
    if (ViewportSize.needsUpdate[eid]) {
      const width = ViewportSize.width[eid];
      const height = ViewportSize.height[eid];

      // 同步 CameraConfig 的 aspectRatio
      const cameraEntities = defineQuery([CameraConfig])(ctx.world);
      for (const cameraEid of cameraEntities) {
        CameraConfig.aspectRatio[cameraEid] = width / height;
        CameraConfig.projectionNeedsUpdate[cameraEid] = 1;
      }

      // 清除脏标记
      ViewportSize.needsUpdate[eid] = 0;
      resized = true;
    }
  }

  return resized;
}
