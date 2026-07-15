# Meta Editor — 通用 JSON 表单编辑器架构

> **核心定位**：编辑器是一个**通用 JSON 表单壳**，不耦合任何具体 JSON 结构（如 meta.json）。  
> 它只懂"基础控件"和"字段→控件 映射规则"。规则可由调用方注入；不注入时，编辑器基于 JSON value 形态**自动推断**。

## 三层架构

```
┌─────────────────────────────────────────────────────────┐
│  调用方（业务）                                          │
│  传入 :value（任意 JSON）+ :rules（可选）                │
└─────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────┐
│  编辑器壳（MetaEditor / SceneTreePanel / PropertyPanel） │
│  接收 props，不知道任何具体字段名                         │
└─────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────┐
│  规则层（可注入）                                        │
│  rules.widgets: WidgetSchema[]  → 显式定义               │
│  infer.ts                       → 自动推断兜底            │
└─────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────┐
│  控件库（SchemaRenderer + 12 种基础控件）                │
│  根据 FieldDef.type dispatch；与 JSON 业务结构完全解耦   │
└─────────────────────────────────────────────────────────┘
```

## 文件结构

```
schema/
├── types.ts            # FieldDef / WidgetSchema / EditorRules 类型定义
├── infer.ts            # 自动类型推断（任意 JSON 都能渲染的兜底）
├── icon-registry.ts    # 字符串名 → Vue 图标组件 映射
├── widget-schemas.ts   # 默认规则提供器（针对 meta.json 的预设规则集）
└── README.md           # 本文档
```

## 字段类型 → 渲染控件 对照表

| TypeScript 类型 | `FieldDef.type` | 渲染控件 | 自动推断条件 |
|----------------|----------------|---------|-------------|
| `boolean` | `'switch'` | `me-switch` | `typeof value === 'boolean'` |
| `string`（颜色） | `'color'` | `<ColorPicker>` | `/^#[0-9a-f]{3,8}$/i` |
| `string`（url） | `'url'` | `<UrlField>` | `/^https?:\/\//i` |
| `string`（多行/对话） | `'textarea'` | `<textarea>` | key 含 `dialog/description/...` 或长度 > 60 / 含换行 |
| `string` | `'text'` | `<input>` | 其他字符串 |
| `string`（枚举） | `'select'` | `<MeSelect>` | **仅规则可定义**（推断不会自动出 select） |
| `number`（无范围） | `'number'` | `<input number>` | `typeof value === 'number'` |
| `number`（有范围） | `'slider'` | `<SliderRow>` | **仅规则可定义** |
| `[number, number, number]` | `'vec3'` | `<Vec3Input>` | 长度 = 3 且全为 number |
| 对象数组 `[{}, {}]` | `'array'` | `<ListHeader>` + `<CollapseSection×N>` | 每项都是 plain object |
| 嵌套对象 | `'group'` | `<CollapseSection level=1>` | plain object |
| 动态对象（混合类型） | `'auto-object'` | 遍历 key 自动渲染 | 由规则显式标记 |

## 自动推断（infer.ts）— 编辑器对任意 JSON 都能工作

**当 rules 中没有显式定义某字段时**，`inferField(key, value)` 会基于 value 形态自动产出 FieldDef。

```ts
import { inferField, inferFieldsFromObject } from './infer';

// 单字段
inferField('userName', 'Alice');  // → { type: 'text', path: 'userName', label: 'User Name' }
inferField('color', '#fff');       // → { type: 'color', path: 'color', label: 'Color' }
inferField('pos', [1, 2, 3]);      // → { type: 'vec3', path: 'pos', label: 'Pos', step: 0.1 }

// 对象 → FieldDef[]
inferFieldsFromObject({ name: 'Alice', age: 30, pos: [0, 0, 0] });
// → [
//     { type: 'text', path: 'name', ... },
//     { type: 'number', path: 'age', ... },
//     { type: 'vec3', path: 'pos', ... },
//   ]
```

`keyToLabel` 也会自动把 camelCase / snake_case 转成 Title Case 用作显示标签。

## 注入自定义规则（外部使用）

```vue
<MetaEditor
  :value="myJsonData"
  :rules="myCustomRules"
/>
```

