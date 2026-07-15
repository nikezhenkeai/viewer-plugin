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
      <!-- 选择模型按钮 -->
      <div
        class="model-selector-button vertical-button"
        :class="{ disabled: !canSwitchCharacter }"
        @click.prevent.stop="toggleModelSelector"
        @touchstart.prevent.stop
        @touchend.prevent.stop="toggleModelSelector"
        @mousedown.prevent.stop
        @mouseup.prevent.stop
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <!-- 人物图标 -->
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
          <circle cx="12" cy="7" r="4"></circle>
        </svg>
      </div>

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
          <!-- 圈形图标 -->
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
          <!-- 退出全屏图标 -->
          <path
            d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"
          ></path>
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <!-- 进入全屏图标 -->
          <path
            d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"
          ></path>
        </svg>
      </div>

      <!-- 音频面板按钮 -->
      <div
        class="audio-panel-toggle-button vertical-button"
        :class="{ active: uiState.showAudioPanel }"
        @click.prevent.stop="toggleAudioPanel"
        @touchstart.prevent.stop
        @touchend.prevent.stop="toggleAudioPanel"
        @mousedown.prevent.stop
        @mouseup.prevent.stop
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"></polygon>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
        </svg>
      </div>
    </div>

    <!-- 模型选择卡片 -->
    <Transition name="modal">
      <div v-if="showDebugViewer && uiState.showModelSelector" class="model-selector-overlay" @click.prevent.stop="closeModelSelector">
        <div class="model-selector-card" @click.prevent.stop>
          <!-- 头部区域 -->
          <div class="model-selector-header">
            <div class="header-content">
              <div class="header-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
              </div>
              <div class="header-text">
                <h3>选择你喜欢的角色</h3>
              </div>
            </div>
            <button class="close-btn" @click.prevent.stop="closeModelSelector">×</button>
          </div>

          <!-- 内容区域 -->
          <div ref="modelSelectorContentRef" class="model-selector-content">
            <!-- 动态角色分组（如果有） -->
            <div v-if="dynamicModels.length > 0" class="model-group">
              <div class="group-header">
                <div class="group-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="17,8 12,3 7,8"></polyline>
                    <line x1="12" y1="3" x2="12" y2="15"></line>
                  </svg>
                </div>
                <span class="group-title">自定义角色</span>
                <span class="group-count">{{ dynamicModels.length }}</span>
              </div>
              <div class="model-cards-container">
                <div
                  v-for="(model, index) in dynamicModels"
                  :key="model.id"
                  :data-model-id="model.id"
                  class="model-card"
                  :class="{
                    active: model.id === uiState.currentModelId,
                    selected: model.id === uiState.selectedModelId,
                  }"
                  :style="{ '--delay': index * 0.1 + 's' }"
                  @click.prevent.stop="selectModelCard(model.id)"
                  @touchstart.prevent.stop
                  @touchend.prevent.stop="selectModelCard(model.id)"
                  @mousedown.prevent.stop
                  @mouseup.prevent.stop
                >
                  <!-- 模型预览图 -->
                  <div class="model-image-container">
                    <div class="image-wrapper">
                      <img :src="model.imagePath" :alt="model.name" class="model-image" @error="onImageError" />
                      <div class="image-overlay"></div>
                    </div>
                    <div v-if="model.id === uiState.selectedModelId" class="selected-badge">
                      <div class="badge-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                        </svg>
                      </div>
                    </div>
                    <div v-if="model.id === uiState.currentModelId" class="current-badge">
                      <div class="current-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="12" cy="12" r="10" />
                          <path d="M12 6v6l4 2" stroke="white" stroke-width="2" fill="none" />
                        </svg>
                      </div>
                    </div>
                    <div class="hover-overlay">
                      <div class="play-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="5,3 19,12 5,21"></polygon>
                        </svg>
                      </div>
                    </div>
                  </div>
                  <div class="model-info">
                    <div class="model-name">{{ model.name }}</div>
                    <div class="model-description">{{ model.describe }}</div>
                    <div class="model-status">
                      <div class="status-dot" :class="{ active: model.id === uiState.currentModelId, selected: model.id === uiState.selectedModelId }"></div>
                      <span class="status-text">{{ model.id === uiState.currentModelId ? '当前使用' : model.id === uiState.selectedModelId ? '已选择' : '点击选择' }}</span>
                    </div>
                  </div>
                  <div class="card-decoration"><div class="decoration-line"></div></div>
                </div>
              </div>
            </div>

            <!-- 人形角色分组 -->
            <div v-if="humanoidModels.length > 0" class="model-group">
              <div class="group-header">
                <div class="group-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                  </svg>
                </div>
                <span class="group-title">人形角色</span>
                <span class="group-count">{{ humanoidModels.length }}</span>
              </div>
              <div class="model-cards-container">
                <div
                  v-for="(model, index) in humanoidModels"
                  :key="model.id"
                  :data-model-id="model.id"
                  class="model-card"
                  :class="{
                    active: model.id === uiState.currentModelId,
                    selected: model.id === uiState.selectedModelId,
                  }"
                  :style="{ '--delay': index * 0.1 + 's' }"
                  @click.prevent.stop="selectModelCard(model.id)"
                  @touchstart.prevent.stop
                  @touchend.prevent.stop="selectModelCard(model.id)"
                  @mousedown.prevent.stop
                  @mouseup.prevent.stop
                >
                  <div class="model-image-container">
                    <div class="image-wrapper">
                      <img :src="model.imagePath" :alt="model.name" class="model-image" @error="onImageError" />
                      <div class="image-overlay"></div>
                    </div>
                    <div v-if="model.id === uiState.selectedModelId" class="selected-badge">
                      <div class="badge-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                        </svg>
                      </div>
                    </div>
                    <div v-if="model.id === uiState.currentModelId" class="current-badge">
                      <div class="current-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="12" cy="12" r="10" />
                          <path d="M12 6v6l4 2" stroke="white" stroke-width="2" fill="none" />
                        </svg>
                      </div>
                    </div>
                    <div class="hover-overlay">
                      <div class="play-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="5,3 19,12 5,21"></polygon>
                        </svg>
                      </div>
                    </div>
                  </div>
                  <div class="model-info">
                    <div class="model-name">{{ model.name }}</div>
                    <div class="model-description">{{ model.describe }}</div>
                    <div class="model-status">
                      <div class="status-dot" :class="{ active: model.id === uiState.currentModelId, selected: model.id === uiState.selectedModelId }"></div>
                      <span class="status-text">{{ model.id === uiState.currentModelId ? '当前使用' : model.id === uiState.selectedModelId ? '已选择' : '点击选择' }}</span>
                    </div>
                  </div>
                  <div class="card-decoration"><div class="decoration-line"></div></div>
                </div>
              </div>
            </div>

            <!-- 非人形角色分组 -->
            <div v-if="nonHumanoidModels.length > 0" class="model-group">
              <div class="group-header">
                <div class="group-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
                    <path d="M2 17l10 5 10-5"></path>
                    <path d="M2 12l10 5 10-5"></path>
                  </svg>
                </div>
                <span class="group-title">奇趣角色</span>
                <span class="group-count">{{ nonHumanoidModels.length }}</span>
              </div>
              <div class="model-cards-container">
                <div
                  v-for="(model, index) in nonHumanoidModels"
                  :key="model.id"
                  :data-model-id="model.id"
                  class="model-card"
                  :class="{
                    active: model.id === uiState.currentModelId,
                    selected: model.id === uiState.selectedModelId,
                  }"
                  :style="{ '--delay': index * 0.1 + 's' }"
                  @click.prevent.stop="selectModelCard(model.id)"
                  @touchstart.prevent.stop
                  @touchend.prevent.stop="selectModelCard(model.id)"
                  @mousedown.prevent.stop
                  @mouseup.prevent.stop
                >
                  <div class="model-image-container">
                    <div class="image-wrapper">
                      <img :src="model.imagePath" :alt="model.name" class="model-image" @error="onImageError" />
                      <div class="image-overlay"></div>
                    </div>
                    <div v-if="model.id === uiState.selectedModelId" class="selected-badge">
                      <div class="badge-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                        </svg>
                      </div>
                    </div>
                    <div v-if="model.id === uiState.currentModelId" class="current-badge">
                      <div class="current-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="12" cy="12" r="10" />
                          <path d="M12 6v6l4 2" stroke="white" stroke-width="2" fill="none" />
                        </svg>
                      </div>
                    </div>
                    <div class="hover-overlay">
                      <div class="play-icon">
                        <svg viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="5,3 19,12 5,21"></polygon>
                        </svg>
                      </div>
                    </div>
                  </div>
                  <div class="model-info">
                    <div class="model-name">{{ model.name }}</div>
                    <div class="model-description">{{ model.describe }}</div>
                    <div class="model-status">
                      <div class="status-dot" :class="{ active: model.id === uiState.currentModelId, selected: model.id === uiState.selectedModelId }"></div>
                      <span class="status-text">{{ model.id === uiState.currentModelId ? '当前使用' : model.id === uiState.selectedModelId ? '已选择' : '点击选择' }}</span>
                    </div>
                  </div>
                  <div class="card-decoration"><div class="decoration-line"></div></div>
                </div>
              </div>
            </div>
          </div>

          <!-- 底部操作区 -->
          <div class="model-selector-footer">
            <div class="footer-info">
              <span class="model-count">{{ availableModels.length }} 个可用角色</span>
            </div>
            <div class="footer-buttons">
              <button
                class="upload-local-btn"
                @click="triggerLocalModelUpload"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="17,8 12,3 7,8"></polyline>
                  <line x1="12" y1="3" x2="12" y2="15"></line>
                </svg>
                <span>本地模型</span>
              </button>
              <button
                class="confirm-btn"
                :disabled="uiState.selectedModelId === uiState.currentModelId"
                @click.prevent.stop="confirmModelSelection"
                @touchstart.prevent.stop
                @touchend.prevent.stop="confirmModelSelection"
                @mousedown.prevent.stop
                @mouseup.prevent.stop
              >
                <span>{{ uiState.selectedModelId === uiState.currentModelId ? '已是当前模型' : '确认选择' }}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9,18 15,12 9,6"></polyline>
                </svg>
              </button>
            </div>
          </div>
