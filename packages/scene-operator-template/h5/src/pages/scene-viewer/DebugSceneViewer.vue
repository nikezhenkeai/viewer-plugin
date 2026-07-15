<template>
  <div ref="containerRef" class="three-container">
    <VirtualJoystick
      ref="virtualJoystickRef"
      :is-orbit-control-active="uiState.isOrbitControlActive"
      :is-orbit-control-manually-activated="uiState.isOrbitControlManuallyActivated"
      :show-debug-viewer="showDebugViewer"
      @joystick-move="onJoystickMove"
      @run-toggle="onRunToggle"
      @touch-delta="onTouchDelta"
      @camera-rotate="onCameraRotate"
      @camera-rotation-speed="onCameraRotationSpeed"
      @operation-mode-change="onOperationModeChange"
    />

    <!-- 跳跃按钮 (独立) -->
    <div class="jump-button-container">
      <div
        class="jump-button center-button"
        :class="{ active: uiState.isJumping }"
        @touchstart.prevent.stop="onJumpStart"
        @touchend.prevent.stop="onJumpEnd"
        @mousedown.prevent.stop="onJumpStart"
        @mouseup.prevent.stop="onJumpEnd"
        @click.prevent.stop
      >
        <svg viewBox="0 0 48 48" fill="currentColor">
          <!-- 跳跃小人图标 - 更动感的设计 -->
          <!-- 头部 -->
          <circle cx="24" cy="10" r="5" />
          <!-- 身体 (稍微倾斜) -->
          <ellipse cx="24" cy="20" rx="3" ry="8" transform="rotate(5 24 20)" />
          <!-- 左臂 (大幅向上摆动) -->
          <ellipse cx="18" cy="16" rx="1.5" ry="6" transform="rotate(-45 18 16)" />
          <!-- 右臂 (向后摆动) -->
          <ellipse cx="30" cy="18" rx="1.5" ry="6" transform="rotate(25 30 18)" />
          <!-- 左腿 (向前踢) -->
          <ellipse cx="21" cy="30" rx="2" ry="8" transform="rotate(-25 21 30)" />
          <!-- 右腿 (向后蹬) -->
          <ellipse cx="27" cy="32" rx="2" ry="8" transform="rotate(35 27 32)" />

          <!-- 跳跃轨迹弧线 -->
          <path
            d="M8 38 Q24 28 40 38"
            stroke="currentColor"
            stroke-width="2.5"
            fill="none"
            opacity="0.7"
            stroke-dasharray="3,2"
          />

          <!-- 地面冲击波 -->
          <ellipse cx="24" cy="42" rx="12" ry="2" opacity="0.4" />
          <ellipse cx="24" cy="43" rx="8" ry="1" opacity="0.3" />
        </svg>
      </div>
    </div>

    <!-- 右侧竖向按钮组 -->
    <div v-if="showDebugViewer" class="vertical-button-group">
      <!-- 环绕按钮 -->
      <div
        class="orbit-button vertical-button"
        @touchstart.prevent.stop="onOrbitButtonStart"
        @touchend.prevent.stop="onOrbitButtonEnd"
        @mousedown.prevent.stop="onOrbitButtonStart"
        @mouseup.prevent.stop="onOrbitButtonEnd"
        @click.prevent.stop
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      </div>

      <!-- 全屏按钮 -->
      <div
        class="fullscreen-toggle vertical-button"
        :class="{ active: uiState.isFullscreen }"
        @click.prevent.stop="toggleFullscreen"
        @touchstart.prevent.stop
        @touchend.prevent.stop="toggleFullscreen"
        @mousedown.prevent.stop
        @mouseup.prevent.stop
      >
        <svg v-if="uiState.isFullscreen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"></path>
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path>
        </svg>
      </div>
    </div>

    <!-- Toast 提示 -->
    <Transition name="toast">
      <div v-if="uiState.showToast" class="toast">
        {{ uiState.toastMessage }}
      </div>
    </Transition>

    <!-- 当前所在模块信息浮层 -->
    <Transition name="module-info">
      <div v-if="currentModuleInfo" class="module-location-panel">
        <!-- 顶部：模块名 + 状态徽章 -->
        <div class="module-location-header">
          <div
            class="module-location-status-dot"
            :class="{
              loading: moduleLoading,
              loaded: !moduleLoading && currentModuleInfo.isLoaded,
              unloaded: !moduleLoading && !currentModuleInfo.isLoaded,
            }"
          ></div>
          <div class="module-location-name" :style="{ color: currentModuleInfo.color }">
            {{ currentModuleInfo.moduleName }}
          </div>
        </div>

        <!-- 状态文字 -->
        <div class="module-location-status">
          <span v-if="moduleLoading">地块加载中…</span>
          <span v-else-if="currentModuleInfo.isLoaded">当前地块已加载</span>
          <span v-else>当前地块未加载</span>
        </div>

        <!-- 操作按钮 / 加载占位 -->
        <button
          v-show="!moduleLoading"
          class="module-location-btn"
          :class="{ loaded: currentModuleInfo.isLoaded }"
          @click.stop="onModuleLocationAction"
          @touchstart.prevent.stop
          @touchend.prevent.stop="onModuleLocationAction"
        >
          <span v-if="currentModuleInfo.isLoaded">点击卸载</span>
          <span v-else>点击加载</span>
        </button>
        <div v-show="moduleLoading" class="module-location-btn-placeholder">
          <span class="module-location-spinner"></span>
        </div>

        <!-- 碰撞体可视化勾选项（与 Debug Panel 状态联动） -->
        <div
          class="module-location-checkboxes"
          :class="{ highlighted: showFirstLoadModal }"
        >
          <div class="module-location-checkboxes-title">碰撞体可视化</div>
          <div class="module-location-checkboxes-row">
            <label class="module-location-checkbox" @click.stop>
              <input
                type="checkbox"
                :checked="floatingDebugConfig.showColliders"
                @change="onFloatingColliderToggle('showColliders', ($event.target as HTMLInputElement).checked)"
              />
              <span>线框</span>
            </label>
            <label class="module-location-checkbox" @click.stop>
              <input
                type="checkbox"
                :checked="floatingDebugConfig.showColliderSolid"
                @change="onFloatingColliderToggle('showColliderSolid', ($event.target as HTMLInputElement).checked)"
              />
              <span>面</span>
            </label>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 首次加载提示：聚焦"当前所在模块信息浮层"的"碰撞体可视化"区域 -->
    <Transition name="first-load-hint">
      <div
        v-if="showFirstLoadModal"
        class="first-load-hint-mask"
        @click.self="closeFirstLoadModal"
      >
        <div class="first-load-hint-bubble" @click.stop>
          <div class="first-load-hint-arrow"></div>
          <div class="first-load-hint-title">
            <span class="first-load-hint-title-icon">💡</span>
            提示
          </div>
          <div class="first-load-hint-content">
            为了让高斯泼溅场景展示完整，已自动隐藏碰撞体线与面。<br />
            如需重新开启，可点击左侧高亮的 <b>「碰撞体可视化」</b> 选项，或在 <b>「Debug Panel · 可视化」</b> 中切换。
          </div>
          <button class="first-load-hint-btn" @click.stop="closeFirstLoadModal">我知道了</button>
        </div>
      </div>
    </Transition>

     <AudioPanel v-if="showDebugViewer">
     </AudioPanel>
    <!-- Debug面板 -->
    <DebugScenePanel
      v-if="showDebugViewer"
      ref="debugScenePanelRef"
      :debug-manager="debugManager"
      :npc-manager="npcManager"
      :scene-manager="sceneManager"
      :camera-sensitivity="cameraSensitivity"
      :initial-config="initialDebugConfig"
      @config-change="onDebugConfigChange"
      @log-debug-info="onLogDebugInfo"
      @log-rebase-info="onLogRebaseInfo"
      @reset-physics="onResetPhysics"
      @module-toggle="onModuleToggle"
    />

    <!-- 交互对话框 -->
    <InteractionDialog ref="interactionRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted, computed } from 'vue';
