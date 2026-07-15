<!--
@changelog
- v1.3.1 修复：简化头部注释格式，避免 Vite 导入分析异常
- v1.3.0 透传 activated-change 事件，用于左侧列表展示激活色块
- v1.2.0 编辑器页常驻 iframe 工作区，默认页仅为空态覆盖，不销毁缓存
- v1.1.0 透传退出事件到上层，支持仅退出当前编辑器实例
- v1.0.0 初始实现：编辑器导航页 iframe 页
/@changelog

@author DannyCheung
-->
<template>
  <IframeViewer
    :entry="entry"
    @create-editor="emit('create-editor')"
    @exit-editor="handleExitEditor"
    @activated-change="handleActivatedChange"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import IframeViewer from '../components/IframeViewer.vue';
import { useEditorsStore } from '../store/editors';

const emit = defineEmits<{
  (event: 'create-editor'): void;
  (event: 'exit-editor', id: string): void;
  (event: 'activated-change', ids: string[]): void;
}>();

const route = useRoute();
const store = useEditorsStore();

const entry = computed(() => {
  const id = typeof route.params.id === 'string' ? route.params.id : '';
  return store.findEntry(id);
});

function handleExitEditor(id: string) {
  emit('exit-editor', id);
}

function handleActivatedChange(ids: string[]) {
  emit('activated-change', ids);
}
</script>
