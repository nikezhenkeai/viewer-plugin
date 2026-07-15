/**
 * @changelog
 * | 版本   | 变更说明                                          | 关联                                                          |
 * | v1.0.0 | 初始实现：Canvas 容器管理 System                    | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4.3        |
 * | v1.1.0 | 重构：从 World Resource 获取 renderer/labelRenderer/container | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4 |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：renderer/labelRenderer/container 改用 getModule(ctx, rendererModule).state | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 Task 10-6 |
 * /@changelog
 *
 * @author fancylin
 */

import { defineQuery } from 'bitecs';
import { CanvasContainer, ViewportSize } from '../components/viewport-components';
import { getModule } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import { rendererModule, type RendererModuleState } from '../../renderer/renderer-module';

const canvasQuery = defineQuery([CanvasContainer]);

/**
 * CanvasManagementSystem — 处理渲染分辨率缩放和 CSS transform
 *
 * 当 CanvasContainer.needsUpdate=1 时：
 * 1. 根据 renderSizeLimit 计算 renderScale
 * 2. canvas 通过 CSS scale 放大回原始视觉尺寸
 * 3. 同步 renderer.setSize 和 labelRenderer.resize
 * 4. 更新容器尺寸
 *
 * v3.0: renderer/labelRenderer/container 从 rendererModule.state 读取。
 *
 * @param ctx EngineContext
 */
export function CanvasManagementSystem(ctx: EngineContext): void {
  let rendererState: RendererModuleState;
  try {
    rendererState = getModule<RendererModuleState>(ctx, rendererModule);
  } catch {
    return;
  }
  const { renderer, labelRenderer, container } = rendererState;

  const entities = canvasQuery(ctx.world);
  for (const eid of entities) {
    if (!CanvasContainer.needsUpdate[eid]) continue;

    const vpEntities = defineQuery([ViewportSize])(ctx.world);
    if (vpEntities.length === 0) continue;

    const vpEid = vpEntities[0];
    const viewportWidth = ViewportSize.width[vpEid];
    const viewportHeight = ViewportSize.height[vpEid];

    // 计算 renderScale
    const limitW = CanvasContainer.renderSizeLimitWidth[eid];
    const limitH = CanvasContainer.renderSizeLimitHeight[eid];
    let renderScale = 1;

    if (limitW > 0 && limitH > 0) {
      const maxArea = limitW * limitH;
      renderScale = Math.min(1, Math.sqrt(maxArea / (viewportWidth * viewportHeight)));
    }

    CanvasContainer.renderScale[eid] = renderScale;

    // canvas 用 CSS scale 放大回原始视觉尺寸
    renderer.domElement.style.transform = `scale(${1 / renderScale})`;
    renderer.domElement.style.transformOrigin = '0 0';

    // 实际渲染尺寸 = 视口 × scale
    const width = viewportWidth * renderScale;
    const height = viewportHeight * renderScale;
    renderer.setSize(width, height);

    // 容器同步尺寸
    container.style.width = `${width}px`;
    container.style.height = `${height}px`;
    container.style.transformOrigin = '0 0';

    // 同步 label renderer
    if (labelRenderer) {
      labelRenderer.resize(width, height);
    }

    if (renderScale < 1) {
      console.log(
        `🖥️ CanvasManagementSystem: renderScale=${renderScale.toFixed(4)}, renderSize=${width.toFixed(0)}x${height.toFixed(0)}`,
      );
    }

    // 清除脏标记
    CanvasContainer.needsUpdate[eid] = 0;
  }
}
