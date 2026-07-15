<!--
  @changelog
  | 版本   | 变更说明                                                                       |
  | v0.8.0 | 通用 Schema 渲染器：根据 FieldDef 自动选择控件                                |
  | v0.9.0 | 接入 icon-registry（字符串图标）+ infer 兜底（无 children/itemSchema 自动推断）|
  | v0.9.1 | 嵌套 group/auto-object 自动用 level-2（带左色条），depth 驱动                 |
  | v0.9.4 | 规则 + 兜底合并：schema 已声明字段优先；数据中未声明的 key 用 infer 自动追加   |
  | v0.9.8 | array 字段支持 defaultItem / emptyDefault：新增按钮与空状态按钮接通就地 mutate |
  | v1.0.0 | 双向绑定：每层维护 basePath，emit('change', absPath, value) 单向上抛到顶层    |
  | v1.0.1 | 数组项支持删除（CollapseSection extra slot）+ array push/splice 改 emit       |
  | v1.1.0 | 占位行模式：字段在 meta 中缺失时渲染"+ 添加"占位；可选字段已添加后支持"− 移除"；必选字段 label 加红 *；导入的配置不再被静默写入默认值 |
  | v1.1.1 | 占位行 label/hint 对齐已配置字段格式：label 同行展示原字段路径（如 `transform.position`）+ 类型/格式提示（如 `[X, Y, Z]`、`px`），第二行只保留"必填/可选 + 未配置"状态 |
  | v1.1.2 | 占位行 path/hint 去重：当 hint 与 path（或其叶子段）一致时仅展示一次，避免出现 "singleSceneConfigPath singleSceneConfigPath" 类重复 |
  | v1.1.3 | 数组项删除按钮风格对齐 FieldRow.field-remove-btn：Trash2 改为 X 图标 18px、默认隐形、CollapseSection header hover 才显出、浅红 hover 背景 |
  /@changelog

  @author v_weiqinlin

  ## 用法

  <SchemaRenderer
    :fields="schema.fields"
    :data="metaJson"
    :base-path="''"
    @change="(absPath, value) => setByPath(meta, absPath, value)"
    @array-push="(arrPath, item) => meta...push(item)"
    @array-remove="(arrPath, idx) => meta...splice(idx, 1)"
  />

  ## 路径系统

  每个 field.path 是相对当前作用域的相对路径（相对 props.data）。
  渲染层维护 `basePath` 表示"props.data 相对 root meta 的绝对路径"，
  emit 时拼接 `joinPath(basePath, field.path)` 即得绝对路径。

  - 顶层 widget：basePath="" + field.path="name"           → 绝对 path "name"
  - group 'transform'：basePath="initial.player.transform" + field.path="position" → "initial.player.transform.position"
  - array 第 i 项：basePath="zones[0]" + field.path="model" → "zones[0].model"

  ## 占位行 vs 编辑控件

  v1.1.0 起，每个字段在 meta 中"是否存在"决定渲染形态：

  - **存在**：渲染对应的编辑控件（保持原行为）；可选字段右侧多一个"− 移除"按钮
  - **不存在**：渲染占位行，灰色淡显的字段名 + "+ 添加"按钮
    - 必选字段（required: true）：占位行用红色边框 + 标记"必填"
    - 可选字段：占位行用虚线边框 + 中性色

  这避免了导入的 .json 被编辑器静默写入默认值，也避免了新建场景时面板里堆满"看起来已配置"的伪默认值。
