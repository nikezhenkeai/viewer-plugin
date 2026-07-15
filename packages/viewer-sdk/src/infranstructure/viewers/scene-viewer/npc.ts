import * as THREE from 'three';
import { BaseCharacter } from './base-character';
import { PhysicsWorldManager } from './physics-world-manager';
import { CharacterModelInfo, CharacterState, NPCMovementPattern } from '../../../types';
import { PathFinding } from './path-finding';
import { NPCNameTag, NPCNameTagConfig } from './npc/npc-name-tag';
import { NPC_VELOCITY_CONFIG, NPC_CLIFF_DETECTION_CONFIG } from './constant';

/**
 * NPC类 - 非玩家角色
 * 可以随机移动，受重力和碰撞影响，支持动画播放，支持A*寻路
 */
export class NPC extends BaseCharacter {
  // NPC特有属性
  private movementPattern: NPCMovementPattern = NPCMovementPattern.WANDER;
  private previousMovementPattern: NPCMovementPattern = NPCMovementPattern.WANDER; // 保存停止前的移动模式
  private wanderRadius = 5; // 漫游半径
  private wanderSpeed = 0.5; // 漫游速度倍数
  private currentDirection = new THREE.Vector3();
  private movementTimer = 0;
  private movementInterval = 3; // 每3秒改变一次方向
  private idleTimer = 0;
  private idleChance = 0.3; // 30%概率进入idle状态
  private isIdle = false;
  private patrolPoints: THREE.Vector3[] = [];
  private currentPatrolIndex = 0;
  private rigidBodyHandle?: number; // 物理刚体句柄

  // 寻路相关
  private pathfinding?: PathFinding; // 寻路系统
  private currentPath: THREE.Vector3[] = []; // 当前路径
  private currentPathIndex = 0; // 当前路径点索引
  private pathReachThreshold = 0.5; // 到达路径点的阈值（米）

  // 避障相关
  private lastPosition = new THREE.Vector3(); // 上一帧位置
  private stuckCheckTimer = 0; // 卡住检测计时器
  private stuckCheckInterval = 0.3; // 每0.3秒检测一次是否卡住
  private stuckThreshold = 0.02; // 移动距离小于此值视为卡住（米）
  private collisionAvoidanceEnabled = true; // 是否启用碰撞避障
  private avoidanceCooldown = 0; // 避障冷却时间
  private avoidanceCooldownDuration = 0.5; // 避障后的冷却时间（秒）

  // 名称标签
  private nameTag?: NPCNameTag;

  constructor(
    id: string,
    modelConfig: CharacterModelInfo,
    scene: THREE.Scene,
    physicsWorldManager: PhysicsWorldManager,
    spawnPoint: THREE.Vector3,
    capsuleRadius = 0.35,
    capsuleHeight = 1.0,
    capsuleBottomOffset = 0.85,
  ) {
    super(id, modelConfig, scene, physicsWorldManager, spawnPoint, capsuleRadius, capsuleHeight, capsuleBottomOffset);

    // NPC运动速度（从常量配置获取，与动画管理器保持一致）
    this.walkVelocity = NPC_VELOCITY_CONFIG.WALK;
    this.runVelocity = NPC_VELOCITY_CONFIG.RUN;

    // 启用悬崖检测 - 防止NPC掉落悬崖
    this.cliffDetectionEnabled = NPC_CLIFF_DETECTION_CONFIG.ENABLED;
    this.cliffBehaviorMode = NPC_CLIFF_DETECTION_CONFIG.DEFAULT_BEHAVIOR_MODE;
    // NPC使用更大的检测距离，补偿移动惯性
    this.cliffCheckDistance = NPC_CLIFF_DETECTION_CONFIG.CHECK_DISTANCE;

    // 初始化避障用的上一帧位置
    this.lastPosition.copy(spawnPoint);

    // 初始化随机方向
    this.randomizeDirection();
  }

  /**
   * 设置刚体句柄
   */
  public setRigidBodyHandle(handle: number): void {
    this.rigidBodyHandle = handle;
  }

