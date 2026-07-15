import * as THREE from 'three';
import { ref, Ref } from 'vue';
import { NPCManager } from '../npc-manager';
import { EventManager } from '../event-manager';
import { NPCInteractionHandler } from './interaction/npc-interaction-handler';
import { DynamicObstacleManager } from './navigation/dynamic-obstacle-manager';
import { NavMesh } from './navigation/nav-mesh';
import { EnhancedPathFinding } from './navigation/enhanced-path-finding';
import {
  NPCInteractionData,
  NPCInteractionConfig,
  NPCInteractionJsonConfig,
  NPCMovementPattern,
} from '../../../../types';
import { ObstacleAvoidanceConfig, DEFAULT_AVOIDANCE_CONFIG } from '../types';

import { DEFAULT_INTERACTION_CONFIG } from '../constant';

/**
 * NPC系统配置
 */
export interface NPCSystemConfig {
  interaction: Partial<NPCInteractionConfig>;
  avoidance: Partial<ObstacleAvoidanceConfig>;
  enableNavMesh: boolean;
  enableDynamicAvoidance: boolean;
}

/**
 * 默认NPC系统配置
 */
export const DEFAULT_NPC_SYSTEM_CONFIG: NPCSystemConfig = {
  interaction: DEFAULT_INTERACTION_CONFIG,
  avoidance: DEFAULT_AVOIDANCE_CONFIG,
  enableNavMesh: false,
  enableDynamicAvoidance: true,
};

/**
 * NPC系统管理器
 * 整合交互系统、导航系统和动态避让
 */
export class NPCSystemManager {
  // 响应式状态
  public isInteracting: Ref<boolean> = ref(false);
  public currentInteractionData: Ref<NPCInteractionData | null> = ref(null);
  public showInteractionUI: Ref<boolean> = ref(false);
  public nearestNPCInRange: Ref<string | null> = ref(null);
  private npcManager: NPCManager;
  // private eventManager: EventManager;
  // private camera: THREE.PerspectiveCamera;
  // private domElement: HTMLElement;
  private config: NPCSystemConfig;

  // 子系统
  private interactionHandler: NPCInteractionHandler;
  private obstacleManager: DynamicObstacleManager;
  private navMesh: NavMesh;
  private enhancedPathFinding: EnhancedPathFinding;

  // 交互配置缓存
  private npcInteractionConfigs: Map<string, NPCInteractionJsonConfig> = new Map();
  private currentActiveHintNpcId: string | null = null; // 当前显示提示的NPC

  // 记录NPC进入提示范围前的移动模式
  private npcPreviousMovementPatterns: Map<string, NPCMovementPattern> = new Map();

  // 玩家位置获取
  private getPlayerPosition?: () => THREE.Vector3 | null;
  private getPlayerVelocity?: () => THREE.Vector3 | null;

  constructor(
    npcManager: NPCManager,
    eventManager: EventManager,
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    bounds: THREE.Box3,
    config: Partial<NPCSystemConfig> = {},
  ) {
    this.npcManager = npcManager;
    // this.eventManager = eventManager;
    // this.camera = camera;
    // this.domElement = domElement;
    this.config = { ...DEFAULT_NPC_SYSTEM_CONFIG, ...config };

    // 初始化交互处理器
    this.interactionHandler = new NPCInteractionHandler(
      camera,
      npcManager,
      eventManager,
      domElement,
      this.config.interaction,
    );

    // 初始化动态障碍物管理器
    this.obstacleManager = new DynamicObstacleManager(npcManager, this.config.avoidance);

    // 初始化NavMesh
    this.navMesh = new NavMesh(bounds);

    // 初始化增强寻路
    this.enhancedPathFinding = new EnhancedPathFinding(bounds);
    this.enhancedPathFinding.setObstacleManager(this.obstacleManager);

    if (this.config.enableNavMesh) {
      this.enhancedPathFinding.setNavMesh(this.navMesh);
    }

    this.enhancedPathFinding.enableDynamicAvoidance(this.config.enableDynamicAvoidance);

    // 设置交互回调
    this.setupInteractionCallbacks();

    console.log('🎮 NPC系统管理器初始化完成');
  }
  /**
   * 移除NPC交互配置
   */
  public removeInteractionHint(npcId: string): void {
    this.npcInteractionConfigs.delete(npcId);

    // 如果当前正在显示该NPC的提示，隐藏它
    if (this.currentActiveHintNpcId === npcId) {
      this.hideInteractionHint(npcId);
      this.currentActiveHintNpcId = null;
    }
  }

