import * as THREE from 'three';
import { ref, Ref } from 'vue';
import { RaycastManager } from './raycast-manager';
import { NPCProximityDetector } from './npc-proximity-detector';
import { NPCManager } from '../../npc-manager';
import { EventManager } from '../../event-manager';
import {
  NPCInteractionData,
  NPCInteractionConfig,
  DialogueOption,
  NPCInteractionJsonConfig,
  DialogueOptionConfig,
} from '../../../../../types';
import { NPCInteractionState, RaycastHitResult } from '../../types';
import { DEFAULT_INTERACTION_CONFIG } from '../../constant';

/**
 * 交互动作处理器类型
 */
export type InteractionActionHandler = (npcId: string, actionName: string) => void;

/**
 * NPC交互处理器
 * 管理NPC点击交互的完整流程
 */
export class NPCInteractionHandler {
  // 交互状态（响应式）
  public interactionState: Ref<NPCInteractionState> = ref({
    isInteracting: false,
    targetNPCId: null,
    previousMovementPattern: null,
    dialogData: null,
  });

  private raycastManager: RaycastManager;
  private npcManager: NPCManager;
  private eventManager: EventManager;
  private config: NPCInteractionConfig;

  // NPC交互配置缓存
  private npcInteractionConfigs: Map<string, NPCInteractionJsonConfig> = new Map();

  // 交互动作处理器
  private actionHandler?: InteractionActionHandler;

  // 距离检测管理器
  private proximityDetector: NPCProximityDetector;

  // 事件回调
  private onInteractionStart?: (data: NPCInteractionData) => void;
  private onInteractionEnd?: (npcId: string) => void;
  private onNPCHover?: (result: RaycastHitResult) => void;
  private onEnterHintRange?: (npcId: string, npcName: string) => void;
  private onLeaveHintRange?: (npcId: string) => void;

  // 玩家位置获取函数
  private getPlayerPosition?: () => THREE.Vector3 | null;

  // 点击处理绑定
  private boundHandleClick: (event: MouseEvent) => void;
  private boundHandleTouch: (event: TouchEvent) => void;

  // 自动触发防抖（防止频繁触发）
  private autoTriggerCooldown: Map<string, number> = new Map();
  private autoTriggerCooldownTime = 3000; // 3秒冷却

  constructor(
    camera: THREE.PerspectiveCamera,
    npcManager: NPCManager,
    eventManager: EventManager,
    domElement: HTMLElement,
    config: Partial<NPCInteractionConfig> = {},
  ) {
    this.npcManager = npcManager;
    this.eventManager = eventManager;
    this.config = { ...DEFAULT_INTERACTION_CONFIG, ...config };

    this.raycastManager = new RaycastManager(camera, npcManager, domElement);

    // 初始化距离检测管理器
    this.proximityDetector = new NPCProximityDetector();
    this.setupProximityCallbacks();

    // 绑定事件处理函数
    this.boundHandleClick = this.handleClick.bind(this);
    this.boundHandleTouch = this.handleTouch.bind(this);

    this.setupEventListeners();
  }

  /**
   * 设置距离检测回调
   */
  private setupProximityCallbacks(): void {
    // 进入范围 - 只显示交互提示，不自动触发对话
    this.proximityDetector.onEnterRange((result) => {
      console.log(`👀 进入交互范围: ${result.npcName} (${result.distance.toFixed(2)}m)`);
      if (this.onEnterHintRange) {
        this.onEnterHintRange(result.npcId, result.npcName);
      }
    });

    // 离开范围
    this.proximityDetector.onLeaveRange((result) => {
      console.log(`👋 离开交互范围: ${result.npcName}`);
      if (this.onLeaveHintRange) {
        this.onLeaveHintRange(result.npcId);
      }
    });
  }

  /**
   * 设置事件监听
   */
  private setupEventListeners(): void {
    this.eventManager.on('mousedown', this.boundHandleClick);
    this.eventManager.on('touchstart', this.boundHandleTouch);
  }

  /**
   * 设置玩家位置获取函数
   */
  public setPlayerPositionGetter(getter: () => THREE.Vector3 | null): void {
    this.getPlayerPosition = getter;
  }