  /**
   * 设置移动模式
   * @param pattern 移动模式
   * @param isInitial 是否为初始设置（初始设置时会同时更新 previousMovementPattern）
   */
  public setMovementPattern(pattern: NPCMovementPattern | `${NPCMovementPattern}`, isInitial = false): void {
    this.movementPattern = pattern as NPCMovementPattern;
    // 如果是初始设置，或者设置为非 stopMovement 触发的模式变更，更新 previousMovementPattern
    // isInitial=true 表示这是配置指定的初始移动模式，应该被记录为"默认模式"
    if (isInitial) {
      this.previousMovementPattern = pattern as NPCMovementPattern;
    }
    console.log(`🤖 NPC ${this.id}: 移动模式设置为 ${pattern}${isInitial ? ' (初始设置)' : ''}`);
  }

  /**
   * 获取当前移动模式
   */
  public getMovementPattern(): NPCMovementPattern {
    return this.movementPattern;
  }

  /**
   * 设置漫游参数
   */
  public setWanderParams(radius: number, speed: number): void {
    this.wanderRadius = radius;
    this.wanderSpeed = speed;
  }

  /**
   * 设置巡逻点
   */
  public setPatrolPoints(points: THREE.Vector3[]): void {
    this.patrolPoints = points;
    this.currentPatrolIndex = 0;
  }

  /**
   * 设置寻路系统
   */
  public setPathfinding(pathfinding: PathFinding): void {
    this.pathfinding = pathfinding;
    console.log(`🗺️ NPC ${this.id}: 寻路系统已设置`);
  }

  /**
   * 设置寻路目标
   * @param target 目标位置
   */
  public setPathTarget(target: THREE.Vector3): void {
    if (!this.pathfinding) {
      console.warn(`⚠️ NPC ${this.id}: 未设置寻路系统`);
      return;
    }

    if (!this.model) {
      console.warn(`⚠️ NPC ${this.id}: 模型未加载`);
      return;
    }

    this.movementPattern = NPCMovementPattern.PATHFINDING;

    // 计算路径
    const path = this.pathfinding.findPath(this.model.position, target);

    if (path.length > 0) {
      this.currentPath = path;
      this.currentPathIndex = 0;
      console.log(`🗺️ NPC ${this.id}: 找到路径，共 ${path.length} 个点`);
    } else {
      console.warn(`⚠️ NPC ${this.id}: 未找到到目标的路径`);
      this.currentPath = [];
    }
  }

  /**
   * 清除当前路径
   */
  public clearPath(): void {
    this.currentPath = [];
    this.currentPathIndex = 0;
    console.log(`🗑️ NPC ${this.id}: 路径已清除`);
  }

  /**
   * 获取当前路径
   */
  public getCurrentPath(): THREE.Vector3[] {
    return this.currentPath;
  }
  /**
   * 设置碰撞避障是否启用
   */
  public setCollisionAvoidanceEnabled(enabled: boolean): void {
    this.collisionAvoidanceEnabled = enabled;
    console.log(`🛡️ NPC ${this.id}: 碰撞避障${enabled ? '已启用' : '已禁用'}`);
  }

