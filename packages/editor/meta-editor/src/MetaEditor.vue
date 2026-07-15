<!--
  @changelog
  | 版本   | 变更说明                                                                  |
  | v0.1.0 | 静态页面 demo：主容器 + 三栏布局                                          |
  | v0.2.0 | UI 重构：引入 theme.css 设计 token + 统一 scope class                    |
  | v0.3.0 | 布局调整：左侧 Tab 从纵向窄列改为左侧面板底部的横向 Tab 栏                |
  | v0.9.0 | 通用化集成：MetaEditor 接受 :value :rules props，对任意 JSON 工作        |
  | v0.9.2 | 引入 Splitter：左右栏宽度 + 上下面板高度可拖拽，状态持久化到 localStorage|
  | v0.9.8 | onAddWidget / onRemoveWidget 接通：按 schema.rootPath 写入空骨架 / 移除   |
  | v0.9.9 | normalizeMeta：initial.camera 非字符串视为非法，自愈为默认相机引用       |
  | v1.0.0 | normalizeMeta 升级：以"在 camera[] 中能否匹配"作为合法引用判据            |
  | v1.0.1 | normalizeMeta 重定语义：保留用户字符串引用（含悬空），仅 camera[] 缺失时补 |
  | v1.1.0 | 文件菜单接通：新建（空骨架）/ 导入（FileReader）/ 导出（Blob 下载）       |
  | v1.1.1 | 默认空白引导：去掉 mock 默认值，改为 {}；新增 load-example 入口供加载示例 |
  | v1.1.2 | Raw 模式接通：传入 :value，@apply 回写到 meta（共用 setMeta 路径）         |
  | v1.2.0 | 双向绑定全套：onPropertyChange / onArrayPush / onArrayRemove + dirty 追踪 |
  | v1.3.0 | 本地文件打包：FileBundle + JSZip；导出 zip / 导入 zip / raw 应用 GC      |
  | v1.4.0 | 导入 JSON 自动 fetch 本地素材 + 加载素材目录入口 + Toast 反馈            |
  | v1.4.1 | collectLocalPathsInMeta 收紧：仅扫 rules 中标记 bundleDir 的字段路径    |
  | v1.5.0 | 自定义 Confirm 替换 window.confirm；导入/导出/fetch 加 BusyOverlay 进度 |
  | v1.5.1 | buildBlankMeta 严格按 ProjectConfig 必需字段补全（含 collision/interactive） |
  | v1.5.2 | buildBlankMeta 回退：仅写 6 个默认控件骨架；collision/interactive 留给用户按需添加 |
  | v1.6.0 | materializeDefaults：选中 widget 时按字段类型补全缺失的默认值，UI 与导出保持一致 |
  | v1.7.0 | 接通 SDK 创造模式渲染：PreviewPanel 接收 :value，meta 变更触发重建    |
  | v1.8.0 | 导入 .json 改用 File System Access API 让用户授权目录按需读取素材；不支持的浏览器降级 webkitdirectory；移除 fetchByPath 兜底（dev server 猜根命中率近零） |
  | v1.9.0 | 移除 materializeDefaults（选中 widget 时不再静默补默认值，避免污染导入的原始配置）；属性面板交由 SchemaRenderer 按"占位行 vs 编辑控件"区分缺失/已填；渲染必选兜底由 PreviewPanel 内部副本承担 |
  | v2.0.0 | 导入支持远程 URL：先弹 ImportSourceDialog 二选一（本地文件 / 远程 URL），远程拉取后以 .json 所在目录为 baseURL 自动 fetchByPath 加载相对路径素材；CORS 失败时 toast 提示用户改用本地导入 |
  | v2.1.0 | normalizeMeta 改为 no-op：不再静默把旧版 `initial.camera` 对象清成 `''` 或自动塞 `camera[]`；camera widget 仅当 `initial.camera` 为字符串或顶层 `camera[]` 为数组时才在编辑器展示，旧数据原样保留导出，迁移延后到用户主动"添加 camera"时由 onAddWidget 完成 |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <div class="meta-editor meta-editor-scope">
    <!-- 顶部菜单栏 -->
    <TopBar :project-name="projectName" :dirty="isDirty" @action="onTopBarAction" />

    <!-- 隐藏的文件输入：导入触发用（支持 .json 单文件 / .zip 项目包） -->
    <input
      ref="importInputRef"
      type="file"
      accept=".json,.zip,application/json,application/zip"
      style="display: none"
      @change="onImportFileChosen"
    />

    <!-- 隐藏的目录选择 input：加载素材目录用。webkitdirectory 是非标准属性，
         在 Chromium / WebKit / Firefox 桌面版均可用，本编辑器仅在桌面浏览器使用足够。 -->
    <input
      ref="assetsDirInputRef"
      type="file"
      webkitdirectory
      multiple
      style="display: none"
      @change="onAssetsDirChosen"
    />

    <!-- 全局 Toast 容器 -->
    <Toast />
    <!-- 全局 Confirm 对话框（替换 window.confirm，统一暗色主题 / 焦点管理） -->
    <ConfirmDialog />
    <!-- 全局 Busy 遮罩（导入/导出/加载素材时锁 UI + 显示进度） -->
    <BusyOverlay />
    <!-- 导入来源对话框（本地文件 / 远程 URL 二选一） -->
    <ImportSourceDialog />

    <!-- 主体两栏布局：左侧编辑面板 + 垂直分隔条 + 右侧 3D 预览 -->
    <div class="editor-body">
      <div class="left-panel" :style="{ width: `${leftWidth}px` }">
        <!-- 上方：内容区（场景编辑 / Raw 模式 切换显示） -->
        <div class="left-content">
          <!-- 场景编辑模式：树面板 + 水平分隔条 + 属性面板 -->
          <div v-show="activeTab === 'scene'" class="scene-pane">
            <div class="scene-tree-wrap" :style="{ height: `${treeHeight}px` }">
              <SceneTreePanel
                :selected-id="selectedWidgetId"
                :value="value"
                :rules="rules"
                :is-empty="isEmptyMeta"
                @select="onSelectWidget"
                @add="onAddWidget"
                @remove="onRemoveWidget"
                @action="onTopBarAction"
              />
            </div>
            <Splitter
              direction="horizontal"
              :model-value="treeHeight"
              :min="120"
              :max="treeHeightMax"
              :default-value="treeHeightDefault"
              @update:model-value="setTreeHeight"
            />
            <div class="property-wrap">
            <PropertyPanel
              :widget-id="selectedWidgetId"
              :value="value"
              :schema="currentSchema"
              @add-default="onAddDefault"
              @change="onPropertyChange"
              @array-push="onArrayPush"
              @array-remove="onArrayRemove"
            />
            </div>
          </div>

          <!-- Raw 模式 -->
          <RawModePanel v-show="activeTab === 'raw'" :value="value" @apply="onRawApply" />
        </div>

        <!-- 下方：Tab 栏（横向） -->
        <LeftSidebar :active-tab="activeTab" @switch="onSwitchTab" />
      </div>

      <!-- 左右面板分隔条 -->
      <Splitter
        direction="vertical"
        :model-value="leftWidth"
        :min="240"
        :max="leftWidthMax"
        :default-value="LEFT_WIDTH_DEFAULT"
        @update:model-value="setLeftWidth"
      />

      <!-- 右侧 3D 预览 -->
      <div class="preview-wrap">
        <PreviewPanel :value="value" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, reactive, watch, onMounted, onBeforeUnmount } from 'vue';
