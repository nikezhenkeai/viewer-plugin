<!--
  @changelog
  | 版本   | 变更说明                                                                |
  | v0.1.0 | 场景层级树：默认控件 7 个 + 添加下拉(collision/zone/npc/lighting)        |
  | v0.2.0 | 美化：lucide 图标语义化、添加按钮渐变、tree-item 微动效                  |
  | v0.9.0 | 通用化：树/可添加列表均从规则 + 数据动态推断                             |
  | v0.9.3 | 纯数据驱动：树节点 = JSON 顶层 key 镜像                                 |
  | v0.9.4 | 虚拟节点支持：rootPath != id 的 widget 视为虚拟节点；被完全消费的真实顶层 key 自动隐藏 |
  | v0.9.8 | 消费判定也扫 widget.fields 的 path（rootPath='' 跨多路径 widget 也能消费）|
  | v0.9.9 | 空白引导态：meta 为空时显示三大引导按钮（新建/导入/加载示例）            |
  | v1.0.0 | 添加下拉用 Teleport + fixed 定位：摆脱祖先 overflow:hidden 裁切；带 max-height + 滚动 |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <div class="scene-tree-panel">
    <!-- 标题栏 + 添加按钮 -->
    <div class="panel-header">
      <span class="panel-title">{{ title }}</span>
      <div v-if="!isEmpty" class="add-wrapper" v-show="addableOptions.length">
        <button
          ref="addBtnRef"
          class="add-btn"
          @click.stop="toggleAddMenu"
          :class="{ active: showAddMenu }"
        >
          <Plus :size="13" :stroke-width="2.5" />
          <span>添加</span>
          <ChevronDown :size="12" class="add-caret" />
        </button>
        <!--
          下拉传送到 body：
          1) 摆脱祖先 .scene-tree-wrap / .panel-header 的 overflow:hidden 裁切
          2) fixed 定位 = 视口坐标，按按钮 getBoundingClientRect 计算 top/right
          3) max-height + overflow-y:auto 在选项过多时启用滚动
        -->
        <Teleport to="body">
          <Transition name="me-dropdown-add">
            <div
              v-if="showAddMenu"
              class="add-dropdown meta-editor-scope"
              :style="dropdownStyle"
              @click.stop
            >
              <div class="dropdown-section">可添加控件</div>
              <button
                v-for="opt in addableOptions"
                :key="opt.id"
                class="add-option"
                :class="{ added: opt.added }"
                :disabled="opt.added"
                @click="onAdd(opt)"
              >
                <span class="opt-label">{{ opt.label }}</span>
                <span class="opt-desc">{{ opt.desc }}</span>
                <Check v-if="opt.added" :size="12" class="opt-check" />
              </button>
            </div>
          </Transition>
        </Teleport>
      </div>
    </div>

    <!-- 空白引导态：未新建/导入项目时显示三大按钮 -->
    <div v-if="isEmpty" class="empty-guide">
      <div class="empty-icon">
        <FolderOpen :size="32" :stroke-width="1.5" />
      </div>
      <div class="empty-title">还没有打开的项目</div>
      <div class="empty-desc">从下面三种方式开始你的编辑</div>

      <div class="guide-actions">
        <button class="guide-btn primary" @click="$emit('action', 'new')">
          <FilePlus :size="16" />
          <div class="guide-btn-text">
            <div class="guide-btn-title">新建项目</div>
            <div class="guide-btn-desc">从空白骨架开始</div>
          </div>
          <span class="guide-shortcut">Ctrl+N</span>
        </button>

        <button class="guide-btn" @click="$emit('action', 'import')">
          <Upload :size="16" />
          <div class="guide-btn-text">
            <div class="guide-btn-title">导入文件</div>
            <div class="guide-btn-desc">打开本地 meta.json</div>
          </div>
          <span class="guide-shortcut">Ctrl+O</span>
        </button>

        <button class="guide-btn ghost" @click="$emit('action', 'load-example')">
          <Sparkles :size="16" />
          <div class="guide-btn-text">
            <div class="guide-btn-title">加载示例</div>
            <div class="guide-btn-desc">快速体验所有控件</div>
          </div>
          <span class="guide-shortcut">Demo</span>
        </button>
      </div>
    </div>

    <!-- 正常态：场景层级树 -->
    <div v-else class="tree-section">
      <div class="section-title">
        <ChevronRight :size="12" />
        <span>场景层级</span>
        <span class="section-count">{{ visibleWidgets.length }}</span>
      </div>
      <div class="tree-list">
        <button
          v-for="widget in visibleWidgets"
          :key="widget.id"
          class="tree-item"
          :class="{ selected: widget.id === selectedId }"
          @click="$emit('select', widget.id)"
        >
          <span class="item-label">{{ widget.label || widget.id }}</span>
          <span v-if="widget.required" class="me-tag">默认</span>
          <span
            v-else
            class="item-remove"
            title="移除"
            @click.stop="$emit('remove', widget.id)"
          >
            <X :size="12" />
          </span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import {
  Plus,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  FolderOpen,
  FilePlus,
  Upload,
  Sparkles,
} from 'lucide-vue-next';
import type { EditorRules, WidgetSchema } from '../schema/types';
import { keyToLabel } from '../schema/infer';

