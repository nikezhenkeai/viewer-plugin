<template>
  <div class="joystick-container">
    <!-- 操作模式状态显示 - 右上角 - 仅移动端显示 -->
    <div v-if="showDebugViewer &&!isPCDevice" class="orbit-status-display">
      <div class="status-label">操作模式</div>
      <div class="status-value" :class="{ active: props.isOrbitControlActive }">
        {{ getOperationModeText() }}
      </div>
      <div class="status-description">
        {{ getOperationModeDescription() }}
      </div>
      <div v-if="props.isOrbitControlActive" class="status-mode">
        {{ props.isOrbitControlManuallyActivated ? '手动激活' : '自动激活' }}
      </div>
    </div>

    <!-- 三段式操作模式切换按钮 - 移动端 -->
    <div v-if="showDebugViewer &&!isPCDevice" class="operation-mode-switcher">
      <div class="switcher-track">
        <div class="switcher-thumb"
             :style="{ transform: `translateX(${getThumbPosition()}px)` }"></div>
        <div
          class="switcher-option"
          :class="{ active: currentOperationMode === OperationMode.AUTO }"
          @click.prevent.stop="setOperationMode(OperationMode.AUTO)"
          @touchstart.prevent.stop
          @touchend.prevent.stop="setOperationMode(OperationMode.AUTO)"
          @mousedown.prevent.stop
          @mouseup.prevent.stop
        >
          <span>自动</span>
        </div>
        <div
          class="switcher-option"
          :class="{ active: currentOperationMode === OperationMode.SINGLE }"
          @click.prevent.stop="setOperationMode(OperationMode.SINGLE)"
          @touchstart.prevent.stop
          @touchend.prevent.stop="setOperationMode(OperationMode.SINGLE)"
          @mousedown.prevent.stop
          @mouseup.prevent.stop
        >
          <span>单手</span>
        </div>
        <div
          class="switcher-option"
          :class="{ active: currentOperationMode === OperationMode.DUAL }"
          @click.prevent.stop="setOperationMode(OperationMode.DUAL)"
          @touchstart.prevent.stop
          @touchend.prevent.stop="setOperationMode(OperationMode.DUAL)"
          @mousedown.prevent.stop
          @mouseup.prevent.stop
        >
          <span>双手</span>
        </div>
      </div>
    </div>

    <!-- PC端操作模式显示 - 右上角 -->
    <div v-if="showDebugViewer &&isPCDevice" class="pc-operation-mode">
      <div class="status-label">操作模式</div>
      <div class="status-value" :class="{ active: props.isOrbitControlActive }">
        {{ getOperationModeText() }}
      </div>
      <div class="status-description">
        {{ getOperationModeDescription() }}
      </div>
      <div v-if="props.isOrbitControlActive" class="status-mode">
        {{ props.isOrbitControlManuallyActivated ? '手动激活' : '自动激活' }}
      </div>
    </div>

    <!-- 三段式操作模式切换按钮 - PC端 -->
    <div v-if="showDebugViewer &&isPCDevice" class="operation-mode-switcher pc-switcher">
      <div class="switcher-track">
        <div class="switcher-thumb"
             :style="{ transform: `translateX(${getThumbPosition()}px)` }"></div>
        <div
          class="switcher-option"
          :class="{ active: currentOperationMode === OperationMode.AUTO }"
          @click.prevent.stop="setOperationMode(OperationMode.AUTO)"
          @touchstart.prevent.stop
          @touchend.prevent.stop="setOperationMode(OperationMode.AUTO)"
          @mousedown.prevent.stop
          @mouseup.prevent.stop
        >
          <span>自动</span>
        </div>
        <div
          class="switcher-option"
          :class="{ active: currentOperationMode === OperationMode.SINGLE }"
          @click.prevent.stop="setOperationMode(OperationMode.SINGLE)"
          @touchstart.prevent.stop
          @touchend.prevent.stop="setOperationMode(OperationMode.SINGLE)"
          @mousedown.prevent.stop
          @mouseup.prevent.stop
        >
          <span>单手</span>
        </div>
        <div
          class="switcher-option"
          :class="{ active: currentOperationMode === OperationMode.DUAL }"
          @click.prevent.stop="setOperationMode(OperationMode.DUAL)"
          @touchstart.prevent.stop
          @touchend.prevent.stop="setOperationMode(OperationMode.DUAL)"
          @mousedown.prevent.stop
          @mouseup.prevent.stop
        >
          <span>双手</span>
        </div>
      </div>
    </div>

    <!-- PC端操作指引 - 左下角 -->
    <div v-if="showDebugViewer &&isPCDevice" class="pc-controls-guide">
      <div class="guide-title">操作指引</div>
      <div class="guide-content">
        <div class="guide-section">
          <div class="guide-label">单手模式</div>
          <div class="guide-keys"><span class="key">W</span><span class="key">S</span> 前后移动
          </div>
          <div class="guide-keys"><span class="key">A</span><span class="key">D</span> 摄像头左右
          </div>
        </div>
        <div class="guide-section">
          <div class="guide-label">双手模式</div>
          <div class="guide-keys">
            <span class="key">W</span><span class="key">A</span><span class="key">S</span
          ><span class="key">D</span> 方向移动
          </div>
          <div class="guide-keys"><span class="mouse-icon">🖱️</span> 鼠标控制摄像头</div>
        </div>
      </div>
    </div>

    <!-- 摇杆触摸区域 - 仅移动端显示，横竖屏自适应 -->
    <div
      v-if="!isPCDevice"
      class="touch-area"
      :style="touchAreaStyle"
      @touchstart.prevent="onTouchAreaStart"
      @mousedown.prevent="onTouchAreaStart"
    ></div>

    <!-- 移动摇杆 - 仅移动端显示 -->
    <div
      v-if="!isPCDevice"
      ref="moveJoystickRef"
      class="joystick move-joystick"
      :class="{ active: isDragging }"
      :style="{
        left: `${joystickPosition.x}px`,
        bottom: `${joystickPosition.y}px`,
        opacity: isDragging ? 1 : 0.6,
      }"
    >
      <div class="joystick-base">
        <!-- 外圈容器 - 带缺口的圆 -->
        <svg class="joystick-ring" viewBox="0 0 160 160">
          <!-- 上方向弧线 -->
          <path d="M 50 15 A 60 60 0 0 1 110 15" fill="none" stroke="rgba(200, 200, 200, 0.7)"
                stroke-width="3" />
          <!-- 上方向连接线 -->
          <line x1="80" y1="5" x2="80" y2="-8" stroke="rgba(255, 255, 255, 0.6)" stroke-width="2" />

          <!-- 右方向弧线 -->
          <path d="M 145 50 A 60 60 0 0 1 145 110" fill="none" stroke="rgba(200, 200, 200, 0.7)"
                stroke-width="3" />
          <!-- 右方向连接线 -->
          <line x1="155" y1="80" x2="168" y2="80" stroke="rgba(255, 255, 255, 0.6)"
                stroke-width="2" />

          <!-- 下方向弧线 -->
          <path d="M 110 145 A 60 60 0 0 1 50 145" fill="none" stroke="rgba(200, 200, 200, 0.7)"
                stroke-width="3" />
          <!-- 下方向连接线 -->
          <line x1="80" y1="155" x2="80" y2="168" stroke="rgba(255, 255, 255, 0.6)"
                stroke-width="2" />

          <!-- 左方向弧线 -->
          <path d="M 15 110 A 60 60 0 0 1 15 50" fill="none" stroke="rgba(200, 200, 200, 0.7)"
                stroke-width="3" />
          <!-- 左方向连接线 -->
          <line x1="5" y1="80" x2="-8" y2="80" stroke="rgba(255, 255, 255, 0.6)" stroke-width="2" />

          <!-- 中心小圆圈 -->
          <circle cx="80" cy="80" r="5.5" fill="none" stroke="rgba(200, 200, 200, 0.8)"
                  stroke-width="2" />

          <!-- 上方三角形 (指向上) -->
          <polygon points="80,30.4 62.65,49.6 97.35,49.6" fill="rgba(174, 174, 174, 0.8)" />

          <!-- 下方三角形 (指向下) -->
          <polygon points="80,129.6 62.65,110.4 97.35,110.4" fill="rgba(174, 174, 174, 0.8)" />

          <!-- 边缘绿色弧线 -->
          <path
            v-if="edgeArc.show"
            :d="edgeArc.path"
            fill="none"
            :stroke="`rgba(0, 255, 0, ${edgeArc.opacity})`"
            stroke-width="4"
            stroke-linecap="round"
          />
        </svg>

        <!-- 方向标签 -->
        <div class="direction-label top">W</div>
        <div class="direction-label right">R</div>
        <div class="direction-label bottom">S</div>
        <div class="direction-label left">L</div>

        <!-- 中心手柄 -->
        <div
          class="joystick-handle"
          :style="{
            transform: `translate(${moveHandle.x}px, ${moveHandle.y}px)`,
          }"
        ></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';