import TopBar from './components/TopBar.vue';
import LeftSidebar from './components/LeftSidebar.vue';
import SceneTreePanel from './components/SceneTreePanel.vue';
import PropertyPanel from './components/PropertyPanel.vue';
import RawModePanel from './components/RawModePanel.vue';
import PreviewPanel from './components/PreviewPanel.vue';
import Splitter from './components/Splitter.vue';
import Toast, { pushToast } from './components/Toast.vue';
import ConfirmDialog, { confirmDialog } from './components/ConfirmDialog.vue';
import BusyOverlay, { beginBusy } from './components/BusyOverlay.vue';
import ImportSourceDialog, { importSourceDialog } from './components/ImportSourceDialog.vue';
import { mockMetaJson } from './mockMeta';
import { defaultEditorRules, buildDefaultCamera } from './schema/widget-schemas';
import { setByPath, removeAtPath, getByPath } from './schema/path-utils';
import { validateRequiredFields } from './schema/validate';
import * as FileBundle from './schema/file-bundle';
import {
  loadFromFiles,
  type LoadReport,
  isFileSystemAccessSupported,
  pickDirectoryHandle,
  loadFromDirectoryHandle,
  fetchByPath,
} from './schema/assets-loader';
import JSZip from 'jszip';
import type { EditorRules, WidgetSchema } from './schema/types';
import './theme.css';

/**
 * MetaEditor 是通用 JSON 表单编辑器壳子。
 *
 * 调用方传入：
 * - :value  待编辑的 JSON 数据（任意结构）
 * - :rules  字段→控件 映射规则（可外部注入；缺省走默认规则 + 自动推断）
 *
 * 不传时使用 mockMeta + defaultEditorRules 作为 demo 默认值。
 *
 * **响应式策略**：将 props.value 深拷贝到内部 reactive 副本（meta），
 * 所有添加/移除/编辑都在副本上 mutate，避免污染外部传入的 plain object，
 * 同时让 Vue 能追踪深层属性变化（外部 plain object 的 delete/set 不会触发更新）。
 */
const props = withDefaults(
  defineProps<{
    value?: any;
    rules?: EditorRules;
  }>(),
  {
    // 默认进入空白引导态（不再塞 mockMetaJson 让用户误以为是自己的项目）。
    // 用户通过顶栏文件菜单或场景层级面板的引导按钮触发：新建 / 导入 / 加载示例
    value: () => ({}),
    rules: () => defaultEditorRules,
  },
);

/** 内部响应式数据副本；props.value 变化时同步重置 */
const meta = reactive<Record<string, any>>(deepClone(props.value));
normalizeMeta(meta);

watch(
  () => props.value,
  (newVal) => {
    // 清空旧 keys 再赋新值，保持 reactive 引用稳定
    for (const k of Object.keys(meta)) delete meta[k];
    Object.assign(meta, deepClone(newVal));
    normalizeMeta(meta);
  },
);

const value = computed(() => meta);
const rules = computed(() => props.rules);

/** 简单深拷贝（mockMeta 是纯 JSON 形态，无 Date/Map/循环引用，足够用） */
function deepClone<T>(v: T): T {
  return v == null ? v : JSON.parse(JSON.stringify(v));
}

/**
 * 历史上 normalizeMeta 会在导入时把旧版 `initial.camera` 对象清成 `''` 并补 `camera[]`，
 * 但这会**静默修改用户导入的配置**（截图：导入后属性面板里的对象被替换成了占位字符串）。
 *
 * v2.1.0 起改为**完全不动 meta**：
 * - 旧版 / 不合规形态由 widget 的 visibleInTree 决定是否在编辑器展示
 * - camera widget 仅当 `initial.camera` 是字符串或顶层 `camera[]` 是数组时才显示
 * - 其他情况下 widget 不显示，但数据原样保留导出；用户主动"添加 camera"时再迁移
 *
 * 这避免了"导入即改写"的破坏性副作用，符合"编辑器是壳，不静默动用户数据"的原则。
 */
function normalizeMeta(_m: Record<string, any>): void {
  // intentionally no-op: see doc above
}

const projectName = computed(() => {
  if (Object.keys(meta).length === 0) return '尚未打开项目';
  return value.value?.name || '未命名项目';
});
const activeTab = ref<'scene' | 'raw'>('scene');
const selectedWidgetId = ref<string | null>(null);

/** 是否处于"空白引导态"：meta 无任何 key（用户尚未新建/导入/加载示例） */
const isEmptyMeta = computed(() => Object.keys(meta).length === 0);

/**
 * Pristine 快照：表示"上次重置数据时的初始状态"。
 *
 * 在每个会清空/重置 meta 的入口（setMeta）调用后，把当前 meta 序列化为 JSON 字符串保存。
 * 后续每次比较"当前 meta JSON 化后是否与快照一致"得到 isDirty。
 *
 * 用 JSON 字符串而不是对象引用，是为了规避 reactive proxy 的引用稳定性问题，
 * 也避免深比较的性能消耗（JSON 序列化对纯数据足够快）。
 */
const pristineSnapshot = ref<string>(JSON.stringify(meta));

/** 当前 meta 是否相对 pristine 快照有变更 */
const isDirty = computed(() => {
  if (isEmptyMeta.value) return false;
  // 空字符串 vs '{}' 等价处理
  try {
    return JSON.stringify(meta) !== pristineSnapshot.value;
  } catch {
    return true;
  }
});

/** 当前选中 widget 的规则；找不到时返回 null（PropertyPanel 走 infer 兜底） */
const currentSchema = computed<WidgetSchema | null>(() => {
  if (!selectedWidgetId.value) return null;
  return rules.value.widgets.find((w) => w.id === selectedWidgetId.value) ?? null;
});

// ==================== 布局尺寸（可拖拽 + 持久化） ====================
const LS_KEYS = {
  leftWidth: 'meta-editor.leftWidth',
  treeHeight: 'meta-editor.treeHeight',
};
const LEFT_WIDTH_DEFAULT = 360;
const TREE_HEIGHT_DEFAULT = 320;

const winSize = ref({ w: window.innerWidth, h: window.innerHeight });

