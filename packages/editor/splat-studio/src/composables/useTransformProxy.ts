/**
 * useTransformProxy — splat-studio 代理编辑盒与 Gizmo 封装
 *
 * 负责在 H5 宿主中为 floor / prop 配置项创建运行时代理盒，并通过
 * `TransformControls` 提供位移 / 旋转 / 缩放编辑能力。
 *
 * <!-- @changelog -->
 
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
import { computed, watchEffect, type Ref, type ShallowRef } from 'vue'
import type { ViewerSDK } from '@tencent/viewer-sdk'
import * as THREE from 'three'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import type { AxisLock, ToolType, TransformSpace } from '../types/editor'
import {
  normalizeRotationY,
  round2,
  type FloorConfigItem,
  type PropConfigItem,
  type SceneExportConfig,
} from '../types/scene-config'
import { getYawFromQuaternion } from '../utils/axis-projection'

export type EditableConfigSelection =
  | { kind: 'floor'; id: string }
  | { kind: 'prop'; id: string }
  | { kind: 'meta' }
  | null

interface FlyCameraControllerLike {
  isEnabled?: () => boolean
  setEnabled: (enabled: boolean) => void
}

/** 拖拽期间实时推算出的 AABB（XZ 必填；prop 选中时 Y 也带上以驱动线框立体跟手） */
export interface LiveProxyAABB {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  /** prop 选中时 = proxyGroup.position.y（底面中心语义）；floor 不带 */
  minY?: number
  /** prop 选中时 = position.y + |scale.y|（高度）；floor 不带 */
  maxY?: number
  /**
   * proxyGroup.rotation.y（弧度）。
   * - prop: rotate 工具拖动时跟手，translate / scale 时保持当前角度
   * - floor: 永远 0（floor 不可旋转），实际由调用方决定是否填
   */
  rotationY?: number
}

export interface UseTransformProxyOptions {
  sdk: ShallowRef<ViewerSDK | null>
  activeTool: Readonly<Ref<ToolType>>
  selectedConfigKey: Readonly<Ref<EditableConfigSelection>>
  sceneConfig: Readonly<Ref<SceneExportConfig>>
  hasPendingSelection: Readonly<Ref<boolean>>
  updateFloor: (id: string, patch: Partial<FloorConfigItem>) => void
  updateProp: (id: string, patch: Partial<PropConfigItem>) => void
  /**
   * 拖拽 Gizmo 期间每帧回调（objectChange 触发）：
   * - kind/id 标识当前被拖拽的目标
   * - aabb 是按 proxyGroup 当前 position+scale 推算出的包围盒：floor 仅 X/Z；
   *   prop 还会带上 Y（底面中心 + 高度），让 BoundsHighlightRenderer 输出的
   *   立体线框能在 translate Y / scale Y 时跟手平移与拉伸。
   */
  onLiveTransform?: (kind: EditableKind, id: string, aabb: LiveProxyAABB) => void
  /**
   * 【v1.6.0】轴锁 Ref（来自 editorStore.axisLock）— 已升级为必填。
   *
   * 业务语义（双链路，EV-012 单一事实源）：
   *   1. UI 层：<code>applyTransformMode</code> 外层收窄 <code>tc.showX/Y/Z</code>，
   *      规则 <code>showAxis = typeAllowed && (lock===null || lock===axis)</code>。
   *   2. 约束层：<code>onObjectChange</code> 在 delta 过滤中把非锁定轴重置回
   *      <code>snapshotBeforeDrag</code>，兜底任何绕过 Gizmo 的输入源（未来数值面板等）。
   *
   * 响应式：轴锁变化通过 <code>watch(axisLock)</code> 触发 <code>applyTransformMode</code>
   *        即时刷新 Gizmo 可视性；delta 过滤在回调闭包中直接读最新 <code>.value</code>。
   */
  axisLock: Readonly<Ref<AxisLock>>
  /**
   * 【v1.6.0】变换坐标系 Ref（来自 editorStore.transformSpace）— 已升级为必填。
   *
   * 业务语义：<code>watch(transformSpace, v => tc.space = v, { immediate: true })</code>。
   * 注意：three r169 TransformControls 对 <code>scale</code> 模式在内部强制使用
   *      local 朝向（见 TransformControls.js L1509 / L1843），这是库既有行为；
   *      translate / rotate 模式完全遵循本 ref。
   */
  transformSpace: Readonly<Ref<TransformSpace>>
}

export interface UseTransformProxyHandle {
  trySetup: () => boolean
  syncSelectedProxy: () => void
  clearProxy: () => void
  dispose: () => void

  /* ----------------------------------------------------------------
   * 【v1.7.0】对外拖拽代理原语（PRD §5.1）
   *
   * 用于 useModalAxisDrag 等"外部拖拽源"复用本模块的 snapshot / proxyGroup /
   * commit 链路，避免绕过 sanitize + round2 + single-source-of-truth 走私写
   * sceneStore（那样会引入新的 EV-012 违规）。
   *
   * 使用协议（外部源必须严格按此顺序）：
   *   1) pointerdown 命中目标：
   *      - 读 getActiveSelection() 确认当前代理正挂在期望的 floor/prop 上
   *      - 读 getProxyGroup() 取起始 position 作为 anchor
   *      - 若还未拖拽 → 调 captureSnapshot()
   *   2) pointermove：
   *      - 调 writeProxyPosition(x, y, z) 修改 proxyGroup —— 这会自动触发
   *        TransformControls 的 objectChange（经 applyAxisLockDeltaFilter +
   *        sanitize）+ onLiveTransform（让 BoundsHighlightRenderer 跟手）
   *   3) pointerup：
   *      - 调 commitProxyToStore() 一次性落盘到 sceneStore（round2 / sanitize）
   *   4) ESC / 右键取消：
   *      - 调 rollbackToSnapshot() 还原 proxyGroup，不 commit
   * ---------------------------------------------------------------- */

