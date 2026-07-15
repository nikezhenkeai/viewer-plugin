import { Box3, Mesh, Object3D, Raycaster, Vector3 } from 'three'
import type { WalkableMap } from '../types/modules'
import { useModulesStore } from '../stores/modules'
import { useTerrainStore } from '../stores/terrain'

/**
 * 用顶视 Raycast 把「主预览区已加载的 GLB 地形」栅格化为 walkable map：
 * - 每格从 (worldX, MAX_Y, worldZ) 沿 -Y 射出，命中 mesh 则记 walkable
 * - 同时按命中三角形的世界法线 .y 与 cos(slopeThresholdDeg) 比较，过滤过陡坡面
 * - 同步写入 moduleIdMap：根据命中点 (x,z) 落在哪个 module worldBox 内来标记 module index+1
 *
 * 障碍源说明：
 *   不再下载 collision GLB；直接 raycast `terrainStore.terrains[*].object3D` 中的 mesh。
 *
 * 性能策略：
 * - 主线程分帧（requestIdleCallback fallback setTimeout），每帧最多处理 BATCH 个格子
 * - 全程取消令牌 + 进度回调
 */

const SKY_OFFSET = 200 // 射线起点抬高量（米），相对栅格 y 上界
const RAY_FAR_PADDING = 200

export interface RasterizeOptions {
  resolution: number
  slopeThresholdDeg: number
}

