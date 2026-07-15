import { CharacterModelInfo } from '../../../../types';

/** 横屏默认 FOV */
export const DEFAULT_FOV_LANDSCAPE = 45;
/** 竖屏默认 FOV */
export const DEFAULT_FOV_PORTRAIT = 60;
const DEFAULT_MODEL_ANIM = {
  Idle: './models/character/anim/Idle.fbx',
  Walking: './models/character/anim/Walking.fbx',
  Running: './models/character/anim/Running.fbx',
  Falling: './models/character/anim/Falling.fbx',
  Jumping: './models/character/anim/Jumping.fbx',
};

/** 角色类型 */
export type CharacterType = 'humanoid' | 'non-humanoid' | 'dynamic';

/** 带类型的角色模型信息 */
export interface TypedCharacterModelInfo extends CharacterModelInfo {
  type?: CharacterType;
}

/** 人形角色列表 */
export const HUMANOID_MODELS: TypedCharacterModelInfo[] = [
  {
    id: 'ch03',
    name: '马歇尔',
    describe: '来自未来的探险家，热爱探索未知世界',
    modelFilePath: './models/character/model/Ch03_final.glb',
    imagePath: '/models/character/img/character_03.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: DEFAULT_MODEL_ANIM,
    },
  },
  {
    id: 'soldier',
    name: '瑞恩',
    describe: '退役特种兵，身经百战，忠诚可靠',
    modelFilePath: './models/character/model/Soldier.glb',
    imagePath: '/models/character/img/soldier.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 180, z: 0 },
    },
    anim: {
      isBuiltIn: true,
      animations: {
        Idle: 'Idle',
        Walking: 'Walk',
        Running: 'Run',
        Falling: 'Idle',
        Jumping: 'Idle',
      },
    },
  },
  {
    id: 'erika',
    name: '艾瑞卡',
    describe: '森林女猎手，精通弓箭，守护自然',
    modelFilePath: './models/character/model/Erika Archer.glb',
    imagePath: '/models/character/img/erika_archer.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: DEFAULT_MODEL_ANIM,
    },
  },
  {
    id: 'human_ani',
    name: '小明',
    describe: '普通的青年，平凡中追寻不平凡',
    modelFilePath: './models/character/model/Human_Ani_Model.glb',
    imagePath: '/models/character/img/human_ani.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: true,
      animations: {
        Idle: 'Idle',
        Walking: 'Walk',
        Running: 'Runing',
        Falling: 'Idle',
        Jumping: 'Idle',
      },
    },
  },
  {
    id: 'ybmq',
    name: '御坂美琴',
    describe: '你指尖跃动的电光，是我此生不灭的信仰，唯我超电磁炮永世长存！',
    modelFilePath: './models/character/model/YBMQ_Ani_Model.glb',
    imagePath: '/models/character/img/ybmq.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: true,
      animations: {
        Idle: 'Idle',
        Walking: 'Walk',
        Running: 'Runing',
        Falling: 'Idle',
        Jumping: 'Idle',
      },
    },
  },
  {
    id: 'kachujin',
    name: '卡丘金',
    describe: '东方武术大师，身怀绝技，行侠仗义',
    modelFilePath: './models/character/model/Kachujin G Rosales_small.glb',
    imagePath: '/models/character/img/kachujin.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: DEFAULT_MODEL_ANIM,
    },
  },
  {
    id: 'nightshade',
    name: '夜影',
    describe: '行走于阴影之中，神秘莫测',
    modelFilePath: './models/character/model/Nightshade J Friedrich.glb',
    imagePath: '/models/character/img/nightshade.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: DEFAULT_MODEL_ANIM,
    },
  },
  {
    id: 'peasant_girl',
    name: '小芳',
    describe: '淳朴善良的乡村少女，心怀对世界的好奇',
    modelFilePath: './models/character/model/Peasant Girl.glb',
    imagePath: '/models/character/img/peasant_girl.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: DEFAULT_MODEL_ANIM,
    },
  },
  {
    id: 'arissa',
    name: '艾莉莎',
    describe: '优雅的贵族少女，气质高贵，才华横溢',
    modelFilePath: './models/character/model/Arissa.fbx',
    imagePath: '/models/character/img/arissa.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: DEFAULT_MODEL_ANIM,
    },
  },
  {
    id: 'sparta',
    name: '雷欧',
    describe: '古希腊勇士，战场上所向披靡的传奇',
    modelFilePath: './models/castle_guard_01.fbx',
    imagePath: '/models/character/img/castle_guard_01.png',
    type: 'humanoid',
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: DEFAULT_MODEL_ANIM,
    },
  },
];

