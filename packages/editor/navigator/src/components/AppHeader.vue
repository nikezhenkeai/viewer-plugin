<!--
  @changelog
  | 版本   | 变更说明                                           | 关联                |
  | v1.1.0 | 新增恢复默认按钮并支持触发二次确认恢复配置         | REQ: feat-navigator |
  | v1.0.0 | 初始实现：编辑器导航页顶部操作栏                   | REQ: feat-navigator |
  /@changelog

  @author DannyCheung
-->
<template>
  <header
    class="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-white/60 bg-white/75 px-5 shadow-sm backdrop-blur-xl"
  >
    <div class="flex items-center gap-3">
      <div
        class="flex size-9 items-center justify-center rounded-2xl bg-gradient-to-br from-navigator-blue to-navigator-soft text-white shadow-card"
      >
        <PanelsTopLeft class="size-4" />
      </div>
      <div>
        <h1 class="text-[20px] font-semibold leading-tight text-slate-900">Editor Navigator</h1>
        <p class="text-xs text-slate-500">统一管理并内嵌打开团队编辑器页面</p>
      </div>
    </div>

    <div class="flex items-center gap-2">
      <button
        class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 shadow-sm transition hover:-translate-y-0.5 hover:bg-slate-50"
        type="button"
        @click="$emit('import')"
      >
        <Upload class="mr-1 inline size-4" /> 导入
      </button>
      <button
        class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 shadow-sm transition hover:-translate-y-0.5 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        :disabled="!canExport"
        @click="$emit('export')"
      >
        <Download class="mr-1 inline size-4" /> 导出
      </button>
      <button
        class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-amber-100"
        type="button"
        @click="$emit('restore-default')"
      >
        <RotateCcw class="mr-1 inline size-4" /> 恢复默认
      </button>
      <button
        class="rounded-xl bg-navigator-blue px-4 py-2 text-sm font-medium text-white shadow-card transition hover:-translate-y-0.5 hover:bg-navigator-deep active:translate-y-0"
        type="button"
        @click="$emit('create')"
      >
        <Plus class="mr-1 inline size-4" /> 新增编辑器
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { Download, PanelsTopLeft, Plus, RotateCcw, Upload } from 'lucide-vue-next';

defineProps<{
  canExport: boolean;
}>();

defineEmits<{
  create: [];
  import: [];
  export: [];
  'restore-default': [];
}>();
</script>