</div>
      </div>
    </Transition>

    <!-- 隐藏的文件输入框 (放在外层避免被 @click.prevent.stop 影响) -->
    <input
      ref="fileInputRef"
      type="file"
      accept=".glb,.fbx"
      style="display: none"
      @change="handleLocalModelSelect"
    />

    <!-- Toast 提示 -->
    <Transition name="toast">
      <div v-if="uiState.showToast" class="toast">
        {{ uiState.toastMessage }}
      </div>
    </Transition>

    <AudioPanel v-if="uiState.showAudioPanel" />

    <!-- Debug面板 -->
    <DebugPanel
      v-if="showDebugViewer || isOpenidWhitelisted"
      :debug-manager="debugManager"
      :npc-manager="npcManager"
      :scene-manager="sceneManager"
      :camera-sensitivity="cameraSensitivity"
      @config-change="onDebugConfigChange"
      @log-debug-info="onLogDebugInfo"
      @log-rebase-info="onLogRebaseInfo"
      @reset-physics="onResetPhysics"
    />
    <!-- 交互对话框 -->
    <InteractionDialog ref="interactionRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch, nextTick } from 'vue';
import VirtualJoystick from '../../components/VirtualJoystick.vue';
import DebugPanel from '../../components/DebugPanel.vue';
import InteractionDialog from '../../components/InteractionDialog.vue';
import AudioPanel from '../../components/AudioPanel.vue';
import {
  ViewerSDK,
  LocalModelConfig,
  CharacterModelInfo,
  DialogType,
  CLIFF_DETECTION_CONFIG,
  lightModule,
  audioModule,
  getPlatformAdapter,
} from '@tencent/viewer-sdk';
import type { EngineContext } from '@tencent/viewer-sdk';
import { provideEngineContext } from '../../composables/useEngineContext';
import { isWeixin } from '../../utils';
import { getShowDebugViewer, checkOpenidWhitelist } from '../../utils/util';

// 带类型的角色模型信息（扩展 CharacterModelInfo）
type CharacterType = 'humanoid' | 'non-humanoid' | 'dynamic';
interface TypedCharacterModelInfo extends CharacterModelInfo {
  type?: CharacterType;
}

// DOM 引用
const containerRef = ref<HTMLDivElement>();
const virtualJoystickRef = ref<InstanceType<typeof VirtualJoystick>>();
const interactionRef = ref<DialogType>();
const fileInputRef = ref<HTMLInputElement>();
const modelSelectorContentRef = ref<HTMLDivElement>(); // 模型选择器内容区域ref
// viewerSDK 实例
const viewerSDK = new ViewerSDK();

