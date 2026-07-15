/**
 * @changelog
 * | 版本   | 变更说明                                                          |
 * | v0.9.0 | 自动类型推断：根据 JSON value 形态推断控件类型，使编辑器对任意 JSON 都能渲染 |
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * ## 设计原则
 *
 * 编辑器是壳，规则是注入物。当外部规则未覆盖某个字段时，
 * 通过 `inferField` 根据 JSON value 形态自动推断控件类型，
 * 让编辑器对任意 JSON 都能产出可用表单。
 *
 * ## 推断优先级（高 → 低）
 *
 * 1. boolean → switch
 * 2. string + 颜色形态 (#rgb/#rgba) → color
 * 3. string + URL 形态 (http(s)://) → url
 * 4. string + key 包含 dialog/description/content → textarea
 * 5. string + 长度 > 60 或含换行 → textarea
 * 6. string → text
 * 7. number → number
 * 8. [n,n,n] (3 元数字数组) → vec3
 * 9. [{...},...] (对象数组) → array (itemSchema 由 children 第一个 item 推断)
 * 10. [n,n,...] (其他数字数组) → number 列表（暂回退为 textarea JSON）
 * 11. plain object → group (子字段递归推断)
 * 12. null/undefined → text (占位)
 */

import type { FieldDef, FieldType } from './types';

// ==================== 形态识别正则 ====================

const COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const URL_RE = /^https?:\/\//i;
const TEXTAREA_KEY_HINT = /(dialog|description|content|notes?|comment|memo|prompt|text)/i;

// ==================== 工具函数 ====================

/** 判断是否为 vec3 形态：长度 3 且全是 number */
export const isVec3 = (v: unknown): v is [number, number, number] =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** 判断是否为对象数组（每项都是 plain object） */
export const isObjectArray = (v: unknown): v is Record<string, unknown>[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((x) => x !== null && typeof x === 'object' && !Array.isArray(x));

/** 判断是否为 plain object（排除数组/null） */
export const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** key 转 label：snake_case / camelCase / kebab-case → 空格分词 + 首字母大写 */
export const keyToLabel = (key: string): string => {
  if (!key) return '';
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2') // camelCase
    .replace(/[_-]/g, ' ') // snake_case / kebab-case
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
};

// ==================== 类型推断 ====================

/** 根据 value 和 key 推断控件类型 */
export const inferType = (value: unknown, key = ''): FieldType => {
  // boolean
  if (typeof value === 'boolean') return 'switch';

  // string
  if (typeof value === 'string') {
    if (COLOR_RE.test(value)) return 'color';
    if (URL_RE.test(value)) return 'url';
    if (TEXTAREA_KEY_HINT.test(key) || value.length > 60 || value.includes('\n')) {
      return 'textarea';
    }
    return 'text';
  }

  // number
  if (typeof value === 'number') return 'number';

  // array
  if (Array.isArray(value)) {
    if (isVec3(value)) return 'vec3';
    if (isObjectArray(value)) return 'array';
    // 其他数组（混合 / 字符串数组 / 数字数组）暂回退为 group（用 auto-object 处理）
    return 'group';
  }

  // object
  if (isPlainObject(value)) return 'group';

  // null / undefined / 其他 → 占位文本
  return 'text';
};

/**
 * 根据 value 自动推断单个 FieldDef
 *
 * @param key 字段 key（相对父对象）
 * @param value 字段值
 * @param parentPath 父级累计 path（用于嵌套对象的 path 拼接）
 */
export const inferField = (key: string, value: unknown, parentPath = ''): FieldDef => {
  const type = inferType(value, key);
  const path = parentPath ? `${parentPath}.${key}` : key;
  const label = keyToLabel(key) || key;
  const hint = key;

  switch (type) {
    case 'switch':
      return { type: 'switch', path, label, hint, inline: true };

    case 'color':
      return { type: 'color', path, label, hint };

    case 'url':
      return { type: 'url', path, label, hint, urlMode: 'dual' };

    case 'textarea':
      return { type: 'textarea', path, label, hint, rows: 3 };

    case 'text':
      return { type: 'text', path, label, hint };

    case 'number':
      return { type: 'number', path, label, hint, step: 1 };

    case 'vec3':
      return { type: 'vec3', path, label, hint, step: 0.1 };

    case 'array': {
      // 取第一项推断 itemSchema
      const arr = value as Record<string, unknown>[];
      const sample = arr[0] ?? {};
      const itemSchema = inferFieldsFromObject(sample);
      return {
        type: 'array',
        path,
        label,
        hint,
        listLabel: `${label} 列表`,
        emptyText: `暂无 ${label}`,
        itemTitle: (i, item) =>
          `${key}[${i}]${
            item?.name || item?.label || item?.id ? ` — ${item.name || item.label || item.id}` : ''
          }`,
        itemSchema,
      };
    }

    case 'group': {
      // 数组（非 vec3 非 object array）也走到这里 → 用 auto-object 兜底
      if (Array.isArray(value)) {
        return { type: 'auto-object', path, label, hint };
      }
      const children = inferFieldsFromObject(value as Record<string, unknown>);
      return { type: 'group', path, label, hint, children, defaultExpanded: false };
    }

    default:
      return { type: 'text', path, label, hint };
  }
};

/**
 * 根据一个 object 自动推断它的所有子字段（一层）
 * 嵌套字段的 path 是相对于该 object 的
 */
export const inferFieldsFromObject = (obj: Record<string, unknown> | null | undefined): FieldDef[] => {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj).map(([k, v]) => inferField(k, v));
};