import VirtualJoystick from '../../components/VirtualJoystick.vue';
import DebugScenePanel from '../../components/DebugScenePanel.vue';
import InteractionDialog from '../../components/InteractionDialog.vue';
import AudioPanel from '../../components/AudioPanel.vue';
import { ViewerSDK, DialogType, CLIFF_DETECTION_CONFIG, lightModule, audioModule } from '@tencent/viewer-sdk';
import type { ModuleLocationInfo, EngineContext } from '@tencent/viewer-sdk';
import { provideEngineContext } from '../../composables/useEngineContext';
import { getShowDebugViewer } from '../../utils/util';

// DOM 引用
const containerRef = ref<HTMLDivElement>();
const virtualJoystickRef = ref<InstanceType<typeof VirtualJoystick>>();
const debugScenePanelRef = ref<InstanceType<typeof DebugScenePanel>>();
const interactionRef = ref<DialogType>();

// viewerSDK 实例
const viewerSDK = new ViewerSDK();

// EngineContext 注入：viewerSDK.init() 是异步的，ctx 在 onMounted 末尾才有值；
// 这里在 setup 顶层先 provide 一个 Ref<undefined>，子组件（DebugScenePanel → DebugPanel 内的
// useHdriParams / useSkyParams / useCloudParams）通过 useEngineContext / useEngineContextGetter
// inject 同一个 Ref 引用，ctx 就绪后所有消费者自动响应。
// 对齐 SceneViewer.vue 的写法。
const engineCtxRef = ref<EngineContext | undefined>(undefined);
provideEngineContext(engineCtxRef);