  /**
   * 设置玩家位置获取函数
   */
  public setPlayerPositionGetter(getter: () => THREE.Vector3 | null): void {
    this.getPlayerPosition = getter;
    this.interactionHandler.setPlayerPositionGetter(getter);
    this.obstacleManager.setPlayerPositionGetter(getter);
  }

  /**
   * 设置玩家速度获取函数
   */
  public setPlayerVelocityGetter(getter: () => THREE.Vector3 | null): void {
    this.getPlayerVelocity = getter;
    this.obstacleManager.setPlayerVelocityGetter(getter);
  }

  /**
   * 每帧更新
   */
  public update(_delta: number): void {
    // 更新动态障碍物
    this.obstacleManager.update();

    // 更新距离检测（如果有玩家位置）
    if (this.getPlayerPosition) {
      const playerPos = this.getPlayerPosition();
      if (playerPos) {
        this.interactionHandler.updateProximityDetection(playerPos);
      }
    }
  }

  /**
   * 结束当前交互
   */
  public endInteraction(): void {
    this.interactionHandler.endInteraction();
  }

  /**
   * 手动触发与指定NPC的交互
   */
  public interactWithNPC(npcId: string): void {
    this.interactionHandler.startInteraction(npcId);
  }

  /**
   * 获取增强寻路系统
   */
  public getEnhancedPathFinding(): EnhancedPathFinding {
    return this.enhancedPathFinding;
  }

  /**
   * 获取NavMesh
   */
  public getNavMesh(): NavMesh {
    return this.navMesh;
  }

  /**
   * 获取障碍物管理器
   */
  public getObstacleManager(): DynamicObstacleManager {
    return this.obstacleManager;
  }

  /**
   * 获取交互处理器
   */
  public getInteractionHandler(): NPCInteractionHandler {
    return this.interactionHandler;
  }

  /**
   * 启用/禁用NavMesh
   */
  public enableNavMesh(enabled: boolean): void {
    this.config.enableNavMesh = enabled;
    if (enabled) {
      this.enhancedPathFinding.setNavMesh(this.navMesh);
    }
    this.enhancedPathFinding.enableNavMesh(enabled);
  }

  /**
   * 启用/禁用动态避让
   */
  public enableDynamicAvoidance(enabled: boolean): void {
    this.config.enableDynamicAvoidance = enabled;
    this.enhancedPathFinding.enableDynamicAvoidance(enabled);
  }

  /**
   * 加载NavMesh数据
   */
  public loadNavMeshFromJSON(data: any): void {
    this.navMesh.loadFromJSON(data);
    this.enableNavMesh(true);
    console.log(`🗺️ NavMesh加载完成，${this.navMesh.getNodeCount()}个节点`);
  }

  /**
   * 为NPC计算带避让的移动方向
   */
  public getAdjustedMoveDirection(
    npcId: string,
    currentPosition: THREE.Vector3,
    targetPosition: THREE.Vector3,
    currentSpeed: number,
  ): { direction: THREE.Vector3; speed: number; hasAvoidance: boolean } {
    return this.enhancedPathFinding.getAdjustedMoveDirection(npcId, currentPosition, targetPosition, currentSpeed);
  }

  /**
   * 寻路
   */
  public findPath(start: THREE.Vector3, goal: THREE.Vector3): THREE.Vector3[] {
    return this.enhancedPathFinding.findPath(start, goal);
  }