  /** 当前代理 Group（未挂载时返回 null）。外部只读，不要直接改 transform —— 用 writeProxyPosition */
  getProxyGroup: () => THREE.Group | null
  /** 当前挂载的选择项（floor/prop 的 kind+id）；未挂载返回 null */
  getActiveSelection: () => { kind: EditableKind; id: string } | null
  /** 抓当前 proxyGroup 的 position/rotation/scale 快照（供 rollback 用） */
  captureSnapshot: () => void
  /** 回滚 proxyGroup 到最近一次 captureSnapshot 的状态（不 commit 到 store） */
  rollbackToSnapshot: () => void
  /**
   * 逐帧修改 proxyGroup 的 position（外部拖拽源专用入口）。
   *
   * 为什么不直接暴露 proxyGroup 让外部调用者自己 .position.set：
   * TransformControls 的 objectChange 事件是通过内部"每帧检测 object 变化"触发的，
   * 必须保证所有 transform 改动都通过同一条路径进去 —— 本函数在写完 position 后，
   * 手动触发 objectChange 流程（应用 axisLock delta 过滤 + sanitize + onLiveTransform），
   * 保证与 Gizmo 拖拽的视觉表现 100% 一致。
   */
  writeProxyPosition: (x: number, y: number, z: number) => void
  /**
   * 【v1.8.0 · P2】外部源逐帧修改 proxyGroup 的 scale（scale 模式专用入口）。
   *
   * 与 writeProxyPosition 对称。sanitizeProxyTransform 会：
   *   · 用 Math.max(|v|, MIN_DIMENSION) 钉 scale.x/y/z 下限（避免镜像）
   *   · floor 额外钉 scale.y = FLOOR_PROXY_THICKNESS
   * 调用方只需保证"基于 snapshot 做乘法"语义正确（factor * baseScale），
   * 不需要自己 clamp。
   */
  writeProxyScale: (x: number, y: number, z: number) => void
  /**
   * 【v1.10.0】外部源写入 proxyGroup 的 Y 轴旋转（弧度，rotate 模式专用入口）。
   *
   * 与 writeProxyPosition / writeProxyScale 对称，供 useModalAxisDrag 的
   * rotate 分支逐帧修改 proxyGroup 的朝向。
   *
   * 实现：用 THREE.Quaternion.setFromAxisAngle(UP, yawRad) 直接写 quaternion，
   * 绕过 Euler 分解——对万向锁完全免疫（延续 v1.9.0 策略）。
   * sanitize 中 rotate 模式分支已跳过 rotation.x/z 清零，不会反向干扰 quaternion。
   */
  writeProxyRotationY: (yawRad: number) => void
  /** 把 proxyGroup 的当前 transform 提交到 sceneStore（floor 用 round2/width/depth；prop 用 round2/x/y/z） */
  commitProxyToStore: () => void
  /**
   * 是否有 Gizmo 手柄正在被拖拽。外部拖拽源（useModalAxisDrag）的 pointerdown 收到
   * 事件后应先查此项 —— 若为 true，说明 TransformControls 已经接管这次事件，外部
   * 源必须静默放行（不拦截、不 preventDefault），避免"同时写 proxy"导致冲突。
   */
  isGizmoDragging: () => boolean
}

type EditableKind = 'floor' | 'prop'
type TransformMode = 'translate' | 'rotate' | 'scale'

const FLOOR_PROXY_THICKNESS = 0.02
const MIN_DIMENSION = 0.01