-->
<template>
  <template v-for="(field, idx) in fields" :key="idx">
    <!-- 不可见字段直接跳过 -->
    <template v-if="!field.visible || field.visible(rootMeta)">
      <!-- 占位行：字段在数据中缺失时显示，点击"+ 添加"才会真正写入 defaultValue 并切换为编辑态 -->
      <div
        v-if="!isFieldPresent(field)"
        class="placeholder-row"
        :class="{ 'is-required': !!field.required }"
      >
        <div class="placeholder-info">
          <!-- 第一行：与 FieldRow 对齐 —— 中文 label + 红 * + 等宽字体的路径/格式提示 -->
          <div class="placeholder-header">
            <span class="placeholder-label">
              {{ field.label }}
              <span v-if="field.required" class="required-mark" title="必填字段">*</span>
            </span>
            <span class="placeholder-fieldhint me-mono">
              {{ placeholderHint(field) }}
            </span>
          </div>
          <!-- 第二行：仅状态说明 -->
          <span class="placeholder-status">
            {{ field.required ? '必填字段，请添加' : '可选字段，未配置' }}
          </span>
        </div>
        <button
          class="placeholder-add-btn"
          :class="{ 'is-required': !!field.required }"
          @click="onAddField(field)"
        >
          <Plus :size="12" :stroke-width="2.5" />
          <span>添加</span>
        </button>
      </div>

      <template v-else>
      <!-- text -->
      <FieldRow
        v-if="field.type === 'text'"
        :label="field.label"
        :hint="field.hint"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <input
          class="me-input"
          type="text"
          :value="resolve(field.path) ?? ''"
          :placeholder="(field as any).placeholder || ''"
          :disabled="field.disabled"
          @input="onLeafInput(field.path, ($event.target as HTMLInputElement).value)"
        />
      </FieldRow>

      <!-- textarea -->
      <FieldRow
        v-else-if="field.type === 'textarea'"
        :label="field.label"
        :hint="field.hint"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <textarea
          class="me-input"
          :rows="(field as any).rows || 2"
          :value="resolve(field.path) ?? ''"
          :placeholder="(field as any).placeholder || ''"
          @input="onLeafInput(field.path, ($event.target as HTMLTextAreaElement).value)"
        ></textarea>
      </FieldRow>

      <!-- url -->
      <FieldRow
        v-else-if="field.type === 'url'"
        :label="field.label"
        :hint="field.hint"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <UrlField
          :mode="urlMode(resolve(field.path))"
          :value="resolve(field.path) ?? ''"
          :mode-name="`${baseId}-${field.path.replace(/[\.\[\]]/g, '_')}`"
          :placeholder="(field as any).placeholder || 'https://...'"
          :bundle-dir="(field as any).bundleDir"
          :accept="(field as any).accept"
          @update:value="onLeafInput(field.path, $event)"
        />
        <div v-if="(field as any).urlMode === 'remote-only'" class="alert alert-warning">
          <AlertTriangle :size="13" />
          <span>{{ field.label }} 仅支持远程 URL，不支持本地文件上传</span>
        </div>
      </FieldRow>

      <!-- color -->
      <FieldRow
        v-else-if="field.type === 'color'"
        :label="field.label"
        :hint="field.hint"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <ColorPicker
          :model-value="String(resolve(field.path) ?? '#ffffff')"
          @update:model-value="onLeafInput(field.path, $event)"
        />
      </FieldRow>

      <!-- select -->
      <FieldRow
        v-else-if="field.type === 'select'"
        :label="field.label"
        :hint="field.hint"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <MeSelect
          :model-value="String(resolve(field.path) ?? (field as any).options?.[0]?.value ?? '')"
          :options="(field as any).options"
          @update:model-value="onLeafInput(field.path, $event)"
        />
      </FieldRow>

      <!-- number -->
      <FieldRow
        v-else-if="field.type === 'number'"
        :label="field.label"
        :hint="field.hint"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <input
          :class="['me-input', (field as any).monoFont !== false ? 'me-input-mono' : '']"
          type="number"
          :value="resolve(field.path) ?? 0"
          :step="(field as any).step ?? 1"
          :min="(field as any).min"
          :max="(field as any).max"
          :disabled="field.disabled"
          @input="onNumberInput(field.path, ($event.target as HTMLInputElement).value)"
        />
      </FieldRow>

      <!-- slider -->
      <SliderRow
        v-else-if="field.type === 'slider'"
        :label="field.label"
        :hint="field.hint"
        :value="Number(resolve(field.path) ?? (field as any).min ?? 0)"
        :min="(field as any).min"
        :max="(field as any).max"
        :step="(field as any).step ?? 1"
        :suffix="(field as any).suffix || ''"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
        @update:value="onLeafInput(field.path, $event)"
      />

      <!-- switch -->
      <FieldRow
        v-else-if="field.type === 'switch'"
        :label="field.label"
        :hint="field.hint"
        :inline="field.inline !== false"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <label class="me-switch">
          <input
            type="checkbox"
            :checked="!!resolve(field.path)"
            @change="onLeafInput(field.path, ($event.target as HTMLInputElement).checked)"
          />
          <span class="me-switch-slider"></span>
        </label>
      </FieldRow>

      <!-- vec3 -->
      <FieldRow
        v-else-if="field.type === 'vec3'"
        :label="field.label"
        :hint="field.hint"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <Vec3Input
          :values="vec3Arr(resolve(field.path))"
          :step="(field as any).step ?? 0.1"
          :labels="(field as any).axisLabels || 'X,Y,Z'"
          @update:values="onVec3Update(field.path, $event)"
        />
      </FieldRow>

      <!-- group：嵌套折叠组（顶层 level=1 卡片，嵌套 level=2 列表项+左色条） -->
      <CollapseSection
        v-else-if="field.type === 'group'"
        :title="field.label"
        :icon="resolveIcon((field as any).icon)"
        :color="(field as any).color || autoGroupColor(depth)"
        :level="depth >= 1 ? 2 : 1"
        :expanded="(field as any).defaultExpanded ?? !!resolve(field.path)"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <!-- enableable: 显示启用 checkbox -->
        <div
          v-if="(field as any).enableableBy"
          class="checkbox-line"
        >
          <label class="me-checkbox">
            <input
              type="checkbox"
              :checked="!!resolve(field.path)"
              @change="onGroupEnabledChange(field, ($event.target as HTMLInputElement).checked)"
            />
            启用{{ field.label }}
          </label>
        </div>
        <!-- 子字段：仅当启用时渲染（children 缺省时由 infer 兜底） -->
        <SchemaRenderer
          v-if="!((field as any).enableableBy) || !!resolve(field.path)"
          :fields="resolveChildren(field)"
          :data="resolve(field.path) || {}"
          :base-id="`${baseId}-${field.path}`"
          :base-path="joinPath(basePath, field.path)"
          :root-meta="rootMeta"
          :depth="depth + 1"
          @change="(p, v) => emit('change', p, v)"
          @array-push="(p, item) => emit('array-push', p, item)"
          @array-remove="(p, i) => emit('array-remove', p, i)"
        />
      </CollapseSection>

      <!-- array：数组类字段（itemSchema 缺省时由 infer 兜底） -->
      <template v-else-if="field.type === 'array'">
        <ListHeader
          :label="(field as any).listLabel"
          :count="Array.isArray(resolve(field.path)) ? resolve(field.path).length : 0"
          @add="onArrayAdd(field)"
        />
        <div
          v-if="!resolve(field.path)?.length"
          class="empty-list"
        >
          <span>{{ (field as any).emptyText || '暂无数据' }}</span>
          <button
            v-if="(field as any).emptyDefault"
            class="empty-default-btn"
            @click="onArrayEmptyDefault(field)"
          >
            <Plus :size="12" :stroke-width="2.5" />
            <span>{{ (field as any).emptyDefaultLabel || '添加默认配置' }}</span>
          </button>
        </div>
        <CollapseSection
          v-for="(item, i) in (resolve(field.path) || [])"
          :key="i"
          :title="resolveItemTitle(field, Number(i), item)"
          :level="2"
          :color="(field as any).itemColor ? (field as any).itemColor(Number(i), item) : '#a1a1aa'"
          :expanded="Number(i) === 0"
        >
          <!-- 标题栏右侧的删除按钮（通过 actions slot）；风格对齐 FieldRow 的 field-remove-btn —— X 图标 + 父行 hover 才显出 + 浅红 hover -->
          <template #actions>
            <button
              class="item-delete-btn"
              title="删除该项"
              @click.stop="onArrayRemove(field, Number(i))"
            >
              <X :size="12" />
            </button>
          </template>

          <SchemaRenderer
            :fields="resolveItemSchema(field, item)"
            :data="item"
            :base-id="`${baseId}-${field.path}[${i}]`"
            :base-path="joinPath(basePath, `${field.path}[${i}]`)"
            :root-meta="rootMeta"
            :depth="depth + 1"
            @change="(p, v) => emit('change', p, v)"
            @array-push="(p, item2) => emit('array-push', p, item2)"
            @array-remove="(p, ii) => emit('array-remove', p, ii)"
          />
        </CollapseSection>
      </template>

      <!-- auto-object：自动遍历对象字段（如 gaussianSplats3DOption 这种动态字段） -->
      <CollapseSection
        v-else-if="field.type === 'auto-object'"
        :title="field.label"
        :color="(field as any).color || autoGroupColor(depth)"
        :level="depth >= 1 ? 2 : 1"
        :expanded="(field as any).defaultExpanded ?? false"
        :required="!!field.required"
        :removable="isFieldRemovable(field)"
        @remove="onRemoveField(field)"
      >
        <FieldRow
          v-for="(v, k) in (resolve(field.path) || {})"
          :key="String(k)"
          :label="String(k)"
          :hint="typeof v"
          inline
        >
          <label v-if="typeof v === 'boolean'" class="me-switch">
            <input
              type="checkbox"
              :checked="v"
              @change="onAutoObjectInput(field.path, String(k), ($event.target as HTMLInputElement).checked)"
            />
            <span class="me-switch-slider"></span>
          </label>
          <input
            v-else-if="typeof v === 'number'"
            class="me-input me-input-mono"
            type="number"
            style="width: 120px"
            :value="v"
            @input="onAutoObjectNumberInput(field.path, String(k), ($event.target as HTMLInputElement).value)"
          />
          <input
            v-else
            class="me-input"
            type="text"
            style="width: 160px"
            :value="String(v)"
            @input="onAutoObjectInput(field.path, String(k), ($event.target as HTMLInputElement).value)"
          />
        </FieldRow>
      </CollapseSection>
      </template>
    </template>
  </template>
