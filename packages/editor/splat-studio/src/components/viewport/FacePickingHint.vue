<!--
  FacePickingHint — facePicking 工具激活时的顶部操作提示条

  @changelog
  | 版本   | 变更说明                                                       | 关联                                                                 |
  | v1.0.0 | 初始实现：activeTool==='face-pick' 时显示操作提示（点击/Enter/ESC/箭头） | REQ: 20260508-prop正面朝向指定 BUGFIX: 用户反馈"无操作提示"（Q1）    |
  | v1.1.0 | 去掉 Enter 提示（用户反馈确认只用双击/右键就够了，Enter 冗余）    | REQ: 20260508-prop正面朝向指定 用户反馈                              |
  | v1.2.0 | 增加 ← → 方向键切换提示，解决俯视下选面不便的 UX 问题           | REQ: 20260508-prop正面朝向指定 用户反馈（俯视下选面不便）            |

  @author v_djlzhou
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useEditorStore } from '../../stores/editor'

defineOptions({ name: 'FacePickingHint' })

const editorStore = useEditorStore()

/** 仅在 face-pick 工具激活时显示；其它工具期间 DOM 不渲染（不仅仅是 hidden）。 */
const visible = computed(() => editorStore.activeTool === 'face-pick')
</script>

<template>
  <Transition name="hint">
    <div
      v-if="visible"
      class="face-picking-hint"
      role="status"
      aria-live="polite"
    >
      <span class="face-picking-hint__icon">▲</span>
      <span class="face-picking-hint__text">
        <span class="face-picking-hint__highlight">指定正面朝向</span>
        <span class="face-picking-hint__sep">·</span>
        点击面 / <kbd>←</kbd><kbd>→</kbd> 切换
        <span class="face-picking-hint__sep">·</span>
        双击 / 右键
        <span class="face-picking-hint__light">确认</span>
        <span class="face-picking-hint__sep">·</span>
        <kbd>Esc</kbd>
        <span class="face-picking-hint__light">取消</span>
      </span>
    </div>
  </Transition>
</template>

<style scoped>
.face-picking-hint {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  font-size: 12px;
  line-height: 1.4;
  color: #e5e7eb;
  background: rgba(24, 24, 27, 0.92);
  border: 1px solid rgba(74, 222, 128, 0.6);
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(74, 222, 128, 0.15);
  white-space: nowrap;
  z-index: 20;
  font-variant-numeric: tabular-nums;
  -webkit-user-select: none;
  user-select: none;
}

.face-picking-hint__icon {
  color: #4ade80;
  font-size: 14px;
  line-height: 1;
  /* 与 FacePicker 箭头指示器同色，形成视觉关联 */
}

.face-picking-hint__highlight {
  color: #4ade80;
  font-weight: 600;
}

.face-picking-hint__text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.face-picking-hint__sep {
  color: #71717a;
  padding: 0 2px;
}

.face-picking-hint__light {
  color: #a1a1aa;
}

kbd {
  display: inline-block;
  padding: 1px 6px;
  font-family:
    ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono',
    'Courier New', monospace;
  font-size: 11px;
  line-height: 1.4;
  color: #f4f4f5;
  background: #27272a;
  border: 1px solid #3f3f46;
  border-radius: 4px;
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.5);
}

/* 淡入淡出动画（与 AxisLockToast 风格一致） */
.hint-enter-active,
.hint-leave-active {
  transition: opacity 200ms ease, transform 200ms ease;
}
.hint-enter-from,
.hint-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px);
}
</style>
