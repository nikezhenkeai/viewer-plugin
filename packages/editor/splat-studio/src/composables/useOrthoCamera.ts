/**
 * @changelog
 * | 版本   | 变更说明                                                                                    | 关联                |
 * | v1.0.0 | 实现视角切换：点击轴球旋转相机到标准方向（Top/Front/Side），不改变位置；复用 setCameraState  | REQ: 正交视角切换   |
 * | v6.0.0 | 回归简洁方案：切换视角只改变相机朝向（quaternion），不改变位置/FOV/near/far；保留 Pan/Zoom 交互和 FlyCamera 禁用 | REQ: 正交视角切换（仅旋转） |
 * | v7.0.0 | Blender-style pivot-based 正交视角：维护 pivot + distance，视角切换围绕 pivot 重定位相机；Pan 同步移动 pivot；Zoom 用乘法缩放 distance | REQ: 正交视角切换（pivot） |
 * | v7.1.0 | 修复视角切换后相机进入建筑内部：Y轴（Top/Bottom）独立维护distance，XZ轴（Front/Back/Right/Left）共用distance；初始值均为首次进入正交时从透视相机估算 | REQ: 正交视角切换（Y/XZ独立distance） |
 * /@changelog
 *
 * @author v_djlzhou
 *
 * 设计要点（Blender-style pivot-based）：
 * 1. 维护 pivot（观察中心点）+ 两组 distance（Y轴独立、XZ轴共用），切视角时相机围绕 pivot 重定位。
 * 2. Pan 在视平面上同步移动 pivot 和相机，保持 distance 不变。
 * 3. Zoom 用乘法缩放当前组的 distance，重算相机位置 = pivot - forward × distance。
 * 4. Y轴视角（Top/Bottom）的 Zoom 不影响 XZ轴视角（Front/Back/Right/Left），反之亦然。
 * 5. 恢复 Perspective 时缓动回进入正交前的原始位姿。
 */

import { ref, type ShallowRef, type Ref, readonly, type DeepReadonly } from 'vue'
import * as THREE from 'three'
import type { ViewerSDK } from '@tencent/viewer-sdk'
import type { CameraMode } from '../types/editor'
import { easeInOutCubic } from '../utils/easing'

/* ============================================================
 * 常量
 * ============================================================ */

/** 缓动动画时长（ms） */
const FLY_DURATION_MS = 350

/**
 * Zoom 乘法因子：每 deltaY=100 时 distance 变化的比例。
 * Blender 默认约 0.1（即每次滚轮放大/缩小 10%）。
 */
const ZOOM_FACTOR = 0.001

/** distance 下限，防止 zoom 到 pivot 内部 */
const MIN_DISTANCE = 0.5

/** distance 上限，防止无限远 */
const MAX_DISTANCE = 5000

/** Y 维度 fallback：当场景 bounds 无 minY/maxY 时的默认值（典型单层建筑高度约 20m） */
const FALLBACK_MIN_Y = 0
const FALLBACK_MAX_Y = 20

type OrthoMode = Exclude<CameraMode, 'Perspective'>

/* ============================================================
 * 类型
 * ============================================================ */

export interface SceneBoundsInfo {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  minY?: number
  maxY?: number
}

export interface UseOrthoCameraOptions {
  sdk: ShallowRef<ViewerSDK | null>
  /** 获取场景 AABB（初始 pivot/distance 估算用） */
  getSceneBounds: () => SceneBoundsInfo | null
}

export interface UseOrthoCameraReturn {
  /** 切换到指定正交视角 */
  switchView: (mode: OrthoMode) => void
  /** 恢复到切换前的透视模式 */
  restoreView: () => void
  /** 取消正在进行的缓动动画（teardown 时调用） */
  cancelAnimation: () => void
  /** 正交模式是否激活 */
  isOrthoActive: DeepReadonly<Ref<boolean>>
}