const props = withDefaults(
  defineProps<{
    selectedId: string | null;
    /** 整个 JSON 数据 */
    value: any;
    /** 规则集 */
    rules: EditorRules;
    /** 是否处于空白引导态（meta 完全为空） */
    isEmpty?: boolean;
  }>(),
  { isEmpty: false },
);

const emit = defineEmits<{
  (e: 'select', id: string): void;
  (e: 'add', id: string): void;
  (e: 'remove', id: string): void;
  (e: 'action', action: 'new' | 'import' | 'export' | 'load-example'): void;
}>();

const showAddMenu = ref(false);
const addBtnRef = ref<HTMLButtonElement | null>(null);
/**
 * 下拉的 fixed 定位样式（视口坐标）。
 *
 * 由按钮 getBoundingClientRect 实时计算：
 * - top = 按钮底部 + 6px 间距
 * - right = 视口宽度 - 按钮右边距，让下拉与按钮右对齐
 *
 * showAddMenu 翻为 true 前由 toggleAddMenu 主动刷新一次；
 * 打开期间监听 resize/scroll 同步刷新（最多 60fps，避免抖动）。
 */
const dropdownStyle = ref<Record<string, string>>({});

function recalcDropdownPos(): void {
  const btn = addBtnRef.value;
  if (!btn) return;
  const rect = btn.getBoundingClientRect();
  dropdownStyle.value = {
    position: 'fixed',
    top: `${rect.bottom + 6}px`,
    right: `${window.innerWidth - rect.right}px`,
    // max-height 留 24px 余量给底部 padding，避免贴底
    maxHeight: `${Math.max(180, window.innerHeight - rect.bottom - 24)}px`,
  };
}
const title = computed(() => props.rules.treeTitle ?? '操作菜单');

/**
 * 当前可见 widgets（树中显示）的算法
 *
 * **三类节点**：
 * 1. 真实节点：规则中 id === 顶层 JSON key（rootPath = '' 或 = id）
 * 2. 虚拟节点：规则中 rootPath 指向嵌套路径（如 'initial.player'）
 *    - rootPath 第一段视为"被消费的顶层 key"
 *    - 当某顶层 key 的所有数据子 key 都被规则消费完，该顶层 key 不再独立显示
 *      （否则数据会有"两个入口编辑同一处"的歧义）
 * 3. 自动推断节点：JSON 顶层有但规则未声明且未被消费的 key
 *
 * **required 与可见性**：
 * - required=true 的规则节点（含虚拟节点）即使数据缺失也显示，让用户能"添加默认数据"
 * - required=false 的规则节点仅当 rootPath 数据存在时显示
 */

/** 检查路径是否在 value 中存在（点分割） */
function pathExists(value: any, path: string): boolean {
  if (!path || !value || typeof value !== 'object') return false;
  const parts = path.split('.');
  let cur = value;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return false;
    if (!(p in cur)) return false;
    cur = cur[p];
  }
  return true;
}

/**
 * 计算"被规则消费的子路径集合"（按顶层 key 分组）
 *
 * 例：规则中有 player(rootPath='initial.player')、camera(rootPath='initial.camera')
 * 返回：{ initial: Set { 'player', 'camera' } }
 *
 * **两种贡献来源**（v0.9.8 起）：
 * 1) widget.rootPath 含 '.'（如 'initial.player'）→ 第一段 / 第二段贡献
 * 2) widget.fields[].path 含 '.'（如 camera widget 的 'initial.camera'）→ 同上
 *    此分支用于 rootPath='' 的"跨多路径 widget"，让其字段路径也能贡献消费语义。
 */
