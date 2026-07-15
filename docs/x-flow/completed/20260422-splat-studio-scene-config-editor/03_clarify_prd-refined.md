---
req_id: 20260422-splat-studio-scene-config-editor
title: SplatStudio 场景配置编辑器（scene-config.json 导出 + 场景/属性面板 UI/UX 重做）
priority: P1
created_at: 2026-04-22T17:52:00+08:00
refined_at: 2026-04-23T09:01:00+08:00
author: v_djlzhou
keywords:
  - SplatStudio
  - scene-config.json
  - 场景面板
  - 属性面板
  - UI/UX 重做
  - ui-ux-pro-max
  - floor 标注
  - prop 标注
  - 手动录入
  - JSON 导出
related_archives:
  - 20260421-splat-studio-port
  - 20260422-splat-studio-meta加载
---

# SplatStudio 场景配置编辑器（精化版 v1.1）

> **变更记录**: v1.1 合并 CLARIFY 阶段 5 条澄清结论（详见 `02_clarify_log.md`）
> 所有澄清引入的规则以 **`[澄清]`** 前缀标注

## 1. 背景与目标

### 1.1 背景

- 前序需求 `20260422-splat-studio-meta加载` 已完成：通过 URL 加载 `meta.json`，并以**只读**方式展示 5 个顶层节点（`gaussianSplatting` / `collision` / `terrain` / `lighting` / `camera`）。
- 当前 SplatStudio 的场景面板（HierarchyPanel）与属性面板（InspectorPanel）停留在"只读浏览"能力，`types/scene.ts` 中已预留 `FloorObject` / `PropObject` / `MetaNodeObject` 三种节点类型，但缺少真正的编辑能力。
- 业务侧需要编辑器产出一份**独立**的场景标注配置 `scene-config.json`，用于剧情引擎、AI 场景理解等下游系统消费（配置结构见 § 3.1）。
- 前序 `LL-007`（编辑器 UI 主役原则）已沉淀："场景管理/资源管理"类面板需遵循三原则（主役/删减/抑制），本次面板重做需严格对齐。

### 1.2 目标

把 SplatStudio 从"meta.json 只读浏览器"升级为"scene-config.json 配置编辑器"：

1. **数据模型**：定义 scene-config.json 的类型层与默认值工厂函数
2. **UI/UX 重做**：场景面板（HierarchyPanel）+ 属性面板（InspectorPanel）按 `ui-ux-pro-max` 的设计原则重做，延续现有 Tailwind 深色主题做精细化打磨（非颠覆性改版）
3. **手动录入**：Meta 基础信息 + Floor 列表 + Prop 列表的所有字段均可通过属性面板录入/编辑
4. **新建/删除**：UI 驱动的 Floor / Prop 条目增删（带二次确认）
5. **校验**：id 场景内唯一、必填字段、数值范围
6. **导出**：菜单栏「文件 → 导出配置」下载 `scene-config.json` 到本地

### 1.3 非目标（本期不做）

- ❌ **3D 框选 / Gizmo / 射线拾取**：属性面板纯手动录入，无 3D 交互（下期再做）
- ❌ **自动保存 / localStorage 持久化**：本期仅手动导出，刷新即丢失（未来扩展）
- ❌ **上传到后端 / CDN**：仅本地下载
- ❌ **meta.json 的编辑**：加载的 meta.json 保持只读（由前序需求完成）
- ❌ **scene-config.json 的加载/导入**：本期仅导出，不做导入（下期再做）
- ❌ **触碰 viewer-sdk / creative-viewer**：改动范围严格限制在 `packages/scene-operator-template/h5/src/pages/splat-studio/`
- ❌ **重构 `SceneEngine`** 本地栅格实现
- ❌ **校验错误自动跳转到对应字段的交互**（本期 Dialog 只展示错误列表 + 关闭按钮）— **`[澄清]` from Q5**

---

## 2. 用户角色与使用场景

| 角色 | 使用场景 |
|---|---|
| 内部场景编辑者 | 加载真实 meta.json 场景后，基于可视化参考，手动录入场景级 Meta 信息 + 地面标注 + 对象标注，导出 scene-config.json 交给下游剧情/AI 系统 |
| 场景制作 QA | 快速验证 scene-config.json 的字段是否齐全、格式是否正确 |

