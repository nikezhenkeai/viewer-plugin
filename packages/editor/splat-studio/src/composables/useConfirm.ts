/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                                                | 关联                                       |
 * | v1.0.0 | 初始实现：模块级单例 confirm 队列；Promise<boolean> API；支持 default/danger 两种语义；与 ConfirmDialogHost 配套使用                                     | REQ: 统一 window.confirm → 自定义 ConfirmDialog |
 * /@changelog
 *
 * @author v_djlzhou
 *
 * Confirm 对话框 — 模块级单例，组件外/内都能调用。
 *
 * 用法:
 *   import { confirm } from '../composables/useConfirm'
 *
 *   const ok = await confirm({
 *     title: '确认删除',
 *     message: `确定要删除「${name}」吗？`,
 *     confirmText: '删除',
 *     kind: 'danger',
 *   })
 *   if (!ok) return
 *
 * 设计要点:
 *   · Promise 包装 → 替换 window.confirm 时调用方代码改动最小
 *   · 模块级单例 + 队列：同时多个 confirm 时按顺序排队展示（不会叠层）
 *     —— 实际场景几乎不会出现，但代码层面避免漏洞
 *   · 不暴露 dismiss(id)：用户必须从对话框做出选择，外部代码不能强制取消
 *     例外：组件卸载时的清理由 ConfirmDialogHost 内部处理
 */

import { ref, computed } from 'vue'

export type ConfirmKind = 'default' | 'danger'

export interface ConfirmOptions {
  /** 标题，10 字以内最佳；默认"确认操作" */
  title?: string
  /** 主体描述；建议含被操作对象名让用户对齐心智 */
  message: string
  /** 确认按钮文案；默认"确认" */
  confirmText?: string
  /** 取消按钮文案；默认"取消" */
  cancelText?: string
  /**
   * 语义类型，决定主按钮颜色：
   *   default — 蓝色（普通确认，如"覆盖文件"）
   *   danger  — 红色（破坏性，如"删除"，且首次焦点落在 Cancel 上更安全）
   */
  kind?: ConfirmKind
}

interface ConfirmRequest extends Required<Omit<ConfirmOptions, 'title' | 'confirmText' | 'cancelText'>> {
  id: number
  title: string
  confirmText: string
  cancelText: string
  resolve: (value: boolean) => void
}

const queue = ref<ConfirmRequest[]>([])
let nextId = 1

/** 当前展示中的请求（队首）；ConfirmDialogHost 监听此 computed 渲染 */
export const currentRequest = computed<ConfirmRequest | null>(
  () => queue.value[0] ?? null,
)

/**
 * 弹出确认对话框，返回 Promise<boolean>。
 *
 * - 用户点确认 → resolve(true)
 * - 用户点取消 / 按 Esc / 点击遮罩 → resolve(false)
 *
 * 多个 confirm 调用会按顺序排队，前一个 settle 后再展示下一个。
 */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const req: ConfirmRequest = {
      id: nextId++,
      title: options.title ?? '确认操作',
      message: options.message,
      confirmText: options.confirmText ?? '确认',
      cancelText: options.cancelText ?? '取消',
      kind: options.kind ?? 'default',
      resolve,
    }
    queue.value.push(req)
  })
}

/**
 * 内部 API：响应当前请求的用户决策，并出队。
 * 仅供 ConfirmDialogHost 调用。
 */
export function _resolveTopRequest(value: boolean): void {
  const top = queue.value[0]
  if (!top) return
  top.resolve(value)
  queue.value.shift()
}