  /**
   * 获取碰撞避障状态
   */
  public isCollisionAvoidanceEnabled(): boolean {
    return this.collisionAvoidanceEnabled;
  }
  /**
   * 更新NPC（主循环）
   */
  public update(delta: number): void {
    if (!this.model || !this.physicsWorldManager || this.rigidBodyHandle === undefined) {
      return;
    }

    // 从物理引擎获取当前位置
    const physicsPosition = this.physicsWorldManager.getRigidBodyPosition(this.rigidBodyHandle);
    if (!physicsPosition) {
      console.warn(`⚠️ NPC ${this.id}: 无法获取物理位置`);
      return;
    }

    // 获取当前速度用于调试
    // const currentVelocity = this.physicsWorldManager.getRigidBodyVelocity(this.rigidBodyHandle);

    // 更新模型位置（调整胶囊体中心到模型底部的偏移）
    const { capsuleBottomOffset } = this;
    if (this.modelConfig.transform?.position) {
      this.model.position.set(
        physicsPosition.x + this.modelConfig.transform.position.x,
        physicsPosition.y - capsuleBottomOffset + this.modelConfig.transform.position.y,
        physicsPosition.z + this.modelConfig.transform.position.z,
      );
    } else {
      this.model.position.set(physicsPosition.x, physicsPosition.y - capsuleBottomOffset, physicsPosition.z);
    }

    let moveX = 0;
    let moveZ = 0;
    let hasMovement = false;

    // 根据移动模式更新移动
    switch (this.movementPattern) {
      case NPCMovementPattern.IDLE:
        hasMovement = false;
        break;
      case NPCMovementPattern.WANDER: {
        const wanderResult = this.updateWanderMovement(delta);
        moveX = wanderResult.moveX;
        moveZ = wanderResult.moveZ;
        hasMovement = wanderResult.hasMovement;
        break;
      }
      case NPCMovementPattern.PATROL: {
        const patrolResult = this.updatePatrolMovement(delta);
        moveX = patrolResult.moveX;
        moveZ = patrolResult.moveZ;
        hasMovement = patrolResult.hasMovement;
        break;
      }
      case NPCMovementPattern.PATHFINDING: {
        const pathfindingResult = this.updatePathfindingMovement(delta);
        moveX = pathfindingResult.moveX;
        moveZ = pathfindingResult.moveZ;
        hasMovement = pathfindingResult.hasMovement;
        break;
      }
    }

    // 应用悬崖检测
    const cliffResult = this.applyCliffDetection(moveX, moveZ);
    moveX = cliffResult.moveX;
    moveZ = cliffResult.moveZ;

    // 如果被悬崖阻挡，触发避让改变方向，并使用新方向重新计算移动
    if (cliffResult.wasBlocked && hasMovement) {
      this.avoidCliff();
      // 使用新的方向重新计算移动速度
      const velocity = this.walkVelocity * this.wanderSpeed;
      moveX = this.currentDirection.x * velocity;
      moveZ = this.currentDirection.z * velocity;
    }

    // 碰撞避障检测（检测是否卡住）
    if (hasMovement) {
      this.checkAndAvoidCollision(delta);
    }

    // 如果有移动,更新角色朝向和速度
    if (hasMovement && (Math.abs(moveX) > 0.001 || Math.abs(moveZ) > 0.001)) {
      const moveAngle = Math.atan2(this.currentDirection.x, this.currentDirection.z);
      this.rotateQuarternion.setFromAxisAngle(this.rotateAngle, moveAngle);

      // 结合基础旋转
      const combinedRotation = new THREE.Quaternion();
      combinedRotation.multiplyQuaternions(this.rotateQuarternion, this.baseRotation);
      this.model.quaternion.copy(combinedRotation);

      // 设置水平移动速度(moveX和moveZ现在是速度值,单位:米/秒)
      this.physicsWorldManager.setRigidBodyHorizontalVelocity(this.rigidBodyHandle, moveX, moveZ);
    } else {
      // 停止水平移动,但保持垂直速度(重力影响)
      this.physicsWorldManager.setRigidBodyHorizontalVelocity(this.rigidBodyHandle, 0, 0);
    }

    // 构建角色状态（简化版，因为不使用角色控制器）
    const characterState: CharacterState = {
      isGrounded: true, // 简化处理
      hasMovementInput: hasMovement,
      forwardInput: hasMovement ? 1 : 0,
      strafeInput: 0,
      jumpPressed: false,
      isJumping: false,
    };

    // 更新动画
    this.updateCharacterStateAndAnimation(delta, characterState);

    // 更新模型的世界矩阵，确保CSS2D标签位置正确
    this.model.updateMatrixWorld(true);
  }

