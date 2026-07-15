<!--
  ConfirmDialogHost — 全局 Confirm 对话框渲染挂载点

  设计主张（参考 ui-ux-pro-max skill 五条铁则）:
    1. 「主役を1つ決めろ」: 主役 = 主按钮（danger 红色 / default 蓝色），其余元素全部弱化
    2. 「70点を並べるな」: 标题 small + 灰、描述 normal + 主色、Cancel ghost、Confirm 实色 —— 4 段明确的视觉重量分级
    3. 「抑制」: 单色背景、无 backdrop-blur 装饰、无 hover scale、无图标堆叠
    4. 安全默认: danger 类弹出时焦点落 Cancel（避免下意识 Enter 误触发删除）；default 类焦点落 Confirm（提升完成效率）
    5. 键盘一致: Esc → 取消（与 ExportErrorDialog / OpenSceneUrlDialog 同步）；Enter → 确认（焦点在按钮上时浏览器原生行为，无需 JS 处理）

  与 useConfirm 模块级 currentRequest 单例配套；SplatStudio.vue 根挂一次。

  @changelog
  | 版本   | 变更说明                                                                 | 关联                                       |
  | v1.0.0 | 初始实现：双按钮（主役 + ghost）、危险态红色、Esc/Enter/遮罩、焦点策略   | REQ: 统一 window.confirm → 自定义 ConfirmDialog |

  @author v_djlzhou
-->
<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { currentRequest, _resolveTopRequest } from '../../composables/useConfirm'

const visible = computed(() => currentRequest.value !== null)
const req = computed(() => currentRequest.value)

const confirmBtnRef = ref<HTMLButtonElement | null>(null)
const cancelBtnRef = ref<HTMLButtonElement | null>(null)

/* ============================================================
 * 焦点策略（安全默认）:
 *   · danger 类 → 焦点落 Cancel
 *     破坏性操作下，用户下意识按 Enter 应该是"放弃"而非"删除"。
 *     这是 macOS / Windows 系统对话框的统一约定。
 *   · default 类 → 焦点落 Confirm
 *     普通确认提升完成效率（如"覆盖文件"，用户已经决定要覆盖了）。
 * ============================================================ */
watch(
  () => req.value?.id,
  async (id) => {
    if (id === undefined) return
    await nextTick()
    if (req.value?.kind === 'danger') {
      cancelBtnRef.value?.focus()
    } else {
      confirmBtnRef.value?.focus()
    }
  },
)

function onConfirm() {
  _resolveTopRequest(true)
}

function onCancel() {
  _resolveTopRequest(false)
}

function onOverlayClick() {
  // 点击遮罩 = 取消（与 ExportErrorDialog 行为一致）
  onCancel()
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    onCancel()
  }
  // Enter 不需要主动处理：当焦点在按钮上时浏览器会自然触发 click
}
</script>

<template>
  <Teleport to="body">
    <!--
      与 ExportErrorDialog 同套遮罩样式：bg-black/50（不加 backdrop-blur 装饰）
      z-[1050] 居中：在 ExportErrorDialog (1000) 之上、ToastHost (1100) 之下
      —— 让 confirm 能盖在错误对话框上（少见但合理），但 toast 永远可见
    -->
    <div
      v-if="visible && req"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/50"
      @click.self="onOverlayClick"
      @keydown="onKeydown"
    >
      <div
        class="w-[400px] max-w-[90vw] bg-[#242428] border border-border-strong rounded-lg
               shadow-dropdown overflow-hidden"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="`confirm-title-${req.id}`"
        :aria-describedby="`confirm-msg-${req.id}`"
      >
        <!-- Body: 标题 + 描述（不堆图标，留给"主按钮"做主役） -->
        <div class="px-5 pt-5 pb-4 flex flex-col gap-2">
          <h2
            :id="`confirm-title-${req.id}`"
            class="text-sm font-semibold text-text-primary"
          >
            {{ req.title }}
          </h2>
          <p
            :id="`confirm-msg-${req.id}`"
            class="text-xs text-text-secondary leading-relaxed whitespace-pre-line"
          >
            {{ req.message }}
          </p>
        </div>

        <!--
          Footer: Cancel(ghost) + Confirm(实色主役)
          danger:  Confirm = 红
          default: Confirm = accent 蓝（项目主色）
          排列：Cancel 在左、Confirm 在右 —— Windows/Linux 约定（macOS 相反但 Web 跨平台多采用 Win 顺序）
        -->
        <div
          class="flex items-center justify-end gap-2 h-12 px-4 border-t border-border bg-[#1a1a1d]"
        >
          <button
            ref="cancelBtnRef"
            class="h-7 px-3 text-xs text-text-secondary hover:text-text-primary
                   hover:bg-bg-hover rounded transition-colors cursor-pointer"
            @click="onCancel"
          >
            {{ req.cancelText }}
          </button>
          <button
            ref="confirmBtnRef"
            :class="[
              'h-7 px-4 text-xs font-medium text-white rounded transition-colors cursor-pointer',
              req.kind === 'danger'
                ? 'bg-red-600 hover:bg-red-500'
                : 'bg-accent hover:bg-accent-hover',
            ]"
            @click="onConfirm"
          >
            {{ req.confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>


<style scoped>
button {
    outline: none;
}

</style>