// 用于触发 Vue 响应式更新的状态
const pluginUIState = ref<{
  isOrbitControlActive: boolean;
  isOrbitControlManuallyActivated: boolean;
  isFullscreen: boolean;
  showToast: boolean;
  toastMessage: string;
  currentModelId: string;
  selectedModelId: string;
  isJumping: boolean;
  isSceneReady: boolean;
}>({
  isOrbitControlActive: false,
  isOrbitControlManuallyActivated: false,
  isFullscreen: false,
  showToast: false,
  toastMessage: '',
  currentModelId: '',
  selectedModelId: '',
  isJumping: false,
  isSceneReady: false,
});

// 从 viewerSDK 获取的响应式状态
const uiState = computed(() => ({
  ...pluginUIState.value,
}));

// 当前所在模块信息
const currentModuleInfo = ref<ModuleLocationInfo | null>(null);
const moduleLoading = ref(false);

// 用于标记 onModuleToggle 中的加载操作是否已被取消（浮层触发加载时会递增此版本号）
let moduleToggleVersion = 0;

// 初始调试配置（模板和场景就绪后共用，避免硬编码重复）
const initialDebugConfig = { showColliderSolid: true, showGaussianBounds: true };

/**
 * 浮层上的"碰撞体可视化"checkbox 状态。
 * - 与 Debug Panel 上的 showColliders / showColliderSolid 双向联动
 * - 初始值与 initialDebugConfig 保持一致（showColliders 默认 false，showColliderSolid 默认 true）
 * - panel 端勾选变化通过 onDebugConfigChange 回流到这里
 * - 浮层勾选变化通过 onFloatingColliderToggle 推到 viewerSDK 与 panel
 */
const floatingDebugConfig = reactive({
  showColliders: false,
  showColliderSolid: !!initialDebugConfig.showColliderSolid,
});

// 是否已经在本页面显示过"首次加载隐藏碰撞体"的提示弹窗
const hasShownFirstLoadHint = ref(false);
// 控制弹窗显隐
const showFirstLoadModal = ref(false);

// 摄像机灵敏度（用于 DebugPanel）
const pluginCameraSensitivity = ref(0.003);
const cameraSensitivity = computed(() => pluginCameraSensitivity.value);

// 标记 viewerSDK 是否已初始化（用于触发 computed 重新计算）
const isPluginInitialized = ref(false);

// 是否展示调试 UI（默认隐藏，仅当 URL 包含 showDebugViewer=true 时展示）
const showDebugViewer = ref(getShowDebugViewer());

// 获取 Debug 管理器（用于 DebugPanel）
const debugManager = computed(() => {
  if (!isPluginInitialized.value) return undefined;
  return viewerSDK?.getDebugManager();
});

// 获取 NPC 管理器（用于 DebugPanel）
const npcManager = computed(() => {
  if (!isPluginInitialized.value) return undefined;
  return viewerSDK?.getNPCManager();
});

// 获取 Scene 管理器（用于 DebugPanel）
const sceneManager = computed(() => {
  if (!isPluginInitialized.value) return undefined;
  return viewerSDK?.getSceneManager();
});

onMounted(async () => {
  if (!containerRef.value) return;

  // 解析 URL 参数
  const urlParams = viewerSDK.parseURLParams('#/debug-viewer');

  await viewerSDK.init({
    container: containerRef.value,
    sceneUrl: urlParams.sceneUrl,
    defaultOperationMode: 'dual',
    enableCliffDetection: true,
    cliffDetectionMode: 'slide',
    cliffDetectionConfig: {
      enabled: CLIFF_DETECTION_CONFIG.ENABLED,
      checkDistance: CLIFF_DETECTION_CONFIG.CHECK_DISTANCE,
      maxFallDistance: CLIFF_DETECTION_CONFIG.MAX_FALL_DISTANCE,
      safetyMargin: CLIFF_DETECTION_CONFIG.SAFETY_MARGIN,
    },
    interactionRef: interactionRef.value!,
    gaussianAutoLoad: false, // 禁用高斯泼溅自动加载，改为手动点击模块列表加载
    extraModules: [lightModule, audioModule],
    hideDebugViewer: !showDebugViewer.value,
  });

  // 监听 viewerSDK 状态变化
  viewerSDK.onUIStateChange((newState) => {
    Object.assign(pluginUIState.value, newState);

    // 场景就绪后，从 sceneManager 中获取模块列表并传给 DebugScenePanel
    if (newState.isSceneReady) {
      const gsManager = viewerSDK.getSceneManager()?.getGaussianSplattingManager();
      const modules = gsManager?.getModules() || [];
      if (modules.length > 0) {
        debugScenePanelRef.value?.setRegionModules(modules);
      }

      // 场景就绪后，重新应用初始调试配置
      // （初始化阶段场景尚未加载完毕，showColliders / showGaussianBounds 等无法生效）
      viewerSDK.updateDebugConfig(initialDebugConfig);

      // 注册模块位置变化回调，当人物进入/离开某个模块时更新 UI
      gsManager?.onModuleLocationChange((info) => {
          currentModuleInfo.value = info;
          // 当切换模块时重置加载状态
          moduleLoading.value = false;
        });
      }
  });

  viewerSDK.onCameraSensitivityChange((newValue) => {
    pluginCameraSensitivity.value = newValue;
  });

  // 初始化状态同步
  Object.assign(pluginUIState.value, viewerSDK.uiState);
  pluginCameraSensitivity.value = viewerSDK.cameraSensitivity;

  isPluginInitialized.value = true;

  // 注入 EngineContext：viewerSDK.init() 完成后 sceneManager.ctx 才存在，
  // 此时把 ctx 写入 provide 的 Ref，DebugScenePanel → DebugPanel 子树内
  // useEngineContext / useEngineContextGetter 立即拿到最新值。
  engineCtxRef.value = viewerSDK.getSceneManager()?.ctx;


  // 设置外部组件回调
  viewerSDK.setKeyboardEdgeArcCallback((direction, fadeOut) => {
    if (virtualJoystickRef.value) {
      virtualJoystickRef.value.showEdgeArcFromKeyboard(direction, fadeOut);
    }
  });

  viewerSDK.setEdgeArcFadeOutCallback(() => {
    if (virtualJoystickRef.value) {
      virtualJoystickRef.value.startEdgeArcFadeOut();
    }
  });

  // 设置输入重置回调（页面失焦/切换窗口时重置摇杆）
  viewerSDK.setInputResetCallback(() => {
    if (virtualJoystickRef.value) {
      virtualJoystickRef.value.forceReset();
    }
  });

  // 开始动画循环
  viewerSDK.animate();
});