  /**
   * 使NPC跳跃
   */
  public jump(): void {
    if (this.physicsWorldManager && this.rigidBodyHandle !== undefined) {
      // 施加向上的力
      this.physicsWorldManager.applyForceToRigidBody(this.rigidBodyHandle, new THREE.Vector3(0, 5, 0));
    }
  }

  /**
   * 设置位置（重写父类方法）
   */
  public setPosition(position: THREE.Vector3): void {
    if (this.model && this.physicsWorldManager && this.rigidBodyHandle !== undefined) {
      // 更新模型位置
      this.model.position.copy(position);

      // 同步物理位置
      const physicsPosition = new THREE.Vector3(
        position.x,
        position.y + (this.capsuleHeight / 2 + this.capsuleRadius),
        position.z,
      );
      this.physicsWorldManager.setRigidBodyPosition(this.rigidBodyHandle, physicsPosition);
    }
  }

  /**
   * 创建名称标签
   * @param config 名称标签配置
   * @param modelHeight 模型高度（用于计算标签位置）
   */
  public createNameTag(config: NPCNameTagConfig, modelHeight: number): void {
    // 如果已有标签，先销毁
    if (this.nameTag) {
      this.nameTag.dispose();
    }

    this.nameTag = new NPCNameTag(config);

    // 如果模型已加载，附加标签
    if (this.model) {
      this.nameTag.attach(this.model, modelHeight);
    }
  }

  /**
   * 获取名称标签
   */
  public getNameTag(): NPCNameTag | undefined {
    return this.nameTag;
  }

  /**
   * 设置名称标签可见性
   */
  public setNameTagVisible(visible: boolean): void {
    if (this.nameTag) {
      this.nameTag.setVisible(visible);
    }
  }

  /**
   * 设置NPC可见性（重写父类方法，同时控制名称标签）
   */
  public setVisible(visible: boolean): void {
    super.setVisible(visible);
    // 同时设置名称标签可见性
    this.setNameTagVisible(visible);
  }

  /**
   * 更新名称标签名称
   */
  public setNameTagName(name: string): void {
    if (this.nameTag) {
      this.nameTag.setName(name);
    }
  }

  /**
   * 销毁NPC（重写父类方法）
   */
  public dispose(): void {
    // 销毁名称标签
    if (this.nameTag) {
      this.nameTag.dispose();
      this.nameTag = undefined;
    }

    // 先移除物理刚体
    if (this.physicsWorldManager && this.rigidBodyHandle !== undefined) {
      this.physicsWorldManager.removeRigidBodyByHandle(this.rigidBodyHandle);
    }

    // 调用父类的dispose
    super.dispose();
  }

  /**
   * 设置NPC朝向某个位置
   */
  public lookAt(position: THREE.Vector3): void {
    if (!this.model) return;

    const direction = new THREE.Vector3().subVectors(position, this.model.position).normalize();

    const angle = Math.atan2(direction.x, direction.z);
    this.rotateQuarternion.setFromAxisAngle(this.rotateAngle, angle);

    const combinedRotation = new THREE.Quaternion();
    combinedRotation.multiplyQuaternions(this.rotateQuarternion, this.baseRotation);
    this.model.quaternion.copy(combinedRotation);
  }

  /**
   * 移动到指定位置（设置朝向）
   */
  public moveTo(position: THREE.Vector3): void {
    this.movementPattern = NPCMovementPattern.WANDER;

    if (this.model) {
      this.currentDirection.subVectors(position, this.model.position);
      this.currentDirection.y = 0;
      this.currentDirection.normalize();
    }
  }

  /**
   * 停止移动
   * 保存当前移动模式，以便之后恢复
   */
  public stopMovement(): void {
    // 只有在非 IDLE 状态时才保存当前模式
    if (this.movementPattern !== NPCMovementPattern.IDLE) {
      this.previousMovementPattern = this.movementPattern;
    }
    this.movementPattern = NPCMovementPattern.IDLE;
    this.isIdle = true;
  }

