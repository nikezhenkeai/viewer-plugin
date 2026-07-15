import * as THREE from 'three';
import { NPCProximityResult, NPCProximityState } from '../../types';
import { DEFAULT_INTERACTION_CONFIG } from '../../constant';
/**
 * NPC距离状态信息
 */
interface NPCDistanceInfo {
  npcId: string;
  npcName: string;
  position: THREE.Vector3;
  distance: number;
  currentState: NPCProximityState;
  autoTrigger: boolean;
}

/**
 * 距离检测事件回调类型
 */
type ProximityCallback = (result: NPCProximityResult) => void;

/**
 * NPC距离检测管理器
 * 负责实时检测玩家与所有NPC的距离，触发进入/离开范围事件
 */
export class NPCProximityDetector {
  private npcDistanceMap: Map<string, NPCDistanceInfo> = new Map();
  // 事件回调
  private onEnterRangeCallbacks: ProximityCallback[] = [];
  private onLeaveRangeCallbacks: ProximityCallback[] = [];
  private onStateChangeCallbacks: ProximityCallback[] = [];

  // 当前最近的可交互NPC
  private nearestInteractableNPC: string | null = null;

  /**
   * 注册NPC到距离检测系统
   */
  public registerNPC(
    npcId: string,
    npcName: string,
    position: THREE.Vector3,
    distance: number = DEFAULT_INTERACTION_CONFIG.distance,
    autoTrigger: boolean = DEFAULT_INTERACTION_CONFIG.autoTrigger,
  ): void {
    this.npcDistanceMap.set(npcId, {
      npcId,
      npcName,
      position: position.clone(),
      distance,
      currentState: NPCProximityState.OUT_OF_RANGE,
      autoTrigger,
    });
  }

  /**
   * 注销NPC
   */
  public unregisterNPC(npcId: string): void {
    this.npcDistanceMap.delete(npcId);
    if (this.nearestInteractableNPC === npcId) {
      this.nearestInteractableNPC = null;
    }
  }

  /**
   * 更新NPC位置
   */
  public updateNPCPosition(npcId: string, position: THREE.Vector3): void {
    const info = this.npcDistanceMap.get(npcId);
    if (info) {
      info.position.copy(position);
    }
  }

  /**
   * 更新NPC交互配置
   */
  public updateNPCConfig(npcId: string, config: Partial<Pick<NPCDistanceInfo, 'distance' | 'autoTrigger'>>): void {
    const info = this.npcDistanceMap.get(npcId);
    if (info) {
      if (config.distance !== undefined) {
        info.distance = config.distance;
      }
      if (config.autoTrigger !== undefined) {
        info.autoTrigger = config.autoTrigger;
      }
    }
  }

  /**
   * 更新检测（在场景更新循环中调用）
   * @param playerPosition 玩家当前位置
   * @param activeInteractionNpcId 当前正在交互的NPC ID（如有）
   */
  public update(playerPosition: THREE.Vector3, activeInteractionNpcId?: string | null): void {
    let nearestDistance = Infinity;
    let nearestNPCId: string | null = null;

    // 第一遍：计算所有距离，找出最近的NPC
    const distanceInfos: Array<{ npcId: string; calculatedDistance: number; rawState: NPCProximityState }> = [];

    this.npcDistanceMap.forEach((info, npcId) => {
      // 计算水平距离（忽略Y轴）- 只计算XZ平面上的距离
      const dx = playerPosition.x - info.position.x;
      const dz = playerPosition.z - info.position.z;
      const calculatedDistance = Math.sqrt(dx * dx + dz * dz);

      // 调试日志（可以注释掉）
      // console.log(`📏 距离检测: ${info.npcName}, 距离=${calculatedDistance.toFixed(2)}, 配置距离=${info.distance}`);

      // 确定原始状态（基于距离）
      const rawState: NPCProximityState =
        calculatedDistance <= info.distance ? NPCProximityState.IN_RANGE : NPCProximityState.OUT_OF_RANGE;

      // 记录最近的在范围内的NPC
      if (rawState === NPCProximityState.IN_RANGE && calculatedDistance < nearestDistance) {
        nearestDistance = calculatedDistance;
        nearestNPCId = npcId;
      }

      distanceInfos.push({ npcId, calculatedDistance, rawState });
    });

    // 第二遍：处理状态变化，只允许最近的NPC被激活
    distanceInfos.forEach(({ npcId, calculatedDistance, rawState }) => {
      const info = this.npcDistanceMap.get(npcId)!;
      let newState = rawState;

      // 如果当前有交互中的NPC
      if (activeInteractionNpcId) {
        if (activeInteractionNpcId === npcId) {
          // 正在交互的NPC：保持真实的距离状态，这样玩家走远时能正确触发 onLeaveRange
          newState = rawState;
        } else {
          // 其他NPC：不能进入任何激活状态
          if (rawState === NPCProximityState.IN_RANGE) {
            newState = NPCProximityState.OUT_OF_RANGE;
          }
        }
      } else {
        // 没有交互中的NPC时，只有最近的NPC可以显示提示
        if (rawState === NPCProximityState.IN_RANGE && nearestNPCId !== npcId) {
          newState = NPCProximityState.OUT_OF_RANGE;
        }
      }

      // 检测状态变化
      if (newState !== info.currentState) {
        const previousState = info.currentState;
        info.currentState = newState;

        const result: NPCProximityResult = {
          npcId,
          npcName: info.npcName,
          distance: calculatedDistance,
          state: newState,
          previousState,
        };

        // 触发状态变化回调
        this.onStateChangeCallbacks.forEach((cb) => cb(result));

        // 触发特定事件
        this.handleStateTransition(result, previousState, newState);
      }
    });

    // 更新最近的可交互NPC
    this.nearestInteractableNPC = nearestNPCId;
  }

