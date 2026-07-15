<!--
  Viewport — 3D 视口容器，双引擎互斥切换

  两个引擎：
  1. SceneEngine（本地栅格占位）— 未加载场景时
  2. ViewerSDK（真实高斯泼溅场景，mode='creative'）— 已加载场景时

  切换信号：sceneStore.sdkSceneUrl（null → SceneEngine；有值 → ViewerSDK）

  EV-002 三组清理点（每次切换必须全部执行）：
  - 加载阶段：setupXxx / teardownXxx
  - 每帧循环：SceneEngine.stop 停 rAF；ViewerSDK.dispose 停 SceneManager 的 rAF
  - 全局监听：SceneEngine.dispose 清 ResizeObserver/OrbitControls；ViewerSDK.dispose 清 EventManager

  EV-001 渲染循环必须显式调用：sdk.init() 不会自动启动，必须 sdk.animate()

  @changelog
  | 版本   | 变更说明                                                          | 关联                                                                 |
  | v0.1.0 | 初始实现：Three.js 栅格视口                                        | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design.md §3.3 |
  | v1.0.0 | 双引擎互斥切换：未加载 → SceneEngine；已加载 → ViewerSDK（creative 模式）；sdk.init 失败时兜底调 unloadScene + 回写 lastLoadError | REQ: 20260422-splat-studio-meta加载 TECH: 04_design_tech-design.md §3.4.2 & ADR-001/003/005 |
  | v2.0.0 | SelectionBridge：SDK 选区事件 → Store 桥接；editorStore.activeTool → SDK setTool 同步；pendingSelection 清空时通知 SDK cancelSelection | REQ: 20260423-splat-studio-region-selection TECH: 04_design_tech-design.md §3.3.5 |
  | v2.1.0 | 新增 watch(cancelSelectionTick) bridge，覆盖 dragging 态（pendingSelection 同值赋值无法触发 watch 的问题） | REQ: 分层治理 / 键盘监听分层 EVOLVE: 全局快捷键归宿主 |
  | v2.2.0 | setupSelectionBridge 新增 onSelectionStateChange 订阅，把 SDK 状态机（idle/dragging/committed）中的 dragging 态反射到 sceneStore.isSelectionDragging | REQ: 分层治理 / ESC 双档语义 |
  | v2.3.0 | 收窄 SelectionBridge 的 committed 回调契约；teardownViewerSDK 增加 pendingSelection / isSelectionDragging 兜底归零，避免场景切换后宿主状态残留 | REQ: 分层治理 / ESC 双档语义 BUGFIX: 桥接契约与 teardown 收口 |
  | v2.4.0 | watch(pendingSelection) 新增自动提交分支：按 pendingCreateKind 调 commitPendingAsFloor/Prop；teardownViewerSDK 补 clearPendingCreateKind 兜底（RISK-DS005） | REQ: 20260427-创建驱动标注 TECH: 04_design_tech-design.md §3.3.2 ADR-002 |
  | v2.5.0 | region-select 工具激活时容器加 cursor: crosshair 十字光标（含 SDK 后续 append 的 canvas 通过 :deep 选择器穿透）；填补"创建意图无视觉光标反馈"的 PRD 假设盲区 | REQ: 20260427-创建驱动标注 BUGFIX: 原 PRD 错误假设 SDK 已实现光标切换，实际工程 0 处 cursor:crosshair |
  | v3.0.0 | 框选桥接迁移到 H5 本地 useSelection：移除 SDK SelectionBridge / setTool / getSelectionManager 依赖，改用本地 SelectionManager + BoundsHighlightRenderer + FlyCameraController 协同 | REQ: 20260427-框选迁移H5 TECH: 04_design_tech-design.md §3.4.8 |
  | v3.1.0 | 新增 H5 本地代理编辑盒 + TransformControls：选中 floor/prop 时显示 proxy box，默认进入平移 gizmo；框选态与 gizmo 态互斥，拖拽期间禁用 FlyCamera | REQ: 20260427-框选迁移H5 TECH: proxy-box implementation |
  | v3.2.0 | 拖拽 Gizmo 时彩色 AABB 线框实时跟手：透传 onLiveTransform 回调 → selection.highlightAABB；mouseUp 后由 watch(sceneConfig) 兜底刷新 | REQ: 20260427-框选迁移H5 EVOLVE: Gizmo 拖拽视觉跟手 |
  | v3.3.0 | 新增 watch(focusRequestTick) 相机聚焦：双击 HierarchyPanel 行 → 计算目标 AABB → 用 setCameraState 在 ~400ms 内缓动飞向目标（保留当前 yaw，pitch 固定俯视 -25°）；FlyCameraController 在过渡中临时禁用避免按键干扰 | REQ: 20260428-h5双击聚焦 |
  | v3.4.0 | 向 ViewportOverlay 注入 getCameraQuaternion 回调，统一暴露双引擎（SceneEngine / ViewerSDK）的相机姿态给左下角 AxesGizmo | REQ: 替换左下角无效坐标显示为方向 gizmo (h5) |
  | v3.5.0 | onSceneReady 挂自动 bounds 回填：computeBoundsResult(nextSdk) 算真实 X/Z AABB → sceneStore.applyAutoBoundsIfDefault（仅默认值才覆盖，保护用户手填）；watch(recomputeBoundsTick) 响应 InspectorPanel 重算按钮 → applyAutoBoundsForce 强制覆盖。失败路径不再静默：改用 source/reason/hitCount 输出 console 诊断 + 通过 sceneStore.setLastBoundsComputeStatus 反馈到 UI；失败时调 dumpSceneTree 打印 THREE.Scene 结构辅助排查 | REQ: 20260428-bounds 自动回填 |
  | v3.6.0 | 集成 useOrthoCamera：watch(cameraMode) → 调 switchView/restoreView 切换标准方向视角（仅旋转朝向不改位置）；teardownViewerSDK 补 restoreView 兜底 | REQ: 正交视角切换 |
  | v3.7.0 | B11 (REQ 20260506-三模式变换)：挂载 ViewportToolbar（与 ViewportOverlay 同级，pointer-auto 独立浮动；三模式按钮 + 坐标系 toggle 的鼠标入口）| REQ: 20260506-三模式变换 TECH: 05_design_tech.md §3.5.1 ADR-001 |
  | v3.8.0 | PoC 收口（REQ 20260506-splat-studio-modal-axis-drag P1）：useModalAxisDragPoC → 正式版 useModalAxisDrag；通过 useTransformProxy 暴露的 snapshot/writeProxy/commit/rollback 原语走 proxyGroup 同一条链路（EV-012 单一事实源）；新增 ESC/右键取消、Gizmo 手柄优先级、FlyCamera drag 期间禁用 | REQ: 20260506-splat-studio-modal-axis-drag TECH: PRD §5.1 |
  | v3.9.0 | P2（REQ 20260506-splat-studio-modal-axis-drag P2）：向 useModalAxisDrag 透传 editorStore.transformSpace，打通 translate 模式的 world/local 坐标系切换与 scale 模式入口 | REQ: 20260506-splat-studio-modal-axis-drag TECH: PRD §2.1 §2.2 |
  | v3.10.0 | P2 UI 反馈：scale 锁轴拖拽暴露 `scaleDashedLine` ref 透传给 ViewportOverlay，overlay 侧渲染白色虚线（起点=线框原点投影冻结、终点=鼠标 CSS）；useModalAxisDrag 内部新增双向箭头 cursor | REQ: 20260506-splat-studio-modal-axis-drag（UI 反馈增强）PRD §2.6 |
  | v3.10.1 | 虚线跟手修复：回滚向 ViewportOverlay 传 `scaleDashedLine` prop 的做法；虚线改由 useModalAxisDrag 内部命令式 DOM 管理（createElementNS 挂到 container），和 cursor 同步写入，消除 Vue 响应式 microtask 带来的 1 帧滞后 | REQ: 20260506-splat-studio-modal-axis-drag（虚线跟手修复）|
  | v3.10.2 | 联动 useModalAxisDrag v1.2.2：虚线实现从 SVG setAttribute 再次升级为 HTML div + CSS transform（compositor 层合成，和 cursor 同级同步）；同时 scale 算法 delta 线性化，消除 pointerdown 瞬间跳变。本组件无直接改动（纯联动） | REQ: 20260506-splat-studio-modal-axis-drag（虚线跟手 v2 + scale 无跳变）|
  | v3.11.0 | Prop 正面朝向指定（facePicking 中间态）：watch(pendingSelection) 的 prop 分支改为进入 facePicking（先 computeDefaultFaceIndex，后 enterFacePicking）；挂载 useFacePicker；watch(activeTool) 新增 CL-4 切工具完全放弃清理；watch(pendingFaceOBB) 新增同步线框显示；syncSelectedConfigHighlight 优先级提升 facePicking 期间保持 OBB 黄色线框；teardownViewerSDK 补 clearFacePicking 兜底 | REQ: 20260508-prop正面朝向指定 TECH: 04_design_tech-design.md §3.6 §3.7.2 |
  | v3.12.0 | 正交视角优化：useOrthoCamera v2.1.0 集成（飞到场景中心 + 标准朝向 + 禁用 FlyCamera）；向 useOrthoCamera 注入 getSceneBounds（从 sceneStore.sceneConfig.bounds 读取）；teardownViewerSDK 新增 orthoCamera.cancelAnimation() 防止缓动残留 rAF | REQ: 正交视角切换（全景飞入优化） |
  | v3.13.0 | 集成 usePersistentHighlight composable：onSceneReady 后启动已标实体常驻线框渲染（floor+prop 全量半透明 OBB，与选中态 excludeIds 互斥），teardown 时释放 WebGL 资源；floorToAABB/propToAABB 下沉到 aabb-converters.ts 共享 | REQ: 大场景标注辅助 |


  @author v_djlzhou
