/**
 * @changelog
 * | 版本   | 变更说明                                              | 关联                                                          |
 * | v1.0.0 | 初始实现：渲染统计收集 System                         | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3          |
 * | v1.1.0 | 重构：从 World Resource 获取 Renderer（ADR-003 v1.1） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4          |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：renderer 改用 getModule(ctx, rendererModule).state.renderer | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 Task 10-5 |
 * /@changelog
 *
 * @author fancylin
 */

import { getModule, ensureSingletonEntity } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import { rendererModule, type RendererModuleState } from '../renderer-module';
import { RenderStats } from '../components/renderer-components';

/** 上一帧时间戳，用于计算 FPS 和帧耗时 */
let lastFrameTime = 0;

/**
 * RendererStatsSystem — 每帧收集渲染统计信息
 *
 * 职责：
 * 1. 从 WebGLRenderer.info 读取 drawCalls、三角形数
 * 2. 计算帧耗时 (ms) 和 FPS
 * 3. 写入 RenderStats 单例 Component
 *
 * v3.0: renderer 从 rendererModule.state 读取。
 *
 * @param ctx EngineContext
 */
export function RendererStatsSystem(ctx: EngineContext): void {
  let renderer;
  try {
    renderer = getModule<RendererModuleState>(ctx, rendererModule).renderer;
  } catch {
    return;
  }

  const statsEid = ensureSingletonEntity(ctx.world, RenderStats);

  // 读取 Three.js 渲染信息
  const { info } = renderer;
  RenderStats.drawCalls[statsEid] = info.render.calls;
  RenderStats.triangles[statsEid] = info.render.triangles;

  // 计算帧耗时和 FPS
  const now = performance.now();
  if (lastFrameTime > 0) {
    const dt = now - lastFrameTime;
    RenderStats.frameTime[statsEid] = dt;
    RenderStats.fps[statsEid] = dt > 0 ? 1000 / dt : 0;
  }
  lastFrameTime = now;
}