  /**
   * 设置交互开始回调
   */
  public setOnInteractionStart(callback: (data: NPCInteractionData) => void): void {
    this.onInteractionStart = callback;
  }

  /**
   * 设置交互结束回调
   */
  public setOnInteractionEnd(callback: (npcId: string) => void): void {
    this.onInteractionEnd = callback;
  }

  /**
   * 设置进入提示范围回调
   */
  public setOnEnterHintRange(callback: (npcId: string, npcName: string) => void): void {
    this.onEnterHintRange = callback;
  }

  /**
   * 设置离开提示范围回调
   */
  public setOnLeaveHintRange(callback: (npcId: string) => void): void {
    this.onLeaveHintRange = callback;
  }

  /**
   * 获取提示范围距离
   */
  public getHintRange(): number {
    return this.proximityDetector.getHintRange();
  }

  /**
   * 设置NPC悬停回调
   */
  public setOnNPCHover(callback: (result: RaycastHitResult) => void): void {
    this.onNPCHover = callback;
  }

  /**
   * 处理鼠标点击
   */
  private handleClick(event: MouseEvent): void {
    // 如果正在交互中，忽略点击
    if (this.interactionState.value.isInteracting) {
      return;
    }

    const result = this.raycastManager.detectNPCClick(event);

    if (result.hit && result.npcId) {
      this.startInteraction(result.npcId, result);
    }
  }

  /**
   * 处理触摸
   */
  private handleTouch(event: TouchEvent): void {
    if (this.interactionState.value.isInteracting) {
      return;
    }

    if (event.touches.length > 0) {
      const result = this.raycastManager.detectNPCTouch(event.touches[0]);

      if (result.hit && result.npcId) {
        this.startInteraction(result.npcId, result);
      }
    }
  }

  /**
   * 设置交互动作处理器
   */
  public setActionHandler(handler: InteractionActionHandler): void {
    this.actionHandler = handler;
  }

  /**
   * 注册NPC交互配置
   */
  public registerNPCInteractionConfig(npcId: string, config: NPCInteractionJsonConfig): void {
    this.npcInteractionConfigs.set(npcId, config);

    // 同时注册到距离检测器
    const npcInstance = this.npcManager.getNPC(npcId);
    if (npcInstance) {
      const npcName = npcInstance.modelConfig?.name || npcId;
      this.proximityDetector.registerNPC(
        npcId,
        npcName,
        npcInstance.position,
        config.distance ?? this.config.distance,
        config.autoTrigger ?? this.config.autoTrigger,
      );
      console.log(`📝 注册NPC交互配置: ${npcId}, 类型: ${config.type}, 名称: ${npcName}`);
    } else {
      console.warn(`⚠️ 无法注册NPC交互配置: NPC ${npcId} 不存在`);
    }
  }

  /**
   * 批量注册NPC交互配置
   */
  public registerNPCInteractionConfigs(configs: Map<string, NPCInteractionJsonConfig>): void {
    configs.forEach((config, npcId) => {
      this.registerNPCInteractionConfig(npcId, config);
    });
    console.log(`📝 批量注册NPC交互配置: ${configs.size}个`);
  }

  /**
   * 获取NPC交互配置
   */
  public getNPCInteractionConfig(npcId: string): NPCInteractionJsonConfig | undefined {
    return this.npcInteractionConfigs.get(npcId);
  }