-->
<script setup lang="ts">
import { ref, shallowRef, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import * as THREE from 'three'
import { lightModule, ViewerSDK } from '@tencent/viewer-sdk'
import { SceneEngine } from '../../engine/SceneEngine'
import { useSelection, useFacePicker } from '../../composables/useSelection'
import { useTransformProxy } from '../../composables/useTransformProxy'
import { useModalAxisDrag } from '../../composables/useModalAxisDrag'
import { useOrthoCamera } from '../../composables/useOrthoCamera'
import { usePersistentHighlight } from '../../composables/usePersistentHighlight'
import { useSceneStore, LoadSceneError } from '../../stores/scene'
import { useHistoryStore } from '../../stores/history'
import { ReplaceEntityCommand } from '../../commands/ReplaceEntityCommand'

import type { SelectionAABB } from '../../stores/scene'
import { useEditorStore } from '../../stores/editor'
import ViewportOverlay from './ViewportOverlay.vue'
import ViewportToolbar from './ViewportToolbar.vue'
import type { FloorConfigItem, PropConfigItem } from '../../types/scene-config'
import { computeBoundsResult, describeBoundsReason, dumpSceneTree } from '../../utils/sdkSceneBounds'
import { floorToAABB, propToAABB } from '../../composables/useSelection/aabb-converters'
import { InsertEntityCommand } from '../../commands/InsertEntityCommand'
import { computeDefaultFaceIndex, type FaceIndex } from '../../utils/facePickingMath'
import { easeInOutCubic } from '../../utils/easing'

const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)
const sceneStore = useSceneStore()
const editorStore = useEditorStore()
const historyStore = useHistoryStore()

