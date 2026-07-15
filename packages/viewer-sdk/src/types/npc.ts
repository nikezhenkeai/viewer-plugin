/**
 * NPC 相关类型定义（公共 API）
 */

import { Vector3D } from './gs';

// ============================================
// NPC 移动模式枚举
// ============================================

/**
 * NPC 移动模式枚举
 */
export enum NPCMovementPattern {
  /** 静止不动 */
  IDLE = 'idle',
  /** 漫游模式：在出生点附近随机移动 */
  WANDER = 'wander',
  /** 巡逻模式：沿预设路径点循环移动 */
  PATROL = 'patrol',
  /** 寻路模式：使用 A* 寻路到目标位置 */
  PATHFINDING = 'pathfinding',
}

/**
 * NPC任务状态枚举
 */
export enum NPCQuestStatus {
  /** 可接取 */
  AVAILABLE = 'available',
  /** 进行中 */
  ACTIVE = 'active',
  /** 已完成 */
  COMPLETED = 'completed',
}

// ============================================
// NPC 配置接口
// ============================================

/**
 * NPC配置接口
 */
export interface NPCsConfig {
  /** 是否启用NPC */
  enabled: boolean;
  /** NPC配置文件路径 */
  configFile?: string;
  /** NPC模型定义列表（用于定义可用的NPC模型） */
  models?: NPCModelDefinition[];
  /** 内联NPC列表配置 */
  list?: NPCSpawnConfig[];
}

/**
 * NPC 类型枚举
 */
export enum NPCType {
  /** 传统 3D 模型（GLB/FBX） */
  MODEL = 'model',
  /** 4DGS 动态人物（Gracia 4DGS） */
  GRACIA_4DGS = 'gracia-4dgs',
}

/**
 * 4DGS 初始变换配置（来自 metadata.initialSpawn）
 */
export interface NPC4DGSInitialTransform {
  /** 旋转（四元数） */
  rotation?: { x: number; y: number; z: number; w: number };
  /** 位移 */
  translation?: { x: number; y: number; z: number };
  /** 缩放 */
  scale?: { x: number; y: number; z: number };
}

/**
 * 4DGS NPC 数据源配置
 */
export interface NPC4DGSSourceConfig {
  /** 数据源 ID */
  id: string;
  /** 显示标签 */
  label?: string;
  /** 数据源 URL */
  url: string;
  /** 访问令牌 */
  token?: string;
  /** 音频 URL */
  audio?: string;
  /** 初始变换（来自 metadata.initialSpawn） */
  initialTransform?: NPC4DGSInitialTransform | null;
}

/**
 * 4DGS NPC 碰撞体配置（可选；未配置时走代码默认值）
 *
 * @changelog
 * | 版本   | 变更说明                                       | 关联                       |
 * | v1.0.0 | 新增 collider 字段，支持 json 覆盖碰撞体几何参数 | REQ: 4DGS 碰撞体可配置化    |
 * /@changelog
 */
export interface NPC4DGSColliderConfig {
  /** 相对碰撞体默认位置的额外偏移（世界坐标系，单位 m）。 */
  offset?: { x?: number; y?: number; z?: number };
  /** 圆柱半径（m），未配置时使用代码默认 0.5 */
  radius?: number;
  /** 圆柱高度相对 targetHeight 的缩放倍数，未配置时为 1.0（即等于 targetHeight） */
  heightScale?: number;
}

/**
 * 4DGS NPC 配置
 */
export interface NPC4DGSConfig {
  /** 数据源配置（与 useDemoApi 二选一） */
  source?: NPC4DGSSourceConfig;
  /** 是否使用 Demo API 获取数据源 */
  useDemoApi?: boolean;
  /** 使用 Demo API 时指定的数据源 ID（可选，不指定则使用第一个） */
  demoSourceId?: string | null;
  /** Splat 缩放（默认 1.0） */
  splatScale?: number;
  /** 是否启用 Mesh 模式 */
  enableMesh?: boolean;
  /** 是否自动播放 */
  autoPlay?: boolean;
  /** 是否循环播放 */
  loop?: boolean;
  /** 环境光照配置 */
  envLighting?: {
    sh: number[];
    lightDir: { x: number; y: number; z: number };
    scale?: number;
    ambientBoost?: number;
  };
  /** 碰撞体配置（可选，未配置时使用代码默认值：半径 0.5，高度=targetHeight，X 偏移 -0.3） */
  collider?: NPC4DGSColliderConfig;
}

