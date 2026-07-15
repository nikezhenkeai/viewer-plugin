/**
 * @changelog
 * | 版本   | 变更说明                                        | 关联                                                          |
 * | v1.0.0 | 初始实现：OrbitControls 更新 System               | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4.3        |
 * | v1.1.0 | 重构：从 World Resource 获取 orbitControls（ADR-003 v1.1） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4 |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：orbitControls 改用 getModule(ctx, viewportModule).state.orbitControls（保留 null 检查） | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 Task 10-6 |
 * /@changelog
 *
 * @author fancylin
 */

import { defineQuery } from 'bitecs';
import { OrbitControlsConfig } from '../components/viewport-components';
import { getModule } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import { viewportModule, type ViewportModuleState } from '../viewport-module';

const orbitConfigQuery = defineQuery([OrbitControlsConfig]);

/**
 * OrbitControlsSystem — 每帧更新 OrbitControls
 *
 * 1. 调用 orbitControls.update()（阻尼效果需要每帧调用）
 * 2. 检查 OrbitControlsConfig.needsUpdate 脏标记，如有变更则同步配置
 *
 * v3.0: orbitControls 从 viewportModule.state 读取（init 后才就绪，可能为 null）。
 *
 * @param ctx EngineContext
 */
export function OrbitControlsSystem(ctx: EngineContext): void {
  let orbitControls;
  try {
    orbitControls = getModule<ViewportModuleState>(ctx, viewportModule).orbitControls;
  } catch {
    return;
  }
  if (!orbitControls) return;

  // 创造模式下 orbitControls.enabled=false，跳过 update 避免与 FlyCamera 竞争写入 camera
  if (!orbitControls.enabled) return;

  // 每帧调用 update（阻尼需要）
  orbitControls.update();

  // 检查配置脏标记
  const entities = orbitConfigQuery(ctx.world);
  for (const eid of entities) {
    if (OrbitControlsConfig.needsUpdate[eid]) {
      // 同步配置到 OrbitControls 实例
      orbitControls.enableDamping = OrbitControlsConfig.enableDamping[eid] === 1;
      orbitControls.enablePan = OrbitControlsConfig.enablePan[eid] === 1;
      orbitControls.maxPolarAngle = OrbitControlsConfig.maxPolarAngle[eid];
      orbitControls.minPolarAngle = OrbitControlsConfig.minPolarAngle[eid];
      orbitControls.minDistance = OrbitControlsConfig.minDistance[eid];
      orbitControls.maxDistance = OrbitControlsConfig.maxDistance[eid];
      orbitControls.autoRotate = OrbitControlsConfig.autoRotate[eid] === 1;

      // 清除脏标记
      OrbitControlsConfig.needsUpdate[eid] = 0;
    }
  }
}
