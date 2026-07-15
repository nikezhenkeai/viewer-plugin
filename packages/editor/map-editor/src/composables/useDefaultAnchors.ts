import { Vector3 } from 'three'
import type { ModuleRuntime, WalkableMap } from '../types/modules'
import type { Anchor } from '../stores/anchors'
import {
  defaultSnapRadius,
  spiralFindWalkable,
  worldToCell
} from './walkableUtils'

/**
 * ============================================================
 * 默认 anchor 生成
 * ============================================================
 *
 * 对每个已加载 module，取其 worldBox 几何中心的 (x, z) 作为 anchor 初始位置：
 *   1) world→cell 定位
 *   2) 若该 cell 不可走 → 螺旋吸附到最近 walkable
 *   3) **校验吸附后的 moduleIdMap[idx] 必须 = module.index + 1**
 *      若不匹配（吸附跑到隔壁 module 上去了），标记该 module 失败，
 *      不写入 anchor —— 让用户手动在 minimap 上挑一个点。
 *
 * 输出：
 *   - anchors: Map<moduleName, Anchor[]>（每个 module 最多一条）
 *   - warnings: 失败列表，UI 弹提示
 * ============================================================
 */

export interface BuildDefaultAnchorsResult {
  anchors: Map<string, Anchor[]>
  warnings: Array<{ moduleName: string; reason: string }>
  stats: { total: number; success: number; snapped: number; failed: number }
}

export function buildDefaultAnchors(
  modules: ModuleRuntime[],
  map: WalkableMap
): BuildDefaultAnchorsResult {
  const out = new Map<string, Anchor[]>()
  const warnings: Array<{ moduleName: string; reason: string }> = []
  let success = 0
  let snapped = 0
  let failed = 0

  const { walkable, moduleIdMap, width, height } = map
  const snapR = defaultSnapRadius(width, height)
  const tmpCenter = new Vector3()

  for (const m of modules) {
    if (!m.loaded) continue
    if (m.worldBox.isEmpty()) {
      warnings.push({ moduleName: m.name, reason: 'worldBox 为空（未加载）' })
      failed++
      continue
    }

    m.worldBox.getCenter(tmpCenter)
    const cx = tmpCenter.x
    const cz = tmpCenter.z

    // 1) 直接定位
    let { i, j } = worldToCell(map, cx, cz)
    let cellIdx = j * width + i
    let didSnap = false

    // 2) 若不可走 → 螺旋吸附
    if (walkable[cellIdx] !== 1) {
      const found = spiralFindWalkable(walkable, width, height, i, j, snapR)
      if (!found) {
        warnings.push({ moduleName: m.name, reason: `中心点不可走，半径 ${snapR} 内无可走 cell` })
        failed++
        continue
      }
      i = found.i
      j = found.j
      cellIdx = j * width + i
      didSnap = true
    }

    // 3) 校验 moduleId 匹配
    const expectedMid = m.index + 1
    const gotMid = moduleIdMap[cellIdx]
    if (gotMid !== expectedMid) {
      warnings.push({
        moduleName: m.name,
        reason: `中心吸附后落到了 moduleId=${gotMid}（期望=${expectedMid}），可能 module 实际不可走或被覆盖`
      })
      failed++
      continue
    }

    // 反算回 cell 中心的世界坐标，存为 anchor.worldX/Z（与算法用到的格子完全对齐）
    const worldX = map.originX + (i + 0.5) * map.cellSize
    const worldZ = map.originZ + (j + 0.5) * map.cellSize

    const anchor: Anchor = {
      id: `${m.name}#1`,
      moduleName: m.name,
      worldX,
      worldZ,
      cellIdx,
      isDefault: true
    }
    out.set(m.name, [anchor])
    success++
    if (didSnap) snapped++
  }

  return {
    anchors: out,
    warnings,
    stats: { total: modules.filter((m) => m.loaded).length, success, snapped, failed }
  }
}

/**
 * 用户手动添加 anchor 的吸附工具：
 *   - 给定 (worldX, worldZ)
 *   - 若 cell 不可走 → 螺旋吸附
 *   - 返回吸附后的 { cellIdx, snappedWorldX, snappedWorldZ, moduleIdAtCell, snapped }
 *   - 不做 moduleId 校验（让调用方根据语义自行决定：minimap 添加模式下要求 moduleId 匹配；
 *     若不匹配则可以提示用户"该点位实际不属于这个 module"或允许跨 module 添加）
 */
export function snapToWalkable(
  map: WalkableMap,
  worldX: number,
  worldZ: number
): {
  cellIdx: number
  i: number
  j: number
  snappedWorldX: number
  snappedWorldZ: number
  moduleIdAtCell: number
  snapped: boolean
} | null {
  const { walkable, moduleIdMap, width, height } = map
  let { i, j } = worldToCell(map, worldX, worldZ)
  let cellIdx = j * width + i
  let snapped = false
  if (walkable[cellIdx] !== 1) {
    const found = spiralFindWalkable(walkable, width, height, i, j, defaultSnapRadius(width, height))
    if (!found) return null
    i = found.i
    j = found.j
    cellIdx = j * width + i
    snapped = true
  }
  return {
    cellIdx,
    i,
    j,
    snappedWorldX: map.originX + (i + 0.5) * map.cellSize,
    snappedWorldZ: map.originZ + (j + 0.5) * map.cellSize,
    moduleIdAtCell: moduleIdMap[cellIdx],
    snapped
  }
}
