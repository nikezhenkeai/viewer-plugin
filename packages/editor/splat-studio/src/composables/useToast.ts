/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                        | 关联                                       |
 * | v1.0.0 | 初始实现：模块级单例 toast 队列；success/error/info/warning 四种语义；自动消失（默认 2.5s，error 3.5s）；与 ToastHost 配套使用 | REQ: 文件菜单 — 导入完成轻量提示反馈        |
 * | v1.1.0 | 新增 ToastAction + ToastEntry.actions 字段：允许 toast 携带操作按钮（[恢复][放弃] 等）；push/toast.* 签名新增可选 actions 参数；duration=0 表示不自动消失（用于需用户主动选择的场景） | REQ: 标注草稿自动存档 |
 * /@changelog
 *
 * @author v_djlzhou
 *
 * Toast 通知 — 模块级单例，组件外/内都能调用。
 *
 * 用法:
 *   import { toast } from '../composables/useToast'
 *   toast.success('导入成功')
 *   toast.error('导入失败：JSON 解析错误', 5000)
 *
 * 设计要点:
 *   · 单例 ref 数组：所有调用方共享同一队列，ToastHost 只需挂一次
 *   · 模块级 state（非 useToast() factory）：避免每次调用都创建新 ref，且非组件代码（utils/error handlers）也能用
 *   · 自动 dismiss：定时器 ID 挂在 entry 上，手动 dismiss 时同步清掉避免泄漏
 *   · id 用单调递增计数器：vue 列表 :key 稳定，避免动画错位
 *   · 不暴露 push() 而是封装 success/error/info/warning：保持调用点语义清晰
 */

import { ref } from 'vue'

export type ToastKind = 'success' | 'error' | 'info' | 'warning'

/**
 * Toast 操作按钮（v1.1.0）。
 * 点击后由 ToastHost 自动关闭该 toast，无需 onClick 内部手动 dismiss。
 */
export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastEntry {
  id: number
  kind: ToastKind
  message: string
  /** 自动消失定时器 ID（用于手动 dismiss 时清理） */
  timerId?: ReturnType<typeof setTimeout>
  /**
   * 可选操作按钮（v1.1.0）。
   * 存在时 ToastHost 在消息下方渲染按钮行；
   * duration=0 配合使用可实现"不自动消失、等用户选择"语义。
   */
  actions?: ToastAction[]
}

/** 默认显示时长（毫秒）。error 比其他长 1s 给用户更多阅读时间。 */
const DEFAULT_DURATION: Record<ToastKind, number> = {
  success: 2500,
  info: 2500,
  warning: 3000,
  error: 3500,
}

/** 模块级单例队列（注意：跨组件共享，无需 provide/inject） */
const entries = ref<ToastEntry[]>([])
let nextId = 1

function push(kind: ToastKind, message: string, duration?: number, actions?: ToastAction[]): number {
  const id = nextId++
  const ms = duration ?? DEFAULT_DURATION[kind]
  const entry: ToastEntry = { id, kind, message, actions }
  // 必须先 push 入数组再设 timer，避免 timer 触发时 entry 还没在队列里
  entries.value.push(entry)
  if (ms > 0) {
    entry.timerId = setTimeout(() => dismiss(id), ms)
  }
  return id
}

export function dismiss(id: number): void {
  const idx = entries.value.findIndex((e) => e.id === id)
  if (idx === -1) return
  const e = entries.value[idx]
  if (e.timerId) clearTimeout(e.timerId)
  entries.value.splice(idx, 1)
}

/** 清空所有 toast（一般在页面切换时调用，组件内通常不需要） */
export function dismissAll(): void {
  for (const e of entries.value) {
    if (e.timerId) clearTimeout(e.timerId)
  }
  entries.value = []
}

/**
 * 对外的便捷 API。重要：四个方法都返回 toast id，便于调用方手动 dismiss。
 *
 * duration 传 0 表示不自动消失（用于需用户主动选择的场景，如草稿恢复提示）；
 * 不传则取该 kind 的默认值。
 * actions 传入时 ToastHost 在消息下方渲染操作按钮，点击后自动关闭 toast。
 */
export const toast = {
  success: (message: string, duration?: number, actions?: ToastAction[]) => push('success', message, duration, actions),
  error:   (message: string, duration?: number, actions?: ToastAction[]) => push('error',   message, duration, actions),
  info:    (message: string, duration?: number, actions?: ToastAction[]) => push('info',    message, duration, actions),
  warning: (message: string, duration?: number, actions?: ToastAction[]) => push('warning', message, duration, actions),
}

/** 给 ToastHost 内部用：暴露只读队列引用。外部组件请勿直接读写。 */
export function useToastEntries() {
  return entries
}