```ts
import type { EditorRules } from './schema/types';

const myCustomRules: EditorRules = {
  version: '1.0',
  autoInferUnknownTopKeys: true,  // 推荐打开，让未声明的顶层 key 也能编辑
  treeTitle: '配置项',
  widgets: [
    {
      id: 'theme',
      rootPath: 'theme',
      label: '主题配置',
      desc: '颜色 / 字号',
      required: false,
      visibleInTree: (m) => !!m.theme,    // 仅当数据中存在时进入树
      fields: [
        { type: 'color', path: 'primary', label: '主色' },
        { type: 'slider', path: 'fontSize', label: '字号', min: 12, max: 20 },
      ],
    },
  ],
};
```

**完全不传 rules 也可以**——会用默认规则；甚至不存在 widget 定义的字段也会被 `infer` 兜底渲染出来。

## 完全 0 规则的纯推断模式

```ts
// 想完全不用预设规则、纯推断
<MetaEditor
  :value="anyJsonData"
  :rules="{ widgets: [], autoInferUnknownTopKeys: true }"
/>
```

此时：
- 树：JSON 顶层每个 key 都成为一个 widget 节点
- 属性面板：根据每个字段的 value 形态自动出控件

## 通用字段属性（FieldBase）

| 属性 | 类型 | 说明 |
|------|------|------|
| `path` | `string` | 相对当前 widget 根的字段路径，如 `'transform.position'` |
| `label` | `string` | 显示标签 |
| `hint` | `string?` | 提示（一般是字段原始 key） |
| `disabled` | `boolean?` | 是否禁用 |
| `inline` | `boolean?` | label/control 同行（主要用于 switch） |
| `visible` | `(meta) => boolean` | 动态决定是否渲染 |

## WidgetSchema 属性

| 属性 | 类型 | 说明 |
|------|------|------|
| `id` | `string` | widget 标识符（树节点 id） |
| `label` | `string?` | 显示名（默认与 id 相同） |
| `rootPath` | `string` | 此 widget 在 JSON 数据中的根路径 |
| `fields` | `FieldDef[]?` | 字段定义；缺省时由 `inferFieldsFromObject` 自动推断 |
| `info` | `string?` | 信息提示（属性面板底部） |
| `warning` | `string?` | 警告（黄色提示条） |
| `desc` | `string?` | 添加菜单中的描述 |
| `required` | `boolean?` | 是否为必需控件（不可删除，永远在树中显示） |
| `visibleInTree` | `(meta) => boolean` | 决定 widget 是否出现在树中（缺省按 rootPath 是否存在） |

## EditorRules 属性

| 属性 | 类型 | 说明 |
|------|------|------|
| `version` | `string?` | 规则版本（用于将来兼容判断） |
| `widgets` | `WidgetSchema[]` | widget 列表（顺序即树中显示顺序） |
| `autoInferUnknownTopKeys` | `boolean?` | JSON 顶层有未声明 key 时，是否自动追加 widget（默认 true） |
| `treeTitle` | `string?` | 树面板标题（默认 "操作菜单"） |

## 路径系统

每个 `field.path` 是**相对当前 widget 根的路径**（不是完整路径）：

- `name` widget（`rootPath: ''`）：path `'name'` → 取 `value.name`
- `player` widget（`rootPath: 'initial.player'`）：path `'position'` → 取 `value.initial.player.position`
- `npc` widget（`rootPath: 'npcs'`）：path `'configFile'` → 取 `value.npcs.configFile`
- 数组项内：path `'color'` → 取 `item.color`

支持嵌套路径（`.`）和数组索引（`[0]`）：`'transform.position'` / `'camera[0]'` / `'shadow.camera.left'`。

## 升级 ProjectConfig 的工作流

1. 在 `widget-schemas.ts` 中调整规则（增删字段、改 type、加 visible 等）
2. 不存在于规则中的新字段会被 `infer.ts` 自动推断渲染（**保证向前兼容**）
3. 控件层（SchemaRenderer + FieldRow / SliderRow / Vec3Input / ...）**永远不需要改**

## 注意事项

1. **图标用字符串名引用**（如 `icon: 'Sun'`）— 由 `icon-registry.ts` 解析；新增图标在注册表登记一次
2. **函数字段（visible / itemTitle / itemColor）暂不可序列化为 JSON**；如需纯 JSON 注入，把这些改为 JSONPath 表达式或预定义关键字
3. **数组项内的 `path` 是相对单个 item 的**
4. **复杂自定义控件**（schema 表达不了）：扩展 `FieldType` 联合 + 在 `SchemaRenderer.vue` 加新分支
