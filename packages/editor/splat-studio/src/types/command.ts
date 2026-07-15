/**
 * @changelog
 * | 版本   | 变更说明                          | 关联                                                                 |
 * | v1.0.0 | 初始实现：Command 接口 + 实体快照类型 | REQ: 20260512-splat-studio-undo-redo TECH: 编辑器撤销重做方案 §2 |
 * /@changelog
 *
 * @author v_djlzhou
 */

import type { FloorConfigItem, PropConfigItem } from './scene-config'

/* ============================================================
 * Command 协议
 * ============================================================ */

/**
 * 可撤销命令的统一接口。
 *
 * execute/undo 返回 boolean：
 * - true = 操作成功，栈可安全移动
 * - false = 目标对象已不存在 / 场景已切换等异常，historyStore 据此决定是否移动栈
 */
export interface Command {
  /** 命令名称（用于 UI 展示，如 "移动 floor_1"） */
  readonly label: string
  /** 执行（首次执行 + redo） */
  execute(): boolean
  /** 撤销 */
  undo(): boolean
}

/* ============================================================
 * 实体快照类型
 * ============================================================ */

/** 可编辑实体的类型标识 */
export type EditableEntityKind = 'floor' | 'prop'

/** 实体完整快照（包含 kind 鉴别联合） */
export type EditableEntitySnapshot =
  | { kind: 'floor'; data: FloorConfigItem }
  | { kind: 'prop'; data: PropConfigItem }
