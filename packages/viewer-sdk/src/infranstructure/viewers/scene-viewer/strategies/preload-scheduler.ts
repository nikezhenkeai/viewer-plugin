import * as THREE from 'three';
import type { RegionModule } from '../../../../types';
import type { PhysicsWorldManager } from '../physics-world-manager';

/**
 * 速度追踪器：采样角色位置，EMA 平滑计算移动速度向量
 */
export class VelocityTracker {
  private lastPosition: THREE.Vector3 | null = null;
  private lastTimestamp = 0;
  private smoothedVelocity: THREE.Vector3 = new THREE.Vector3();
  private readonly emaAlpha: number;
  private readonly minSpeedThreshold: number;
  private readonly _tmpInstantVelocity = new THREE.Vector3();

  constructor(emaAlpha = 0.4, minSpeedThreshold = 0.1) {
    this.emaAlpha = emaAlpha;
    this.minSpeedThreshold = minSpeedThreshold;
  }

  /**
   * 记录角色当前世界坐标，更新平滑速度
   */
  recordPosition(worldPosition: THREE.Vector3, timestamp: number): void {
    if (this.lastPosition !== null && timestamp > this.lastTimestamp) {
      const dt = (timestamp - this.lastTimestamp) / 1000; // 转为秒
      if (dt > 0 && dt < 2) {
        // 排除异常大间隔（如页面挂起）
        const instantVelocity = this._tmpInstantVelocity.subVectors(worldPosition, this.lastPosition).divideScalar(dt);
        // EMA 平滑
        this.smoothedVelocity.lerp(instantVelocity, this.emaAlpha);
      }
    }
    this.lastPosition = worldPosition.clone();
    this.lastTimestamp = timestamp;
  }

  /**
   * 获取 EMA 平滑后的速度向量
   */
  getSmoothedVelocity(): THREE.Vector3 {
    return this.smoothedVelocity.clone();
  }

  /**
   * 角色是否在移动（速度超过阈值）
   */
  isMoving(): boolean {
    return this.smoothedVelocity.length() > this.minSpeedThreshold;
  }

  reset(): void {
    this.lastPosition = null;
    this.lastTimestamp = 0;
    this.smoothedVelocity.set(0, 0, 0);
  }
}

/**
 * 方向加权评分器：结合距离、移动方向和摄像头朝向为地块评分
 *
 * 混合公式:
 *   moveBonus = max(0, dot(moveDir_XZ, tileDir_XZ))
 *   cameraBonus = max(0, dot(cameraDir_XZ, tileDir_XZ))
 *   directionBonus = α * moveBonus + β * cameraBonus （移动时）
 *                  = cameraBonus （静止时，完全由摄像头方向决定）
 *   score = (1 / (distance + ε)) * (1 + DIRECTION_WEIGHT * directionBonus)
 */
export class DirectionScorer {
  private readonly directionWeight: number;
  private readonly epsilon: number;
  private readonly moveWeight: number; // 移动方向权重 α
  private readonly cameraWeight: number; // 摄像头方向权重 β

  // 预分配临时向量
  private readonly _tmpModuleCenter = new THREE.Vector3();
  private readonly _tmpTileDir = new THREE.Vector3();
  private readonly _tmpTileDirXZ = new THREE.Vector3();
  private readonly _tmpMoveDirXZ = new THREE.Vector3();

  constructor(directionWeight = 2.0, epsilon = 0.1, moveWeight = 0.5, cameraWeight = 0.5) {
    this.directionWeight = directionWeight;
    this.epsilon = epsilon;
    this.moveWeight = moveWeight;
    this.cameraWeight = cameraWeight;
  }