  /**
   * 开始与NPC交互
   */
  public startInteraction(npcId: string, hitResult?: RaycastHitResult): void {
    const npcInstance = this.npcManager.getNPC(npcId);
    if (!npcInstance) {
      console.warn(`⚠️ NPC不存在: ${npcId}`);
      return;
    }

    // 获取NPC交互配置
    const interactionConfig = this.npcInteractionConfigs.get(npcId);
    const maxDistance = interactionConfig?.distance ?? this.config.distance;

    // 检查交互距离
    if (maxDistance > 0 && this.getPlayerPosition) {
      const playerPos = this.getPlayerPosition();
      if (playerPos) {
        // 计算水平距离（忽略Y轴）
        const dx = playerPos.x - npcInstance.position.x;
        const dz = playerPos.z - npcInstance.position.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        if (distance > maxDistance) {
          console.log(`📏 NPC ${npcId} 距离太远: ${distance.toFixed(2)}m > ${maxDistance}m`);
          return;
        }
      }
    }

    // 保存当前移动模式
    const previousPattern = this.getCurrentMovementPattern(npcInstance.npc);

    // 暂停NPC移动
    if (this.config.pauseNPCOnInteraction) {
      npcInstance.npc.stopMovement();
    }

    // 让NPC面向玩家
    if (this.config.facePlayerOnInteraction && this.getPlayerPosition) {
      const playerPos = this.getPlayerPosition();
      if (playerPos) {
        npcInstance.npc.lookAt(playerPos);
      }
    }

    // 构建交互数据
    const interactionData = this.buildInteractionData(npcId, npcInstance, interactionConfig);

    // 更新交互状态
    this.interactionState.value = {
      isInteracting: true,
      targetNPCId: npcId,
      previousMovementPattern: previousPattern,
      dialogData: interactionData,
    };

    console.log(`🗣️ 开始与NPC交互: ${npcId}, 类型: ${interactionData.interactionType}`);

    // 触发回调
    if (this.onInteractionStart) {
      this.onInteractionStart(interactionData);
    }
  }

  /**
   * 构建交互数据
   */
  private buildInteractionData(npcId: string, npcInstance: any, config?: NPCInteractionJsonConfig): NPCInteractionData {
    const npcName = npcInstance.modelConfig?.name || npcId;

    if (!config) {
      // 无配置时使用默认对话
      return {
        npcId,
        npcName,
        interactionType: 'guide',
        dialogues: this.getDefaultDialogues(npcName),
      };
    }

    // 从配置构建交互数据
    return {
      npcId,
      npcName,
      interactionType: config.type,
      dialogues: this.convertDialogues(npcId, config.dialogues),
      availableQuests: config.quests,
      shopItems: config.shopItems,
      skills: config.skills,
      collectibles: config.collectibles,
      rewards: config.rewards,
    };
  }

  /**
   * 转换对话配置为运行时格式
   */
  private convertDialogues(npcId: string, dialogConfigs: DialogueOptionConfig[]): DialogueOption[] {
    const dialogueMap = new Map<string, DialogueOption>();

    // 第一遍：创建所有对话节点
    dialogConfigs.forEach((config) => {
      const dialogue: DialogueOption = {
        id: config.id,
        text: config.text,
        audio: config.audio, // 传递NPC对话的音频
        responses: [],
      };
      dialogueMap.set(config.id, dialogue);
    });

    // 第二遍：链接响应选项
    dialogConfigs.forEach((config) => {
      const dialogue = dialogueMap.get(config.id)!;
      if (config.responses) {
        dialogue.responses = config.responses.map((resp) => {
          // 检查响应是否指向另一个对话节点
          if (dialogueMap.has(resp.id)) {
            // 如果指向另一个对话节点，创建一个包装对象：
            // - text 显示选项文本（用于按钮显示）
            // - responses 包含被链接对话的完整内容（用于点击后显示）
            const linkedDialogue = dialogueMap.get(resp.id)!;
            const responseDialogue: DialogueOption = {
              id: resp.id,
              text: resp.text, // 选项按钮显示的文本
              audio: resp.audio, // 传递选项的音频
              // 将链接的对话节点作为唯一的 response，点击后显示它
              responses: [linkedDialogue],
            };

            // 处理动作
            if (resp.action) {
              const actionName = resp.action;
              responseDialogue.action = () => {
                if (this.actionHandler) {
                  this.actionHandler(npcId, actionName);
                }
              };
            }

            return responseDialogue;
          }

          // 不指向其他对话节点的响应（如 goodbye）
          const responseDialogue: DialogueOption = {
            id: resp.id,
            text: resp.text,
            audio: resp.audio, // 传递选项的音频
          };

          // 处理动作
          if (resp.action) {
            const actionName = resp.action;
            responseDialogue.action = () => {
              if (this.actionHandler) {
                this.actionHandler(npcId, actionName);
              }
              // 特殊处理：goodbye 动作结束交互
              if (resp.id === 'goodbye') {
                this.endInteraction();
              }
            };
          } else if (resp.id === 'goodbye') {
            // 默认 goodbye 结束交互
            responseDialogue.action = () => this.endInteraction();
          }

          return responseDialogue;
        });
      }
    });

    // 返回第一个对话作为入口
    return dialogConfigs.length > 0 ? [dialogueMap.get(dialogConfigs[0].id)!] : [];
  }