interface JoystickData {
  x: number;
  y: number;
  angle: number;
  distance: number;
  edgeRatio?: number; // 边缘比例，范围[-1, 1]，-1表示最左边，1表示最右边，0表示中心
}

interface Props {
  isOrbitControlActive?: boolean;
  isOrbitControlManuallyActivated?: boolean;
  showDebugViewer: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isOrbitControlActive: false,
  isOrbitControlManuallyActivated: false,
  showDebugViewer: false,
});

// 通过 userAgent 判断是否为移动设备
const isMobileDevice = () => {
  const ua = navigator.userAgent.toLowerCase();
  return /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/i.test(ua);
};

// 判断是否为PC端
const isPCDevice = ref(!isMobileDevice());

// 横竖屏状态
const isLandscape = ref(window.innerWidth > window.innerHeight);

// 摇杆触摸区域样式 - 根据横竖屏动态切换
const touchAreaStyle = computed(() => {
  if (isLandscape.value) {
    // 横屏：左 40% 为摇杆区域
    return { left: '0', top: '0', width: '40%', height: '100%', bottom: 'auto', right: 'auto' };
  } else {
    // 竖屏：下 40% 为摇杆区域，右侧 155px 留给摄像头旋转（不被 touch-area 拦截）
    return { left: '0', bottom: '0', width: 'calc(100% - 155px)', height: '40%', top: 'auto', right: 'auto' };
  }
});

const emit = defineEmits<{
  joystickMove: [data: JoystickData];
  runToggle: [isRunning: boolean];
  touchDelta: [delta: { x: number; y: number }];
  cameraRotationSpeed: [speed: number];
  operationModeChange: [mode: 'auto' | 'single' | 'dual'];
}>();

// 操作模式枚举
enum OperationMode {
  AUTO = 'auto',
  SINGLE = 'single',
  DUAL = 'dual',
}

// 当前操作模式
const currentOperationMode = ref<OperationMode>(OperationMode.DUAL);

// 获取设备DPI
const getDeviceDPI = (): number => {
  // 创建一个1英寸的div来测量DPI
  const div = document.createElement('div');
  div.style.width = '1in';
  div.style.visibility = 'hidden';
  div.style.position = 'absolute';
  document.body.appendChild(div);
  const dpi = div.offsetWidth;
  document.body.removeChild(div);
  return dpi || 96; // 默认96 DPI
};

// 像素转换为英寸
const pixelsToInches = (pixels: number, dpi: number): number => {
  return pixels / dpi;
};

// 英寸转换为像素
const inchesToPixels = (inches: number, dpi: number): number => {
  return inches * dpi;
};

const deviceDPI = getDeviceDPI();
console.log('设备DPI:', deviceDPI);

// 监听窗口大小变化（用于 DevTools 设备模拟切换）
const handleResize = () => {
  // 更新缓存的屏幕尺寸
  cachedScreenWidth = window.innerWidth;
  cachedScreenHeight = window.innerHeight;
  // 重新检测设备类型
  isPCDevice.value = !isMobileDevice();
  // 更新横竖屏状态
  isLandscape.value = cachedScreenWidth > cachedScreenHeight;

  // 更新默认位置（如果摇杆不在拖动状态）
  if (!isDragging) {
    // 左下角位置保持不变，只需要更新边距
    joystickPosition.x = CONTROL_EDGE_MARGIN;
    joystickPosition.y = CONTROL_EDGE_MARGIN;
    defaultPosition.x = CONTROL_EDGE_MARGIN;
    defaultPosition.y = CONTROL_EDGE_MARGIN;
  }
};

// 控件边缘距离（像素）- 统一的边距
const CONTROL_EDGE_MARGIN = 30;

const moveJoystickRef = ref<HTMLDivElement>();
const moveHandle = reactive({ x: 0, y: 0 });

