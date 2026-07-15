<!--
  @changelog
  - v1.0.0 初始实现：应用主框架（顶栏 + 路由 + 底栏）
  - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
  /@changelog

  @author DannyCheung
-->
<template>
  <div class="flex h-full min-h-0 flex-col bg-slate-950 text-slate-50">
    <TopBar />
    <main class="min-h-0 flex-1">
      <RouterView />
    </main>
    <StatusBar />
  </div>
</template>

<script setup lang="ts">
import { RouterView } from 'vue-router';

import StatusBar from './components/StatusBar.vue';
import TopBar from './components/TopBar.vue';
</script>