  /**
   * 注册进入范围回调
   */
  public onEnterRange(callback: ProximityCallback): void {
    this.onEnterRangeCallbacks.push(callback);
  }

  /**
   * 注册离开范围回调
   */
  public onLeaveRange(callback: ProximityCallback): void {
    this.onLeaveRangeCallbacks.push(callback);
  }

  /**
   * 注册状态变化回调
   */
  public onStateChange(callback: ProximityCallback): void {
    this.onStateChangeCallbacks.push(callback);
  }

  /**
   * 移除所有回调
   */
  public removeAllCallbacks(): void {
    this.onEnterRangeCallbacks = [];
    this.onLeaveRangeCallbacks = [];
    this.onStateChangeCallbacks = [];
  }

  /**
   * 获取NPC当前状态
   */
  public getNPCState(npcId: string): NPCProximityState | null {
    const info = this.npcDistanceMap.get(npcId);
    return info ? info.currentState : null;
  }

  /**
   * 获取NPC是否配置为自动触发
   */
  public isNPCAutoTrigger(npcId: string): boolean {
    const info = this.npcDistanceMap.get(npcId);
    return info ? info.autoTrigger : false;
  }

  /**
   * 获取最近的可交互NPC ID
   */
  public getNearestInteractableNPC(): string | null {
    return this.nearestInteractableNPC;
  }

  /**
   * 获取默认的提示范围距离
   */
  public getHintRange(): number {
    return DEFAULT_INTERACTION_CONFIG.distance;
  }

  /**
   * 获取所有在范围内的NPC
   */
  public getNPCsInRange(): string[] {
    const result: string[] = [];
    this.npcDistanceMap.forEach((info, npcId) => {
      if (info.currentState === NPCProximityState.IN_RANGE) {
        result.push(npcId);
      }
    });
    return result;
  }

  /**
   * 清除所有NPC注册
   */
  public clear(): void {
    this.npcDistanceMap.clear();
    this.nearestInteractableNPC = null;
  }

  /**
   * 销毁
   */
  public dispose(): void {
    this.clear();
    this.removeAllCallbacks();
  }
  /**
   * 处理状态转换事件
   */
  private handleStateTransition(
    result: NPCProximityResult,
    previousState: NPCProximityState,
    newState: NPCProximityState,
  ): void {
    console.log(
      `📍 NPC状态变化: ${result.npcName} (${result.npcId}), ${previousState} -> ${newState}, 距离=${result.distance.toFixed(2)}m`,
    );

    // 进入范围
    if (previousState === NPCProximityState.OUT_OF_RANGE && newState === NPCProximityState.IN_RANGE) {
      console.log(`   -> 触发 onEnterRange`);
      this.onEnterRangeCallbacks.forEach((cb) => cb(result));
    }

    // 离开范围
    if (previousState === NPCProximityState.IN_RANGE && newState === NPCProximityState.OUT_OF_RANGE) {
      console.log(`   -> 触发 onLeaveRange`);
      this.onLeaveRangeCallbacks.forEach((cb) => cb(result));
    }
  }
}
