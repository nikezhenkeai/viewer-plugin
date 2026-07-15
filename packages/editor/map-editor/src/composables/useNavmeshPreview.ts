/**
 * useNavmeshPreview — Navmesh 实验台的 3D 预览渲染 hook（轻量版）。
 *
 * 与 usePreview 的区别：
 * - usePreview 强耦合 anchor 系统，所以单开一份给 navmesh 用
 * - 同样基于 useThreeScene 提供的全局 scene（这样地形 GLB 自动可见）
 * - 暴露拾取回调：onPick(worldPoint)，用于起点/终点选择
 *
 * 设计：
 * - 起独立 WebGLRenderer + PerspectiveCamera + OrbitControls
 * - 复用全局 scene（terrain GLB 已在其中）
 * - mount 时根据 terrain bbox / module bbox 自动 frame
 * - click 事件做 raycaster pick → 调用 options.onPick(point)
 *
 * @author linfan
 */
import { onBeforeUnmount, onMounted, watch } from 'vue'
import {
  Box3,
  GridHelper,
  type Mesh,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { useThreeScene } from './useThreeScene'
import { useTerrainStore } from '../stores/terrain'
import { useModulesStore } from '../stores/modules'

export interface NavmeshPreviewOptions {
  canvasRef: () => HTMLCanvasElement | null
  containerRef: () => HTMLElement | null
  /** 用户点击地表时回调（命中世界坐标） */
  onPick?: (point: { x: number; y: number; z: number }) => void
}

export function useNavmeshPreview({ canvasRef, containerRef, onPick }: NavmeshPreviewOptions) {
  const { scene } = useThreeScene()
  const terrainStore = useTerrainStore()
  const modulesStore = useModulesStore()

  let renderer: WebGLRenderer | null = null
  let camera: PerspectiveCamera | null = null
  let controls: OrbitControls | null = null
  let grid: GridHelper | null = null
  let rafId = 0
  let resizeObserver: ResizeObserver | null = null
  let hasFramedOnce = false
  let clickHandler: ((e: MouseEvent) => void) | null = null

  const raycaster = new Raycaster()
  const mouseNDC = new Vector2()

  function fitCanvas() {
    if (!renderer || !camera || !containerRef()) return
    const c = containerRef() as HTMLElement
    const w = c.clientWidth
    const h = c.clientHeight
    if (w <= 0 || h <= 0) return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  function computeFitBox(): Box3 | null {
    // 优先用 modules merged box；其次用 terrain merged box
    if (modulesStore.mergedCollisionBox && !modulesStore.mergedCollisionBox.isEmpty()) {
      return modulesStore.mergedCollisionBox.clone()
    }
    const box = new Box3()
    let inited = false
    for (const t of terrainStore.terrains) {
      if (t.box.isEmpty()) continue
      if (!inited) {
        box.copy(t.box)
        inited = true
      } else {
        box.union(t.box)
      }
    }
    return inited ? box : null
  }

  function frameCamera(force = false) {
    if (!camera || !controls) return
    const box = computeFitBox()
    if (!box) return
    const center = new Vector3()
    box.getCenter(center)
    const size = new Vector3()
    box.getSize(size)
    const maxSize = Math.max(size.x, size.y, size.z) || 1
    const dist = maxSize * 1.6

    if (force || !hasFramedOnce) {
      camera.position.set(center.x + dist * 0.6, center.y + dist * 0.8, center.z + dist * 0.6)
      controls.target.copy(center)
      controls.update()
      hasFramedOnce = true
    }

    // 远近裁剪面也跟着调
    camera.near = Math.max(0.1, maxSize * 0.001)
    camera.far = maxSize * 20
    camera.updateProjectionMatrix()

    // grid 跟着场景大小走
    if (grid) {
      scene.remove(grid)
      grid.geometry.dispose()
      ;(grid.material as { dispose: () => void }).dispose()
      grid = null
    }
    const gridSize = Math.max(50, Math.ceil(maxSize * 1.5))
    grid = new GridHelper(gridSize, 50, 0x334155, 0x1e293b)
    grid.position.set(center.x, box.min.y - 0.01, center.z)
    ;(grid.material as { transparent: boolean; opacity: number }).transparent = true
    ;(grid.material as { transparent: boolean; opacity: number }).opacity = 0.25
    scene.add(grid)
  }

  function loop() {
    if (!renderer || !camera) return
    controls?.update()
    renderer.render(scene, camera)
    rafId = requestAnimationFrame(loop)
  }

  function pickWorldPoint(e: MouseEvent): { x: number; y: number; z: number } | null {
    if (!renderer || !camera || !containerRef()) return null
    const c = containerRef() as HTMLElement
    const rect = c.getBoundingClientRect()
    mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(mouseNDC, camera)
    // 仅对 terrain mesh 做 raycast：
    // 1) 全局已通过 bootstrapBVH 把 Mesh.prototype.raycast 替换为 acceleratedRaycast，
    //    fallback 路径对没有 boundsTree 的辅助 mesh（navmesh fill / wire / halo / marker / grid）
    //    会抛 "Fallback raycast function not found"。
    // 2) 与 useRasterizer / useAnchorSnap 同源，确保拾取语义一致：起点必须落在地表上。
    const meshes: Mesh[] = []
    const roots: Object3D[] = terrainStore.terrains.map((t) => t.object3D)
    for (const root of roots) {
      root.updateMatrixWorld(true)
      root.traverse((obj) => {
        const m = obj as Mesh
        if (m.isMesh && m.geometry) meshes.push(m)
      })
    }
    if (meshes.length === 0) return null
    const hits = raycaster.intersectObjects(meshes, false)
    if (hits.length === 0) return null
    const h = hits[0]
    return { x: h.point.x, y: h.point.y, z: h.point.z }
  }

  onMounted(() => {
    const canvas = canvasRef()
    const container = containerRef()
    if (!canvas || !container) return

    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
    renderer.setClearColor(0x0b1020, 0)
    camera = new PerspectiveCamera(50, 1, 0.1, 5000)
    camera.position.set(50, 50, 50)
    controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.dampingFactor = 0.08

    fitCanvas()
    frameCamera(true)
    loop()

    resizeObserver = new ResizeObserver(() => fitCanvas())
    resizeObserver.observe(container)

    clickHandler = (e: MouseEvent) => {
      // 仅左键单击当点击；OrbitControls 拖动不会触发 click（不会冒泡为完整 click）
      if (e.button !== 0) return
      if (!onPick) return
      const pt = pickWorldPoint(e)
      if (pt) onPick(pt)
    }
    canvas.addEventListener('click', clickHandler)
  })

  // terrain / modules 变化时如果还没 frame 过，自动 frame；已 frame 则按需扩展裁剪面
  watch(
    () => [terrainStore.count, modulesStore.loadedModuleCount],
    () => {
      if (!hasFramedOnce) frameCamera()
      else frameCamera(false)
    }
  )

  onBeforeUnmount(() => {
    cancelAnimationFrame(rafId)
    resizeObserver?.disconnect()
    if (clickHandler && canvasRef()) {
      canvasRef()!.removeEventListener('click', clickHandler)
    }
    if (grid) {
      scene.remove(grid)
      grid.geometry.dispose()
      ;(grid.material as { dispose: () => void }).dispose()
      grid = null
    }
    controls?.dispose()
    renderer?.dispose()
    renderer = null
    camera = null
    controls = null
  })

  /**
   * 把相机平滑对准给定 box（module 选中聚焦用）。
   * 与 frameCamera(true) 不同：这里只看一个 module，距离按 module 自身尺寸算，
   * 视角保持俯斜 45° 左右，OrbitControls.target 落到 box 中心。
   */
  function focusBox(box: Box3) {
    if (!camera || !controls) return
    if (box.isEmpty()) return
    const center = new Vector3()
    box.getCenter(center)
    const size = new Vector3()
    box.getSize(size)
    const maxSize = Math.max(size.x, size.y, size.z) || 1
    // 距离比 frameCamera 更近，让单个 module 占满主视口
    const dist = Math.max(maxSize * 1.4, 8)
    camera.position.set(center.x + dist * 0.55, center.y + dist * 0.85, center.z + dist * 0.55)
    controls.target.copy(center)
    // 远近裁剪面跟随调整，避免大世界 z-fighting / clipping
    camera.near = Math.max(0.1, maxSize * 0.001)
    camera.far = Math.max(camera.far, maxSize * 50)
    camera.updateProjectionMatrix()
    controls.update()
  }

  return {
    frameCamera,
    focusBox
  }
}