**主流程**（与原 PRD 一致）:
1. 用户进入 `/#/splat-studio`，通过前序需求加载 meta.json 场景
2. 场景面板 Tab 切换到「**编辑**」分组，看到 Meta / Floor / Prop 三个分组
3. 点击 Meta 分组 → 属性面板编辑 `sceneId / name / description / bounds`
4. 点击「新增 Floor」按钮 → 场景面板插入默认 Floor 条目 → 属性面板展开编辑表单
5. 在属性面板录入 `id / name / description / position / dimensions`
6. 同理新增 Prop 条目，编辑 `id / name / description / category / position / dimensions / rotation.y`
7. 菜单栏 → 文件 → 「导出配置」→ 浏览器下载 `scene-config.json`
8. 如录入不合法（id 重复 / 必填缺失 / 数值异常），导出前弹出 **`[澄清]` Dialog**（标题"导出校验未通过" + 错误列表 + 关闭按钮），阻止导出

---

## 3. 功能需求

### 3.1 数据模型定义（`types/scene-config.ts`，新增）

- **描述**: 独立定义 scene-config.json 的类型，与现有 `types/scene.ts` 的 SceneObject 类型解耦
- **优先级**: P0
- **验收标准**:
  - [ ] 定义 `SceneConfig` 接口（顶层）:
    ```ts
    interface SceneConfig {
      sceneId: string;
      name: string;
      description: string;
      bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
      floor: FloorConfigItem[];
      prop: PropConfigItem[];
    }
    ```
  - [ ] 定义 `FloorConfigItem`:
    ```ts
    interface FloorConfigItem {
      id: string;                  // 必填、场景内唯一、[澄清] 严格 ASCII: /^[a-zA-Z][a-zA-Z0-9_]*$/
      name: string;                // 必填、中文描述允许
      description: string;         // [澄清] 统一用字符串（默认 ""），不使用 optional；导出时保留空串
      type: 'floor';               // 字面量常量
      position: { x: number; y: number; z: number };
      dimensions: { width: number; depth: number }; // 不含 height
    }
    ```
  - [ ] 定义 `PropConfigItem`:
    ```ts
    interface PropConfigItem {
      id: string;                  // 必填、场景内唯一、[澄清] 严格 ASCII
      name: string;                // 必填、中文允许
      description: string;         // [澄清] 同 Floor，默认 ""
      category: PropCategory;      // [澄清] 默认 'decoration'，不再 optional
      type: 'prop';                // 字面量常量
      position: { x: number; y: number; z: number }; // 底部中心点
      dimensions: { x: number; y: number; z: number }; // 三维尺寸
      rotation: { y: number };     // 仅 y 轴，[澄清] 归一化到 [0, 360)
    }
    ```
  - [ ] 定义 `PropCategory` 联合类型（首期支持 8 类）:
    ```ts
    type PropCategory =
      | 'landmark'    // 地标
      | 'furniture'   // 家具
      | 'residence'   // 住宅
      | 'nature'      // 自然
      | 'decoration'  // 装饰（默认）
      | 'vehicle'     // 交通工具
      | 'building'    // 建材
      | 'character';  // 角色
    ```
  - [ ] 导出 `PROP_CATEGORY_LABELS: Record<PropCategory, string>` 用于 UI 选项展示（中文 label）
  - [ ] **`[澄清]`** 导出数值工具函数 `round2(n: number): number`（`Math.round(n * 100) / 100`）和 `normalizeRotationY(y: number): number`（`((y % 360) + 360) % 360`，含 round2）
  - [ ] 导出默认值工厂：
    - `createDefaultSceneConfig()` — 返回 `{ sceneId: '', name: '', description: '', bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }, floor: [], prop: [] }`
    - `createDefaultFloor(existingIds: string[]): FloorConfigItem` — 返回 `{ id: generateUniqueId('floor', existingIds), name: '', description: '', type: 'floor', position: { x: 0, y: 0.01, z: 0 }, dimensions: { width: 10, depth: 10 } }`  **`[澄清]` y=0.01**
    - `createDefaultProp(existingIds: string[]): PropConfigItem` — 返回 `{ id: generateUniqueId('prop', existingIds), name: '', description: '', category: 'decoration', type: 'prop', position: { x: 0, y: 0, z: 0 }, dimensions: { x: 1, y: 1, z: 1 }, rotation: { y: 0 } }`  **`[澄清]` category='decoration'**
  - [ ] `generateUniqueId(prefix, existingIds)` 工具函数：从 `prefix_1` 开始递增，跳过已占用编号