function computeConsumedSubKeys(rules: EditorRules): Map<string, Set<string>> {
  const consumed = new Map<string, Set<string>>();

  const recordPath = (rawPath: string): void => {
    const p = (rawPath || '').trim();
    if (!p) return;
    // 切分时同时兼容数组索引语法 'a.b[0]'，但本场景的字段路径只用点分割
    const parts = p.split('.');
    if (parts.length < 2) return;
    const topKey = parts[0];
    const subKey = parts[1].replace(/\[\d+\]$/, '');
    if (!topKey || !subKey) return;
    if (!consumed.has(topKey)) consumed.set(topKey, new Set());
    consumed.get(topKey)!.add(subKey);
  };

  for (const w of rules.widgets) {
    // 1) widget rootPath 贡献
    recordPath(w.rootPath || '');
    // 2) widget fields[].path 贡献（覆盖 rootPath='' 跨多路径 widget 的场景）
    if (Array.isArray(w.fields)) {
      for (const f of w.fields) recordPath(f.path || '');
    }
  }
  return consumed;
}

const visibleWidgets = computed<WidgetSchema[]>(() => {
  const data = props.value;
  const isObj = data && typeof data === 'object';

  // 1. 收集"被消费的顶层 key 子集"
  const consumed = computeConsumedSubKeys(props.rules);

  // 2. 处理规则中的所有 widget（保持规则顺序）
  const list: WidgetSchema[] = [];
  const ruleConsumedTopKeys = new Set<string>(); // 已经由规则虚拟节点占用的顶层 key
  const seenIds = new Set<string>();

  for (const w of props.rules.widgets) {
    if (seenIds.has(w.id)) continue;

    const rp = (w.rootPath || '').trim();
    const isVirtual = rp.includes('.'); // rootPath 含 '.' 即虚拟节点
    const topKey = rp ? rp.split('.')[0] : w.id;

    // 显示判定
    let show = false;
    if (w.required) {
      show = true; // required 始终显示，即便数据缺失
    } else if (w.visibleInTree) {
      show = w.visibleInTree(data);
    } else {
      // 默认按 rootPath（或 id）数据是否存在
      const checkPath = rp || w.id;
      show = isObj && pathExists(data, checkPath);
    }

    if (show) {
      list.push({ ...w, label: w.label ?? w.id });
      seenIds.add(w.id);
      if (isVirtual) ruleConsumedTopKeys.add(topKey);
    }
  }

  // 3. 自动推断：JSON 顶层 key 中没被规则覆盖、且未被虚拟节点完全消费的，追加为节点
  if (props.rules.autoInferUnknownTopKeys !== false && isObj) {
    const declaredIds = new Set(props.rules.widgets.map((w) => w.id));

    for (const k of Object.keys(data)) {
      if (declaredIds.has(k)) continue; // 已被规则用作 widget id（含真实节点）
      if (seenIds.has(k)) continue;

      // 若 k 是某虚拟节点的顶层 key，判断是否被完全消费
      if (consumed.has(k)) {
        const consumedSubs = consumed.get(k)!;
        const dataSubs = data[k] && typeof data[k] === 'object' ? Object.keys(data[k]) : [];
        const allConsumed = dataSubs.length > 0 && dataSubs.every((s) => consumedSubs.has(s));
        if (allConsumed) continue; // 完全消费 → 隐藏
      }

      list.push({
        id: k,
        label: keyToLabel(k) || k,
        rootPath: k,
        required: false,
      });
      seenIds.add(k);
    }
  }

  return list;
});

/** 可添加项：所有非 required 且当前未在树中的 widget */
interface AddOption {
  id: string;
  label: string;
  desc: string;
  added: boolean;
}

const addableOptions = computed<AddOption[]>(() => {
  const visibleIds = new Set(visibleWidgets.value.map((w) => w.id));
  return props.rules.widgets
    .filter((w) => !w.required)
    .map((w) => ({
      id: w.id,
      label: w.label ?? w.id,
      desc: w.desc ?? '',
      added: visibleIds.has(w.id),
    }));
});