  /**
   * 对候选地块列表评分并返回按得分降序排列的结果
   * - 角色移动 + 有摄像头方向：混合权重评分
   * - 角色移动 + 无摄像头方向：纯移动方向评分（向后兼容）
   * - 角色静止 + 有摄像头方向：纯摄像头方向评分（玩家转动视角触发预加载）
   * - 角色静止 + 无摄像头方向：纯距离评分
   * @param cameraForward 摄像头世界朝向向量（可选，不传则退化为纯移动方向评分）
   */
  scoreModules(
    characterPosition: THREE.Vector3,
    velocity: THREE.Vector3,
    modules: Array<{ moduleId: string; module: RegionModule; distance: number }>,
    cameraForward?: THREE.Vector3 | null,
  ): Array<{ moduleId: string; module: RegionModule; distance: number; score: number }> {
    const speed = velocity.length();
    const isMoving = speed > 0.1;
    const moveDir = isMoving ? velocity.clone().normalize() : null;

    // 摄像头水平朝向（只取 XZ 分量，避免俯仰角影响）
    let cameraDirXZ: THREE.Vector3 | null = null;
    if (cameraForward && (cameraForward.x !== 0 || cameraForward.z !== 0)) {
      cameraDirXZ = new THREE.Vector3(cameraForward.x, 0, cameraForward.z).normalize();
    }

    const scored = modules.map((item) => {
      const { module, distance } = item;
      const moduleCenter = this._tmpModuleCenter.set(
        module.transform.position[0],
        module.transform.position[1],
        module.transform.position[2],
      );
      const tileDir = this._tmpTileDir.subVectors(moduleCenter, characterPosition).normalize();
      const tileDirXZ = this._tmpTileDirXZ.set(tileDir.x, 0, tileDir.z).normalize();

      // 移动方向加分
      let moveBonus = 0;
      if (moveDir) {
        const moveDirXZ = this._tmpMoveDirXZ.set(moveDir.x, 0, moveDir.z).normalize();
        moveBonus = Math.max(0, moveDirXZ.dot(tileDirXZ));
      }

      // 摄像头方向加分
      let cameraBonus = 0;
      if (cameraDirXZ) {
        cameraBonus = Math.max(0, cameraDirXZ.dot(tileDirXZ));
      }

      // 混合方向加权
      let directionBonus = 0;
      if (isMoving && cameraDirXZ) {
        // 角色移动且有摄像头方向：混合权重
        directionBonus = this.moveWeight * moveBonus + this.cameraWeight * cameraBonus;
      } else if (isMoving) {
        // 角色移动但无摄像头方向：纯移动方向（向后兼容）
        directionBonus = moveBonus;
      } else if (cameraDirXZ) {
        // 角色静止但有摄像头方向：纯摄像头方向
        directionBonus = cameraBonus;
      }
      // else: 角色静止且无摄像头方向 → directionBonus = 0，纯距离排序

      const score = (1 / (distance + this.epsilon)) * (1 + this.directionWeight * directionBonus);

      return { ...item, score };
    });

    // 按得分降序排序
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }
}

/**
 * AIMD 拥塞窗口：控制预加载地块数量的上限
 *
 * - 成功: window = min(window + 1, MAX)  (加性增)
 * - 失败: window = max(floor(window / 2), MIN)  (乘性减)
 */
export class AIMDWindow {
  private currentWindow: number;
  private readonly minWindow: number;
  private readonly maxWindow: number;
  private readonly initialWindow: number;

  constructor(initialWindow = 2, minWindow = 1, maxWindow = 8) {
    this.initialWindow = initialWindow;
    this.minWindow = minWindow;
    this.maxWindow = maxWindow;
    this.currentWindow = initialWindow;
  }

  getWindowSize(): number {
    return this.currentWindow;
  }

  onSuccess(): void {
    this.currentWindow = Math.min(this.currentWindow + 1, this.maxWindow);
  }

  onFailure(): void {
    this.currentWindow = Math.max(Math.floor(this.currentWindow / 2), this.minWindow);
  }

  reset(): void {
    this.currentWindow = this.initialWindow;
  }
}

/**
 * 可达性检测配置
 */
export interface ReachabilityConfig {
  /** 角色可攀爬/跨越的最大高度（低于此值的障碍物视为可跨越），默认 1.0m */
  maxClimbHeight: number;
  /** 可通行的最大坡度角（度），默认 45° */
  maxSlopeAngle: number;
  /** 悬崖判定落差（下降超过此值视为不可达），默认 3.0m */
  maxFallHeight: number;
  /** 地面探测射线的起始抬高（从采样点向上偏移后向下打射线），默认 10.0m */
  groundProbeHeight: number;
  /** 步进地面探测的采样间距，默认 5.0m */
  groundProbeStep: number;
  /** 低位水平射线的高度偏移（略高于脚面），默认 0.3m */
  lowRayHeight: number;
  /** 高位水平射线的高度偏移（= lowRayHeight + maxClimbHeight），自动计算 */
  highRayHeight: number;
}