</template>

<script setup lang="ts">
import { AlertTriangle, Plus, X } from 'lucide-vue-next';
import FieldRow from './FieldRow.vue';
import SliderRow from './SliderRow.vue';
import Vec3Input from './Vec3Input.vue';
import UrlField from './UrlField.vue';
import ColorPicker from './ColorPicker.vue';
import MeSelect from './MeSelect.vue';
import CollapseSection from './CollapseSection.vue';
import ListHeader from './ListHeader.vue';
import type { FieldDef } from '../schema/types';
import { inferField, inferFieldsFromObject, isPlainObject } from '../schema/infer';
import { resolveIcon } from '../schema/icon-registry';
import { joinPath } from '../schema/path-utils';

const props = withDefaults(
  defineProps<{
    fields: FieldDef[];
    /** 当前作用域的数据对象（顶层 = 整个 meta，嵌套时 = group/array item 的数据） */
    data: any;
    /** 当前作用域相对 root meta 的绝对路径前缀（用于双向绑定写回时拼绝对路径） */
    basePath?: string;
    /** 唯一前缀（用于 input name 等去重） */
    baseId?: string;
    /** 根 meta 数据（用于 visible 函数判断字段是否显示，避免子组件取不到全局） */
    rootMeta?: any;
    /** 渲染深度（顶层=0，每层 group/array 子渲染 +1）— 用于决定嵌套 group 用 level-1 还是 level-2 */
    depth?: number;
  }>(),
  { baseId: 'sr', basePath: '', rootMeta: undefined, depth: 0 },
);

