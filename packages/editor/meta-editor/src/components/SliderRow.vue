<!--
  @changelog
  | 版本   | 变更说明                                                                |
  | v0.1.0 | 滑块行：label + 数值 + range 静态展示                                   |
  | v0.2.0 | 美化：自定义滑块（填充进度色、悬浮 thumb 动效、数值跟随）               |
  | v0.3.0 | 接通 emit('update:value')：编辑后回写父级；移除本地 ref，跟随 props.value |
  | v0.4.0 | 支持 required 标记 + removable 移除按钮，与 FieldRow 视觉风格对齐           |
  | v0.4.1 | 移除按钮改为 X 图标 + 行 hover 才显出 + 浅红 hover 背景（统一 SceneTreePanel 风格） |
  | v0.5.0 | label 旁渲染 hint（英文原字段名 / 类型说明），与 FieldRow 视觉一致 |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <div class="slider-row">
    <div class="slider-header">
      <div class="slider-header-left">
        <span class="slider-label">
          {{ label }}
          <span v-if="required" class="required-mark" title="必填字段">*</span>
        </span>
        <span v-if="hint" class="slider-hint me-mono">{{ hint }}</span>
        <span class="slider-value me-mono">{{ formattedValue }}{{ suffix }}</span>
      </div>
      <button
        v-if="removable"
        class="slider-remove-btn"
        title="移除该字段"
        @click="emit('remove')"
      >
        <X :size="12" />
      </button>
    </div>
    <div class="slider-track-wrapper">
      <div class="slider-track-bg"></div>
      <div class="slider-track-fill" :style="{ width: fillPercent + '%' }"></div>
      <input
        class="slider"
        type="range"
        :min="min"
        :max="max"
        :step="step"
        :value="value"
        @input="onInput"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { X } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    label: string;
    /** 字段提示（如英文原字段名 `turbidity` / 类型说明） */
    hint?: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    suffix?: string;
    required?: boolean;
    removable?: boolean;
  }>(),
  { min: 0, max: 100, step: 1, suffix: '', required: false, removable: false },
);

const emit = defineEmits<{
  (e: 'update:value', v: number): void;
  (e: 'remove'): void;
}>();

const formattedValue = computed(() => {
  const v = Number(props.value ?? 0);
  if (props.step >= 1) return v.toString();
  if (props.step >= 0.1) return v.toFixed(1);
  if (props.step >= 0.01) return v.toFixed(2);
  return v.toFixed(4);
});

const fillPercent = computed(() => {
  const v = Number(props.value ?? props.min);
  return ((v - props.min) / (props.max - props.min)) * 100;
});

const onInput = (e: Event) => {
  const v = Number((e.target as HTMLInputElement).value);
  if (Number.isNaN(v)) return;
  emit('update:value', v);
};
</script>

<style scoped>
.slider-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.slider-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--me-fs-sm);
  gap: 8px;
}

.slider-header-left {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex: 1;
  min-width: 0;
  gap: 12px;
}

.slider-label {
  color: var(--me-text-3);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.slider-hint {
  font-size: var(--me-fs-xs);
  color: var(--me-text-5);
}

.required-mark {
  color: var(--me-danger);
  font-weight: var(--me-fw-bold);
  font-family: var(--me-font-mono);
}

.slider-value {
  color: var(--me-text-1);
  font-size: var(--me-fs-base);
  font-weight: var(--me-fw-medium);
  background: var(--me-bg-input);
  padding: 1px 6px;
  border-radius: 3px;
  min-width: 50px;
  text-align: right;
}

.slider-remove-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--me-text-4);
  border-radius: 4px;
  cursor: pointer;
  opacity: 0;
  transition: all var(--me-trans-fast);
  flex-shrink: 0;
}

.slider-row:hover .slider-remove-btn {
  opacity: 1;
}

.slider-remove-btn:hover {
  background: var(--me-danger-bg);
  color: var(--me-danger);
}

.slider-track-wrapper {
  position: relative;
  height: 18px;
  display: flex;
  align-items: center;
}

