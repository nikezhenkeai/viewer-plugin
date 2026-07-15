/**
 * axis-arrow-cursor — scale 锁轴拖拽时的"双向箭头" cursor 生成器
 *
 * <!-- @changelog -->
 * | 版本   | 变更说明                                                                                  | 关联                                                                  |
 * | v1.0.0 | 初始实现：生成沿任意角度旋转的双向箭头 SVG dataURL，5° 量化 + Map LRU 缓存；给 useModalAxisDrag 的 scale 锁轴 hover/drag 视觉反馈使用 | REQ: 20260506-splat-studio-modal-axis-drag v1.2.0 UI 反馈 |
 * <!-- /@changelog -->
 *
 * 用法：
 * ```ts
 * const cursor = getAxisArrowCursor(angleDeg)  // 返回 "url(data:image/svg+xml;...) 16 16, auto"
 * domElement.style.cursor = cursor
 * ```
 *
 * 设计：
 * - 32×32 viewBox，热点 (16,16) 居中
 * - 主线 1.5px 白 + 3px 黑描边（双层保证亮暗背景都看清）
 * - 两端三角箭头（left 指向 5,16；right 指向 27,16）
 * - 整体围 (16,16) 旋转 angleDeg
 * - 5° 量化（72 档），Map 缓存 dataURL 避免重复拼串
 *
 * @author v_djlzhou
 */

const QUANTUM_DEG = 5
const cache = new Map<number, string>()

/**
 * 生成指定角度下的箭头 cursor CSS 值。
 *
 * @param angleDeg 箭头方向（度）。`atan2(dy, dx)` 的输出（-180..180）或 0..360 均可，内部会量化。
 * @returns `url(data:image/svg+xml;utf8,...) 16 16, auto` 形式的完整 cursor 字符串
 */
export function getAxisArrowCursor(angleDeg: number): string {
  // 量化到 5° 一档，归一化到 [0, 360)
  let quantized = Math.round(angleDeg / QUANTUM_DEG) * QUANTUM_DEG
  quantized = ((quantized % 360) + 360) % 360

  const cached = cache.get(quantized)
  if (cached !== undefined) return cached

  const value = buildCursor(quantized)
  cache.set(quantized, value)
  return value
}

/**
 * 返回量化后的角度（0..355，5° 一档）。
 * useModalAxisDrag 用它做"角度没跨档就跳过 setCursor"的早退判定。
 */
export function quantizeAngleDeg(angleDeg: number): number {
  let q = Math.round(angleDeg / QUANTUM_DEG) * QUANTUM_DEG
  q = ((q % 360) + 360) % 360
  return q
}

function buildCursor(angleDeg: number): string {
  // 主线端点 & 箭头三角（pre-rotate 坐标系，后用 <g transform="rotate()"> 统一旋转）
  //
  // 线：(5,16) → (27,16)
  // 左三角：顶点 (5,16)，底边 (10,12) / (10,20)
  // 右三角：顶点 (27,16)，底边 (22,12) / (22,20)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">` +
    `<g transform="rotate(${angleDeg} 16 16)">` +
    // 黑色描边底层（线 + 两个三角一体 path，outline 效果）
    `<path d="M5 16 L27 16 M5 16 L10 12 L10 20 Z M27 16 L22 12 L22 20 Z" ` +
    `stroke="#000000" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="#000000"/>` +
    // 白色前景
    `<path d="M5 16 L27 16 M5 16 L10 12 L10 20 Z M27 16 L22 12 L22 20 Z" ` +
    `stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" fill="#ffffff"/>` +
    `</g>` +
    `</svg>`

  // encodeURIComponent 对 SVG inline dataURL 最兼容（比 base64 省字节，Chrome/Firefox/Safari 都支持）
  const encoded = encodeURIComponent(svg)
  return `url("data:image/svg+xml;utf8,${encoded}") 16 16, auto`
}
