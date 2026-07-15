import * as THREE from 'three';
import { NPCManager } from '../../npc-manager';
import { DynamicObstacle, ObstacleAvoidanceConfig, DEFAULT_AVOIDANCE_CONFIG, AvoidanceResult } from '../../types';

/**
 * 动态障碍物管理器
 * 追踪场景中的动态障碍物（NPC、玩家等），提供避让计算
 */
export class DynamicObstacleManager {
  private npcManager: NPCManager;
  private config: ObstacleAvoidanceConfig;

  // 动态障碍物列表
  private obstacles: Map<string, DynamicObstacle> = new Map();

  // 玩家位置获取函数
  private getPlayerPosition?: () => THREE.Vector3 | null;
  private getPlayerVelocity?: () => THREE.Vector3 | null;

  // 上一帧的位置缓存（用于计算速度）
  private previousPositions: Map<string, THREE.Vector3> = new Map();
  private lastUpdateTime = 0;

  constructor(npcManager: NPCManager, config: Partial<ObstacleAvoidanceConfig> = {}) {
    this.npcManager = npcManager;
    this.config = { ...DEFAULT_AVOIDANCE_CONFIG, ...config };
  }

  /**
   * 设置玩家位置获取函数
   */
  public setPlayerPositionGetter(getter: () => THREE.Vector3 | null): void {
    this.getPlayerPosition = getter;
  }

  /**
   * 设置玩家速度获取函数
   */
  public setPlayerVelocityGetter(getter: () => THREE.Vector3 | null): void {
    this.getPlayerVelocity = getter;
  }

  /**
   * 更新所有动态障碍物
   */
  public update(): void {
    const currentTime = performance.now();
    const deltaTime = (currentTime - this.lastUpdateTime) / 1000;
    this.lastUpdateTime = currentTime;

    // 清空旧数据
    this.obstacles.clear();

    // 添加所有NPC作为障碍物
    const allNPCs = this.npcManager.getAllNPCs();
    for (const npcInstance of allNPCs) {
      if (!npcInstance.isActive || !npcInstance.npc) continue;

      const position = npcInstance.position.clone();
      const previousPos = this.previousPositions.get(npcInstance.id);

      // 计算速度
      let velocity = new THREE.Vector3();
      if (previousPos && deltaTime > 0) {
        velocity = position.clone().sub(previousPos).divideScalar(deltaTime);
      }

      // 保存当前位置用于下一帧计算
      this.previousPositions.set(npcInstance.id, position.clone());

      const obstacle: DynamicObstacle = {
        id: npcInstance.id,
        position,
        radius: 0.5, // NPC默认半径
        velocity,
        type: 'npc',
      };

      this.obstacles.set(npcInstance.id, obstacle);
    }

    // 添加玩家作为障碍物
    if (this.getPlayerPosition) {
      const playerPos = this.getPlayerPosition();
      if (playerPos) {
        let playerVelocity = new THREE.Vector3();
        if (this.getPlayerVelocity) {
          const vel = this.getPlayerVelocity();
          if (vel) playerVelocity = vel;
        }

        const playerObstacle: DynamicObstacle = {
          id: 'player',
          position: playerPos.clone(),
          radius: 0.4,
          velocity: playerVelocity,
          type: 'player',
        };

        this.obstacles.set('player', playerObstacle);
      }
    }
  }

  /**
   * 获取所有动态障碍物
   */
  public getDynamicObstacles(): DynamicObstacle[] {
    return Array.from(this.obstacles.values());
  }

  /**
   * 获取指定范围内的障碍物
   * @param position 中心位置
   * @param radius 检测半径
   * @param excludeId 排除的ID（通常是自己）
   */
  public getObstaclesInRange(position: THREE.Vector3, radius: number, excludeId?: string): DynamicObstacle[] {
    const result: DynamicObstacle[] = [];

    for (const obstacle of this.obstacles.values()) {
      if (excludeId && obstacle.id === excludeId) continue;

      const distance = position.distanceTo(obstacle.position);
      if (distance <= radius + obstacle.radius) {
        result.push(obstacle);
      }
    }

    return result;
  }

