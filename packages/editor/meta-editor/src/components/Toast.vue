<!--
  @changelog
  | 版本   | 变更说明                                                                |
  | v1.0.0 | 轻量 Toast：自动消失、堆叠、四种语义色（info/success/warn/error）       |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <Teleport to="body">
    <div class="me-toast-container meta-editor-scope">
      <TransitionGroup name="me-toast">
        <div
          v-for="t in store"
          :key="t.id"
          class="me-toast"
          :class="`me-toast-${t.type}`"
          @click="dismiss(t.id)"
        >
          <component :is="iconOf(t.type)" :size="16" class="me-toast-icon" />
          <div class="me-toast-content">
            <div v-if="t.title" class="me-toast-title">{{ t.title }}</div>
            <div class="me-toast-msg">{{ t.message }}</div>
          </div>
          <X :size="14" class="me-toast-close" />
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<!-- 普通 <script>：暴露命令式 API（任意位置 import 即可使用），与组件共享同一个 store ref -->
<script lang="ts">
import { ref } from 'vue';
import { Info, CheckCircle2, AlertTriangle, XCircle, X } from 'lucide-vue-next';

export type ToastType = 'info' | 'success' | 'warn' | 'error';

interface ToastItem {
  id: number;
  type: ToastType;
  title?: string;
  message: string;
  timer?: number;
}

interface ToastOptions {
  type?: ToastType;
  title?: string;
  message: string;
  /** 自动消失毫秒数；0 表示需手动点击关闭。默认 4000 */
  duration?: number;
}

/**
 * 全局 Toast store（module 级单例）。
 *
 * - 任意位置可 `import { pushToast } from './Toast.vue'` 调用
 * - 必须在某个组件树挂载一次 `<Toast />`（推荐 MetaEditor 根节点），否则 toast 不会显示
 */
const _store = ref<ToastItem[]>([]);
let _idSeed = 1;

export function pushToast(opts: ToastOptions): number {
  const id = _idSeed++;
  const entry: ToastItem = {
    id,
    type: opts.type ?? 'info',
    title: opts.title,
    message: opts.message,
  };
  _store.value.push(entry);
  const dur = opts.duration ?? 4000;
  if (dur > 0) {
    entry.timer = window.setTimeout(() => {
      const i = _store.value.findIndex((t) => t.id === id);
      if (i >= 0) _store.value.splice(i, 1);
    }, dur);
  }
  return id;
}

export function dismissToast(id: number): void {
  const i = _store.value.findIndex((t) => t.id === id);
  if (i >= 0) {
    const [removed] = _store.value.splice(i, 1);
    if (removed.timer) window.clearTimeout(removed.timer);
  }
}

/** 内部钩子：组件 setup 与外部 helpers 共享同一个 ref */
export function _useToastStore() {
  return _store;
}

const _iconOf = (type: ToastType) => {
  switch (type) {
    case 'success':
      return CheckCircle2;
    case 'warn':
      return AlertTriangle;
    case 'error':
      return XCircle;
    default:
      return Info;
  }
};

export { X, _iconOf };
</script>

<script setup lang="ts">
import { onBeforeUnmount } from 'vue';

const store = _useToastStore();
const iconOf = _iconOf;
const dismiss = dismissToast;

onBeforeUnmount(() => {
  // 卸载时清掉所有定时器，避免内存泄漏
  for (const t of store.value) {
    if (t.timer) window.clearTimeout(t.timer);
  }
});
</script>

<style scoped>
.me-toast-container {
  position: fixed;
  top: 60px;
  right: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 9999;
  pointer-events: none;
}

.me-toast {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 280px;
  max-width: 420px;
  padding: 10px 12px;
  border-radius: var(--me-radius-md, 8px);
  background: rgba(31, 31, 37, 0.96);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--me-border, rgba(255, 255, 255, 0.1));
  box-shadow: var(--me-shadow-lg, 0 8px 24px rgba(0, 0, 0, 0.3));
  color: var(--me-text-1, #f1f1f5);
  font-size: var(--me-fs-md, 13px);
  cursor: pointer;
  transition: transform var(--me-trans-fast, 0.15s);
}

.me-toast:hover {
  transform: translateX(-2px);
}

.me-toast-icon {
  flex-shrink: 0;
  margin-top: 1px;
}

.me-toast-content {
  flex: 1;
  min-width: 0;
}

.me-toast-title {
  font-weight: var(--me-fw-semibold, 600);
  font-size: var(--me-fs-md, 13px);
  margin-bottom: 2px;
}

.me-toast-msg {
  font-size: var(--me-fs-sm, 12px);
  color: var(--me-text-2, #cfcfd6);
  line-height: 1.5;
  word-break: break-word;
}

.me-toast-close {
  flex-shrink: 0;
  color: var(--me-text-4, #6e6e7a);
  opacity: 0.6;
  margin-top: 1px;
}

.me-toast:hover .me-toast-close {
  opacity: 1;
}

.me-toast-info .me-toast-icon {
  color: var(--me-primary-hover, #818cf8);
}

.me-toast-success {
  border-color: rgba(34, 197, 94, 0.4);
}

.me-toast-success .me-toast-icon {
  color: #22c55e;
}

.me-toast-warn {
  border-color: rgba(245, 158, 11, 0.4);
}

.me-toast-warn .me-toast-icon {
  color: #f59e0b;
}

.me-toast-error {
  border-color: rgba(239, 68, 68, 0.4);
}

.me-toast-error .me-toast-icon {
  color: #ef4444;
}

/* —— 进出动画 —— */
.me-toast-enter-active,
.me-toast-leave-active {
  transition: all 0.25s ease;
}

.me-toast-enter-from {
  opacity: 0;
  transform: translateX(20px);
}

.me-toast-leave-to {
  opacity: 0;
  transform: translateX(20px);
}
</style>
