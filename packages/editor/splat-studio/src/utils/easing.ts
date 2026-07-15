/**
 * @changelog
 * | 版本   | 变更说明                                               | 关联                           |
 * | v1.0.0 | 从 useOrthoCamera / Viewport 提取共享缓动函数          | REQ: DRY 重构                  |
 * /@changelog
 *
 * @author v_djlzhou
 */

/**
 * 三次缓入缓出（Cubic ease-in-out）。
 * t ∈ [0, 1]，输出 ∈ [0, 1]。
 */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}