// 摇杆基座半径
const joystickRadius = window.innerWidth <= 768 ? 70 : 80;
// 竖屏：摇杆在左下角，距离左边和底部一致的边距
// 摇杆中心距离边缘 = CONTROL_EDGE_MARGIN + joystickRadius
const joystickPosition = reactive({
  x: CONTROL_EDGE_MARGIN,
  y: CONTROL_EDGE_MARGIN
});
const edgeArc = reactive({
  show: false,
  path: '',
  angle: 0,
  opacity: 0.8, // 弧线透明度
});

let isDragging = false;
let joystickCenter = { x: 0, y: 0 };
// 根据设备类型设置不同的最大移动距离
const maxDistance = window.innerWidth <= 768 ? 35 : 45; // 移动端35px，桌面端45px
let lastTouchPosition = { x: 0, y: 0 }; // 记录上一次触摸位置
let touchStart = { x: 0, y: 0 }; // 记录触摸起始位置
// 竖屏：摇杆默认在左下角
const defaultPosition = { x: CONTROL_EDGE_MARGIN, y: CONTROL_EDGE_MARGIN };
let lastTJoystickY = 0;
let activeTouchId: number | null = null; // 追踪当前激活的触摸点ID
let lastCameraSpeedUpdateTime = 0; // 记录上次调用updateCameraSpeed的时间戳
// 缓存屏幕尺寸，避免每帧访问 window 属性触发回流
let cachedScreenWidth = window.innerWidth;
let cachedScreenHeight = window.innerHeight;
let referenceWidthInches = pixelsToInches(cachedScreenWidth * 0.25, deviceDPI); // 参考宽度（英寸），默认为屏幕宽度的1/4
let referencePoint = cachedScreenWidth * 0.25; // 参考点位置（像素），默认为屏幕宽度的1/4

// 弧线渐隐动画相关
let fadeOutAnimationId: number | null = null; // RAF动画ID
let fadeOutStartTime: number | null = null; // 渐隐开始时间
const FADE_OUT_DURATION = 50; // 渐隐持续时间（毫秒）
const sensitivityThreshold = isMobileDevice() ? 2 : 1; // 灵敏度阈值

onMounted(() => {
  document.addEventListener('mousemove', onGlobalMouseMove);
  document.addEventListener('mouseup', onGlobalMouseUp);
  document.addEventListener('touchmove', onGlobalTouchMove, { passive: false });
  document.addEventListener('touchend', onGlobalTouchEnd);
  document.addEventListener('touchcancel', onGlobalTouchCancel); // touchcancel 需要单独处理
  window.addEventListener('resize', handleResize); // 监听窗口大小变化
  document.addEventListener('visibilitychange', onVisibilityChange); // 页面切换时重置摇杆
  window.addEventListener('blur', onWindowBlur); // 窗口失焦时重置摇杆
  // 指针离开文档区域时重置摇杆（解决 Chrome DevTools 模拟移动端 + 真实场景中指针/触摸离开页面的问题）
  document.documentElement.addEventListener('pointerleave', onPointerLeave as EventListener);
  document.addEventListener('pointercancel', onPointerLeave as EventListener); // 系统取消指针时重置
});

onUnmounted(() => {
  document.removeEventListener('mousemove', onGlobalMouseMove);
  document.removeEventListener('mouseup', onGlobalMouseUp);
  document.removeEventListener('touchmove', onGlobalTouchMove);
  document.removeEventListener('touchend', onGlobalTouchEnd);
  document.removeEventListener('touchcancel', onGlobalTouchCancel);
  window.removeEventListener('resize', handleResize); // 移除窗口大小监听
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('blur', onWindowBlur);
  document.documentElement.removeEventListener('pointerleave', onPointerLeave as EventListener);
  document.removeEventListener('pointercancel', onPointerLeave as EventListener);
});

function getEventPosition(event: MouseEvent | TouchEvent) {
  // 使用更安全的方式检测 TouchEvent，避免 Safari 中的 TouchEvent 未定义问题
  if ('touches' in event && event.touches && event.touches.length > 0) {
    // 如果有激活的触摸点ID，查找对应的触摸点
    if (activeTouchId !== null) {
      for (let i = 0; i < event.touches.length; i++) {
        if (event.touches[i].identifier === activeTouchId) {
          return {
            x: event.touches[i].clientX,
            y: event.touches[i].clientY,
          };
        }
      }
      // 有 activeTouchId 但找不到对应触摸点时，返回上一次的位置
      // 避免 fallback 到其他手指导致摇杆位置跳变
      return {
        x: lastTouchPosition.x,
        y: lastTouchPosition.y,
      };
    }
    // 没有激活ID时，使用第一个触摸点（初始化场景）
    return {
      x: event.touches[0]?.clientX || 0,
      y: event.touches[0]?.clientY || 0,
    };
  }
  return {
    x: (event as any).clientX,
    y: (event as any).clientY,
  };
}

/**
 * 判断触摸/点击坐标是否在摇杆控制区域
 * 横屏：左 40% 为摇杆区
 * 竖屏：下 40% 为摇杆区，但排除右侧跳跃按钮竖条区域（从死区边界到底部）
 * 跳跃按钮（移动端竖屏）：right:65px, bottom:65px, 70x70px + 安全边距20px
 * 排除区域竖直对齐到死区边界，即右侧 155px 宽、从屏幕 60% 到底部整条不触发
 */
function checkIsInJoystickArea(x: number, y: number): boolean {
  if (isLandscape.value) {
    // 横屏：左 40% 为摇杆区域
    return x < cachedScreenWidth * 0.4;
  } else {
    // 竖屏：下 40% 为摇杆区域，排除右侧跳跃按钮竖条
    const isInBottomArea = y > cachedScreenHeight * 0.6;
    const isInJumpButtonStrip = x > cachedScreenWidth - 155;
    return isInBottomArea && !isInJumpButtonStrip;
  }
}

function onTouchAreaStart(event: MouseEvent | TouchEvent) {
  // Safari 需要阻止默认行为
  event.preventDefault();

  // 如果摇杆已经在拖拽中，忽略新的触摸点（避免双指操作时第二根手指干扰）
  if (isDragging && activeTouchId !== null) {
    return;
  }

  // 如果是触摸事件，记录触摸点ID
  if ('touches' in event && event.touches && event.touches.length > 0) {
    // 查找在摇杆区域的触摸点
    for (let i = 0; i < event.touches.length; i++) {
      const touch = event.touches[i];
      if (checkIsInJoystickArea(touch.clientX, touch.clientY) && activeTouchId === null) {
        // 找到第一个在摇杆区域的触摸点
        activeTouchId = touch.identifier;
        startJoystick({ x: touch.clientX, y: touch.clientY });
        return;
      }
    }
  } else {
    // 鼠标事件
    const pos = getEventPosition(event);
    if (checkIsInJoystickArea(pos.x, pos.y)) {
      startJoystick(pos);
    }
  }
}