  /**
   * 恢复移动
   * 恢复到之前保存的移动模式
   */
  public resumeMovement(): void {
    this.movementPattern = this.previousMovementPattern;
    this.isIdle = false;
    console.log(`🤖 NPC ${this.id}: 恢复移动模式为 ${this.previousMovementPattern}`);
  }
  /**
   * 随机化移动方向
   * 在漫游模式下，会根据距离出生点的远近调整随机方向的偏向
   */
  private randomizeDirection(): void {
    // 基础随机角度（0-360度）
    let angle = Math.random() * Math.PI * 2;

    // 如果模型存在且在漫游模式，根据距离调整方向偏向
    if (this.model && this.movementPattern === NPCMovementPattern.WANDER) {
      const distanceFromSpawn = this.model.position.distanceTo(this.spawnPoint);
      const distanceRatio = distanceFromSpawn / this.wanderRadius;

      // 当距离超过漫游半径的 50% 时，开始偏向出生点方向
      if (distanceRatio > 0.5) {
        // 计算出生点方向的角度
        const toSpawn = new THREE.Vector3().subVectors(this.spawnPoint, this.model.position);
        const spawnAngle = Math.atan2(toSpawn.x, toSpawn.z);

        // 偏向系数：距离越远，越偏向出生点（0.5-1.0 -> 0-0.7）
        const biasFactor = Math.min(0.7, (distanceRatio - 0.5) * 1.4);

        // 限制随机角度在出生点方向的一定范围内
        // biasFactor 越大，角度范围越小
        const angleRange = Math.PI * (1 - biasFactor); // 最小为 0.3π（约54度）
        const randomOffset = (Math.random() - 0.5) * 2 * angleRange;
        angle = spawnAngle + randomOffset;
      }
    }

    // 设置新的移动方向
    this.currentDirection.set(Math.sin(angle), 0, Math.cos(angle));
    this.currentDirection.normalize();

    // 随机决定是否进入idle状态
    if (Math.random() < this.idleChance) {
      this.isIdle = true;
      this.idleTimer = Math.random() * 2 + 1; // 1-3秒的idle时间
    } else {
      this.isIdle = false;
    }
  }

  /**
   * 避障时切换方向
   * @param avoidAngle 避障角度（弧度），正值为右转，负值为左转
   */
  private avoidCollision(avoidAngle?: number): void {
    if (this.avoidanceCooldown > 0) {
      return; // 冷却中，不进行避障
    }

    // 如果没有指定角度，随机选择左转或右转90-180度
    const angle =
      avoidAngle !== undefined
        ? avoidAngle
        : (Math.random() > 0.5 ? 1 : -1) * (Math.PI / 2 + (Math.random() * Math.PI) / 2);

    // 旋转当前方向
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const newX = this.currentDirection.x * cos - this.currentDirection.z * sin;
    const newZ = this.currentDirection.x * sin + this.currentDirection.z * cos;

    this.currentDirection.set(newX, 0, newZ);
    this.currentDirection.normalize();

    // 设置避障冷却
    this.avoidanceCooldown = this.avoidanceCooldownDuration;

    // 重置移动计时器，避免立即再次随机方向
    this.movementTimer = 0;
  }

  /**
   * 悬崖避让 - 当被悬崖阻挡时触发
   * 随机选择一个较大角度转向，避免持续撞向悬崖
   */
  private avoidCliff(): void {
    if (this.avoidanceCooldown > 0) {
      return; // 冷却中，不进行避让
    }

    // 悬崖避让使用更大的转向角度（120-180度），确保能转身离开悬崖
    const angle = (Math.random() > 0.5 ? 1 : -1) * ((Math.PI * 2) / 3 + (Math.random() * Math.PI) / 3);

    // 旋转当前方向
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const newX = this.currentDirection.x * cos - this.currentDirection.z * sin;
    const newZ = this.currentDirection.x * sin + this.currentDirection.z * cos;

    this.currentDirection.set(newX, 0, newZ);
    this.currentDirection.normalize();

    // 设置避让冷却（悬崖避让冷却时间稍长）
    this.avoidanceCooldown = this.avoidanceCooldownDuration * 1.5;

    // 重置移动计时器
    this.movementTimer = 0;

    // console.log(`🚧 NPC ${this.id}: 检测到悬崖，触发避让转向 ${((angle * 180) / Math.PI).toFixed(1)}°`);
  }