const emit = defineEmits<{
  /** 叶子字段变更：absPath = 相对 root meta 的完整路径，value = 新值 */
  (e: 'change', absPath: string, value: unknown): void;
  /** 数组追加：arrAbsPath = 数组相对 root meta 的绝对路径，item = 新元素 */
  (e: 'array-push', arrAbsPath: string, item: unknown): void;
  /** 数组移除：arrAbsPath = 数组绝对路径，index = 待删除项索引 */
  (e: 'array-remove', arrAbsPath: string, index: number): void;
}>();

/** 路径解析（相对路径）：'transform.position' → data.transform.position */
const resolve = (path: string): any => {
  if (!path) return props.data;
  const parts = path.split('.');
  let cur = props.data;
  for (const p of parts) {
    if (cur == null) return undefined;
    // 支持数组索引语法 path[0]
    const m = p.match(/^(\w+)\[(\d+)\]$/);
    if (m) {
      cur = cur[m[1]]?.[Number(m[2])];
    } else {
      cur = cur[p];
    }
  }
  return cur;
};

/** url 模式判断 */
const urlMode = (u: any): 'remote' | 'local' => {
  if (!u || typeof u !== 'string') return 'remote';
  return /^https?:\/\//i.test(u) ? 'remote' : 'local';
};

