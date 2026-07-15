<!--
  @changelog
  | 版本   | 变更说明                                                                  |
  | v0.1.0 | 属性面板：未选中空状态 + 选中态 mock 字段（非交互）                        |
  | v0.2.0 | 美化：使用全局 me-input/me-switch/me-radio 等 token、lucide 图标、分组卡片 |
  | v0.6.0 | 全部字段绑定到真实 mockMeta，根据字段存在性动态展示                        |
  | v0.8.0 | 重构：硬编码替换为 Schema 驱动渲染（widget-schemas + SchemaRenderer）      |
  | v0.8.1 | 修复内容被 flex shrink 压缩截断（property-content > * flex-shrink: 0）    |
  | v0.9.0 | 通用化：接受 :rules :value props，去除 mockMeta 硬引；缺省字段由 infer 兜底 |
  | v0.9.3 | 纯数据驱动：widgetId 直接对应 JSON 顶层 key；基本类型/数组/对象自适应渲染   |
  | v0.9.4 | 虚拟节点支持：按 schema.rootPath 解析数据；数据缺失显示空状态 + 添加按钮      |
  | v0.9.5 | 规则 + 兜底合并：schema 已声明字段优先，数据中未声明 key 用 infer 自动追加     |
  | v0.9.8 | rootPath='' 显式跨多路径 widget：数据 = 整个 value，且不算 missing             |
  | v0.9.9 | effectiveFields 早期短路：rootPath='' 时哪怕 fields 空也不 infer 整个 meta     |
  | v1.0.0 | 双向绑定：透传 SchemaRenderer 的 change/array-push/array-remove 事件到上层     |
  /@changelog

  @author v_weiqinlin
-->
<template>
  <div class="property-panel">
    <div class="panel-header">
      <div class="panel-title-group">
        <Settings2 :size="14" class="panel-icon" />
        <span class="panel-title">属性面板</span>
      </div>
      <span v-if="widgetId" class="panel-subtitle me-mono">{{ widgetId }}</span>
    </div>

    <!-- 空状态 -->
    <div v-if="!widgetId" class="empty-state">
      <div class="empty-icon-wrap">
        <MousePointer2 :size="28" :stroke-width="1.5" />
      </div>
      <div class="empty-text">选择物体查看属性</div>
      <div class="empty-hint">点击上方控件树中的任一项</div>
    </div>

    <!-- Schema 驱动的属性面板 -->
    <div v-else class="property-content">
      <!-- 数据缺失 → 黄色虚线提示条（仍允许下方编辑表单出现） -->
      <div v-if="isMissing" class="missing-banner">
        <AlertCircle :size="14" />
        <div class="missing-text">
          <div class="missing-title">{{ missingPath }} 暂无数据</div>
          <div class="missing-hint">该控件的数据将存储于此路径，导出时自动归位</div>
        </div>
        <button class="missing-btn" @click="$emit('add-default')">添加默认数据</button>
      </div>

      <!-- 表单永远渲染：缺失时 schema fields 显示空控件，让用户能预填 -->
      <SchemaRenderer
        :fields="effectiveFields"
        :data="renderData"
        :base-id="widgetId"
        :base-path="rendererBasePath"
        :root-meta="value"
        @change="(p, v) => $emit('change', p, v)"
        @array-push="(p, item) => $emit('array-push', p, item)"
        @array-remove="(p, i) => $emit('array-remove', p, i)"
      />
      <div v-if="schema?.warning" class="alert alert-warning">
        <AlertTriangle :size="13" />
        <span>{{ schema.warning }}</span>
      </div>
      <div v-if="schema?.info" class="info-box">
        <Info :size="13" />
        <span>{{ schema.info }}</span>
      </div>
      <div v-if="!schema && !isMissing && effectiveFields.length === 0" class="info-box">
        <Info :size="13" />
        <span>控件「{{ widgetId }}」无可显示字段</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Settings2, MousePointer2, AlertTriangle, AlertCircle, Info } from 'lucide-vue-next';
import SchemaRenderer from './SchemaRenderer.vue';
import type { WidgetSchema, FieldDef } from '../schema/types';
import { inferField, inferFieldsFromObject, isPlainObject } from '../schema/infer';

const props = defineProps<{
  /** 当前选中的 widget id */
  widgetId: string | null;
  /** 整个 JSON 数据 */
  value: any;
  /** 当前 widget 的规则；为 null 表示未注册（走纯推断） */
  schema: WidgetSchema | null;
}>();