onUnmounted(() => {
  // 清理 inject 的 ctx 引用，避免子组件在卸载阶段访问已 dispose 的 EngineContext
  engineCtxRef.value = undefined;
  viewerSDK?.dispose();
});

// ==================== 事件处理方法 ====================

function onJoystickMove(data: { x: number; y: number; distance: number; edgeRatio?: number }) {
  viewerSDK?.updateJoystick(data);
}

function onTouchDelta(delta: { x: number; y: number }) {
  viewerSDK?.updateTouchDelta(delta);
}

function onCameraRotate(rotation: number) {
  viewerSDK?.updateCameraRotation(rotation);
}

function onCameraRotationSpeed(speed: number) {
  viewerSDK?.updateCameraRotationSpeed(speed);
}

function onOperationModeChange(mode: 'auto' | 'single' | 'dual') {
  viewerSDK?.setOperationMode(mode);
}

function onRunToggle(isRunning: boolean) {
  viewerSDK?.toggleRun(isRunning);
}

// 跳跃按钮事件处理
function onJumpStart() {
  viewerSDK?.setJumpPressed(true);
}

function onJumpEnd() {
  viewerSDK?.setJumpPressed(false);
}

// 圈形按钮事件处理
function onOrbitButtonStart() {
  viewerSDK?.setAutoRotate(true);
}

function onOrbitButtonEnd() {
  viewerSDK?.setAutoRotate(false);
}

async function toggleFullscreen() {
  await viewerSDK?.toggleFullscreen();
}

// ==================== Debug 事件处理方法 ====================

function onDebugConfigChange(config: any) {
  viewerSDK?.updateDebugConfig(config);

  // 同步 panel 上的"碰撞体线框/面"状态到浮层 checkbox（双向联动的 panel→浮层 方向）
  // 同时保证两者互斥：若两者同时为 true（理论上 panel 侧已互斥，这里做防御），则以本次变更为准、另一项置 false
  if (config && typeof config === 'object') {
    if (typeof config.showColliders === 'boolean') {
      floatingDebugConfig.showColliders = config.showColliders;
    }
    if (typeof config.showColliderSolid === 'boolean') {
      floatingDebugConfig.showColliderSolid = config.showColliderSolid;
    }
    if (floatingDebugConfig.showColliders && floatingDebugConfig.showColliderSolid) {
      // 以本次 payload 中最后出现的那个为准（如果都在 payload 里，优先保留 solid，因为默认初始就是 solid）
      if (typeof config.showColliders === 'boolean' && config.showColliders) {
        floatingDebugConfig.showColliderSolid = false;
      } else {
        floatingDebugConfig.showColliders = false;
      }
    }
  }
}

/**
 * 浮层 checkbox 变更（线框 / 面 互斥，允许同时都不选）：
 * 1. 当前项置为 value；若 value=true，则把另一项强制置 false
 * 2. 将完整的 { showColliders, showColliderSolid } 一次性同步给 viewerSDK，避免两次 update 导致的中间态闪烁
 * 3. 通过 DebugScenePanel 暴露的 applyDebugConfig 命令式同步 panel 内部 checkbox UI
 *    （注意：applyDebugConfig 不会再 emit configChange，避免回环）
 */