// EngineContext 注入：viewerSDK.init() 是异步的，ctx 在 onMounted 末尾才有值；
// 这里在 setup 顶层先 provide 一个 Ref<undefined>，子组件（DebugPanel 内的
// useHdriParams / useSkyParams / useCloudParams）通过 useEngineContext / useEngineContextGetter
// inject 同一个 Ref 引用，ctx 就绪后所有消费者自动响应。
// 对齐 thirdroom 的 useMainThreadContext 写法（src/ui/hooks/useMainThread.ts）。
const engineCtxRef = ref<EngineContext | undefined>(undefined);
provideEngineContext(engineCtxRef);

// 本地 UI 状态（用于模型选择器等本地功能）
const localUIState = ref({
  showModelSelector: false,
  selectedModelId: LocalModelConfig.default,
  isCharacterLoading: false, // 角色加载中状态，防止重复切换
});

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
  showAudioPanel: boolean;
}>({
  isOrbitControlActive: false,
  isOrbitControlManuallyActivated: false,
  isFullscreen: false,
  showToast: false,
  toastMessage: '',
  currentModelId: LocalModelConfig.default,
  selectedModelId: LocalModelConfig.default,
  isJumping: false,
  isSceneReady: false,
  showAudioPanel: false,
});

// 从 viewerSDK 获取的响应式状态
const uiState = computed(() => ({
  ...pluginUIState.value,
  showModelSelector: localUIState.value.showModelSelector,
  selectedModelId: localUIState.value.selectedModelId,
  isCharacterLoading: localUIState.value.isCharacterLoading,
}));

// 计算属性：是否可以切换角色（场景就绪且角色未在加载中）
const canSwitchCharacter = computed(() => pluginUIState.value.isSceneReady && !localUIState.value.isCharacterLoading);

// 摄像机灵敏度（用于 DebugPanel）
const pluginCameraSensitivity = ref(0.003);
const cameraSensitivity = computed(() => pluginCameraSensitivity.value);

// 标记 viewerSDK 是否已初始化（用于触发 computed 重新计算）
const isPluginInitialized = ref(false);

// 是否展示调试 UI（默认隐藏，仅当 URL 包含 showDebugViewer=true 时展示）
const showDebugViewer = ref(getShowDebugViewer());

// OpenID 是否命中「二次分享」白名单（与 showDebugViewer 解耦的独立信号源，
// 模板 v-if 用「showDebugViewer || isOpenidWhitelisted」做或运算放行渲染）
const isOpenidWhitelisted = ref(false);

// 获取 Debug 管理器（用于 DebugPanel）
const debugManager = computed(() => {
  // 依赖 isPluginInitialized 来触发重新计算
  if (!isPluginInitialized.value) return undefined;
  return viewerSDK?.getDebugManager();
});

// 获取 NPC 管理器（用于 DebugPanel）
const npcManager = computed(() => {
  // 依赖 isPluginInitialized 来触发重新计算
  if (!isPluginInitialized.value) return undefined;
  return viewerSDK?.getNPCManager();
});

// 获取 Scene 管理器（用于 DebugPanel）
const sceneManager = computed(() => {
  // 依赖 isPluginInitialized 来触发重新计算
  if (!isPluginInitialized.value) return undefined;
  return viewerSDK?.getSceneManager();
});

// 获取正确的资源路径
function getAssetPath(path: string): string {
  if (import.meta.env.DEV) {
    return path.startsWith('/') ? path : `/${path}`;
  }
  return path.startsWith('/') ? `.${path}` : path;
}

// 可用的模型列表
const availableModels = ref<TypedCharacterModelInfo[]>(
  LocalModelConfig.models.map((model) => ({
    ...model,
    imagePath: getAssetPath(model.imagePath),
  })),
);

// 人形角色列表
const humanoidModels = computed(() =>
  availableModels.value.filter((model) => model.type === 'humanoid' || (!model.type && LocalModelConfig.humanoidModels.some((h) => h.id === model.id))),
);

// 非人形角色列表
const nonHumanoidModels = computed(() =>
  availableModels.value.filter((model) => model.type === 'non-humanoid' || (!model.type && LocalModelConfig.nonHumanoidModels.some((n) => n.id === model.id))),
);

// 动态角色列表（用户上传或URL传入的）
const dynamicModels = computed(() =>
  availableModels.value.filter((model) => model.type === 'dynamic' || model.id.startsWith('dynamic_') || model.id.startsWith('local_')),
);

// 添加动态角色到模型列表
function addDynamicCharacterToModelList(characterInfo: CharacterModelInfo) {
  // 检查是否是预设角色（来自 LocalModelConfig.models）
  const isPresetCharacter = LocalModelConfig.models.some((model) => model.id === characterInfo.id);

  if (isPresetCharacter) {
    // 预设角色：不需要添加到列表，只需更新选中状态
    console.log(`🎭 使用预设角色: ${characterInfo.name} (ID: ${characterInfo.id})`);
    localUIState.value.selectedModelId = characterInfo.id;
    return;
  }

  // 动态角色：使用 dynamic_ 前缀
  const modelId = `dynamic_${characterInfo.name}`;

  const existingModel = availableModels.value.find((model) => model.id === modelId);
  if (existingModel) {
    console.log(`🔄 动态模型已存在: ${characterInfo.name}`);
    localUIState.value.selectedModelId = modelId;
    return;
  }

  const newModel: TypedCharacterModelInfo = {
    id: modelId,
    name: characterInfo.name,
    describe: characterInfo.describe || '动态加载的角色模型',
    modelFilePath: characterInfo.modelFilePath,
    imagePath: characterInfo.imagePath ||
      'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgdmlld0JveD0iMCAwIDEwMCAxMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiBmaWxsPSIjNDQ0Ii8+CjxjaXJjbGUgY3g9IjUwIiBjeT0iMzAiIHI9IjEyIiBmaWxsPSIjNjY2Ii8+CjxlbGxpcHNlIGN4PSI1MCIgY3k9IjUwIiByeD0iOCIgcnk9IjE1IiBmaWxsPSIjNjY2Ii8+CjxlbGxpcHNlIGN4PSI0MiIgY3k9IjQ1IiByeD0iMyIgcnk9IjEwIiBmaWxsPSIjNjY2Ii8+CjxlbGxpcHNlIGN4PSI1OCIgY3k9IjQ1IiByeD0iMyIgcnk9IjEwIiBmaWxsPSIjNjY2Ii8+CjxlbGxpcHNlIGN4PSI0NSIgY3k9IjcwIiByeD0iNCIgcnk9IjE1IiBmaWxsPSIjNjY2Ii8+CjxlbGxpcHNlIGN4PSI1NSIgY3k9IjcwIiByeD0iNCIgcnk9IjE1IiBmaWxsPSIjNjY2Ii8+Cjx0ZXh0IHg9IjUwIiB5PSI5NSIgZm9udC1mYW1pbHk9IkFyaWFsIiBmb250LXNpemU9IjgiIGZpbGw9IiM5OTkiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkR5bmFtaWM8L3RleHQ+Cjwvc3ZnPg==',
    transform: characterInfo.transform,
    anim: characterInfo.anim,
    type: 'dynamic',
  };

  availableModels.value.unshift(newModel);
  localUIState.value.selectedModelId = modelId;

  console.log(`✅ 动态角色已添加到模型列表: ${characterInfo.name} (${modelId})`);
}

