import type { Anchor } from '../stores/anchors'

/**
 * ============================================================
 * Anchor 可达性结果（与方案无关的通用 schema）
 * ============================================================
 *
 * 该类型由 anchor 推导算法（目前为 useAnchorReachabilityLocal —— 候选剪枝
 * + 局部 A*）产出，描述：
 *   - 每对 anchor 是否可达
 *   - 聚合到 module 级的邻接图
 *
 * 早期同时存在"全图栅格化 + 多源 Dijkstra"作为对照实现，后已下线；保留这份
 * 通用 schema，以便 minimap overlay / 导出层可以与具体算法解耦。
 * ============================================================
 */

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
