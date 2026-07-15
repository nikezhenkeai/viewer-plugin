<!--
  @changelog
  - v1.0.0 初始实现：三栏工作台骨架
  - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
  /@changelog

  @author DannyCheung
-->
<template>
  <div class="flex h-full min-h-0 bg-slate-950">
    <aside class="flex h-full w-[280px] shrink-0 flex-col border-r border-slate-700">
      <section class="flex min-h-0 flex-1 flex-col border-b border-slate-700 p-3">
        <ImportDropZone />
        <FileTabs class="mt-3 min-h-0 flex-1" />
      </section>
      <section class="min-h-0 flex-1 p-3">
        <AnimationList />
      </section>
    </aside>

    <section class="min-w-[480px] flex-1 p-3">
      <PreviewCanvas />
    </section>

    <aside class="h-full w-[320px] shrink-0 border-l border-slate-700 p-3">
      <ParamPanel />
    </aside>
  </div>
</template>

<script setup lang="ts">
import AnimationList from '../components/AnimationList.vue';
import FileTabs from '../components/FileTabs.vue';
import ImportDropZone from '../components/ImportDropZone.vue';
import ParamPanel from '../components/ParamPanel.vue';
import PreviewCanvas from '../components/PreviewCanvas.vue';
</script>