const toggleAddMenu = () => {
  const next = !showAddMenu.value;
  if (next) recalcDropdownPos();
  showAddMenu.value = next;
};

const onAdd = (opt: AddOption) => {
  if (opt.added) return;
  emit('add', opt.id);
  showAddMenu.value = false;
};

// 点击外部关闭
const closeOnOutside = (e: MouseEvent) => {
  const target = e.target as HTMLElement;
  // 注意：dropdown 已 teleport 到 body，不再在 .add-wrapper 内部
  if (target.closest('.add-wrapper') || target.closest('.add-dropdown')) return;
  showAddMenu.value = false;
};

// 视口变化时如果下拉打开则刷新位置
const onWinChange = () => {
  if (showAddMenu.value) recalcDropdownPos();
};

onMounted(() => {
  document.addEventListener('click', closeOnOutside);
  window.addEventListener('resize', onWinChange);
  window.addEventListener('scroll', onWinChange, true);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', closeOnOutside);
  window.removeEventListener('resize', onWinChange);
  window.removeEventListener('scroll', onWinChange, true);
});
</script>

<style scoped>
.scene-tree-panel {
  /* 高度由外部容器（MetaEditor 的 splitter）控制，这里只填充并允许内部滚动 */
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--me-bg-elevated);
  border-bottom: 1px solid var(--me-border);
  overflow: hidden;
  height: 100%;
  min-height: 0;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px 10px;
  border-bottom: 1px solid var(--me-border);
  flex-shrink: 0;
}

.panel-title {
  font-size: var(--me-fs-md);
  color: var(--me-text-1);
  font-weight: var(--me-fw-semibold);
  letter-spacing: 0.2px;
}

.add-wrapper {
  position: relative;
}

.add-btn {
  background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
  color: #fff;
  border: none;
  border-radius: var(--me-radius);
  padding: 6px 12px 6px 10px;
  font-size: var(--me-fs-base);
  font-weight: var(--me-fw-medium);
  font-family: inherit;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 4px;
  transition: all var(--me-trans-fast);
  box-shadow: 0 1px 3px rgba(99, 102, 241, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.15);
}

.add-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.2);
}

.add-btn:active {
  transform: translateY(0);
}

.add-btn.active {
  background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
}

.add-caret {
  opacity: 0.85;
  margin-left: 2px;
  transition: transform var(--me-trans-fast);
}

.add-btn.active .add-caret {
  transform: rotate(180deg);
}

.add-dropdown {
  /* position/top/right/max-height 由 inline style 控制（teleport 到 body 后用视口坐标 fixed 定位） */
  min-width: 240px;
  background: rgba(31, 31, 37, 0.96);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--me-border-strong);
  border-radius: var(--me-radius-md);
  box-shadow: var(--me-shadow-lg);
  padding: 4px;
  /* 高于 BusyOverlay (9998) 但低于 Toast (9999)；Confirm 是 10000 */
  z-index: 9000;
  overflow-y: auto;
  overflow-x: hidden;
}

.dropdown-section {
  padding: 8px 12px 4px;
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
  letter-spacing: 0.5px;
  text-transform: uppercase;
}

.add-option {
  width: 100%;
  padding: 8px 12px;
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: var(--me-sp-2);
  cursor: pointer;
  font-size: var(--me-fs-md);
  color: var(--me-text-2);
  background: transparent;
  border: none;
  border-radius: var(--me-radius-sm);
  font-family: inherit;
  transition: background var(--me-trans-fast);
  text-align: left;
}

.add-option:hover:not(:disabled) {
  background: var(--me-bg-hover);
  color: var(--me-text-1);
}

.add-option.added {
  opacity: 0.45;
  cursor: not-allowed;
}

.opt-label {
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-base);
  color: var(--me-text-1);
}

.opt-desc {
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
  grid-column: 1;
  margin-top: -2px;
}

.add-option.added .opt-label {
  color: var(--me-text-3);
}

.opt-check {
  color: var(--me-success);
  grid-column: 2;
  grid-row: 1;
}

.tree-section {
  flex: 1;
  overflow-y: auto;
  padding: 4px 8px;
}