const readLS = (k: string, fallback: number): number => {
  try {
    const v = Number(localStorage.getItem(k));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
};
const writeLS = (k: string, v: number) => {
  try {
    localStorage.setItem(k, String(v));
  } catch {
    // ignore
  }
};

const leftWidth = ref(readLS(LS_KEYS.leftWidth, LEFT_WIDTH_DEFAULT));
const treeHeight = ref(readLS(LS_KEYS.treeHeight, TREE_HEIGHT_DEFAULT));

/** 左侧面板最大宽度：窗口宽度的 70%（保留 30% 给预览） */
const leftWidthMax = computed(() => Math.max(400, Math.floor(winSize.value.w * 0.7)));
/** 树面板最大高度：左侧内容区高度 - 120（保证属性面板至少有 120px） */
const treeHeightMax = computed(() => Math.max(200, Math.floor(winSize.value.h * 0.7)));
const treeHeightDefault = TREE_HEIGHT_DEFAULT;

const setLeftWidth = (v: number) => {
  leftWidth.value = v;
  writeLS(LS_KEYS.leftWidth, v);
};
const setTreeHeight = (v: number) => {
  treeHeight.value = v;
  writeLS(LS_KEYS.treeHeight, v);
};

// 监听窗口 resize，避免 leftWidth/treeHeight 超过新的可视范围
const onWinResize = () => {
  winSize.value = { w: window.innerWidth, h: window.innerHeight };
  if (leftWidth.value > leftWidthMax.value) leftWidth.value = leftWidthMax.value;
  if (treeHeight.value > treeHeightMax.value) treeHeight.value = treeHeightMax.value;
};
onMounted(() => {
  window.addEventListener('resize', onWinResize);
  window.addEventListener('beforeunload', onBeforeUnload);
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', onWinResize);
  window.removeEventListener('beforeunload', onBeforeUnload);
});

// ==================== 事件 ====================

const onSwitchTab = (tab: 'scene' | 'raw') => {
  activeTab.value = tab;
};

const onSelectWidget = (id: string) => {
  selectedWidgetId.value = id;
};

// 注：v1.6.0 引入的 materializeDefaults（选中 widget 时把 schema 缺失字段写回 meta）
// 在 v1.9.0 被移除——它会污染导入的原始配置（用户的 .json 被静默改动）。
// 替代方案：
// - 属性面板（SchemaRenderer v1.1.0+）按"占位行 vs 编辑控件"区分缺失/已填字段，
//   只有用户主动点"+ 添加"才会真正写入；
// - SDK 渲染需要的兜底由 PreviewPanel.applyRenderDefaults 在 config 副本上做，
//   不影响 meta。

const onAddWidget = (id: string) => {
  const widget = rules.value.widgets.find((w) => w.id === id);
  if (!widget) return;

  // 添加策略：按 schema.rootPath 写入一个空骨架，让 SceneTreePanel 的"数据存在"判定通过。
  // - rootPath 含 '.'（如 'initial.camera'）：递归创建中间对象，最终 key 写空字符串占位
  // - rootPath = id：在顶层写一个空对象 {}（数组类的 widget 由属性面板的 emptyDefault 接管真正的初始化）
  // - rootPath = ''（如 camera 这种跨多顶层路径的 widget）：用 visibleInTree 推断需要的最小路径
  const rp = (widget.rootPath || '').trim();

  if (rp.includes('.')) {
    // 嵌套路径：例如 'initial.camera' → 写 meta.initial.camera = ''
    const parts = rp.split('.');
    let cur: any = meta;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = {};
      cur = cur[p];
    }
    const last = parts[parts.length - 1];
    if (cur[last] === undefined) cur[last] = '';
  } else if (rp) {
    // 顶层路径：写空对象（数组类 widget 的"空状态"由属性面板内的 emptyDefault 按钮处理）
    if ((meta as any)[rp] === undefined) (meta as any)[rp] = {};
  } else {
    // rootPath = ''：camera 这种跨多顶层路径的 widget，按已知的 visibleInTree 语义决定
    if (id === 'camera') {
      const v = meta as any;
      v.initial = v.initial ?? {};
      // 顶层 camera[] 不存在或空 → 写入一份完整默认相机
      if (!Array.isArray(v.camera) || v.camera.length === 0) {
        const def = buildDefaultCamera();
        v.camera = [def];
        // initial.camera 必须是非空字符串才视为合规引用；其他形态（undefined / '' / 旧版对象 /
        // null / 数组）都视为"待迁移"，覆盖为新创建相机的 id。
        // 这正是从旧版结构（initial.camera = CameraConfig 对象）迁移到新版（id 引用）的转换点。
        const cur = v.initial.camera;
        if (typeof cur !== 'string' || cur === '') {
          v.initial.camera = def.id;
        }
      } else {
        // camera[] 已存在
        const cur = v.initial.camera;
        if (typeof cur !== 'string' || cur === '') {
          // 同上：非合规引用 → 覆盖为第一项 id
          v.initial.camera = v.camera[0]?.id ?? '';
        }
      }
    }
  }

  selectedWidgetId.value = id;
};

const onRemoveWidget = (id: string) => {
  const widget = rules.value.widgets.find((w) => w.id === id);
  if (!widget) return;

  const rp = (widget.rootPath || '').trim();

  if (rp.includes('.')) {
    const parts = rp.split('.');
    let cur: any = meta;
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur?.[parts[i]];
      if (cur == null) return;
    }
    delete cur[parts[parts.length - 1]];
  } else if (rp) {
    delete (meta as any)[rp];
  } else if (id === 'camera') {
    // 跨多顶层路径：移除 initial.camera（保留 camera[]，因为可能仍有其它引用 / 未来要用）
    const v = meta as any;
    if (v.initial && 'camera' in v.initial) delete v.initial.camera;
  }

  if (selectedWidgetId.value === id) selectedWidgetId.value = null;
};

/**
 * 当 PropertyPanel 中数据缺失场景被点击"添加默认数据"按钮时触发。
 *
 * 当前为 demo：仅在控制台提示。后续真正接入数据双向绑定时，
 * 应该按 schema.rootPath 在 value 上写入空对象 {}，
 * 让虚拟节点（如 player → initial.player）的属性面板可编辑。
 */
const onAddDefault = () => {
  // eslint-disable-next-line no-console
  console.log('[MetaEditor] add default for:', selectedWidgetId.value, currentSchema.value?.rootPath);
};

// ==================== 双向绑定：属性面板写回 ====================

/**
 * 叶子字段写回：将 absPath 指向的位置就地 mutate 为 value。
 *
 * - value === undefined → 视为删除该 key（用于 group 启用 checkbox 取消勾选等场景）
 * - 其余 → setByPath 写入
 */
const onPropertyChange = (absPath: string, value: unknown): void => {
  if (!absPath) return;
  if (value === undefined) {
    removeAtPath(meta, absPath);
  } else {
    setByPath(meta, absPath, value);
  }
};

/** 数组追加 */
const onArrayPush = (arrAbsPath: string, item: unknown): void => {
  if (!arrAbsPath) return;
  let arr = getByPath(meta, arrAbsPath);
  if (!Array.isArray(arr)) {
    setByPath(meta, arrAbsPath, []);
    arr = getByPath(meta, arrAbsPath);
  }
  (arr as unknown[]).push(item);
};

/** 数组移除（按索引） */
const onArrayRemove = (arrAbsPath: string, index: number): void => {
  if (!arrAbsPath) return;
  const arr = getByPath(meta, arrAbsPath);
  if (!Array.isArray(arr)) return;
  if (index < 0 || index >= arr.length) return;
  arr.splice(index, 1);
};

// ==================== 文件菜单：新建 / 导入 / 导出 ====================

/**
 * 用 setMeta 替代 Object.assign，确保：
 * - 旧 keys 全部清空（避免上一份数据残留）
 * - 写入后立刻跑 normalizeMeta（修非法形态）
 * - 重置选中状态（避免选中已不存在的 widget）
 */
function setMeta(next: Record<string, any>): void {
  for (const k of Object.keys(meta)) delete meta[k];
  Object.assign(meta, next);
  normalizeMeta(meta);
  selectedWidgetId.value = null;
  // 重置 dirty 基准：刚加载的数据视为"干净状态"
  pristineSnapshot.value = JSON.stringify(meta);
}