/** Vec3 转换：兼容 [n,n,n] / {x,y,z} 两种数据形态 */
const vec3Arr = (v: any): number[] => {
  if (!v) return [0, 0, 0];
  if (Array.isArray(v)) return [Number(v[0] ?? 0), Number(v[1] ?? 0), Number(v[2] ?? 0)];
  return [Number(v.x ?? 0), Number(v.y ?? 0), Number(v.z ?? 0)];
};

/** 把当前作用域内的相对 path 拼成绝对路径 */
const absPathOf = (relPath: string): string => joinPath(props.basePath, relPath);

/** 通用叶子字段写回 */
const onLeafInput = (relPath: string, value: unknown): void => {
  emit('change', absPathOf(relPath), value);
};

/** 数字字段：空串视为 0；非数字保留原值（不 emit） */
const onNumberInput = (relPath: string, raw: string): void => {
  if (raw === '') {
    emit('change', absPathOf(relPath), 0);
    return;
  }
  const n = Number(raw);
  if (Number.isNaN(n)) return;
  emit('change', absPathOf(relPath), n);
};

/**
 * Vec3 写回：保持原数据形态。
 * - 当前数据是数组 → emit 数组
 * - 当前数据是 {x,y,z} 对象 → emit 对象
 * - 当前数据缺失 → 默认按数组形态写回
 */
const onVec3Update = (relPath: string, next: number[]): void => {
  const cur = resolve(relPath);
  let toWrite: any;
  if (cur && !Array.isArray(cur) && typeof cur === 'object') {
    toWrite = { x: next[0], y: next[1], z: next[2] };
  } else {
    toWrite = [next[0], next[1], next[2]];
  }
  emit('change', absPathOf(relPath), toWrite);
};

/** auto-object 字段写回：路径为 `field.path.subKey` */
const onAutoObjectInput = (parentRelPath: string, subKey: string, value: unknown): void => {
  const rel = parentRelPath ? `${parentRelPath}.${subKey}` : subKey;
  emit('change', absPathOf(rel), value);
};

const onAutoObjectNumberInput = (parentRelPath: string, subKey: string, raw: string): void => {
  if (raw === '') return onAutoObjectInput(parentRelPath, subKey, 0);
  const n = Number(raw);
  if (Number.isNaN(n)) return;
  onAutoObjectInput(parentRelPath, subKey, n);
};

/**
 * group 启用复选框切换：
 * - 勾选 → 写入 {} 让 enableableBy 通过
 * - 取消 → 写入 undefined（实际由上层 setByPath 处理；为简单起见这里直接 emit undefined）
 */
