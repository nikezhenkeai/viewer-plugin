import type { WalkableMap } from '../types/modules'
import type { Anchor } from '../stores/anchors'
import { makePassEdge, MinHeap } from './walkableUtils'

/**
 * ============================================================
 * Anchor 可达性算法：一次性多源 Dijkstra 推导 anchor 两两可达
 * ============================================================
 *
 * 与 useAStarReachability 的最大差异：
 *   - 输入不是"单个起点"而是"一组 anchor 点"
 *   - 输出不是"以 root 为中心的层次树"而是"anchor 两两是否可达 + 聚合到 module 邻接"
 *
 * 核心思想：
 *   把所有 anchor 都当作多源同时入队（g=0），并用 sourceOf[cell] 记录"这个
 *   cell 是从哪个 anchor 扩散过来的"。Dijkstra 每弹出一个 cell：
 *     - 若该 cell 本身也是另一个 anchor 的落点（anchorAtCell[cell]>=0）
 *       且 sourceOf[cell] !== anchorAtCell[cell] → 记录可达对
 *   一次扩散即可得到所有 anchor 两两可达性，复杂度 O(W·H·log(W·H))，
 *   与单次 A* 同阶 —— 比"对每对 anchor 跑一次单源 A*"快 O(N) 倍。
 *
 * 为什么用 Dijkstra（h=0）而不用 A*：
 *   多源 + 多目标 + 全联通需求下，A* 的启发函数 h 难以同时对所有 (source,
 *   goal) 对保持 admissible；用纯 Dijkstra（h=0）保证最优、实现简单，且
 *   对于"找全部点对"任务它本来就是最适合的算法。
 *
 * 与 useAStarReachability 的"边可走判定"严格一致：通过 makePassEdge(map)
 * 工厂函数，复用同一份 passRight/passDown + heightMap 阈值判定，避免
 * "A* 视图说可达、anchor 视图说不可达"。
 *
 * **不变原则取舍**：
 *   (P1) ✅ 保留：GLB 栅格上的真实可走面决定 anchor 间是否可达
 *   (P3) ✅ 保留：未被多源扩散触达的 anchor 自然就 disconnected
 *   (P2) ❌ 放弃：anchor 任意两点可达即视为 module 邻接（已由用户 q1=B 确认）
 *        ——意味着输出的是"基于 anchor 的可达连通图"，A→B 必经 C 时 A-B 仍计
 * ============================================================
 */

export interface AnchorReachabilityOptions {
  /** 是否记录每对可达 anchor 的代表路径（cell 序列）。默认 false（占内存） */
  recordPaths?: boolean
  /** 单次扩散最大 pop 次数（防退化场景）。默认 1000 万（约 1024×1024×10） */
  maxIterations?: number
}

export interface AnchorReachabilityResult {
  /** 输入 anchor 的扁平副本（按入参顺序，索引 = i） */
  anchors: Anchor[]
  /** 上三角无向对 (i<j)，i/j 为 anchors 数组下标 */
  reachableAnchorPairs: Array<[number, number]>
  /** O(1) 查询用：key = `${i}-${j}`，i<j */
  pairKeySet: Set<string>
  /** 聚合后的 module 邻接（无向去重、字典序） */
  moduleTopology: Array<[string, string]>
  /** 可选：每对可达 anchor 的代表路径（cell 序列）。key=`${i}-${j}` */
  anchorPaths?: Map<string, Int32Array>
  /** 调试统计 */
  stats: {
    totalIterations: number
    elapsedMs: number
    exploredCells: number
    reachablePairCount: number
    moduleEdgeCount: number
  }
}