const isRegionSelectActive = computed(() => editorStore.activeTool === 'region-select')

let engine: SceneEngine | null = null
const sdkRef = shallowRef<ViewerSDK | null>(null)

const selection = useSelection({
  sdk: sdkRef,
  enabled: isRegionSelectActive,
  onCommitted: (aabb: SelectionAABB) => {
    sceneStore.setPendingSelection(aabb)
  },
  onStateChange: (state) => {
    sceneStore.setSelectionDragging(state === 'dragging')
    // 开始拖拽框选时取消当前选中（不应在框选进行中保留上一个线框的聚焦）
    if (state === 'dragging') sceneStore.clearSelection()
  },
})

/**
 * v6.0.0: Gizmo 拖拽前的快照（mouseDown 时由 onDraggingChanged 抓取）。
 * mouseUp 时与 commit 后的结果比较，生成一条 ReplaceEntityCommand 进入 undo 栈。
 */
const gizmoDragBeforeSnapshot = shallowRef<{
  kind: 'floor' | 'prop'
  data: FloorConfigItem | PropConfigItem
} | null>(null)

const transformProxy = useTransformProxy({
  sdk: sdkRef,
  activeTool: computed(() => editorStore.activeTool),
  selectedConfigKey: computed(() => sceneStore.selectedConfigKey),
  sceneConfig: computed(() => sceneStore.sceneConfig),
  hasPendingSelection: computed(() => sceneStore.hasPendingSelection),
  // B08 (REQ 20260506-三模式变换)：打通 editorStore.axisLock / transformSpace
  //   → useTransformProxy 的双链路（UI 收窄 + delta 过滤）+ tc.space 同步。
  axisLock: computed(() => editorStore.axisLock),
  transformSpace: computed(() => editorStore.transformSpace),
  updateFloor: (id: string, patch: Partial<FloorConfigItem>) => {
    // v6.0.0: mouseUp → commitProxyToStore 走此回调。
    // store 写入后，与 before 快照比较构造 Command 推入 undo 栈。
    const before = gizmoDragBeforeSnapshot.value
    sceneStore.updateFloor(id, patch)
    if (before && before.kind === 'floor') {
      const after = sceneStore.getFloorSnapshot(id)
      if (after) {
        historyStore.pushExecuted(
          new ReplaceEntityCommand(
            sceneStore,
            { kind: 'floor', data: before.data as FloorConfigItem },
            { kind: 'floor', data: after },
            `变换 ${(before.data as FloorConfigItem).name || before.data.id}`,
          ),
        )
      }
      gizmoDragBeforeSnapshot.value = null
    }
  },
  updateProp: (id: string, patch: Partial<PropConfigItem>) => {
    const before = gizmoDragBeforeSnapshot.value
    sceneStore.updateProp(id, patch)
    if (before && before.kind === 'prop') {
      const after = sceneStore.getPropSnapshot(id)
      if (after) {
        historyStore.pushExecuted(
          new ReplaceEntityCommand(
            sceneStore,
            { kind: 'prop', data: before.data as PropConfigItem },
            { kind: 'prop', data: after },
            `变换 ${(before.data as PropConfigItem).name || before.data.id}`,
          ),
        )
      }
      gizmoDragBeforeSnapshot.value = null
    }
  },
  // 拖拽 Gizmo 期间，让 BoundsHighlightRenderer 输出的彩色 AABB 线框跟手实时移动；
  // mouseUp 后 store 会被回写，watch(sceneConfig) 会再次走 syncSelectedConfigHighlight 兜底刷新。
  onLiveTransform: (_kind, _id, aabb) => {
    selection.highlightAABB(aabb, _kind)
  },
})

const orthoCamera = useOrthoCamera({
  sdk: sdkRef,
  getSceneBounds: () => {
    const b = sceneStore.sceneConfig.bounds
    return { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, minY: b.minY, maxY: b.maxY }
  },
})

// v3.13.0：已标实体常驻线框（持久高亮）
const persistentHighlight = usePersistentHighlight({ sdk: sdkRef })

/**
 * 锁轴后屏幕拖拽（REQ 20260506-splat-studio-modal-axis-drag）— 正式版 P1。
 *
 * 与 useTransformProxy 是**互补关系**，不是替代：
 *   · Gizmo（useTransformProxy）：点击中心 RGB 箭头手柄拖动
 *   · Modal Axis Drag（本 composable）：锁轴后点击线框本体（AABB 内）直接拖
 *
 * 共享 useTransformProxy 暴露的原语（snapshot / writeProxy / commit / rollback），
 * 两者走同一条 proxyGroup → sceneStore 链路，避免 EV-012 单一事实源被绕过。
 */
const modalAxisDrag = useModalAxisDrag({
  sdk: sdkRef,
  activeTool: computed(() => editorStore.activeTool),
  axisLock: computed(() => editorStore.axisLock),
  transformSpace: computed(() => editorStore.transformSpace),
  selectedConfigKey: computed(() => sceneStore.selectedConfigKey),
  getFloor: (id) => sceneStore.sceneConfig.floor.find((f) => f.id === id),
  getProp: (id) => sceneStore.sceneConfig.prop.find((p) => p.id === id),
  transformProxy,
})