/**
 * 合并：用规则覆盖自动推断
 *
 * 对于 object 类型 data：
 * - 遍历 data 所有 key，自动推断出基础 FieldDef
 * - 如果规则中存在同 path 的 FieldDef，用规则覆盖
 * - 如果规则中存在 data 中没有的 path，仍然渲染（允许规则定义"虚拟字段"如 lighting.sky.__preset__）
 *
 * @param data 当前层级的数据对象
 * @param rules 当前层级的规则字段数组（path 相对此 data）
 */
export const mergeRulesWithInference = (
  data: unknown,
  rules: FieldDef[] = [],
): FieldDef[] => {
  if (!isPlainObject(data)) return rules;

  // 规则按 path 第一段（顶层 key）建索引
  const rulesByTopKey = new Map<string, FieldDef>();
  const ruleExtraFields: FieldDef[] = []; // path 不直接对应 data 顶层 key 的规则（如虚拟字段）

  for (const rule of rules) {
    const topKey = rule.path.split('.')[0]?.replace(/\[\d+\]$/, '');
    if (topKey && Object.prototype.hasOwnProperty.call(data, topKey)) {
      // 规则覆盖该顶层 key（注意：path 可能是 'transform.position'，整条覆盖 transform 的 vec3 字段）
      // 这里采取保守策略：只要规则的 path 第一段是 data 的某个 key，就用规则
      rulesByTopKey.set(rule.path, rule);
    } else {
      ruleExtraFields.push(rule);
    }
  }

  // 遍历 data 自动推断；如果有同 path 的规则就用规则
  const inferred: FieldDef[] = [];
  for (const [k, v] of Object.entries(data)) {
    // 优先匹配完整 path 规则
    const ruleByExact = Array.from(rulesByTopKey.values()).find(
      (r) => r.path === k || r.path.startsWith(`${k}.`) || r.path.startsWith(`${k}[`),
    );
    if (ruleByExact) {
      // 找出所有以此顶层 key 开头的规则，一起加入（不重复）
      const matchedRules = rules.filter(
        (r) =>
          r.path === k || r.path.startsWith(`${k}.`) || r.path.startsWith(`${k}[`),
      );
      inferred.push(...matchedRules);
    } else {
      inferred.push(inferField(k, v));
    }
  }

  // 追加规则中存在但 data 中不存在的"虚拟字段"
  inferred.push(...ruleExtraFields);

  // 去重（按 path）
  const seen = new Set<string>();
  return inferred.filter((f) => {
    if (seen.has(f.path)) return false;
    seen.add(f.path);
    return true;
  });
};