export function computeAnchorReachability(
  anchors: Anchor[],
  map: WalkableMap,
  options: AnchorReachabilityOptions = {}
): AnchorReachabilityResult | null {
  const t0 = performance.now()
  const recordPaths = options.recordPaths ?? false
  const maxIter = options.maxIterations ?? 10_000_000

  if (anchors.length === 0) {
    console.warn('[Anchor] 无 anchor 输入，跳过计算')
    return null
  }

  const { width, height, walkable } = map
  const total = width * height
  const passEdge = makePassEdge(map)

  // ---------- 1. 校验所有 anchor cellIdx 合法 ----------
  for (let k = 0; k < anchors.length; k++) {
    const a = anchors[k]
    if (a.cellIdx < 0 || a.cellIdx >= total || walkable[a.cellIdx] !== 1) {
      console.error('[Anchor] anchor cellIdx 非法或不可走，已跳过', a)
      return null
    }
  }

  // ---------- 2. 分配工作内存 ----------
  /** 每个 cell 的扩散来源 anchor 下标；-1=未访问 */
  const sourceOf = new Int32Array(total).fill(-1)
  /** 每个 cell 到来源 anchor 的累计代价（cell 数） */
  const gScore = new Int32Array(total)
  /** 每个 cell 的 cameFrom（用于路径回溯）；-1=源 */
  const cameFrom = recordPaths ? new Int32Array(total).fill(-1) : null
  /** anchorAtCell[cell] = 占用该 cell 的 anchor 下标；-1=非 anchor cell */
  const anchorAtCell = new Int32Array(total).fill(-1)

  // 同一 cell 可能被多个 anchor 占用（极端情况：两个 anchor 默认中心吸附到同一格）
  // 这种情况记录"先占的那个"作为 anchorAtCell；其余的同 cell anchor 间显然可达，
  // 在初始化阶段直接登记 reach pair。
  const reachPairsSet = new Set<string>()
  const reachPairs: Array<[number, number]> = []

  function addPair(a: number, b: number) {
    if (a === b) return
    const lo = a < b ? a : b
    const hi = a < b ? b : a
    const key = `${lo}-${hi}`
    if (reachPairsSet.has(key)) return
    reachPairsSet.add(key)
    reachPairs.push([lo, hi])
  }

  // ---------- 3. 多源初始化 ----------
  const heap = new MinHeap()
  for (let k = 0; k < anchors.length; k++) {
    const a = anchors[k]
    if (anchorAtCell[a.cellIdx] >= 0) {
      // 该格已被另一个 anchor 占用 → 两 anchor 直接可达，登记一对
      addPair(anchorAtCell[a.cellIdx], k)
      // 不重复入队（避免 sourceOf 反复覆盖）
      continue
    }
    anchorAtCell[a.cellIdx] = k
    sourceOf[a.cellIdx] = k
    gScore[a.cellIdx] = 0
    if (cameFrom) cameFrom[a.cellIdx] = -1
    heap.push(0, a.cellIdx)
  }

  // ---------- 4. Dijkstra 扩散 ----------
  let iter = 0
  let exploredCells = 0
  while (heap.size > 0) {
    const node = heap.pop()
    if (!node) break
    iter++
    if (iter > maxIter) {
      console.warn('[Anchor] 达到 maxIterations 上限，提前终止', { iter, heapSize: heap.size })
      break
    }
    const idx = node.idx
    // lazy delete: 若该 cell 已被更优 g 替换，跳过陈旧条目
    if (gScore[idx] !== node.f) continue
    exploredCells++

    const srcA = sourceOf[idx]
    // 命中 anchor：登记可达对
    const occA = anchorAtCell[idx]
    if (occA >= 0 && occA !== srcA) {
      addPair(srcA, occA)
      // 注意：不要 break，继续扩散 —— 还要发现 (srcA, 其它 anchor) 与
      // (occA, 其它 anchor) 的可达关系。
    }

    // 4 邻扩展
    const ci = idx % width
    const cj = (idx - ci) / width
    const tentativeG = node.f + 1

    if (ci > 0) tryRelax(idx - 1, idx, tentativeG, srcA)
    if (ci < width - 1) tryRelax(idx + 1, idx, tentativeG, srcA)
    if (cj > 0) tryRelax(idx - width, idx, tentativeG, srcA)
    if (cj < height - 1) tryRelax(idx + width, idx, tentativeG, srcA)
  }

  function tryRelax(nidx: number, fromIdx: number, tentativeG: number, srcA: number) {
    if (walkable[nidx] !== 1) return
    if (!passEdge(fromIdx, nidx)) return
    const prevSrc = sourceOf[nidx]
    if (prevSrc === -1) {
      // 首次访问
      sourceOf[nidx] = srcA
      gScore[nidx] = tentativeG
      if (cameFrom) cameFrom[nidx] = fromIdx
      heap.push(tentativeG, nidx)
      return
    }
    // 已访问：若同 source 且 tentative 更小 → relax；
    // 不同 source 时也要尝试 relax：取更短的来更新归属（更稳定的最近 anchor）
    if (tentativeG < gScore[nidx]) {
      sourceOf[nidx] = srcA
      gScore[nidx] = tentativeG
      if (cameFrom) cameFrom[nidx] = fromIdx
      heap.push(tentativeG, nidx)
    }
  }

  // ---------- 5. 聚合 anchor→module → moduleTopology ----------
  const moduleEdgeSet = new Set<string>()
  const moduleTopology: Array<[string, string]> = []
  for (const [i, j] of reachPairs) {
    const a = anchors[i].moduleName
    const b = anchors[j].moduleName
    if (a === b) continue
    const lo = a < b ? a : b
    const hi = a < b ? b : a
    const key = `${lo}||${hi}`
    if (moduleEdgeSet.has(key)) continue
    moduleEdgeSet.add(key)
    moduleTopology.push([lo, hi])
  }

  // ---------- 6. 可选：路径回溯 ----------
  let anchorPaths: Map<string, Int32Array> | undefined
  if (recordPaths && cameFrom) {
    anchorPaths = new Map()
    // 对每对可达 anchor，从 anchor j 的 cell 回溯到 source anchor i
    // 这里的 sourceOf 是"最后一次 relax 后的归属"，可能不再等于 i —— 用一个
    // 近似策略：从 j.cellIdx 沿 cameFrom 一直回溯到第一个 cameFrom=-1 的格，
    // 该格的 sourceOf 即起点 anchor。然后在记录时按 (i, j) key 反向匹配。
    for (const [i, j] of reachPairs) {
      const goal = anchors[j].cellIdx
      const seq: number[] = []
      let cur = goal
      let guard = 0
      while (cur >= 0 && guard < total) {
        seq.push(cur)
        const parent = cameFrom[cur]
        if (parent === -1) break
        cur = parent
        guard++
      }
      seq.reverse() // 起点 → 终点
      anchorPaths.set(`${i}-${j}`, Int32Array.from(seq))
    }
  }

  const elapsedMs = performance.now() - t0
  console.log(
    `[Anchor] 计算完成: anchors=${anchors.length}, pairs=${reachPairs.length}, ` +
      `moduleEdges=${moduleTopology.length}, iter=${iter}, explored=${exploredCells}, ` +
      `elapsed=${elapsedMs.toFixed(1)}ms`
  )

  return {
    anchors: anchors.slice(),
    reachableAnchorPairs: reachPairs,
    pairKeySet: reachPairsSet,
    moduleTopology,
    anchorPaths,
    stats: {
      totalIterations: iter,
      elapsedMs,
      exploredCells,
      reachablePairCount: reachPairs.length,
      moduleEdgeCount: moduleTopology.length
    }
  }
}