const onGroupEnabledChange = (field: any, checked: boolean): void => {
  emit('change', absPathOf(field.path), checked ? {} : undefined);
};

/** 合并：用规则字段为主，未在规则中声明的实际数据 key 用 infer 兜底追加 */
const mergeWithInferred = (declared: FieldDef[], data: any): FieldDef[] => {
  if (!isPlainObject(data)) return declared;
  if (!declared.length) return inferFieldsFromObject(data);

  const declaredTopKeys = new Set<string>();
  for (const f of declared) {
    const top = (f.path || '').split(/[.[]/)[0];
    if (top) declaredTopKeys.add(top);
  }

  const extras: FieldDef[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (!declaredTopKeys.has(k)) extras.push(inferField(k, v));
  }
  return [...declared, ...extras];
};

/** group: 解析 children；缺省时按当前路径数据自动推断；声明了仍合并兜底 */
const resolveChildren = (field: any): FieldDef[] => {
  const data = resolve(field.path);
  const declared: FieldDef[] = Array.isArray(field.children) ? field.children : [];
  return mergeWithInferred(declared, data);
};

/** array: itemTitle 缺省时用 "key[i]" 兜底 */
const resolveItemTitle = (field: any, i: number, item: any): string => {
  if (typeof field.itemTitle === 'function') return field.itemTitle(i, item);
  const key = field.path || field.label || 'item';
  const hint = item?.name || item?.label || item?.id;
  return `${key}[${i}]${hint ? ' — ' + hint : ''}`;
};

/** array: itemSchema 缺省时按第一项自动推断；声明了仍合并兜底 */
const resolveItemSchema = (field: any, item: any): FieldDef[] => {
  const declared: FieldDef[] = Array.isArray(field.itemSchema) ? field.itemSchema : [];
  return mergeWithInferred(declared, item);
};

/** ListHeader 的"新增"按钮：emit('array-push') 让上层往数组追加一项 */
const onArrayAdd = (field: any): void => {
  const item =
    typeof field.defaultItem === 'function' ? field.defaultItem() : {};
  emit('array-push', absPathOf(field.path), item);
};

/** 空状态"添加默认配置"按钮：push emptyDefault()（与 onArrayAdd 区分语义） */
const onArrayEmptyDefault = (field: any): void => {
  if (typeof field.emptyDefault !== 'function') return;
  emit('array-push', absPathOf(field.path), field.emptyDefault());
};

/** 数组项删除按钮 */
const onArrayRemove = (field: any, index: number): void => {
  emit('array-remove', absPathOf(field.path), index);
};

/** 自动推断 group/auto-object 缺省颜色（按嵌套深度循环色板） */
const AUTO_GROUP_COLORS = ['#60a5fa', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#fb923c'];
const autoGroupColor = (depth: number): string =>
  AUTO_GROUP_COLORS[depth % AUTO_GROUP_COLORS.length];

// ==================== 占位行 / 添加 / 移除 ====================

/**
 * 字段在当前数据中是否"存在"。
 *
 * 判定规则：
 * - 路径 resolve 出来不是 undefined 即视为"存在"
 * - 注意：null / 0 / false / '' 都视为存在（用户主动设置的"空值"）
 *
 * 数组类字段例外：长度 0 的数组也视为"存在"——因为用户可能就是想配空数组，
 * 占位行模式下点添加才会真正写入"[]"，写入后再 push 项目；这与"未配置数组"区分开。
 */
const isFieldPresent = (field: FieldDef): boolean => {
  const v = resolve(field.path);
  return v !== undefined;
};

/** 字段是否可移除（required 字段不可移除；其余字段已存在时可移除）
 *
 * 注：带 `enableableBy` 的 group（如 lighting.sky）会在 body 内也渲染一个"启用 xxx"
 * checkbox 来取消勾选 → 同样写入 undefined。两者位置不同（一个在 header、一个在 body），
 * 都保留：header − 按钮让用户在收起状态下也能一键移除，checkbox 让展开时有可视复选状态。
 */
const isFieldRemovable = (field: FieldDef): boolean => {
  if (field.required) return false;
  return isFieldPresent(field);
};

/**
 * 根据字段类型推断"+ 添加"按钮触发时写入的初值。
 *
 * 优先级：
 * 1. field.defaultValue 显式指定 → 直接用（深拷贝避免 schema 共享引用）
 * 2. 按 field.type 推断默认值
 *
 * group/array/auto-object 默认空容器：让占位 → 编辑切换后用户继续填写子字段。
 */
const inferDefaultValue = (field: FieldDef): unknown => {
  const f = field as any;
  if (Object.prototype.hasOwnProperty.call(f, 'defaultValue')) {
    // 深拷贝：避免不同字段共享同一引用（vec3 数组 / group 对象等）
    try {
      return JSON.parse(JSON.stringify(f.defaultValue));
    } catch {
      return f.defaultValue;
    }
  }
  switch (field.type) {
    case 'switch':
      return false;
    case 'number':
    case 'slider':
      return 0;
    case 'text':
    case 'textarea':
    case 'url':
    case 'color':
      return '';
    case 'select':
      return f.options?.[0]?.value ?? '';
    case 'vec3':
      return [0, 0, 0];
    case 'group':
      return {};
    case 'array':
      return [];
    case 'auto-object':
      return {};
    default:
      return undefined;
  }
};

/** "+ 添加" 按钮处理：把推断的默认值写入字段路径 */
const onAddField = (field: FieldDef): void => {
  const v = inferDefaultValue(field);
  if (v === undefined) return;
  emit('change', absPathOf(field.path), v);
};

/**
 * "− 移除" 按钮处理：emit value=undefined，由顶层 MetaEditor 的 onPropertyChange
 * 调用 removeAtPath 真正删除该字段（而非写 null/空值）。
 */
const onRemoveField = (field: FieldDef): void => {
  emit('change', absPathOf(field.path), undefined);
};

/**
 * 占位行的"字段路径 + 格式提示"——与 FieldRow 已配置字段的 hint 显示对齐。
 *
 * 输出形如：
 *   `transform.position [X, Y, Z]`   ← 同时有 path 和 hint，且不重复
 *   `singleSceneConfigPath`           ← schema 里把 hint 写成与字段名相同（如 hint='singleSceneConfigPath'），去重后只显示一次
 *   `rendererScale`                   ← 仅 path
 *
 * 注：field.path 是相对 basePath 的相对路径（不是叶子 key），但叶子字段层级很浅
 * 时 path 通常就是字段名本身（如 "turbidity"、"position"）；group/array 子项渲染时
 * basePath 会包含父级路径前缀。这里只展示 path（与 FieldRow 行为一致）。
 *
 * 去重规则：当 hint 字面与 path 完全一致或 hint 是 path 的最后一段（叶子 key）时，
 * 视为冗余，只展示 path；这是为了兼容历史 schema 把 hint 写成字段英文名的情况。
 */
const placeholderHint = (field: FieldDef): string => {
  const path = field.path || '';
  const h = (field.hint || '').trim();
  if (!path) return h;
  if (!h) return path;
  // 完全一致 → 仅展示一次
  if (h === path) return path;
  // path 含点（如 "transform.position"），hint 与最后一段相同（"position"）→ 同样视作冗余
  const leaf = path.split('.').pop();
  if (leaf && h === leaf) return path;
  return `${path} ${h}`;
};
</script>

<style scoped>
.checkbox-line {
  display: flex;
  align-items: center;
  padding: 4px 0;
}

.alert {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--me-radius);
  font-size: var(--me-fs-sm);
  margin-top: 4px;
  line-height: 1.5;
}

.alert-warning {
  background: var(--me-warning-bg);
  color: var(--me-warning);
  border: 1px solid rgba(245, 158, 11, 0.25);
}

.alert :deep(svg) {
  flex-shrink: 0;
  margin-top: 1px;
}

.empty-list {
  padding: 12px;
  text-align: center;
  font-size: var(--me-fs-sm);
  color: var(--me-text-5);
  background: var(--me-bg-input);
  border: 1px dashed var(--me-border);
  border-radius: var(--me-radius);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.empty-default-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 14px;
  font-size: var(--me-fs-sm);
  font-family: inherit;
  color: var(--me-primary-hover);
  background: var(--me-primary-bg);
  border: 1px solid var(--me-primary);
  border-radius: var(--me-radius);
  cursor: pointer;
  transition: all var(--me-trans-fast);
}

.empty-default-btn:hover {
  background: var(--me-primary);
  color: #fff;
}

textarea.me-input {
  resize: vertical;
  min-height: 50px;
  font-family: inherit;
  line-height: 1.5;
}

/* 数组项标题栏的删除按钮 —— 风格对齐 FieldRow 的 field-remove-btn：
 * X 图标、18px 见方、默认 opacity:0 隐形，CollapseSection header hover 时显出，
 * 自身 hover 浅红背景；无边框、无实色 background 干扰，视觉轻量。
 *
 * scoped 穿透说明：item-delete-btn 在 SchemaRenderer scoped 内渲染（但通过 slot 投递
 * 到 CollapseSection 内），按钮元素带 SchemaRenderer 的 data-v-xxx 标记。
 * .collapse-header 是 CollapseSection 自己的元素，需要用 :deep 让 SchemaRenderer 的
 * scoped 选择器穿透不附加 data-v 才能匹配。
 */
.item-delete-btn {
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

:deep(.collapse-header):hover .item-delete-btn,
.item-delete-btn:focus-visible {
  opacity: 1;
}

.item-delete-btn:hover {
  background: var(--me-danger-bg);
  color: var(--me-danger);
}

/* —— 占位行：字段在 meta 中缺失时的"+ 添加"提示 —— */
.placeholder-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border: 1px dashed var(--me-border);
  border-radius: var(--me-radius);
  background: rgba(255, 255, 255, 0.015);
}

.placeholder-row.is-required {
  border-color: rgba(239, 68, 68, 0.4);
  background: rgba(239, 68, 68, 0.04);
}

.placeholder-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

/* 第一行：label + 字段路径/格式提示（与 FieldRow 已配置字段对齐） */
.placeholder-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.placeholder-label {
  font-size: var(--me-fs-base);
  color: var(--me-text-3);
  font-weight: var(--me-fw-medium);
  letter-spacing: 0.1px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.placeholder-fieldhint {
  font-size: var(--me-fs-xs);
  color: var(--me-text-5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.required-mark {
  color: var(--me-danger);
  font-weight: var(--me-fw-bold);
  font-family: var(--me-font-mono);
}

/* 第二行：状态说明（仅"必填字段，请添加" / "可选字段，未配置"） */
.placeholder-status {
  font-size: var(--me-fs-xs);
  color: var(--me-text-5);
}

.placeholder-row.is-required .placeholder-status {
  color: var(--me-danger);
}

.placeholder-add-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  font-size: var(--me-fs-sm);
  font-family: inherit;
  color: var(--me-primary-hover);
  background: var(--me-primary-bg);
  border: 1px solid var(--me-primary);
  border-radius: var(--me-radius);
  cursor: pointer;
  transition: all var(--me-trans-fast);
  flex-shrink: 0;
}

.placeholder-add-btn:hover {
  background: var(--me-primary);
  color: #fff;
}

.placeholder-add-btn.is-required {
  color: var(--me-danger);
  background: rgba(239, 68, 68, 0.08);
  border-color: rgba(239, 68, 68, 0.5);
}

.placeholder-add-btn.is-required:hover {
  background: var(--me-danger);
  color: #fff;
}
</style>
