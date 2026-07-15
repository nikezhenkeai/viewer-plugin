<!--
  @changelog
  | 版本   | 变更说明                         | 关联                |
  | v1.0.0 | 初始实现：编辑器导航页空态页面   | REQ: feat-navigator |
  /@changelog

  @author DannyCheung
-->
<template>
  <div
    class="flex h-full items-center justify-center rounded-[28px] border border-white/70 bg-white/70 p-8 shadow-glass backdrop-blur-xl"
  >
    <div class="max-w-xl text-center">
      <div
        class="mx-auto mb-5 flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-navigator-blue to-navigator-soft text-white shadow-card"
      >
        <Compass class="size-7" />
      </div>
      <h2 class="text-2xl font-semibold text-slate-900">选择一个编辑器开始工作</h2>
      <p class="mt-3 text-sm leading-7 text-slate-500">
        左侧列表会展示内置与自定义编辑器。你可以把资产转换、场景搭建、材质配置等 Web
        编辑器统一收纳到这里，点击后在右侧工作区直接打开。
      </p>
      <button
        class="mt-6 rounded-2xl bg-navigator-blue px-5 py-3 text-sm font-medium text-white shadow-card transition hover:-translate-y-0.5 hover:bg-navigator-deep"
        type="button"
        @click="$emit('create-editor')"
      >
        <Plus class="mr-2 inline size-4" /> 新增团队编辑器入口
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Compass, Plus } from 'lucide-vue-next';

defineEmits<{
  'create-editor': [];
}>();
</script>
