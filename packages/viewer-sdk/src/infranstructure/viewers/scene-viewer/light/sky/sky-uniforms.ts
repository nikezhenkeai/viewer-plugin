/**
 * @changelog
 * | 版本   | 变更说明                                                                    | 关联                                                                |
 * | v0.1.0 | 骨架：recomputeSunPosition 函数签名占位（球→笛卡尔换算）                    | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.4.2 ADR-4 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { SkyShaderUniforms } from '../types';

/**
 * 按 `uniforms.elevation/azimuth`（degree）重算 `uniforms.sunPosition`（球→笛卡尔），
 * 并同步到 `sun.position`（乘以距离系数保持方向意义）。
 *
 * 设计说明（§3.4.2 / ADR-4）：
 * - 仅在 `setElevation/setAzimuth/updateUniforms` 触发一次
 * - SkyModule.update 不调用本函数（避免每帧无意义计算）
 *
 * 骨架版实现已完成（纯数学函数，无副作用），Phase 10 B4 可直接复用。
 *
 * @param uniforms SkyModule 的 uniforms 快照
 * @param sun 要同步方向的 DirectionalLight（position 会被覆写）
 */
export function recomputeSunPosition(uniforms: SkyShaderUniforms, sun: THREE.DirectionalLight): void {
  const phi = THREE.MathUtils.degToRad(90 - uniforms.elevation);
  const theta = THREE.MathUtils.degToRad(uniforms.azimuth);
  uniforms.sunPosition.setFromSphericalCoords(1, phi, theta);

  // 赋值给 DirectionalLight（距离常数 100，仅作为方向表征）
  sun.position.copy(uniforms.sunPosition).multiplyScalar(100);
  sun.lookAt(0, 0, 0);
}