function updateCameraSpeed(x: number) {
  // ===== 新的灵敏度计算逻辑 =====
  // 1. 以参考宽度对应弧度PI
  // 2. 使用指数函数计算灵敏度
  // 3. 离参考点越近，灵敏度越低；距离越远，灵敏度越高
  // 4. 时间间隔超过500ms时，重新计算参考点和参考宽度

  // 0. 检查时间间隔，超过500ms则重置参考点和参考宽度
  const currentTime = Date.now();
  const screenWidth = cachedScreenWidth;

  if (currentTime - lastCameraSpeedUpdateTime > 500) {
    touchStart.x = x;
    // 计算当前触摸点到左右边缘的距离（像素）
    const distanceToLeftPx = x;
    const distanceToRightPx = screenWidth - x;

    // 使用到最近边缘的距离作为新的参考宽度（像素）
    const referenceWidthPx = Math.min(distanceToLeftPx, distanceToRightPx);

    // 转换为英寸
    referenceWidthInches = pixelsToInches(referenceWidthPx, deviceDPI);
    referencePoint = x;

    // console.log('===== 时间间隔超过500ms，重置参考点 =====');
    // console.log('设备DPI:', deviceDPI);
    // console.log('新参考点X:', referencePoint.toFixed(2), 'px');
    // console.log('到左边缘距离:', distanceToLeftPx.toFixed(2), 'px');
    // console.log('到右边缘距离:', distanceToRightPx.toFixed(2), 'px');
    // console.log('新参考宽度:', referenceWidthPx.toFixed(2), 'px', '=', referenceWidthInches.toFixed(4), '英寸');
    // console.log('========================================');
  }
  lastCameraSpeedUpdateTime = currentTime;

  // 1. 获取当前触摸点位置（像素）
  const currentX = x;

  // 2. 计算当前触摸点到参考点的距离（像素）
  const distanceFromReferencePx = Math.abs(currentX - referencePoint);

  // 转换为英寸
  const distanceFromReferenceInches = pixelsToInches(distanceFromReferencePx, deviceDPI);

  // 3. 直接使用物理距离计算灵敏度，不进行归一化
  // 使用指数函数：sensitivity = baseSensitivity * e^(k * distance)
  // k 控制指数增长速度，distance 为实际物理距离（英寸）
  const k = 2; // 指数系数，降低以适应非归一化距离

  // 基础灵敏度（弧度/英寸）
  const baseSensitivityPerInch = 0.5; // 基础灵敏度
  let sensitivityPerInch = baseSensitivityPerInch * Math.exp(k * distanceFromReferenceInches);
  sensitivityPerInch = Math.min(sensitivityPerInch, 4);
  // sensitivityPerInch = sensitivityPerInch < sensitivityThreshold ? 0 : sensitivityPerInch;
  // 转换为弧度/像素
  const sensitivity = sensitivityPerInch / deviceDPI;

  // 4. 打印计算逻辑和结果
  // console.log('===== 摄像机旋转灵敏度计算（无归一化）=====');
  // console.log('设备DPI:', deviceDPI);
  // console.log(
  //   '屏幕宽度:',
  //   screenWidth.toFixed(2),
  //   'px',
  //   '=',
  //   pixelsToInches(screenWidth, deviceDPI).toFixed(4),
  //   '英寸',
  // );
  // console.log('参考点X:', referencePoint.toFixed(2), 'px');
  // console.log(
  //   '参考宽度:',
  //   referenceWidthInches.toFixed(4),
  //   '英寸',
  //   '=',
  //   inchesToPixels(referenceWidthInches, deviceDPI).toFixed(2),
  //   'px',
  // );
  // console.log('当前触摸点X:', currentX.toFixed(2), 'px');
  // console.log(
  //   '到参考点的距离:',
  //   distanceFromReferencePx.toFixed(2),
  //   'px',
  //   '=',
  //   distanceFromReferenceInches.toFixed(4),
  //   '英寸',
  // );
  // console.log('指数系数k:', k);
  // console.log('基础灵敏度:', baseSensitivityPerInch.toFixed(6), '弧度/英寸');
  // console.log('指数因子 e^(k*distance):', Math.exp(k * distanceFromReferenceInches).toFixed(4));
  // console.log('最终灵敏度:', sensitivityPerInch.toFixed(6), '弧度/英寸', '=', sensitivity.toFixed(6), '弧度/像素');
  // console.log('==========================================');
  // 5. 发送计算出的灵敏度
  emit('cameraRotationSpeed', sensitivity);
}

function startJoystick(pos: { x: number; y: number }) {
  isDragging = true;

  // 根据设备类型计算摇杆基座的半径
  const isMobile = cachedScreenWidth <= 768;
  const joystickBaseSize = isMobile ? 140 : 160; // 基座尺寸
  const joystickRadius = joystickBaseSize / 2; // 基座半径

  // 将摇杆移动到触摸位置（触摸点作为摇杆中心）
  joystickPosition.x = pos.x - joystickRadius;
  joystickPosition.y = cachedScreenHeight - pos.y - joystickRadius; // 转换为bottom坐标

  // 更新摇杆中心点
  joystickCenter = {
    x: pos.x,
    y: pos.y,
  };

  updateCameraSpeed(cachedScreenWidth / 4);
  // 记录初始触摸位置
  lastTouchPosition = { x: pos.x, y: pos.y };

  // 重置手柄位置
  moveHandle.x = 0;
  moveHandle.y = 0;
  emit('joystickMove', {
    x: 0,
    y: 0.1,
    angle: 0,
    distance: 0,
    edgeRatio: 0,
  });
  lastTJoystickY = 0.1;
  touchStart = pos;
}

// RAF 节流相关
let pendingMoveRAF: number | null = null;
let pendingMoveX = 0;
let pendingMoveY = 0;

