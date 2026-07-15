/**
 * @changelog
 * | 版本   | 变更说明                                                                  |
 * | v1.0.0 | 显式补全：根据 widget schema 把"UI 上看得到的字段"按类型默认值写入 meta    |
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * # 设计动机
 *
 * 在"按需写入"的默认行为下，UI 上 switch 显示为关、number 显示为 0、文本框显示为空，
 * 但其实 meta 里**根本没有这些 key**——因为用户没"修改过"，写回逻辑不会触发。
 *
 * 这导致：导出 JSON 与 UI 显示不一致，用户疑惑"我看到了为啥导出没有"。
 *
 * # 行为约定（B 案）
 *
 * 选中 widget / 切换 widget 时，调用 `materializeDefaults`：
 * - 遍历 widget.fields 的所有叶子字段（含 group/array.itemSchema 的子字段）
 * - 对应 meta 路径上**字段缺失**时，按字段类型推断默认值并就地写入
 * - 父对象不存在时**不补**（避免无端创建空 group / 错误后端的 option 对象）
 * - `field.visible` 求值为 false 的字段也跳过（按用户当前选择的后端联动）
 *
 * 规则：
 * - `'switch'` → `false`
 * - `'number' / 'slider'` → `0`
 * - `'text' / 'textarea' / 'url' / 'color' / 'select'` → `''`
 * - `'vec3'` → `[0, 0, 0]`
 * - `'group'` / `'auto-object'` → 不创建（仅当父级已存在时才递归补子字段）
 * - `'array'` → 不创建（保持空数组就是空数组）
 *
 * # 何时触发
 *
 * - 选中 widget 后第一次显示属性面板时
 * - 切换 widget 时
 * - **不在导出时调用**：导出按"meta 实际有什么导出什么"的纯净语义
 */

import type { FieldDef, WidgetSchema } from './types';
import { joinPath, setByPath, getByPath } from './path-utils';

/**
 * 按字段类型返回默认值。
 *
 * 注意：vec3 默认 [0, 0, 0]（数组形态），与 widget-schemas.ts 中 transform / position 的存储一致；
 * 若用户字段实际是 `Vector3D = { x, y, z }`（如 initial.player.position），由 schema 中 vec3 控件
 * 自身做形态转换，这里统一给数组形态。
 */
function defaultValueFor(field: FieldDef): unknown {
  switch (field.type) {
    case 'switch':
      return false;
    case 'number':
    case 'slider':
      return 0;
    case 'vec3':
      return [0, 0, 0];
    case 'text':
    case 'textarea':
    case 'url':
    case 'color':
      return '';
    case 'select':
      // select 默认值取首项；类型层面拿不到，回退空串
      return '';
    default:
      // group / auto-object / array 不在这里产生值
      return undefined;
  }
}

/**
 * 递归补全单个 widget 在 meta 中缺失的叶子字段。
 *
 * @param meta      整个 meta 对象（reactive）
 * @param widget    widget schema
 * @returns 是否对 meta 做了任何修改
 */
export function materializeDefaults(
  meta: Record<string, any>,
  widget: WidgetSchema | null,
): boolean {
  if (!widget || !widget.fields || widget.fields.length === 0) return false;

  // widget rootPath：用作 fields 的相对基准
  // - rootPath = ''   → fields path 已是绝对路径（跨多路径 widget，如 camera）
  // - rootPath = 'a'  → 拼前缀
  const basePath = widget.rootPath || '';

  let mutated = false;
  for (const field of widget.fields) {
    if (walkField(meta, basePath, field)) mutated = true;
  }
  return mutated;
}

/**
 * 处理单个字段。
 *
 * 关键决策：
 * - **叶子类型**（switch/number/text/...）：meta 上该绝对路径无值时，写入默认值
 * - **group**：分两种情况——
 *   a) 带 `enableableBy` 的"启用式分组"（如 lighting.sky）：父级未创建视为"未启用"，**不补**子字段；
 *      用户点启用复选框后才在 meta 里写入对象，下次再 materialize 才补内部子字段。
 *   b) 普通分组（如 gaussianSplats3DOption）：父级未创建则**主动创建空对象**再递归补子字段。
 *      因为用户在 UI 上已经能看到这个 group 的全部子字段（visible 控制可见性），契约要求"看到=有值"。
 * - **auto-object**：不补（结构由数据动态生成）
 * - **array**：不补（保留空数组语义；要预填用 FieldArray.defaultItem）
 * - **field.visible(meta) 为 false**：整段跳过（联动后端切换隐藏的字段不要写）
 */
function walkField(
  meta: Record<string, any>,
  basePath: string,
  field: FieldDef,
): boolean {
  // visible 钩子：与 UI 一致，不可见字段不补
  if (field.visible && !field.visible(meta)) return false;

  const absPath = joinPath(basePath, field.path);

  // group：根据是否带 enableableBy 决定父级缺失时的行为
  if (field.type === 'group') {
    let parent = absPath ? getByPath(meta, absPath) : meta;
    const parentExists = parent && typeof parent === 'object' && !Array.isArray(parent);

    if (!parentExists) {
      // 启用式分组：用户没勾启用 → 不补
      if (field.enableableBy) return false;
      // 普通分组：UI 上能看到子字段 → 主动创建空对象作为补全的"父级"
      if (!absPath) return false;
      setByPath(meta, absPath, {});
      parent = getByPath(meta, absPath);
      if (!parent || typeof parent !== 'object') return false;
    }

    let mutated = !parentExists; // 创建过空对象算一次变更
    for (const child of field.children) {
      if (walkField(meta, absPath, child)) mutated = true;
    }
    return mutated;
  }

  // auto-object：内部由 SchemaRenderer 自行根据 meta 内容渲染，不需要额外补
  if (field.type === 'auto-object') return false;

  // array：保持空数组语义（用户没添加项就是没有）；不替用户做决定
  if (field.type === 'array') return false;

  // 叶子字段：缺失则补
  const existing = absPath ? getByPath(meta, absPath) : undefined;
  if (existing !== undefined) return false; // 已有值（包括 null / 0 / false / ''）→ 不动

  const def = defaultValueFor(field);
  if (def === undefined) return false;

  // 写入：注意 absPath 必须非空才能 setByPath
  if (!absPath) return false;
  setByPath(meta, absPath, def);
  return true;
}
