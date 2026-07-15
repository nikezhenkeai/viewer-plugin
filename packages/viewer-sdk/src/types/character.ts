import { Vector3D } from './gs';
import * as THREE from 'three';

export interface Transform {
  position?: Vector3D;
  rotation?: Vector3D;
  scale?: number;
}

/**
 * 角色半透明材质处理（用于透明头发等）
 */
export interface CharacterMaterialFlagsConfig {
  transparent?: boolean;
  alphaTest?: number;
  depthWrite?: boolean;
}

export interface CharacterMaterialRuleConfig extends CharacterMaterialFlagsConfig {
  /** 材质名（THREE.Material.name） */
  name: string;
}

export interface CharacterTransparentMaterialPolicy {
  /** 总开关；false 时不做透明材质处理 */
  enabled?: boolean;
  /** 默认策略：仅对原始 transparent=true 的材质生效 */
  defaults?: CharacterMaterialFlagsConfig;
  /** 指定材质名覆盖（在 defaults 之后应用） */
  materials?: CharacterMaterialRuleConfig[];
}

export interface CharacterModelInfo {
  id: string;
  name: string;
  modelFilePath: string;
  describe: string;
  imagePath: string;
  modelTexture?: any;
  transform?: Transform;
  anim?: ModelAnimationConfig;
  targetHeight?: number;
  animationSpeedScale?: number; // 动画播放速度比例，默认为1.0
  fileType?: 'glb' | 'fbx'; // 文件类型，用于 Blob URL 加载时识别格式
  transparentMaterialPolicy?: CharacterTransparentMaterialPolicy;
}
export interface AnimationConfig {
  name: string;
  fileName: string;
  loop?: THREE.AnimationActionLoopStyles;
  clampWhenFinished?: boolean;
}
export interface AnimationInfo {
  url: string;
  animationIdx: number;
}
export interface ModelAnimationConfig {
  /** 是否为内置动画（GLB/FBX文件内包含的动画）*/
  isBuiltIn?: boolean;
  isFromQuery?: boolean; // 是否从查询参数加载
  /** 动画播放速度比例，默认为1.0，值越大动画播放越快 */
  speedScale?: number;
  animations: {
    /** 内置动画时为动画名称，外置动画时为完整URL */
    Idle: AnimationInfo | string;
    Walking: AnimationInfo | string;
    Running: AnimationInfo | string;
    Falling: AnimationInfo | string;
    Jumping: AnimationInfo | string;
  };
}

export interface CharacterState {
  isGrounded: boolean;
  hasMovementInput: boolean;
  forwardInput: number;
  strafeInput: number;
  jumpPressed?: boolean;
  isJumping?: boolean;
}