### 3.2 Store 扩展（`stores/scene.ts`）

- **描述**: 引入 scene-config 的响应式状态与 CRUD actions；互斥选中态管理
- **优先级**: P0
- **验收标准**:
  - [ ] 新增 state：`sceneConfig: SceneConfig`（始终存在，初始值为 `createDefaultSceneConfig()`）
  - [ ] 新增 state：`selectedConfigKey: { kind: 'meta' } | { kind: 'floor'; id: string } | { kind: 'prop'; id: string } | null`
  - [ ] **`[澄清]` 互斥选中态**: 新增 action `selectConfig(key)`、`selectMetaNode(id)`（以及修改现有选中逻辑）：
    - `selectConfig(key)` → `selectedConfigKey = key; selectedId = null`
    - `selectMetaNode(id)` → `selectedId = id; selectedConfigKey = null`
    - `clearSelection()` → 两者都置 null
  - [ ] 新增 action `updateSceneMeta(patch: Partial<Pick<SceneConfig, 'sceneId' | 'name' | 'description' | 'bounds'>>): void`
    - **`[澄清]`** 数值字段（bounds.minX/maxX/minZ/maxZ）内部 round2 处理
  - [ ] 新增 action `addFloor(): FloorConfigItem`（返回新建项，自动 `selectConfig({ kind: 'floor', id })`）
  - [ ] 新增 action `updateFloor(id: string, patch: Partial<FloorConfigItem>): void`
    - **`[澄清]`** position.x/y/z、dimensions.width/depth 内部 round2
  - [ ] 新增 action `removeFloor(id: string): void`
    - **`[澄清]`** 如果 `selectedConfigKey?.kind === 'floor' && selectedConfigKey.id === id` → 调 `clearSelection()`
  - [ ] 新增 action `addProp(): PropConfigItem`（同 Floor）
  - [ ] 新增 action `updateProp(id: string, patch: Partial<PropConfigItem>): void`
    - **`[澄清]`** position/dimensions 内部 round2；rotation.y 内部 `normalizeRotationY` 处理
  - [ ] 新增 action `removeProp(id: string): void`
    - **`[澄清]`** 同 removeFloor 的悬空引用清理
  - [ ] 新增 getter `configValidationErrors: ConfigValidationError[]`（按 § 3.6 规则计算）
  - [ ] 新增 getter **`[澄清]` `canExportConfig: boolean`**: `sceneId !== '' || floor.length > 0 || prop.length > 0`
  - [ ] 所有 update action 必须用 patch 合并，**禁止直接替换整个对象**

### 3.3 场景面板重做（`components/panels/HierarchyPanel.vue`）

- **描述**: 按 `ui-ux-pro-max` 原则重做层级树，区分「只读元数据」与「可编辑对象」
- **优先级**: P0
- **验收标准**:
  - [ ] **顶部 Tab 切换**（交给 ui-ux-pro-max skill 决定 Tab 还是 Accordion 视觉形式）:
    - 「**编辑**」Tab：展示 scene-config 的 Meta + Floor 列表 + Prop 列表（可编辑）
    - 「**元数据**」Tab：展示 meta.json 加载出的 5 个只读节点
    - **`[澄清]`** Tab 切换时 `selectedConfigKey` 和 `selectedId` 的当前值**保持不变**；属性面板按非空项决定渲染分支
  - [ ] **编辑** Tab 内结构（三段式）:
    1. **Meta 行**：单行展示 `sceneConfig.name || sceneConfig.sceneId || '未命名场景'`，点击调用 `selectConfig({ kind: 'meta' })`；左侧图标 `Globe`
    2. **Floor 分组**：分组头部显示 `地面（N）` + 「**+ 新增**」按钮；展开后列出所有 FloorConfigItem，每行 `name || id || '未命名地面'` + 删除图标（hover 显示）
    3. **Prop 分组**：分组头部显示 `对象（N）` + 「**+ 新增**」按钮；展开后列出所有 PropConfigItem，每行 `name || id || '未命名对象'` + category 小标签（用 PROP_CATEGORY_LABELS[category]）+ 删除图标（hover 显示）
  - [ ] 选中态视觉：延续当前 Tailwind 配色（`bg-accent/10` + `border-accent`），点击任意节点调用对应 select action
  - [ ] 空态设计（遵循 LL-007）:
    - Floor / Prop 分组为空时：一句话引导 + 「新增第一个地面/对象」单 CTA（实色 + 占满分组宽度）
  - [ ] 删除操作：点击删除图标 → 弹出轻量确认（原生 `confirm()` 或已有 Dialog 组件），确认后调用 `removeFloor/removeProp`
  - [ ] **保留** 原 HierarchyPanel 中场景管理卡片（加载 meta.json、关闭场景），位置延续现有设计