export async function buildWalkableMap(opts: RasterizeOptions): Promise<WalkableMap | null> {
  const store = useModulesStore()
  const terrainStore = useTerrainStore()

  // 1. 收集地形 mesh —— 障碍源
  const meshes: Mesh[] = []
  const terrainRoots: Object3D[] = terrainStore.terrains.map((t) => t.object3D)
  for (const root of terrainRoots) {
    root.updateMatrixWorld(true)
    root.traverse((obj) => {
      const m = obj as Mesh
      if (m.isMesh && m.geometry) meshes.push(m)
    })
  }
  if (meshes.length === 0) {
    console.error('[Rasterizer] 主预览区没有地形 mesh，请先上传 GLB')
    return null
  }

  // 2. 栅格化范围 —— 优先使用 modules 合并 AABB；若无则回退到地形 mergedBox
  const modulesBox = store.mergedCollisionBox
  const terrainBox = terrainStore.mergedBox
  const merged = modulesBox ?? terrainBox
  if (!merged || merged.isEmpty()) {
    console.error('[Rasterizer] 没有可用的栅格化范围（modules 与 地形 AABB 均为空）')
    return null
  }

  const token = store.bumpCancelToken()
  store.setRasterizing(true)
  store.setRasterizeProgress(0)

  const { resolution } = opts
  const slopeCos = Math.cos((opts.slopeThresholdDeg * Math.PI) / 180)

  const sizeX = merged.max.x - merged.min.x
  const sizeZ = merged.max.z - merged.min.z
  const cellSize = Math.max(sizeX, sizeZ) / resolution // 用最大边作为正方格基准
  const width = Math.ceil(sizeX / cellSize)
  const height = Math.ceil(sizeZ / cellSize)
  const total = width * height
  // 缓存 y 范围：取 modules 与地形的 y 联合，确保射线一定从模型上空射入
  const yMin = Math.min(merged.min.y, terrainBox?.min.y ?? merged.min.y)
  const yMax = Math.max(merged.max.y, terrainBox?.max.y ?? merged.max.y)
  const minX = merged.min.x
  const minZ = merged.min.z

  const walkable = new Uint8Array(total)
  const moduleIdMap = new Uint16Array(total)
  // heightMap：每格采纳的"地面"y 高度（世界坐标）。
  // walkable=0 的格初始化为 NaN，以便 A* / BFS 区分"不可走"和"地面=0"。
  const heightMap = new Float32Array(total)
  heightMap.fill(NaN)

  // 3. 收集 module 的 worldBox（用于命中点 → module 反查）
  const moduleBoxes: { box: Box3; name: string; idPlus1: number }[] = []
  for (const m of store.modules) {
    if (!m.worldBox.isEmpty()) {
      moduleBoxes.push({ box: m.worldBox, name: m.name, idPlus1: m.index + 1 })
    }
  }

  /**
   * 把 (x, z) 反查到 module idPlus1。
   *
   * 策略：
   *   1) 严格 XZ 包含：cell 中心落在某 module worldBox 内 → 直接返回
   *   2) 否则做"就近吸附"：在 `tolerance` 范围内找到 XZ 距离最近的 module。
   *
   * 第 2 步是为了修复"两块 module worldBox 紧贴但留 0.x 米薄缝"的拓扑断裂：
   * 例如 rome_Nav22_500k (z 上界 = 14.3) 与 rome_Nav30_500k (z 下界 = 14.4) 之间
   * 缝隙 0.1m，cellSize ≈ 0.3m → 接壤行 cell 中心落在缝里、严格 contains 失败 →
   * moduleIdMap=0，使两个 module 的 walkable 区域被 mod=0 的"无主走廊"切断；
   * BFS 中无主走廊整段会被 minCells 阈值剪掉，最终 Nav22 ↔ Nav30 的接缝完全
   * 失去拓扑边，表现为"明明 GLB 上可走，可达地块树却不连通"。
   *
   * tolerance = cellSize → 一格之内就近归属，足以吸收 manifest bounds 接壤精度
   * 误差，又不会跨越真正的非接壤间距（navmesh 中真正断开的 module 之间一般
   * 间隔数米以上，远超一格）。
   */
  const lookupTolerance = cellSize
  function findModuleId(x: number, z: number): number {
    // 1) 严格包含
    for (const mb of moduleBoxes) {
      if (x >= mb.box.min.x && x <= mb.box.max.x && z >= mb.box.min.z && z <= mb.box.max.z) {
        return mb.idPlus1
      }
    }
    // 2) 就近吸附（XZ 距离 ≤ tolerance）
    let bestId = 0
    let bestDist = lookupTolerance
    for (const mb of moduleBoxes) {
      const dx = x < mb.box.min.x ? mb.box.min.x - x : x > mb.box.max.x ? x - mb.box.max.x : 0
      const dz = z < mb.box.min.z ? mb.box.min.z - z : z > mb.box.max.z ? z - mb.box.max.z : 0
      // 只在四个面方向（同时只走一轴）才视为"接壤吸附"，避免跨过对角空隙
      if (dx > 0 && dz > 0) continue
      const d = dx + dz // 曼哈顿距离（其中一项为 0）
      if (d <= bestDist) {
        bestDist = d
        bestId = mb.idPlus1
      }
    }
    return bestId
  }

  const raycaster = new Raycaster()
  raycaster.ray.direction.set(0, -1, 0)
  // 注意：这里【不能】启用 firstHitOnly。我们需要遍历所有命中点，跳过
  // 上层"屋顶/拱顶/天花板"（法线朝下或过陡），找到下层真正的"地面/可走面"。
  // 若强制 firstHitOnly，则 navmesh 中所有被屋顶覆盖的地块都会被误判为不可走，
  // 导致大量本应可达的 module 在拓扑图中变成孤岛。
  raycaster.far = yMax - yMin + SKY_OFFSET + RAY_FAR_PADDING
  const skyY = yMax + SKY_OFFSET
  const origin = new Vector3()
  const normalWorld = new Vector3()

  // 分帧：估算每帧 BATCH（中等机器约 8000~12000 raycast/frame）
  const BATCH = Math.max(2000, Math.floor(total / 60))

  let cursor = 0
  await new Promise<void>((resolve) => {
    function step() {
      if (!store.isTokenAlive(token)) {
        resolve()
        return
      }
      const end = Math.min(total, cursor + BATCH)
      for (let idx = cursor; idx < end; idx++) {
        const i = idx % width
        const j = (idx - i) / width
        const wx = minX + (i + 0.5) * cellSize
        const wz = minZ + (j + 0.5) * cellSize
        origin.set(wx, skyY, wz)
        raycaster.ray.origin.copy(origin)
        const hits = raycaster.intersectObjects(meshes, false)
        if (hits.length > 0) {
          // 沿 -Y 自顶向下遍历所有命中：取第一个法线朝上、坡度 OK 的命中作为"地面"。
          // 若全程没有满足条件的命中（例如该位置只有屋顶 / 倒挂面），则该格不可走，
          // 但仍按"最浅命中点"反查 module（以便 overlay 上显示归属）。
          let groundIdx = -1
          for (let hi = 0; hi < hits.length; hi++) {
            const hit = hits[hi]
            if (!hit.face) {
              // 没有 face 信息时无法判定坡度 → 与原行为保持一致，视为可走的地面
              groundIdx = hi
              break
            }
            normalWorld
              .copy(hit.face.normal)
              .transformDirection(hit.object.matrixWorld)
              .normalize()
            if (normalWorld.y >= slopeCos) {
              groundIdx = hi
              break
            }
          }

          if (groundIdx >= 0) {
            walkable[idx] = 1
            const hp = hits[groundIdx].point
            moduleIdMap[idx] = findModuleId(hp.x, hp.z)
            heightMap[idx] = hp.y
          } else {
            // 全部命中都不可走（屋顶 / 过陡）：格子不可走，但仍用首命中反查 module
            walkable[idx] = 0
            const hp = hits[0].point
            moduleIdMap[idx] = findModuleId(hp.x, hp.z)
            // heightMap[idx] 保持 NaN（不可走）
          }
        } else {
          walkable[idx] = 0
          // 即便没有命中地面，也按 (wx,wz) 判断该格属于哪个 module（用于 overlay 显示该格归属）
          moduleIdMap[idx] = findModuleId(wx, wz)
        }
      }
      cursor = end
      store.setRasterizeProgress(cursor / total)
      if (cursor >= total) {
        resolve()
        return
      }
      schedule(step)
    }
    schedule(step)
  })

  if (!store.isTokenAlive(token)) {
    store.setRasterizing(false)
    return null
  }

  const map: WalkableMap = {
    width,
    height,
    originX: minX,
    originZ: minZ,
    cellSize,
    walkable,
    moduleIdMap,
    heightMap
  }
  store.setWalkableMap(map)
  store.setRasterizing(false)
  return map
}

function schedule(cb: () => void) {
  // 优先 requestIdleCallback，fallback 到 setTimeout(0) 让出主线程
  const ric = (window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number
  }).requestIdleCallback
  if (typeof ric === 'function') {
    ric(() => cb(), { timeout: 50 })
  } else {
    setTimeout(cb, 0)
  }
}
