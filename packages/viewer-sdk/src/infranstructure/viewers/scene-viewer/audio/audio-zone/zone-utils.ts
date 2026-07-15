/**
 * @changelog
 * | 版本   | 变更说明                                                                  | 关联                                                             |
 * | v1.0.0 | Phase5：新增 AudioZoneRuntime + buildZoneRuntime + isPointInZone 纯函数   | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { AudioZoneConfig } from '../../../../../types/gs';

export interface AudioZoneRuntime {
  id: string;
  shape: 'sphere' | 'box';
  center: THREE.Vector3;
  radiusSq?: number;
  halfSize?: THREE.Vector3;
  config: AudioZoneConfig;
}

export function buildZoneRuntime(config: AudioZoneConfig): AudioZoneRuntime {
  const center = new THREE.Vector3(config.center.x, config.center.y, config.center.z);

  if (config.shape === 'sphere') {
    return {
      id: config.id,
      shape: 'sphere',
      center,
      radiusSq: config.radius * config.radius,
      config,
    };
  }

  return {
    id: config.id,
    shape: 'box',
    center,
    halfSize: new THREE.Vector3(config.size.x / 2, config.size.y / 2, config.size.z / 2),
    config,
  };
}

export function isPointInZone(position: THREE.Vector3, zone: AudioZoneRuntime): boolean {
  if (zone.shape === 'sphere') {
    return position.distanceToSquared(zone.center) <= (zone.radiusSq ?? 0);
  }

  const { halfSize } = zone;
  if (!halfSize) return false;

  return (
    Math.abs(position.x - zone.center.x) <= halfSize.x &&
    Math.abs(position.y - zone.center.y) <= halfSize.y &&
    Math.abs(position.z - zone.center.z) <= halfSize.z
  );
}
