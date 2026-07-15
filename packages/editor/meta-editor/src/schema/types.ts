/**
 * @changelog
 * | 版本   | 变更说明                                                                  |
 * | v0.8.0 | 字段 Schema 系统：定义字段 → 控件映射规则                                |
 * | v0.9.0 | 通用化：icon 改为字符串、规则与 Vue 组件解耦、新增 EditorRules 顶层结构  |
 * | v1.0.0 | 字段级 required + defaultValue（占位行模式使用）                          |
 * | v1.1.0 | 默认规则关闭顶层自动推断：以 ProjectConfig 为白名单，未声明顶层 key 不展示但 meta 透传保留 |
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * ## 设计原则
 *
 * 编辑器是壳，规则是注入物。
 * - 控件库（SchemaRenderer + 12 种基础控件）通用，不知道任何具体 JSON 结构
 * - 规则（EditorRules）描述"哪些 widget、每个 widget 的字段如何渲染"，可外部注入
 * - 自动推断（infer.ts）兜底：当规则没覆盖某字段时，根据 value 形态自动出控件
 *
 * ## 字段 → 控件映射约定
 *
 * | TypeScript 类型                       | type 取值       | 渲染控件                                  |
 * | ------------------------------------- | --------------- | ----------------------------------------- |
 * | `string`                              | `'text'`        | <input text>                              |
 * | `string`（多行/对话）                  | `'textarea'`    | <textarea>                                |
 * | `string`（url）                       | `'url'`         | UrlField                                  |
 * | `string`（颜色 hex）                  | `'color'`       | ColorPicker                               |
 * | `string`（枚举）                      | `'select'`      | MeSelect                                  |
 * | `number`（无范围）                    | `'number'`      | <input num>                               |
 * | `number`（有范围）                    | `'slider'`      | SliderRow                                 |
 * | `boolean`                             | `'switch'`      | me-switch                                 |
 * | `Vector3D` / `[number,number,number]` | `'vec3'`        | Vec3Input                                 |
 * | 嵌套对象                              | `'group'`       | CollapseSection (level=1)                 |
 * | 数组                                  | `'array'`       | ListHeader + 多个 CollapseSection (level=2) |
 * | 自动遍历对象（boolean/number 混合）    | `'auto-object'` | 遍历 key 自动渲染                          |
 *
 * ## 升级 ProjectConfig 时
 *
 * - 在 editor-rules 中新增/调整 widget 的字段定义即可，UI 代码零改动
 * - 不在 rules 中显式定义的字段，由 infer.ts 自动推断渲染（保证兼容）
 */

// ==================== 控件类型枚举 ====================
export type FieldType =
  | 'text'
  | 'textarea'
  | 'url'
  | 'color'
  | 'select'
  | 'number'
  | 'slider'
  | 'switch'
  | 'vec3'
  | 'group'
  | 'array'
  | 'auto-object';

// ==================== 通用字段定义 ====================
export interface FieldBase {
  /** 字段路径（点分割，相对当前 widget 根，如 'transform.position'） */
  path: string;
  /** 显示标签（如 "光源颜色"） */
  label: string;
  /** 字段提示（一般是字段名 + 简单注释，如 "color (16 进制)"） */
  hint?: string;
  /** 是否禁用 */
  disabled?: boolean;
  /** 是否横排（label/control 同行，主要用于 switch） */
  inline?: boolean;
  /** 当此函数返回 false 时不渲染（基于 meta 数据动态决定）
   *
   * 也支持简单字符串表达式（JSONPath 形态），由调用方在外部解析。
   * 推荐使用函数形态，最灵活。
   */
  visible?: (meta: any) => boolean;
  /**
   * 字段是否必选（缺省 false = 可选）。
   *
   * **必选字段**：
   * - 渲染层面：值缺失时 SDK 加载会报错或运行不正确（如 gaussianSplatting.gaussianComponentType）
   * - UI 表现：
   *   - 在 meta 中**已存在**值时：正常渲染编辑控件，**没有"− 移除"按钮**（不允许删除）
   *   - 在 meta 中**不存在**时：渲染占位行 + "+ 添加"按钮，用户必须主动添加并填值
   *   - label 旁加红色 `*` 标记
   * - 导出时：会被收进必填校验报告
   *
   * **可选字段**（缺省）：
   * - meta 中已存在 → 渲染编辑控件 + "− 移除"按钮（点击后从 meta 中删除该字段）
   * - meta 中不存在 → 渲染占位行 + "+ 添加"按钮（点击后写入 defaultValue 切换为编辑态）
   */
  required?: boolean;
  /**
   * "+ 添加"按钮触发时写入的初值（仅在用户主动添加时使用）。
   *
   * 不提供则按字段类型自动推断：
   * - switch → false / number → 0 / text → '' / vec3 → [0,0,0] / select → 首项 value
   * - group → {}（递归创建空对象，子字段仍按各自 required/defaultValue 规则展示）
   * - array → []
   * - 其它类型 → undefined（按钮被禁用）
   */
  defaultValue?: unknown;
}