/**
 * 新建项目：写入与"默认控件 6 个"对齐的最小骨架。
 *
 * **覆盖范围**：与 widget-schemas.ts 中 `required: true` 的 6 个 widget 一一对应：
 *
 * - 顶层标量：`name / rendererScale / debugger / meterScale`
 * - 顶层对象：`gaussianSplatting (SplatConfig 必需子字段)`
 * - 嵌套虚拟节点：`initial.player (position / rotation 必填)`
 *
 * **不写**的字段：
 * - `collision` / `interactive`：ProjectConfig 类型上必需但归为可添加，避免新建
 *   就塞空 URL 控件；用户首次"添加 collision"或"添加 interactive"时再写骨架（onAddWidget）
 * - 其它可选字段（`camera` / `terrain` / `lighting` / 等）：按需添加
 *
 * 默认值原则：
 * - 数值取"中性"默认（缩放=1、阶=0）
 * - URL/路径留空字符串
 * - transform 用 SDK 文档约定默认（rotation 弧度、scale=[1,1,1]）
 */
function buildBlankMeta(): Record<string, any> {
  return {
    // ProjectConfig 顶层必需标量
    name: '未命名项目',
    rendererScale: 1,
    debugger: false,
    meterScale: 1,
    // SplatConfig 必需字段（gaussianSplats3DOption 等可选不写）
    gaussianSplatting: {
      renderOrder: 0,
      sphericalHarmonicsDegree: 0,
      showLoadingUI: true,
      gaussianComponentType: 'gaussian-splats-3d',
      transform: {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
    },
    // initial.player 必需子字段
    initial: {
      player: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
      },
    },
  };
}

const importInputRef = ref<HTMLInputElement | null>(null);
const assetsDirInputRef = ref<HTMLInputElement | null>(null);

const onTopBarAction = (
  action: 'new' | 'import' | 'export' | 'load-example' | 'load-assets-dir',
) => {
  if (action === 'new') void doNew();
  else if (action === 'import') void doImport();
  else if (action === 'export') void doExport();
  else if (action === 'load-example') void doLoadExample();
  else if (action === 'load-assets-dir') doLoadAssetsDir();
};

/** 新建：未保存防呆 + 写入空骨架 */
async function doNew(): Promise<void> {
  if (!(await confirmDiscardIfDirty('新建项目', '新建项目将丢弃当前未保存的修改，是否继续？')))
    return;
  // 新建会清空数据，与之关联的本地文件登记也应一并清空（meta 里没有任何字段引用它们）
  FileBundle.clear();
  FileBundle.setAssetsBaseUrl(null);
  setMeta(buildBlankMeta());
}

/** 加载示例：把内置 mock（ChineseGarden）灌进去，方便快速看到所有控件 */
async function doLoadExample(): Promise<void> {
  if (!(await confirmDiscardIfDirty('加载示例', '加载示例将丢弃当前未保存的修改，是否继续？')))
    return;
  // 示例数据全是远程 URL，不会用到本地文件登记，先清掉
  FileBundle.clear();
  FileBundle.setAssetsBaseUrl(null);
  // 深拷贝避免污染 mockMetaJson 的 import 引用
  setMeta(JSON.parse(JSON.stringify(mockMetaJson)));
}

/**
 * Raw 模式"应用"按钮回调：把用户编辑后的 JSON 对象灌进 meta。
 *
 * RawModePanel 已经做过 JSON.parse 和 isObject 校验，这里仅负责整体替换。
 * 复用 setMeta 让 normalizeMeta 自动跑一次（修非法形态），并清空选中态。
 *
 * FileBundle 处理：raw 应用可能改了字段值（指向不同文件 / 改成远程 URL），
 * 此时 FileBundle 中的旧条目可能成为孤儿；做一次 GC 释放内存（不再被任何字段引用的清掉）。
 */
function onRawApply(parsed: Record<string, any>): void {
  setMeta(parsed);
  // GC：以新 meta 为基准，清掉 FileBundle 中不再被引用的本地文件
  const stillReferenced = new Set(collectLocalPathsInMeta(meta));
  for (const [path] of FileBundle.entries()) {
    if (!stillReferenced.has(path)) FileBundle.unregister(path);
  }
  // 用户在 raw 模式应用后通常想看场景层级树效果，自动切回场景编辑 tab
  activeTab.value = 'scene';
}

/** 导入：触发隐藏 input click，文件选完后由 onImportFileChosen 处理 */
/**
 * 导入入口：先弹"来源选择"对话框（本地文件 / 远程 URL），再分发到对应流程。
 *
 * 两种来源的差异点：
 * - **本地**：触发隐藏 `<input type="file">` click，文件选完后由 onImportFileChosen 处理；
 *   .json 单文件流程会再问一次"是否授权目录"以加载相对路径素材。
 * - **远程**：用 fetch 拉 URL，解析为 JSON；如果是相对路径素材，自动以 URL 所在目录
 *   作为 baseURL 调 fetchByPath 拉到 FileBundle（与本地导入对齐）。
 *
 * 用户取消选择来源 / 关闭对话框 → 退出，不做任何改动。
 */
async function doImport(): Promise<void> {
  if (!(await confirmDiscardIfDirty('导入文件', '导入文件将覆盖当前未保存的修改，是否继续？')))
    return;

  const choice = await importSourceDialog();
  if (!choice) return;

  if (choice === 'local') {
    // 重置 value 让连续选同一个文件也能触发 change
    if (importInputRef.value) importInputRef.value.value = '';
    importInputRef.value?.click();
    return;
  }

  // 远程 URL 导入
  await importFromRemoteUrl(choice.url);
}

/**
 * 从远程 URL 导入 .json 配置 + 自动拉取相对路径素材。
 *
 * 流程：
 * 1. fetch URL 拿到 JSON 文本（CORS 失败 / 4xx / Content-Type=html → 报错退出）
 * 2. 解析为对象，setMeta 替换当前 meta
 * 3. 计算 baseURL = URL 去掉文件名后的部分（如 `https://cdn.example.com/proj/splat.json` → `https://cdn.example.com/proj/`）
 * 4. 收集 meta 中相对路径素材，调 fetchByPath(paths, baseUrl) 自动并发下载到 FileBundle
 * 5. 报告加载结果（成功/失败明细）
 *
 * **不做的事**：不弹"目录授权"——远程导入语义就是"从 URL 拉一切"，没必要让用户再选目录。
 */