onMounted(async () => {
  if (!containerRef.value) return;

  // OpenID 白名单校验：与 metaverse/debug-panel.ts 对齐——
  // 即使 URL 没有 showDebugViewer=true，命中白名单的用户也直接放行 DebugPanel 渲染，
  // 让授权用户看到「允许二次分享」开关。fire-and-forget，不阻塞首屏 / 引擎初始化。
  // 使用独立的 isOpenidWhitelisted 信号源（不污染 showDebugViewer 的语义），
  // 模板侧通过 v-if="showDebugViewer || isOpenidWhitelisted" 做或运算。
  void checkOpenidWhitelist().then((hit) => {
    if (hit) {
      isOpenidWhitelisted.value = true;
      console.log('[SceneViewer] OpenID 命中白名单，放行 DebugPanel 渲染');
    }
  });

  // 微信浏览器/小程序 webview 环境：动态加载 jweixin.js（默认 CDN：腾讯云 COS）。
  // 加载后 window.wx 可用，useZoneInteraction 中 wx.miniProgram.postMessage / navigateTo 才能正常工作。
  // 与原 3d-gaussian-splatting-viewer Metaverse.vue 行为对齐。
  if (isWeixin()) {
    getPlatformAdapter().wechat.initWxSdk('./jweixin.js');
  }

  // 使用 viewerSDK 静态方法解析 URL 参数
  const urlParams = viewerSDK.parseURLParams('#/viewer2');
  console.log('URL 参数:', urlParams);

  // 从 URL 参数构建角色信息
  const characterInfo = viewerSDK.buildCharacterInfoFromURLParams(urlParams);
  console.log('角色信息:', characterInfo);

  // 初始化 viewerSDK
  await viewerSDK.init({
    container: containerRef.value,
    sceneUrl: urlParams.sceneUrl,
    characterInfo,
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
    extraModules: [lightModule, audioModule],
    hideDebugViewer: !showDebugViewer.value,
  });

  // 监听 viewerSDK 状态变化，同步到 Vue 响应式系统
  viewerSDK.onUIStateChange((newState) => {
    Object.assign(pluginUIState.value, newState);
  });

  viewerSDK.onCameraSensitivityChange((newValue) => {
    pluginCameraSensitivity.value = newValue;
  });

  // 初始化状态同步
  Object.assign(pluginUIState.value, viewerSDK.uiState);
  pluginCameraSensitivity.value = viewerSDK.cameraSensitivity;

  // 标记插件已初始化，触发相关 computed 重新计算
  isPluginInitialized.value = true;

  // 注入 EngineContext：viewerSDK.init() 完成后 sceneManager.ctx 才存在，
  // 此时把 ctx 写入 provide 的 Ref，DebugPanel 子树内 useEngineContext / useEngineContextGetter
  // 立即拿到最新值。
  engineCtxRef.value = viewerSDK.getSceneManager()?.ctx;

  // 设置外部组件回调（用于 VirtualJoystick）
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

// 监听场景就绪状态，在场景就绪时处理动态角色
watch(
  () => pluginUIState.value.isSceneReady,
  (isReady) => {
    if (isReady) {
      // 如果有动态角色信息，添加到可用模型列表中
      const dynamicCharacterInfo = viewerSDK.getCharacterInfo();
      if (dynamicCharacterInfo) {
        addDynamicCharacterToModelList(dynamicCharacterInfo);
      }
      console.log('🎭 场景就绪，当前模型ID:', viewerSDK.uiState.currentModelId);
    }
  },
);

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

function toggleAudioPanel() {
  pluginUIState.value.showAudioPanel = !pluginUIState.value.showAudioPanel;
}

// ==================== 模型选择器相关方法 ====================

function toggleModelSelector() {
  // 场景未就绪或角色加载中时不允许打开模型选择器
  if (!canSwitchCharacter.value) {
    const message = !pluginUIState.value.isSceneReady ? '场景加载中，请稍候...' : '角色加载中，请稍候...';
    console.log(`⏳ ${message}`);
    viewerSDK?.showToast(message);
    return;
  }

  localUIState.value.showModelSelector = !localUIState.value.showModelSelector;
  if (localUIState.value.showModelSelector) {
    localUIState.value.selectedModelId = viewerSDK?.uiState.currentModelId || LocalModelConfig.default;
    // 滚动到当前选中的角色位置
    scrollToCurrentModel();
  }
}

// 滚动到当前选中的角色位置
function scrollToCurrentModel() {
  const currentModelId = viewerSDK?.uiState.currentModelId || LocalModelConfig.default;
  // 使用 nextTick 确保 DOM 已更新
  nextTick(() => {
    if (!modelSelectorContentRef.value) return;
    const targetCard = modelSelectorContentRef.value.querySelector(`[data-model-id="${currentModelId}"]`);
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

function closeModelSelector() {
  localUIState.value.showModelSelector = false;
}

function selectModelCard(modelId: string) {
  localUIState.value.selectedModelId = modelId;
  console.log(`选择了模型: ${modelId}`);
}

async function confirmModelSelection() {
  const { selectedModelId } = localUIState.value;
  const currentModelId = viewerSDK?.uiState.currentModelId;

  if (selectedModelId === currentModelId) {
    closeModelSelector();
    return;
  }

  const selectedModel = availableModels.value.find((model) => model.id === selectedModelId);
  if (!selectedModel) {
    viewerSDK?.showToast('模型不存在');
    return;
  }

  // 立即关闭选择卡片，防止用户多次点击
  closeModelSelector();

  // 设置角色加载中状态
  localUIState.value.isCharacterLoading = true;

  try {
    viewerSDK?.showToast(`正在加载 ${selectedModel.name}...`);
    await viewerSDK?.switchCharacterModel(selectedModelId);
    viewerSDK?.showToast(`${selectedModel.name} 加载成功`);
  } catch (error) {
    console.error('模型切换失败:', error);
    viewerSDK?.showToast(`${selectedModel.name} 加载失败`);
  } finally {
    // 无论成功还是失败，都重置加载状态
    localUIState.value.isCharacterLoading = false;
  }
}

// 图片加载错误处理
function onImageError(event: Event) {
  const img = event.target as HTMLImageElement;
  console.warn('模型预览图片加载失败:', img.src);
  img.src =
    'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgdmlld0JveD0iMCAwIDEwMCAxMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiBmaWxsPSIjMzMzIi8+CjxwYXRoIGQ9Ik01MCAyMEM1OC4yODQzIDIwIDY1IDI2LjcxNTcgNjUgMzVDNjUgNDMuMjg0MyA1OC4yODQzIDUwIDUwIDUwQzQxLjcxNTcgNTAgMzUgNDMuMjg0MyAzNSAzNUMzNSAyNi43MTU3IDQxLjcxNTcgMjAgNTAgMjBaIiBmaWxsPSIjNjY2Ii8+CjxwYXRoIGQ9Ik04MCA4MFY3NUM4MCA2Ni43MTU3IDczLjI4NDMgNjAgNjUgNjBIMzVDMjYuNzE1NyA2MCAyMCA2Ni43MTU3IDIwIDc1VjgwIiBzdHJva2U9IiM2NjYiIHN0cm9rZS13aWR0aD0iMyIvPgo8L3N2Zz4K';
}

// ==================== 本地模型处理方法 ====================

// 触发文件选择
function triggerLocalModelUpload() {
  console.log('🔄 触发本地模型上传, fileInputRef:', fileInputRef.value);
  if (fileInputRef.value) {
    fileInputRef.value.click();
  } else {
    console.error('❌ fileInputRef 未找到');
  }
}

// 处理本地模型文件选择
async function handleLocalModelSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  if (!file) return;

  // 检查文件类型
  const validExtensions = ['.glb', '.fbx'];
  const ext = file.name.toLowerCase().slice(file.name.lastIndexOf('.'));
  if (!validExtensions.includes(ext)) {
    viewerSDK?.showToast('只支持 .glb 和 .fbx 格式的模型文件');
    return;
  }

  // 检查文件大小 (100MB 限制)
  const maxSize = 100 * 1024 * 1024; // 100MB
  if (file.size > maxSize) {
    viewerSDK?.showToast('模型文件大小不能超过 100MB');
    return;
  }

  try {
    // 创建 Blob URL
    const blobUrl = URL.createObjectURL(file);

    // 生成唯一 ID
    const modelName = file.name.replace(/\.[^/.]+$/, ''); // 去掉扩展名
    const modelId = `local_${Date.now()}_${modelName}`;

    // 获取文件扩展名
    const fileType = ext.replace('.', '') as 'glb' | 'fbx';

    // 创建模型配置
    const localModelConfig: TypedCharacterModelInfo = {
      id: modelId,
      name: modelName,
      describe: '本地上传的模型',
      modelFilePath: blobUrl,
      fileType, // 保存文件类型用于 Blob URL 加载
      imagePath: generateLocalModelIcon(),
      type: 'dynamic',
      transform: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
      },
      anim: {
        isBuiltIn: true, // 使用内置动画
        animations: {
          Idle: 'Idle',
          Walking: 'Walk',
          Running: 'Run',
          Falling: 'Idle',
          Jumping: 'Idle',
        },
      },
    };

    // 添加到模型列表 (UI显示)
    availableModels.value.unshift(localModelConfig);

    // 添加到 SDK 的动态模型配置 (实际加载使用)
    viewerSDK?.getCharacterManager()?.addDynamicModelConfig(localModelConfig);

    // 选中这个模型
    localUIState.value.selectedModelId = modelId;

    // 自动应用本地模型
    viewerSDK?.showToast(`正在加载 "${modelName}"...`);
    console.log(`✅ 本地模型已添加: ${modelId}`, localModelConfig);

    try {
      await viewerSDK?.switchCharacterModel(modelId);
      viewerSDK?.showToast(`本地模型 "${modelName}" 加载成功`);
      closeModelSelector();
    } catch (switchError) {
      console.error('本地模型切换失败:', switchError);
      viewerSDK?.showToast(`模型 "${modelName}" 加载失败`);
    }
  } catch (error) {
    console.error('本地模型加载失败:', error);
    viewerSDK?.showToast('模型加载失败，请检查文件格式');
  }

  // 清空 input，允许重复选择同一文件
  input.value = '';
}

// 生成本地模型的默认图标 (SVG)
function generateLocalModelIcon(): string {
  return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgdmlld0JveD0iMCAwIDEwMCAxMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiBmaWxsPSIjMmE1Mjk4Ii8+CjxwYXRoIGQ9Ik01MCAyMEw3NSA0MEw3NSA2MEw1MCA4MEwyNSA2MEwyNSA0MFoiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIyIiBmaWxsPSJub25lIi8+Cjx0ZXh0IHg9IjUwIiB5PSI5NSIgZm9udC1mYW1pbHk9IkFyaWFsIiBmb250LXNpemU9IjgiIGZpbGw9IiNmZmYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkxvY2FsPC90ZXh0Pgo8L3N2Zz4=';
}

// ==================== Debug 事件处理方法 ====================

function onDebugConfigChange(config: any) {
  viewerSDK?.updateDebugConfig(config);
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

/* Toast 动画 */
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

/* 跳跃按钮容器 - 与摇杆中心水平对齐 */
.jump-button-container {
  position: fixed;
  /*
   * 桌面端计算：
   * 摇杆中心距离边缘 = 30px(边距) + 80px(摇杆半径) = 110px
   * 跳跃按钮半径 = 40px
   * 跳跃按钮 right = 110 - 40 = 70px
   * 跳跃按钮 bottom = 110 - 40 = 70px
   */
  right: 70px;
  bottom: 70px;
  width: 80px;
  height: 80px;
  z-index: 1002;
}

/* 环绕按钮组 */
.floating-button-group {
  position: fixed;
  right: 20px;
  bottom: 0;
  width: 200px;
  height: 200px;
  z-index: 1002;
}

/* 中心跳跃按钮 */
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

/* 特殊样式：圈形按钮 */
.orbit-button {
  background: rgba(138, 43, 226, 0.8);
  border-color: rgba(168, 73, 256, 0.6);
  box-shadow: 0 3px 8px rgba(138, 43, 226, 0.3);
}

.orbit-button:hover {
  background: rgba(158, 63, 246, 0.9);
  border-color: rgba(188, 93, 276, 0.8);
  box-shadow: 0 4px 12px rgba(138, 43, 226, 0.4);
}

.orbit-button:active {
  background: rgba(118, 23, 206, 0.95);
  border-color: rgba(148, 53, 236, 0.9);
  box-shadow: 0 2px 6px rgba(138, 43, 226, 0.5);
}

/* 特殊样式：模型选择按钮 */
.model-selector-button {
  background: rgba(100, 50, 200, 0.8);
  border-color: rgba(130, 80, 230, 0.6);
  box-shadow: 0 3px 8px rgba(100, 50, 200, 0.3);
}

.model-selector-button:hover {
  background: rgba(120, 70, 220, 0.9);
  border-color: rgba(150, 100, 250, 0.8);
  box-shadow: 0 4px 12px rgba(100, 50, 200, 0.4);
}

.model-selector-button:active {
  background: rgba(80, 30, 180, 0.95);
  border-color: rgba(110, 60, 210, 0.9);
  box-shadow: 0 2px 6px rgba(100, 50, 200, 0.5);
}

/* 模型选择按钮禁用状态（场景加载中） */
.model-selector-button.disabled {
  background: rgba(80, 80, 80, 0.5);
  border-color: rgba(100, 100, 100, 0.3);
  box-shadow: none;
  cursor: not-allowed;
  opacity: 0.5;
  pointer-events: none;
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

/* 竖向按钮通用样式 */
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

/* 特殊样式：环绕按钮 */
.vertical-button.orbit-button {
  background: rgba(138, 43, 226, 0.8);
  border-color: rgba(168, 73, 256, 0.6);
}

.vertical-button.orbit-button:hover {
  background: rgba(158, 63, 246, 0.9);
  border-color: rgba(188, 93, 276, 0.8);
}

/* 特殊样式：模型选择按钮 */
.vertical-button.model-selector-button {
  background: rgba(100, 50, 200, 0.8);
  border-color: rgba(130, 80, 230, 0.6);
}

.vertical-button.model-selector-button:hover {
  background: rgba(120, 70, 220, 0.9);
  border-color: rgba(150, 100, 250, 0.8);
}

/* 特殊样式：音频面板按钮 */
.vertical-button.audio-panel-toggle-button {
  background: rgba(112, 64, 214, 0.78);
  border-color: rgba(170, 136, 255, 0.65);
}

.vertical-button.audio-panel-toggle-button:hover {
  background: rgba(128, 82, 232, 0.9);
  border-color: rgba(194, 170, 255, 0.85);
}

.vertical-button.audio-panel-toggle-button.active {
  background: rgba(145, 94, 245, 0.95);
  border-color: rgba(221, 205, 255, 0.95);
  box-shadow: 0 0 14px rgba(167, 119, 255, 0.65);
}

/* 移动端适配 */
@media (max-width: 768px) {
  .jump-button-container {
    /*
     * 移动端计算：
     * 摇杆中心距离边缘 = 30px(边距) + 70px(摇杆半径) = 100px
     * 跳跃按钮半径 = 35px
     * 跳跃按钮 right = 100 - 35 = 65px
     * 跳跃按钮 bottom = 100 - 35 = 65px
     */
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

  .floating-button-group {
    right: 5px;
    bottom: 0;
    width: 170px;
    height: 170px;
  }
}

/* 移动端横屏适配 */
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

  .floating-button-group {
    right: 5px;
    bottom: 0;
    width: 140px;
    height: 140px;
  }

  /* 模型选择器横屏优化 */
  .model-selector-card {
    width: 95%;
    max-width: 600px;
    max-height: 85vh;
    margin: 0 10px;
    display: flex;
    flex-direction: column;
  }

  .model-selector-header {
    flex-shrink: 0;
  }

  .header-content {
    gap: 4px;
  }

  .header-icon {
    width: 20px;
    height: 20px;
    border-radius: 4px;
  }

  .header-icon svg {
    width: 10px;
    height: 10px;
  }

  .header-text h3 {
    font-size: 10px;
    margin: 0;
  }

  .header-text p {
    font-size: 8px;
    margin: 0;
    display: none; /* 横屏时隐藏描述文字 */
  }

  .close-btn {
    width: 20px;
    height: 20px;
    border-radius: 6px;
  }

  .close-btn svg {
    width: 8px;
    height: 8px;
  }

  .model-selector-content {
    padding: 6px 16px;
    max-height: 30vh;
    flex: 1;
    overflow-y: auto;
  }

  .model-cards-container {
    gap: 6px;
  }

  .model-card {
    max-width: 100%;
    height: 60px;
    animation-delay: calc(var(--delay) * 0.2);
  }

  .model-image-container {
    width: 45px;
    height: 60px;
  }

  .model-info {
    padding: 6px 10px;
  }

  .model-name {
    font-size: 10px;
    margin-bottom: 2px;
  }

  .model-description {
    font-size: 8px;
    margin-bottom: 4px;
  }

  .status-text {
    font-size: 7px;
  }

  .status-dot {
    width: 3px;
    height: 3px;
  }

  .model-selector-footer {
    padding: 8px 16px;
    flex-direction: row;
    gap: 8px;
    align-items: center;
    flex-shrink: 0;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    background: linear-gradient(90deg, rgba(255, 255, 255, 0.02), rgba(255, 255, 255, 0.05));
  }

  .confirm-btn {
    padding: 6px 10px;
    font-size: 10px;
    border-radius: 8px;
  }

  .confirm-btn svg {
    width: 8px;
    height: 8px;
  }

  .upload-local-btn {
    padding: 6px 8px;
    font-size: 10px;
    border-radius: 8px;
  }

  .upload-local-btn svg {
    width: 10px;
    height: 10px;
  }

  .footer-buttons {
    gap: 6px;
  }

  .model-count {
    font-size: 9px;
  }

  /* 选中和当前使用徽章调整 */
  .selected-badge,
  .current-badge {
    top: 3px;
  }

  .selected-badge {
    right: 3px;
  }

  .current-badge {
    left: 3px;
  }

  .badge-icon,
  .current-icon {
    width: 14px;
    height: 14px;
  }

  .badge-icon svg,
  .current-icon svg {
    width: 6px;
    height: 6px;
  }
}

.center-button {
  width: 70px;
  height: 70px;
}

.center-button svg {
  width: 28px;
  height: 28px;
}

.satellite-button {
  width: 40px;
  height: 40px;
  transform: translate(-50%, -50%) rotate(var(--angle)) translateY(-75px) rotate(calc(-1 * var(--angle)));
}

.satellite-button svg {
  width: 16px;
  height: 16px;
}

.satellite-button:hover {
  transform: translate(-50%, -50%) rotate(var(--angle)) translateY(-75px) rotate(calc(-1 * var(--angle))) scale(1.1);
}

.satellite-button:active {
  transform: translate(-50%, -50%) rotate(var(--angle)) translateY(-75px) rotate(calc(-1 * var(--angle))) scale(0.95);
}

.toast {
  font-size: 13px;
  padding: 10px 20px;
  max-width: calc(100vw - 20px);
  white-space: normal;
  text-align: center;
  line-height: 1.4;
}

.model-selector-card {
  width: 90%;
  max-width: 320px;
  max-height: 85vh;
  margin: 0 10px;
}

.header-content {
  gap: 8px;
}

.header-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
}

.header-icon svg {
  width: 14px;
  height: 14px;
}

.header-text h3 {
  font-size: 14px;
}

.header-text p {
  font-size: 10px;
}

.close-btn {
  width: 28px;
  height: 28px;
}

.close-btn svg {
  width: 12px;
  height: 12px;
}

.model-selector-content {
  padding: 14px;
  max-height: 30vh;
}

.model-cards-container {
  gap: 10px;
}

.model-card {
  max-width: 100%;
  height: 80px;
  animation-delay: calc(var(--delay) * 0.5);
}

.model-image-container {
  width: 60px;
  height: 80px;
}

.model-info {
  padding: 10px 12px;
}

.model-name {
  font-size: 12px;
}

.model-description {
  font-size: 10px;
}

.status-text {
  font-size: 9px;
}

.model-selector-footer {
  padding: 14px;
  flex-direction: column;
  gap: 10px;
  align-items: stretch;
}

.confirm-btn {
  justify-content: center;
  padding: 10px 16px;
}

/* 模型选择器覆盖层 */
.model-selector-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  backdrop-filter: blur(8px);
  animation: fadeIn 0.3s ease;
  pointer-events: auto;
}

/* 模型选择器卡片 */
.model-selector-card {
  background: linear-gradient(145deg, rgba(20, 20, 30, 0.95), rgba(30, 30, 45, 0.95));
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(20px);
  box-shadow:
    0 20px 60px rgba(0, 0, 0, 0.5),
    0 0 0 1px rgba(255, 255, 255, 0.05),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
  max-width: 350px;
  width: 85%;
  max-height: 80vh;
  overflow: hidden;
  color: white;
  animation: slideUp 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  pointer-events: auto;
}

/* 头部区域 */
.model-selector-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 15px 16px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(90deg, rgba(100, 50, 200, 0.1), rgba(50, 100, 200, 0.1));
}

.header-content {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-icon {
  width: 32px;
  height: 32px;
  background: linear-gradient(135deg, rgba(100, 50, 200, 0.8), rgba(50, 100, 200, 0.8));
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 24px rgba(100, 50, 200, 0.3);
}

.header-icon svg {
  width: 16px;
  height: 16px;
  color: white;
}

.header-text h3 {
  margin: 0 0 2px 0;
  font-size: 16px;
  font-weight: 700;
  background: linear-gradient(135deg, #ffffff, #e0e0e0);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.header-text p {
  margin: 0;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
  font-weight: 400;
}

.close-btn {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: rgba(255, 255, 255, 0.9);
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.3s ease;
  backdrop-filter: blur(10px);
  font-size: 24px;
  font-weight: 300;
  line-height: 1;
  padding: 0;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.3);
  transform: scale(1.05);
  color: #fff;
}

/* 内容区域 */
.model-selector-content {
  padding: 16px;
  max-height: 35vh;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.3) transparent;
}

.model-selector-content::-webkit-scrollbar {
  width: 6px;
}

.model-selector-content::-webkit-scrollbar-track {
  background: transparent;
}

.model-selector-content::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.3);
  border-radius: 3px;
}

