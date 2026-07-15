import { NPCInteractionConfig } from '../../../../types';

// ============================================
// NPC 速度配置
// ============================================

/**
 * NPC 移动速度配置（米/秒）
 */
export const NPC_VELOCITY_CONFIG = {
  /** NPC 走路速度 */
  WALK: 2.0,
  /** NPC 跑步速度 */
  RUN: 4.0,
} as const;

// ============================================
// NPC 距离裁剪配置
// ============================================

/**
 * NPC 距离裁剪配置
 * 当NPC与玩家角色距离超过阈值时，停止移动并隐藏，节省性能
 */
export const NPC_CULLING_CONFIG = {
  /** 激活距离（米），NPC与玩家距离小于此值时激活 */
  ACTIVATE_DISTANCE: 30,
  /** 停用距离（米），NPC与玩家距离大于此值时停用（设置比激活距离稍大，避免频繁切换） */
  DEACTIVATE_DISTANCE: 35,
  /** 检测间隔（秒），不需要每帧都检测距离 */
  CHECK_INTERVAL: 0.5,
} as const;

// ============================================
// NPC 交互配置
// ============================================

/**
 * NPC 交互默认配置
 */
export const NPC_INTERACTION_CONFIG = {
  /** 默认交互距离（米） */
  DEFAULT_DISTANCE: 2,
  /** 默认提示文本 */
  DEFAULT_HINT_TEXT: '按 E 对话',
  /** 是否默认显示交互提示 */
  DEFAULT_SHOW_HINT: true,
  /** 是否默认自动触发对话 */
  DEFAULT_AUTO_TRIGGER: true,
  /** 交互时是否默认暂停NPC */
  DEFAULT_PAUSE_ON_INTERACTION: true,
  /** 交互时NPC是否默认面向玩家 */
  DEFAULT_FACE_PLAYER: true,
} as const;

/**
 * 默认交互配置
 */
export const DEFAULT_INTERACTION_CONFIG: NPCInteractionConfig = {
  facePlayerOnInteraction: true,
  pauseNPCOnInteraction: true,
  distance: NPC_INTERACTION_CONFIG.DEFAULT_DISTANCE,
  autoTrigger: NPC_INTERACTION_CONFIG.DEFAULT_AUTO_TRIGGER,
  hintText: NPC_INTERACTION_CONFIG.DEFAULT_HINT_TEXT,
};