### 3.4 属性面板重做（`components/panels/InspectorPanel.vue`）

- **描述**: 按 `ui-ux-pro-max` 原则重做表单布局，按 `selectedConfigKey.kind` 分三种表单模式
- **优先级**: P0
- **验收标准**:
  - [ ] 未选中任何节点（`selectedConfigKey == null` 且 `selectedId == null`）：保留现有空态（选择提示）
  - [ ] **`[澄清]` 渲染分支优先级**: 先判 `selectedConfigKey`（可编辑），再判 `selectedId`（只读）——互斥保证同一时刻仅一个非空，安全
  - [ ] `selectedConfigKey.kind === 'meta'` → 展示 **Meta 表单**:
    - `sceneId`（text input，英文，placeholder: `chinese_courtyard`，失焦校验字符集）
    - `name`（text input，中文）
    - `description`（textarea，3-5 行，允许空）
    - `bounds` 分组（4 个 number input，两行两列：minX/maxX/minZ/maxZ，**`[澄清]` step=0.01**）
  - [ ] `selectedConfigKey.kind === 'floor'` → 展示 **Floor 表单**:
    - 基础分组：`id`（text + 唯一性校验 + 字符集校验）、`name`、`description`
    - Position 分组（3 个 number input：x/y/z，**`[澄清]` step=0.01**）
    - Dimensions 分组（2 个 number input：width/depth，**`[澄清]` step=0.01**）
  - [ ] `selectedConfigKey.kind === 'prop'` → 展示 **Prop 表单**:
    - 基础分组：`id`、`name`、`description`、`category`（select，使用 `PROP_CATEGORY_LABELS` 作为选项）
    - Position 分组（3 个 number input：x/y/z，step=0.01）
    - Dimensions 分组（3 个 number input：x/y/z，step=0.01）
    - Rotation 分组（1 个 number input：y，单位 °，**`[澄清]` 允许任意输入（含负数、>360）；失焦时 store 内部归一化到 [0, 360)，并用 store 的值覆盖 input 显示**）
  - [ ] 原 `floor` / `prop` / `meta` 节点（来自 MetaNodeObject）分支**保留不动**（只读分支）
  - [ ] **`[澄清]` 提交策略**: 所有输入字段采用 `@blur` 提交到 store（避免高频 re-render；rotation.y 归一化也在 blur 时生效）
  - [ ] 字段级校验错误：在对应字段下方以红字展示（如"id 已存在"、"必填"、"必须 > 0"、"id 仅支持英文、数字、下划线，且必须以字母开头"）
  - [ ] 视觉规范：延续现有 Tailwind 深色主题

### 3.5 菜单栏导出（`components/layout/MenuBar.vue`）

