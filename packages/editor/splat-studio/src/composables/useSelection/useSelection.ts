/**
 * useSelection — splat-studio 框选能力组合式封装
 *
 * 负责在 H5 宿主中组装本地 SelectionManager、BoundsHighlightRenderer 与
 * ViewerSDK CreativeMode 下的 FlyCameraController 协作关系。
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.0</td>
 *     <td>新增 H5 本地 useSelection 组合式函数，接管框选状态机、AABB 高亮与 FlyCamera 左右键协同</td>
 *     <td>REQ: 20260427-框选迁移H5<br/>TECH: 04_design_tech-design.md §3.4.6</td>
 *   </tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>BoundsHighlightRenderer 升级到胖线（LineSegments2 + LineMaterial），HIGHLIGHT_STYLES.linewidth/dashed 像素单位真实生效；resolution 由 LineSegments2.onBeforeRender 自动同步，BoundsHighlightRendererOptions 不需新增 renderer 字段，trySetup 调用契约保持不变</td>
 *     <td>REQ: 高亮线宽生效<br/>EVOLVE: 视觉粗细 + 虚线落地</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
import { computed, onBeforeUnmount, watch, type Ref, type ShallowRef } from 'vue'
import * as THREE from 'three'
import type { ViewerSDK } from '@tencent/viewer-sdk'
import type { SelectionAABB } from '../../stores/scene'
import {
  BoundsHighlightRenderer,
  type HighlightLabel,
} from './bounds-highlight-renderer'
import {
  SelectionManager,
  type SelectionState,
} from './selection-manager'

export interface UseSelectionOptions {
  sdk: ShallowRef<ViewerSDK | null>
  enabled: Ref<boolean>
  onCommitted?: (aabb: SelectionAABB) => void
  onStateChange?: (state: SelectionState) => void
}

export interface UseSelectionHandle {
  isReady: Readonly<Ref<boolean>>
  trySetup: () => boolean
  cancelSelection: () => void
  highlightAABB: (aabb: SelectionAABB, label: HighlightLabel) => void
  clearHighlight: () => void
  /** 运行时替换相机（正交/透视切换时调用），委托给 SelectionManager.setCamera */
  updateCamera: (camera: THREE.Camera) => void
}

export function useSelection(options: UseSelectionOptions): UseSelectionHandle {
  let activeSdk: ViewerSDK | null = null
  let selectionManager: SelectionManager | null = null
  let highlightRenderer: BoundsHighlightRenderer | null = null
  let flyCameraController: { setLookButton: (button: 'left' | 'right') => void } | null = null

  const isReady = computed(() => selectionManager !== null)

  function applyEnabled(enabled: boolean): void {
    if (flyCameraController) {
      flyCameraController.setLookButton(enabled ? 'right' : 'left')
    }
    selectionManager?.setEnabled(enabled)
  }

  function cleanup(): void {
    applyEnabled(false)
    selectionManager?.dispose()
    highlightRenderer?.dispose()
    selectionManager = null
    highlightRenderer = null
    flyCameraController = null
    activeSdk = null
  }

  function trySetup(): boolean {
    const sdk = options.sdk.value
    if (!sdk) return false

    if (activeSdk === sdk && selectionManager && highlightRenderer) {
      applyEnabled(options.enabled.value)
      return true
    }

    const camera = sdk.getCamera()
    const scene = sdk.getScene()
    const domElement = sdk.getDomElement()
    const nextFlyCameraController = sdk
      .getSceneManager()
      ?.getCreativeModeManager()
      ?.getFlyCameraController()

    if (!camera || !scene || !domElement || !nextFlyCameraController) {
      return false
    }

    // 取 collision meshes，用于中心点 anchorY raycast（方案 D+）
    const collisionMeshes =
      sdk.getSceneManager()?.getCollisionManager()?.getCollisionMeshes() ?? []

    cleanup()

    activeSdk = sdk
    flyCameraController = nextFlyCameraController
    selectionManager = new SelectionManager({
      camera,
      scene,
      domElement,
      collisionMeshes,
      onSelectionCommitted: options.onCommitted,
      onStateChange: options.onStateChange,
    })
    highlightRenderer = new BoundsHighlightRenderer({
      scene,
      camera,
    })

    applyEnabled(options.enabled.value)
    return true
  }

  function cancelSelection(): void {
    selectionManager?.cancelSelection()
  }

  function highlightAABB(aabb: SelectionAABB, label: HighlightLabel): void {
    highlightRenderer?.show(aabb, label)
  }

  function clearHighlight(): void {
    highlightRenderer?.hide()
  }

  function updateCamera(camera: THREE.Camera): void {
    selectionManager?.setCamera(camera)
  }

  watch(
    () => options.sdk.value,
    (sdk, previousSdk) => {
      if (sdk !== previousSdk) {
        cleanup()
      }
    },
    { flush: 'sync' },
  )

  watch(
    () => options.enabled.value,
    (enabled) => {
      if (enabled && !selectionManager) {
        const didSetup = trySetup()
        if (!didSetup) return
      }
      applyEnabled(enabled)
    },
    { immediate: true, flush: 'sync' },
  )

  onBeforeUnmount(() => {
    cleanup()
  })

  return {
    isReady,
    trySetup,
    cancelSelection,
    highlightAABB,
    clearHighlight,
    updateCamera,
  }
}
