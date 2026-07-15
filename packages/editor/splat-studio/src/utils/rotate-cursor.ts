/**
 * rotate-cursor — rotate 锁轴拖拽时的"旋转箭头" cursor 生成器
 *
 * <!-- @changelog -->
 * | 版本   | 变更说明                                                                                  | 关联                                                                     |
 * | v1.0.0 | 初始实现：生成圆弧双向箭头 SVG dataURL，单值缓存；给 useModalAxisDrag 的 rotate 锁轴 hover/drag 视觉反馈使用 | REQ: 20260506-splat-studio-modal-axis-drag v1.3.0 rotate 模式 |
 * | v1.1.0 | 重写：改用硬编码 SVG 路径，视觉对标 Figma/Blender 风格旋转光标（两段对称弧 + 实心三角箭头） | REQ: 20260506-splat-studio-modal-axis-drag（旋转光标优化） |
 * <!-- /@changelog -->
 *
 * 用法：
 * ```ts
 * const cursor = getRotateCursor()  // 返回 "url(data:image/svg+xml;...) 16 16, auto"
 * domElement.style.cursor = cursor
 * ```
 *
 * 设计（v1.1.0）：
 * - 32×32 viewBox，热点 (16,16) 居中
 * - 两段对称弧：左上一段 + 右下一段，各约 120°，形成"旋转"符号
 * - 每段弧的两端各一个实心三角箭头，方向沿弧切线
 * - 双层绘制：黑色描边底层（stroke-width=3）+ 白色前景（stroke-width=1.5）
 * - 保证亮暗背景均可见
 *
 * @author v_djlzhou
 */

let cachedCursor: string | null = null

/**
 * 返回固定的旋转箭头 cursor CSS 值（懒构建，单值缓存）。
 */
export function getRotateCursor(): string {
  if (cachedCursor !== null) return cachedCursor
  cachedCursor = buildRotateCursor()
  return cachedCursor
}

/**
 * 两段对称弧的旋转光标。
 *
 * 坐标系：SVG，Y 轴朝下，角度顺时针为正（度）。
 * 圆心 (16,16)，半径 9。
 *
 * 弧1（左上）：从 200° 到 340°（顺时针 140°）
 *   起点 200° 加反向箭头（朝 200°+90°=290° 方向 = 顺时针切线的反向 → 指向弧前进的来向）
 *   终点 340° 加正向箭头（朝 340°+90°=70°  方向 = 顺时针切线方向 → 指向弧前进方向）
 *
 * 弧2（右下）：从 20° 到 160°（顺时针 140°，与弧1 对称，相差 180°）
 *   起点 20° 加反向箭头
 *   终点 160° 加正向箭头
 */
function buildRotateCursor(): string {
  const CX = 16
  const CY = 16
  const R = 9

  const deg = (d: number) => (d * Math.PI) / 180
  const px = (a: number) => CX + R * Math.cos(deg(a))
  const py = (a: number) => CY + R * Math.sin(deg(a))
  const f = (n: number) => +n.toFixed(2)

  // ── 弧路径 ──────────────────────────────────────────────────────────────
  // 弧1：200° → 340°，顺时针（sweep=1），小弧（large-arc=0，跨度 140°）
  const arc1 = `M ${f(px(200))} ${f(py(200))} A ${R} ${R} 0 0 1 ${f(px(340))} ${f(py(340))}`
  // 弧2：20° → 160°，顺时针，小弧
  const arc2 = `M ${f(px(20))} ${f(py(20))} A ${R} ${R} 0 0 1 ${f(px(160))} ${f(py(160))}`

  // ── 箭头（实心三角，长 4px，半宽 2.5px）────────────────────────────────
  // 箭头位置在弧端点，尖端朝弧切线方向（顺时针走弧时，切线角 = arcAngle + 90°）
  // 弧1 终点 340°：切线方向 = 340+90 = 430° = 70°（朝前）
  // 弧1 起点 200°：切线方向反向 = 200+90+180 = 470° = 110°（朝后 = 箭头朝来向）
  // 弧2 终点 160°：切线方向 = 160+90 = 250°
  // 弧2 起点 20°：切线方向反向 = 20+90+180 = 290°

  const ARROW_LEN = 4
  const ARROW_HW = 2.5

  const arrow = (ax: number, ay: number, angleDeg: number): string => {
    const a = deg(angleDeg)
    const bx = ax - ARROW_LEN * Math.cos(a)
    const by = ay - ARROW_LEN * Math.sin(a)
    const pa = a + Math.PI / 2
    const b1x = bx + ARROW_HW * Math.cos(pa)
    const b1y = by + ARROW_HW * Math.sin(pa)
    const b2x = bx - ARROW_HW * Math.cos(pa)
    const b2y = by - ARROW_HW * Math.sin(pa)
    return `M ${f(ax)} ${f(ay)} L ${f(b1x)} ${f(b1y)} L ${f(b2x)} ${f(b2y)} Z`
  }

  const a1start = arrow(px(200), py(200), 110) // 弧1 起点，箭头朝来向
  const a1end = arrow(px(340), py(340), 70)    // 弧1 终点，箭头朝前
  const a2start = arrow(px(20), py(20), 290)   // 弧2 起点
  const a2end = arrow(px(160), py(160), 250)   // 弧2 终点

  // ── SVG 合成 ─────────────────────────────────────────────────────────────
  // 双层：黑色宽描边底层 → 白色细线前景
  const arcs = `${arc1} ${arc2}`
  const arrows = `${a1start} ${a1end} ${a2start} ${a2end}`

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">` +
    // 黑色底层：弧线描边
    `<path d="${arcs}" stroke="#000" stroke-width="3.5" stroke-linecap="round" fill="none"/>` +
    // 黑色底层：箭头实心
    `<path d="${arrows}" fill="#000" stroke="#000" stroke-width="2" stroke-linejoin="round"/>` +
    // 白色前景：弧线
    `<path d="${arcs}" stroke="#fff" stroke-width="1.5" stroke-linecap="round" fill="none"/>` +
    // 白色前景：箭头
    `<path d="${arrows}" fill="#fff" stroke="none"/>` +
    `</svg>`

  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") 16 16, auto`
}
