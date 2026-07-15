<!--
  @changelog
  | 版本   | 变更说明                                                          |
  | v0.1.0 | 左侧操作菜单：场景编辑 / Raw 模式 Tab                             |
  | v0.2.0 | 美化：lucide 图标替换、删除 ProjectSetting Tab、激活态光斑效果   |
  | v0.3.0 | 布局调整：从纵向窄列改为面板底部横向 Tab 栏（图标 + 文字横排）    |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <div class="bottom-tabs">
    <button
      class="tab"
      :class="{ active: activeTab === 'scene' }"
      @click="$emit('switch', 'scene')"
    >
      <Layers :size="15" :stroke-width="2" />
      <span class="tab-label">场景编辑</span>
    </button>

    <button
      class="tab"
      :class="{ active: activeTab === 'raw' }"
      @click="$emit('switch', 'raw')"
    >
      <Code2 :size="15" :stroke-width="2" />
      <span class="tab-label">Raw 模式</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { Layers, Code2 } from 'lucide-vue-next';

defineProps<{ activeTab: 'scene' | 'raw' }>();
defineEmits<{ (e: 'switch', tab: 'scene' | 'raw'): void }>();
</script>

<style scoped>
.bottom-tabs {
  flex-shrink: 0;
  display: flex;
  align-items: stretch;
  height: 44px;
  background: var(--me-bg-base);
  border-top: 1px solid var(--me-border);
  user-select: none;
}

.tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  color: var(--me-text-4);
  background: transparent;
  border: none;
  font-family: inherit;
  font-size: var(--me-fs-md);
  font-weight: var(--me-fw-medium);
  letter-spacing: 0.3px;
  position: relative;
  transition: all var(--me-trans-fast);
  padding: 0 12px;
}

.tab :deep(svg) {
  transition: transform var(--me-trans);
}

.tab:hover {
  color: var(--me-text-2);
  background: var(--me-bg-hover);
}

.tab:hover :deep(svg) {
  transform: scale(1.08);
}

.tab.active {
  color: var(--me-primary-hover);
  background: var(--me-primary-bg);
}

.tab.active :deep(svg) {
  filter: drop-shadow(0 0 6px rgba(99, 102, 241, 0.6));
}

/* 顶部高亮条 */
.tab.active::before {
  content: '';
  position: absolute;
  top: 0;
  left: 12px;
  right: 12px;
  height: 2px;
  background: linear-gradient(90deg, #6366f1 0%, #a855f7 100%);
  border-radius: 0 0 2px 2px;
  box-shadow: 0 0 8px rgba(99, 102, 241, 0.6);
}

/* Tab 之间的分隔线 */
.tab + .tab {
  border-left: 1px solid var(--me-border);
}

.tab-label {
  font-size: var(--me-fs-md);
}
</style>