.slider-track-bg {
  position: absolute;
  left: 0;
  right: 0;
  height: 4px;
  background: var(--me-bg-input);
  border-radius: 2px;
  border: 1px solid var(--me-border);
  pointer-events: none;
}

.slider-track-fill {
  position: absolute;
  left: 0;
  height: 4px;
  background: linear-gradient(90deg, #6366f1 0%, #a855f7 100%);
  border-radius: 2px 0 0 2px;
  pointer-events: none;
  transition: width var(--me-trans-fast);
  box-shadow: 0 0 8px rgba(99, 102, 241, 0.4);
}

.slider {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 18px;
  background: transparent;
  -webkit-appearance: none;
  appearance: none;
  outline: none;
  cursor: pointer;
  margin: 0;
}

/* WebKit thumb */
.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  background: #fff;
  border: 2px solid var(--me-primary);
  border-radius: 50%;
  cursor: grab;
  box-shadow: 0 2px 6px rgba(99, 102, 241, 0.4), 0 0 0 0 rgba(99, 102, 241, 0.3);
  transition: all var(--me-trans-fast);
}

.slider::-webkit-slider-thumb:hover {
  width: 16px;
  height: 16px;
  box-shadow: 0 2px 8px rgba(99, 102, 241, 0.5), 0 0 0 6px rgba(99, 102, 241, 0.15);
}

.slider::-webkit-slider-thumb:active {
  cursor: grabbing;
  transform: scale(0.95);
}

/* Firefox thumb */
.slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  background: #fff;
  border: 2px solid var(--me-primary);
  border-radius: 50%;
  cursor: grab;
  box-shadow: 0 2px 6px rgba(99, 102, 241, 0.4);
}
</style>

<style scoped>
.slider-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.slider-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: var(--me-fs-sm);
}

.slider-label {
  color: var(--me-text-3);
}

.slider-value {
  color: var(--me-text-1);
  font-size: var(--me-fs-base);
  font-weight: var(--me-fw-medium);
  background: var(--me-bg-input);
  padding: 1px 6px;
  border-radius: 3px;
  min-width: 50px;
  text-align: right;
}

.slider-track-wrapper {
  position: relative;
  height: 18px;
  display: flex;
  align-items: center;
}

.slider-track-bg {
  position: absolute;
  left: 0;
  right: 0;
  height: 4px;
  background: var(--me-bg-input);
  border-radius: 2px;
  border: 1px solid var(--me-border);
  pointer-events: none;
}

.slider-track-fill {
  position: absolute;
  left: 0;
  height: 4px;
  background: linear-gradient(90deg, #6366f1 0%, #a855f7 100%);
  border-radius: 2px 0 0 2px;
  pointer-events: none;
  transition: width var(--me-trans-fast);
  box-shadow: 0 0 8px rgba(99, 102, 241, 0.4);
}

.slider {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 18px;
  background: transparent;
  -webkit-appearance: none;
  appearance: none;
  outline: none;
  cursor: pointer;
  margin: 0;
}

/* WebKit thumb */
.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  background: #fff;
  border: 2px solid var(--me-primary);
  border-radius: 50%;
  cursor: grab;
  box-shadow: 0 2px 6px rgba(99, 102, 241, 0.4), 0 0 0 0 rgba(99, 102, 241, 0.3);
  transition: all var(--me-trans-fast);
}

.slider::-webkit-slider-thumb:hover {
  width: 16px;
  height: 16px;
  box-shadow: 0 2px 8px rgba(99, 102, 241, 0.5), 0 0 0 6px rgba(99, 102, 241, 0.15);
}

.slider::-webkit-slider-thumb:active {
  cursor: grabbing;
  transform: scale(0.95);
}

/* Firefox thumb */
.slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  background: #fff;
  border: 2px solid var(--me-primary);
  border-radius: 50%;
  cursor: grab;
  box-shadow: 0 2px 6px rgba(99, 102, 241, 0.4);
}
</style>