function handleMove(event: MouseEvent | TouchEvent) {
  if (!isDragging) return;
  // 触摸事件需要阻止默认行为（Safari 滚动 + 系统手势）
  if ('touches' in event) {
    event.preventDefault();
  }
  const pos = getEventPosition(event);
  // 暂存最新坐标，合并到下一帧统一处理
  pendingMoveX = pos.x;
  pendingMoveY = pos.y;

  if (pendingMoveRAF === null) {
    pendingMoveRAF = requestAnimationFrame(() => {
      pendingMoveRAF = null;
      if (isDragging) {
        updateJoystickPosition(pendingMoveX, pendingMoveY);
      }
    });
  }
}

function handleEnd() {
  if (!isDragging) return;

  isDragging = false;
  activeTouchId = null;
  touchNotFoundCount = 0; // 重置容错计数器
  moveHandle.x = 0;
  moveHandle.y = 0;

  // 取消待处理的 RAF 位置更新
  if (pendingMoveRAF !== null) {
    cancelAnimationFrame(pendingMoveRAF);
    pendingMoveRAF = null;
  }

  // 取消渐隐动画并立即隐藏弧线
  if (fadeOutAnimationId !== null) {
    cancelAnimationFrame(fadeOutAnimationId);
    fadeOutAnimationId = null;
    fadeOutStartTime = null;
  }
  edgeArc.show = false;
  edgeArc.opacity = 0.8; // 重置透明度

  // 摇杆回到默认位置
  joystickPosition.x = defaultPosition.x;
  joystickPosition.y = defaultPosition.y;

  emit('joystickMove', {
    x: 0,
    y: 0,
    angle: 0,
    distance: 0,
    edgeRatio: 0,
  });
}

function onGlobalMouseMove(event: MouseEvent) {
  handleMove(event);
}

function onGlobalMouseUp() {
  activeTouchId = null; // 重置触摸ID
  handleEnd();
}

// 连续找不到触摸点的计数器（用于双指转单指的过渡容错）
let touchNotFoundCount = 0;
const TOUCH_NOT_FOUND_THRESHOLD = 2; // 连续2次找不到才认定触摸丢失

function onGlobalTouchMove(event: TouchEvent) {
  if (!isDragging || activeTouchId === null) {
    // 不在拖拽状态或没有追踪的触摸点，直接跳过
    return;
  }

  // 在 touches 列表中查找摇杆绑定的触摸点
  const touches = event.touches;
  const len = touches.length;
  let touchFound = false;
  for (let i = 0; i < len; i++) {
    if (touches[i].identifier === activeTouchId) {
      const touch = touches[i];
      // 检测触摸点是否超出屏幕边界（留一定容差）
      if (
        touch.clientX < -5 ||
        touch.clientX > cachedScreenWidth + 5 ||
        touch.clientY < -5 ||
        touch.clientY > cachedScreenHeight + 5
      ) {
        handleEnd();
        return;
      }
      touchFound = true;
      break;
    }
  }

  if (!touchFound) {
    // 触摸点在 touches 列表中暂时消失（可能是双指转单指的过渡帧）
    touchNotFoundCount++;
    if (touchNotFoundCount >= TOUCH_NOT_FOUND_THRESHOLD) {
      // 连续多次找不到，确认触摸已丢失
      touchNotFoundCount = 0;
      handleEnd();
    }
    // 还在容错范围内，跳过本帧但不结束
    return;
  }

  // 找到了触摸点，重置计数器
  touchNotFoundCount = 0;
  handleMove(event);
}

function onGlobalTouchEnd(event: TouchEvent) {
  // 没有激活的触摸ID时忽略触摸结束事件（避免其他手指抬起干扰）
  if (activeTouchId === null) {
    // 仅当正在拖拽但没有 activeTouchId 时才结束（鼠标模拟场景）
    if (isDragging) {
      handleEnd();
    }
    return;
  }

  // 检查释放的触摸点中是否包含摇杆的触摸点
  const changedTouches = event.changedTouches;
  const len = changedTouches.length;
  let joystickTouchReleased = false;
  for (let i = 0; i < len; i++) {
    if (changedTouches[i].identifier === activeTouchId) {
      joystickTouchReleased = true;
      break;
    }
  }

  if (joystickTouchReleased) {
    // 摇杆手指被释放，结束摇杆操作
    handleEnd();
  }
  // 如果释放的不是摇杆手指，则完全忽略，摇杆继续正常工作
}

/**
 * touchcancel 事件处理（与 touchend 分开处理）
 * touchcancel 在以下场景触发：
 * - 系统手势介入（如通知栏下拉）
 * - 触摸点数量变化导致浏览器取消跟踪
 * - 页面 DOM 结构变化
 * 关键区别：touchcancel 不代表用户主动抬起手指，需要更谨慎处理
 */
function onGlobalTouchCancel(event: TouchEvent) {
  if (activeTouchId === null || !isDragging) {
    return;
  }

  // 检查被取消的触摸点中是否包含摇杆手指
  const changedTouches = event.changedTouches;
  const len = changedTouches.length;
  let joystickTouchCancelled = false;
  for (let i = 0; i < len; i++) {
    if (changedTouches[i].identifier === activeTouchId) {
      joystickTouchCancelled = true;
      break;
    }
  }

  if (joystickTouchCancelled) {
    // 摇杆手指被系统取消，需要额外确认是否真的不在屏幕上了
    // 检查 event.touches 中是否还有这个触摸点（某些浏览器 cancel 后仍然保留）
    const touches = event.touches;
    const touchesLen = touches.length;
    let stillOnScreen = false;
    for (let i = 0; i < touchesLen; i++) {
      if (touches[i].identifier === activeTouchId) {
        stillOnScreen = true;
        break;
      }
    }

    if (!stillOnScreen) {
      // 摇杆手指确实已离开屏幕，结束操作
      handleEnd();
    }
    // 如果触摸点仍在屏幕上，忽略 cancel，等待后续的 touchend
  }
  // 被取消的不是摇杆手指，完全忽略
}

/**
 * 开始弧线渐隐动画
 */
function startFadeOutAnimation() {
  // 取消之前的渐隐动画
  if (fadeOutAnimationId !== null) {
    cancelAnimationFrame(fadeOutAnimationId);
  }

  fadeOutStartTime = performance.now();

  const animate = (currentTime: number) => {
    if (fadeOutStartTime === null) return;

    const elapsed = currentTime - fadeOutStartTime;
    const progress = Math.min(elapsed / FADE_OUT_DURATION, 1); // 0 到 1

    // 从 0.8 渐变到 0
    edgeArc.opacity = 0.8 * (1 - progress);

    if (progress < 1) {
      // 继续动画
      fadeOutAnimationId = requestAnimationFrame(animate);
    } else {
      // 动画完成，隐藏弧线
      edgeArc.show = false;
      edgeArc.opacity = 0.8; // 重置透明度
      fadeOutAnimationId = null;
      fadeOutStartTime = null;
    }
  };

  fadeOutAnimationId = requestAnimationFrame(animate);
}