function onFloatingColliderToggle(field: 'showColliders' | 'showColliderSolid', value: boolean) {
  const other: 'showColliders' | 'showColliderSolid' =
    field === 'showColliders' ? 'showColliderSolid' : 'showColliders';

  floatingDebugConfig[field] = value;
  // 互斥：勾选一个时，取消另一个
  if (value) {
    floatingDebugConfig[other] = false;
  }

  const payload = {
    showColliders: floatingDebugConfig.showColliders,
    showColliderSolid: floatingDebugConfig.showColliderSolid,
  };
  viewerSDK?.updateDebugConfig(payload);
  debugScenePanelRef.value?.applyDebugConfig?.(payload);
}

function closeFirstLoadModal() {
  showFirstLoadModal.value = false;
}

function onLogDebugInfo() {
  viewerSDK?.logDebugInfo();
}

function onLogRebaseInfo() {
  viewerSDK?.logRebaseInfo();
}

function onResetPhysics() {
  viewerSDK?.resetPhysics();
}

/**
 * 当前所在模块的加载/卸载操作
 * 加载时会先取消左侧面板正在加载的模块，再卸载所有其他已加载的模块，只展示当前要加载的模块
 */
async function onModuleLocationAction() {
  if (!currentModuleInfo.value || moduleLoading.value) return;

  const { moduleName, isLoaded } = currentModuleInfo.value;
  const gsManager = viewerSDK.getSceneManager()?.getGaussianSplattingManager();

  if (isLoaded) {
    // 卸载当前模块
    gsManager?.manualUnloadModule(moduleName);
    // 手动刷新当前模块状态
    currentModuleInfo.value = { ...currentModuleInfo.value, isLoaded: false };
    // 同步 DebugScenePanel 面板中的模块加载状态
    debugScenePanelRef.value?.onModuleUnloaded?.(moduleName);
  } else {
    // ==================== 首次加载隐藏碰撞体可视化（仅一次） ====================
    // 浮层上首次点击"点击加载"时，自动取消"显示碰撞体线框/面"，
    // 让高斯泼溅场景视觉更纯净，并弹窗告知用户后续如何重新开启。
    if (!hasShownFirstLoadHint.value) {
      hasShownFirstLoadHint.value = true;

      const needsHide =
        floatingDebugConfig.showColliders || floatingDebugConfig.showColliderSolid;
      if (needsHide) {
        floatingDebugConfig.showColliders = false;
        floatingDebugConfig.showColliderSolid = false;
        viewerSDK?.updateDebugConfig({
          showColliders: false,
          showColliderSolid: false,
        });
        debugScenePanelRef.value?.applyDebugConfig?.({
          showColliders: false,
          showColliderSolid: false,
        });
      }
      // 不论当前是否本来就关闭，都按需求弹窗提示一次
      showFirstLoadModal.value = true;
    }

    // 递增版本号，使 onModuleToggle 中正在进行的异步加载完成后不再更新状态
    moduleToggleVersion += 1;

    // 先取消左侧面板中正在加载的模块
    const loadingModuleNames = debugScenePanelRef.value?.getLoadingModules?.() || [];
    for (const loadingName of loadingModuleNames) {
      if (loadingName !== moduleName) {
        gsManager?.manualUnloadModule(loadingName);
        debugScenePanelRef.value?.onModuleUnloaded?.(loadingName);
      }
    }

    // 再卸载所有其他已加载的模块
    const allModules = gsManager?.getModules() || [];
    for (const mod of allModules) {
      if (mod.name !== moduleName && gsManager?.isModuleLoaded(mod.name)) {
        gsManager.manualUnloadModule(mod.name);
        debugScenePanelRef.value?.onModuleUnloaded?.(mod.name);
      }
    }

    // 加载当前模块
    moduleLoading.value = true;
    try {
      await gsManager?.manualLoadModule(moduleName);
      currentModuleInfo.value = { ...currentModuleInfo.value, isLoaded: true };
      debugScenePanelRef.value?.onModuleLoaded(moduleName);
    } catch (error) {
      console.error(`加载模块 ${moduleName} 失败:`, error);
      debugScenePanelRef.value?.onModuleLoadFailed(moduleName);
    } finally {
      moduleLoading.value = false;
    }
  }
}

/**
 * 模块点击事件处理：手动加载/卸载高斯泼溅模块
 */
