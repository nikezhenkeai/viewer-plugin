<!--
  @changelog
  | 版本   | 变更说明                                                                |
  | v1.0.0 | 自定义确认对话框：替换 window.confirm，支持暗色主题 / 焦点管理 / Esc 关闭 |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <Teleport to="body">
    <Transition name="me-modal">
      <div v-if="visible" class="me-modal-mask meta-editor-scope" @click="onMaskClick">
        <div
          class="me-modal-card"
          :class="`me-modal-${variant}`"
          role="dialog"
          aria-modal="true"
          @click.stop
        >
          <div class="me-modal-header">
            <component :is="iconComp" :size="18" class="me-modal-icon" />
            <div class="me-modal-title">{{ currentOpts.title || '提示' }}</div>
          </div>
          <div class="me-modal-body">{{ currentOpts.message }}</div>
          <div class="me-modal-actions">
            <button class="me-btn" type="button" @click="resolve(false)">
              {{ currentOpts.cancelText || '取消' }}
            </button>
            <button
              ref="okBtnRef"
              class="me-btn me-btn-primary"
              :class="{ danger: variant === 'danger' }"
              type="button"
              @click="resolve(true)"
            >
              {{ currentOpts.okText || '确定' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script lang="ts">
/**
 * 命令式 Confirm 对话框单例。
 *
 * 任意位置 `import { confirmDialog } from './ConfirmDialog.vue'` 调用，返回 Promise<boolean>。
 * 必须在某个组件树挂载一次 `<ConfirmDialog />`（推荐 MetaEditor 根节点）。
 *
 * 设计取舍：
 * - 用 module-level ref 中转，避免引入 reactive 单例 store 的样板代码
 * - 同一时刻只显示一个 dialog（多次 confirmDialog() 调用串行排队）
 *
 * 使用：
 * ```ts
 * const ok = await confirmDialog({
 *   title: '新建项目',
 *   message: '将丢弃当前未保存修改，是否继续？',
 *   variant: 'danger',
 * });
 * if (!ok) return;
 * ```
 */
import { ref } from 'vue';
import {
  AlertTriangle,
  Info,
  HelpCircle,
} from 'lucide-vue-next';

export type ConfirmVariant = 'info' | 'danger' | 'warn';

export interface ConfirmOptions {
  title?: string;
  message: string;
  okText?: string;
  cancelText?: string;
  variant?: ConfirmVariant;
}

interface PendingConfirm {
  opts: ConfirmOptions;
  resolve: (v: boolean) => void;
}

const _queue = ref<PendingConfirm[]>([]);

/** 命令式调用：弹出 confirm 对话框，返回 Promise<boolean> */
export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    _queue.value.push({ opts, resolve });
  });
}

/** 内部钩子：组件 setup 与外部 helpers 共享同一个 ref */
export function _useConfirmQueue() {
  return _queue;
}

const _iconOf = (variant: ConfirmVariant) => {
  switch (variant) {
    case 'danger':
      return AlertTriangle;
    case 'warn':
      return AlertTriangle;
    default:
      return HelpCircle;
  }
};

export { Info, _iconOf };
</script>

<script setup lang="ts">
import { computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';

const queue = _useConfirmQueue();
const okBtnRef = ref<HTMLButtonElement | null>(null);

/** 当前正在显示的 confirm（队首） */
const current = computed(() => queue.value[0] || null);
const visible = computed(() => !!current.value);
const currentOpts = computed<ConfirmOptions>(
  () => current.value?.opts || { message: '' },
);
const variant = computed<ConfirmVariant>(() => currentOpts.value.variant || 'info');
const iconComp = computed(() => _iconOf(variant.value));

/** 解析当前队首并出队 */
function resolve(result: boolean) {
  const pending = queue.value.shift();
  if (pending) pending.resolve(result);
}

/** 点击遮罩等同于"取消"（避免用户被卡死） */
function onMaskClick() {
  resolve(false);
}

/** Esc 取消 / Enter 确定（仅当对话框可见时拦截） */
const onKeyDown = (e: KeyboardEvent) => {
  if (!visible.value) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    resolve(false);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    resolve(true);
  }
};

/** 显示后自动聚焦"确定"按钮，方便键盘流回车确认 */
watch(visible, async (v) => {
  if (v) {
    await nextTick();
    okBtnRef.value?.focus();
  }
});

onMounted(() => window.addEventListener('keydown', onKeyDown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown));
</script>

<style scoped>
.me-modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
}

.me-modal-card {
  width: min(420px, 92vw);
  background: rgba(31, 31, 37, 0.98);
  border: 1px solid var(--me-border-strong, rgba(255, 255, 255, 0.15));
  border-radius: var(--me-radius-md, 8px);
  box-shadow: var(--me-shadow-lg, 0 16px 48px rgba(0, 0, 0, 0.5));
  color: var(--me-text-1, #f1f1f5);
  overflow: hidden;
}

.me-modal-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 18px 8px;
}

.me-modal-icon {
  flex-shrink: 0;
  color: var(--me-primary-hover, #818cf8);
}

.me-modal-danger .me-modal-icon,
.me-modal-warn .me-modal-icon {
  color: #f59e0b;
}

.me-modal-title {
  font-size: var(--me-fs-md, 14px);
  font-weight: var(--me-fw-semibold, 600);
}

.me-modal-body {
  padding: 4px 18px 18px;
  font-size: var(--me-fs-sm, 13px);
  color: var(--me-text-2, #cfcfd6);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.me-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(0, 0, 0, 0.2);
  border-top: 1px solid var(--me-border, rgba(255, 255, 255, 0.08));
}

/* 复用全局 .me-btn / .me-btn-primary，没有就内嵌兜底 */
.me-modal-actions :deep(.me-btn),
.me-modal-actions button {
  min-width: 76px;
  padding: 6px 14px;
  font-size: var(--me-fs-sm, 13px);
  border-radius: var(--me-radius, 6px);
  cursor: pointer;
  font-family: inherit;
  border: 1px solid var(--me-border-strong, rgba(255, 255, 255, 0.15));
  background: var(--me-bg-input, #2a2a32);
  color: var(--me-text-1, #f1f1f5);
  transition: all var(--me-trans-fast, 0.15s);
}

.me-modal-actions button:hover {
  background: var(--me-bg-hover, #34343c);
  border-color: var(--me-primary, #6366f1);
}

.me-modal-actions .me-btn-primary {
  background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
  border-color: transparent;
  color: #fff;
  box-shadow: 0 1px 3px rgba(99, 102, 241, 0.4);
}

.me-modal-actions .me-btn-primary:hover {
  filter: brightness(1.08);
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.5);
}

.me-modal-actions .me-btn-primary.danger {
  background: linear-gradient(135deg, #ef4444 0%, #f97316 100%);
  box-shadow: 0 1px 3px rgba(239, 68, 68, 0.4);
}

.me-modal-actions .me-btn-primary.danger:hover {
  box-shadow: 0 4px 12px rgba(239, 68, 68, 0.5);
}

/* —— 进出动画 —— */
.me-modal-enter-active,
.me-modal-leave-active {
  transition: opacity 0.18s ease;
}

.me-modal-enter-active .me-modal-card,
.me-modal-leave-active .me-modal-card {
  transition: transform 0.2s ease, opacity 0.18s ease;
}

.me-modal-enter-from,
.me-modal-leave-to {
  opacity: 0;
}

.me-modal-enter-from .me-modal-card,
.me-modal-leave-to .me-modal-card {
  transform: translateY(-10px) scale(0.97);
  opacity: 0;
}
</style>