async function importFromRemoteUrl(url: string): Promise<void> {
  const busy = beginBusy({
    title: '正在加载远程配置',
    detail: url,
    percent: null,
  });
  try {
    let resp: Response;
    try {
      resp = await fetch(url);
    } catch (err) {
      // 跨域 / 网络错误 → fetch 直接 throw（typeof TypeError），错误信息一般是 "Failed to fetch"
      // eslint-disable-next-line no-console
      console.error('[MetaEditor] 远程导入 fetch 失败：', err);
      pushToast({
        type: 'error',
        title: '加载失败',
        message:
          `无法访问该 URL：${(err as Error).message || 'Failed to fetch'}\n\n` +
          `常见原因：\n` +
          `· 远程站点未允许跨域 (CORS)，浏览器阻断了请求\n` +
          `· 网络不通 / DNS 解析失败\n` +
          `· URL 协议不被支持（仅 http/https）\n\n` +
          `若是 CORS 问题，建议把文件下载到本地后用"本地文件"导入。`,
        duration: 9000,
      });
      return;
    }

    if (!resp.ok) {
      pushToast({
        type: 'error',
        title: '加载失败',
        message: `服务器返回 HTTP ${resp.status} ${resp.statusText || ''}`.trim(),
      });
      return;
    }

    // SPA fallback 防御：若返回 HTML 视为"配置文件不存在"
    const ct = resp.headers.get('content-type') || '';
    if (/^text\/html\b/i.test(ct)) {
      pushToast({
        type: 'error',
        title: '加载失败',
        message: '响应不是 JSON 内容（被 SPA 路由兜底为 HTML），URL 指向的配置文件可能不存在',
      });
      return;
    }

    const text = await resp.text();
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      pushToast({
        type: 'error',
        title: '解析失败',
        message: `URL 指向的内容不是合法 JSON：${(err as Error).message}`,
      });
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      pushToast({ type: 'error', message: '导入失败：JSON 根必须是对象' });
      return;
    }

    // 推导 baseURL：URL 去掉文件名后保留目录（含末尾 /）
    // 示例 'https://cdn.example.com/proj/splat.json' → 'https://cdn.example.com/proj/'
    const baseUrl = new URL('.', url).toString();

    // 接管 meta（清空 FileBundle 让远程素材独占）
    // 顺序：先 setAssetsBaseUrl 再 setMeta——这样 PreviewPanel 重建（由 setMeta 触发）
    // 时 baseUrl 已就位，rad/radc 等流式 LOD 格式能正确解析为 absolute URL。
    FileBundle.clear();
    FileBundle.setAssetsBaseUrl(baseUrl);
    setMeta(parsed);

    const localPaths = collectLocalPathsInMeta(meta);
    if (localPaths.length === 0) {
      pushToast({
        type: 'success',
        title: '导入成功',
        message: '已加载远程配置（无相对路径素材）',
        duration: 3500,
      });
      return;
    }

    busy.update({
      title: '加载远程素材',
      detail: `0 / ${localPaths.length}`,
      percent: 0,
    });
    const report = await fetchByPath(localPaths, baseUrl, (p) => {
      busy.update({
        detail: `${p.done} / ${p.total} · ${p.path.split('/').pop() || p.path}`,
        percent: (p.done / p.total) * 100,
      });
    });
    reportLoad(report, '加载远程素材');
  } catch (err) {
    pushToast({
      type: 'error',
      title: '导入失败',
      message: (err as Error).message || String(err),
    });
  } finally {
    busy.end();
  }
}

const onImportFileChosen = async (e: Event): Promise<void> => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  const isZip =
    /\.zip$/i.test(file.name) ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed';

  try {
    if (isZip) {
      await importFromZip(file);
    } else {
      await importFromJson(file);
    }
  } catch (err) {
    alert(`导入失败：${(err as Error).message}`);
  }
};

/** .json 单文件导入：原行为 + 自动尝试加载素材
 *
 * 加载素材的策略（按优先级）：
 * 1. **File System Access API**（Chromium 系桌面）：
 *    - 弹 confirm 询问用户是否授权一个目录（建议指向 .json 所在目录），
 *    - 用户授权后，按 meta 中引用的相对路径**精确读取**所需文件（不需要把整目录全加载）。
 *    - 用户取消授权 → 跳过素材加载，仅完成 meta 导入（用户后续可手工上传）。
 * 2. **不支持 FS Access API**（Firefox / Safari 等）：
 *    - 弹 confirm 询问用户是否选择一个目录，确认后用 `<input webkitdirectory>` 让其挑目录，
 *    - 整目录加载，按 meta 引用的路径过滤报告缺失项。
 *    - 用户取消 → 仅完成 meta 导入。
 *
 * 不再做 `fetchByPath` 兜底：相对路径在浏览器里没有"原始 .json 所在目录"的概念，
 * 用 dev server 根猜测命中率几乎为零，反而会刷出一堆 404 噪音。
 */
async function importFromJson(file: File): Promise<void> {
  const busy = beginBusy({
    title: '正在导入',
    detail: `读取 ${file.name}...`,
    percent: null,
  });
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      pushToast({ type: 'error', message: '导入失败：JSON 根必须是对象' });
      return;
    }
    // 纯 JSON 导入 → 清空 FileBundle（之前的本地文件登记跟新数据无关）
    // 本地导入没有"远程根目录"概念，重置 baseUrl=null（PreviewPanel 回落到 document.baseURI）
    FileBundle.clear();
    FileBundle.setAssetsBaseUrl(null);
    setMeta(parsed);

    const localPaths = collectLocalPathsInMeta(meta);
    if (localPaths.length === 0) {
      pushToast({
        type: 'success',
        message: `导入成功：${file.name}`,
        duration: 2500,
      });
      return;
    }

    // 暂时收起 busy，避免遮罩盖住浏览器自带的目录授权弹窗
    busy.update({ title: '等待选择素材目录', detail: '请在弹窗中授权 / 选择目录', percent: null });

    await loadAssetsForImportedMeta(file.name, localPaths, busy);
  } catch (err) {
    pushToast({
      type: 'error',
      title: '导入失败',
      message: (err as Error).message || String(err),
    });
  } finally {
    busy.end();
  }
}

/**
 * 导入 .json 后：让用户选择一个目录授权，然后按 meta 引用的相对路径加载素材。
 *
 * 参数 busy 是已经创建好的进度遮罩实例，本函数负责更新它的文案 / 进度。
 *
 * 行为分支：
 * - 浏览器支持 FS Access API → 先 confirm，确认后调 `pickDirectoryHandle` + `loadFromDirectoryHandle`
 * - 否则 → confirm 后用隐藏的 `<input webkitdirectory>` 让用户挑目录（loadFromFiles）
 * - 用户在任意环节取消 → 仅完成 meta 导入，提示"可后续手工补充"
 */