async function onModuleToggle(moduleName: string, shouldLoad: boolean) {
  const gsManager = viewerSDK.getSceneManager()?.getGaussianSplattingManager();
  if (shouldLoad) {
    // 记录当前版本号，用于加载完成后判断是否已被浮层操作取消
    const versionAtStart = moduleToggleVersion;
    try {
      await gsManager?.manualLoadModule(moduleName);
      // 如果版本号已变化，说明加载期间浮层触发了新的加载操作，当前结果应被忽略
      if (versionAtStart !== moduleToggleVersion) {
        console.log(`模块 ${moduleName} 的面板加载已被浮层操作取消，忽略回调`);
        return;
      }
      debugScenePanelRef.value?.onModuleLoaded(moduleName);
      // 同步更新当前所在模块信息浮层的加载状态
      if (currentModuleInfo.value?.moduleName === moduleName) {
        currentModuleInfo.value = { ...currentModuleInfo.value, isLoaded: true };
      }
    } catch (error) {
      // 如果版本号已变化，说明是被取消导致的错误，静默忽略
      if (versionAtStart !== moduleToggleVersion) {
        console.log(`模块 ${moduleName} 的面板加载已被浮层操作取消，忽略错误`);
        return;
      }
      console.error(`加载模块 ${moduleName} 失败:`, error);
      debugScenePanelRef.value?.onModuleLoadFailed(moduleName);
    }
  } else {
    gsManager?.manualUnloadModule(moduleName);
    // 同步更新当前所在模块信息浮层的加载状态
    if (currentModuleInfo.value?.moduleName === moduleName) {
      currentModuleInfo.value = { ...currentModuleInfo.value, isLoaded: false };
    }
  }
}
</script>

<style scoped>
.three-container {
  width: 100%;
  height: 100%;
  position: relative;
}

/* Toast 提示 */
.toast {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.85);
  color: white;
  padding: 12px 24px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  z-index: 2000;
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  white-space: nowrap;
  max-width: calc(100vw - 40px);
  box-sizing: border-box;
}

.toast-enter-active,
.toast-leave-active {
  transition: all 0.3s ease;
}

.toast-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(-20px);
}

.toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-20px);
}

/* 跳跃按钮容器 */
.jump-button-container {
  position: fixed;
  right: 70px;
  bottom: 70px;
  width: 80px;
  height: 80px;
  z-index: 1002;
}

.center-button {
  position: relative;
  width: 80px;
  height: 80px;
  background: rgba(255, 100, 50, 0.8);
  border: 3px solid rgba(255, 150, 100, 0.6);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
  backdrop-filter: blur(5px);
  user-select: none;
  color: white;
  box-shadow: 0 4px 12px rgba(255, 100, 50, 0.3);
  font-weight: bold;
}

.center-button svg {
  width: 32px;
  height: 32px;
}

.center-button:hover {
  background: rgba(255, 120, 70, 0.9);
  border-color: rgba(255, 170, 120, 0.8);
  transform: scale(1.1);
  box-shadow: 0 6px 16px rgba(255, 100, 50, 0.4);
}

.center-button:active,
.center-button.active {
  background: rgba(255, 80, 30, 0.95);
  border-color: rgba(255, 130, 80, 0.9);
  transform: scale(0.95);
  box-shadow: 0 2px 8px rgba(255, 100, 50, 0.5);
}

/* 竖向按钮组 */
.vertical-button-group {
  position: fixed;
  right: 20px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 15px;
  z-index: 1000;
}

.vertical-button {
  width: 40px;
  height: 40px;
  background: rgba(50, 50, 50, 0.7);
  border: 2px solid rgba(200, 200, 200, 0.5);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.3s ease;
  backdrop-filter: blur(5px);
  user-select: none;
  color: white;
}

.vertical-button svg {
  width: 18px;
  height: 18px;
}

.vertical-button:hover {
  background: rgba(70, 70, 70, 0.8);
  border-color: rgba(255, 255, 255, 0.7);
  transform: scale(1.1);
}

.vertical-button:active {
  transform: scale(0.95);
}

.vertical-button.orbit-button {
  background: rgba(138, 43, 226, 0.8);
  border-color: rgba(168, 73, 256, 0.6);
}

.vertical-button.orbit-button:hover {
  background: rgba(158, 63, 246, 0.9);
  border-color: rgba(188, 93, 276, 0.8);
}

/* 移动端适配 */
@media (max-width: 768px) {
  .jump-button-container {
    right: 65px;
    bottom: 65px;
    width: 70px;
    height: 70px;
  }

  .center-button {
    width: 70px;
    height: 70px;
  }

  .center-button svg {
    width: 28px;
    height: 28px;
  }

  .vertical-button-group {
    right: 15px;
    gap: 12px;
  }

  .vertical-button {
    width: 35px;
    height: 35px;
  }

  .vertical-button svg {
    width: 16px;
    height: 16px;
  }

}

@media (max-width: 768px) and (orientation: landscape) {
  .jump-button-container {
    right: 70px;
    bottom: 15px;
    width: 60px;
    height: 60px;
  }

  .center-button {
    width: 60px;
    height: 60px;
  }

  .center-button svg {
    width: 24px;
    height: 24px;
  }

  .vertical-button-group {
    right: 10px;
    gap: 10px;
  }

  .vertical-button {
    width: 30px;
    height: 30px;
  }

  .vertical-button svg {
    width: 14px;
    height: 14px;
  }

}

