<!--
  ToastHost — 全局 Toast 渲染挂载点

  - 与 useToast 模块级队列配套：所有 toast.success/error/... 都汇入这里
  - Teleport 到 body 顶部居中，避开 SplatStudio 根的 overflow:hidden 与 z-index 上下文
  - 单一实例：在 SplatStudio.vue 根挂一次即可，无需每个组件自己 host
  - 视觉：与 ExportErrorDialog 同一色系（emerald/red/sky/amber + 10/30 透明度）

  @changelog
  | 版本   | 变更说明                                              | 关联                                       |
  | v1.0.0 | 初始实现：列表渲染 + 入场淡入下移 + 出场淡出上移 + 点击手动关闭 | REQ: 文件菜单 — 导入完成轻量提示反馈        |
  | v1.1.0 | 支持 ToastEntry.actions：消息下方渲染操作按钮行（[恢复][放弃] 等）；按钮点击 .stop 阻止冒泡避免误触外层 dismiss；有 actions 时禁用外层整体点击关闭（防误关） | REQ: 标注草稿自动存档 |

  @author v_djlzhou
-->
<script setup lang="ts">
import { computed } from 'vue'
import type { ToastKind } from '../../composables/useToast'
import { useToastEntries, dismiss } from '../../composables/useToast'

const entries = useToastEntries()

/* ============================================================
 * 视觉配置：每种 kind 的图标 + 配色 + a11y role
 *
 * 配色规则与 ExportErrorDialog.red-* 系列对齐：
 *   text-{c}-300  字体主色
 *   bg-{c}-500/10  半透明背景
 *   border-{c}-500/30  边框
 *   text-{c}-400  图标色
 * ============================================================ */
type ToastVisual = {
  icon: string
  textCls: string
  iconCls: string
  bgCls: string
  borderCls: string
  /** a11y：error/warning 用 alert，其他用 status */
  role: 'alert' | 'status'
}

const VISUALS: Record<ToastKind, ToastVisual> = {
  success: {
    icon: '✓',
    textCls: 'text-emerald-200',
    iconCls: 'text-emerald-400',
    bgCls: 'bg-emerald-500/15',
    borderCls: 'border-emerald-500/40',
    role: 'status',
  },
  error: {
    icon: '✕',
    textCls: 'text-red-200',
    iconCls: 'text-red-400',
    bgCls: 'bg-red-500/15',
    borderCls: 'border-red-500/40',
    role: 'alert',
  },
  warning: {
    icon: '!',
    textCls: 'text-amber-200',
    iconCls: 'text-amber-400',
    bgCls: 'bg-amber-500/15',
    borderCls: 'border-amber-500/40',
    role: 'alert',
  },
  info: {
    icon: 'i',
    textCls: 'text-sky-200',
    iconCls: 'text-sky-400',
    bgCls: 'bg-sky-500/15',
    borderCls: 'border-sky-500/40',
    role: 'status',
  },
}

const items = computed(() =>
  entries.value.map((e) => ({ ...e, visual: VISUALS[e.kind] })),
)
</script>

<template>
  <Teleport to="body">
    <!--
      固定顶部居中的 stack 容器。
      pointer-events-none 让背景可正常交互，单条 toast 用 pointer-events-auto 接收点击。
      z-[1100] 高于 ExportErrorDialog 的 1000（toast 永远盖在所有 Dialog 之上）。
    -->
    <div
      class="fixed top-12 left-1/2 -translate-x-1/2 z-[1100] flex flex-col items-center gap-2
             pointer-events-none"
    >
      <TransitionGroup
        name="toast"
        tag="div"
        class="flex flex-col items-center gap-2"
      >
        <div
          v-for="item in items"
          :key="item.id"
          :role="item.visual.role"
          :class="[
            'pointer-events-auto select-none',
            'min-w-[220px] max-w-[480px] px-3.5 py-2',
            'flex flex-col gap-1.5 text-xs font-medium',
            'border rounded-md shadow-dropdown backdrop-blur-md',
            item.visual.bgCls,
            item.visual.borderCls,
            item.visual.textCls,
            // 无 actions 时整体可点击关闭；有 actions 时禁用（防误触关闭）
            item.actions?.length ? '' : 'cursor-pointer',
          ]"
          @click="item.actions?.length ? undefined : dismiss(item.id)"
        >
          <!-- 图标 + 消息行 -->
          <div class="flex items-center gap-2.5">
            <span
              :class="[
                'inline-flex items-center justify-center',
                'w-4 h-4 rounded-full text-[10px] font-bold shrink-0',
                'bg-black/20',
                item.visual.iconCls,
              ]"
            >{{ item.visual.icon }}</span>
            <span class="break-words flex-1">{{ item.message }}</span>
          </div>

          <!-- 操作按钮行（v1.1.0，仅有 actions 时渲染） -->
          <div
            v-if="item.actions?.length"
            class="flex gap-1.5 justify-end"
          >
            <button
              v-for="action in item.actions"
              :key="action.label"
              type="button"
              class="px-2.5 py-0.5 text-[11px] rounded border border-current/30
                     hover:bg-white/10 active:bg-white/20 transition-colors cursor-pointer"
              @click.stop="() => { action.onClick(); dismiss(item.id) }"
            >
              {{ action.label }}
            </button>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
/* 入场：从上方淡入下移；出场：原地淡出上移。 */
.toast-enter-from {
  opacity: 0;
  transform: translateY(-8px);
}
.toast-enter-to {
  opacity: 1;
  transform: translateY(0);
}
.toast-leave-from {
  opacity: 1;
  transform: translateY(0);
}
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}
/* 列表中其他元素移位时也加过渡，避免 toast 上移有跳变 */
.toast-move {
  transition: transform 200ms ease;
}
</style>
