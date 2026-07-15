/**
 * useModalAxisDrag — 锁轴后屏幕拖拽（Modal Axis Drag）正式版
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.0</td>
 *     <td>
 *       <b>PoC → 正式版 P1 收口</b>（从 useModalAxisDragPoC v0.5.0 演进）：<br/>
 *       · <b>EV-012 单一事实源</b>：不再直接调用 <code>updateFloor/updateProp</code>，
 *         改走 <code>useTransformProxy</code> 暴露的 <code>captureSnapshot</code> /
 *         <code>writeProxyPosition</code> / <code>commitProxyToStore</code> /
 *         <code>rollbackToSnapshot</code> 原语 —— 与 Gizmo 拖拽复用同一条链路。<br/>
 *       · <b>Gizmo 优先级</b>：pointerdown 时先查 <code>isGizmoDragging()</code>，
 *         true 则静默放行（TransformControls 手柄命中优先）。<br/>
 *       · <b>ESC / 右键取消</b>：rollback 到 snapshot，不 commit 任何变更。<br/>
 *       · <b>FlyCamera 期间禁用</b>：pointerdown 成功锁相机、pointerup/取消时恢复
 *         （复用 sdk.getSceneManager 的 FlyCameraController.setEnabled）。<br/>
 *       · <b>投影数学抽象</b>：世界轴构造、平面 raycast、轴投影 全部迁移到
 *         <code>utils/axis-projection.ts</code> 纯函数，便于单元测试。<br/>
 *       · <b>保留 PoC 所有"成品"交互</b>：线框命中判定（OBB 8 角 → CSS → 凸包 +
 *         6px 容差）、hover cursor（grab / grabbing）、window 级 mouse 吞噬。<br/>
 *       <br/>
 *       <b>P1 作用域</b>：仅 translate（move 工具）；scale 模式留到 P2，
 *       local 坐标系留到 P2。
 *     </td>
 *     <td>REQ: 20260506-splat-studio-modal-axis-drag<br/>PRD §5.1 §2.1 §2.3 §2.4 §2.5 §2.7</td>
 *   </tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>
 *       <b>P2 能力扩展</b>：<br/>
 *       · <b>§2.2 scale 模式</b>：按下后鼠标到"物体屏幕中心"的距离比
 *         <code>distNow / distStart</code> 作为 factor，乘到 baseScale 的锁定轴上；
 *         起始距离 &lt; 5px 时退化为线性 <code>1 + |Δ|/100</code>；
 *         MIN_DIMENSION 下限由 <code>sanitizeProxyTransform</code> 自动 clamp（EV-012 单一事实源）。<br/>
 *       · <b>§2.1 最后一条 local 坐标系</b>：translate 模式下 <code>transformSpace==='local'</code>
 *         时沿 <code>proxyGroup.matrixWorld</code> 的对应列向量移动（物体旋转后沿本地轴），
 *         而非世界轴；scale 模式按业务约束永远 local（EV-011 + editor store 层静默拒绝切换）。<br/>
 *       · <code>shouldEngage</code> 从 <code>move</code> 扩到 <code>move | scale</code>。<br/>
 *       · rotate 模式仍不挂载（PRD §2.7）。<br/>
 *       <br/>
 *       <b>未做（留到 P3）</b>：AxisLockToast delta 文案（PRD §2.6 P1 级）、
 *       锁定轴与相机 forward 近似平行的 toast 提示（现已 console.warn 并中断）。
 *     </td>
 *     <td>REQ: 20260506-splat-studio-modal-axis-drag P2<br/>PRD §2.1 §2.2</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.0</td>
 *     <td>
 *       <b>P2 UI 反馈增强</b>（算法不变，仅新增视觉反馈）：<br/>
 *       · <b>scale 锁轴</b>：hover 命中线框时 cursor 切换为"双向箭头"，方向 = atan2(mouse - screenCenter)，
 *         5° 量化 + LRU 缓存（<code>utils/axis-arrow-cursor.ts</code>）；拖拽中箭头持续跟鼠标转。<br/>
 *       · <b>scale 拖拽中</b>：viewport 上绘制一条白色虚线，起点 = 线框原点（pointerdown 时的
 *         <code>proxy.position</code> 屏幕投影，冻结不动）、终点 = 当前鼠标 CSS 坐标；
 *         <code>dist &lt; 2px</code> 时不渲染虚线（避免 0 长度闪烁），cursor 角度沿用上一帧。<br/>
 *       · <b>move 模式保持原样</b>：cursor 继续用 <code>grab</code>/<code>grabbing</code>，
 *         不显示虚线箭头（只有 scale 需要屏幕径向距离的视觉指示）。<br/>
 *       · 新增 <code>scaleDashedLine</code> 暴露给宿主，由 ViewportOverlay 渲染 SVG line。<br/>
 *     </td>
 *     <td>REQ: 20260506-splat-studio-modal-axis-drag P2（UI 反馈增强）<br/>PRD §2.6（视觉反馈）</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.1</td>
 *     <td>
 *       <b>虚线同步修复</b>（跟手延迟消除）：<br/>
 *       · 原实现用 Vue <code>ref</code> 驱动 ViewportOverlay 的 <code>v-if + v-bind</code>，
 *         更新走 microtask flush，与 cursor（同步写 DOM）之间有 1 帧的视觉滞后；
 *         用户在高刷屏 / 快速拖动时能看到"箭头到了、虚线还在后面"。<br/>
 *       · 改为<b>命令式管理</b>：useModalAxisDrag 内部用 <code>document.createElementNS</code>
 *         懒创建一个 SVG 覆盖层，挂在 <code>domElement.parentElement</code> 上，
 *         pointermove 里和 <code>setCursor</code> 同步直写 <code>line.x1/y1/x2/y2</code>
 *         + <code>svg.style.display</code>，零响应式延迟。<br/>
 *       · <b>移除</b> <code>scaleDashedLine</code> ref 导出与 <code>ScaleDashedLineState</code>
 *         接口；ViewportOverlay 的 prop 同步回滚（Viewport.vue 不再透传）。<br/>
 *       · 同时调优 <code>computeScaleFactor</code>：distStart 下限钳到 200px，
 *         解决"按下位置离中心近时、拖一点点就暴冲"的手感问题（详见 axis-projection v1.2.0）。
 *     </td>
 *     <td>REQ: 20260506-splat-studio-modal-axis-drag（虚线跟手 + 缩放手感双修复）</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.2</td>
 *     <td>
 *       <b>虚线同步再修复 + scale pointerdown 无跳变</b>：<br/>
 *       · <b>虚线 SVG → HTML div</b>：v1.2.1 改命令式 SVG 后，用户反馈仍有跟手滞后。
 *         根因：<code>setAttribute('x1', ...)</code> 触发 SVG 渲染管线（layout + paint），
 *         比 <code>style.cursor</code>（compositor-only）重。改为 <code>&lt;div&gt;</code>
 *         + CSS <code>transform: translate + rotate + scaleX</code> + <code>border-top: dashed</code>，
 *         transform 走 compositor 层，和 cursor 写入等价同步。<br/>
 *       · <b>坐标系改用 viewport（fixed + clientX/Y）</b>：虚线 div 挂到 <code>document.body</code>
 *         且 <code>position: fixed</code>，坐标系 = viewport；终点直接用 <code>e.clientX/clientY</code>，
 *         起点用 <code>screenCenter + rect.left/top</code> 冻结在 <code>dashedLineOrigin</code>。
 *         彻底规避 <code>domElement</code>/<code>parentElement</code> 的布局偏移。<br/>
 *       · <b>scale 算法：delta 线性</b>：v1.2.0 的 <code>distNow/max(distStart, 200)</code>
 *         在 <code>distStart &lt; 200</code> 时 <code>pointerdown 瞬间 factor = distStart/200 &lt; 1</code>，
 *         导致物体还没拖就先缩小（用户反馈"按下瞬间先变小再缩放"）。改为
 *         <code>factor = 1 + (distNow - distStart) / 200</code>，pointerdown 瞬间天然 factor=1，
 *         无跳变（详见 axis-projection v1.2.1）。
 *     </td>
 *     <td>REQ: 20260506-splat-studio-modal-axis-drag（虚线跟手再修复 + scale 无跳变）</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.3</td>
 *     <td>
 *       <b>修复虚线被 scaleX 拉伸成实线</b>：v1.2.2 用 <code>transform: scaleX(length)</code>
 *       把 1px 宽的 div 拉伸到目标长度，但 CSS transform 会把所有视觉属性（包括
 *       <code>border-dash</code> 图案）等比放大，导致 dash 段被拉伸成几百像素长，
 *       视觉上变成一整条实线。<br/>
 *       改为 <b>真实 width + translate/rotate</b>：<code>width = length</code>（保持 dash 图案
 *       原生比例），transform 只做 <code>translate(x1,y1) rotate(θ)</code>。width 虽是 layout 属性，
 *       但该 div 在 <code>document.body</code> 根下、无兄弟、带 <code>will-change: transform, width</code>，
 *       自身 layout 被隔离，实测跟手无可感延迟。
 *     </td>
 *     <td>REQ: 20260506-splat-studio-modal-axis-drag（虚线视觉修复）</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.4</td>
 *     <td>
 *       <b>匀速拖动虚线"尾帧积压"修复</b>（根治性）：<br/>
 *       <b>症状</b>：匀速拖动时虚线持续落后，松手瞬间虚线还在慢慢追上鼠标最终位置。<br/>
 *       <b>根因</b>：v1.2.3 的 <code>style.width</code> 每帧写入触发 layout invalidation，
 *       与同一 pointermove 回调里 <code>writeProxyScale</code> 触发的 Three.js 场景
 *       几何重建（BoundsHighlightRenderer LineSegments 顶点重传 + WebGL 提交）叠加，
 *       主线程吃满。浏览器把虚线 layout 写入推迟/排队，松手后这些积压的写入才被
 *       flush 出来 → "虚线慢慢追上"的尾帧效应。<br/>
 *       <b>修复两处</b>：<br/>
 *       <b>① 纯 compositor 虚线渲染</b>：把 <code>border-top: dashed</code> + <code>width</code>
 *         换成 <code>background: repeating-linear-gradient</code>（painting 属性，首次绘制后
 *         缓存为 backing bitmap）+ 固定 <code>width: 400px</code>（DASHED_LINE_UNIT_PX）+
 *         <code>transform: scaleX(length / unit)</code>。每帧只写 <code>style.transform</code>，
 *         走 compositor 线程直接合成到 GPU，零 layout / 零 paint。<br/>
 *       <b>② onPointerMove 顺序重排</b>：先写 cursor + 虚线（compositor 属性），
 *         再做 <code>writeProxyScale</code>（会触发 Three.js 重活）。即便主线程堵住跳帧，
 *         cursor / 虚线已在本帧 commit 到 compositor，严格贴手；Three.js 场景允许被丢帧，
 *         下一帧补齐。视觉反馈优先级 &gt; 场景精度。<br/>
 *       选 DASHED_LINE_UNIT_PX = 400 的原因：典型拖动距离 0-600px，scaleX 比例落在 0-1.5，
 *       backing bitmap 有 50 个完整 dash 单元，即便 scaleX(2) 也能保持清晰，不会像 v1.2.2
 *       的 1px scaleX(200) 那样采样模糊成实线。
 *     </td>
 *     <td>REQ: 20260506-splat-studio-modal-axis-drag（匀速拖动虚线尾帧修复）</td>
 *   </tr>
  *   <tr>
  *     <td>v1.2.5</td>
  *     <td>
  *       <b>移除 scale 拖拽虚线引导线</b>：<br/>
  *       删除 <code>dashedLineOrigin</code>、<code>dashedLineEl</code>、
  *       <code>DASHED_LINE_UNIT_PX</code>、<code>ensureDashedLine</code>、
  *       <code>updateDashedLine</code> 及全部调用点。
  *       cursor 双向箭头反馈保留（仍有方向指示作用）。
  *     </td>
  *     <td>REQ: 20260506-splat-studio-modal-axis-drag（移除虚线）</td>
  *   </tr>
  *   <tr>
  *     <td>v1.3.0</td>
  *     <td>
  *       <b>rotate 模式线框拖拽支持</b>（floor + prop 均支持）：<br/>
  *       · <b>shouldEngage 扩展</b>：<code>move | scale</code> → <code>move | scale | rotate</code>；
  *         floor + rotate 在 useTransformProxy v1.11.0 放开后同步生效（移除旧守卫）。<br/>
  *       · <b>activeMode 新增 'rotate' 分支</b>：pointerdown 时锁定 activeMode='rotate'，
  *         拖拽期间快捷键切换工具不影响本次拖拽。<br/>
  *       · <b>拖拽映射算法</b>：pointerdown 时记录 startScreenAngle = atan2(mouse-center)
  *         和 baseYaw（来自 getYawFromQuaternion）；pointermove 时计算 deltaAngle = currentAngle -
  *         startScreenAngle，写入 writeProxyRotationY(baseYaw - deltaAngle)（符号：
  *         CSS 坐标系顺时针 = Three.js Y 轴负方向旋转）。<br/>
  *       · <b>cursor 扩展</b>：<code>CursorMode</code> 新增 <code>'rotate-arc'</code>，
  *         hover 和拖拽中均显示圆弧双向箭头（<code>utils/rotate-cursor.ts</code>）。<br/>
  *       · <b>onHoverMove 扩展</b>：rotate + 锁轴 + 命中线框 → setCursor('rotate-arc')。
  *     </td>
  *     <td>REQ: 20260506-splat-studio-modal-axis-drag v1.3.0 rotate 模式</td>
  *   </tr>
  * </table>
  * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
import { watch, type Ref, type ShallowRef } from 'vue'
import * as THREE from 'three'
import type { ViewerSDK } from '@tencent/viewer-sdk'
import type { AxisLock, ToolType, TransformSpace } from '../types/editor'
import type { FloorConfigItem, PropConfigItem } from '../types/scene-config'
import {
  buildDragPlaneFromDir,
  computeScaleFactor,
  createAxisProjectionScratch,
  getYawFromQuaternion,
  projectPointerToAxis,
  projectWorldToScreen,
  writeAxisLocalVector,
  writeAxisUnitVector,
  type AxisProjectionScratch,
} from '../utils/axis-projection'
import { getAxisArrowCursor, quantizeAngleDeg } from '../utils/axis-arrow-cursor'
import { getRotateCursor } from '../utils/rotate-cursor'
import type { UseTransformProxyHandle } from './useTransformProxy'

export type EditableConfigSelection =
  | { kind: 'floor'; id: string }
  | { kind: 'prop'; id: string }
  | { kind: 'meta' }
  | null

interface FlyCameraControllerLike {
  isEnabled?: () => boolean
  setEnabled: (enabled: boolean) => void
}

export interface UseModalAxisDragOptions {
  sdk: ShallowRef<ViewerSDK | null>
  activeTool: Readonly<Ref<ToolType>>
  axisLock: Readonly<Ref<AxisLock>>
  /**
   * 【v1.1.0】变换坐标系。仅在 translate 模式下起作用：
   *   · 'world' → 沿世界轴（X/Y/Z 固定方向）
   *   · 'local' → 沿物体本地轴（proxyGroup.matrixWorld 对应列向量）
   * scale 模式由业务约束永远 local（see editor store toggleTransformSpace 守卫）；
   * 这里即便传 'world' 也会被本模块 scale 分支忽略。
   */
  transformSpace: Readonly<Ref<TransformSpace>>
  selectedConfigKey: Readonly<Ref<EditableConfigSelection>>
  /** 只读的 floor/prop 查询 —— 用于线框命中判定（拿到 OBB 尺寸/位置）。不写入 */
  getFloor: (id: string) => FloorConfigItem | undefined
  getProp: (id: string) => PropConfigItem | undefined
  /**
   * useTransformProxy 暴露的原语集合（PRD §5.1）。
   * 所有代理盒的 snapshot / 写入 / commit 通过此句柄完成，不绕过 sceneStore 链路。
   */
  transformProxy: UseTransformProxyHandle
}