  /**
   * 计算避让向量
   * 使用简化的速度障碍物(VO)算法
   * @param agentId 当前代理ID
   * @param agentPosition 当前位置
   * @param agentVelocity 当前速度方向
   * @param agentRadius 代理半径
   */
  public calculateAvoidance(
    agentId: string,
    agentPosition: THREE.Vector3,
    agentVelocity: THREE.Vector3,
    agentRadius = 0.35,
  ): AvoidanceResult {
    if (!this.config.enabled) {
      return {
        avoidanceVector: new THREE.Vector3(),
        hasObstacle: false,
        nearestObstacleDistance: Infinity,
        obstacleCount: 0,
      };
    }

    const avoidanceVector = new THREE.Vector3();
    let nearestDistance = Infinity;
    let obstacleCount = 0;

    // 获取检测范围内的障碍物
    const nearbyObstacles = this.getObstaclesInRange(agentPosition, this.config.detectionRadius, agentId);

    for (const obstacle of nearbyObstacles) {
      // 计算到障碍物的向量
      const toObstacle = obstacle.position.clone().sub(agentPosition);
      toObstacle.y = 0; // 只考虑水平面

      const distance = toObstacle.length();
      const combinedRadius = agentRadius + obstacle.radius;

      // 更新最近距离
      if (distance < nearestDistance) {
        nearestDistance = distance;
      }

      // 如果太近，需要避让
      if (distance < this.config.detectionRadius) {
        obstacleCount++;

        // 计算避让方向（远离障碍物）
        const avoidDir = toObstacle.clone().negate().normalize();

        // 避让强度与距离成反比
        const distanceFactor = 1 - (distance - combinedRadius) / (this.config.detectionRadius - combinedRadius);
        const strength = Math.max(0, distanceFactor) * this.config.avoidanceStrength;

        // 考虑障碍物的运动方向
        if (obstacle.velocity.lengthSq() > 0.01) {
          // 预测障碍物未来位置
          const predictedPos = obstacle.position
            .clone()
            .add(obstacle.velocity.clone().multiplyScalar(this.config.predictionTime));
          const toPredicted = predictedPos.clone().sub(agentPosition);
          toPredicted.y = 0;

          // 如果预测位置更近，增加避让强度
          if (toPredicted.length() < distance) {
            avoidDir.add(toPredicted.clone().negate().normalize().multiplyScalar(0.5));
            avoidDir.normalize();
          }
        }

        // 累加避让向量
        avoidanceVector.add(avoidDir.multiplyScalar(strength));
      }
    }

    // 限制避让角度
    if (avoidanceVector.lengthSq() > 0 && agentVelocity.lengthSq() > 0) {
      const velocityDir = agentVelocity.clone().normalize();
      const avoidDir = avoidanceVector.clone().normalize();

      // 计算避让方向与速度方向的夹角
      const dot = velocityDir.dot(avoidDir);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

      // 如果角度超过最大避让角度，限制避让方向
      if (angle > this.config.maxAvoidanceAngle) {
        // 将避让向量投影到允许的角度范围内
        const cross = new THREE.Vector3().crossVectors(velocityDir, avoidDir);
        const sign = cross.y >= 0 ? 1 : -1;

        // 旋转速度方向到最大允许角度
        const rotatedDir = velocityDir.clone();
        rotatedDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), sign * this.config.maxAvoidanceAngle);

        avoidanceVector.copy(rotatedDir.multiplyScalar(avoidanceVector.length()));
      }
    }

    return {
      avoidanceVector,
      hasObstacle: obstacleCount > 0,
      nearestObstacleDistance: nearestDistance,
      obstacleCount,
    };
  }

  /**
   * 应用避让到速度向量
   * @param currentVelocity 当前速度
   * @param avoidance 避让结果
   * @param blendFactor 混合因子 (0-1)
   */
  public applyAvoidance(currentVelocity: THREE.Vector3, avoidance: AvoidanceResult, blendFactor = 0.5): THREE.Vector3 {
    if (!avoidance.hasObstacle) {
      return currentVelocity.clone();
    }

    const result = currentVelocity.clone();

    // 混合当前速度和避让向量
    result.lerp(currentVelocity.clone().add(avoidance.avoidanceVector), blendFactor);

    // 保持原始速度大小
    const originalSpeed = currentVelocity.length();
    if (result.lengthSq() > 0) {
      result.normalize().multiplyScalar(originalSpeed);
    }

    return result;
  }

  /**
   * 设置配置
   */
  public setConfig(config: Partial<ObstacleAvoidanceConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * 获取配置
   */
  public getConfig(): ObstacleAvoidanceConfig {
    return { ...this.config };
  }

  /**
   * 启用/禁用避让
   */
  public setEnabled(enabled: boolean): void {
    this.config.enabled = enabled;
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    this.obstacles.clear();
    this.previousPositions.clear();
  }
}
