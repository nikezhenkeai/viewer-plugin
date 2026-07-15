<!--
  @changelog
  | 版本   | 变更说明                                                  |
  | v0.5.0 | 数组类字段统一头部：标签 + 计数徽章 + 新增按钮             |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <div class="list-header">
    <span class="list-label">{{ label }}</span>
    <span class="list-count">{{ count }}</span>
    <button class="add-item-btn" @click="$emit('add')">
      <Plus :size="11" :stroke-width="2.5" />
      <span>新增</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { Plus } from 'lucide-vue-next';

defineProps<{
  label: string;
  count: number;
}>();
defineEmits<{ (e: 'add'): void }>();
</script>

<style scoped>
.list-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 0 6px;
}

.list-label {
  font-size: var(--me-fs-sm);
  color: var(--me-text-3);
  font-weight: var(--me-fw-medium);
}

.list-count {
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
  background: var(--me-bg-hover);
  padding: 1px 7px;
  border-radius: 999px;
  min-width: 20px;
  text-align: center;
}

.add-item-btn {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: transparent;
  color: var(--me-text-3);
  border: 1px dashed var(--me-border-strong);
  padding: 3px 10px;
  border-radius: var(--me-radius);
  font-size: var(--me-fs-xs);
  font-family: inherit;
  cursor: pointer;
  transition: all var(--me-trans-fast);
}

.add-item-btn:hover {
  color: var(--me-primary-hover);
  border-color: var(--me-primary);
  border-style: solid;
  background: var(--me-primary-bg);
}
</style>
