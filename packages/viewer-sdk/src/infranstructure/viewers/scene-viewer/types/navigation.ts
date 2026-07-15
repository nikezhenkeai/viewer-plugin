/**
 * NPC 导航相关类型定义（内部使用）
 */

import * as THREE from 'three';

/**
 * 动态障碍物接口
 */
export interface DynamicObstacle {
  id: string;
  position: THREE.Vector3;
  radius: number;
  velocity: THREE.Vector3;
  type: 'npc' | 'player' | 'object';
}

/**
 * NavMesh节点接口
 */
export interface NavMeshNode {
  id: number;
  polygon: THREE.Vector3[];
  neighbors: number[];
  center: THREE.Vector3;
  walkable: boolean;
}

/**
 * NavMesh路径结果
 */
export interface NavMeshPath {
  nodes: NavMeshNode[];
  waypoints: THREE.Vector3[];
  totalDistance: number;
  valid: boolean;
}

/**
 * 障碍物避让配置
 */
export interface ObstacleAvoidanceConfig {
  /** 检测半径 */
  detectionRadius: number;
  /** 避让强度 */
  avoidanceStrength: number;
  /** 最大避让角度（弧度） */
  maxAvoidanceAngle: number;
  /** 预测时间（秒） */
  predictionTime: number;
  /** 是否启用 */
  enabled: boolean;
}

/**
 * 默认避让配置
 */
export const DEFAULT_AVOIDANCE_CONFIG: ObstacleAvoidanceConfig = {
  detectionRadius: 3,
  avoidanceStrength: 1.5,
  maxAvoidanceAngle: Math.PI / 3, // 60度
  predictionTime: 1.0,
  enabled: true,
};

/**
 * NavMesh配置
 */
export interface NavMeshConfig {
  /** 网格单元大小 */
  cellSize: number;
  /** 可行走坡度（弧度） */
  maxSlope: number;
  /** 代理半径 */
  agentRadius: number;
  /** 代理高度 */
  agentHeight: number;
}

/**
 * 默认NavMesh配置
 */
export const DEFAULT_NAVMESH_CONFIG: NavMeshConfig = {
  cellSize: 0.5,
  maxSlope: Math.PI / 4, // 45度
  agentRadius: 0.35,
  agentHeight: 1.8,
};

/**
 * 避让向量结果
 */
export interface AvoidanceResult {
  avoidanceVector: THREE.Vector3;
  hasObstacle: boolean;
  nearestObstacleDistance: number;
  obstacleCount: number;
}