/** 保存切换前的相机状态 */
interface SavedCameraState {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  wasFlyEnabled: boolean
}

/**
 * 判断视角是否属于 Y 轴组（Top/Bottom）。
 * Y 轴组独立维护 distance，XZ 轴组（Front/Back/Right/Left）共用 distance。
 */
function isYAxisMode(mode: OrthoMode): boolean {
  return mode === 'Top' || mode === 'Bottom'
}

/**
 * 当前正交态的运行时状态（Blender-style pivot model）。
 *
 * 核心抽象：Camera State = (pivot, direction, distance)
 * - pivot：观察中心点（Blender 中的 orbit center）
 * - distance：当前视角的 distance（快捷引用）
 * - yAxisDistance / xzAxisDistance：两组独立的 distance
 * - 相机位置由 pivot + (-forward) × distance 推导
 */
interface OrthoRuntimeState {
  mode: OrthoMode
  /** 观察中心点 */
  pivot: THREE.Vector3
  /** 当前视角的 distance（快捷引用） */
  distance: number
  /** Y 轴组（Top/Bottom）的 distance */
  yAxisDistance: number
  /** XZ 轴组（Front/Back/Right/Left）的 distance */
  xzAxisDistance: number
}

/* ============================================================
 * 实现
 * ============================================================ */