/**
 * Prop 正面朝向指定（REQ 20260508，tech-design §3.5.1 §3.6.2）
 *
 * 生命周期严格绑定 activeTool === 'face-pick'：
 *   · enterFacePicking → setTool('face-pick') → useFacePicker.watch(enabled) 触发 show
 *   · confirm/cancel/切工具 → setTool 离开 'face-pick' → useFacePicker 触发 hide
 *
 * 数据源单一：obb / faceIndex 都从 sceneStore 读取（ADR-002 快照模式 + 单一事实源）。
 * 回调三件套全部委托给 store actions（store 内部完成事务，UI 层不重复实现）。
 */
const facePicker = useFacePicker({
  sdk: sdkRef,
  enabled: computed(() => editorStore.activeTool === 'face-pick'),
  obb: computed(() => sceneStore.pendingFaceOBB),
  faceIndex: computed(() => sceneStore.pendingFaceIndex as FaceIndex | null),
  onFaceChange: (idx) => sceneStore.setPendingFaceIndex(idx),
  onConfirm: () => {
    sceneStore.confirmPropFace()
    // v6.0.0: prop facePicking 确认后补入 undo 栈
    const key = sceneStore.selectedConfigKey
    if (key?.kind === 'prop') {
      const snapshot = sceneStore.getPropSnapshot(key.id)
      if (snapshot) {
        historyStore.pushExecuted(
          new InsertEntityCommand(sceneStore, { kind: 'prop', data: snapshot }, `创建 ${snapshot.id}`),
        )
      }
    }
  },
  onCancel: () => sceneStore.cancelFacePicking(),
})
void facePicker // 仅生命周期挂载，无显式消费


/* ============================================================
 * SceneEngine 生命周期（本地栅格引擎）
 * ============================================================ */

function setupSceneEngine() {
  if (!canvasRef.value || !containerRef.value) return
  if (engine) return

  canvasRef.value.style.display = ''
  try {
    engine = new SceneEngine(canvasRef.value, containerRef.value)
    engine.start()
  } catch (e) {
    console.error('[Viewport] SceneEngine 初始化失败:', e)
  }
}

function teardownSceneEngine() {
  engine?.dispose()
  engine = null
}

/* ============================================================
 * ViewerSDK 生命周期（真实场景引擎，creative 模式）
 * ============================================================ */

async function setupViewerSDK(url: string) {
  if (!containerRef.value) {
    throw new LoadSceneError('SDK_INIT_ERROR', 'Viewport 容器未就绪')
  }
  if (sdkRef.value) return

  if (canvasRef.value) canvasRef.value.style.display = 'none'

  const nextSdk = new ViewerSDK()
  sdkRef.value = nextSdk

  await nextSdk.init({
    container: containerRef.value,
    // creative 模式下 interactionRef 不使用
    // @ts-expect-error interactionRef 在创造模式下允许 null
    interactionRef: null,
    sceneUrl: url,
    defaultOperationMode: 'dual',
    enableCliffDetection: false,
    mode: 'creative',
    extraModules: [lightModule],
  })

  nextSdk.animate()

  const sceneManager = nextSdk.getSceneManager()
  if (sceneManager) {
    sceneManager.onSceneReady(() => {
      if (sdkRef.value !== nextSdk) return
      selection.trySetup()
      // v3.13.0：启动已标实体常驻线框渲染
      persistentHighlight.setup()

      syncSelectedConfigHighlight()

      // v3.11.0：场景就绪后安装空白处点击清选监听器（bubble 阶段）
      const bgDom = nextSdk.getDomElement()
      if (bgDom) installBgPointerListener(bgDom)

      // v3.5.0：场景就绪后用 SDK 真实模块边界回填 bounds（仅当用户未编辑过）
      // 仅在加载新场景时生效；用户已手填的 bounds 会被 store 内部判定保护住。
      // 失败路径不再静默 —— 输出诊断日志方便排查（"哪些场景算不出来"）
      const r = computeBoundsResult(nextSdk)
      if (r.bounds) {
        const applied = sceneStore.applyAutoBoundsIfDefault(r.bounds)
        console.log(
          `[bounds-auto] ${applied ? '已自动回填' : '保留用户手填值（未覆盖）'} | source=${r.source} hit=${r.hitCount}`,
          r.bounds,
        )
      } else {
        console.warn(
          `[bounds-auto] 跳过自动回填：${describeBoundsReason(r.reason!)}（reason=${r.reason}）`,
        )
      }
    })
  }
}

/* ============================================================
 * ViewerSDK teardown
 * ============================================================ */

function teardownViewerSDK() {
  cancelFocusAnimation()
  orthoCamera.cancelAnimation()
  orthoCamera.restoreView()
  editorStore.setCameraMode('Perspective')
  transformProxy.dispose()
  // v3.13.0：清理持久高亮渲染器（释放 WebGL 资源 + 停止 watch）
  persistentHighlight.teardown()
  uninstallBgPointerListener()

  const activeSdk = sdkRef.value
  sdkRef.value = null
  activeSdk?.dispose()

  sceneStore.discardPendingSelection()

  sceneStore.setSelectionDragging(false)
  sceneStore.clearPendingCreateKind()
  // REQ 20260508 兜底：场景卸载时清 facePicking state（防止幽灵 4 面 mesh 残留）
  sceneStore.clearFacePicking()

  if (containerRef.value) {
    containerRef.value.querySelectorAll('canvas').forEach((canvas) => {
      if (canvas !== canvasRef.value) canvas.remove()
    })
  }
}

/* ============================================================
 * 引擎切换（watch sdkSceneUrl）
 * ============================================================ */