  /**
   * 检测是否卡住并进行避障
   * @param delta 时间增量
   * @returns 是否检测到卡住
   */
  private checkAndAvoidCollision(delta: number): boolean {
    if (!this.collisionAvoidanceEnabled || !this.model) {
      return false;
    }

    // 更新冷却时间
    if (this.avoidanceCooldown > 0) {
      this.avoidanceCooldown -= delta;
    }

    // 更新卡住检测计时器
    this.stuckCheckTimer += delta;

    if (this.stuckCheckTimer >= this.stuckCheckInterval) {
      this.stuckCheckTimer = 0;

      // 计算移动距离
      const currentPosition = this.model.position.clone();
      const moveDistance = currentPosition.distanceTo(this.lastPosition);

      // 如果移动距离太小且不在idle状态，说明可能卡住了
      if (moveDistance < this.stuckThreshold && !this.isIdle && this.movementPattern !== 'idle') {
        // 检测到卡住，进行避障
        this.avoidCollision();
        this.lastPosition.copy(currentPosition);
        return true;
      }

      // 更新上一帧位置
      this.lastPosition.copy(currentPosition);
    }

    return false;
  }

  /**
   * 更新漫游移动
   */
  private updateWanderMovement(delta: number): {
    moveX: number;
    moveZ: number;
    hasMovement: boolean;
  } {
    this.movementTimer += delta;

    // 如果在idle状态
    if (this.isIdle) {
      this.idleTimer -= delta;
      if (this.idleTimer <= 0) {
        this.isIdle = false;
        this.randomizeDirection();
      }
      return { moveX: 0, moveZ: 0, hasMovement: false };
    }

    // 定期改变方向
    if (this.movementTimer >= this.movementInterval) {
      this.movementTimer = 0;
      this.randomizeDirection();
    }

    // 检查是否超出或接近漫游范围边界
    if (this.model) {
      const distanceFromSpawn = this.model.position.distanceTo(this.spawnPoint);

      // 计算预警距离（提前在接近边界时开始调整方向）
      // 预警距离 = 漫游半径的 80%
      const warningDistance = this.wanderRadius * 0.8;

      if (distanceFromSpawn > this.wanderRadius) {
        // 已经超出范围，强制返回出生点
        const directionToSpawn = new THREE.Vector3().subVectors(this.spawnPoint, this.model.position).normalize();
        this.currentDirection.copy(directionToSpawn);
        // 重置移动计时器，防止随机方向覆盖返回方向
        this.movementTimer = 0;
      } else if (distanceFromSpawn > warningDistance) {
        // 接近边界，检查当前方向是否会走出范围
        // 预测下一帧的位置
        const velocity = this.walkVelocity * this.wanderSpeed;
        const predictedPosition = this.model.position.clone().add(
          this.currentDirection.clone().multiplyScalar(velocity * 0.5), // 预测0.5秒后的位置
        );
        const predictedDistance = predictedPosition.distanceTo(this.spawnPoint);

        if (predictedDistance > this.wanderRadius) {
          // 预测会超出范围，调整方向：
          // 1. 先尝试调整为平行于边界的切线方向
          // 2. 如果还是会超出，则直接返回出生点
          const toSpawn = new THREE.Vector3().subVectors(this.spawnPoint, this.model.position).normalize();

          // 计算切线方向（垂直于到出生点的向量）
          // 随机选择左切或右切
          const tangent = new THREE.Vector3(-toSpawn.z, 0, toSpawn.x);
          if (Math.random() > 0.5) {
            tangent.negate();
          }

          // 混合当前方向和返回方向，偏向于保持在范围内
          const blendFactor = (distanceFromSpawn - warningDistance) / (this.wanderRadius - warningDistance);
          this.currentDirection.lerp(toSpawn, blendFactor * 0.5);
          this.currentDirection.normalize();
        }
      }
    }

    // 计算移动速度(米/秒)
    const velocity = this.walkVelocity * this.wanderSpeed;
    const moveX = this.currentDirection.x * velocity;
    const moveZ = this.currentDirection.z * velocity;

    return { moveX, moveZ, hasMovement: true };
  }

