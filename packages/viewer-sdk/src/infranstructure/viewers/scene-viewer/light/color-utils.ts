/**
 * @changelog
 * | 版本   | 变更说明                                                                                       | 关联                                                                       |
 * | v1.0.0 | 业务实现：parseColor / parseColorValue 工具函数 — 统一 Light 4 子模块颜色解析逻辑（避免内联重复） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.4 (复用旧 sceneManager parseColor 逻辑) |
 * /@changelog
 *
 * @author fancylin
 */

import type { ColorValue } from '../../../../types/gs';

/**
 * 解析颜色值（带默认值兜底）
 *
 * 支持格式：
 * - `number`：直接返回（如 `0xffffff`）
 * - `'#xxxxxx'`：去 # 后 hex 解析
 * - `'0xxxxxxx'`：as-is hex 解析
 * - 其他：返回 `defaultColor`
 *
 * 设计来源：原 `scene-manager.ts:parseColor`（v3.0.0），抽取为 light/ 共用工具。
 *
 * @param color 颜色输入（可选）
 * @param defaultColor 兜底颜色（必填）
 * @returns 十六进制 number 形式的颜色
 */
export function parseColor(color: ColorValue | undefined, defaultColor: number): number {
  if (color === undefined) return defaultColor;
  if (typeof color === 'number') return color;
  if (typeof color === 'string') {
    if (color.startsWith('#')) {
      const parsed = parseInt(color.slice(1), 16);
      return Number.isNaN(parsed) ? defaultColor : parsed;
    }
    if (color.startsWith('0x')) {
      const parsed = parseInt(color, 16);
      return Number.isNaN(parsed) ? defaultColor : parsed;
    }
  }
  return defaultColor;
}

/**
 * 解析颜色值（无默认值，未定义则返回 undefined）
 *
 * 用于 setParams(partial) 类场景，保留「未传 = 不修改」的语义区分。
 *
 * @param color 颜色输入
 * @returns 十六进制 number 或 undefined（未定义/解析失败）
 */
export function parseColorValue(color: ColorValue | undefined): number | undefined {
  if (color === undefined) return undefined;
  if (typeof color === 'number') return color;
  if (typeof color === 'string') {
    const hex = color.startsWith('#') ? color.slice(1) : color;
    const parsed = parseInt(hex, 16);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  return undefined;
}