export function useTransformProxy(options: UseTransformProxyOptions): UseTransformProxyHandle {
  let activeSdk: ViewerSDK | null = null
  let scene: THREE.Scene | null = null
  let camera: THREE.PerspectiveCamera | null = null
  let domElement: HTMLElement | null = null
  let flyCameraController: FlyCameraControllerLike | null = null

  // 代理盒不可见，仅作为 TransformControls 的挂载锚点；彩色 AABB 线框由
  // BoundsHighlightRenderer 独占输出，避免重复渲染。
  let proxyGroup: THREE.Group | null = null
  let transformControls: TransformControls | null = null

  /**
   * 【v1.6.0 · B05】响应式联动清理句柄。
   *
   * 在 <code>trySetup()</code> 首次成功时注册：
   *   - watch(transformSpace) → 同步 tc.space（immediate: true）
   *   - watch(axisLock)       → 重跑 applyTransformMode，刷新 Gizmo 可视性
   *   - watch(activeTool)     → 重跑 applyTransformMode，切换 mode + 重算轴锁
   *
   * dispose 时必须调用所有 stop handle，避免跨 sdk 生命周期的重复订阅。
   */
  const watchStopHandles: Array<() => void> = []
  let reactiveLinksInstalled = false

  let isSyncingFromStore = false
  let isSyncingFromControls = false
  let wasFlyCameraEnabledBeforeDrag = false
  let activeSelectionKind: EditableKind | null = null
  let activeSelectionId: string | null = null

  /**
   * 【v1.6.0 · B04】拖拽开始瞬间的 proxyGroup 变换快照，用于 onObjectChange
   * 内部对非锁定轴做"重置回快照"的 delta 过滤兜底。
   *
   * 为什么需要：`tc.showX/Y/Z=false` 只隐藏 Gizmo 手柄，并不阻止底层 TransformControls
   * 在某些边界条件下仍然写入对象（也不能阻止未来的数值输入面板、MCP 直写等外部源）。
   * 与 snapshot 比较重置，是**最终保险**。参见 ADR-003 + EV-012。
   */
  const snapshotBeforeDrag = {
    posX: 0,
    posY: 0,
    posZ: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  }

  function captureSnapshot(): void {
    if (!proxyGroup) return
    snapshotBeforeDrag.posX = proxyGroup.position.x
    snapshotBeforeDrag.posY = proxyGroup.position.y
    snapshotBeforeDrag.posZ = proxyGroup.position.z
    snapshotBeforeDrag.rotX = proxyGroup.rotation.x
    snapshotBeforeDrag.rotY = proxyGroup.rotation.y
    snapshotBeforeDrag.rotZ = proxyGroup.rotation.z
    snapshotBeforeDrag.scaleX = proxyGroup.scale.x
    snapshotBeforeDrag.scaleY = proxyGroup.scale.y
    snapshotBeforeDrag.scaleZ = proxyGroup.scale.z
  }

  const onDraggingChanged = (event: { value?: unknown }): void => {
    const dragging = event.value === true

    if (dragging) {
      // B04: 拖拽开始时抓快照，供 objectChange 做 delta 过滤。
      captureSnapshot()
    }

    if (!flyCameraController) {
      if (!dragging) syncGizmoToIntent()
      return
    }

    if (dragging) {
      wasFlyCameraEnabledBeforeDrag = flyCameraController.isEnabled?.() ?? true
      flyCameraController.setEnabled(false)
      return
    }

    flyCameraController.setEnabled(wasFlyCameraEnabledBeforeDrag)

    // 【v3.0.2】拖拽期间 syncGizmoToIntent 因 isGizmoDragging() 被冻结。
    // 如果拖拽过程中用户按了 R/T 切换工具（或取消选中等），gizmoIntent 已经变了，
    // 但 effect 被 isGizmoDragging() 挡住没有执行。松手后 dragging 变 false，
    // 但 Vue watchEffect 不会因为"非 reactive 变量变化"重跑——必须在此手动触发一次。
    //
    // v3.0.1 曾因"旋转跳变"问题移除此调用，但根因是 sanitize 清零 yaw +
    // Euler 写入歧义（已在 v3.0.1 修复），与本调用无关。现在安全加回。
    syncGizmoToIntent()
  }

  /**
   * 【v1.6.0 · B04】根据当前 tc.mode + axisLock 把 proxyGroup 的非锁定轴重置回
   * <code>snapshotBeforeDrag</code>。
   *
   * 实现细节：
   * - tc 可能为 null（极早期），此时直接返回。
   * - lock===null（未锁）完全跳过，不做任何改动。
   * - rotate 模式下实际仅 Y 可旋转（typeAllowed 层已阻挡 X/Z 手柄），
   *   但这里仍对 lock!=='Y' 的情况把 rotation.x/z 压回 snapshot —
   *   作为真正的"外部源保险"。
   */
  function applyAxisLockDeltaFilter(): void {
    if (!transformControls || !proxyGroup) return
    const lock = options.axisLock.value
    if (lock === null) return

    const mode = transformControls.getMode()
    if (mode === 'translate') {
      if (lock !== 'X') proxyGroup.position.x = snapshotBeforeDrag.posX
      if (lock !== 'Y') proxyGroup.position.y = snapshotBeforeDrag.posY
      if (lock !== 'Z') proxyGroup.position.z = snapshotBeforeDrag.posZ
      return
    }
    if (mode === 'rotate') {
      if (lock !== 'X') proxyGroup.rotation.x = snapshotBeforeDrag.rotX
      if (lock !== 'Y') proxyGroup.rotation.y = snapshotBeforeDrag.rotY
      if (lock !== 'Z') proxyGroup.rotation.z = snapshotBeforeDrag.rotZ
      return
    }
    if (mode === 'scale') {
      if (lock !== 'X') proxyGroup.scale.x = snapshotBeforeDrag.scaleX
      if (lock !== 'Y') proxyGroup.scale.y = snapshotBeforeDrag.scaleY
      if (lock !== 'Z') proxyGroup.scale.z = snapshotBeforeDrag.scaleZ
    }
  }

  const onObjectChange = (): void => {
    if (isSyncingFromStore || !proxyGroup || !activeSelectionKind) return

    // B04: 先做轴锁 delta 过滤（外部源兜底），再交给既有 sanitize 钉死 kind 不变量。
    applyAxisLockDeltaFilter()

    // 【v1.9.0】在 sanitize 清零 rotation.x/z 之前，先用 quaternion 提取 yaw。
    // Gizmo 内部通常写 object.quaternion（或等效路径），Three.js 会同步到 rotation，
    // 但 Euler 'XYZ' 分解在 |y|→90° 附近会出现 rotation.x = ±π、rotation.y 符号翻转
    // 的歧义分解。如果先 sanitize 把 rotation.x/z 清零（会反向写回 quaternion），
    // 再读 rotation.y，就会拿到这个翻转后的值 → 线框 ±90° 来回抖。
    // 因此必须在 sanitize 之前就从当前的 quaternion（Gizmo 最原始写入）提取 yaw。
    const yaw = getYawFromQuaternion(proxyGroup.quaternion)

    sanitizeProxyTransform(activeSelectionKind)

    if (options.onLiveTransform && activeSelectionId) {
      options.onLiveTransform(
        activeSelectionKind,
        activeSelectionId,
        computeProxyAABB(proxyGroup, activeSelectionKind, yaw),
      )
    }
  }

  const onMouseUp = (): void => {
    if (isSyncingFromStore || !proxyGroup || !activeSelectionKind || !activeSelectionId) return
    commitProxyToStore()
  }

  function trySetup(): boolean {
    const sdk = options.sdk.value
    if (!sdk) return false

    if (activeSdk === sdk && scene && camera && domElement && proxyGroup && transformControls) {
      return true
    }

    const nextScene = sdk.getScene()
    const nextCamera = sdk.getCamera()
    const nextDomElement = sdk.getDomElement()
    const nextFlyCameraController = sdk
      .getSceneManager()
      ?.getCreativeModeManager()
      ?.getFlyCameraController() as FlyCameraControllerLike | null

    if (
      !nextScene ||
      !nextCamera ||
      !(nextCamera instanceof THREE.PerspectiveCamera) ||
      !nextDomElement ||
      !nextFlyCameraController
    ) {
      return false
    }

    dispose()

    activeSdk = sdk
    scene = nextScene
    camera = nextCamera
    domElement = nextDomElement
    flyCameraController = nextFlyCameraController

    // proxyGroup 不携带任何可视 mesh；其 position/rotation/scale 仅用作
    // TransformControls 的拖拽锚点，并在 mouseUp 时回写到 sceneStore。
    proxyGroup = new THREE.Group()
    proxyGroup.visible = false
    scene.add(proxyGroup)

    transformControls = new TransformControls(camera, domElement)
    transformControls.setSize(0.75)
    transformControls.addEventListener('dragging-changed', onDraggingChanged)
    transformControls.addEventListener('objectChange', onObjectChange)
    transformControls.addEventListener('mouseUp', onMouseUp)

    // three r169+：TransformControls 不再继承 Object3D，本体只是事件控制器；
    // 真正参与渲染的是它的 helper（TransformControlsRoot），需把 helper 加入 scene。
    const helper = transformControls.getHelper()
    helper.visible = false
    scene.add(helper)

    installReactiveLinks()

    return true
  }

  /**
   * 【v1.6.0 · B05 / v3.0.0 响应式重构】首次 trySetup 成功后注册响应式联动。
   *
   * v3.0.0 改造：
   *   原来由 3 个独立 watch 分别同步 tc.space / setMode+showAxes / helper.visible 等
   *   命令式属性，存在"多入口副作用"导致 select 态偶现 Gizmo 残留的 bug。
   *
   *   现在合并为单一 watchEffect（见 syncGizmoToIntent）：
   *     · GizmoIntent（computed 派生）声明"当前视觉应该是什么"
   *     · syncGizmoToIntent 把 intent 整体覆写到 tc，幂等无副作用残留
   *
   *   space 也被并入 intent，不再单独 watch；首帧由 watchEffect 自动覆盖。
   */
  function installReactiveLinks(): void {
    if (reactiveLinksInstalled) return
    reactiveLinksInstalled = true

    // 单一事实源：把 GizmoIntent 同步到 TransformControls
    watchStopHandles.push(installGizmoEffect())
  }

  function syncSelectedProxy(): void {
    if (isSyncingFromControls) return
    if (!trySetup() || !proxyGroup || !transformControls) return

    if (options.hasPendingSelection.value || options.activeTool.value === 'region-select') {
      clearProxy()
      return
    }

    const key = options.selectedConfigKey.value
    if (!key || key.kind === 'meta') {
      clearProxy()
      return
    }

    if (key.kind === 'floor') {
      const floor = options.sceneConfig.value.floor.find((item) => item.id === key.id)
      if (!floor) {
        clearProxy()
        return
      }
      syncFloorProxy(floor)
      attachProxy('floor', key.id)
      return
    }

    const prop = options.sceneConfig.value.prop.find((item) => item.id === key.id)
    if (!prop) {
      clearProxy()
      return
    }
    syncPropProxy(prop)
    attachProxy('prop', key.id)
  }

  function clearProxy(): void {
    // 【v3.0.0】响应式重构：detach + helper.visible 由 installGizmoEffect 唯一负责。
    // 这里只清"业务身份标识"，effect 检测到 selectedConfigKey 失效后自动 detach。
    //
    // 唯一例外：dispose 中仍需手动 detach（scene 即将销毁，effect 不会再触发）。
    activeSelectionKind = null
    activeSelectionId = null
  }

  function dispose(): void {
    clearProxy()

    // B05: 清理 transformSpace / axisLock / activeTool 的 watch 订阅，
    // 避免 sdk 热切换时造成"多套 tc 共享同一 watch"导致的跨实例写入。
    while (watchStopHandles.length > 0) {
      const stop = watchStopHandles.pop()
      stop?.()
    }
    reactiveLinksInstalled = false

    if (transformControls && scene) {
      // 【v3.0.0】dispose 是销毁路径，effect 已停（watchStopHandles 已清），
      // 必须手动 detach 兜底清理 helper 状态
      transformControls.detach()
      transformControls.removeEventListener('dragging-changed', onDraggingChanged)
      transformControls.removeEventListener('objectChange', onObjectChange)
      transformControls.removeEventListener('mouseUp', onMouseUp)
      scene.remove(transformControls.getHelper())
      transformControls.dispose()
    }
    transformControls = null

    if (proxyGroup && scene) {
      scene.remove(proxyGroup)
    }
    proxyGroup = null

    scene = null
    camera = null
    domElement = null
    flyCameraController = null
    activeSdk = null
    activeSelectionKind = null
    activeSelectionId = null
    isSyncingFromStore = false
    isSyncingFromControls = false
    wasFlyCameraEnabledBeforeDrag = false
  }

  function attachProxy(kind: EditableKind, id: string): void {
    if (!proxyGroup || !transformControls) return

    // 【v3.0.0】响应式重构：
    //   - 仅赋值业务身份标识；attach/setMode/show/visible/enabled 等命令式 API
    //     全部由 installGizmoEffect 的 watchEffect 单一驱动
    //   - sanitize 仍在此处显式调用：保证 attach 时 proxyGroup 已满足 kind 不变量
    activeSelectionKind = kind
    activeSelectionId = id
    sanitizeProxyTransform(kind)
  }

  function syncFloorProxy(floor: FloorConfigItem): void {
    if (!proxyGroup) return

    isSyncingFromStore = true
    proxyGroup.position.set(floor.position.x, floor.position.y, floor.position.z)
    // 用 Euler 路径写 yaw（与 TC attach 缓存机制兼容；quaternion 路径会引起时序竞态）
    proxyGroup.rotation.set(0, THREE.MathUtils.degToRad(floor.rotation?.y ?? 0), 0)
    proxyGroup.scale.set(
      Math.max(floor.dimensions.width, MIN_DIMENSION),
      FLOOR_PROXY_THICKNESS,
      Math.max(floor.dimensions.depth, MIN_DIMENSION),
    )
    isSyncingFromStore = false
  }

  function syncPropProxy(prop: PropConfigItem): void {
    if (!proxyGroup) return

    isSyncingFromStore = true
    proxyGroup.position.set(prop.position.x, prop.position.y, prop.position.z)
    proxyGroup.rotation.set(0, THREE.MathUtils.degToRad(prop.rotation.y), 0)
    proxyGroup.scale.set(
      Math.max(prop.dimensions.x, MIN_DIMENSION),
      Math.max(prop.dimensions.y, MIN_DIMENSION),
      Math.max(prop.dimensions.z, MIN_DIMENSION),
    )
    isSyncingFromStore = false
  }

  /* ============================================================
   * 【v3.0.0】Gizmo 视觉状态单一事实源（响应式派生 + 单 effect）
   *
   * 设计动机（修复历史 bug：select 态下偶发出现 rotate 圆环）：
   *   旧架构中 TransformControls 的 attach/setMode/showX/Y/Z/helper.visible
   *   分散在 attachProxy / clearProxy / applyTransformMode / watch(activeTool)
   *   多处调用，且 three.js 的 attach 本身会副作用地把 helper.visible 设为 true。
   *   "靠每个入口记得调收尾"是约定式正确性，新增入口/复杂时序极易漏。
   *
   * 新架构：
   *   1. computeGizmoIntent() 是纯函数 computed，把所有 reactive source 派生为
   *      声明式视觉意图（hidden / visible + mode + axes + space）
   *   2. installGizmoEffect() 内的 watchEffect 是 TransformControls 命令式 API
   *      的唯一调用入口；intent 变化时整体重算并落到 tc 上
   *   3. 业务代码（attachProxy / setTool / etc）只改 reactive source，不直接碰 tc
   *
   * 与拖拽流程的兼容：
   *   - 拖拽期间 onObjectChange 仍读 transformControls.getMode()（由 effect 写入）
   *   - 拖拽期间外部源（useModalAxisDrag）写 proxyGroup transform 不入 intent 依赖
   *   - intent 仅由"工具/选中/轴锁/坐标系"等离散状态决定，拖拽不会让 intent 抖动
   * ============================================================ */

  type GizmoIntent =
    | { kind: 'hidden' }
    | {
        kind: 'visible'
        mode: TransformMode
        showX: boolean
        showY: boolean
        showZ: boolean
        space: TransformSpace
      }

  const gizmoIntent = computed<GizmoIntent>(() => {
    // 任何"无目标可操作"的场景一律 hidden（语义最严，避免 Gizmo 残留）
    if (options.hasPendingSelection.value) return { kind: 'hidden' }

    const tool = options.activeTool.value
    if (tool === 'select' || tool === 'region-select' || tool === 'face-pick') {
      return { kind: 'hidden' }
    }

    const key = options.selectedConfigKey.value
    if (!key || key.kind === 'meta') return { kind: 'hidden' }

    // 校验选中 id 仍存在于场景（删除/undo 可能让 id 失效）
    const cfg = options.sceneConfig.value
    const exists =
      key.kind === 'floor'
        ? cfg.floor.some((f) => f.id === key.id)
        : cfg.prop.some((p) => p.id === key.id)
    if (!exists) return { kind: 'hidden' }

    const mode = resolveTransformMode(key.kind, tool)
    const axes = resolveAxesShow(key.kind, mode, options.axisLock.value)
    return {
      kind: 'visible',
      mode,
      showX: axes.showX,
      showY: axes.showY,
      showZ: axes.showZ,
      space: options.transformSpace.value,
    }
  })

  /**
   * 把 GizmoIntent 落到 TransformControls 命令式 API 的唯一入口。
   *
   * 设计原则：
   *   · 幂等：每次完整覆盖所有相关属性（不依赖"上次状态没动过"的假设）
   *   · 单源：本函数是 transformControls.{attach,detach,setMode,show*,enabled,getHelper().visible,space} 的唯一调用方
   *   · 防抖：拖拽期间 (isGizmoDragging) 跳过 reattach，避免拖到一半被 detach
   */
  function syncGizmoToIntent(): void {
    if (!transformControls || !proxyGroup) return

    // 【关键】必须在任何 early return 之前读取 gizmoIntent.value！
    // Vue watchEffect 只追踪每次执行中实际被读取的 reactive 变量。
    // 如果 isGizmoDragging() 分支提前 return 而没有读 gizmoIntent，
    // 后续 gizmoIntent 变化将不再触发 effect —— 导致"之后无法切换模式"的 bug。
    const intent = gizmoIntent.value
    const helper = transformControls.getHelper()
    const tc = transformControls

    // 拖拽中冻结 Gizmo 视觉状态：本次拖拽完成（mouseUp）后由 onDraggingChanged
    // 手动调一次 syncGizmoToIntent 补上被冻结的变化。
    if (isGizmoDragging()) return

    if (intent.kind === 'hidden') {
      // 已经处于 hidden 状态时跳过，避免无谓 detach（detach 内部也会触发 object-changed 事件链）
      if (tc.object === undefined && !helper.visible && !tc.enabled) return
      tc.detach()
      helper.visible = false
      tc.enabled = false
      return
    }

    /* ============================================================
     * visible 分支：diff-based 写入（v3.0.1）
     *
     * 重要：每个 setter 在 three.js r169 TransformControls 中都是 defineProperty 的
     * setter，会派发 'change' / 'object-changed' 等内部事件，并重新计算 helper 子对象
     * 的位置/姿态。重复设置即使值不变，也可能让 helper 视觉抖动（已观察到拖拽
     * commit 后 setMode 重复调用导致线框朝向跳变）。
     *
     * 改为只在值真的变化时写入。
     * ============================================================ */

    if (tc.object !== proxyGroup) {
      tc.attach(proxyGroup)
    }
    if (tc.getMode() !== intent.mode) {
      tc.setMode(intent.mode)
    }
    if (tc.showX !== intent.showX) tc.showX = intent.showX
    if (tc.showY !== intent.showY) tc.showY = intent.showY
    if (tc.showZ !== intent.showZ) tc.showZ = intent.showZ
    if (tc.space !== intent.space) tc.space = intent.space
    if (!tc.enabled) tc.enabled = true
    if (!helper.visible) helper.visible = true
  }

  function installGizmoEffect(): () => void {
    return watchEffect(syncGizmoToIntent)
  }

  function sanitizeProxyTransform(kind: EditableKind): void {
    if (!proxyGroup) return

    if (kind === 'floor') {
      // 【v3.0.1 修复】floor 仅清零 rotation.x/z，保留 yaw。
      // 注意：Three.js Euler setter 即使写入相同值也会触发 onChange → quaternion 重算，
      // 因此必须加条件守卫避免不必要的触发。
      const currentMode = transformControls?.getMode()
      if (currentMode !== 'rotate') {
        if (proxyGroup.rotation.x !== 0) proxyGroup.rotation.x = 0
        if (proxyGroup.rotation.z !== 0) proxyGroup.rotation.z = 0
      }
      proxyGroup.scale.x = Math.max(Math.abs(proxyGroup.scale.x), MIN_DIMENSION)
      proxyGroup.scale.y = FLOOR_PROXY_THICKNESS
      proxyGroup.scale.z = Math.max(Math.abs(proxyGroup.scale.z), MIN_DIMENSION)
      return
    }

    // 【v1.9.0】prop rotate 模式下不清零 rotation.x/z：
    // Gizmo rotate 手柄（showY only）理论上只写绕 Y 的旋转，但 Three.js 内部通过
    // quaternion → Euler 分解，在越过 |y|→90° 附近时 Euler 分解可能给 x/z 赋极小的
    // 非零值（浮点噪声）。如果此时把 x/z 清零，会反向写回 quaternion，破坏 Gizmo
    // 本帧写入的累积四元数 → 下一帧 Gizmo 从被干扰的起点继续累加 → 最终 commit 时
    // getYawFromQuaternion 读出的 yaw 与最后一帧 live 的 yaw 出现偏差。
    // rotate 模式下 Gizmo 自身已限制只绕 Y，不需要外部 sanitize 兜底。
    const currentMode = transformControls?.getMode()
    if (currentMode !== 'rotate') {
      if (proxyGroup.rotation.x !== 0) proxyGroup.rotation.x = 0
      if (proxyGroup.rotation.z !== 0) proxyGroup.rotation.z = 0
    }
    proxyGroup.scale.x = Math.max(Math.abs(proxyGroup.scale.x), MIN_DIMENSION)
    proxyGroup.scale.y = Math.max(Math.abs(proxyGroup.scale.y), MIN_DIMENSION)
    proxyGroup.scale.z = Math.max(Math.abs(proxyGroup.scale.z), MIN_DIMENSION)
  }

  function commitProxyToStore(): void {
    if (!proxyGroup) return
    const kind = activeSelectionKind
    const id = activeSelectionId
    if (!kind || !id) return

    isSyncingFromControls = true
    try {
      if (kind === 'floor') {
        const currentFloor = options.sceneConfig.value.floor.find((item) => item.id === id)
        if (!currentFloor) return

        options.updateFloor(id, {
          position: {
            x: round2(proxyGroup.position.x),
            y: round2(proxyGroup.position.y),
            z: round2(proxyGroup.position.z),
          },
          dimensions: {
            width: round2(Math.max(Math.abs(proxyGroup.scale.x), MIN_DIMENSION)),
            depth: round2(Math.max(Math.abs(proxyGroup.scale.z), MIN_DIMENSION)),
          },
          rotation: {
            // 与 prop 保持一致：从 quaternion 提取 yaw → 转度数 → 归一化到 [0, 360)
            y: normalizeRotationY(
              round2(THREE.MathUtils.radToDeg(getYawFromQuaternion(proxyGroup.quaternion))),
            ),
          },
        })
        return
      }

      options.updateProp(id, {
        position: {
          x: round2(proxyGroup.position.x),
          y: round2(proxyGroup.position.y),
          z: round2(proxyGroup.position.z),
        },
        dimensions: {
          x: round2(Math.max(Math.abs(proxyGroup.scale.x), MIN_DIMENSION)),
          y: round2(Math.max(Math.abs(proxyGroup.scale.y), MIN_DIMENSION)),
          z: round2(Math.max(Math.abs(proxyGroup.scale.z), MIN_DIMENSION)),
        },
        rotation: {
          // 【v1.9.0】不直接用 rotation.y（Euler 'XYZ' 分解可能翻转），
          // 从 quaternion 提取绕 Y 的 yaw → 转度数 → 归一化到 [0, 360)。
          y: normalizeRotationY(
            round2(THREE.MathUtils.radToDeg(getYawFromQuaternion(proxyGroup.quaternion))),
          ),
        },
      })
    } finally {
      queueMicrotask(() => {
        isSyncingFromControls = false
      })
    }
  }

  /* ==============================================================
   * 【v1.7.0】对外原语实现（供外部拖拽源如 useModalAxisDrag 调用）
   * ============================================================== */

  function rollbackToSnapshot(): void {
    if (!proxyGroup) return
    proxyGroup.position.set(
      snapshotBeforeDrag.posX,
      snapshotBeforeDrag.posY,
      snapshotBeforeDrag.posZ,
    )
    proxyGroup.rotation.set(
      snapshotBeforeDrag.rotX,
      snapshotBeforeDrag.rotY,
      snapshotBeforeDrag.rotZ,
    )
    proxyGroup.scale.set(
      snapshotBeforeDrag.scaleX,
      snapshotBeforeDrag.scaleY,
      snapshotBeforeDrag.scaleZ,
    )

    // 回滚后也让 BoundsHighlightRenderer 复位（不然线框卡在半拖状态）
    if (options.onLiveTransform && activeSelectionKind && activeSelectionId) {
      options.onLiveTransform(
        activeSelectionKind,
        activeSelectionId,
        computeProxyAABB(
          proxyGroup,
          activeSelectionKind,
          getYawFromQuaternion(proxyGroup.quaternion),
        ),
      )
    }
  }

  /**
   * 外部源写入 proxyGroup 的新 position，然后复用 onObjectChange 链路
   * （sanitize + onLiveTransform），保证与 Gizmo 拖拽视觉一致。
   */
  function writeProxyPosition(x: number, y: number, z: number): void {
    if (!proxyGroup) return
    proxyGroup.position.set(x, y, z)
    // 不走 applyAxisLockDeltaFilter：外部源自己已经锁轴了（只改锁定轴），
    // 再过滤会把刚写进去的 Δ 又清回 snapshot → 完全不动。
    // 仅走 sanitize（钉 floor rotation=0 / scale 正数）+ onLiveTransform。
    if (activeSelectionKind) {
      sanitizeProxyTransform(activeSelectionKind)
      if (options.onLiveTransform && activeSelectionId) {
        options.onLiveTransform(
          activeSelectionKind,
          activeSelectionId,
          computeProxyAABB(
            proxyGroup,
            activeSelectionKind,
            getYawFromQuaternion(proxyGroup.quaternion),
          ),
        )
      }
    }
  }

  /**
   * 【v1.8.0 · P2】外部源写入 proxyGroup 的新 scale（与 writeProxyPosition 对称）。
   *
   * 复用 sanitize：
   *   · floor 的 scale.y 会被钉为 FLOOR_PROXY_THICKNESS（外部源传什么无所谓）
   *   · scale.x/z 的绝对值会被 Math.max(|v|, MIN_DIMENSION) 钉下限，
   *     避免过中心翻为负值镜像（PRD §2.2 第 4 条验收点）
   *
   * 外部源（useModalAxisDrag scale 分支）应该：
   *   1) snapshot 时记住 baseScale = proxyGroup.scale.clone()
   *   2) 每帧算 factor = distNow / distStart（或退化线性）
   *   3) 仅在锁定轴上乘 factor：nx = baseX * (lock==='X' ? factor : 1), ...
   *   4) 调用本函数 writeProxyScale(nx, ny, nz)
   * sanitize 会负责最后的 clamp 与 floor 薄片钉死。
   */
  function writeProxyScale(x: number, y: number, z: number): void {
    if (!proxyGroup) return
    proxyGroup.scale.set(x, y, z)
    if (activeSelectionKind) {
      sanitizeProxyTransform(activeSelectionKind)
      if (options.onLiveTransform && activeSelectionId) {
        options.onLiveTransform(
          activeSelectionKind,
          activeSelectionId,
          computeProxyAABB(
            proxyGroup,
            activeSelectionKind,
            getYawFromQuaternion(proxyGroup.quaternion),
          ),
        )
      }
    }
  }

  /** 复用 buffer，避免每帧分配 */
  const _yAxis = new THREE.Vector3(0, 1, 0)
  const _rotQuat = new THREE.Quaternion()

  /**
   * 【v1.10.0】外部源写入 proxyGroup 的 Y 轴旋转（弧度）。
   *
   * 直接用 quaternion 写绕 Y 旋转，不经过 Euler（v1.9.0 策略延续）。
   * sanitize 中 rotate 模式分支已跳过 rotation.x/z 清零，不会反向干扰 quaternion。
   */
  function writeProxyRotationY(yawRad: number): void {
    if (!proxyGroup) return
    _rotQuat.setFromAxisAngle(_yAxis, yawRad)
    proxyGroup.quaternion.copy(_rotQuat)
    if (activeSelectionKind) {
      sanitizeProxyTransform(activeSelectionKind)
      if (options.onLiveTransform && activeSelectionId) {
        options.onLiveTransform(
          activeSelectionKind,
          activeSelectionId,
          computeProxyAABB(proxyGroup, activeSelectionKind, yawRad),
        )
      }
    }
  }

  function getProxyGroup(): THREE.Group | null {
    return proxyGroup
  }

  function getActiveSelection(): { kind: EditableKind; id: string } | null {
    if (!activeSelectionKind || !activeSelectionId) return null
    return { kind: activeSelectionKind, id: activeSelectionId }
  }

  function isGizmoDragging(): boolean {
    if (!transformControls) return false
    // three r169 TransformControls 把 dragging 状态暴露在本体上（原本内部属性，
    // 被 dragging-changed 事件读取）。这里直接读本体即可。
    return (transformControls as unknown as { dragging?: boolean }).dragging === true
  }

  return {
    trySetup,
    syncSelectedProxy,
    clearProxy,
    dispose,
    // v1.7.0 对外原语
    getProxyGroup,
    getActiveSelection,
    captureSnapshot,
    rollbackToSnapshot,
    writeProxyPosition,
    writeProxyScale,
    writeProxyRotationY,
    commitProxyToStore,
    isGizmoDragging,
  }
}