  /**
   * 更新巡逻移动
   */
  private updatePatrolMovement(delta: number): {
    moveX: number;
    moveZ: number;
    hasMovement: boolean;
  } {
    if (this.patrolPoints.length === 0 || !this.model) {
      return { moveX: 0, moveZ: 0, hasMovement: false };
    }

    const currentTarget = this.patrolPoints[this.currentPatrolIndex];
    const distanceToTarget = this.model.position.distanceTo(currentTarget);

    // 到达巡逻点，切换到下一个
    if (distanceToTarget < 0.5) {
      this.currentPatrolIndex = (this.currentPatrolIndex + 1) % this.patrolPoints.length;

      // 有机会在巡逻点idle
      if (Math.random() < this.idleChance) {
        this.isIdle = true;
        this.idleTimer = Math.random() * 2 + 1;
        return { moveX: 0, moveZ: 0, hasMovement: false };
      }
    }

    // 如果在idle状态
    if (this.isIdle) {
      this.idleTimer -= delta;
      if (this.idleTimer <= 0) {
        this.isIdle = false;
      }
      return { moveX: 0, moveZ: 0, hasMovement: false };
    }

    // 计算朝向目标的方向
    this.currentDirection.subVectors(currentTarget, this.model.position);
    this.currentDirection.y = 0;
    this.currentDirection.normalize();

    // 计算移动速度(米/秒)
    const velocity = this.walkVelocity * this.wanderSpeed;
    const moveX = this.currentDirection.x * velocity;
    const moveZ = this.currentDirection.z * velocity;

    return { moveX, moveZ, hasMovement: true };
  }

  /**
   * 更新寻路移动
   */
  private updatePathfindingMovement(_delta: number): {
    moveX: number;
    moveZ: number;
    hasMovement: boolean;
  } {
    // 没有路径或模型未加载
    if (this.currentPath.length === 0 || !this.model) {
      return { moveX: 0, moveZ: 0, hasMovement: false };
    }

    // 已经到达路径末端
    if (this.currentPathIndex >= this.currentPath.length) {
      console.log(`✅ NPC ${this.id}: 已到达目标`);
      this.currentPath = [];
      this.currentPathIndex = 0;
      return { moveX: 0, moveZ: 0, hasMovement: false };
    }

    const currentWaypoint = this.currentPath[this.currentPathIndex];
    const distanceToWaypoint = new THREE.Vector2(
      this.model.position.x - currentWaypoint.x,
      this.model.position.z - currentWaypoint.z,
    ).length();

    // 到达当前路径点，前往下一个
    if (distanceToWaypoint < this.pathReachThreshold) {
      this.currentPathIndex++;

      // 检查是否到达最后一个点
      if (this.currentPathIndex >= this.currentPath.length) {
        console.log(`🎯 NPC ${this.id}: 到达路径终点`);
        return { moveX: 0, moveZ: 0, hasMovement: false };
      }

      // 输出进度
      console.log(`🚶 NPC ${this.id}: 到达路径点 ${this.currentPathIndex}/${this.currentPath.length}`);
    }

    // 计算朝向当前路径点的方向
    const nextWaypoint = this.currentPath[this.currentPathIndex];
    this.currentDirection.subVectors(nextWaypoint, this.model.position);
    this.currentDirection.y = 0;
    this.currentDirection.normalize();

    // 计算移动速度(米/秒)
    const velocity = this.walkVelocity * this.wanderSpeed;
    const moveX = this.currentDirection.x * velocity;
    const moveZ = this.currentDirection.z * velocity;

    return { moveX, moveZ, hasMovement: true };
  }
}