watch(
  () => sceneStore.sdkSceneUrl,
  async (url, oldUrl) => {
    if (url === oldUrl) return

    try {
      if (url) {
        teardownSceneEngine()
        await setupViewerSDK(url)
      } else {
        teardownViewerSDK()
        setupSceneEngine()
      }
    } catch (e) {
      console.error('[Viewport] 引擎切换失败:', e)
      teardownViewerSDK()
      setupSceneEngine()
      sceneStore.lastLoadError =
        e instanceof LoadSceneError
          ? e
          : new LoadSceneError('SDK_INIT_ERROR', String((e as Error)?.message ?? e), e)
      sceneStore.unloadScene()
    }
  },
)

/* ============================================================
 * useSelection watches
 * ============================================================ */

watch(
  () => sceneStore.pendingSelection,
  (val) => {
    if (val === null) {
      selection.cancelSelection()
      return
    }

    const kind = sceneStore.pendingCreateKind
    if (kind === 'floor') {
      sceneStore.commitPendingAsFloor()
      sceneStore.clearPendingCreateKind()
      // 创建完成落点为 'move'：对齐"创建→调整位置"的自然流（Figma / Unity 直觉）
      editorStore.setTool('move')
      // v6.0.0: 框选创建 floor 后补入 undo 栈（store 已直接写了，用 pushExecuted）
      const key = sceneStore.selectedConfigKey
      if (key?.kind === 'floor') {
        const snapshot = sceneStore.getFloorSnapshot(key.id)
        if (snapshot) {
          historyStore.pushExecuted(
            new InsertEntityCommand(sceneStore, { kind: 'floor', data: snapshot }, `创建 ${snapshot.id}`),
          )
        }
      }
    } else if (kind === 'prop') {
      // REQ 20260508：prop 不再立即 commit，进入 facePicking 中间态指定正面
      //   1. 用当前相机 + OBB 算"最朝向相机"的默认面（CL-2 锁定，仅算一次）
      //   2. enterFacePicking 内部完成 OBB 快照 + faceIndex 写入 + setTool('face-pick')
      //   3. useFacePicker.watch(enabled) 触发 FacePicker.show，BoundsHighlightRenderer
      //      继续显示 OBB 线框（B-09：保持 unlabeled 黄色样式 — 由 syncSelectedConfigHighlight
      //      自然驱动；选中态由 confirmPropFace 落地后再切到 prop 样式）
      const sdk = sdkRef.value
      const camera = sdk?.getCamera()
      if (!camera) {
        // 极端兜底：camera 不可用直接走旧路径（不应发生，因为 sdkRef 有值才能到这里）
        sceneStore.commitPendingAsProp()
        sceneStore.clearPendingCreateKind()
        editorStore.setTool('move')
        // v6.0.0: 兜底路径也补入 undo 栈
        const fbKey = sceneStore.selectedConfigKey
        if (fbKey?.kind === 'prop') {
          const fbSnapshot = sceneStore.getPropSnapshot(fbKey.id)
          if (fbSnapshot) {
            historyStore.pushExecuted(
              new InsertEntityCommand(sceneStore, { kind: 'prop', data: fbSnapshot }, `创建 ${fbSnapshot.id}`),
            )
          }
        }
        return
      }
      const defaultIdx = computeDefaultFaceIndex(camera, val)
      sceneStore.enterFacePicking(defaultIdx)
    } else {
      console.warn(
        '[Viewport] pendingSelection committed but pendingCreateKind is null — discarding orphan selection',
      )
      sceneStore.discardPendingSelection()
    }
  },
)

watch(
  () => sceneStore.cancelSelectionTick,
  () => {
    selection.cancelSelection()
  },
)

watch(
  () => sceneStore.selectedConfigKey,
  (key) => {
    // v6.0.0: 选中变化时抓快照，用于 Gizmo 拖拽产生的 undo command
    if (key?.kind === 'floor') {
      const snapshot = sceneStore.getFloorSnapshot(key.id)
      gizmoDragBeforeSnapshot.value = snapshot ? { kind: 'floor', data: snapshot } : null
    } else if (key?.kind === 'prop') {
      const snapshot = sceneStore.getPropSnapshot(key.id)
      gizmoDragBeforeSnapshot.value = snapshot ? { kind: 'prop', data: snapshot } : null
    } else {
      gizmoDragBeforeSnapshot.value = null
    }
    syncSelectedConfigHighlight()
    transformProxy.syncSelectedProxy()
  },
)

// REQ 20260508 (B-09)：pendingFaceOBB 进入/退出时同步线框显示
watch(
  () => sceneStore.pendingFaceOBB,
  () => {
    syncSelectedConfigHighlight()
  },
)

watch(
  () => editorStore.activeTool,
  (next, prev) => {
    // REQ 20260508 (B-07 + CL-4)：用户在 facePicking 期间切到非 face-pick / move 工具
    //   = 改变了主意，完全放弃创建（pendingCreateKind 一并清，区分于 ESC 路径）。
    //
    //   豁免：
    //     · 'face-pick' → 'move'：confirmPropFace 的自然落点（store 内部已清状态）
    //     · 'face-pick' → 'region-select'：cancelFacePicking 路径（store 内部已清，保留 pendingCreateKind 是预期）
    //     · 'face-pick' → 'face-pick'：理论上不会发生（同值不触发 watch）
    //
    //   清理顺序固定（RISK-DA003）：先 face state → 再 selection → 最后 createKind
    if (
      prev === 'face-pick' &&
      next !== 'face-pick' &&
      next !== 'move' &&
      next !== 'region-select'
    ) {
      sceneStore.clearFacePicking()
      sceneStore.discardPendingSelection()
      sceneStore.clearPendingCreateKind()
    }
    syncSelectedConfigHighlight()
    transformProxy.syncSelectedProxy()
  },
)

