<!--
  CreativeViewer — 创造模式测试入口页面

  用于验证 SDK 创造模式（Creative Mode）的端到端功能。
  URL 参数:
    - ?sceneUrl=xxx    指定场景配置文件（可选，缺省使用 modelList 第一个条目）

  @changelog
  | 版本   | 变更说明                                          | 关联                                                |
  | v1.0.0 | 初始化：创造模式 E2E 测试入口页面                  | REQ: 20260422-创造模式 TECH: 04_design_tech-design.md §3.1 |
  | v1.1.0 | 修复：漏调 sdk.animate()、简化为仅 FlyCamera       | REQ: 20260422-创造模式 |

  @author v_djlzhou
-->
<template>
  <div class="creative-page">
    <div ref="containerRef" class="creative-container"></div>

    <!-- 顶部状态栏 -->
    <div v-if="showDebugViewer" class="creative-hud">
      <div class="hud-title">🎨 Creative Mode (Fly)</div>
      <div class="hud-row">
        <span class="label">Status:</span>
        <span class="value" :class="statusClass">{{ status }}</span>
      </div>
    </div>

    <!-- 底部操作提示 -->
    <div v-if="showDebugViewer" class="creative-help">
      <div class="help-title">操作说明</div>
      <ul>
        <li><b>WASD</b> 控制前后左右移动</li>
        <li><b>QE</b> 控制上下升降</li>
        <li>长按 <b>Shift</b> 加速</li>
        <li><b>左键</b> 按住拖拽旋转视角</li>
        <li><b>滚轮</b> 放大/缩小（沿相机前后位移）</li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { lightModule, ViewerSDK } from '@tencent/viewer-sdk';
import { getShowDebugViewer } from '../../utils/util';

const containerRef = ref<HTMLDivElement>();
const sdk = new ViewerSDK();

const showDebugViewer = ref(getShowDebugViewer());

const status = ref('Loading...');
const statusClass = computed(() => {
  if (status.value.startsWith('Ready')) return 'ok';
  if (status.value.startsWith('Error')) return 'err';
  return 'info';
});

// 从 URL hash query 获取 sceneUrl
function getSceneUrl(): string {
  const hash = window.location.hash;
  const queryIndex = hash.indexOf('?');
  if (queryIndex === -1) return '';
  const qs = new URLSearchParams(hash.substring(queryIndex + 1));
  return qs.get('sceneUrl') || '';
}

// 默认从 public/modelList.json 取第一个场景
async function resolveSceneUrl(): Promise<string> {
  const fromQuery = getSceneUrl();
  if (fromQuery) return fromQuery;
  try {
    const resp = await fetch('/modelList.json');
    const list = await resp.json();
    const first = Array.isArray(list) ? list[0] : (list?.list?.[0] ?? null);
    if (first?.configUrl) return first.configUrl as string;
    if (first?.sceneUrl) return first.sceneUrl as string;
  } catch (e) {
    console.warn('[CreativeViewer] 读取 modelList.json 失败，使用空 sceneUrl', e);
  }
  return '';
}

onMounted(async () => {
  if (!containerRef.value) {
    status.value = 'Error: container not ready';
    return;
  }

  try {
    const sceneUrl = await resolveSceneUrl();
    console.log('[CreativeViewer] Starting with sceneUrl=', sceneUrl);

    // 创造模式初始化
    await sdk.init({
      container: containerRef.value,
      sceneUrl,
      // @ts-ignore interactionRef 在创造模式下不使用
      interactionRef: null,
      defaultOperationMode: 'dual',
      enableCliffDetection: false,
      mode: 'creative',
      extraModules: [lightModule],
      hideDebugViewer: !showDebugViewer.value,
    });

    // 启动渲染循环（sdk.init 不会自动启动，必须显式调用）
    sdk.animate();

    status.value = 'Ready';
  } catch (err) {
    console.error('[CreativeViewer] init failed', err);
    status.value = `Error: ${(err as Error).message ?? err}`;
  }
});
</script>

<style scoped>
.creative-page {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #0a0a0a;
  color: #fff;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.creative-container {
  position: absolute;
  inset: 0;
}

.creative-hud {
  position: fixed;
  top: 16px;
  left: 16px;
  z-index: 10;
  background: rgba(0, 0, 0, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  padding: 12px 16px;
  min-width: 200px;
  backdrop-filter: blur(8px);
  font-size: 13px;
}

.hud-title {
  font-weight: 600;
  font-size: 14px;
  margin-bottom: 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.15);
  padding-bottom: 6px;
}

.hud-row {
  display: flex;
  justify-content: space-between;
  margin: 4px 0;
}

.hud-row .label {
  color: rgba(255, 255, 255, 0.6);
}

.hud-row .value {
  font-family: 'Consolas', 'Monaco', monospace;
}

.hud-row .value.ok {
  color: #4ade80;
}

.hud-row .value.err {
  color: #f87171;
}

.hud-row .value.info {
  color: #fbbf24;
}

.creative-help {
  position: fixed;
  bottom: 16px;
  right: 16px;
  z-index: 10;
  background: rgba(0, 0, 0, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  padding: 12px 16px;
  max-width: 320px;
  backdrop-filter: blur(8px);
  font-size: 12px;
  line-height: 1.6;
}

.help-title {
  font-weight: 600;
  margin-bottom: 6px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.15);
  padding-bottom: 4px;
}

.creative-help ul {
  margin: 0;
  padding-left: 18px;
}

.creative-help li {
  margin: 2px 0;
}

.creative-help b {
  color: #93c5fd;
}
</style>
