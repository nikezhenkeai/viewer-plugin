<template>
  <!-- 区域交互对话框 - 来自 Metaverse.vue 的 NPC/区域提示场景 -->
  <div v-if="showDialog" class="dialog-container" :style="dialogPosition || undefined">
    <div class="dialog-box">
      <p class="dialog-text">{{ displayedText }}</p>
      <button
        class="purchase-button"
        @click="onButtonClick"
      >
        {{ buttonText }}
      </button>
    </div>
  </div>
</template>

<script lang="ts" setup>
/**
 * @changelog
 * | 版本   | 变更说明                                                                  | 关联                                                  |
 * | v1.0.0 | 从 3d-gaussian-splatting-viewer 的 Metaverse.vue 抽取区域交互对话框逻辑     | 用户请求：迁移 Metaverse 对话框到 scene-operator-template |
 * /@changelog
 *
 * @author migration
 *
 * 用法（在父组件中）:
 * <ZoneInteractionDialog ref="zoneDialogRef" @action="handlePay" />
 *
 * // 玩家进出区域时调用
 * zoneDialogRef.value.updateZoneState(isInZone, text, modelType, btnText)
 *
 * // 主动关闭
 * zoneDialogRef.value.hide()
 */
import { ref } from 'vue';
import type { DialogRsp } from '@tencent/viewer-sdk';

interface Props {
  /** 文字逐字显示的间隔(ms) */
  typingSpeed?: number;
  /** 默认按钮文案 */
  defaultButtonText?: string;
  /** 自定义对话框位置样式（覆盖默认顶部居中） */
  position?: Record<string, string> | null;
}

const props = withDefaults(defineProps<Props>(), {
  typingSpeed: 100,
  defaultButtonText: '去看看',
  position: null,
});

const emit = defineEmits<{
  /** 按钮点击事件，把当前 modelType 传出 */
  (e: 'action', payload: { modelType: string }): void;
  /** 对话框显示状态变化 */
  (e: 'visibility-change', visible: boolean): void;
}>();

// ============ 对话框状态 ============
const showDialog = ref(false);
const displayedText = ref('');
const buttonText = ref(props.defaultButtonText);
const dialogPosition = ref<Record<string, string> | null>(props.position);

let fullText = '';
const modelType = ref('');

// 区域进入/离开状态机
let isInZoneOrigin = false;
// 标记是否因点击按钮而主动关闭：避免离开区域时再次触发显示
let closeDialog = false;

// ============ 文字逐字动画 ============
let textAnimationInterval: ReturnType<typeof setInterval> | null = null;
let currentCharIndex = 0;

const animateText = () => {
  if (currentCharIndex < fullText.length) {
    displayedText.value = fullText.substring(0, currentCharIndex + 1);
    currentCharIndex++;
  } else if (textAnimationInterval) {
    clearInterval(textAnimationInterval);
    textAnimationInterval = null;
  }
};

const startTextAnimation = () => {
  currentCharIndex = 0;
  displayedText.value = '';

  if (textAnimationInterval) {
    clearInterval(textAnimationInterval);
  }
  textAnimationInterval = setInterval(animateText, props.typingSpeed);
};

const stopTextAnimation = () => {
  if (textAnimationInterval) {
    clearInterval(textAnimationInterval);
    textAnimationInterval = null;
  }
};

// ============ 公共 API ============

/**
 * 更新玩家所在区域状态（对应原 Metaverse.vue 的 initIeration 回调）
 * @param isInZone 玩家是否在交互区域内
 * @param text 区域内显示的文案（NPC 话术）
 * @param type 该区域对应的模型/业务类型
 * @param btnText 按钮文案
 */
const updateZoneState = (
  isInZone: boolean,
  text: string,
  type: string,
  btnText?: string,
) => {
  // 已经主动关闭对话框 + 仍在区域内 + 状态没变 → 不再重复弹
  if (closeDialog && isInZone && isInZoneOrigin !== isInZone) return;
  // 状态没变化 → 不重复处理
  if (isInZone === isInZoneOrigin) return;

  if (isInZone && !showDialog.value) {
    fullText = text;
    modelType.value = type;
    buttonText.value = btnText || props.defaultButtonText;
    showDialog.value = true;
    emit('visibility-change', true);
    startTextAnimation();
  } else if (!isInZone && showDialog.value) {
    showDialog.value = false;
    stopTextAnimation();
    emit('visibility-change', false);
  }

  isInZoneOrigin = isInZone;
  closeDialog = false;
};

/**
 * 主动隐藏对话框（不重置区域状态机），常用于按钮点击后主动关闭
 */
const hide = () => {
  if (!showDialog.value) return;
  showDialog.value = false;
  closeDialog = true;
  stopTextAnimation();
  emit('visibility-change', false);
};

/**
 * 重置整个组件状态（清空区域记忆）
 */
const reset = () => {
  showDialog.value = false;
  closeDialog = false;
  isInZoneOrigin = false;
  modelType.value = '';
  fullText = '';
  displayedText.value = '';
  stopTextAnimation();
};

/** 获取当前 modelType */
const getModelType = () => modelType.value;

/**
 * 实现 SDK Dialog 接口的 initIeration 入口
 * SDK 端 (scene-manager.ts) 会把每帧检测到的 DialogRsp 通过此方法透传进来
 *
 * DialogRsp 字段映射：
 *   isInZone   → 是否在交互区域内
 *   text       → 对话文案（fullText）
 *   query      → 业务标识（modelType）
 *   buttonText → 按钮文案
 */
const initIeration = (res: DialogRsp) => {
  if (!res) return;
  updateZoneState(res.isInZone, res.text, res.query, res.buttonText);
};

/**
 * 实现 SDK Dialog 接口的 show 入口
 * 与 NPC 对话框的 show(NPCInteractionData) 形态不同，这里接收 DialogRsp
 */
const show = (res: DialogRsp) => {
  initIeration(res);
};

/** 按钮点击处理 */
const onButtonClick = () => {
  emit('action', { modelType: modelType.value });
  // 与原逻辑保持一致：点击后立即关闭并标记 closeDialog
  hide();
};

defineExpose({
  // 业务 API
  updateZoneState,
  reset,
  getModelType,
  /** 当前是否可见 */
  isVisible: () => showDialog.value,
  // SDK Dialog 接口（与 packages/viewer-sdk/src/types/dialog.ts 对齐）
  initIeration,
  show,
  hide,
});
</script>

<style scoped>
.dialog-container {
  position: absolute;
  z-index: 100;
  pointer-events: none; /* 让点击穿透到 3D 场景 */
  left: 50%;
  top: 9%;
  transform: translateX(-50%);
}

.dialog-box {
  background-color: rgba(0, 0, 0, 0.8);
  color: white;
  padding: 15px;
  border-radius: 8px;
  max-width: 300px;
  min-height: 74px;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.2);
  pointer-events: auto; /* 对话框本身可点击 */
}

.dialog-text {
  margin: 0 0 15px 0;
  min-height: 23px;
  font-size: 16px;
  line-height: 1.4;
}

.purchase-button {
  background-color: #4caf50;
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 4px;
  cursor: pointer;
  font-weight: bold;
  transition: all 0.2s ease;
  display: block;
  margin: 0 auto;
}

.purchase-button:hover {
  background-color: #45a049;
  transform: scale(1.05);
}
</style>
