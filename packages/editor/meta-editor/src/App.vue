<!--
  @changelog
  | 版本   | 变更说明                                  | 关联                  |
  | v1.0.0 | 初始实现：meta-editor 顶层壳，渲染 MetaEditor | REQ: feat-meta-editor |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <MetaEditor />
</template>

<script setup lang="ts">
import MetaEditor from './MetaEditor.vue';
</script>

<style>
html,
body,
#app {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100vh;
  overflow: hidden;
}
</style>