watch(
  () => sceneStore.sceneConfig,
  () => {
    syncSelectedConfigHighlight()
    transformProxy.syncSelectedProxy()
    // v6.0.0: sceneConfig 变化后刷新 before 快照（Inspector 修改 / undo/redo 后数据已变）
    const key = sceneStore.selectedConfigKey
    if (key?.kind === 'floor') {
      const snapshot = sceneStore.getFloorSnapshot(key.id)
      gizmoDragBeforeSnapshot.value = snapshot ? { kind: 'floor', data: snapshot } : null
    } else if (key?.kind === 'prop') {
      const snapshot = sceneStore.getPropSnapshot(key.id)
      gizmoDragBeforeSnapshot.value = snapshot ? { kind: 'prop', data: snapshot } : null
    }
  },
  { deep: true },
)

watch(
  () => sceneStore.hasPendingSelection,
  (pending) => {
    if (pending) {
      selection.clearHighlight()
      transformProxy.clearProxy()
      return
    }
    syncSelectedConfigHighlight()
    transformProxy.syncSelectedProxy()
  },
)

/* ============================================================
 * v3.3.0 双击层级行 → 相机聚焦目标
 *
 * 实现要点：
 * - 复用 floorToAABB / propToAABB 算出目标包围盒
 * - 目标距离 = max(width, height, depth) × 1.8 + 安全裕度
 * - 保留当前 yaw（侧向不打转），pitch 设为 -25° 给俯视感
 * - 用 rAF 缓动 ~400ms（easeInOutCubic），过渡期间禁用 FlyCamera
 *   避免用户键盘输入与动画打架
 * ============================================================ */

const FOCUS_DURATION_MS = 420
const FOCUS_PITCH = THREE.MathUtils.degToRad(-25)
const FOCUS_DISTANCE_FACTOR = 1.8
const FOCUS_MIN_DISTANCE = 2.5

let focusRafId: number | null = null

function cancelFocusAnimation(): void {
  if (focusRafId !== null) {
    cancelAnimationFrame(focusRafId)
    focusRafId = null
  }
}




/**
 * 根据 AABB 计算合适的相机站位与朝向。
 *
 * @returns null 表示运行时缺失（SDK 还没好），调用方应直接 return
 */
function computeFocusCameraState(
  aabb: SelectionAABB,
): { from: { pos: THREE.Vector3; quat: THREE.Quaternion }; to: { pos: THREE.Vector3; quat: THREE.Quaternion } } | null {
  const sdk = sdkRef.value
  if (!sdk) return null
  const camera = sdk.getCamera()
  if (!camera) return null

  const minY = aabb.minY ?? 0
  const maxY = aabb.maxY ?? 1
  const center = new THREE.Vector3(
    (aabb.minX + aabb.maxX) / 2,
    (minY + maxY) / 2,
    (aabb.minZ + aabb.maxZ) / 2,
  )

  const sizeX = aabb.maxX - aabb.minX
  const sizeY = maxY - minY
  const sizeZ = aabb.maxZ - aabb.minZ
  const maxDim = Math.max(sizeX, sizeY, sizeZ, 0.5)
  const distance = Math.max(maxDim * FOCUS_DISTANCE_FACTOR, FOCUS_MIN_DISTANCE)

  // 保留当前 yaw（视角朝向变化最小，方向感稳定），pitch 固定俯视
  const currentEuler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ')
  const yaw = currentEuler.y
  const pitch = FOCUS_PITCH

  const targetQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'))
  // 由目标点沿"相机朝向反方向"退后 distance 得到相机位置
  const back = new THREE.Vector3(0, 0, 1).applyQuaternion(targetQuat)
  const targetPos = center.clone().addScaledVector(back, distance)

  return {
    from: { pos: camera.position.clone(), quat: camera.quaternion.clone() },
    to: { pos: targetPos, quat: targetQuat },
  }
}

function flyCameraTo(aabb: SelectionAABB): void {
  const sdk = sdkRef.value
  if (!sdk) return
  const flyCtrl = sdk.getSceneManager()?.getCreativeModeManager()?.getFlyCameraController()
  if (!flyCtrl) return

  const states = computeFocusCameraState(aabb)
  if (!states) return

  cancelFocusAnimation()

  // 过渡期间禁用 FlyCamera，避免按键 / 鼠标移动与动画冲突；动画结束后恢复
  const wasEnabled = flyCtrl.isEnabled()
  if (wasEnabled) flyCtrl.setEnabled(false)

  const start = performance.now()
  const tmpPos = new THREE.Vector3()
  const tmpQuat = new THREE.Quaternion()

  const step = (now: number) => {
    const t = Math.min(1, (now - start) / FOCUS_DURATION_MS)
    const k = easeInOutCubic(t)

    tmpPos.lerpVectors(states.from.pos, states.to.pos, k)
    tmpQuat.copy(states.from.quat).slerp(states.to.quat, k)
    flyCtrl.setCameraState(tmpPos, tmpQuat)

    if (t < 1) {
      focusRafId = requestAnimationFrame(step)
    } else {
      focusRafId = null
      // 恢复用户原本的飞行控制启用态（teardown 中可能已切场景，此时 flyCtrl 引用作废由 SDK 自己处理）
      if (wasEnabled && sdkRef.value === sdk) {
        flyCtrl.setEnabled(true)
      }
    }
  }
  focusRafId = requestAnimationFrame(step)
}