  /**
   * 结束交互
   */
  public endInteraction(): void {
    const state = this.interactionState.value;

    if (!state.isInteracting || !state.targetNPCId) {
      return;
    }

    const npcId = state.targetNPCId;

    console.log(`👋 结束与NPC交互: ${npcId}`);

    // 重置状态
    this.interactionState.value = {
      isInteracting: false,
      targetNPCId: null,
      previousMovementPattern: null,
      dialogData: null,
    };

    // 触发回调 - 由 NPCSystemManager 决定是否恢复NPC移动
    // 如果玩家还在提示范围内，不应恢复移动
    if (this.onInteractionEnd) {
      this.onInteractionEnd(npcId);
    }
  }

  /**
   * 获取NPC当前移动模式
   */
  private getCurrentMovementPattern(npc: any): 'idle' | 'wander' | 'patrol' | 'pathfinding' {
    // NPC类没有暴露movementPattern的getter，这里返回默认值
    // 实际实现中可能需要在NPC类中添加getter
    return 'wander';
  }

  /**
   * 获取默认对话选项
   */
  private getDefaultDialogues(npcName: string): DialogueOption[] {
    return [
      {
        id: 'greeting',
        text: `你好，我是${npcName}。有什么可以帮助你的吗？`,
        responses: [
          {
            id: 'ask_info',
            text: '你能告诉我一些关于这个地方的信息吗？',
            action: () => console.log('玩家询问信息'),
          },
          {
            id: 'goodbye',
            text: '没什么，再见。',
            action: () => this.endInteraction(),
          },
        ],
      },
    ];
  }

  /**
   * 检测鼠标悬停的NPC
   */
  public checkHover(screenX: number, screenY: number): RaycastHitResult {
    const result = this.raycastManager.detectNPCAtPosition(screenX, screenY);

    if (this.onNPCHover) {
      this.onNPCHover(result);
    }

    return result;
  }

  /**
   * 更新NPC缓存（当NPC列表变化时调用）
   */
  public updateNPCCache(): void {
    this.raycastManager.updateNPCCache();
  }

  /**
   * 使缓存失效
   */
  public invalidateCache(): void {
    this.raycastManager.invalidateCache();
  }

  /**
   * 获取当前是否正在交互
   */
  public isInteracting(): boolean {
    return this.interactionState.value.isInteracting;
  }

  /**
   * 获取当前交互的NPC ID
   */
  public getInteractingNPCId(): string | null {
    return this.interactionState.value.targetNPCId;
  }

  /**
   * 更新距离检测（在场景更新循环中调用）
   */
  public updateProximityDetection(playerPosition: THREE.Vector3): void {
    // 更新所有NPC的位置
    // getAllNPCs() 返回的是数组，需要使用 npcData.id 获取NPC ID
    this.npcManager.getAllNPCs().forEach((npcData) => {
      this.proximityDetector.updateNPCPosition(npcData.id, npcData.position);
    });

    // 执行距离检测，传入当前交互的NPC ID（如果有）
    const activeNpcId = this.interactionState.value.isInteracting ? this.interactionState.value.targetNPCId : null;
    this.proximityDetector.update(playerPosition, activeNpcId);
  }

  /**
   * 获取距离检测管理器
   */
  public getProximityDetector(): NPCProximityDetector {
    return this.proximityDetector;
  }

  /**
   * 获取NPC的当前距离状态
   */
  public getNPCProximityState(npcId: string): string | null {
    return this.proximityDetector.getNPCState(npcId);
  }

  /**
   * 获取所有在范围内的NPC
   */
  public getNPCsInRange(): string[] {
    return this.proximityDetector.getNPCsInRange();
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    this.eventManager.off('mousedown', this.boundHandleClick);
    this.eventManager.off('touchstart', this.boundHandleTouch);
    this.raycastManager.dispose();
    this.proximityDetector.dispose();
    this.autoTriggerCooldown.clear();
  }
}