defineEmits<{
  (e: 'add-default'): void;
  /** 叶子字段写回：absPath 相对 root meta */
  (e: 'change', absPath: string, value: unknown): void;
  /** 数组追加 */
  (e: 'array-push', arrAbsPath: string, item: unknown): void;
  /** 数组移除 */
  (e: 'array-remove', arrAbsPath: string, index: number): void;
}>();

/** 当前 widget 的真实数据路径（虚拟节点为 schema.rootPath，否则为 widgetId） */
const missingPath = computed(() => props.schema?.rootPath || props.widgetId || '');

/**
 * 传给 SchemaRenderer 的 basePath（绝对路径前缀）。
 *
 * 由于 effectiveFields 中的 path 是"相对当前 widget 数据"的，需要拼上 widget 自身的根路径
 * 才能得到相对 root meta 的绝对路径。三种情况：
 * - 显式 rootPath = ''（跨多路径 widget）：fields path 已是绝对路径，basePath 应为 ''
 * - 显式 rootPath = 'a.b'（嵌套 widget）：basePath = 'a.b'
 * - rootPath 缺省：fallback 用 widgetId
 */
const rendererBasePath = computed(() => {
  if (!props.widgetId) return '';
  // schema.rootPath 显式空串 → 不拼任何前缀
  if (props.schema && props.schema.rootPath === '') return '';
  return props.schema?.rootPath || props.widgetId;
});

/**
 * widget 在 value 中的数据：
 * - schema.rootPath 是显式空串 '' → 整个 value 即数据（用于跨多顶层路径的 widget，如 camera）
 * - schema.rootPath 是 'a.b.c'    → 按路径 dive
 * - schema 缺失或 rootPath 是 undefined → 退回 value[widgetId]（树节点镜像顶层 key 的常规情形）
 */
const widgetData = computed(() => {
  if (!props.widgetId) return undefined;
  // 显式声明 rootPath = ''：跨多路径 widget，整体数据就是 value
  if (props.schema && props.schema.rootPath === '') return props.value;

  const rootPath = props.schema?.rootPath || props.widgetId;
  const parts = rootPath.split('.');
  let cur: any = props.value;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
});

/** 数据缺失（虚拟节点常见）：required widget 仍要显示在树，但属性面板需要空状态 */
const isMissing = computed(() => {
  if (!props.widgetId) return false;
  // rootPath 显式空串：数据 = 整个 value，永远不算 missing
  if (props.schema && props.schema.rootPath === '') return false;
  return widgetData.value === undefined;
});

/**
 * SchemaRenderer 真正的数据基准。
 *
 * 当 widgetData 是 plain object → 直接用，schema.fields 内的 path 相对它解析
 * 当 widgetData 是基本类型/数组/null → 用 { [widgetId]: widgetData } 包一层，
 *   这样可以构造一个"path = widgetId"的虚拟 FieldDef 落到正确位置上
 */
const renderData = computed(() => {
  if (!props.widgetId) return {};
  if (isPlainObject(widgetData.value)) return widgetData.value;
  return { [props.widgetId]: widgetData.value };
});

/**
 * 实际渲染用的字段定义。
 *
 * **合并策略（关键）**：
 * - schema.fields 表示"规则已知字段"（精修控件类型/范围/选项等）
 * - widgetData 中存在但 schema 未声明的 key → 用 inferField 追加在末尾
 * - 这样可以保证：ProjectConfig 新增字段时编辑器自动兼容（规则可以慢慢补，但 UI 不丢字段）
 *
 * **跨多路径 widget 例外（rootPath === '' 显式声明）**：
 * 该类 widget（如 camera）的字段 path 是完整路径（'initial.camera' / 'camera'），
 * widgetData 又是整个 meta 顶层。若仍走兜底合并，会把所有未声明的顶层 key
 * （name / rendererScale / debugger / ...）误判为缺失字段，全部 infer 追加，
 * 导致面板出现一堆不属于该 widget 的字段。所以此类 widget 直接返回 ruleFields。
 *
 * 优先级：schema.fields 顺序在前 → 兜底 infer 字段在后
 */