- **描述**: 「文件」菜单新增「导出配置」入口
- **优先级**: P0
- **验收标准**:
  - [ ] 「文件」菜单新增 `导出配置` 项，位置在「关闭场景」之后
  - [ ] **`[澄清]` 启用条件**: 仅当 `sceneStore.canExportConfig === true` 时可点击；否则灰色禁用 + tooltip「请先录入场景信息或新增至少一个对象/地面」
  - [ ] 启用条件与 `sdkSceneUrl` **解耦**（即使未加载 meta.json 也可以导出，只要 sceneConfig 有实质内容）
  - [ ] 点击 → 若 `configValidationErrors.length > 0`：**`[澄清]`** 弹出 **导出错误 Dialog**（标题"导出校验未通过" + 错误列表按 path 分组 + 「关闭」按钮），阻止导出
  - [ ] 点击 → 若校验通过：触发浏览器下载
    - 文件名：`${safeFilename(sceneConfig.sceneId)}.json`，其中 `safeFilename(s) = /^[a-zA-Z0-9_-]+$/.test(s) ? s : 'scene-config'` —— **`[澄清]`** sceneId 字符集已由 Q3 保证为 ASCII，此处做 fallback 防御
    - 内容：`JSON.stringify(sceneConfig, null, 2)`，UTF-8 编码
  - [ ] 下载实现：Blob + `URL.createObjectURL` + 临时 `<a>` 点击 + `revokeObjectURL`

### 3.6 校验规则（`utils/sceneConfigValidator.ts`，新增）

- **描述**: 纯函数，输出结构化错误列表
- **优先级**: P0
- **验收标准**:
  - [ ] 导出 `validateSceneConfig(config: SceneConfig): ConfigValidationError[]`
  - [ ] 导出类型 `ConfigValidationError = { path: string; kind: 'required' | 'duplicate-id' | 'invalid-id-format' | 'bounds-invalid' | 'dimensions-invalid'; message: string }`
  - [ ] **`[澄清]` 统一的 id 字符集正则**: `const ID_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*$/`
  - [ ] 校验规则:
    - **sceneId**: 必填、非空、`ID_REGEX` 通过
    - **name**: 必填、非空
    - **bounds**: `minX < maxX` 且 `minZ < maxZ`
    - **floor[i].id**: 必填、非空、`ID_REGEX` 通过、在 `floor[] ∪ prop[]` 中唯一
    - **floor[i].name**: 必填
    - **floor[i].dimensions**: `width >= 0.01 && depth >= 0.01`  **`[澄清]` 对齐 round2 精度**
    - **prop[i].id**: 同 floor[i].id
    - **prop[i].name**: 必填
    - **prop[i].dimensions**: `x >= 0.01 && y >= 0.01 && z >= 0.01`
    - **prop[i].rotation.y**: 无硬约束（store 已保证归一化）
  - [ ] 错误消息统一中文，e.g. `"id 仅支持英文、数字、下划线，且必须以字母开头"`、`"id "xxx" 已存在"`
  - [ ] 纯函数、无副作用、不抛异常

### 3.7 SplatStudio 桥接（`SplatStudio.vue`）

- **描述**: 挂载导出错误 Dialog，桥接菜单事件
- **优先级**: P1
- **验收标准**:
  - [ ] 监听 MenuBar 的 `export-config` 事件 → 调用导出逻辑（存在 Store 或工具函数中）
  - [ ] **`[澄清]`** 若校验失败 → 设置 `showExportErrorDialog = true` + `exportErrors = configValidationErrors`
  - [ ] 挂载 `<ExportErrorDialog v-model:visible="showExportErrorDialog" :errors="exportErrors" />`（新建或复用现有 Dialog）

---

## 4. 非功能需求

### 4.1 UI/UX 设计原则（交给 `ui-ux-pro-max` skill 落地）

- **风格基线**: 延续现有 splat-studio 的 Tailwind 深色主题（`bg-panel` / `bg-surface` / `text-primary` / `border-border` / `accent`），**不做颠覆性改版**，仅做精细化打磨
- **必须遵守 LL-007 三原则**:
  1. **主役原则**：每种状态只有 1 个主 CTA（如空态 Floor 分组的「新增第一个地面」）
  2. **删减原则**：禁止假按钮、禁止与其他面板重复的元数据展示
  3. **抑制原则**：次要动作（如删除）用 ghost 样式 + hover 才显示
- **信息密度**: 编辑器场景允许高信息密度，但不牺牲可读性
- **一致性**: 所有 number input 对齐、所有 select 样式统一、所有分组标题格式统一

### 4.2 性能