/* 模型分组 */
.model-group {
  margin-bottom: 20px;
}

.model-group:last-child {
  margin-bottom: 0;
}

.group-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  margin-bottom: 12px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.08), transparent);
  border-radius: 8px;
  border-left: 3px solid rgba(100, 150, 255, 0.6);
}

.group-icon {
  width: 20px;
  height: 20px;
  color: rgba(100, 150, 255, 0.8);
}

.group-icon svg {
  width: 100%;
  height: 100%;
}

.group-title {
  font-size: 14px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
  letter-spacing: 0.5px;
}

.group-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);
  background: rgba(255, 255, 255, 0.1);
  padding: 2px 8px;
  border-radius: 10px;
  margin-left: auto;
}

/* 模型卡片容器 */
.model-cards-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
}

/* 单个模型卡片 */
.model-card {
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.05), rgba(255, 255, 255, 0.02));
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  padding: 0;
  cursor: pointer;
  transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  overflow: hidden;
  backdrop-filter: blur(10px);
  animation: cardSlideIn 0.6s ease var(--delay) both;
  width: 100%;
  max-width: 280px;
  display: flex;
  flex-direction: row;
  height: 100px;
  pointer-events: auto;
}

.model-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(135deg, rgba(100, 50, 200, 0.1), rgba(50, 100, 200, 0.1));
  opacity: 0;
  transition: opacity 0.3s ease;
  z-index: 1;
}

