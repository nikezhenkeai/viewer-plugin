/**
 * @changelog
 * - v1.2.0 重构：形变验证仅保留 glTF 实际 morph target 权重，移除预设语义字段
 * - v1.1.0 新增：形变验证契约（表情预设/口型预设/通道权重）
 * - v1.0.0 初始实现：动画元数据契约
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
export type Gait = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'other';

export interface AnimMeta {
  name: string;
  authoredSpeedMps: number;
  minScale: number;
  maxScale: number;
  defaultScale: number;
  gait: Gait;
  loop: boolean;
}

export interface AnimMetaFile {
  source: string;
  version: '1.0.0';
  clips: AnimMeta[];
}

export interface MorphChannelWeight {
  channel: string;
  weight: number;
}

export interface MorphValidationState {
  channels: MorphChannelWeight[];
}
