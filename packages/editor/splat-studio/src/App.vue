<!--
  Splat Studio 独立应用根组件

  @changelog
  | 版本   | 变更说明                                          | 关联                                |
  | v1.0.0 | 初始实现：直接挂载 SplatStudio.vue（无 router）   | REQ: splat-studio-extract-to-editor |
  /@changelog

  @author v_djlzhou
-->
<template>
  <div id="app-root">
    <SplatStudio />
  </div>
</template>

<script setup lang="ts">
import SplatStudio from './SplatStudio.vue';
</script>

<style scoped>
#app-root {
  width: 100vw;
  height: 100%;
  overflow: hidden;
  overscroll-behavior-y: none;
}
</style>
