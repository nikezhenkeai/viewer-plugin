/**
 * NPC 交互相关类型定义（内部使用）
 */

import * as THREE from 'three';
import type { NPCInteractionData } from '../../../../types';

/**
 * NPC 距离检测状态枚举
 */
export enum NPCProximityState {
  /** 超出范围 */
  OUT_OF_RANGE = 'out_of_range',
  /** 在范围内 */
  IN_RANGE = 'in_range',
}

/**
 * NPC交互状态
 */
export interface NPCInteractionState {
  isInteracting: boolean;
  targetNPCId: string | null;
  previousMovementPattern: 'idle' | 'wander' | 'patrol' | 'pathfinding' | null;
  dialogData: NPCInteractionData | null;
}

/**
 * 射线检测结果
 */
export interface RaycastHitResult {
  hit: boolean;
  npcId: string | null;
  npcName: string | null;
  hitPoint: THREE.Vector3 | null;
  distance: number;
}

/**
 * NPC距离检测结果
 */
export interface NPCProximityResult {
  npcId: string;
  npcName: string;
  distance: number;
  state: NPCProximityState;
  previousState: NPCProximityState;
}