/* —— 空白引导态 —— */
.empty-guide {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  padding: 32px 20px 24px;
  gap: 6px;
  overflow-y: auto;
}

.empty-icon {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.18), rgba(168, 85, 247, 0.18));
  border: 1px solid rgba(99, 102, 241, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--me-primary-hover);
  margin-bottom: 4px;
}

.empty-title {
  font-size: var(--me-fs-md);
  color: var(--me-text-1);
  font-weight: var(--me-fw-semibold);
}

.empty-desc {
  font-size: var(--me-fs-sm);
  color: var(--me-text-4);
  margin-bottom: 14px;
}

.guide-actions {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.guide-btn {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: var(--me-bg-input);
  border: 1px solid var(--me-border);
  border-radius: var(--me-radius-md);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  color: var(--me-text-2);
  transition: all var(--me-trans-fast);
}

.guide-btn :deep(svg) {
  flex-shrink: 0;
  color: var(--me-text-3);
}

.guide-btn:hover {
  border-color: var(--me-primary);
  background: var(--me-bg-hover);
  color: var(--me-text-1);
  transform: translateY(-1px);
  box-shadow: 0 2px 8px rgba(99, 102, 241, 0.15);
}

.guide-btn:hover :deep(svg) {
  color: var(--me-primary-hover);
}

.guide-btn.primary {
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(168, 85, 247, 0.12));
  border-color: rgba(99, 102, 241, 0.4);
  color: var(--me-text-1);
}

.guide-btn.primary :deep(svg) {
  color: var(--me-primary-hover);
}

.guide-btn.primary:hover {
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.22), rgba(168, 85, 247, 0.22));
  border-color: var(--me-primary);
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);
}

.guide-btn.ghost {
  background: transparent;
  border-style: dashed;
}

.guide-btn-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.guide-btn-title {
  font-size: var(--me-fs-base);
  font-weight: var(--me-fw-medium);
  color: inherit;
}

.guide-btn-desc {
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
}

.guide-shortcut {
  flex-shrink: 0;
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-xs);
  color: var(--me-text-5);
  background: var(--me-bg-elevated);
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--me-border);
  letter-spacing: 0.3px;
}

.guide-btn:hover .guide-shortcut {
  color: var(--me-text-3);
  border-color: var(--me-border-strong);
}

.section-title {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 8px 6px;
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
  letter-spacing: 0.5px;
  text-transform: uppercase;
  font-weight: var(--me-fw-medium);
}

.section-title :deep(svg) {
  color: var(--me-text-5);
}

.section-count {
  margin-left: auto;
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
  background: var(--me-bg-hover);
  padding: 1px 6px;
  border-radius: 999px;
}

.tree-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.tree-item {
  width: 100%;
  height: 30px;
  display: flex;
  align-items: center;
  padding: 0 10px;
  gap: var(--me-sp-2);
  cursor: pointer;
  font-size: var(--me-fs-md);
  color: var(--me-text-2);
  background: transparent;
  border: none;
  border-radius: var(--me-radius);
  transition: all var(--me-trans-fast);
  font-family: inherit;
  text-align: left;
  position: relative;
  outline: none;
}

.tree-item:focus,
.tree-item:focus-visible {
  outline: none;
}

.tree-item:hover {
  background: var(--me-bg-hover);
  color: var(--me-text-1);
}

.tree-item.selected {
  background: var(--me-primary-bg);
  color: var(--me-primary-hover);
}

.tree-item.selected::before {
  content: '';
  position: absolute;
  left: -8px;
  top: 6px;
  bottom: 6px;
  width: 2px;
  background: var(--me-primary);
  border-radius: 0 2px 2px 0;
}

.item-label {
  flex: 1;
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-base);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  color: var(--me-text-4);
  cursor: pointer;
  opacity: 0;
  transition: all var(--me-trans-fast);
}

.tree-item:hover .item-remove {
  opacity: 1;
}

.item-remove:hover {
  background: var(--me-danger-bg);
  color: var(--me-danger);
}

/* —— 添加下拉动画 —— */
.me-dropdown-add-enter-active,
.me-dropdown-add-leave-active {
  transition: all var(--me-trans-fast);
  transform-origin: top right;
}

.me-dropdown-add-enter-from,
.me-dropdown-add-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.96);
}
</style>