/**
 * NPC模型定义（定义一个NPC类型）
 */
export interface NPCModelDefinition {
  /** 模型唯一标识 */
  id: string;
  /** 模型名称 */
  name: string;
  /** 模型描述 */
  describe?: string;
  /** NPC 类型（默认 'model'） */
  type?: `${NPCType}`;
  /** 模型文件路径（支持 .glb, .fbx，仅 type='model' 时有效） */
  modelFilePath?: string;
  /** 4DGS 配置（仅 type='gracia-4dgs' 时有效） */
  gracia4dgs?: NPC4DGSConfig;
  /** 模型预览图路径 */
  imagePath?: string;
  /** 目标高度（米），用于自动缩放 */
  targetHeight?: number;
  /** 模型变换配置 */
  transform?: {
    position?: Vector3D;
    rotation?: Vector3D;
    scale?: number;
  };
  /** 动画配置（仅 type='model' 时有效） */
  anim?: NPCAnimationConfig;
}

/**
 * NPC动画配置
 */
export interface NPCAnimationConfig {
  /** 是否为内置动画（GLB/FBX文件内包含的动画）*/
  isBuiltIn?: boolean;
  /** 动画映射 */
  animations: {
    /** 待机动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Idle?: NPCAnimationInfo | string;
    /** 行走动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Walking?: NPCAnimationInfo | string;
    /** 奔跑动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Running?: NPCAnimationInfo | string;
    /** 下落动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Falling?: NPCAnimationInfo | string;
    /** 跳跃动画 - 内置动画时为动画名称，外置动画时为完整URL */
    Jumping?: NPCAnimationInfo | string;
    /** 自定义动画 */
    [key: string]: NPCAnimationInfo | string | undefined;
  };
}

/**
 * NPC动画信息
 */
export interface NPCAnimationInfo {
  /** 动画文件URL（如果是外部动画文件） */
  url?: string;
  /** 动画在文件中的索引（用于GLB内置动画） */
  animationIdx?: number;
  /** 动画名称（用于GLB内置动画，按名称查找） */
  animationName?: string;
}

/**
 * 单个NPC生成配置
 */
export interface NPCSpawnConfig {
  /** NPC唯一标识（可选，不指定则自动生成） */
  id?: string;
  /** NPC 类型（默认 'model'，可覆盖模型定义中的类型） */
  type?: `${NPCType}`;
  /** 引用的模型定义ID（对应NPCModelDefinition.id或内置模型ID） */
  modelId?: string;
  /** 内联模型定义（如果不使用modelId引用，可以直接定义模型） */
  model?: NPCModelDefinition;
  /** 4DGS 内联配置（如果不使用modelId引用，可以直接定义4DGS配置） */
  gracia4dgs?: NPC4DGSConfig;
  /** 生成位置 */
  position: Vector3D;
  /** 生成旋转（可选，角度制） */
  rotation?: Vector3D;
  /** 自定义缩放（可选，覆盖模型定义中的缩放） */
  scale?: number;
  /** 目标高度（米，可选，覆盖模型定义中的高度） */
  targetHeight?: number;
  /** 移动模式（仅对传统模型有效） */
  movementPattern?: NPCMovementPattern;
  /** 巡逻路径点（当movementPattern为patrol时使用） */
  patrolPoints?: Vector3D[];
  /** 漫游范围半径（当movementPattern为wander时使用） */
  wanderRadius?: number;
  /** 漫游速度倍数（默认0.5） */
  wanderSpeed?: number;
  /** NPC交互配置 */
  interaction?: NPCInteractionJsonConfig;
}

// ============================================
// NPC 交互相关接口
// ============================================

/**
 * NPC交互类型
 */
export type NPCInteractionType = 'guide' | 'shop' | 'quest' | 'trainer' | 'collector';

/**
 * NPC交互数据接口
 */
export interface NPCInteractionData {
  npcId: string;
  npcName: string;
  interactionType: NPCInteractionType;
  dialogues: DialogueOption[];
  availableQuests?: Quest[];
  shopItems?: ShopItem[];
  skills?: TrainerSkill[];
  collectibles?: CollectibleItem[];
  rewards?: CollectorReward[];
}

/**
 * 对话选项接口（配置文件格式）
 */
export interface DialogueOptionConfig {
  id: string;
  text: string;
  /** 对话音频文件路径 */
  audio?: string;
  responses?: DialogueResponseConfig[];
}