export interface UseModalAxisDragHandle {
  dispose: () => void
  /**
   * 判断给定 PointerEvent 是否命中当前选中物体的 OBB 线框（含 6px 容差）。
   *
   * 供 Viewport 的"空白处清选"逻辑查询——命中线框时不应触发清选。
   * 需要已有 selectedConfigKey + SDK 就绪；未就绪时返回 false（保守：不清选）。
   */
  isPointerOnHighlight: (e: PointerEvent) => boolean
}

/** 拖拽阈值：超过此 px 才视为真实拖拽（防误触，避免短点击被识别为 0 距拖拽） */
const DRAG_THRESHOLD_PX = 3

/**
 * 线框命中容差（CSS 像素）。
 *
 * floor 是扁平盒子（minY≈maxY）——屏幕投影多边形在俯视 / 轻微俯角下
 * 退化成近似"一条窄带"，没有容差几乎按不上。prop 通常有真实高度，
 * 基本不需要容差，但统一给 6px 有益无害。
 *
 * 6px 经验值：按钮 / 窗口边框的典型"手指友好命中"是 8px，这里稍小避免
 * 吞掉相邻空白区的相机拖动意图。
 */
const HIGHLIGHT_HIT_TOLERANCE_PX = 6

export function useModalAxisDrag(options: UseModalAxisDragOptions): UseModalAxisDragHandle {
  let domElement: HTMLElement | null = null
  let camera: THREE.PerspectiveCamera | null = null
  let flyCameraController: FlyCameraControllerLike | null = null

  /**
   * 拖拽运行时状态。不用 reactive：高频 pointermove 期间避免 Vue 的依赖追踪开销。
   */
  let dragging = false
  let armed = false // pointerdown 已命中 + snapshot 完成，但未越过阈值
  let downX = 0
  let downY = 0
  /**
   * 【v1.1.0】当前激活的拖拽模式。pointerdown 时根据 activeTool 锁定，
   * 拖拽期间即便快捷键切换工具也不会改变（PRD §4.2"拖拽期间不响应快捷键切换"）。
   * 【v1.3.0】新增 'rotate' 分支。
   */
  let activeMode: 'translate' | 'scale' | 'rotate' = 'translate'

  /* --- translate 分支专用 --- */
  const startPos = new THREE.Vector3() // 物体起始世界位置（来自 proxyGroup.position）
  const axisDirWorld = new THREE.Vector3() // 锁定的世界轴方向（world 轴 或 local→world 的倾斜方向）
  const dragPlane = new THREE.Plane() // 拖拽平面：含 startPos、含 axis、正对相机
  const downHitWorld = new THREE.Vector3() // 按下时的鼠标-平面交点（拖拽锚点）

  /* --- scale 分支专用（v1.1.0） --- */
  const baseScale = new THREE.Vector3() // 物体 snapshot 时的 scale（各轴基准值）
  const screenCenter = { x: 0, y: 0 } // 物体 pointerdown 时的屏幕投影中心（canvas-rect-relative CSS 像素）
  let distStartPx = 0 // pointerdown 时鼠标到 screenCenter 的像素距离

  /* --- rotate 分支专用（v1.3.0） --- */
  let baseYaw = 0 // pointerdown 时物体的 yaw（弧度，来自 getYawFromQuaternion）
  let startScreenAngle = 0 // pointerdown 时鼠标相对 screenCenter 的屏幕角度（弧度）

  const scratch: AxisProjectionScratch = createAxisProjectionScratch()

  /**
   * 拖拽中 FlyCamera 的原始启用态备份。pointerdown 成功时读取并禁用相机，
   * pointerup / ESC / 右键取消 时恢复。与 useTransformProxy 互不干扰（两者不会同时 armed）。
   */
  let wasFlyCameraEnabledBeforeDrag = false

  /* ============================================================
   * Cursor 状态（锁轴 hover 反馈）
   *
   * 模式：
   *   null       → 清空 cursor，交给 CSS 默认
   *   'grab'     → 小手（move 模式：锁轴 + 悬停在线框内）
   *   'grabbing' → 抓取中（move 模式拖拽）
   *   'rotate-arc' → 圆弧双向箭头（rotate 模式：hover + 拖拽中）
   *   { kind: 'axis-arrow', angleQ } → scale 模式双向箭头
   *     · angleQ 是 5° 量化后的 0..355 角度
   *     · hover 和 dragging 使用同一套箭头（视觉不区分按下态）
   * ============================================================ */
  type CursorMode =
    | null
    | 'grab'
    | 'grabbing'
    | 'rotate-arc'
    | { kind: 'axis-arrow'; angleQ: number }
  let currentCursor: CursorMode = null
  /** dist < 2px 时沿用上一帧箭头角度（避免奇异点抖动） */
  let lastArrowAngleDeg = 0

  function setCursor(mode: CursorMode): void {
    // 早退：类型 + 内容都相同则跳过
    if (cursorEquals(mode, currentCursor)) return
    if (!domElement) {
      currentCursor = mode
      return
    }
    if (mode === null) {
      domElement.style.cursor = ''
    } else if (mode === 'grab') {
      domElement.style.cursor = 'grab'
    } else if (mode === 'grabbing') {
      domElement.style.cursor = 'grabbing'
    } else if (mode === 'rotate-arc') {
      domElement.style.cursor = getRotateCursor()
    } else {
      // axis-arrow：通过 dataURL 生成箭头 cursor
      domElement.style.cursor = getAxisArrowCursor(mode.angleQ)
    }
    currentCursor = mode
  }

  function cursorEquals(a: CursorMode, b: CursorMode): boolean {
    if (a === b) return true
    if (a === null || b === null) return false
    if (typeof a === 'string' || typeof b === 'string') return a === b
    return a.kind === b.kind && a.angleQ === b.angleQ
  }

  /**
   * 计算鼠标相对给定 CSS 中心的角度（度）。
   * 距离 < 2px 时返回 null，让调用方沿用上一帧角度，避免零点附近抖动。
   */
  function computeArrowAngle(
    mouseCssX: number,
    mouseCssY: number,
    centerCssX: number,
    centerCssY: number,
  ): number | null {
    const dx = mouseCssX - centerCssX
    const dy = mouseCssY - centerCssY
    const dist = Math.hypot(dx, dy)
    if (dist < 2) return null
    // atan2 返回弧度；Y 轴 CSS 向下为正，SVG rotate 也是顺时针为正，符号一致无需翻转
    return (Math.atan2(dy, dx) * 180) / Math.PI
  }

  /* ============================================================
   * SDK 句柄装载（懒加载，每次 pointerdown 时拉一次最新引用）
   * ============================================================ */

  function pullRuntime(): boolean {
    const sdk = options.sdk.value
    if (!sdk) return false
    const cam = sdk.getCamera()
    const dom = sdk.getDomElement()
    if (!cam || !(cam instanceof THREE.PerspectiveCamera) || !dom) return false
    camera = cam
    domElement = dom
    flyCameraController =
      (sdk
        .getSceneManager()
        ?.getCreativeModeManager()
        ?.getFlyCameraController() as FlyCameraControllerLike | null) ?? null
    return true
  }

  /* ============================================================
   * 线框命中判定（OBB 8 角 → CSS → 凸包 + 容差）
   *
   * 几何口径（与 Viewport.vue 的 floorToAABB / propToAABB 完全一致）：
   *   floor: center=(px, py+0.01, pz), half=(w/2, 0.01, d/2), rotY=rad(rotation.y ?? 0)
   *   prop:  center=(px, py+h/2,  pz), half=(w/2, h/2,  d/2), rotY=rad(rotation.y)
   * ============================================================ */

  const _worldCorners: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3())
  const _cssX: number[] = new Array(8).fill(0)
  const _cssY: number[] = new Array(8).fill(0)
  const _projectTmp = new THREE.Vector3()

  function build8WorldCorners(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    rotYRad: number,
    out: THREE.Vector3[],
  ): void {
    const cos = Math.cos(rotYRad)
    const sin = Math.sin(rotYRad)
    let i = 0
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const lx = sx * hx
          const ly = sy * hy
          const lz = sz * hz
          const wx = lx * cos - lz * sin + cx
          const wz = lx * sin + lz * cos + cz
          out[i++].set(wx, cy + ly, wz)
        }
      }
    }
  }

  function project8ToCss(
    worldPts: THREE.Vector3[],
    outX: number[],
    outY: number[],
    halfW: number,
    halfH: number,
  ): boolean {
    if (!camera) return false
    for (let i = 0; i < 8; i++) {
      _projectTmp.copy(worldPts[i]).project(camera)
      if (_projectTmp.z < -1 || _projectTmp.z > 1) return false
      outX[i] = (_projectTmp.x + 1) * halfW
      outY[i] = (1 - _projectTmp.y) * halfH
    }
    return true
  }

  /**
   * 8 点凸包（Andrew's monotone chain），产出逆时针点序列。
   * 调用方用叉积同号法做"点在凸多边形内"判定。
   */
  function convexHull(xs: number[], ys: number[]): Array<[number, number]> {
    const pts: Array<[number, number]> = []
    for (let i = 0; i < 8; i++) pts.push([xs[i], ys[i]])
    pts.sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]))
    const cross = (
      o: [number, number],
      a: [number, number],
      b: [number, number],
    ): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    const lower: Array<[number, number]> = []
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
        lower.pop()
      }
      lower.push(p)
    }
    const upper: Array<[number, number]> = []
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i]
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
        upper.pop()
      }
      upper.push(p)
    }
    lower.pop()
    upper.pop()
    return lower.concat(upper)
  }

  function distToSegment(
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ): number {
    const dx = bx - ax
    const dy = by - ay
    const lenSq = dx * dx + dy * dy
    if (lenSq < 1e-9) return Math.hypot(px - ax, py - ay)
    let t = ((px - ax) * dx + (py - ay) * dy) / lenSq
    if (t < 0) t = 0
    else if (t > 1) t = 1
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
  }

  function pointInHullWithTolerance(
    hull: Array<[number, number]>,
    px: number,
    py: number,
    tolerance: number,
  ): boolean {
    const n = hull.length
    if (n < 2) return false

    if (n >= 3) {
      let sign = 0
      let inside = true
      for (let i = 0; i < n; i++) {
        const [ax, ay] = hull[i]
        const [bx, by] = hull[(i + 1) % n]
        const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax)
        if (cross !== 0) {
          const s = cross > 0 ? 1 : -1
          if (sign === 0) sign = s
          else if (sign !== s) {
            inside = false
            break
          }
        }
      }
      if (inside) return true
    }

    let minDist = Infinity
    for (let i = 0; i < n; i++) {
      const [ax, ay] = hull[i]
      const [bx, by] = hull[(i + 1) % n]
      const d = distToSegment(px, py, ax, ay, bx, by)
      if (d < minDist) minDist = d
    }
    return minDist <= tolerance
  }

  function isPointerOnHighlight(e: PointerEvent): boolean {
    if (!camera || !domElement) return false
    const sel = options.selectedConfigKey.value
    if (!sel || sel.kind === 'meta') return false

    let cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, rotY: number
    if (sel.kind === 'floor') {
      const f = options.getFloor(sel.id)
      if (!f) return false
      cx = f.position.x
      cy = f.position.y + 0.01
      cz = f.position.z
      hx = f.dimensions.width / 2
      hy = 0.01
      hz = f.dimensions.depth / 2
      rotY = THREE.MathUtils.degToRad(f.rotation?.y ?? 0)
    } else {
      const p = options.getProp(sel.id)
      if (!p) return false
      cx = p.position.x
      cy = p.position.y + p.dimensions.y / 2
      cz = p.position.z
      hx = p.dimensions.x / 2
      hy = p.dimensions.y / 2
      hz = p.dimensions.z / 2
      rotY = THREE.MathUtils.degToRad(p.rotation?.y ?? 0)
    }

    const rect = domElement.getBoundingClientRect()
    const halfW = rect.width / 2
    const halfH = rect.height / 2

    build8WorldCorners(cx, cy, cz, hx, hy, hz, rotY, _worldCorners)
    if (!project8ToCss(_worldCorners, _cssX, _cssY, halfW, halfH)) {
      return false
    }

    const hull = convexHull(_cssX, _cssY)
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    return pointInHullWithTolerance(hull, px, py, HIGHLIGHT_HIT_TOLERANCE_PX)
  }

  /* ============================================================
   * Hover cursor 反馈（锁轴状态下指示"可抓取"）
   *
   * move 模式：grab / null
   * scale 模式：双向箭头（沿"中心→鼠标"方向） / null
   *   · floor + 锁 Y 业务无效 → null（不暗示可拖）
   * ============================================================ */
  function onHoverMove(e: PointerEvent): void {
    if (armed) return
    if (!shouldEngage()) {
      setCursor(null)
      return
    }
    if (!pullRuntime()) {
      setCursor(null)
      return
    }

    const onHighlight = isPointerOnHighlight(e)
    if (!onHighlight) {
      setCursor(null)
      return
    }

    const tool = options.activeTool.value
    const lock = options.axisLock.value

    if (tool === 'rotate') {
      // rotate + 锁轴（业务只允许锁 Y）+ 命中线框 → 圆弧箭头
      // floor + rotate：resolveTransformMode 降级为 translate，shouldEngage 已排除，不会到这里
      setCursor('rotate-arc')
      return
    }

    if (tool === 'scale') {
      // floor + 锁 Y：业务无效（sanitizeProxyTransform 会把 scale.y 钉死为 FLOOR_PROXY_THICKNESS）
      const sel = options.selectedConfigKey.value
      if (sel?.kind === 'floor' && lock === 'Y') {
        setCursor(null)
        return
      }

      // 投影线框原点到 CSS
      const proxy = options.transformProxy.getProxyGroup()
      if (!proxy || !camera || !domElement) {
        setCursor(null)
        return
      }
      const center = { x: 0, y: 0 }
      if (!projectWorldToScreen(camera, proxy.position, domElement, center, scratch)) {
        // 物体在视锥外 → 不显示箭头
        setCursor(null)
        return
      }

      const rect = domElement.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      const angle = computeArrowAngle(px, py, center.x, center.y)
      if (angle !== null) lastArrowAngleDeg = angle
      // angle === null（dist<2px）→ 沿用上一帧角度，不清空 cursor
      setCursor({ kind: 'axis-arrow', angleQ: quantizeAngleDeg(lastArrowAngleDeg) })
      return
    }

    // move 模式：保持原有 grab
    setCursor('grab')
  }

  /* ============================================================
   * 入口条件
   *
   * 【v1.3.0】作用域扩展：translate（move 工具）+ scale + rotate + 已锁轴 + 已选中 floor/prop。
   * select / region-select 也不响应。
   * ============================================================ */
  function shouldEngage(): boolean {
    const tool = options.activeTool.value
    if (tool !== 'move' && tool !== 'scale' && tool !== 'rotate') return false
    if (options.axisLock.value === null) return false
    const sel = options.selectedConfigKey.value
    if (!sel || sel.kind === 'meta') return false
    return true
  }

  /* ============================================================
   * 事件处理
   * ============================================================ */

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return
    if (!shouldEngage()) return
    if (!pullRuntime()) return

    /* ----------------------------------------------------------
     * Gizmo 手柄优先：若 TransformControls 已经把本次 pointerdown 识别为"命中手柄"
     * 并进入 dragging 态，我们必须静默放行 —— 避免两者同时写 proxyGroup 冲突。
     *
     * TC 内部在自己的 pointerdown 监听里同步设置 dragging=true（先于我们，因为两个
     * 监听都挂在同一 dom，但 TC 在 capture 阶段先注册 or 先命中 raycaster）。
     * 实测：如果 TC 命中手柄，我们的 capture listener 会收到 stopImmediatePropagation
     * 而根本跑不到；但为了"不依赖 TC 实现细节"，这里再加一道保险。
     * ---------------------------------------------------------- */
    if (options.transformProxy.isGizmoDragging()) return

    /* ----------------------------------------------------------
     * 线框命中判定：只有按在"选中物体的 OBB 屏幕投影"（+6px 容差）上才开拖。
     * 不命中时**不 preventDefault / 不 stopPropagation** —— 本 listener 在 capture
     * 阶段不做任何事 = 天然放行（FlyCameraController 在 bubble 阶段按原流程接管）。
     * ---------------------------------------------------------- */
    if (!isPointerOnHighlight(e)) return

    /* ----------------------------------------------------------
     * 读 proxyGroup 作为起始 anchor。
     *
     * 为什么不直接读 floor/prop.position：代理盒的 position 才是"Gizmo 看到的
     * 当前变换"，理论上应该和 floor/prop.position 一致，但如果用户正在数值输入
     * 面板里改但还没提交，proxyGroup 是更可信的瞬时源。
     * ---------------------------------------------------------- */
    const proxy = options.transformProxy.getProxyGroup()
    const sel = options.transformProxy.getActiveSelection()
    if (!proxy || !sel) return

    // sanity check: 代理当前挂在哪个物体上必须和 selectedConfigKey 一致
    const selKey = options.selectedConfigKey.value
    if (!selKey || selKey.kind === 'meta') return
    if (selKey.kind !== sel.kind || selKey.id !== sel.id) return

    const lock = options.axisLock.value
    if (lock === null) return
    if (!camera || !domElement) return

    /* ----------------------------------------------------------
     * 锁定工具对应的拖拽模式（拖拽期间不受快捷键切换影响 —— PRD §4.2）
     * ---------------------------------------------------------- */
    const tool = options.activeTool.value
    if (tool !== 'move' && tool !== 'scale' && tool !== 'rotate') return
    if (tool === 'rotate') activeMode = 'rotate'
    else if (tool === 'scale') activeMode = 'scale'
    else activeMode = 'translate'

    /* ----------------------------------------------------------
     * floor + scale + 锁 Y：按业务约束无效（floor 无 height 字段，
     * sanitizeProxyTransform 会把 scale.y 钉死为 FLOOR_PROXY_THICKNESS）。
     * 此时直接放行，不拦截 pointerdown，让 FlyCamera 接管。
     * ---------------------------------------------------------- */
    if (activeMode === 'scale' && selKey.kind === 'floor' && lock === 'Y') return

    /* ----------------------------------------------------------
     * 分支准备
     * ---------------------------------------------------------- */
    if (activeMode === 'translate') {
      startPos.copy(proxy.position)

      /* 构造轴方向：world 用固定单位向量；local 用 proxy.matrixWorld 的对应列（已归一化去除 scale） */
      // 保证 matrixWorld 最新（Vue render cycle 外 / pointermove 外部写入时可能未 update）
      proxy.updateMatrixWorld(true)
      if (options.transformSpace.value === 'local') {
        writeAxisLocalVector(lock, proxy.matrixWorld, axisDirWorld)
      } else {
        writeAxisUnitVector(lock, axisDirWorld)
      }

      if (!buildDragPlaneFromDir(camera, axisDirWorld, startPos, dragPlane, scratch)) {
        console.warn(
          `[modal-axis-drag] 退化：${options.transformSpace.value} ${lock} 轴与相机 forward 近乎平行，中断拖拽。请旋转视角后重试。`,
        )
        return
      }

      // 按下锚点 = 鼠标射线 ∩ dragPlane（取 scratch.tmpHit 的副作用作为真实 3D 交点）
      const anchorDelta = projectPointerToAxis(
        camera,
        domElement,
        e.clientX,
        e.clientY,
        dragPlane,
        axisDirWorld,
        startPos, // 临时用 startPos 做 anchor，算出来的 Δ 不用，只要 scratch.tmpHit 副作用
        scratch,
      )
      if (anchorDelta === null) {
        console.warn('[modal-axis-drag] 退化：按下点鼠标射线与拖拽平面无交点，中断拖拽。')
        return
      }
      downHitWorld.copy(scratch.tmpHit)
    } else if (activeMode === 'scale') {
      // scale 分支
      baseScale.copy(proxy.scale)
      // 物体屏幕投影中心（即 proxyGroup.position 投到 CSS 像素）
      if (!projectWorldToScreen(camera, proxy.position, domElement, screenCenter, scratch)) {
        console.warn('[modal-axis-drag] 退化：物体位于相机裁剪平面外，无法做 scale 距离比。')
        return
      }
      const rect = domElement.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      distStartPx = Math.hypot(px - screenCenter.x, py - screenCenter.y)
      // distStartPx < 5px 不中断，后续 computeScaleFactor 会走线性退化模式
    } else {
      // rotate 分支（v1.3.0）
      baseYaw = getYawFromQuaternion(proxy.quaternion)
      // 物体屏幕投影中心
      if (!projectWorldToScreen(camera, proxy.position, domElement, screenCenter, scratch)) {
        console.warn('[modal-axis-drag] 退化：物体位于相机裁剪平面外，无法做 rotate。')
        return
      }
      const rect = domElement.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      startScreenAngle = Math.atan2(py - screenCenter.y, px - screenCenter.x)
    }

    /* ----------------------------------------------------------
     * 阻断相机事件合成：preventDefault + stopPropagation，阻止浏览器合成
     * 后续 mousedown/mousemove/mouseup，也阻止其他 pointer 监听接管。
     * ---------------------------------------------------------- */
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()

    /* ----------------------------------------------------------
     * snapshot：让 useTransformProxy 记下当前 proxy 状态，供 ESC 回滚
     * ---------------------------------------------------------- */
    options.transformProxy.captureSnapshot()

    /* ----------------------------------------------------------
     * 禁用 FlyCamera（Blender-like：锁轴拖拽期间 WASD 不应移动相机）
     * ---------------------------------------------------------- */
    if (flyCameraController) {
      wasFlyCameraEnabledBeforeDrag = flyCameraController.isEnabled?.() ?? true
      flyCameraController.setEnabled(false)
    }

    armed = true
    dragging = false
    downX = e.clientX
    downY = e.clientY

    // v1.2.0：scale 用箭头 cursor（角度此时以鼠标-中心为准），move 维持 grabbing，
    // v1.3.0：rotate 用圆弧箭头 cursor
    if (activeMode === 'scale') {
      const rect = domElement.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      const angle = computeArrowAngle(px, py, screenCenter.x, screenCenter.y)
      if (angle !== null) lastArrowAngleDeg = angle
      setCursor({ kind: 'axis-arrow', angleQ: quantizeAngleDeg(lastArrowAngleDeg) })
    } else if (activeMode === 'rotate') {
      setCursor('rotate-arc')
    } else {
      setCursor('grabbing')
    }

    window.addEventListener('pointermove', onPointerMove, true)
    window.addEventListener('pointerup', onPointerUp, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('contextmenu', onContextMenu, true)

    // 吞噬 mouse* 合成事件，阻止 FlyCameraController（用 mousedown/move/up 监听）接管
    window.addEventListener('mousedown', swallowMouse, true)
    window.addEventListener('mousemove', swallowMouse, true)
    window.addEventListener('mouseup', swallowMouse, true)
  }

  function swallowMouse(e: MouseEvent): void {
    if (!armed) return
    e.stopPropagation()
    e.stopImmediatePropagation()
  }

  function onPointerMove(e: PointerEvent): void {
    if (!armed) return

    const dx = e.clientX - downX
    const dy = e.clientY - downY

    if (!dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      dragging = true
    }

    if (!camera || !domElement) return
    const lock = options.axisLock.value
    if (lock === null) return

    if (activeMode === 'translate') {
      const deltaWorld = projectPointerToAxis(
        camera,
        domElement,
        e.clientX,
        e.clientY,
        dragPlane,
        axisDirWorld,
        downHitWorld,
        scratch,
      )
      if (deltaWorld === null) return

      // 沿 axisDirWorld 方向移动 deltaWorld 米。
      // world 模式：axisDirWorld 是单位 X/Y/Z，只改对应轴。
      // local 模式：axisDirWorld 是倾斜方向（物体旋转后），三个世界轴分量都会变。
      const nx = startPos.x + axisDirWorld.x * deltaWorld
      const ny = startPos.y + axisDirWorld.y * deltaWorld
      const nz = startPos.z + axisDirWorld.z * deltaWorld

      // 写入 proxyGroup（内部会 sanitize + 触发 onLiveTransform → 线框跟手）
      options.transformProxy.writeProxyPosition(nx, ny, nz)
      return
    }

    if (activeMode === 'rotate') {
      /* ---------- rotate 分支（v1.3.0） ----------
       *
       * 鼠标绕"物体屏幕中心"的旋转角度 Δ → 写入 proxyGroup 的 yaw。
       *
       * 符号约定：
       *   CSS 坐标系 atan2：Y 轴朝下，顺时针为正。
       *   Three.js Y 轴旋转：Y 轴朝上，逆时针（右手螺旋）为正。
       *   CSS 顺时针 = Three.js Y 轴负方向旋转，故取负：newYaw = baseYaw - deltaAngle。
       *
       * cursor 视觉先行（compositor-only），再做 Three.js 写入（允许被丢帧）。
       */
      setCursor('rotate-arc')

      const rect = domElement.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      const currentScreenAngle = Math.atan2(py - screenCenter.y, px - screenCenter.x)
      const deltaAngle = currentScreenAngle - startScreenAngle

      // CSS 顺时针 → Three.js Y 轴逆时针（取负）
      const newYaw = baseYaw - deltaAngle
      options.transformProxy.writeProxyRotationY(newYaw)
      return
    }

    /* ---------- scale 分支 ----------
     *
     * 距离比：factor = distNow / distStart（Blender 标准）。
     * 起始距离 < 5px 时退化为线性 1 + |mouseDelta|/100。
     *
     * 锁定轴方向：业务约束永远 local（EV-011），但 scale 值本身就是 local 轴上的乘数，
     * proxyGroup.scale.x/y/z 天然对应物体的 local X/Y/Z，无需做 matrixWorld 分解。
     * 故只需：在锁定轴上乘 factor，其他轴保持 baseScale。
     *
     * 【v1.2.4 顺序调整】先写 cursor + 虚线（compositor 属性，走 GPU 合成线程），
     *   再做 writeProxyScale 的重活（Three.js 场景几何重建 + WebGL 提交）。
     *   根因：匀速拖动时 pointermove 高频触发，若先做 Three.js 重活，主线程被占满，
     *   后续的 style.transform 写入虽然本帧就提交，但浏览器会把它们批量推迟到下一帧
     *   甚至若干帧后才合成出来 → 用户观察到"松手后虚线慢慢追上"的尾帧效应。
     *   改为"视觉反馈先行"：即便 Three.js 这一帧被跳过，下一帧补上；但 cursor / 虚线
     *   保证每一帧都和鼠标严格同步，跟手体验对标 cursor。
     */
    const rect = domElement.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const distNow = Math.hypot(px - screenCenter.x, py - screenCenter.y)
    const mouseDeltaPx = Math.hypot(dx, dy)

    /* v1.2.4：视觉反馈先行（cursor 是 compositor-only 属性） */
    const arrowAngle = computeArrowAngle(px, py, screenCenter.x, screenCenter.y)
    if (arrowAngle !== null) lastArrowAngleDeg = arrowAngle
    setCursor({ kind: 'axis-arrow', angleQ: quantizeAngleDeg(lastArrowAngleDeg) })

    /* Three.js 场景写入（重活，放最后——允许被浏览器丢帧，不阻塞视觉反馈） */
    const factor = computeScaleFactor(distStartPx, distNow, mouseDeltaPx)

    // 只改锁定轴；其他轴保持 baseScale。
    // sanitizeProxyTransform 会钉 MIN_DIMENSION 下限 + floor 的 Y 厚度，不用这里处理。
    const nx = lock === 'X' ? baseScale.x * factor : baseScale.x
    const ny = lock === 'Y' ? baseScale.y * factor : baseScale.y
    const nz = lock === 'Z' ? baseScale.z * factor : baseScale.z

    options.transformProxy.writeProxyScale(nx, ny, nz)
  }

  function onPointerUp(_e: PointerEvent): void {
    finishDrag(false)
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      finishDrag(true)
    }
  }

  /** 右键按下 = 取消（Blender 约定；rollback 到 snapshot 不 commit） */
  function onContextMenu(e: MouseEvent): void {
    if (!armed) return
    e.preventDefault()
    e.stopPropagation()
    finishDrag(true)
  }

  function finishDrag(canceled: boolean): void {
    if (!armed) return

    if (canceled) {
      options.transformProxy.rollbackToSnapshot()
    } else if (dragging) {
      // 真拖拽发生过 → 一次 commit 到 sceneStore
      options.transformProxy.commitProxyToStore()
    }
    // 未拖拽（armed 但未越阈值）：既不 rollback 也不 commit —— 起始位置 == proxy 当前位置

    // 恢复 FlyCamera
    if (flyCameraController) {
      flyCameraController.setEnabled(wasFlyCameraEnabledBeforeDrag)
    }

    armed = false
    dragging = false
    setCursor(null)

    window.removeEventListener('pointermove', onPointerMove, true)
    window.removeEventListener('pointerup', onPointerUp, true)
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('contextmenu', onContextMenu, true)
    window.removeEventListener('mousedown', swallowMouse, true)
    window.removeEventListener('mousemove', swallowMouse, true)
    window.removeEventListener('mouseup', swallowMouse, true)
  }

  /* ============================================================
   * 安装到 sdk 的 dom
   * ============================================================ */

  let installedDom: HTMLElement | null = null

  function tryInstall(): void {
    if (!pullRuntime()) return
    if (installedDom === domElement) return
    if (installedDom) {
      installedDom.removeEventListener('pointerdown', onPointerDown, true)
      installedDom.removeEventListener('pointermove', onHoverMove, false)
      installedDom.removeEventListener('pointerleave', onPointerLeave, false)
    }
    domElement!.addEventListener('pointerdown', onPointerDown, true)
    domElement!.addEventListener('pointermove', onHoverMove, false)
    domElement!.addEventListener('pointerleave', onPointerLeave, false)
    installedDom = domElement
  }

  function onPointerLeave(): void {
    if (armed) return
    setCursor(null)
  }

  const stopWatchSdk = watch(
    () => options.sdk.value,
    () => {
      tryInstall()
    },
    { immediate: true },
  )

  const stopWatchSel = watch(
    () => [options.activeTool.value, options.selectedConfigKey.value, options.axisLock.value],
    () => {
      tryInstall()
      if (!armed && !shouldEngage()) {
        setCursor(null)
      }
    },
  )

  function dispose(): void {
    finishDrag(true)
    setCursor(null)
    if (installedDom) {
      installedDom.removeEventListener('pointerdown', onPointerDown, true)
      installedDom.removeEventListener('pointermove', onHoverMove, false)
      installedDom.removeEventListener('pointerleave', onPointerLeave, false)
      installedDom = null
    }
    stopWatchSdk()
    stopWatchSel()
    camera = null
    domElement = null
    flyCameraController = null
  }

  return { dispose, isPointerOnHighlight }
}