/** 非人形角色列表 */
export const NON_HUMANOID_MODELS: TypedCharacterModelInfo[] = [
  {
    id: 'burger',
    name: '汉堡包',
    describe: '美食王国的小精灵，带着美味四处旅行',
    modelFilePath: './models/character/model_burger/burger.glb',
    imagePath: '/models/character/img/burger.png',
    type: 'non-humanoid',
    targetHeight: 1.0,
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: false,
      animations: {
        Idle: './models/character/anim_burger/Burger_idle.glb',
        Walking: './models/character/anim_burger/Burger_walking.glb',
        Running: './models/character/anim_burger/Burger_walking.glb',
        Falling: './models/character/anim_burger/Burger_idle.glb',
        Jumping: './models/character/anim_burger/Burger_idle.glb',
      },
    },
  },
  {
    id: 'robot',
    name: '机器人',
    describe: '高科技AI机器人，拥有超强计算能力',
    modelFilePath: './models/character/model/robot.glb',
    imagePath: '/models/character/img/robot.png',
    type: 'non-humanoid',
    targetHeight: 3,
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: true,
      animations: {
        Idle: 'Idle',
        Walking: 'Walk',
        Running: 'Run',
        Falling: 'Idle',
        Jumping: 'Idle',
      },
    },
  },
  {
    id: 'snail',
    name: '蜗牛',
    describe: '慢悠悠的小蜗牛，享受生活的每一刻',
    modelFilePath: './models/character/model/Snail.glb',
    imagePath: '/models/character/img/snail.png',
    type: 'non-humanoid',
    targetHeight: 3,
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: true,
      animations: {
        Idle: 'Idle',
        Walking: 'Walk',
        Running: 'Run',
        Falling: 'Idle',
        Jumping: 'Idle',
      },
    },
  },
  {
    id: 'tiger',
    name: '老虎',
    describe: '丛林之王，威风凛凛，王者风范',
    modelFilePath: './models/character/model/Tiger.glb',
    imagePath: '/models/character/img/tiger.png',
    type: 'non-humanoid',
    targetHeight: 1.8,
    transform: {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: true,
      animations: {
        Idle: 'Idle',
        Walking: 'Walk',
        Running: 'Runing',
        Falling: 'Idle',
        Jumping: 'Idle',
      },
    },
  },
  {
    id: 'bird',
    name: '小鸟',
    describe: '自由翱翔的小精灵，向往蓝天白云',
    modelFilePath: './models/character/model/Bird.glb',
    imagePath: '/models/character/img/bird.png',
    type: 'non-humanoid',
    targetHeight: 2,
    transform: {
      position: { x: 0, y: 0.5, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    },
    anim: {
      isBuiltIn: true,
      animations: {
        Idle: 'Idle',
        Walking: 'Walk',
        Running: 'Run',
        Falling: 'Idle',
        Jumping: 'Idle',
      },
    },
  },
];

/** 本地模型配置（兼容旧代码） */
export const LocalModelConfig: {
  models: TypedCharacterModelInfo[];
  humanoidModels: TypedCharacterModelInfo[];
  nonHumanoidModels: TypedCharacterModelInfo[];
  default: string;
} = {
  models: [...HUMANOID_MODELS, ...NON_HUMANOID_MODELS],
  humanoidModels: HUMANOID_MODELS,
  nonHumanoidModels: NON_HUMANOID_MODELS,
  default: 'ch03',
};

// ============================================
// 角色高度和尺寸配置
// ============================================

/**
 * 目标角色高度（米）
 */
export const TARGET_CHARACTER_HEIGHT = 1.65;

// ============================================
// 悬崖检测配置
// ============================================

/**
 * 角色悬崖检测配置
 */
export const CLIFF_DETECTION_CONFIG = {
  /** 是否默认启用悬崖检测 */
  ENABLED: true,
  /** 前瞻检测距离（米），用于检测前方是否有悬崖 */
  CHECK_DISTANCE: 0.35,
  /** 允许的最大掉落高度（米），超过此高度视为悬崖 */
  MAX_FALL_DISTANCE: 3.0,
  /** 安全边距（米），用于左右偏移检测点 */
  SAFETY_MARGIN: 0.1,
  /** 射线起始高度（米），从角色脚底向上的偏移 */
  RAY_ORIGIN_HEIGHT: 0.5,
  /** 检测点数量 */
  CHECK_POINTS: 3,
  /** 默认行为模式：'block'=完全阻止, 'slide'=滑动绕行, 'slow'=减速通过 */
  DEFAULT_BEHAVIOR_MODE: 'slide' as const,
} as const;

/**
 * NPC 悬崖检测配置（参数稍大，补偿移动惯性）
 */