.model-card:hover::before {
  opacity: 1;
}

.model-card:hover {
  transform: translateY(-8px) scale(1.02);
  border-color: rgba(100, 50, 200, 0.4);
  box-shadow:
    0 20px 40px rgba(0, 0, 0, 0.3),
    0 0 0 1px rgba(100, 50, 200, 0.2),
    0 0 60px rgba(100, 50, 200, 0.1);
}

.model-card.active {
  background: linear-gradient(145deg, rgba(100, 50, 200, 0.15), rgba(50, 100, 200, 0.15));
  border-color: rgba(100, 50, 200, 0.6);
  box-shadow:
    0 12px 32px rgba(100, 50, 200, 0.3),
    0 0 0 1px rgba(100, 50, 200, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
}

.model-card.active:hover {
  transform: translateY(-8px) scale(1.02);
  box-shadow:
    0 20px 40px rgba(100, 50, 200, 0.4),
    0 0 0 1px rgba(100, 50, 200, 0.6),
    0 0 60px rgba(100, 50, 200, 0.2);
}

.model-card.selected {
  background: linear-gradient(145deg, rgba(50, 150, 50, 0.15), rgba(50, 200, 100, 0.15));
  border-color: rgba(50, 150, 50, 0.6);
  box-shadow:
    0 8px 24px rgba(50, 150, 50, 0.3),
    0 0 0 1px rgba(50, 150, 50, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
}

.model-card.selected:hover {
  transform: translateY(-6px) scale(1.01);
  box-shadow:
    0 16px 32px rgba(50, 150, 50, 0.4),
    0 0 0 1px rgba(50, 150, 50, 0.6),
    0 0 40px rgba(50, 150, 50, 0.2);
}

/* 模型图片容器 */
.model-image-container {
  position: relative;
  width: 80px;
  height: 100px;
  overflow: hidden;
  border-radius: 12px 0 0 12px;
  flex-shrink: 0;
}

.image-wrapper {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.model-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s ease;
}

.model-card:hover .model-image {
  transform: scale(1.1);
}

.image-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.1) 50%, rgba(0, 0, 0, 0.4) 100%);
}