/* ==================== 当前所在模块信息浮层 ==================== */
.module-location-panel {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1100;
  min-width: 200px;
  max-width: 280px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 12px 16px 12px;
  background: linear-gradient(
    180deg,
    rgba(28, 28, 34, 0.82) 0%,
    rgba(18, 18, 22, 0.78) 100%
  );
  backdrop-filter: blur(14px) saturate(1.3);
  -webkit-backdrop-filter: blur(14px) saturate(1.3);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow:
    0 8px 24px rgba(0, 0, 0, 0.4),
    0 2px 4px rgba(0, 0, 0, 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
  user-select: none;
  -webkit-user-select: none;
  pointer-events: auto;
  font-family: "Microsoft YaHei", "微软雅黑", "PingFang SC", -apple-system, sans-serif;
}

/* 标题行：状态点 + 模块名 */
.module-location-header {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.module-location-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.08);
  transition: background 0.2s ease, box-shadow 0.2s ease;
}

.module-location-status-dot.loaded {
  background: #43e97b;
  box-shadow:
    0 0 0 2px rgba(67, 233, 123, 0.18),
    0 0 8px rgba(67, 233, 123, 0.55);
}

.module-location-status-dot.unloaded {
  background: #9aa0a6;
  box-shadow: 0 0 0 2px rgba(154, 160, 166, 0.18);
}

.module-location-status-dot.loading {
  background: #f4b740;
  box-shadow:
    0 0 0 2px rgba(244, 183, 64, 0.2),
    0 0 8px rgba(244, 183, 64, 0.6);
  animation: module-dot-pulse 1.2s ease-in-out infinite;
}

@keyframes module-dot-pulse {
  0%, 100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.55;
    transform: scale(0.82);
  }
}

.module-location-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.3px;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 200px;
}

/* 状态副文字 */
.module-location-status {
  margin-top: 4px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.62);
  letter-spacing: 0.3px;
  text-align: center;
  white-space: nowrap;
}

/* 加载中占位 + spinner */
.module-location-btn-placeholder {
  margin-top: 10px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.module-location-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.18);
  border-top-color: rgba(255, 255, 255, 0.85);
  border-radius: 50%;
  animation: module-spinner 0.8s linear infinite;
}

@keyframes module-spinner {
  to {
    transform: rotate(360deg);
  }
}

/* 主按钮 */
.module-location-btn {
  margin-top: 10px;
  padding: 6px 18px;
  align-self: center;
  min-width: 96px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 10px;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.8px;
  white-space: nowrap;
  text-align: center;
  box-shadow:
    0 4px 12px rgba(102, 126, 234, 0.42),
    0 1px 2px rgba(0, 0, 0, 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.22);
  cursor: pointer;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;
  transition: transform 0.15s cubic-bezier(0.4, 0, 0.2, 1),
    box-shadow 0.2s ease, border-color 0.2s ease;
  outline: none;
}