// 预计算弧线路径，避免每帧拼接字符串
const EDGE_ARC_RIGHT_PATH = 'M 145 50 A 60 60 0 0 1 145 110';
const EDGE_ARC_LEFT_PATH = 'M 15 110 A 60 60 0 0 1 15 50';

/**
 * 更新绿色弧线的显示
 * @param touchDeltaX 触摸增量X（正值=向右，负值=向左）
 */
function updateEdgeArc(touchDeltaX: number) {
  if (Math.abs(touchDeltaX) < 1) {
    return;
  }

  // 取消之前的渐隐动画
  if (fadeOutAnimationId !== null) {
    cancelAnimationFrame(fadeOutAnimationId);
    fadeOutAnimationId = null;
    fadeOutStartTime = null;
  }

  // 重置透明度并显示弧线
  edgeArc.opacity = 0.8;
  edgeArc.show = true;

  // 使用预计算的路径
  const newPath = touchDeltaX > 0 ? EDGE_ARC_RIGHT_PATH : EDGE_ARC_LEFT_PATH;
  if (edgeArc.path !== newPath) {
    edgeArc.path = newPath;
  }

  // 开始渐隐动画
  startFadeOutAnimation();
}

function updateJoystickPosition(clientX: number, clientY: number) {
  const deltaX = clientX - joystickCenter.x;
  const deltaY = clientY - joystickCenter.y;

  let clampedDistance: number;
  let newHandleX: number;
  let newHandleY: number;

  if (props.isOrbitControlActive) {
    // OrbitControls 激活时：摇杆可以自由移动（八方向）
    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
    clampedDistance = Math.min(distance, maxDistance);

    // 计算限制后的位置
    if (distance > maxDistance) {
      const ratio = maxDistance / distance;
      newHandleX = deltaX * ratio;
      newHandleY = deltaY * ratio;
    } else {
      newHandleX = deltaX;
      newHandleY = deltaY;
    }
  } else {
    // OrbitControls 未激活时：只计算竖直方向的距离
    const verticalDistance = Math.abs(deltaY);
    clampedDistance = Math.min(verticalDistance, maxDistance);

    // 动态死区：根据摇杆中心（joystickCenter）的垂直位置调整死区大小
    // 摇杆中心越往上，死区越大
    const joystickCenterYRatio = joystickCenter.y / cachedScreenHeight / 2; // 0 = 屏幕顶部, 1 = 屏幕底部

    // 死区范围：30% ~ 45%（相对于maxDistance）
    const minDeadZoneRatio = 0.3;
    const maxDeadZoneRatio = 0.45;
    const deadZoneRatio = maxDeadZoneRatio - joystickCenterYRatio * (maxDeadZoneRatio - minDeadZoneRatio);
    const deadZone = joystickRadius * deadZoneRatio;

    // 摇杆球只在竖直方向移动（X轴固定为0）
    newHandleX = 0;
    // 保持原始方向（向上为负，向下为正）
    newHandleY = deltaY > 0 ? clampedDistance : -clampedDistance;

    // 如果在死区内，将距离设置为0（不触发移动，但摇杆球保持实际位置）
    if (verticalDistance <= deadZone) {
      clampedDistance = 0;
    }
  }

  // 批量写入 reactive 属性（仅在值变化时）
  if (moveHandle.x !== newHandleX) moveHandle.x = newHandleX;
  if (moveHandle.y !== newHandleY) moveHandle.y = newHandleY;

  // 计算角度
  const angle = Math.atan2(deltaY, deltaX);

  // 计算触摸增量并更新绿色弧线
  const touchDeltaX = clientX - lastTouchPosition.x;
  updateEdgeArc(touchDeltaX);

  // 发送标准化的摇杆数据 (-1 到 1)
  const normalizedX = newHandleX / maxDistance;
  let normalizedY = -newHandleY / maxDistance; // Y轴反转，向上为负

  // 如果在死区内，将 normalizedY 设置为 0（不触发角色移动）
  if (clampedDistance === 0) {
    normalizedY = 0;
  }

  // 计算触摸增量Y
  const touchDeltaY = clientY - lastTouchPosition.y;

  // 根据移动方向调整touchDeltaX的符号
  let finalTouchDeltaX = touchDeltaX;
  if (normalizedY < 0 && clampedDistance !== 0) {
    finalTouchDeltaX = -touchDeltaX;
  }
  // 更新上一次位置
  lastTouchPosition.x = clientX;
  lastTouchPosition.y = clientY;
  updateCameraSpeed(clientX);
  // 发送触摸增量
  emit('touchDelta', { x: finalTouchDeltaX, y: touchDeltaY });
  if (normalizedY === 0) {
    normalizedY = lastTJoystickY;
  }

  lastTJoystickY = normalizedY;
  emit('joystickMove', {
    x: normalizedX,
    y: normalizedY,
    angle: angle,
    distance: clampedDistance / maxDistance,
  });
}

/**
 * 从外部显示绿色弧线（用于键盘控制）
 * @param direction 'left' 或 'right'
 * @param startFadeOut 是否立即开始渐隐动画（默认true）
 */
function showEdgeArcFromKeyboard(direction: 'left' | 'right', startFadeOut: boolean = true) {
  // 取消之前的渐隐动画
  if (fadeOutAnimationId !== null) {
    cancelAnimationFrame(fadeOutAnimationId);
    fadeOutAnimationId = null;
    fadeOutStartTime = null;
  }

  // 重置透明度并显示弧线
  edgeArc.opacity = 0.8;
  edgeArc.show = true;

  // 使用预计算的路径
  edgeArc.path = direction === 'right' ? EDGE_ARC_RIGHT_PATH : EDGE_ARC_LEFT_PATH;

  // 根据参数决定是否开始渐隐动画
  if (startFadeOut) {
    startFadeOutAnimation();
  }
}

/**
 * 开始弧线渐隐动画（用于键盘松开时调用）
 */
function startEdgeArcFadeOut() {
  if (edgeArc.show) {
    startFadeOutAnimation();
  }
}

/**
 * 强制重置摇杆状态（用于页面失去焦点时）
 */
