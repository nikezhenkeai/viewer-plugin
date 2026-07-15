<script setup lang="ts">
import { Boxes, Hexagon } from 'lucide-vue-next'
import NavmeshView from './components/NavmeshView.vue'
import { useTerrainStore } from './stores/terrain'
import { useModulesStore } from './stores/modules'
import { useNavmeshStore } from './stores/navmesh'

/**
 * 顶层入口：当前仅保留 Navmesh 实验视图。
 *
 * 历史背景：曾经存在 anchor 推导（AnchorView）与 navmesh 实验（NavmeshView）两套视图，
 * 通过顶部 Tab 切换。现按需求只保留 navmesh，移除 Tab + AnchorView 引用，简化顶栏品牌信息。
 * AnchorView 组件文件本身保留，便于后续需要时恢复入口。
 */
const store = useTerrainStore()
const modulesStore = useModulesStore()
const navmeshStore = useNavmeshStore()
</script>

<template>
  <div class="w-screen h-screen flex flex-col">
    <!-- 顶部品牌栏 -->
    <header
      class="shrink-0 h-12 flex items-center justify-between px-5 border-b border-white/5 backdrop-blur-glass bg-black/20 z-10"
    >
      <div class="flex items-center gap-2.5">
        <div
          class="w-7 h-7 rounded-md bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shadow-cyan-glow"
        >
          <Boxes class="w-4 h-4 text-slate-900" :stroke-width="2.4" />
        </div>
        <div>
          <div class="text-sm font-semibold leading-tight tracking-wide flex items-center gap-1.5">
            <Hexagon class="w-3.5 h-3.5 text-cyan-glow" />
            Navmesh 可达性 · 实验台
          </div>
          <div class="text-[10px] text-slate-400 leading-tight">
            Recast 烘焙 navmesh → 选起点 flood fill → polygon 聚合到 module（与栅格方案对比）
          </div>
        </div>
      </div>

      <!-- 右侧状态指示器：navmesh 维度（地形 / modules / polys / 可达数 / 烘焙耗时） -->
      <div class="hidden sm:flex items-center gap-3 text-[11px] text-slate-400">
        <span v-if="store.count > 0" class="flex items-center gap-1.5">
          <span class="w-1.5 h-1.5 rounded-full bg-slate-400" />
          {{ store.count }} 地形
        </span>
        <span v-if="modulesStore.hasManifest" class="flex items-center gap-1.5">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          {{ modulesStore.loadedModuleCount }} / {{ modulesStore.moduleCount }} modules
        </span>
        <span v-if="navmeshStore.polyCount > 0" class="flex items-center gap-1.5 text-cyan-glow">
          <span class="w-1.5 h-1.5 rounded-full bg-cyan-glow" />
          {{ navmeshStore.polyCount }} polys
        </span>
        <span
          v-if="navmeshStore.reachableModuleIds.size > 0"
          class="flex items-center gap-1.5 text-emerald-300"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {{ navmeshStore.reachableModuleIds.size }} reach
        </span>
        <span v-if="navmeshStore.lastBakeMs > 0" class="font-mono text-slate-500">
          {{ navmeshStore.lastBakeMs.toFixed(0) }}ms
        </span>
      </div>
    </header>

    <!-- 主视图区域：仅 navmesh 实验 -->
    <NavmeshView />
  </div>
</template>