export interface FieldText extends FieldBase {
  type: 'text';
  placeholder?: string;
}

export interface FieldTextarea extends FieldBase {
  type: 'textarea';
  rows?: number;
  placeholder?: string;
}

export interface FieldUrl extends FieldBase {
  type: 'url';
  /** 资源类别，决定支持的模式（dual=本地+远程，remote-only=仅远程） */
  urlMode?: 'dual' | 'remote-only';
  placeholder?: string;
  /**
   * 本地文件入 zip 的子目录（仅当 urlMode='dual' 时生效）。
   *
   * 当用户在 UrlField "本地文件" 模式下选了一份文件，编辑器会把它登记到
   * `${bundleDir}/${safeFileName}` 路径，meta 字段值同步设为该路径。
   * 导出时按相同路径写入 zip。
   *
   * 示例：
   * - `'collision'`     → 文件登记为 `collision/chinese.glb`
   * - `'single-scene'`  → 文件登记为 `single-scene/scene.splat`
   *
   * 未配置时即使 urlMode='dual'，本地文件按钮也会禁用并提示"本字段暂不支持本地导入"。
   */
  bundleDir?: string;
  /** input[type=file] 的 accept 属性（如 '.glb,.fbx' / '.json' / '*.splat,*.ksplat'） */
  accept?: string;
}

export interface FieldColor extends FieldBase {
  type: 'color';
}

export interface FieldSelect extends FieldBase {
  type: 'select';
  options: { value: string; label: string }[];
}

export interface FieldNumber extends FieldBase {
  type: 'number';
  step?: number;
  min?: number;
  max?: number;
  /** 等宽字体（默认 true） */
  monoFont?: boolean;
}

export interface FieldSlider extends FieldBase {
  type: 'slider';
  min: number;
  max: number;
  step?: number;
  /** 数值后缀，如 ° / m / % */
  suffix?: string;
}

export interface FieldSwitch extends FieldBase {
  type: 'switch';
}

export interface FieldVec3 extends FieldBase {
  type: 'vec3';
  step?: number;
  /** 轴标签，默认 "X,Y,Z" */
  axisLabels?: string;
}

export interface FieldGroup extends FieldBase {
  type: 'group';
  /** 分组图标（字符串名，由 icon-registry 解析为 Vue 组件） */
  icon?: string;
  /** 分组主题色（hex 字符串，决定标题颜色和左色条等） */
  color?: string;
  /** 默认是否展开 */
  defaultExpanded?: boolean;
  /** 子字段（支持嵌套） */
  children: FieldDef[];
  /** 启用复选框：选中后才展开渲染 children
   *
   * 用于 lighting.sky 这种"字段存在 = 启用"语义。
   * 取值为相对当前 group 父级的 path，如 'sky' 表示根据 meta.lighting.sky 是否存在决定。
   */
  enableableBy?: string;
}