function forceReset() {
  // 如果正在拖动，强制结束
  if (isDragging) {
    handleEnd();
  }

  // 重置所有状态
  isDragging = false;
  activeTouchId = null;
  moveHandle.x = 0;
  moveHandle.y = 0;

  // 隐藏弧线
  if (fadeOutAnimationId !== null) {
    cancelAnimationFrame(fadeOutAnimationId);
    fadeOutAnimationId = null;
    fadeOutStartTime = null;
  }
  edgeArc.show = false;
  edgeArc.opacity = 0.8;

  // 摇杆回到默认位置
  joystickPosition.x = defaultPosition.x;
  joystickPosition.y = defaultPosition.y;

  // 发送停止信号
  emit('joystickMove', {
    x: 0,
    y: 0,
    angle: 0,
    distance: 0,
    edgeRatio: 0,
  });
}

/**
 * 页面可见性变化时重置摇杆（切换标签页、切换应用等）
 */
function onVisibilityChange() {
  if (document.hidden && isDragging) {
    forceReset();
  }
}

/**
 * 窗口失焦时重置摇杆
 */
function onWindowBlur() {
  if (isDragging) {
    forceReset();
  }
}

/**
 * 指针离开文档区域时重置摇杆
 * 解决 Chrome DevTools 移动端模拟模式下鼠标拖出页面后释放、以及真实移动端触摸离开页面的问题
 */
function onPointerLeave(event: PointerEvent) {
  if (!isDragging) return;

  // 触摸模式下：pointerleave 可能由「非摇杆手指」离开屏幕触发
  // 只有当离开的指针是摇杆绑定的触摸点时才重置
  if (event.pointerType === 'touch' && activeTouchId !== null) {
    // PointerEvent 没有直接暴露 Touch identifier，但 pointerId 在触摸场景下
    // 与 Touch.identifier 不一定一致（不同浏览器实现不同）。
    // 安全策略：忽略 pointerleave，完全依赖 touchend/touchcancel 来结束摇杆
    return;
  }

  // 鼠标模式或无 activeTouchId 时直接重置
  forceReset();
}

// 暴露方法给父组件
// 操作模式相关方法
function getOperationModeText(): string {
  switch (currentOperationMode.value) {
    case OperationMode.AUTO:
      return props.isOrbitControlActive ? '双手操作模式' : '单手操作模式';
    case OperationMode.SINGLE:
      return '单手操作模式';
    case OperationMode.DUAL:
      return '双手操作模式';
    default:
      return '单手操作模式';
  }
}

function getOperationModeDescription(): string {
  switch (currentOperationMode.value) {
    case OperationMode.AUTO:
      return props.isOrbitControlActive
        ? isPCDevice.value
          ? 'WASD控制方向，鼠标控制摄像头'
          : '左侧摇杆控制方向，滑动屏幕右侧控制摄像头'
        : isPCDevice.value
          ? 'WS控制前后，AD控制摄像头'
          : '摇杆前后控制方向，左右控制摄像头';
    case OperationMode.SINGLE:
      return isPCDevice.value ? 'WS控制前后，AD控制摄像头' : '摇杆前后控制方向，左右控制摄像头';
    case OperationMode.DUAL:
      return isPCDevice.value ? 'WASD控制方向，鼠标控制摄像头' : '左侧摇杆控制方向，滑动屏幕右侧控制摄像头';
    default:
      return '摇杆前后控制方向，左右控制摄像头';
  }
}

function getThumbPosition(): number {
  // 根据设备类型调整选项宽度
  const optionWidth = window.innerWidth <= 768 ? 35 : 40;
  switch (currentOperationMode.value) {
    case OperationMode.AUTO:
      return 0;
    case OperationMode.SINGLE:
      return optionWidth;
    case OperationMode.DUAL:
      return optionWidth * 2;
    default:
      return 0;
  }
}

function setOperationMode(mode: OperationMode) {
  currentOperationMode.value = mode;
  emit('operationModeChange', mode);
  console.log(`操作模式已切换为: ${mode}`);
}

defineExpose({
  showEdgeArcFromKeyboard,
  startEdgeArcFadeOut,
  forceReset,
});
</script>

<style scoped>
.joystick-container {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  top: 0;
  pointer-events: none;
  z-index: 1000;
  /* Safari触摸优化 */
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
  /* 防止浏览器拦截触摸事件做默认手势处理 */
  touch-action: none;
}

.touch-area {
  pointer-events: auto;
  position: fixed;
  /* 具体的 left/top/bottom/width/height 由动态 :style="touchAreaStyle" 控制 */
  /* Safari触摸优化 */
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
  touch-action: none;
  /* 调试用：显示触摸区域边界 */
  /* background: rgba(0, 255, 0, 0.1); */
  /* border: 2px dashed rgba(0, 255, 0, 0.3); */
}

.joystick {
  pointer-events: none;
  position: fixed;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  /* 非拖拽态仅对 opacity 做过渡，避免 position/transform 的过渡延迟 */
  transition: opacity 0.15s ease-out;
  /* GPU 合成层提升，避免主线程重排 */
  -webkit-transform: translate3d(0, 0, 0);
  transform: translate3d(0, 0, 0);
  will-change: left, bottom, opacity;
  contain: layout style;
}

.joystick.active {
  transition: none;
}

