/**
 * @changelog
 * | 版本   | 变更说明                                        | 关联                                                          |
 * | v1.0.0 | 初始实现：ToneMapping 配置同步 System              | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3.3        |
 * | v1.1.0 | 重构：从 World Resource 获取 renderer（ADR-003 v1.1） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4    |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：renderer 改用 getModule(ctx, rendererModule).state.renderer | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 Task 10-5 |
 * | v3.1.0 | Phase4：needsUpdate 同步范围扩展到 shadowMap enabled/type/autoUpdate | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import { defineQuery } from 'bitecs';
import { RendererConfig } from '../components/renderer-components';
import { getModule } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import { rendererModule, type RendererModuleState } from '../renderer-module';

const rendererConfigQuery = defineQuery([RendererConfig]);

/**
 * ToneMappingSystem — 每帧检查 RendererConfig.needsUpdate 脏标记
 *
 * 如果有变更，同步 toneMapping 和 toneMappingExposure 到 Three.js renderer。
 *
 * v3.0: renderer 从 rendererModule.state 读取。
 *
 * @param ctx EngineContext
 */
export function ToneMappingSystem(ctx: EngineContext): void {
  const { renderer } = getModule<RendererModuleState>(ctx, rendererModule);
  const entities = rendererConfigQuery(ctx.world);
  for (const eid of entities) {
    if (RendererConfig.needsUpdate[eid]) {
      renderer.toneMapping = RendererConfig.toneMapping[eid] as THREE.ToneMapping;
      renderer.toneMappingExposure = RendererConfig.toneMappingExposure[eid];
      renderer.shadowMap.enabled = !!RendererConfig.shadowMapEnabled[eid];
      renderer.shadowMap.type = RendererConfig.shadowMapType[eid] as THREE.ShadowMapType;
      renderer.shadowMap.autoUpdate = !!RendererConfig.shadowMapAutoUpdate[eid];

      // 清除脏标记
      RendererConfig.needsUpdate[eid] = 0;
    }
  }
}