function resolveTransformMode(kind: EditableKind, tool: ToolType): TransformMode {
  void kind
  if (tool === 'scale') return 'scale'
  if (tool === 'rotate') return 'rotate'
  return 'translate'
}

/**
 * 【v3.0.0】纯函数：根据 kind × mode × axisLock 计算 Gizmo 应显示哪几根轴。
 *
 * 双层约束（与原 applyTransformMode 内部逻辑等价，纯函数化以便单测）：
 *   1. typeAllowed：由 kind / mode 决定的"天然合法轴"
 *      - floor   translate : X/Y/Z          （Y 允许上下微调避免 z-fighting）
 *      - floor   rotate    : 仅 Y           （只允许绕 Y）
 *      - floor   scale     : X/Z            （无 height 字段）
 *      - prop    translate : X/Y/Z
 *      - prop    rotate    : 仅 Y           （只暴露 Y 旋转到 rotation.y）
 *      - prop    scale     : X/Y/Z
 *   2. lock 过滤：lock===null → 不收窄；lock==='X'/'Y'/'Z' → 只保留对应轴
 *
 * 最终公式：showAxis = typeAllowed && (lock === null || lock === axis)
 */
function resolveAxesShow(
  kind: EditableKind,
  mode: TransformMode,
  lock: AxisLock,
): { showX: boolean; showY: boolean; showZ: boolean } {
  const lockAllowX = lock === null || lock === 'X'
  const lockAllowY = lock === null || lock === 'Y'
  const lockAllowZ = lock === null || lock === 'Z'

  // typeAllowed
  let typeAllowX: boolean
  let typeAllowY: boolean
  let typeAllowZ: boolean

  if (mode === 'rotate') {
    // 任意 kind 的 rotate 模式都仅 Y（业务约束）
    typeAllowX = false
    typeAllowY = true
    typeAllowZ = false
  } else if (kind === 'floor' && mode === 'scale') {
    // floor 没有 height 字段
    typeAllowX = true
    typeAllowY = false
    typeAllowZ = true
  } else {
    // floor translate / prop translate / prop scale
    typeAllowX = true
    typeAllowY = true
    typeAllowZ = true
  }

  return {
    showX: typeAllowX && lockAllowX,
    showY: typeAllowY && lockAllowY,
    showZ: typeAllowZ && lockAllowZ,
  }
}

