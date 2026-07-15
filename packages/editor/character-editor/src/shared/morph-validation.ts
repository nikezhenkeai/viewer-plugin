/**
 * @changelog
 * - v1.2.0 重构：形变默认值不再内置标准通道，仅跟随导入模型的 morph target 列表
 * - v1.1.0 增强：支持按导入模型动态通道构建/归一化形变验证
 * - v1.0.0 新增：形变验证默认通道与归一化工具
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
import type { MorphValidationState } from '../types/anim-meta';

function normalizeChannelList(channels?: readonly string[]): string[] {
  return Array.from(new Set((channels ?? []).filter(Boolean)));
}

export function createDefaultMorphValidation(channels?: readonly string[]): MorphValidationState {
  const normalizedChannels = normalizeChannelList(channels);
  return {
    channels: normalizedChannels.map((channel) => ({ channel, weight: 0 })),
  };
}

export function normalizeMorphValidation(
  validation?: MorphValidationState,
  channels?: readonly string[],
): MorphValidationState {
  const normalizedChannels = normalizeChannelList(channels ?? validation?.channels.map((item) => item.channel));
  if (!validation) {
    return createDefaultMorphValidation(normalizedChannels);
  }

  const existed = new Map(validation.channels.map((item) => [item.channel, item.weight]));
  return {
    channels: normalizedChannels.map((channel) => ({
      channel,
      weight: Math.min(1, Math.max(0, existed.get(channel) ?? 0)),
    })),
  };
}

export function cloneMorphValidation(validation?: MorphValidationState, channels?: readonly string[]): MorphValidationState {
  const normalized = normalizeMorphValidation(validation, channels);
  return {
    channels: normalized.channels.map((item) => ({ ...item })),
  };
}
