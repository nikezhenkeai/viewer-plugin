<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'

const props = withDefaults(
  defineProps<{
    icon: Component
    size?: number
    active?: boolean
    tooltip?: string
    disabled?: boolean
  }>(),
  { size: 18, active: false, disabled: false },
)

const btnClass = computed(() => [
  'icon-btn flex items-center justify-center w-8 h-8 rounded-md transition-all duration-100',
  'cursor-pointer no-select relative',
  props.disabled
    ? 'opacity-30 cursor-not-allowed text-text-subtle'
    : props.active
      ? 'bg-accent text-white shadow-[0_0_8px_rgba(65,132,210,0.3)]'
      : 'text-text-muted hover:bg-bg-hover hover:text-text-primary active:bg-bg-active active:scale-95',
])
</script>

<template>
  <button :class="btnClass" :disabled="disabled">
    <component :is="icon" :size="size" />
    <span v-if="tooltip" class="icon-btn-tooltip">{{ tooltip }}</span>
  </button>
</template>

<style scoped>
.icon-btn-tooltip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 10px;
  border-radius: 4px;
  background: #242428;
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
  color: rgba(255, 255, 255, 0.85);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
  z-index: 100;
}

/* 底部小三角 */
.icon-btn-tooltip::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-top-color: #242428;
}

.icon-btn:hover .icon-btn-tooltip {
  opacity: 1;
}
</style>