const effectiveFields = computed<FieldDef[]>(() => {
  if (!props.widgetId) return [];

  const data = widgetData.value;

  // 跨多路径 widget（rootPath 显式空串）：必须先短路，避免下方"fields 空 → 自动 infer 整个 data"
  // 把 meta 顶层全部 key 当作该 widget 的字段错误展示。返回 ruleFields（可能为空），由下游空状态处理。
  if (props.schema && props.schema.rootPath === '') {
    return props.schema.fields ?? [];
  }

  // 规则未声明 fields → 全部走 infer
  if (!props.schema?.fields || !props.schema.fields.length) {
    if (isPlainObject(data)) return inferFieldsFromObject(data);
    return [inferField(props.widgetId, data)];
  }

  // 规则声明了 fields → 取规则字段，再追加 schema 未覆盖的兜底字段
  const ruleFields = props.schema.fields;

  // widgetData 不是 plain object 时不需要兜底（基本类型由 schema fields 负责）
  if (!isPlainObject(data)) return ruleFields;

  // 跨多路径 widget（rootPath 显式空串）：字段 path 已经是完整路径，不能用顶层 key 做兜底
  if (props.schema.rootPath === '') return ruleFields;

  // 计算"规则已声明的顶层 key"（用 path 第一段判断）
  const declaredTopKeys = new Set<string>();
  for (const f of ruleFields) {
    const top = (f.path || '').split(/[.[]/)[0];
    if (top) declaredTopKeys.add(top);
  }

  // 遍历 widgetData，追加未声明的兜底字段
  const inferredExtras: FieldDef[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (declaredTopKeys.has(k)) continue;
    inferredExtras.push(inferField(k, v));
  }

  return [...ruleFields, ...inferredExtras];
});
</script>

<style scoped>
.property-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: var(--me-bg-elevated);
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px 10px;
  border-bottom: 1px solid var(--me-border);
  flex-shrink: 0;
}

.panel-title-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.panel-icon {
  color: var(--me-text-3);
}

.panel-title {
  font-size: var(--me-fs-md);
  color: var(--me-text-1);
  font-weight: var(--me-fw-semibold);
  letter-spacing: 0.2px;
}

.panel-subtitle {
  font-size: var(--me-fs-sm);
  color: var(--me-primary-hover);
  background: var(--me-primary-bg);
  padding: 2px 8px;
  border-radius: 4px;
}

.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--me-text-4);
  padding: 40px 20px;
}

.empty-icon-wrap {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--me-bg-hover);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--me-text-4);
  margin-bottom: 4px;
}

.empty-text {
  font-size: var(--me-fs-md);
  color: var(--me-text-3);
  font-weight: var(--me-fw-medium);
}

.empty-hint {
  font-size: var(--me-fs-sm);
  color: var(--me-text-5);
}

.property-content {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* 关键：禁止子元素被 flex shrink 压缩，
 * 否则内容总高度超出容器时，浏览器会等比压扁所有子项导致截断，
 * 应该走 overflow-y: auto 滚动而不是压缩。 */
.property-content > * {
  flex-shrink: 0;
}

.alert {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--me-radius);
  font-size: var(--me-fs-sm);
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

.info-box {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border-radius: var(--me-radius);
  background: var(--me-bg-hover);
  font-size: var(--me-fs-sm);
  color: var(--me-text-3);
  line-height: 1.6;
}

.info-box :deep(svg) {
  color: var(--me-text-4);
  flex-shrink: 0;
  margin-top: 1px;
}

/* —— 数据缺失提示条（虚拟节点常用） —— */
.missing-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--me-radius);
  background: var(--me-bg-input);
  border: 1px dashed var(--me-border-strong);
}

.missing-banner :deep(svg) {
  color: var(--me-warning);
  flex-shrink: 0;
  margin-top: 1px;
}

.missing-text {
  flex: 1;
  min-width: 0;
}

.missing-title {
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-base);
  color: var(--me-text-2);
}

.missing-hint {
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
  margin-top: 2px;
}

.missing-btn {
  flex-shrink: 0;
  padding: 6px 10px;
  font-size: var(--me-fs-sm);
  font-family: inherit;
  background: var(--me-primary-bg);
  color: var(--me-primary-hover);
  border: 1px solid var(--me-primary);
  border-radius: var(--me-radius);
  cursor: pointer;
  transition: all var(--me-trans-fast);
}

.missing-btn:hover {
  background: var(--me-primary);
  color: #fff;
}
</style>