/* 选中徽章 */
.selected-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 10;
}

.badge-icon {
  width: 20px;
  height: 20px;
  background: linear-gradient(135deg, rgba(50, 150, 50, 0.9), rgba(50, 200, 100, 0.9));
  border: 1px solid white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(50, 150, 50, 0.4);
  animation: badgePulse 2s infinite;
}

.badge-icon svg {
  width: 10px;
  height: 10px;
  color: white;
}

/* 当前使用徽章 */
.current-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 10;
}

.current-icon {
  width: 20px;
  height: 20px;
  background: linear-gradient(135deg, rgba(100, 50, 200, 0.9), rgba(50, 100, 200, 0.9));
  border: 1px solid white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(100, 50, 200, 0.4);
  animation: currentPulse 3s infinite;
}

.current-icon svg {
  width: 10px;
  height: 10px;
  color: white;
}

/* 悬停播放图标 */
.hover-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.3s ease;
  z-index: 5;
}

.model-card:hover .hover-overlay {
  opacity: 1;
}

.play-icon {
  width: 24px;
  height: 24px;
  background: rgba(255, 255, 255, 0.9);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  transform: scale(0.8);
  transition: transform 0.3s ease;
  color: rgba(100, 50, 200, 0.8);
}

.model-card:hover .play-icon {
  transform: scale(1);
}