async function loadAssetsForImportedMeta(
  importedFileName: string,
  localPaths: string[],
  busy: ReturnType<typeof beginBusy>,
): Promise<void> {
  const fileCount = localPaths.length;

  if (isFileSystemAccessSupported()) {
    const ok = await confirmDialog({
      title: '加载本地素材',
      message:
        `检测到 ${importedFileName} 引用了 ${fileCount} 个本地素材。\n` +
        `由于浏览器无法直接读取你电脑上的文件，需要授权一个目录（建议选择 ${importedFileName} 所在目录）。\n\n` +
        `仅会读取配置中明确引用的文件，不会浏览其它内容。`,
      okText: '选择目录授权',
      cancelText: '稍后手动上传',
      variant: 'info',
    });
    if (!ok) {
      pushToast({
        type: 'info',
        title: '已跳过素材加载',
        message: '可在右侧属性面板手工上传所需素材',
        duration: 4000,
      });
      return;
    }

    let dirHandle: Awaited<ReturnType<typeof pickDirectoryHandle>> = null;
    try {
      dirHandle = await pickDirectoryHandle('read');
    } catch (err) {
      // 不支持 / SecurityError 等：降级到 webkitdirectory
      // eslint-disable-next-line no-console
      console.warn('[MetaEditor] pickDirectoryHandle 失败，降级 webkitdirectory：', err);
      await loadAssetsViaWebkitDirectory(localPaths, busy, true);
      return;
    }

    if (!dirHandle) {
      // 用户主动取消授权
      pushToast({
        type: 'info',
        title: '已跳过素材加载',
        message: '可在右侧属性面板手工上传所需素材',
        duration: 4000,
      });
      return;
    }

    busy.update({
      title: '加载本地素材',
      detail: `0 / ${fileCount}`,
      percent: 0,
    });
    const report = await loadFromDirectoryHandle(dirHandle, localPaths, (p) => {
      busy.update({
        detail: `${p.done} / ${p.total} · ${p.path.split('/').pop() || p.path}`,
        percent: (p.done / p.total) * 100,
      });
    });
    reportLoad(report, '加载素材');
    return;
  }

  // 浏览器不支持 FS Access API：弹提示并走 webkitdirectory 兜底
  const ok = await confirmDialog({
    title: '加载本地素材',
    message:
      `检测到 ${importedFileName} 引用了 ${fileCount} 个本地素材。\n` +
      `当前浏览器不支持目录授权 API（仅 Chrome / Edge 支持），需要你手动选择一个包含这些素材的目录。\n\n` +
      `选择目录后，浏览器会读取目录下所有文件（仅读到内存，不会上传到任何服务器）。`,
    okText: '选择目录',
    cancelText: '稍后手动上传',
    variant: 'info',
  });
  if (!ok) {
    pushToast({
      type: 'info',
      title: '已跳过素材加载',
      message: '可在右侧属性面板手工上传所需素材',
      duration: 4000,
    });
    return;
  }
  await loadAssetsViaWebkitDirectory(localPaths, busy, false);
}

/**
 * webkitdirectory 兜底：等待用户在隐藏 input 上选目录，再批量登记。
 *
 * Promise 在 input change 触发后 resolve；超过 60s 未操作或弹窗被关闭无法可靠探测，
 * 但 input 不消费时也无副作用——下次再触发会覆盖。
 *
 * @param fromAccessApiFallback 是否是从 FS Access API 失败降级而来（影响提示文案）
 */
async function loadAssetsViaWebkitDirectory(
  localPaths: string[],
  busy: ReturnType<typeof beginBusy>,
  fromAccessApiFallback: boolean,
): Promise<void> {
  const inputEl = assetsDirInputRef.value;
  if (!inputEl) {
    pushToast({ type: 'error', message: '内部错误：目录选择 input 未就绪' });
    return;
  }
  inputEl.value = '';

  // 用一个一次性的 change 监听把异步流程串起来
  const filesPromise = new Promise<FileList | null>((resolve) => {
    const handler = () => {
      inputEl.removeEventListener('change', handler);
      resolve(inputEl.files && inputEl.files.length > 0 ? inputEl.files : null);
    };
    inputEl.addEventListener('change', handler);
    inputEl.click();
  });

  busy.update({
    title: '等待选择素材目录',
    detail: fromAccessApiFallback ? '已降级到目录选择' : '请在弹窗中选择目录',
    percent: null,
  });

  const files = await filesPromise;
  if (!files) {
    pushToast({
      type: 'info',
      title: '已跳过素材加载',
      message: '可在右侧属性面板手工上传所需素材',
      duration: 4000,
    });
    return;
  }

  busy.update({
    title: '加载本地素材',
    detail: `处理 ${files.length} 个文件...`,
    percent: null,
  });
  const report = loadFromFiles(files, localPaths);
  reportLoad(report, '加载素材');
}

/** 加载素材目录：用户选一个目录，把里面的文件按相对路径登记到 FileBundle */
function doLoadAssetsDir(): void {
  if (isEmptyMeta.value) {
    pushToast({
      type: 'warn',
      message: '请先新建或导入项目，再加载素材目录',
    });
    return;
  }
  if (assetsDirInputRef.value) assetsDirInputRef.value.value = '';
  assetsDirInputRef.value?.click();
}

const onAssetsDirChosen = (e: Event): void => {
  const input = e.target as HTMLInputElement;
  if (!input.files || input.files.length === 0) return;
  const expected = collectLocalPathsInMeta(meta);
  const report = loadFromFiles(input.files, expected);
  reportLoad(report, '加载素材目录');
};

/**
 * 统一上报加载结果：
 * - 全部成功 → 绿色成功 toast
 * - 部分失败 → 黄色警告 toast，列出前若干条
 * - 全部失败 → 红色错误 toast
 *
 * 失败明细同时打印到 console，方便复制定位。
 */
function reportLoad(report: LoadReport, action: string): void {
  if (report.failed.length === 0 && report.succeeded.length > 0) {
    pushToast({
      type: 'success',
      title: `${action}成功`,
      message: `已加载 ${report.succeeded.length} 个素材文件`,
      duration: 3000,
    });
    return;
  }
  if (report.failed.length > 0) {
    // 控制台详细日志
    // eslint-disable-next-line no-console
    console.warn(
      `[MetaEditor] ${action} 部分失败：`,
      report.failed.map((f) => `${f.path} (${f.reason})`).join('\n'),
    );
    const sample = report.failed.slice(0, 3).map((f) => f.path).join('\n');
    const more = report.failed.length > 3 ? `\n...另有 ${report.failed.length - 3} 个` : '';
    const allFailed = report.succeeded.length === 0;
    pushToast({
      type: allFailed ? 'error' : 'warn',
      title: allFailed ? `${action}失败` : `${action}部分成功`,
      message:
        (allFailed
          ? `${report.failed.length} 个素材无法加载（详见 Console）：\n`
          : `成功 ${report.succeeded.length} 个，${report.failed.length} 个未找到：\n`) +
        sample +
        more,
      duration: 5500,
    });
  }
}

/**
 * .zip 项目包导入：
 * 1) 找到 zip 内的 `meta.json` 作为主配置
 * 2) 其它文件全部回填 FileBundle，路径 = zip 内相对路径
 * 3) FileBundle 中的路径形态应与 meta.json 内字段值一致（约定：相对路径）
 */
async function importFromZip(file: File): Promise<void> {
  const busy = beginBusy({
    title: '正在导入 zip',
    detail: `解析 ${file.name}...`,
    percent: 0,
  });
  try {
    // JSZip 的 loadAsync 也支持 onUpdate 回调，但只覆盖"读取/解压"阶段；
    // 我们后续 forEach 取每个文件 bytes 才是真正的解码工作，所以分两段进度统计。
    const zip = await JSZip.loadAsync(file);
    const metaEntry = zip.file('meta.json');
    if (!metaEntry) {
      pushToast({
        type: 'error',
        title: '导入失败',
        message: 'zip 包内未找到 meta.json',
      });
      return;
    }
    const metaText = await metaEntry.async('string');
    const parsed = JSON.parse(metaText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      pushToast({
        type: 'error',
        title: '导入失败',
        message: 'meta.json 根必须是对象',
      });
      return;
    }

    // 收集待解压的非 meta.json 条目（先 enumerate 出来，方便算总数 + 推进度）
    const pending: Array<{ relPath: string; entry: import('jszip').JSZipObject }> = [];
    zip.forEach((relPath, zipEntry) => {
      if (zipEntry.dir) return;
      if (relPath === 'meta.json') return;
      pending.push({ relPath, entry: zipEntry });
    });

    // 重置 FileBundle，再串行回填（串行比 Promise.all 慢一点但能精确推进度）
    // zip 导入没有"远程根目录"概念，重置 baseUrl=null
    FileBundle.clear();
    FileBundle.setAssetsBaseUrl(null);
    busy.update({ detail: `0 / ${pending.length}`, percent: 0 });
    for (let i = 0; i < pending.length; i++) {
      const { relPath, entry } = pending[i];
      const bytes = await entry.async('uint8array');
      FileBundle.register(relPath, bytes);
      busy.update({
        detail: `${i + 1} / ${pending.length} · ${relPath.split('/').pop() || relPath}`,
        percent: ((i + 1) / Math.max(pending.length, 1)) * 100,
      });
    }

    setMeta(parsed);
    pushToast({
      type: 'success',
      title: '导入成功',
      message: `已加载 ${pending.length} 个素材文件`,
      duration: 3000,
    });
  } catch (err) {
    pushToast({
      type: 'error',
      title: '导入 zip 失败',
      message: (err as Error).message || String(err),
    });
  } finally {
    busy.end();
  }
}