  /**
   * 更新NPC缓存
   */
  public updateNPCCache(): void {
    this.interactionHandler.updateNPCCache();
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    // 清理交互配置
    this.npcInteractionConfigs.clear();
    this.npcPreviousMovementPatterns.clear();
    this.currentActiveHintNpcId = null;

    this.interactionHandler.dispose();
    this.obstacleManager.dispose();
    this.navMesh.dispose();
    this.enhancedPathFinding.dispose();
    console.log('🎮 NPC系统管理器已清理');
  }
  /**
   * 设置交互回调
   */
  private setupInteractionCallbacks(): void {
    this.interactionHandler.setOnInteractionStart((data: NPCInteractionData) => {
      console.log(`💬 交互开始: npcId=${data.npcId}, npcName=${data.npcName}`);
      this.isInteracting.value = true;
      this.currentInteractionData.value = data;
      this.showInteractionUI.value = true;

      // 隐藏所有交互提示
      this.hideAllInteractionHints();
    });

    this.interactionHandler.setOnInteractionEnd((npcId: string) => {
      this.isInteracting.value = false;
      this.currentInteractionData.value = null;
      this.showInteractionUI.value = false;
      console.log(`👋 与NPC ${npcId} 的交互已结束`);

      // 交互结束后，检查玩家是否还在提示范围内
      // 如果在范围内，重新显示交互提示，NPC保持停止状态
      if (this.getPlayerPosition) {
        const playerPos = this.getPlayerPosition();
        if (playerPos) {
          const npcInstance = this.npcManager.getNPC(npcId);
          if (npcInstance) {
            const npcPos = npcInstance.npc.getPosition();
            const distance = playerPos.distanceTo(npcPos);
            const hintRange = this.interactionHandler.getHintRange();

            if (distance <= hintRange) {
              // 玩家还在提示范围内，重新显示交互提示，NPC保持停止
              this.showInteractionHint(npcId);
              this.currentActiveHintNpcId = npcId;
              this.nearestNPCInRange.value = npcId;
              // 不恢复NPC移动
              return;
            }
          }
        }
      }

      // 玩家已离开范围，恢复NPC移动
      this.resumeNPCMovement(npcId);
    });

    // 设置进入提示范围回调 - 显示交互提示并停止NPC移动
    this.interactionHandler.setOnEnterHintRange((npcId: string, npcName: string) => {
      if (!this.isInteracting.value) {
        // 先隐藏之前的提示并恢复之前NPC的移动
        if (this.currentActiveHintNpcId && this.currentActiveHintNpcId !== npcId) {
          this.hideInteractionHint(this.currentActiveHintNpcId);
          this.resumeNPCMovement(this.currentActiveHintNpcId);
        }
        this.showInteractionHint(npcId);
        this.pauseNPCMovement(npcId);
        this.currentActiveHintNpcId = npcId;
        this.nearestNPCInRange.value = npcId;
      }
    });

    // 设置离开提示范围回调 - 隐藏交互提示并恢复NPC移动
    this.interactionHandler.setOnLeaveHintRange((npcId: string) => {
      console.log(`🚶 onLeaveHintRange 触发: npcId=${npcId}`);
      console.log(`   - isInteracting: ${this.isInteracting.value}`);
      console.log(`   - currentInteractionData.npcId: ${this.currentInteractionData.value?.npcId}`);

      this.hideInteractionHint(npcId);
      this.resumeNPCMovement(npcId);
      if (this.currentActiveHintNpcId === npcId) {
        this.currentActiveHintNpcId = null;
      }
      if (this.nearestNPCInRange.value === npcId) {
        this.nearestNPCInRange.value = null;
      }

      // 如果正在与该NPC对话，离开范围时自动关闭对话框
      if (this.isInteracting.value && this.currentInteractionData.value?.npcId === npcId) {
        console.log(`👋 玩家离开NPC ${npcId} 的交互范围，自动关闭对话框`);
        this.endInteraction();
      } else {
        console.log(
          `   - 未关闭对话框原因: isInteracting=${this.isInteracting.value}, npcId匹配=${this.currentInteractionData.value?.npcId === npcId}`,
        );
      }
    });
  }

