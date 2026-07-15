import * as THREE from 'three';
import { PathFinding } from '../../path-finding';
import { NavMesh } from './nav-mesh';
import { DynamicObstacleManager } from './dynamic-obstacle-manager';
import { AvoidanceResult } from '../../types';

/**
 * 增强版寻路系统
 * 在原有A*寻路基础上集成NavMesh和动态障碍物避让
 */
export class EnhancedPathFinding {
  private basePath: PathFinding;
  private navMesh: NavMesh | null = null;
  private obstacleManager: DynamicObstacleManager | null = null;

  // 配置
  private useNavMesh = false;
  private useDynamicAvoidance = true;

  constructor(bounds: THREE.Box3) {
    this.basePath = new PathFinding(bounds);
  }

  /**
   * 设置NavMesh
   */
  public setNavMesh(navMesh: NavMesh): void {
    this.navMesh = navMesh;
    this.useNavMesh = true;
    console.log('🗺️ NavMesh已设置');
  }

  /**
   * 设置动态障碍物管理器
   */
  public setObstacleManager(manager: DynamicObstacleManager): void {
    this.obstacleManager = manager;
    this.useDynamicAvoidance = true;
    console.log('🚧 动态障碍物管理器已设置');
  }

  /**
   * 启用/禁用NavMesh
   */
  public enableNavMesh(enabled: boolean): void {
    this.useNavMesh = enabled && this.navMesh !== null;
  }

  /**
   * 启用/禁用动态避让
   */
  public enableDynamicAvoidance(enabled: boolean): void {
    this.useDynamicAvoidance = enabled;
    if (this.obstacleManager) {
      this.obstacleManager.setEnabled(enabled);
    }
  }

  /**
   * 寻路
   * 优先使用NavMesh，回退到A*
   */
  public findPath(start: THREE.Vector3, goal: THREE.Vector3): THREE.Vector3[] {
    // 尝试使用NavMesh寻路
    if (this.useNavMesh && this.navMesh) {
      const navMeshPath = this.navMesh.findPath(start, goal);
      if (navMeshPath.valid && navMeshPath.waypoints.length > 0) {
        console.log(`🗺️ NavMesh寻路成功，${navMeshPath.waypoints.length}个路径点`);
        return navMeshPath.waypoints;
      }
    }

    // 回退到A*寻路
    const path = this.basePath.findPath(start, goal);
    if (path.length > 0) {
      console.log(`📍 A*寻路成功，${path.length}个路径点`);
    }
    return path;
  }

  /**
   * 检查位置是否可行走
   */
  public isWalkable(position: THREE.Vector3): boolean {
    // 优先使用NavMesh
    if (this.useNavMesh && this.navMesh) {
      return this.navMesh.isWalkable(position);
    }

    // 回退到基础检查
    return true; // 基础PathFinding的isWalkable是私有的，这里简化处理
  }

  /**
   * 计算动态避让
   * @param agentId 代理ID
   * @param position 当前位置
   * @param velocity 当前速度方向
   * @param radius 代理半径
   */
  public calculateAvoidance(
    agentId: string,
    position: THREE.Vector3,
    velocity: THREE.Vector3,
    radius = 0.35,
  ): AvoidanceResult {
    if (!this.useDynamicAvoidance || !this.obstacleManager) {
      return {
        avoidanceVector: new THREE.Vector3(),
        hasObstacle: false,
        nearestObstacleDistance: Infinity,
        obstacleCount: 0,
      };
    }

    return this.obstacleManager.calculateAvoidance(agentId, position, velocity, radius);
  }

  /**
   * 应用避让到速度
   */
  public applyAvoidance(currentVelocity: THREE.Vector3, avoidance: AvoidanceResult, blendFactor = 0.5): THREE.Vector3 {
    if (!this.obstacleManager) {
      return currentVelocity.clone();
    }

    return this.obstacleManager.applyAvoidance(currentVelocity, avoidance, blendFactor);
  }

  /**
   * 获取调整后的移动方向
   * 综合考虑目标方向和动态避让
   * @param agentId 代理ID
   * @param currentPosition 当前位置
   * @param targetPosition 目标位置
   * @param currentSpeed 当前速度大小
   * @param agentRadius 代理半径
   */
  public getAdjustedMoveDirection(
    agentId: string,
    currentPosition: THREE.Vector3,
    targetPosition: THREE.Vector3,
    currentSpeed: number,
    agentRadius = 0.35,
  ): { direction: THREE.Vector3; speed: number; hasAvoidance: boolean } {
    // 计算目标方向
    const targetDir = targetPosition.clone().sub(currentPosition);
    targetDir.y = 0;
    targetDir.normalize();

    // 计算当前速度向量
    const velocity = targetDir.clone().multiplyScalar(currentSpeed);

    // 计算避让
    const avoidance = this.calculateAvoidance(agentId, currentPosition, velocity, agentRadius);

    if (!avoidance.hasObstacle) {
      return {
        direction: targetDir,
        speed: currentSpeed,
        hasAvoidance: false,
      };
    }

    // 应用避让
    const adjustedVelocity = this.applyAvoidance(velocity, avoidance, 0.6);

    // 提取调整后的方向和速度
    const adjustedDir = adjustedVelocity.clone().normalize();
    const adjustedSpeed = adjustedVelocity.length();

    return {
      direction: adjustedDir,
      speed: adjustedSpeed,
      hasAvoidance: true,
    };
  }

  /**
   * 更新动态障碍物
   * 应该在每帧调用
   */
  public updateObstacles(): void {
    if (this.obstacleManager) {
      this.obstacleManager.update();
    }
  }

  // ============ 代理方法（保持与原PathFinding接口兼容） ============

  /**
   * 添加静态障碍物
   */
  public addObstacle(position: THREE.Vector3): void {
    this.basePath.addObstacle(position);
  }

  /**
   * 移除静态障碍物
   */
  public removeObstacle(position: THREE.Vector3): void {
    this.basePath.removeObstacle(position);
  }

  /**
   * 清除所有静态障碍物
   */
  public clearObstacles(): void {
    this.basePath.clearObstacles();
  }

  /**
   * 设置网格大小
   */
  public setGridSize(size: number): void {
    this.basePath.setGridSize(size);
  }

  /**
   * 获取网格大小
   */
  public getGridSize(): number {
    return this.basePath.getGridSize();
  }

  /**
   * 获取基础PathFinding实例
   */
  public getBasePath(): PathFinding {
    return this.basePath;
  }

  /**
   * 获取NavMesh实例
   */
  public getNavMesh(): NavMesh | null {
    return this.navMesh;
  }

  /**
   * 获取障碍物管理器
   */
  public getObstacleManager(): DynamicObstacleManager | null {
    return this.obstacleManager;
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    if (this.navMesh) {
      this.navMesh.dispose();
    }
    if (this.obstacleManager) {
      this.obstacleManager.dispose();
    }
  }
}