export function useOrthoCamera(options: UseOrthoCameraOptions): UseOrthoCameraReturn {
  const { sdk, getSceneBounds } = options

  const isOrthoActive = ref(false)

  let savedState: SavedCameraState | null = null
  let orthoState: OrthoRuntimeState | null = null
  let animRafId: number | null = null

  // Pan 交互状态
  let isPanning = false
  let panStartX = 0
  let panStartY = 0

  /* ----------------------------------------------------------
   * SDK 内部工具
   * ---------------------------------------------------------- */

  function getFlyCameraController() {
    return sdk.value
      ?.getSceneManager?.()
      ?.getCreativeModeManager?.()
      ?.getFlyCameraController?.()
  }

  function getCamera(): THREE.PerspectiveCamera | null {
    const cam = sdk.value?.getCamera?.() ?? null
    if (cam && 'fov' in cam) return cam as THREE.PerspectiveCamera
    return null
  }

  function getDomElement(): HTMLElement | null {
    return sdk.value?.getDomElement?.() ?? null
  }

  /* ----------------------------------------------------------
   * 几何计算
   * ---------------------------------------------------------- */

  function computeViewQuaternion(mode: OrthoMode): THREE.Quaternion {
    const eye = new THREE.Vector3(0, 0, 0)
    let target: THREE.Vector3
    let up: THREE.Vector3

    switch (mode) {
      case 'Top':
        target = new THREE.Vector3(0, -1, 0)
        up = new THREE.Vector3(0, 0, -1)
        break
      case 'Bottom':
        target = new THREE.Vector3(0, 1, 0)
        up = new THREE.Vector3(0, 0, 1)
        break
      case 'Front':
        target = new THREE.Vector3(0, 0, -1)
        up = new THREE.Vector3(0, 1, 0)
        break
      case 'Back':
        target = new THREE.Vector3(0, 0, 1)
        up = new THREE.Vector3(0, 1, 0)
        break
      case 'Right':
        target = new THREE.Vector3(-1, 0, 0)
        up = new THREE.Vector3(0, 1, 0)
        break
      case 'Left':
        target = new THREE.Vector3(1, 0, 0)
        up = new THREE.Vector3(0, 1, 0)
        break
    }

    const mat = new THREE.Matrix4()
    mat.lookAt(eye, target, up)
    return new THREE.Quaternion().setFromRotationMatrix(mat)
  }

  /**
   * 获取视角模式对应的视线方向向量（从相机指向前方）。
   */
  function getViewForwardDirection(mode: OrthoMode): THREE.Vector3 {
    switch (mode) {
      case 'Top': return new THREE.Vector3(0, -1, 0)
      case 'Bottom': return new THREE.Vector3(0, 1, 0)
      case 'Front': return new THREE.Vector3(0, 0, -1)
      case 'Back': return new THREE.Vector3(0, 0, 1)
      case 'Right': return new THREE.Vector3(-1, 0, 0)
      case 'Left': return new THREE.Vector3(1, 0, 0)
    }
  }

  /**
   * 根据相机位置和视线方向，估算初始 pivot 和 distance。
   *
   * 策略（对齐 Blender）：
   * 1. 优先用场景 AABB 中心作为 pivot 参考点
   * 2. distance = 相机到场景中心的距离
   * 3. 如果没有场景信息，用相机前方 forward × 默认距离
   */
  function estimateInitialPivotAndDistance(cam: THREE.PerspectiveCamera): {
    pivot: THREE.Vector3
    distance: number
  } {
    const bounds = getSceneBounds()

    if (bounds) {
      const center = new THREE.Vector3(
        (bounds.minX + bounds.maxX) / 2,
        ((bounds.minY ?? FALLBACK_MIN_Y) + (bounds.maxY ?? FALLBACK_MAX_Y)) / 2,
        (bounds.minZ + bounds.maxZ) / 2,
      )
      const distance = Math.max(cam.position.distanceTo(center), MIN_DISTANCE)
      return { pivot: center, distance }
    }

    // 回退：相机前方 50 单位处
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const fallbackDistance = 50
    const pivot = cam.position.clone().addScaledVector(forward, fallbackDistance)
    return { pivot, distance: fallbackDistance }
  }

  /**
   * 根据 pivot + mode + distance 计算相机目标位置。
   * 相机位置 = pivot + (-forward) × distance = pivot - forward × distance
   */
  function computeCameraPosition(
    pivot: THREE.Vector3,
    mode: OrthoMode,
    distance: number,
  ): THREE.Vector3 {
    const forward = getViewForwardDirection(mode)
    return pivot.clone().addScaledVector(forward, -distance)
  }

  /* ----------------------------------------------------------
   * 缓动动画
   * ---------------------------------------------------------- */

  function cancelAnimation(): void {
    if (animRafId !== null) {
      cancelAnimationFrame(animRafId)
      animRafId = null
    }
  }

  /**
   * 缓动动画：同时插值位置和朝向。
   */
  function animateTo(
    flyCtrl: NonNullable<ReturnType<typeof getFlyCameraController>>,
    fromPos: THREE.Vector3,
    fromQuat: THREE.Quaternion,
    targetPos: THREE.Vector3,
    targetQuat: THREE.Quaternion,
    onComplete?: () => void,
  ): void {
    cancelAnimation()

    const start = performance.now()
    const tmpPos = new THREE.Vector3()
    const tmpQuat = new THREE.Quaternion()

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / FLY_DURATION_MS)
      const k = easeInOutCubic(t)

      tmpPos.lerpVectors(fromPos, targetPos, k)
      tmpQuat.copy(fromQuat).slerp(targetQuat, k)
      flyCtrl.setCameraState(tmpPos, tmpQuat)

      if (t < 1) {
        animRafId = requestAnimationFrame(step)
      } else {
        animRafId = null
        onComplete?.()
      }
    }
    animRafId = requestAnimationFrame(step)
  }

  /* ----------------------------------------------------------
   * Pan / Zoom 交互（Blender-style）
   * ---------------------------------------------------------- */

  /**
   * Pan：在视平面上同步移动相机和 pivot。
   * Blender 行为：Shift+中键拖拽移动 pivot，相机跟随。
   */
  function applyPan(dx: number, dy: number): void {
    const cam = getCamera()
    const flyCtrl = getFlyCameraController()
    const dom = getDomElement()
    if (!cam || !flyCtrl || !dom || !orthoState) return

    const halfVFov = THREE.MathUtils.degToRad(cam.fov / 2)
    const visibleH = 2 * orthoState.distance * Math.tan(halfVFov)
    const aspect = cam.aspect || (dom.clientWidth / dom.clientHeight)
    const visibleW = visibleH * aspect

    const worldPerPixelH = visibleW / dom.clientWidth
    const worldPerPixelV = visibleH / dom.clientHeight

    const worldDx = -dx * worldPerPixelH
    const worldDy = dy * worldPerPixelV

    // 计算视平面上的偏移向量
    const offset = new THREE.Vector3()
    switch (orthoState.mode) {
      case 'Top':
        offset.set(worldDx, 0, -worldDy)
        break
      case 'Bottom':
        offset.set(worldDx, 0, worldDy)
        break
      case 'Front':
        offset.set(worldDx, worldDy, 0)
        break
      case 'Back':
        offset.set(-worldDx, worldDy, 0)
        break
      case 'Right':
        offset.set(0, worldDy, -worldDx)
        break
      case 'Left':
        offset.set(0, worldDy, worldDx)
        break
    }

    // 同步移动 pivot 和相机
    orthoState.pivot.add(offset)
    const newPos = cam.position.clone().add(offset)
    flyCtrl.setCameraState(newPos, cam.quaternion)
  }

  /**
   * Zoom：乘法缩放 distance，重算相机位置。
   * Blender 行为：滚轮改变 distance（乘法），保持 pivot 不变。
   */
  function applyZoom(delta: number): void {
    const cam = getCamera()
    const flyCtrl = getFlyCameraController()
    if (!cam || !flyCtrl || !orthoState) return

    // deltaY > 0 = 滚轮向下 = 缩小（distance 增大）
    const scaleFactor = 1 + delta * ZOOM_FACTOR
    const newDistance = THREE.MathUtils.clamp(
      orthoState.distance * scaleFactor,
      MIN_DISTANCE,
      MAX_DISTANCE,
    )
    orthoState.distance = newDistance
    if (isYAxisMode(orthoState.mode)) {
      orthoState.yAxisDistance = newDistance
    } else {
      orthoState.xzAxisDistance = newDistance
    }

    // 重算相机位置：pivot + (-forward) × newDistance
    const newPos = computeCameraPosition(orthoState.pivot, orthoState.mode, newDistance)
    flyCtrl.setCameraState(newPos, cam.quaternion)
  }

  // --- 事件处理 ---

  /** 当前 pan 操作的 pointer id（用于 releasePointerCapture） */
  let panPointerId: number | null = null

  function onPointerDown(e: PointerEvent): void {
    if (e.button === 2 || e.button === 1) {
      isPanning = true
      panPointerId = e.pointerId
      panStartX = e.clientX
      panStartY = e.clientY
      // capture 确保鼠标移出窗口后 pointerup 仍能触发
      getDomElement()?.setPointerCapture(e.pointerId)
      e.preventDefault()
      e.stopPropagation()
    }
  }

  function onPointerMove(e: PointerEvent): void {
    if (!isPanning) return
    const dx = e.clientX - panStartX
    const dy = e.clientY - panStartY
    panStartX = e.clientX
    panStartY = e.clientY
    applyPan(dx, dy)
    e.stopPropagation()
  }

  function onPointerUp(e: PointerEvent): void {
    if (e.button === 2 || e.button === 1) {
      isPanning = false
      if (panPointerId !== null) {
        getDomElement()?.releasePointerCapture(panPointerId)
        panPointerId = null
      }
    }
  }

  function onLostPointerCapture(): void {
    // 兜底：capture 被外部夺走或浏览器释放时强制结束 pan
    isPanning = false
    panPointerId = null
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault()
    e.stopPropagation()
    applyZoom(e.deltaY)
  }

  function onContextMenu(e: Event): void {
    e.preventDefault()
  }

  function bindInteractionEvents(): void {
    const dom = getDomElement()
    if (!dom) return
    dom.addEventListener('pointerdown', onPointerDown, true)
    dom.addEventListener('pointermove', onPointerMove, true)
    dom.addEventListener('pointerup', onPointerUp, true)
    dom.addEventListener('lostpointercapture', onLostPointerCapture)
    dom.addEventListener('wheel', onWheel, { passive: false, capture: true })
    dom.addEventListener('contextmenu', onContextMenu, true)
  }

  function unbindInteractionEvents(): void {
    const dom = getDomElement()
    if (!dom) return
    dom.removeEventListener('pointerdown', onPointerDown, true)
    dom.removeEventListener('pointermove', onPointerMove, true)
    dom.removeEventListener('pointerup', onPointerUp, true)
    dom.removeEventListener('lostpointercapture', onLostPointerCapture)
    dom.removeEventListener('wheel', onWheel, { capture: true })
    dom.removeEventListener('contextmenu', onContextMenu, true)
    isPanning = false
    panPointerId = null
  }

  /* ----------------------------------------------------------
   * 核心切换逻辑（Blender-style pivot-based）
   * ---------------------------------------------------------- */

  function switchView(mode: OrthoMode): void {
    const cam = getCamera()
    const flyCtrl = getFlyCameraController()
    if (!cam || !flyCtrl) return

    // 首次进入正交模式时保存位置+朝向
    if (!savedState) {
      savedState = {
        position: cam.position.clone(),
        quaternion: cam.quaternion.clone(),
        wasFlyEnabled: flyCtrl.isEnabled(),
      }
    }

    // 立即禁用 FlyCamera 和清理旧交互（不等动画 onComplete），
    // 防止快速连击不同轴时 350ms 窗口内 FlyCamera 仍处理输入
    cancelAnimation()
    unbindInteractionEvents()
    flyCtrl.setEnabled(false)

    // 计算 pivot + distance
    let pivot: THREE.Vector3
    let distance: number
    let yAxisDistance: number
    let xzAxisDistance: number

    if (orthoState) {
      // 已在正交态：保持 pivot 不变，根据目标视角组选择对应的 distance
      pivot = orthoState.pivot.clone()
      yAxisDistance = orthoState.yAxisDistance
      xzAxisDistance = orthoState.xzAxisDistance
      distance = isYAxisMode(mode) ? yAxisDistance : xzAxisDistance
    } else {
      // 首次进入正交：从透视相机位置估算初始 pivot 和 distance
      const estimated = estimateInitialPivotAndDistance(cam)
      pivot = estimated.pivot
      distance = estimated.distance
      // Y 轴和 XZ 轴初始值相同
      yAxisDistance = distance
      xzAxisDistance = distance
    }

    const targetQuat = computeViewQuaternion(mode)
    const targetPos = computeCameraPosition(pivot, mode, distance)

    orthoState = { mode, pivot, distance, yAxisDistance, xzAxisDistance }
    isOrthoActive.value = true

    // 缓动：位置 + 朝向同时插值，动画结束后才绑定交互
    animateTo(flyCtrl, cam.position.clone(), cam.quaternion.clone(), targetPos, targetQuat, () => {
      bindInteractionEvents()
    })
  }

  function restoreView(): void {
    if (!savedState) return

    const cam = getCamera()
    const flyCtrl = getFlyCameraController()
    if (!cam || !flyCtrl) return

    const state = savedState
    savedState = null

    // 解绑 Pan/Zoom
    cancelAnimation()
    unbindInteractionEvents()
    orthoState = null
    isOrthoActive.value = false

    // 缓动飞回原位置+原朝向
    animateTo(flyCtrl, cam.position.clone(), cam.quaternion.clone(), state.position, state.quaternion, () => {
      if (state.wasFlyEnabled) {
        flyCtrl.setEnabled(true)
      }
    })
  }

  return {
    switchView,
    restoreView,
    cancelAnimation,
    isOrthoActive: readonly(isOrthoActive) as DeepReadonly<Ref<boolean>>,
  }
}