export const NPC_CLIFF_DETECTION_CONFIG = {
  /** 是否默认启用悬崖检测 */
  ENABLED: true,
  /** 前瞻检测距离（米），NPC 需要更大的距离来补偿移动惯性 */
  CHECK_DISTANCE: 1.0,
  /** 允许的最大掉落高度（米），超过此高度视为悬崖 */
  MAX_FALL_DISTANCE: 3.0,
  /** 安全边距（米），NPC 需要更大的安全边距 */
  SAFETY_MARGIN: 0.3,
  /** 射线起始高度（米），从角色脚底向上的偏移 */
  RAY_ORIGIN_HEIGHT: 0.5,
  /** 检测点数量 */
  CHECK_POINTS: 3,
  /** 默认行为模式：'block'=完全阻止, NPC 使用阻止模式更安全 */
  DEFAULT_BEHAVIOR_MODE: 'block' as const,
} as const;

/**
 * 预设的角色高度配置
 */
export const CHARACTER_HEIGHT_PRESETS = {
  CHILD: 1.2, // 儿童
  SHORT: 1.5, // 矮小
  AVERAGE: 1.65, // 平均身高（默认）
  TALL: 1.85, // 高
  VERY_TALL: 2.1, // 很高
} as const;

/**
 * 胶囊体半径比例常量（相对于角色高度）
 */
export const CAPSULE_RADIUS_RATIO = 0.21;

// ============================================
// 摄像头配置参数
// ============================================

/**
 * 摄像头参数基准值（基于1.65m标准角色）
 */
export const CAMERA_CONFIG = {
  // 基准高度
  BASE_HEIGHT: 1.65,

  // 摄像头高度
  BASE_CAMERA_HEIGHT: 1.0,

  // 摄像头距离
  BASE_CAMERA_DISTANCE: 4,
  BASE_FORWARD_DISTANCE: 5.0,
  BASE_BACKWARD_DISTANCE: 10.0,

  // 摄像头视线偏移（Y轴，基于角色高度按比例缩放）
  BASE_LOOK_AT_OFFSET_Y: 1.5,

  // 摄像头视线偏移（Z轴，默认0，无偏移，不随角色高度缩放）
  BASE_LOOK_AT_OFFSET_Z: 0,

  // 摄像头视线横向偏移（X轴，默认0，无偏移）
  BASE_LOOK_AT_OFFSET_X: 0,

  // 摄像头距离缩放因子
  // 用于非线性调整，让高个子角色的摄像头更远
  // 公式: distance = baseDistance * (height / baseHeight) ^ scaleFactor
  // scaleFactor > 1: 高个子角色摄像头距离增加更多
  // scaleFactor = 1: 线性缩放
  // scaleFactor < 1: 高个子角色摄像头距离增加较少
  DISTANCE_SCALE_FACTOR: 1.3,
} as const;

// ============================================
// 弹簧臂配置参数
// ============================================

/**
 * 弹簧臂默认配置
 */
export const SPRING_ARM_CONFIG = {
  /** 目标臂长（无碰撞时的理想距离） */
  TARGET_ARM_LENGTH: 5.0,
  /** 最小臂长 */
  MIN_ARM_LENGTH: 0.5,
  /** 碰撞探测半径（球形探测） */
  PROBE_RADIUS: 0.3,
  /** 是否启用碰撞检测 */
  ENABLE_COLLISION: true,
  /** 是否启用摄像机滞后（平滑跟随） */
  ENABLE_CAMERA_LAG: false,
  /** 摄像机滞后速度 */
  CAMERA_LAG_SPEED: 10.0,
  /** 是否启用摄像机旋转滞后 */
  ENABLE_CAMERA_ROTATION_LAG: false,
  /** 摄像机旋转滞后速度 */
  CAMERA_ROTATION_LAG_SPEED: 10.0,
  /** 碰撞恢复速度（从碰撞状态恢复到目标距离的速度） */
  COLLISION_RECOVERY_SPEED: 3.0,
  /** 碰撞收缩速度（检测到碰撞时收缩的速度） */
  COLLISION_SHRINK_SPEED: 15.0,
} as const;

// ============================================
// OrbitControls 配置参数
// ============================================

/**
 * OrbitControls 距离限制配置
 */
export const ORBIT_CONTROLS_CONFIG = {
  // 距离限制倍数
  MIN_DISTANCE_RATIO: 0.2, // 最小距离为基础距离的50%
  MAX_DISTANCE_RATIO: 2.0, // 最大距离为基础距离的200%

  // 最小绝对距离限制
  ABSOLUTE_MIN_DISTANCE: 0.5,

  // 极角限制
  MAX_POLAR_ANGLE: Math.PI / 2 + 0.8, // 约135度
} as const;

// ============================================
// 场景配置
// ============================================

// 初始化配置管理器
export const DEFAULT_SCENE_CONFIG =
  'https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/timi-activity/gs-viewer/models/showcase/proj_Slums/v3_collision/slums_2.json';