.joystick-base {
  width: 160px;
  height: 160px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.joystick-ring {
  position: absolute;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
  pointer-events: none;
  overflow: visible;
}

.joystick-handle {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: rgba(180, 180, 180, 0.8);
  border: 3px solid rgba(200, 200, 200, 0.8);
  /* 移除 transition，手柄必须即时跟手 */
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
  z-index: 10;
  position: relative;
  /* GPU 合成层提升 */
  -webkit-transform: translate3d(0, 0, 0);
  transform: translate3d(0, 0, 0);
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
  will-change: transform;
}

/* 方向标签 */
.direction-label {
  position: absolute;
  font-size: 12px;
  font-weight: bold;
  color: rgba(200, 200, 200, 0.9);
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
  user-select: none;
  pointer-events: none;
}

.direction-label.top {
  top: -30px;
  left: 50%;
  transform: translateX(-50%);
}

.direction-label.bottom {
  bottom: -30px;
  left: 50%;
  transform: translateX(-50%);
}

.direction-label.left {
  left: -20px;
  top: 50%;
  transform: translateY(-50%);
}

.direction-label.right {
  right: -20px;
  top: 50%;
  transform: translateY(-50%);
}

.joystick-label {
  color: white;
  font-size: 14px;
  font-weight: bold;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
  user-select: none;
}

.run-button {
  pointer-events: auto;
  position: fixed;
  right: 30px;
  bottom: 20px;
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background: rgba(255, 100, 100, 0.3);
  border: 3px solid rgba(255, 100, 100, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 14px;
  font-weight: bold;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(10px);
  transition: all 0.2s ease;
  user-select: none;
  cursor: pointer;
}

.run-button.active {
  background: rgba(255, 100, 100, 0.6);
  border-color: rgba(255, 100, 100, 0.9);
  transform: scale(0.95);
}

.run-button:hover {
  background: rgba(255, 100, 100, 0.4);
}

/* 操作模式状态显示 */
.orbit-status-display {
  position: fixed;
  top: 20px;
  right: 30px; /* 与三段式按钮对齐 */
  background: rgba(0, 0, 0, 0.8);
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-radius: 8px;
  padding: 6px 10px;
  color: white;
  font-family: 'Courier New', monospace;
  backdrop-filter: blur(10px);
  z-index: 1000;
  min-width: 140px;
  max-width: 200px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
}

.status-label {
  font-size: 8px;
  color: rgba(255, 255, 255, 0.6);
  margin-bottom: 1px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.status-value {
  font-size: 11px;
  font-weight: bold;
  color: #ff6b6b;
  margin-bottom: 4px;
  text-shadow: 0 0 8px rgba(255, 107, 107, 0.5);
  transition: all 0.3s ease;
  line-height: 1.2;
}

.status-value.active {
  color: #00ff88;
  text-shadow: 0 0 8px rgba(0, 255, 136, 0.5);
}

.status-description {
  font-size: 9px;
  color: rgba(255, 255, 255, 0.7);
  margin-bottom: 4px;
  line-height: 1.3;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.status-mode {
  font-size: 8px;
  color: rgba(255, 255, 255, 0.5);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

/* PC端操作模式显示 */
.pc-operation-mode {
  position: fixed;
  top: 20px;
  right: 30px; /* 与三段式按钮对齐 */
  background: rgba(0, 0, 0, 0.8);
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-radius: 8px;
  padding: 6px 10px;
  color: white;
  font-family: 'Courier New', monospace;
  backdrop-filter: blur(10px);
  z-index: 1000;
  min-width: 140px;
  max-width: 200px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
}

/* 三段式操作模式切换按钮 */
.operation-mode-switcher {
  position: fixed;
  top: 90px;
  right: 68px; /* 增加到30px，向左移动更多 */
  z-index: 1100;
  pointer-events: auto;
}

.operation-mode-switcher.pc-switcher {
  top: 90px;
}

.switcher-track {
  position: relative;
  display: flex;
  background: rgba(0, 0, 0, 0.8);
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-radius: 20px;
  padding: 2px;
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
}

.switcher-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 40px;
  height: 24px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 16px;
  transition: transform 0.3s ease;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
  z-index: 1;
}

.switcher-option {
  position: relative;
  width: 40px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.3s ease;
  z-index: 2;
  pointer-events: auto;
}

.switcher-option span {
  font-size: 9px;
  font-weight: bold;
  color: rgba(255, 255, 255, 0.7);
  transition: color 0.3s ease;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

.switcher-option.active span {
  color: white;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}

.switcher-option:hover span {
  color: rgba(255, 255, 255, 0.9);
}

/* PC端操作指引 */
.pc-controls-guide {
  position: fixed;
  bottom: 30px;
  left: 30px;
  background: rgba(0, 0, 0, 0.7);
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-radius: 12px;
  padding: 16px 20px;
  color: white;
  backdrop-filter: blur(10px);
  z-index: 1000;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.guide-title {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
  margin-bottom: 12px;
  text-transform: uppercase;
  letter-spacing: 1px;
  font-weight: bold;
}

.guide-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.guide-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.guide-label {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.6);
  text-transform: uppercase;
  letter-spacing: 0.3px;
  font-weight: bold;
}

.guide-keys {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.9);
}

.guide-item {
  display: flex;
  align-items: center;
  gap: 12px;
}

.key-group {
  display: flex;
  gap: 4px;
}

.key {
  display: inline-block;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 10px;
  font-weight: bold;
  color: #fff;
  min-width: 16px;
  text-align: center;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
}

.mouse-icon {
  font-size: 14px;
  margin-right: 2px;
}

.guide-text {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.9);
  white-space: nowrap;
}

/* 移动设备优化 */
@media (max-width: 768px) {
  .joystick-container {
    padding: 0 20px;
  }

  .joystick-base {
    width: 140px;
    height: 140px;
  }

  .joystick-handle {
    width: 35px;
    height: 35px;
  }

  .direction-label {
    font-size: 12px;
  }

  .run-button {
    width: 70px;
    height: 70px;
    font-size: 12px;
  }

  .orbit-status-display {
    top: 10px;
    right: 30px; /* 与三段式按钮对齐 */
    padding: 8px 10px;
    min-width: 160px;
    max-width: 240px;
  }

  .status-label {
    font-size: 8px;
  }

  .status-value {
    font-size: 11px;
    margin-bottom: 4px;
  }

  .status-description {
    font-size: 8px;
    margin-bottom: 3px;
  }

  .status-mode {
    font-size: 7px;
  }

  .pc-operation-mode {
    top: 10px;
    right: 30px; /* 与三段式按钮对齐 */
    padding: 4px 8px;
    min-width: 120px;
    max-width: 160px;
  }

  .operation-mode-switcher {
    top: 70px;
    right: 30px; /* 考虑到父容器的padding，增加到30px */
  }

  .operation-mode-switcher.pc-switcher {
    top: 70px;
    right: 30px; /* 考虑到父容器的padding，增加到30px */
  }

  .switcher-track {
    padding: 1px;
  }

  .switcher-thumb {
    width: 35px;
    height: 20px;
    top: 1px;
    left: 1px;
  }

  .switcher-option {
    width: 35px;
    height: 20px;
  }

  .switcher-option span {
    font-size: 8px;
  }

  .pc-controls-guide {
    bottom: 10px;
    left: 10px;
    padding: 8px 12px;
    min-width: 180px;
    max-width: 250px;
  }

  .guide-title {
    font-size: 10px;
    margin-bottom: 6px;
  }

  .guide-keys {
    font-size: 10px;
    gap: 4px;
  }

  .key {
    font-size: 9px;
    padding: 1px 4px;
    min-width: 14px;
  }

  .mouse-icon {
    font-size: 12px;
  }
}
</style>