/**
 * 对话响应配置
 */
export interface DialogueResponseConfig {
  id: string;
  text: string;
  /** 选项音频文件路径 */
  audio?: string;
  action?: string; // 动作标识符，如 'openShop', 'acceptQuest' 等
}

/**
 * 对话选项接口（运行时格式）
 */
export interface DialogueOption {
  id: string;
  text: string;
  /** 音频文件路径 */
  audio?: string;
  responses?: DialogueOption[];
  action?: () => void;
}

/**
 * 商店物品接口
 */
export interface ShopItem {
  id: string;
  name: string;
  price: number;
  description: string;
  quantity?: number;
}

/**
 * 训练师技能接口
 */
export interface TrainerSkill {
  id: string;
  name: string;
  description: string;
  cost: number;
  requirement?: {
    level?: number;
    skill?: string;
  };
}

/**
 * 收集物品接口
 */
export interface CollectibleItem {
  id: string;
  name: string;
  rewardPoints: number;
}

/**
 * 收集者奖励接口
 */
export interface CollectorReward {
  id: string;
  name: string;
  pointsCost: number;
  description: string;
}

/**
 * 任务目标接口
 */
export interface QuestObjective {
  id: string;
  text: string;
  completed: boolean;
}

/**
 * 任务奖励接口
 */
export interface QuestRewards {
  gold?: number;
  exp?: number;
  items?: string[];
}

/**
 * 任务接口
 */
export interface Quest {
  id: string;
  title: string;
  description: string;
  status: 'available' | 'active' | 'completed';
  objectives?: QuestObjective[];
  rewards?: QuestRewards;
}

/**
 * NPC交互配置（JSON配置文件格式）
 */
export interface NPCInteractionJsonConfig {
  type: NPCInteractionType;
  /** 交互距离（玩家进入此范围时显示交互提示并可交互） */
  distance?: number;
  /** 是否自动触发对话（进入交互范围后自动开始对话） */
  autoTrigger?: boolean;
  /** 交互提示文本 */
  hintText?: string;
  dialogues: DialogueOptionConfig[];
  quests?: Quest[];
  shopItems?: ShopItem[];
  skills?: TrainerSkill[];
  collectibles?: CollectibleItem[];
  rewards?: CollectorReward[];
}

/**
 * NPC交互配置（简化格式）
 */
export interface NPCInteractionConfig {
  /** 交互触发距离 */
  distance: number;
  /** 交互类型 */
  type?: NPCInteractionType;
  autoTrigger: boolean;
  /** 交互提示文本 */
  hintText?: string;
  /** 对话配置 */
  dialogues?: NPCDialogueConfig[];
  pauseNPCOnInteraction?: boolean;
  facePlayerOnInteraction?: boolean;
}

/**
 * NPC对话配置
 */
export interface NPCDialogueConfig {
  id: string;
  text: string;
  responses?: NPCDialogueResponse[];
}

/**
 * NPC对话响应选项
 */
export interface NPCDialogueResponse {
  id: string;
  text: string;
  action?: string;
}

/**
 * 交互提示配置
 */
export interface NPCInteractionHintConfig {
  /** 提示文本 */
  text: string;
  /** 字体大小 */
  fontSize?: string;
  /** 文字颜色 */
  color?: string;
  /** 背景颜色 */
  backgroundColor?: string;
  /** Y轴偏移量 */
  offsetY?: number;
  /** 是否显示图标 */
  showIcon?: boolean;
  /** 图标内容 */
  icon?: string;
}

/**
 * NPC任务配置
 */
export interface NPCQuestConfig {
  id: string;
  title: string;
  description: string;
  status?: `${NPCQuestStatus}`;
  objectives?: { id: string; text: string; completed: boolean }[];
  rewards?: { gold?: number; exp?: number; items?: string[] };
}

/**
 * NPC商店物品
 */
export interface NPCShopItem {
  id: string;
  name: string;
  price: number;
  description: string;
  quantity?: number;
}

/**
 * NPC技能配置
 */
export interface NPCSkillConfig {
  id: string;
  name: string;
  description: string;
  cost: number;
  requirement?: { level?: number; skill?: string };
}

/**
 * NPC收集物品
 */
export interface NPCCollectibleItem {
  id: string;
  name: string;
  rewardPoints: number;
}

/**
 * NPC奖励配置
 */
export interface NPCRewardConfig {
  id: string;
  name: string;
  pointsCost: number;
  description: string;
}
