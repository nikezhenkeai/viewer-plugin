<!--
  @changelog
  | 版本   | 变更说明                                                                         |
  | v0.1.0 | 顶部菜单栏：文件下拉(新建/导入文件/导出文件) + 编辑下拉 + 项目名                   |
  | v0.2.0 | 美化：lucide 图标替换 emoji、菜单下拉精致化、毛玻璃效果、品牌 Logo SVG            |
  | v0.3.0 | 文件菜单接通 emit('action')；快捷键 Ctrl+N / Ctrl+O / Ctrl+S 支持                |
  | v0.3.1 | 文件菜单新增"加载示例"项；FileAction 增加 'load-example'                         |
  | v0.4.0 | 文件菜单新增"加载素材目录"项；FileAction 增加 'load-assets-dir'                  |
  | v0.4.1 | 隐藏"加载素材目录"菜单项（保留 FileAction 类型，便于未来恢复）                  |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <div class="top-bar">
    <!-- 左侧：Logo + 菜单 -->
    <div class="top-left">
      <div class="logo">
        <Box :size="16" :stroke-width="2" />
      </div>

      <div class="menu-item" @click.stop="toggleMenu('file')" :class="{ active: openMenu === 'file' }">
        <span>文件</span>
        <ChevronDown :size="14" class="caret" />
        <Transition name="me-dropdown">
          <div v-if="openMenu === 'file'" class="dropdown" @click.stop>
            <div class="dropdown-item" @click="onAction('new')">
              <FilePlus :size="14" />
              <span>新建</span>
              <span class="shortcut">Ctrl N</span>
            </div>
            <div class="dropdown-item" @click="onAction('load-example')">
              <Sparkles :size="14" />
              <span>加载示例</span>
              <span class="shortcut">Demo</span>
            </div>
            <div class="dropdown-divider"></div>
            <div class="dropdown-item" @click="onAction('import')">
              <Upload :size="14" />
              <span>导入文件</span>
              <span class="shortcut">Ctrl O</span>
            </div>
            <!-- 加载素材目录：暂时隐藏，待真正需要"无 dev server 静态托管"场景时再放开
            <div class="dropdown-item" @click="onAction('load-assets-dir')">
              <FolderInput :size="14" />
              <span>加载素材目录</span>
              <span class="shortcut">Assets</span>
            </div>
            -->
            <div class="dropdown-item" @click="onAction('export')">
              <Download :size="14" />
              <span>导出文件</span>
              <span class="shortcut">Ctrl S</span>
            </div>
          </div>
        </Transition>
      </div>

      <div class="menu-item" @click.stop="toggleMenu('edit')" :class="{ active: openMenu === 'edit' }">
        <span>编辑</span>
        <ChevronDown :size="14" class="caret" />
        <Transition name="me-dropdown">
          <div v-if="openMenu === 'edit'" class="dropdown" @click.stop>
            <div class="dropdown-item disabled">
              <Undo2 :size="14" />
              <span>撤销</span>
              <span class="shortcut">Ctrl Z</span>
            </div>
            <div class="dropdown-item disabled">
              <Redo2 :size="14" />
              <span>重做</span>
              <span class="shortcut">Ctrl Y</span>
            </div>
          </div>
        </Transition>
      </div>
    </div>

    <!-- 中间：项目名 -->
    <div class="top-center">
      <FolderKanban :size="14" class="center-icon" />
      <span class="hint">项目管理菜单</span>
      <span class="separator">/</span>
      <span class="project-name">{{ projectName }}</span>
      <span v-if="dirty" class="dirty-dot" title="有未保存的修改"></span>
    </div>

    <!-- 右侧：占位 -->
    <div class="top-right">
      <span class="version-tag">
        <Sparkles :size="11" />
        v0.2 demo
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import {
  Box,
  ChevronDown,
  FilePlus,
  Upload,
  Download,
  Undo2,
  Redo2,
  FolderKanban,
  Sparkles,
} from 'lucide-vue-next';

defineProps<{
  projectName: string;
  /** 是否有未保存修改（决定项目名旁是否显示橙点） */
  dirty?: boolean;
}>();

/** 文件菜单 / 快捷键统一通过 action 事件向上抛 */
type FileAction = 'new' | 'import' | 'export' | 'load-example' | 'load-assets-dir';
const emit = defineEmits<{
  (e: 'action', action: FileAction): void;
}>();

const openMenu = ref<'file' | 'edit' | null>(null);

const toggleMenu = (name: 'file' | 'edit') => {
  openMenu.value = openMenu.value === name ? null : name;
};

const onAction = (action: FileAction) => {
  emit('action', action);
  openMenu.value = null;
};

const closeMenuOnOutside = (e: MouseEvent) => {
  const target = e.target as HTMLElement;
  if (!target.closest('.menu-item')) {
    openMenu.value = null;
  }
};