/**
 * 导出：
 * - 当存在被引用的本地文件 → 打成 zip（meta.json + 各子目录文件）
 * - 否则 → 单文件 .json 下载（保持轻量场景的体验）
 *
 * 文件路径约定：meta 中字段值（如 collision.url='collision/x.glb'）即为 zip 内的相对路径，
 * FileBundle 的 key 与之一一对应，导出时仅打包 meta 中"实际引用到"的本地文件，
 * 不再被引用的孤儿文件会被 GC（不进 zip）。
 *
 * **UI 锁定**：zip 模式下打包是异步的，期间用 BusyOverlay 锁住 UI，避免用户继续编辑导致打包内容前后不一致。
 */
async function doExport(): Promise<void> {
  if (isEmptyMeta.value) {
    pushToast({
      type: 'warn',
      message: '当前没有可导出的数据，请先新建或导入项目',
    });
    return;
  }

  // 必填校验：在生成 snapshot 前跑一次，告诉用户有哪些字段没填。
  // 失败时弹 confirm 让用户选择 "继续导出" / "取消修复"——校验是提示性的，
  // 不强制阻塞（用户可能就是想导出半成品备份）。
  const report = validateRequiredFields(meta, rules.value);
  if (!report.ok) {
    const lines: string[] = [];
    if (report.violations.length > 0) {
      lines.push('· ' + report.violations.join('\n· '));
    }
    if (report.missing.length > 0) {
      const sample = report.missing.slice(0, 8);
      lines.push(
        ...sample.map((m) => `· ${m.widgetId}: ${m.label}（${m.absPath}）`),
      );
      if (report.missing.length > sample.length) {
        lines.push(`...另有 ${report.missing.length - sample.length} 项必填字段未填`);
      }
    }
    const proceed = await confirmDialog({
      title: '导出前检查：存在未配置的必填项',
      message:
        `以下字段是 SDK 渲染场景所必需的，但当前 meta 中缺失：\n\n${lines.join('\n')}\n\n` +
        `继续导出会得到一份"半成品"配置，SDK 加载时会报错。建议先回属性面板补齐再导出。`,
      okText: '仍然导出',
      cancelText: '回去补齐',
      variant: 'warn',
    });
    if (!proceed) return;
  }

  const snapshot = JSON.parse(JSON.stringify(meta));
  const fileName = `${(snapshot.name || 'meta').toString().trim() || 'meta'}`;

  // 收集 meta 实际引用到的本地路径（避免把已删除字段对应的孤儿文件也打进去）
  const referenced = collectLocalPathsInMeta(snapshot);
  const referencedExisting = referenced.filter((p) => FileBundle.has(p));
  const missing = referenced.filter((p) => !FileBundle.has(p));

  if (referencedExisting.length === 0) {
    // 纯远程 / 无本地文件登记：单 .json 下载（同步快操作，不需要进度条）
    downloadBlob(
      JSON.stringify(snapshot, null, 2),
      `${fileName}.json`,
      'application/json;charset=utf-8',
    );
    if (missing.length > 0) {
      pushToast({
        type: 'warn',
        title: '已导出 JSON（不含素材）',
        message: `检测到 ${missing.length} 个本地素材引用未加载，导出仅含 meta.json`,
        duration: 6000,
      });
    } else {
      pushToast({
        type: 'success',
        message: `已导出 ${fileName}.json`,
        duration: 2500,
      });
    }
  } else {
    // 含本地文件：打 zip（耗时操作，锁 UI + 显示进度）
    await exportAsZip(snapshot, referencedExisting, fileName);
    const tip =
      missing.length > 0
        ? `已打包 ${referencedExisting.length} 个素材，仍有 ${missing.length} 个未加载（详见 Console）`
        : `已打包 ${referencedExisting.length} 个素材`;
    if (missing.length > 0) {
      // eslint-disable-next-line no-console
      console.warn('[MetaEditor] 导出 zip 中缺失的素材路径：', missing);
    }
    pushToast({
      type: missing.length > 0 ? 'warn' : 'success',
      title: `已导出 ${fileName}.zip`,
      message: tip,
      duration: 3500,
    });
  }

  // 导出 == 落地保存：重置 dirty 基准
  pristineSnapshot.value = JSON.stringify(meta);
}

/**
 * 用 JSZip 把 meta.json + 所有被引用的本地文件打包下载。
 *
 * 进度阶段：
 * 1) 写入 meta.json + 各文件条目（瞬时，进度从 0 → 5）
 * 2) `zip.generateAsync` 生成 blob（耗时，由 onUpdate 回调推 5 → 95）
 * 3) Blob 生成完毕到触发下载（95 → 100）
 *
 * 期间用 BusyOverlay 锁 UI，try/finally 确保异常时也能释放。
 *
 * **进度平滑**：JSZip 对小文件 / 已压缩资源（splat/glb 等）的 onUpdate 触发非常稀疏，
 * 容易出现"卡在 37% 然后直接 100%"的视觉错觉。这里用一个 setInterval 平滑器：
 * - onUpdate 拿到真实进度 → 作为"目标值"
 * - 平滑器每 50ms 把显示进度向目标值靠拢（每步最多 +1.5）
 * - 这样视觉上始终是连续过渡，不影响真实完成时机（完成后强制拉满）
 */