/**
 * 按 proxyGroup 的当前 position+scale+rotation 推算 AABB（X/Z + Y + rotationY）。
 *
 * Y 轴语义对齐 Viewport.vue 中的 floorToAABB / propToAABB：
 *   minY = position.y（底面），maxY = position.y + |scale.y|（顶面）
 * - prop: scale.y 为 prop 真实高度
 * - floor: scale.y 被 sanitizeProxyTransform 钉死为 FLOOR_PROXY_THICKNESS (0.02)，
 *   故拖动期间也是贴地薄框，与静止时 floorToAABB 输出一致，避免 BoundsHighlightRenderer
 *   因缺少 Y 字段回退到默认 +1m 高度。
 *
 * rotationY 跟手输出，让 BoundsHighlightRenderer 的 OBB 高亮框在 prop rotate 拖动
 * 时实时跟随；translate / scale 时保持当前朝向。
 * 注意：minX/maxX/minZ/maxZ 仍按"轴对齐 + scale 投影"算（不绕 rotation 重新拟合），
 * 与 SelectionAABB 的契约保持一致——OBB 通过 group.rotation.y 在渲染层呈现。
 *
 * 【v1.9.0】yaw 参数必须由调用方用 getYawFromQuaternion(group.quaternion) 预先算好
 * 传入，禁止在本函数内读 group.rotation.y（Euler 'XYZ' 分解在 |y|→90° 附近会翻转，
 * 导致 rotate 拖动时线框±90° 来回抖）。详见 onObjectChange 里的时序注释。
 */
function computeProxyAABB(group: THREE.Group, kind: EditableKind, yaw: number): LiveProxyAABB {
  void kind
  const halfW = Math.abs(group.scale.x) / 2
  const halfD = Math.abs(group.scale.z) / 2
  return {
    minX: group.position.x - halfW,
    maxX: group.position.x + halfW,
    minZ: group.position.z - halfD,
    maxZ: group.position.z + halfD,
    minY: group.position.y,
    maxY: group.position.y + Math.abs(group.scale.y),
    rotationY: yaw,
  }
}