export interface FieldArray extends FieldBase {
  type: 'array';
  /** 列表项标签生成器 */
  itemTitle: (index: number, item: any) => string;
  /** 列表项主题色生成器（可选） */
  itemColor?: (index: number, item: any) => string;
  /** 每个数组项内部的字段定义（如未提供，由 infer.ts 自动推断） */
  itemSchema: FieldDef[];
  /** 列表头部标签 */
  listLabel: string;
  /** 空数组时显示的提示 */
  emptyText?: string;
  /**
   * "新增"按钮 push 进数组的默认条目工厂。
   *
   * 未提供时新增按钮 push `{}` 空对象，由表单驱动用户逐字段填写。
   * 提供时可预填合理默认值（例如 camera 项预填 landscape/portrait 空对象）。
   */
  defaultItem?: () => Record<string, unknown>;
  /**
   * 数组为空/不存在时，显示"添加默认配置"按钮，点击后 push 这份完整预填数据。
   *
   * 与 `defaultItem` 的区别：
   * - `defaultItem` 用于"再加一项"的场景（最小骨架）
   * - `emptyDefault` 用于"零→一"的场景（一份合理可用的默认配置，如默认相机）
   * 未提供时空数组下方仅显示 emptyText。
   */
  emptyDefault?: () => Record<string, unknown>;
  /** 空数组按钮文案，配合 emptyDefault 使用，默认 "添加默认配置" */
  emptyDefaultLabel?: string;
}

export interface FieldAutoObject extends FieldBase {
  type: 'auto-object';
  /** 分组主题色 */
  color?: string;
  /** 默认是否展开 */
  defaultExpanded?: boolean;
}

export type FieldDef =
  | FieldText
  | FieldTextarea
  | FieldUrl
  | FieldColor
  | FieldSelect
  | FieldNumber
  | FieldSlider
  | FieldSwitch
  | FieldVec3
  | FieldGroup
  | FieldArray
  | FieldAutoObject;

// ==================== Widget Schema ====================

export interface WidgetSchema {
  /** widget id（与控件树节点 id 对应） */
  id: string;
  /** 显示名（默认与 id 相同） */
  label?: string;
  /** widget 在 JSON 数据中的根路径
   *
   * 例：
   *   - id='name' rootPath='' → 顶层
   *   - id='player' rootPath='initial.player' → 嵌套
   *
   * 用于 SchemaRenderer 解析每个 field.path 时的相对基准。
   */
  rootPath: string;
  /** 该 widget 下的所有字段定义（可选，未定义时由 inferFieldsFromObject 自动推断） */
  fields?: FieldDef[];
  /** widget 全局信息提示 */
  info?: string;
  /** widget 全局警告 */
  warning?: string;
  /** widget 描述（用于"添加控件"下拉菜单中的描述） */
  desc?: string;
  /** 是否为必需控件（默认控件，不可删除） */
  required?: boolean;
  /** 在树中的显示判定：返回 true 时此 widget 才出现在树中
   *
   * 例：collision 仅当 meta.collision 存在时显示。
   * 未提供时按 required 判定（required=true 永远显示，false 时按 rootPath 是否存在显示）。
   */
  visibleInTree?: (meta: any) => boolean;
}

// ==================== 编辑器规则集（外部注入入口） ====================

export interface EditorRules {
  /** 规则版本（用于将来的迁移/兼容判断） */
  version?: string;
  /**
   * widget 列表
   *
   * 顺序即树中显示顺序。
   * 如果传入 JSON 顶层有 key 不在此列表中，编辑器会用 inferFieldsFromObject
   * 自动为它生成一个虚拟 widget（按需开关，由 autoInferUnknownTopKeys 控制）。
   */
  widgets: WidgetSchema[];
  /**
   * 自动推断未知顶层 key（默认 true，但默认规则 defaultEditorRules 显式设为 false）
   *
   * - true: 顶层 JSON 中存在但 widgets 未声明的 key，自动生成 widget 显示在树尾
   * - false: 仅显示 widgets 中显式声明的字段；其他顶层 key 不在编辑器暴露，
   *          但 meta 数据原样保留（导出时一字不漏写回）—— 即"透传保留 + 编辑器隐藏"
   *
   * 默认规则取 false 是为了让编辑器以 ProjectConfig 类型为唯一真相源，避免 SDK / 后端
   * 私有字段（如 `Terrain[N]`）误暴露给用户。如需调试或开放未知字段，外部规则可改为 true。
   */
  autoInferUnknownTopKeys?: boolean;
  /** 树标题（默认 "操作菜单"） */
  treeTitle?: string;
}