async function exportAsZip(
  snapshot: Record<string, any>,
  paths: string[],
  fileName: string,
): Promise<void> {
  const busy = beginBusy({
    title: '正在导出 zip',
    detail: '准备文件...',
    percent: 0,
  });

  // 进度平滑器：targetPercent 是 onUpdate 给的真值，displayPercent 是 UI 显示值
  let targetPercent = 5;
  let displayPercent = 0;
  let currentFileLabel = '准备文件...';
  const smoother = window.setInterval(() => {
    if (displayPercent < targetPercent) {
      // 距离越远走得越快，但单次最多 +1.5%，保持视觉平滑
      const gap = targetPercent - displayPercent;
      const step = Math.min(1.5, Math.max(0.3, gap * 0.15));
      displayPercent = Math.min(targetPercent, displayPercent + step);
      busy.update({ detail: currentFileLabel, percent: displayPercent });
    }
  }, 50);

  try {
    const zip = new JSZip();
    zip.file('meta.json', JSON.stringify(snapshot, null, 2));

    for (const path of paths) {
      const entry = FileBundle.get(path);
      if (!entry) continue;
      // zip 内路径用规范化形式（不带前导 ./ 或 /），避免不同打包工具的兼容问题。
      // meta.json 中字段值保持用户原样写法（含 ./），下次解压时 FileBundle.normalizePath 让两边对齐。
      const zipPath = FileBundle.normalizePath(path);
      zip.file(zipPath, entry as Blob | Uint8Array);
    }

    targetPercent = 5;
    currentFileLabel = '压缩中...';

    const blob = await zip.generateAsync(
      {
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      },
      (metadata) => {
        // metadata.percent 是 0-100；映射到 5-95 区间，给前置和收尾各留 5%
        targetPercent = 5 + (metadata.percent / 100) * 90;
        currentFileLabel = metadata.currentFile
          ? `压缩中：${metadata.currentFile.split('/').pop() || metadata.currentFile}`
          : '压缩中...';
      },
    );

    // 压缩已完成 → 把目标拉到 95；后面触发下载再拉满 100
    targetPercent = 95;
    currentFileLabel = '触发下载...';

    // 下载
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    // 强制拉满（停止平滑器后立即推到 100，避免最后还卡几个百分点）
    targetPercent = 100;
    displayPercent = 100;
    busy.update({ detail: '完成', percent: 100 });
  } finally {
    window.clearInterval(smoother);
    busy.end();
  }
}

/** 触发浏览器下载（纯文本/单文件场景） */
function downloadBlob(content: string, fileName: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 收集 meta 中"应当作为本地素材打包"的字符串值。
 *
 * **严格基于 rules 的字段声明**：只扫描那些在 widget-schemas 中显式标记了 `bundleDir` 的
 * FieldUrl 字段。其它字符串字段（无论看起来多像路径）一律不参与打包，避免把：
 *
 * - npc 名字（`'默认相机'`、`'去看看'`）
 * - 模型 url（如果用户填了相对路径但该字段未声明 bundleDir）
 * - 按钮文案、提示语
 *
 * 当成"本地素材"误打包。
 *
 * 当前规则中标记 bundleDir 的字段（可在 widget-schemas.ts 中检索 `bundleDir:`）：
 * - `collision.url`
 * - `gaussianSplatting.singleSceneConfigPath`
 * - `gaussianSplatting.regionReplaceConfigPath`
 *
 * 未来需要扩展时，只要在 widget-schemas.ts 增加 `bundleDir` 即可，本函数零改动。
 *
 * @returns 唯一化后的本地路径列表（去重）
 */
function collectLocalPathsInMeta(value: any): string[] {
  // 1) 从 rules 反查所有 bundle 字段的"绝对路径"
  const bundleAbsPaths: string[] = [];
  collectBundleFieldPaths(rules.value.widgets, '', bundleAbsPaths);

  // 2) 按这些绝对路径取值
  const out: string[] = [];
  const seen = new Set<string>();
  for (const absPath of bundleAbsPaths) {
    const v = getByPath(value, absPath);
    if (typeof v === 'string' && FileBundle.isLocalPath(v)) {
      // 用 normalize 后的 path 做唯一化键，避免 './x' 和 'x' 重复
      const key = FileBundle.normalizePath(v);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(v);
      }
    }
  }
  return out;
}

/**
 * 递归遍历 widget schema，收集所有标记了 bundleDir 的 FieldUrl 字段的绝对路径。
 *
 * 绝对路径 = `widget.rootPath` + `field.path` 拼接（中间用 `.`）。
 * 注意 array/group 内部的 FieldUrl 也会被包含——递归 children/itemSchema。
 */
function collectBundleFieldPaths(
  widgets: WidgetSchema[],
  _basePath: string,
  out: string[],
): void {
  for (const w of widgets) {
    if (!w.fields) continue;
    walkFields(w.fields, w.rootPath || '', out);
  }
}

function walkFields(fields: any[], basePath: string, out: string[]): void {
  for (const f of fields) {
    if (!f || typeof f !== 'object') continue;
    const fPath = f.path || '';
    const abs = joinPath(basePath, fPath);

    if (f.type === 'url' && f.bundleDir) {
      out.push(abs);
    } else if (f.type === 'group' && Array.isArray(f.children)) {
      walkFields(f.children, abs, out);
    }
    // array.itemSchema 暂不参与（当前 3 个 bundleDir 字段都不在数组里；
    // 未来若有数组内的 bundle 字段，需要按 'arr[0].field' / 'arr[1].field' 展开实例）
  }
}

function joinPath(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return `${a}.${b}`;
}

/**
 * "是否丢弃未保存内容"防呆。
 *
 * 触发条件：仅当 isDirty（meta 相对 pristine 快照有变更）时弹自定义 Confirm 对话框。
 * - 空白态 / 加载后未编辑：直接放行不打扰
 * - 真实有改动：弹 ConfirmDialog（异步等待用户决策）
 *
 * 使用 confirmDialog（自定义对话框）而不是 window.confirm 的原因：
 * - 视觉与编辑器暗色主题一致，居中显示，焦点自动落在"确定"按钮
 * - Esc / Enter 键支持
 * - 浏览器原生 confirm 在某些设备上"阻止后续脚本"行为不一致
 */
async function confirmDiscardIfDirty(title: string, message: string): Promise<boolean> {
  if (!isDirty.value) return true;
  return confirmDialog({
    title,
    message,
    okText: '继续',
    cancelText: '取消',
    variant: 'danger',
  });
}

/**
 * 浏览器关闭/刷新页面时的防丢提示。
 *
 * 使用 beforeunload 标准事件：现代浏览器要求同时设置 preventDefault() 和 returnValue
 * 才会显示原生确认弹窗（文案由浏览器决定，不能自定义；我们只决定是否提醒）。
 *
 * 注意：returnValue 在标准上已 deprecated，但所有主流浏览器（Chrome/Firefox/Safari/Edge）
 * 仍要求这个属性才会显示提示——是事实标准。这里 ts-ignore 抑制弃用警告。
 */
const onBeforeUnload = (e: BeforeUnloadEvent) => {
  if (isDirty.value) {
    e.preventDefault();
    // returnValue 已 deprecated 但浏览器仍要求设置才显示弹窗，是事实标准
    // eslint-disable-next-line @typescript-eslint/no-deprecated, deprecation/deprecation
    e.returnValue = '';
  }
};
</script>

<style scoped>
.meta-editor {
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(ellipse 800px 400px at 20% 10%, rgba(99, 102, 241, 0.04) 0%, transparent 60%),
    radial-gradient(ellipse 600px 600px at 100% 100%, rgba(168, 85, 247, 0.03) 0%, transparent 60%),
    var(--me-bg-base);
}

.editor-body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.left-panel {
  /* 宽度由 inline style 控制（受 Splitter 拖拽 + localStorage 影响） */
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--me-border);
  background: var(--me-bg-elevated);
  min-height: 0;
  min-width: 0;
}

.left-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.scene-pane {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.scene-tree-wrap {
  /* 高度由 inline style 控制；不允许 shrink */
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.property-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.preview-wrap {
  flex: 1;
  display: flex;
  min-width: 0;
  overflow: hidden;
}
</style>