  /**
   * 显示NPC交互提示（使用名称标签组件）
   */
  private showInteractionHint(npcId: string): void {
    const npcInstance = this.npcManager.getNPC(npcId);
    if (!npcInstance) return;

    const nameTag = npcInstance.npc.getNameTag();
    if (!nameTag) return;

    const config = this.npcInteractionConfigs.get(npcId);
    const hintText = config?.hintText || this.getDefaultHintText(config?.type || 'guide');
    const backgroundColor = this.getHintBackgroundColor(config?.type || 'guide');

    // 设置点击回调 - 点击按钮时开始交互
    nameTag.setOnHintClick(() => {
      console.log(`🖱️ 点击交互按钮: ${npcId}`);
      this.interactionHandler.startInteraction(npcId);
    });

    nameTag.showInteractionHint(hintText, backgroundColor);
  }

  /**
   * 隐藏NPC交互提示
   */
  private hideInteractionHint(npcId: string): void {
    const npcInstance = this.npcManager.getNPC(npcId);
    if (!npcInstance) return;

    const nameTag = npcInstance.npc.getNameTag();
    if (nameTag) {
      nameTag.hideInteractionHint();
    }
  }

  /**
   * 暂停NPC移动（进入提示范围时）
   */
  private pauseNPCMovement(npcId: string): void {
    const npcInstance = this.npcManager.getNPC(npcId);
    if (!npcInstance) return;

    // 保存当前移动模式
    const currentPattern = npcInstance.npc.getMovementPattern?.() || NPCMovementPattern.WANDER;
    this.npcPreviousMovementPatterns.set(npcId, currentPattern);

    // 停止移动
    npcInstance.npc.stopMovement();

    // 停止后自动转向玩家
    if (this.getPlayerPosition) {
      const playerPos = this.getPlayerPosition();
      if (playerPos) {
        npcInstance.npc.lookAt(playerPos);
      }
    }

    console.log(`⏸️ NPC ${npcId} 进入交互范围，暂停移动并转向玩家`);
  }

  /**
   * 恢复NPC移动（离开提示范围时）
   */
  private resumeNPCMovement(npcId: string): void {
    const npcInstance = this.npcManager.getNPC(npcId);
    if (!npcInstance) return;

    // 获取之前保存的移动模式
    const previousPattern = this.npcPreviousMovementPatterns.get(npcId);
    this.npcPreviousMovementPatterns.delete(npcId);

    // 恢复移动
    if (previousPattern) {
      npcInstance.npc.setMovementPattern(previousPattern);
    } else {
      npcInstance.npc.resumeMovement();
    }
    console.log(`▶️ NPC ${npcId} 离开交互范围，恢复移动`);
  }

  /**
   * 隐藏所有交互提示
   */
  private hideAllInteractionHints(): void {
    this.npcManager.getAllNPCs().forEach((npcData) => {
      const nameTag = npcData.npc.getNameTag();
      if (nameTag) {
        nameTag.hideInteractionHint();
      }
    });
    this.currentActiveHintNpcId = null;
  }

  /**
   * 为NPC注册交互配置
   */
  public createInteractionHint(npcId: string, config: NPCInteractionJsonConfig): void {
    const npcInstance = this.npcManager.getNPC(npcId);
    if (!npcInstance) {
      console.warn(`⚠️ 无法为NPC ${npcId} 注册交互配置：NPC不存在`);
      return;
    }

    // 保存配置
    this.npcInteractionConfigs.set(npcId, config);

    const npcName = npcInstance.modelConfig?.name || npcId;
    console.log(`💬 为NPC ${npcName} 注册交互配置`);
  }

  /**
   * 获取默认提示文本
   */
  private getDefaultHintText(type: string): string {
    const texts: Record<string, string> = {
      guide: '💬 对话',
      shop: '🛒 商店',
      quest: '📜 任务',
      trainer: '⚔️ 训练',
      collector: '🎁 收集',
    };
    return texts[type] || '💬 对话';
  }

  /**
   * 获取提示背景颜色 - 使用渐变色
   */
  private getHintBackgroundColor(type: string): string {
    const colors: Record<string, string> = {
      guide: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', // 紫蓝渐变 - 对话
      shop: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)', // 粉红渐变 - 商店
      quest: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)', // 青蓝渐变 - 任务
      trainer: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)', // 橙红渐变 - 训练
      collector: 'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)', // 绿青渐变 - 收集
    };
    return colors[type] || colors.guide;
  }
}