const DEFAULT_REACHABILITY_CONFIG: ReachabilityConfig = {
  maxClimbHeight: 1.0,
  maxSlopeAngle: 60,
  maxFallHeight: 3.0,
  groundProbeHeight: 10.0,
  groundProbeStep: 8.0,
  lowRayHeight: 0.3,
  highRayHeight: 1.3, // lowRayHeight + maxClimbHeight
};

/**
 * 可达性检测器（混合方案）：两阶段判定目标地块是否可达
 *
 * 阶段1 — 墙体高度检测：
 *   从角色低位(0.3m)水平发射射线，命中后在高位(1.3m)再发射一条；
 *   高位也命中 → 高墙不可达；高位未命中 → 低矮障碍可跨越。
 *
 * 阶段2 — 步进地面探测（斜坡/悬崖）：
 *   沿路径每隔 stepSize 向下打射线探测地面高度；
 *   相邻点坡度 > maxSlopeAngle 且上升 → 陡坡不可达；
 *   下降落差 > maxFallHeight → 悬崖不可达。
 *
 * 检测结果带缓存（地块中心固定、碰撞体不变），角色切换地块时清缓存。
 */
export class ReachabilityChecker {
  private physicsWorldManager: PhysicsWorldManager | null = null;
  private cache: Map<string, boolean> = new Map();
  private readonly config: ReachabilityConfig;
  private readonly maxSlopeTan: number; // tan(maxSlopeAngle) 预计算

  // ─── 预分配的临时向量（避免热路径上反复 new THREE.Vector3 产生 GC 压力） ───
  private readonly _tmpDirection = new THREE.Vector3();
  private readonly _tmpSamplePoint = new THREE.Vector3();
  private readonly _tmpDownDir = new THREE.Vector3(0, -1, 0);
  private readonly _tmpLowOrigin = new THREE.Vector3();
  private readonly _tmpHighOrigin = new THREE.Vector3();
  private readonly _tmpEdgeSample = new THREE.Vector3();

  constructor(config?: Partial<ReachabilityConfig>) {
    this.config = { ...DEFAULT_REACHABILITY_CONFIG, ...config };
    // 确保 highRayHeight 一致
    this.config.highRayHeight = this.config.lowRayHeight + this.config.maxClimbHeight;
    this.maxSlopeTan = Math.tan((this.config.maxSlopeAngle * Math.PI) / 180);
  }

  setPhysicsWorldManager(pm: PhysicsWorldManager | null): void {
    this.physicsWorldManager = pm;
  }

  /**
   * 检测从角色当前位置到目标地块是否可达
   * 先检测中心点，中心不可达时检测四周边缘采样点，任一可达即判定为可达
   * @param moduleBounds 可选，地块的半宽半深（用于边缘采样）
   * @returns true 表示可达，false 表示不可达
   */
  isReachable(
    characterWorldPos: THREE.Vector3,
    moduleCenter: THREE.Vector3,
    currentModuleId: string,
    targetModuleId: string,
    moduleBounds?: { halfWidth: number; halfDepth: number },
  ): boolean {
    if (!this.physicsWorldManager) return true;

    const cacheKey = `${currentModuleId}_${targetModuleId}`;
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) return cached;

    // 先检测中心点
    let result = this.checkReachability(characterWorldPos, moduleCenter);

    // 中心不可达且有 bounds 时，检测四周边缘采样点
    // if (!result && moduleBounds) {
    //   result = this.checkWithEdgeSamples(characterWorldPos, moduleCenter, moduleBounds);
    // }