- 表单输入采用 **`[澄清]` @blur 提交**，避免键入触发 re-render
- `validateSceneConfig` 在 100 条 floor + 100 条 prop 规模下 < 5ms（单测验证）
- Store 的 round2 / normalizeRotationY 操作复杂度 O(1)

### 4.3 兼容性

- 扩展 store 不破坏现有 `sdkSceneUrl` / `meta` / `objects` / `selectedId` 状态（Viewport / 现有 InspectorPanel 存量分支）
- **`[澄清]`** `selectedConfigKey` 与 `selectedId` **互斥**，通过 `selectConfig/selectMetaNode/clearSelection` 统一管理

### 4.4 可访问性

- 所有可点击元素要有 hover/focus 视觉反馈
- 表单字段要有明确的 label
- 删除按钮图标 + tooltip + `aria-label`
- **`[澄清]`** 导出菜单禁用态要有 tooltip 解释原因

### 4.5 健壮性

- 导出前校验必须执行；校验失败严格阻止下载
- 删除选中节点时，store action 内部必须 `clearSelection()`
- 新建节点的默认 id 必须保证当前场景内唯一（`generateUniqueId` 基于 existingIds 计算最大可用编号）
- **`[澄清]`** 下载文件名 fallback 为 `scene-config.json`（当 sceneId 为空或不合法 ASCII 时）—— 理论上 sceneId 已通过校验器保证合法，此处为防御性编程

---

## 5. 约束与假设

### 5.1 硬约束

1. **改动范围**: 严格限制在 `packages/scene-operator-template/h5/src/pages/splat-studio/`
2. **零改动 viewer-sdk / creative-viewer**
3. **不做 3D 交互**: 本期纯手动录入
4. **不做导入**: 本期仅导出
5. **不改前序只读能力**: meta.json 节点 + Viewport 逻辑保持不变
6. **样式变量复用**: 严禁新增 Tailwind 颜色变量（LL-001）
7. **样式隔离**: Vue scoped 样式遵循 LL-002
8. **`[澄清]` id 字符集**: sceneId / floor.id / prop.id 统一 `/^[a-zA-Z][a-zA-Z0-9_]*$/`
9. **`[澄清]` 选中态互斥**: `selectedConfigKey` 与 `selectedId` 任一时刻仅一个非空
10. **`[澄清]` 数值精度**: 所有 position/dimensions/bounds 导出时 round 到 2 位小数
11. **`[澄清]` Rotation.y 归一化**: store 内部归一到 [0, 360)

### 5.2 技术假设

- 浏览器支持 `Blob` + `URL.createObjectURL`
- scene-config.json 规模 < 1MB（手动录入）
- 用户的 meta.json 加载状态与 sceneConfig 编辑**解耦**（可独立操作）

### 5.3 存量遗留（本次不处理）

- `InspectorPanel.vue` 存量 `selected.category` TS 错误：**保留不修**
- `stores/scene.ts` 原 Mock `loadScene()`：保留 `@deprecated` 注释

---

## 6. 影响范围

### 6.1 涉及模块（全部在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 内）

| 文件 | 操作 | 说明 |
|---|---|---|
| `types/scene-config.ts` | **新** | SceneConfig 类型 + 工厂 + 工具函数（round2 / normalizeRotationY / generateUniqueId） + PROP_CATEGORY_LABELS |
| `utils/sceneConfigValidator.ts` | **新** | 纯函数校验器（ID_REGEX + 9 条规则） |
| `utils/sceneConfigExporter.ts` | **新** | Blob 下载封装 + 文件名 fallback |
| `stores/scene.ts` | 改 | 新增 sceneConfig 状态 + 9 个 CRUD actions（含 selectConfig/selectMetaNode/clearSelection）+ canExportConfig / configValidationErrors getters |
| `components/panels/HierarchyPanel.vue` | 改 | Tab 切换 + 编辑分组 + 新增/删除按钮 |
| `components/panels/InspectorPanel.vue` | 改 | 三种编辑表单分支（meta/floor/prop config）+ blur 提交策略 |
| `components/layout/MenuBar.vue` | 改 | 「导出配置」菜单项 + 禁用条件 |
| `components/dialogs/ExportErrorDialog.vue` | **新** | 导出校验错误展示 Dialog |
| `SplatStudio.vue` | 改 | 挂载 ExportErrorDialog + 事件桥接 |