.play-icon svg {
  width: 10px;
  height: 10px;
  margin-left: 1px;
}

/* 模型信息 */
.model-info {
  padding: 12px 16px;
  position: relative;
  z-index: 2;
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.model-name {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 4px;
  color: #ffffff;
  background: linear-gradient(135deg, #ffffff, #e0e0e0);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.model-description {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.7);
  line-height: 1.3;
  margin-bottom: 8px;
}

.model-status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.3);
  transition: all 0.3s ease;
}

.status-dot.active {
  background: linear-gradient(135deg, rgba(100, 50, 200, 0.8), rgba(50, 100, 200, 0.8));
  box-shadow: 0 0 8px rgba(100, 50, 200, 0.6);
  animation: dotPulse 2s infinite;
}

.status-dot.selected {
  background: linear-gradient(135deg, rgba(50, 150, 50, 0.8), rgba(50, 200, 100, 0.8));
  box-shadow: 0 0 8px rgba(50, 150, 50, 0.6);
  animation: dotPulse 2s infinite;
}

.status-text {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.6);
  font-weight: 500;
}

/* 卡片装饰 */
.card-decoration {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 2px;
  overflow: hidden;
}

.decoration-line {
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(100, 50, 200, 0.6), transparent);
  transform: translateX(-100%);
  transition: transform 0.6s ease;
}

.model-card:hover .decoration-line {
  transform: translateX(100%);
}

/* 底部操作区 */
.model-selector-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.02), rgba(255, 255, 255, 0.05));
}

.footer-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.model-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
  font-weight: 500;
}

.footer-buttons {
  display: flex;
  align-items: center;
  gap: 10px;
}

.upload-local-btn {
  background: linear-gradient(135deg, rgba(50, 150, 100, 0.8), rgba(30, 120, 80, 0.8));
  border: 1px solid rgba(50, 150, 100, 0.4);
  color: white;
  padding: 8px 12px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-weight: 600;
  font-size: 12px;
  transition: all 0.3s ease;
  box-shadow: 0 4px 12px rgba(50, 150, 100, 0.3);
}

.upload-local-btn:hover {
  background: linear-gradient(135deg, rgba(70, 170, 120, 0.9), rgba(50, 140, 100, 0.9));
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(50, 150, 100, 0.4);
}

.upload-local-btn svg {
  width: 14px;
  height: 14px;
}

.confirm-btn {
  background: linear-gradient(135deg, rgba(100, 50, 200, 0.8), rgba(50, 100, 200, 0.8));
  border: 1px solid rgba(100, 50, 200, 0.4);
  color: white;
  padding: 8px 16px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-weight: 600;
  font-size: 12px;
  transition: all 0.3s ease;
  box-shadow: 0 4px 12px rgba(100, 50, 200, 0.3);
}

.confirm-btn:hover {
  background: linear-gradient(135deg, rgba(120, 70, 220, 0.9), rgba(70, 120, 220, 0.9));
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(100, 50, 200, 0.4);
}

.confirm-btn svg {
  width: 12px;
  height: 12px;
}

.confirm-btn:disabled {
  background: rgba(100, 100, 100, 0.3);
  border-color: rgba(100, 100, 100, 0.2);
  color: rgba(255, 255, 255, 0.5);
  cursor: not-allowed;
  box-shadow: none;
}

.confirm-btn:disabled:hover {
  transform: none;
  box-shadow: none;
}

/* 动画定义 */
@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(40px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes cardSlideIn {
  from {
    opacity: 0;
    transform: translateY(30px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes badgePulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.1);
  }
}

@keyframes dotPulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.5;
  }
}

@keyframes currentPulse {
  0%,
  100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.1);
    opacity: 0.8;
  }
}

/* 模态框动画 */
.modal-enter-active,
.modal-leave-active {
  transition: all 0.3s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .model-selector-card,
.modal-leave-to .model-selector-card {
  transform: scale(0.9) translateY(20px);
}
</style>