/**
 * 全局快捷键监听。
 * - Ctrl/Cmd + N → 新建
 * - Ctrl/Cmd + O → 导入
 * - Ctrl/Cmd + S → 导出
 *
 * 注意：浏览器对 Ctrl+N / Ctrl+O 默认会接管（新窗口 / 打开文件），
 * 必须 preventDefault 才能拦住。这是 demo 内显式约定的行为。
 */
const onKeyDown = (e: KeyboardEvent) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === 'n') {
    e.preventDefault();
    emit('action', 'new');
  } else if (k === 'o') {
    e.preventDefault();
    emit('action', 'import');
  } else if (k === 's') {
    e.preventDefault();
    emit('action', 'export');
  }
};

onMounted(() => {
  document.addEventListener('click', closeMenuOnOutside);
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  document.removeEventListener('click', closeMenuOnOutside);
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped>
.top-bar {
  height: 48px;
  background: rgba(19, 19, 22, 0.85);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--me-border);
  display: flex;
  align-items: center;
  padding: 0 var(--me-sp-3);
  flex-shrink: 0;
  user-select: none;
  position: relative;
  z-index: 100;
}

.top-left {
  display: flex;
  align-items: center;
  gap: var(--me-sp-1);
}

.logo {
  width: 30px;
  height: 30px;
  background: linear-gradient(135deg, #6366f1 0%, #a855f7 100%);
  color: #fff;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: var(--me-sp-3);
  box-shadow: 0 2px 8px rgba(99, 102, 241, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.15);
}

.menu-item {
  position: relative;
  padding: 6px 12px;
  cursor: pointer;
  border-radius: var(--me-radius);
  display: flex;
  align-items: center;
  gap: var(--me-sp-1);
  color: var(--me-text-2);
  font-size: var(--me-fs-md);
  transition: all var(--me-trans-fast);
}

.menu-item:hover,
.menu-item.active {
  background: var(--me-bg-hover);
  color: var(--me-text-1);
}

.caret {
  opacity: 0.55;
  margin-left: 1px;
  transition: transform var(--me-trans-fast);
}

.menu-item.active .caret {
  transform: rotate(180deg);
}

.dropdown {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  min-width: 220px;
  background: rgba(31, 31, 37, 0.96);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--me-border-strong);
  border-radius: var(--me-radius-md);
  box-shadow: var(--me-shadow-lg);
  padding: 4px;
  z-index: 1000;
  overflow: hidden;
}

.dropdown-item {
  padding: 8px 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: var(--me-sp-2);
  color: var(--me-text-2);
  font-size: var(--me-fs-md);
  border-radius: var(--me-radius-sm);
  transition: background var(--me-trans-fast);
}

.dropdown-item :deep(svg) {
  color: var(--me-text-3);
}

.dropdown-item:hover {
  background: var(--me-bg-hover);
  color: var(--me-text-1);
}

.dropdown-item:hover :deep(svg) {
  color: var(--me-primary-hover);
}

.dropdown-item.disabled {
  color: var(--me-text-5);
  cursor: not-allowed;
}

.dropdown-item.disabled :deep(svg) {
  color: var(--me-text-5);
  opacity: 0.5;
}

.dropdown-item.disabled:hover {
  background: transparent;
  color: var(--me-text-5);
}

.dropdown-item.disabled:hover :deep(svg) {
  color: var(--me-text-5);
}

.dropdown-item span:first-of-type {
  flex: 1;
}

.shortcut {
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-xs);
  color: var(--me-text-5);
  letter-spacing: 0.3px;
}

.dropdown-divider {
  height: 1px;
  background: var(--me-border);
  margin: 4px 0;
}

.top-center {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--me-sp-2);
  font-size: var(--me-fs-md);
}

.center-icon {
  color: var(--me-text-4);
}

.hint {
  color: var(--me-text-3);
}

.separator {
  color: var(--me-text-5);
  margin: 0 2px;
}

.project-name {
  color: var(--me-text-1);
  font-weight: var(--me-fw-medium);
}

.dirty-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--me-warning);
  box-shadow: 0 0 6px var(--me-warning);
  margin-left: 6px;
  flex-shrink: 0;
  animation: dirty-pulse 1.6s ease-in-out infinite;
}

@keyframes dirty-pulse {
  0%, 100% { opacity: 0.6; }
  50%      { opacity: 1; }
}

.top-right {
  display: flex;
  align-items: center;
  gap: var(--me-sp-2);
}

.version-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
  padding: 4px 10px;
  border: 1px solid var(--me-border);
  border-radius: 999px;
  background: var(--me-bg-elevated);
  letter-spacing: 0.3px;
}

.version-tag :deep(svg) {
  color: var(--me-warning);
}

/* —— 下拉动画 —— */
.me-dropdown-enter-active,
.me-dropdown-leave-active {
  transition: all var(--me-trans-fast);
  transform-origin: top left;
}

.me-dropdown-enter-from,
.me-dropdown-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.96);
}
</style>