### 6.2 不涉及

- `packages/viewer-sdk/`（零改动）
- `packages/scene-operator-template/h5/src/pages/creative-viewer/`（零改动）
- 数据库 / 后端 / CI（N/A）

---

## 7. 开放问题（精化后）

- [x] ~~[AI 推断] 场景面板 Tab vs Accordion~~ → 视觉形式交给 ui-ux-pro-max skill 在 DESIGN 阶段决定（保留）
- [x] ~~[AI 推断] 导出错误提示形式~~ → **`[澄清]` Dialog**（Q5 已定）
- [x] ~~[AI 推断] Inspector 表单提交策略~~ → **`[澄清]` @blur 提交**（Q4 上下文推断）
- [x] ~~[AI 推断] category 的默认值~~ → **`[澄清]` `decoration`**（Q5 已定）
- [x] ~~[AI 推断] Floor.position.y 默认值~~ → **`[澄清]` 0.01**（Q5 已定）
- [ ] **下期联动**：scene-config.json 的加载回显、3D 框选/Gizmo 交互、localStorage 自动保存（已列入 NON-GOAL）

---

## 8. 知识库参考

### 8.1 强相关历史归档

- `REQ-20260421-splat-studio-port`: UI 壳层移植 + Tailwind 配色（LL-001/002/003 来自此归档）
- `REQ-20260422-splat-studio-meta加载`（直接前序）:
  - 已落地 `sdkSceneUrl` / `meta` / `objects` / `selectedId` / `OpenSceneUrlDialog` / Viewport 双引擎切换
  - 已沉淀 LL-004/005/006/007

### 8.2 必须遵守的踩坑经验（硬约束）

- **LL-001 (high)**: 不新增颜色，复用现有变量
- **LL-002 (medium)**: 全局样式重置放非 scoped 块
- **LL-003 (medium)**: 列表区用 `overflow-y: auto`，禁止 overlay
- **LL-004 (medium)**: Pinia setup-store 合并 Phase 09/10 实现
- **LL-005 (high)**: 本需求无 async watch 场景，但 Dialog 的 DOM 测试如涉及请遵循
- **LL-006 (high)**: 不触碰 Viewport，延续前序方案
- **LL-007 (medium)**: 编辑器 UI 三原则 → **核心验收标准**，§ 3.3 / § 3.4 已映射

### 8.3 相关项目约定

- **INIT-005**: H5 Vue3 + Vite + Pinia + Tailwind
- **INIT-006**: 组件 → store action → 响应式 state → re-render
- **CONV-001**: Node.js >= 22.0.0

### 8.4 风险盲区清单（DESIGN 阶段反向校准）

1. **表单高频 re-render** — **`[澄清]` blur 提交已规避**
2. **id 校验竞态** — `generateUniqueId(existingIds)` 基于现有 ids 计算最大编号 +1
3. **删除选中节点悬空** — store action 内部 `clearSelection()`（§ 3.2 已明确）
4. **Tab 切换选中态丢失** — **`[澄清]` 明确验收标准**（§ 3.3）
5. **下载文件名特殊字符** — **`[澄清]` sceneId 强制 ASCII + fallback 防御**
6. **校验错误 i18n** — 本期统一中文
7. **Prop category undefined** — **`[澄清]` 默认 'decoration'，不再 undefined**
8. **`[澄清]` 新增盲区: rotation.y 归一化时机** — 录入时 vs 导出时 → 已定为「store 内部 blur 时归一化」
9. **`[澄清]` 新增盲区: sceneId 为空时导出按钮禁用** — 已定为 `canExportConfig` getter

---

<!-- @changelog -->
| 版本   | 变更说明                                             | 关联                                           |
| v1.0.0 | 初始 PRD                                            | REQ: 20260422-splat-studio-scene-config-editor |
| v1.1.0 | CLARIFY 合并 5 条澄清结论（Q1-Q5）+ 2 条新增盲区    | REQ: 20260422-splat-studio-scene-config-editor / Phase 05 |
<!-- /@changelog -->

@author v_djlzhou