watch(
  () => sceneStore.focusRequestTick,
  (tick) => {
    if (tick === 0) return
    const target = sceneStore.focusRequest
    if (!target) return

    if (target.kind === 'floor') {
      const floor = sceneStore.sceneConfig.floor.find((f) => f.id === target.id)
      if (floor) flyCameraTo(floorToAABB(floor))
      return
    }
    if (target.kind === 'prop') {
      const prop = sceneStore.sceneConfig.prop.find((p) => p.id === target.id)
      if (prop) flyCameraTo(propToAABB(prop))
    }
  },
)

/* ============================================================
 * v3.5.0 "从场景重新计算 bounds" 信号
 *
 * 用户在 InspectorPanel 点 ↻ 按钮 → store.requestRecomputeBounds() 递增 tick →
 * 这里 watch 拿当前 sdk 算 AABB → applyAutoBoundsForce 强制写回 store。
 *
 * 失败路径写诊断日志 + 通过 store.lastBoundsComputeReason 反馈给 UI
 * ============================================================ */
watch(
  () => sceneStore.recomputeBoundsTick,
  (tick) => {
    if (tick === 0) return
    const sdk = sdkRef.value
    if (!sdk) return
    const r = computeBoundsResult(sdk)
    if (r.bounds) {
      sceneStore.applyAutoBoundsForce(r.bounds)
      sceneStore.setLastBoundsComputeStatus({ ok: true, source: r.source!, hitCount: r.hitCount })
      console.log(
        `[bounds-recompute] 强制覆盖 | source=${r.source} hit=${r.hitCount}`,
        r.bounds,
      )
    } else {
      sceneStore.setLastBoundsComputeStatus({
        ok: false,
        reason: r.reason!,
        message: describeBoundsReason(r.reason!),
      })
      console.warn(
        `[bounds-recompute] 重算失败：${describeBoundsReason(r.reason!)}（reason=${r.reason}）`,
      )
      // 失败时把当前 THREE.Scene 结构打印出来，便于定位 SplatMesh 真实挂在哪儿（v1.3.0 新增）
      try {
        const threeScene = sdk.getSceneManager?.()?.getScene?.()
        if (threeScene) dumpSceneTree(threeScene)
      } catch (e) {
        console.warn('[bounds-recompute] dumpSceneTree 失败', e)
      }
    }
  },
)


/* ============================================================
 * syncSelectedConfigHighlight — 选中态线框同步
 * (floorToAABB / propToAABB 已移至 composables/useSelection/aabb-converters.ts)
 * ============================================================ */

function syncSelectedConfigHighlight(): void {
  // REQ 20260508 (B-09)：facePicking 期间保持 OBB 线框显示（unlabeled 黄色样式），
  //   让用户在选面时仍能看到选区。优先级高于"hasPendingSelection 时清"。
  if (sceneStore.pendingFaceOBB !== null) {
    selection.highlightAABB(sceneStore.pendingFaceOBB, 'unlabeled')
    return
  }

  if (sceneStore.hasPendingSelection) {
    selection.clearHighlight()
    return
  }

  const key = sceneStore.selectedConfigKey
  if (key?.kind === 'floor') {
    const floor = sceneStore.sceneConfig.floor.find((item) => item.id === key.id)
    if (floor) {
      selection.highlightAABB(floorToAABB(floor), 'floor')
      return
    }
  }

  if (key?.kind === 'prop') {
    const prop = sceneStore.sceneConfig.prop.find((item) => item.id === key.id)
    if (prop) {
      // REQ 20260508：prop 选中态的"正面 4 段蓝色高亮"由 BoundsHighlightRenderer v1.4.0
      //   的 vertexColors 方案内部承担（同一组几何 / 同一 draw call，零 z-fighting）
      selection.highlightAABB(propToAABB(prop), 'prop')
      return
    }
  }

  selection.clearHighlight()
}

/* ============================================================
 * v3.6.0 正交视角切换
 * ============================================================ */
watch(
  () => editorStore.cameraMode,
  (mode, oldMode) => {
    if (mode === oldMode) return

    if (mode === 'Perspective') {
      orthoCamera.restoreView()
    } else {
      orthoCamera.switchView(mode)
    }
  },
)

onMounted(() => {
  nextTick(() => {
    if (sceneStore.sdkSceneUrl) {
      setupViewerSDK(sceneStore.sdkSceneUrl).catch((e) => {
        console.error('[Viewport] 初始 SDK 加载失败:', e)
        teardownViewerSDK()
        setupSceneEngine()
        sceneStore.lastLoadError = new LoadSceneError(
          'SDK_INIT_ERROR',
          String((e as Error)?.message ?? e),
          e,
        )
        sceneStore.unloadScene()
      })
    } else {
      setupSceneEngine()
    }
  })
})

onBeforeUnmount(() => {
  cancelFocusAnimation()
  modalAxisDrag.dispose()
  teardownViewerSDK()
  teardownSceneEngine()
})

/* ============================================================
 * 【v3.11.0】点击 Viewport 空白处取消选中（点击 vs 拖拽区分）
 *
 * 挂在 SDK canvas 的 bubble 阶段（false）。
 *
 * 为什么 bubble 天然区分"空白处"和"命中可交互元素"：
 *   · Gizmo 手柄命中：TransformControls capture 阶段 stopImmediatePropagation → bubble 收不到
 *   · 锁轴线框命中：useModalAxisDrag capture 阶段 stopImmediatePropagation → bubble 收不到
 *   · 线框内无锁轴：useModalAxisDrag 命中后 stopPropagation（v1.3.x）→ bubble 收不到
 *   · 空白处点击/拖拽：无阻断 → bubble 正常到达
 *
 * 点击 vs 拖拽区分：
 *   · pointerdown 记录起始坐标 + armed
 *   · window pointerup 判断位移 < CLICK_THRESHOLD_PX → 视为点击 → 清选
 *   · 位移 ≥ 阈值 → 相机拖拽 → 不清选
 *
 * 规则：
 *   · move / rotate / scale + 无锁轴 → 清选
 *   · move / rotate / scale + 有锁轴 → 不清
 *   · region-select → 清选
 *   · select（暂离态）→ 忽略
 *   · 仅左键（button===0）
 * ============================================================ */