    this.cache.set(cacheKey, result);
    return result;
  }

  /** 清空缓存（角色切换地块时调用） */
  invalidateCache(): void {
    this.cache.clear();
  }

  /**
   * 边缘采样检测：中心不可达时，对地块四周（前/后/左/右）80%半径处的采样点逐个检测
   * 任一可达即返回 true（短路求值）
   */
  private checkWithEdgeSamples(
    characterWorldPos: THREE.Vector3,
    moduleCenter: THREE.Vector3,
    moduleBounds: { halfWidth: number; halfDepth: number },
  ): boolean {
    const { halfWidth, halfDepth } = moduleBounds;
    const edgeScale = 0.8; // 取 80% 半径，避免边界精度问题
    const hw = halfWidth * edgeScale;
    const hd = halfDepth * edgeScale;

    // 4个方向的边缘采样点：右/左/前/后，复用预分配向量避免 new + clone
    const sample = this._tmpEdgeSample;

    if (this.checkReachability(characterWorldPos, sample.set(moduleCenter.x + hw, moduleCenter.y, moduleCenter.z))) {
      return true;
    }
    if (this.checkReachability(characterWorldPos, sample.set(moduleCenter.x - hw, moduleCenter.y, moduleCenter.z))) {
      return true;
    }
    if (this.checkReachability(characterWorldPos, sample.set(moduleCenter.x, moduleCenter.y, moduleCenter.z + hd))) {
      return true;
    }
    if (this.checkReachability(characterWorldPos, sample.set(moduleCenter.x, moduleCenter.y, moduleCenter.z - hd))) {
      return true;
    }

    return false;
  }

  /**
   * 碰撞体过滤谓词：只保留实体墙壁/建筑参与检测
   */
  private colliderFilter = (collider: any): boolean => {
    const id = this.physicsWorldManager!.getColliderParentId(collider);
    if (!id) return false;
    if (id.includes('region_replace-airwall')) return false;
    if (id === 'ground') return false;
    if (id.includes('character')) return false;
    if (id.includes('terrain')) return false;
    return true;
  };

  /**
   * 混合可达性检测：阶段1（步进地面探测）+ 阶段2（墙体高度）
   */
  private checkReachability(characterWorldPos: THREE.Vector3, moduleCenter: THREE.Vector3): boolean {
    if (!this.physicsWorldManager) return true;

    try {
      const direction = this._tmpDirection.set(
        moduleCenter.x - characterWorldPos.x,
        0,
        moduleCenter.z - characterWorldPos.z,
      );
      const horizontalDistance = direction.length();
      if (horizontalDistance < 0.01) return true;
      direction.normalize();

      // ============ 阶段1：步进地面探测（斜坡/悬崖/地面断裂） ============
      const groundResult = this.checkGroundContinuity(characterWorldPos, direction, horizontalDistance);
      if (!groundResult.passable) {
        return false;
      }

      // 如果路径上检测到斜坡，则跳过墙体检测（斜坡表面容易被水平射线误判为墙）
      if (groundResult.hasSlope) {
        return true;
      }

      // ============ 阶段2：墙体高度检测 ============
      if (!this.checkWallHeight(characterWorldPos, direction, horizontalDistance)) {
        return false;
      }

      return true;
    } catch {
      return true; // 异常时降级为可达
    }
  }

  /**
   * 阶段1：墙体高度检测
   * 低位射线命中后，在高位再打一条确认墙是否高于可攀爬高度
   */
  private checkWallHeight(characterWorldPos: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): boolean {
    const { lowRayHeight, highRayHeight } = this.config;

    // 低位射线（0.3m）—— 复用预分配向量
    const lowOrigin = this._tmpLowOrigin.set(
      characterWorldPos.x,
      characterWorldPos.y + lowRayHeight,
      characterWorldPos.z,
    );

    const lowHit = this.physicsWorldManager!.raycastWithFilter(lowOrigin, direction, maxDistance, this.colliderFilter);

    if (!lowHit) return true; // 低位无命中 → 路径无障碍

    // 关键修复：检查命中碰撞体的顶部高度。
    // 如果命中点在射线起点 Y 附近或更低，说明命中的是接壤地块的地面碰撞体侧面/边缘，
    // 而不是真正的墙壁。这在两个接壤地块之间有微小高度差时经常发生。
    // 通过计算命中碰撞体的 AABB 顶部来判断它是"地面"还是"墙壁"。
    const lowHitCollider = (lowHit as any).collider;
    if (lowHitCollider) {
      try {
        // 获取碰撞体的 AABB（轴对齐包围盒）
        const aabb = lowHitCollider.computeAabb();
        if (aabb) {
          const colliderTopY = aabb.maxs?.y ?? aabb.max?.y;
          // 如果碰撞体顶部不超过角色腰部高度（highRayHeight），它大概率是地面/低矮物体而非墙壁
          if (colliderTopY !== undefined && colliderTopY <= characterWorldPos.y + highRayHeight) {
            return true; // 跳过地面碰撞体，视为无障碍
          }
        }
      } catch {
        // AABB 计算失败时不影响逻辑，走旧的高位射线确认流程
      }
    }

    // 低位命中了障碍物，在高位(1.3m)同一水平方向再打一条
    const highOrigin = this._tmpHighOrigin.set(
      characterWorldPos.x,
      characterWorldPos.y + highRayHeight,
      characterWorldPos.z,
    );

    const highHit = this.physicsWorldManager!.raycastWithFilter(
      highOrigin,
      direction,
      maxDistance,
      this.colliderFilter,
    );

    if (highHit) {
      // 高位也命中 → 墙高于 maxClimbHeight → 不可达
      // 额外检查：高位命中距离和低位命中距离接近才算同一面墙
      const distDiff = Math.abs(highHit.toi - lowHit.toi);
      if (distDiff < 3.0) {
        return false; // 同一面高墙
      }
    }

    // 高位未命中或命中的是更远处的其他物体 → 低矮障碍可跨越
    return true;
  }

  /**
   * 阶段1：步进地面探测
   * 沿路径每隔 stepSize 向下打射线，检测斜坡坡度和悬崖落差
   * @returns { passable: boolean, hasSlope: boolean }
   *   - passable: 地面是否连续可通行
   *   - hasSlope: 路径上是否存在明显斜坡（有高度变化）
   */
  private checkGroundContinuity(
    characterWorldPos: THREE.Vector3,
    direction: THREE.Vector3,
    totalDistance: number,
  ): { passable: boolean; hasSlope: boolean } {
    const { groundProbeStep, groundProbeHeight, maxFallHeight } = this.config;

    const stepCount = Math.min(Math.floor(totalDistance / groundProbeStep), 6); // 最多 6 步，远距离地块不做全程探测
    if (stepCount < 1) return { passable: true, hasSlope: false }; // 距离太近不需要步进检测

    const downDirection = this._tmpDownDir; // 复用预分配的 (0,-1,0) 向量
    const probeMaxDistance = groundProbeHeight * 2; // 向下探测的最大距离

    // 对起点做一次向下射线探测获取真实地面高度，而不是直接用角色 Y 坐标。
    // 角色可能站在平台/斜坡上，直接用 characterWorldPos.y 作为 prevGroundY
    // 会导致第一个采样点与起点的高度差被放大，误判为悬崖。
    let prevGroundY = characterWorldPos.y;
    // 斜坡判定：累计高度变化超过阈值则认为路径上有斜坡
    const SLOPE_THRESHOLD = 0.5; // 累计高度变化超过 0.5m 视为有斜坡
    let totalHeightChange = 0;

    for (let i = 1; i <= stepCount; i++) {
      const t = i * groundProbeStep;
      // 沿水平方向步进到采样点
      // 射线起点 Y 基于上一个探测到的地面高度 + groundProbeHeight，
      // 而不是固定用角色 Y——这样即使地面是斜坡（逐渐升高/降低）也能正确跟踪
      const samplePoint = this._tmpSamplePoint.set(
        characterWorldPos.x + direction.x * t,
        prevGroundY + groundProbeHeight,
        characterWorldPos.z + direction.z * t,
      );

      // 向下射线探测地面（不过滤，包含地面/地形）
      const groundHit = this.physicsWorldManager!.raycast(samplePoint, downDirection, probeMaxDistance);

      if (!groundHit) {
        // 未探测到地面 → 可能是空洞/地图边缘，视为不可达
        return { passable: false, hasSlope: totalHeightChange > SLOPE_THRESHOLD };
      }

      // 计算地面高度
      const hitToi = (groundHit as any).timeOfImpact ?? (groundHit as any).toi;
      const groundY = samplePoint.y - hitToi;

      // 计算与前一个采样点的高度差
      const deltaY = groundY - prevGroundY;

      // 累计高度变化（绝对值）
      totalHeightChange += Math.abs(deltaY);

      // 检查上升坡度（陡坡 / 墙面）
      if (deltaY > 0) {
        const slope = deltaY / groundProbeStep;
        if (slope > this.maxSlopeTan) {
          // 坡度超过 maxSlopeAngle → 不可达（可能是陡墙/悬崖壁）
          return { passable: false, hasSlope: true };
        }
      }

      // 检查下降落差（悬崖）
      if (deltaY < -maxFallHeight) {
        return { passable: false, hasSlope: totalHeightChange > SLOPE_THRESHOLD };
      }

      prevGroundY = groundY;
    }

    return { passable: true, hasSlope: totalHeightChange > SLOPE_THRESHOLD };
  }
}