.module-location-btn:hover {
  transform: translateY(-1px);
  box-shadow:
    0 6px 16px rgba(102, 126, 234, 0.55),
    0 2px 4px rgba(0, 0, 0, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
  border-color: rgba(255, 255, 255, 0.4);
}

.module-location-btn:active {
  transform: translateY(0) scale(0.97);
}

.module-location-btn.loaded {
  background: linear-gradient(135deg, #ff6b6b 0%, #ee5a6f 100%);
  box-shadow:
    0 4px 12px rgba(238, 90, 111, 0.4),
    0 1px 2px rgba(0, 0, 0, 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.22);
}

.module-location-btn.loaded:hover {
  box-shadow:
    0 6px 16px rgba(238, 90, 111, 0.55),
    0 2px 4px rgba(0, 0, 0, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

/* 模块信息浮层进出动画 */
.module-info-enter-active,
.module-info-leave-active {
  transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.module-info-enter-from,
.module-info-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-10px);
}

/* 碰撞体可视化勾选区 */
.module-location-checkboxes {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.module-location-checkboxes-title {
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.8px;
  color: rgba(255, 255, 255, 0.45);
  text-transform: uppercase;
  text-align: center;
}

.module-location-checkboxes-row {
  display: flex;
  justify-content: center;
  gap: 14px;
}

.module-location-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.88);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 6px;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.module-location-checkbox:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.16);
}

.module-location-checkbox input[type="checkbox"] {
  width: 13px;
  height: 13px;
  cursor: pointer;
  accent-color: #5cd67a;
  margin: 0;
  flex-shrink: 0;
}

/* ===== 碰撞体可视化区域：首次加载提示时的高亮态 ===== */
.module-location-checkboxes.highlighted {
  position: relative;
  border-radius: 10px;
  padding: 10px 10px 8px;
  margin-top: 8px;
  background: rgba(255, 215, 115, 0.06);
  border: 1px solid rgba(255, 215, 115, 0.55);
  box-shadow:
    0 0 0 4px rgba(255, 215, 115, 0.12),
    0 0 18px rgba(255, 215, 115, 0.35);
  animation: first-load-hint-pulse 1.6s ease-in-out infinite;
}

.module-location-checkboxes.highlighted .module-location-checkboxes-title {
  color: #ffd773;
}

@keyframes first-load-hint-pulse {
  0%, 100% {
    box-shadow:
      0 0 0 4px rgba(255, 215, 115, 0.12),
      0 0 18px rgba(255, 215, 115, 0.35);
  }
  50% {
    box-shadow:
      0 0 0 6px rgba(255, 215, 115, 0.18),
      0 0 26px rgba(255, 215, 115, 0.55);
  }
}

/* ===== 首次加载提示：聚焦式气泡引导 ===== */
.first-load-hint-mask {
  position: fixed;
  inset: 0;
  z-index: 1050; /* 低于 .module-location-panel (1100)，让浮层自然"浮出" */
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(1.5px);
  -webkit-backdrop-filter: blur(1.5px);
  pointer-events: auto;
}

.first-load-hint-bubble {
  position: fixed;
  top: 16px; /* 与 .module-location-panel 顶部对齐 */
  /* 桌面/横屏：浮层在正中，气泡放在右侧；距中心 170px（浮层半宽最大 140 + 间距） */
  left: calc(50% + 170px);
  z-index: 1200; /* 高于浮层，确保气泡完整可见 */
  width: min(320px, calc(100vw - 32px));
  padding: 14px 16px 12px;
  background: linear-gradient(180deg, #2b2b32 0%, #1f1f25 100%);
  color: #fff;
  border-radius: 12px;
  border: 1px solid rgba(255, 215, 115, 0.35);
  box-shadow:
    0 12px 32px rgba(0, 0, 0, 0.5),
    0 0 0 1px rgba(255, 255, 255, 0.04) inset,
    0 0 18px rgba(255, 215, 115, 0.18);
  font-family: "Microsoft YaHei", "微软雅黑", "PingFang SC", -apple-system, sans-serif;
  pointer-events: auto;
}

/* 指向浮层的箭头（默认指左） */
.first-load-hint-arrow {
  position: absolute;
  top: 28px;
  left: -7px;
  width: 12px;
  height: 12px;
  background: linear-gradient(135deg, #2b2b32 0%, #2b2b32 50%, transparent 50%);
  border-left: 1px solid rgba(255, 215, 115, 0.35);
  border-bottom: 1px solid rgba(255, 215, 115, 0.35);
  transform: rotate(45deg);
  border-radius: 2px;
}

.first-load-hint-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.4px;
  color: #ffd773;
  margin-bottom: 8px;
}

.first-load-hint-title-icon {
  font-size: 15px;
  line-height: 1;
}

.first-load-hint-content {
  font-size: 12.5px;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.86);
  margin-bottom: 12px;
  word-break: break-word;
}

.first-load-hint-content b {
  color: #ffd773;
  font-weight: 600;
}

.first-load-hint-btn {
  display: block;
  margin-left: auto;
  padding: 6px 16px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.5px;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.2s ease;
  outline: none;
}

.first-load-hint-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.5);
}

.first-load-hint-btn:active {
  transform: translateY(0) scale(0.97);
}

/* 窄屏：气泡落到浮层下方，箭头指上 */
@media (max-width: 640px) {
  .first-load-hint-bubble {
    left: 50%;
    top: auto;
    /* 浮层高度大概 ~150px（含高亮区），留 20px 间距 */
    top: calc(16px + 170px);
    transform: translateX(-50%);
    width: min(320px, calc(100vw - 24px));
  }
  .first-load-hint-arrow {
    top: -7px;
    left: 50%;
    margin-left: -6px;
    background: linear-gradient(135deg, #2b2b32 0%, #2b2b32 50%, transparent 50%);
    border-left: 1px solid rgba(255, 215, 115, 0.35);
    border-bottom: none;
    border-top: 1px solid rgba(255, 215, 115, 0.35);
    transform: rotate(135deg);
  }
}

/* 气泡 + 蒙层进出动画 */
.first-load-hint-enter-active,
.first-load-hint-leave-active {
  transition: opacity 0.22s ease;
}

.first-load-hint-enter-active .first-load-hint-bubble,
.first-load-hint-leave-active .first-load-hint-bubble {
  transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.4, 0, 0.2, 1);
}

.first-load-hint-enter-from,
.first-load-hint-leave-to {
  opacity: 0;
}

.first-load-hint-enter-from .first-load-hint-bubble,
.first-load-hint-leave-to .first-load-hint-bubble {
  opacity: 0;
  transform: translateX(-8px);
}

@media (max-width: 640px) {
  .first-load-hint-enter-from .first-load-hint-bubble,
  .first-load-hint-leave-to .first-load-hint-bubble {
    transform: translateX(-50%) translateY(-8px);
  }
}
</style>