const CLICK_THRESHOLD_PX = 4

let bgClickDownX = 0
let bgClickDownY = 0
let bgClickArmed = false

function onViewportBackgroundPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return
  if (!sceneStore.selectedConfigKey) return

  const tool = editorStore.activeTool
  const axisLock = editorStore.axisLock
  const shouldClear =
    ((tool === 'move' || tool === 'rotate' || tool === 'scale') && axisLock === null) ||
    tool === 'region-select'
  if (!shouldClear) return

  // 命中线框内部时不清选（通过 modalAxisDrag 的 OBB 命中判定）
  if (modalAxisDrag.isPointerOnHighlight(e)) return

  bgClickArmed = true
  bgClickDownX = e.clientX
  bgClickDownY = e.clientY
  window.addEventListener('pointerup', onWindowPointerUpForClear, { once: true, capture: false })
}

function onWindowPointerUpForClear(e: PointerEvent): void {
  if (!bgClickArmed) return
  bgClickArmed = false
  if (e.button !== 0) return
  const dist = Math.hypot(e.clientX - bgClickDownX, e.clientY - bgClickDownY)
  if (dist < CLICK_THRESHOLD_PX) {
    sceneStore.clearSelection()
  }
}

let bgPointerDom: HTMLElement | null = null

function installBgPointerListener(dom: HTMLElement): void {
  if (bgPointerDom === dom) return
  uninstallBgPointerListener()
  dom.addEventListener('pointerdown', onViewportBackgroundPointerDown, false)
  bgPointerDom = dom
}

function uninstallBgPointerListener(): void {
  if (!bgPointerDom) return
  bgPointerDom.removeEventListener('pointerdown', onViewportBackgroundPointerDown, false)
  bgPointerDom = null
  if (bgClickArmed) {
    bgClickArmed = false
    window.removeEventListener('pointerup', onWindowPointerUpForClear, false)
  }
}

/**
 * 把焦点从外部 input/textarea 抢回画布容器自己。
 *
 * 背景：`<canvas>` 默认不可聚焦，点击画布不会触发别处 input 的 blur，
 * 导致："属性面板正在编辑数值 → 用户去 3D 里点选 prop → input 仍 focused
 *         → 后续依赖 blur/change 的同步路径失效；按方向键还会被 input 吞掉做 spin"。
 *
 * 修复：给容器加 tabindex="-1" 使其可编程聚焦，pointerdown 时主动 focus，
 * 让浏览器把焦点从外部 input 移走 → 自动 blur → 触发 change/composition 收尾。
 *
 * 选择 pointerdown 而非 mousedown：覆盖鼠标/触屏/笔，与 SDK 内部相机/选择
 * 交互的事件链一致；且 pointerdown 比 click 更早触发，blur 在 click 之前完成，
 * 后续 click 已经看不到 stale focused input，避免 race。
 *
 * preventScroll: true 防止 focus 时浏览器把容器滚进视口（容器本身就 absolute
 * inset-0，没有滚动需求；不加这个参数在 Safari 上某些场景会触发 jump）。
 */
function focusViewportContainer(e: PointerEvent): void {
  const container = e.currentTarget as HTMLElement | null
  if (!container) return
  // 已是焦点容器或其后代时不重复 focus，避免 IME 组合中状态被打断
  if (container.contains(document.activeElement)) return
  container.focus({ preventScroll: true })
}

/**
 * 暴露给 ViewportOverlay 的相机四元数获取器。
 *
 * 双引擎统一出口：优先 ViewerSDK（场景已加载），否则回落 SceneEngine。
 * 都没有可用相机时返回 null —— overlay 中的 AxesGizmo 会自行处理（保持上一帧）。
 */
function getCameraQuaternion(): THREE.Quaternion | null {
  const sdkCam = sdkRef.value?.getCamera()
  if (sdkCam) return sdkCam.quaternion
  if (engine) return engine.getCameraQuaternion()
  return null
}
</script>

<template>
  <div
    ref="containerRef"
    tabindex="-1"
    data-tour="viewport"
    :class="[
      'absolute inset-0 overflow-hidden outline-none',
      isRegionSelectActive ? 'viewport-region-select' : '',
    ]"
    @pointerdown="focusViewportContainer"
  >
    <canvas ref="canvasRef" class="viewport-canvas block w-full h-full" />
    <ViewportOverlay :get-camera-quaternion="getCameraQuaternion" />
    <!--
      B11 (REQ 20260506-三模式变换)：浮动变换工具栏（三模式 + 坐标系）
        · 与 ViewportOverlay 同级：Overlay 是 pointer-none 容器，toolbar 需独立 pointer-auto
        · 位置/可见性/交互均内聚在组件内，此处仅挂载，无 props
        · TECH: 05_design_tech.md §3.5.1 ADR-001（方案 A）
    -->
    <ViewportToolbar />
  </div>
</template>

<style scoped>
.viewport-region-select,
.viewport-region-select :deep(canvas) {
  cursor: crosshair !important;
}
</style>
