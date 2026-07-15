---
req_id: 20260422-splat-studio-scene-config-editor
title: SplatStudio 场景配置编辑器（scene-config.json 导出 + 场景/属性面板 UI/UX 重做）
priority: P1
created_at: 2026-04-22T17:52:00+08:00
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

# SplatStudio 场景配置编辑器（scene-config.json 导出 + 场景/属性面板 UI/UX 重做）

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

---

## 2. 用户角色与使用场景

| 角色 | 使用场景 |
|---|---|
| 内部场景编辑者 | 加载真实 meta.json 场景后，基于可视化参考，手动录入场景级 Meta 信息 + 地面标注 + 对象标注，导出 scene-config.json 交给下游剧情/AI 系统 |
| 场景制作 QA | 快速验证 scene-config.json 的字段是否齐全、格式是否正确 |

**主流程**：
1. 用户进入 `/#/splat-studio`，通过前序需求加载 meta.json 场景
2. 场景面板 Tab 切换到「**编辑**」分组，看到 Meta / Floor / Prop 三个分组
3. 点击 Meta 分组 → 属性面板编辑 `sceneId / name / description / bounds`
4. 点击「新增 Floor」按钮 → 场景面板插入默认 Floor 条目 → 属性面板展开编辑表单
5. 在属性面板录入 `id / name / description / position / dimensions`
6. 同理新增 Prop 条目，编辑 `id / name / description / category / position / dimensions / rotation.y`
7. 菜单栏 → 文件 → 「导出配置」→ 浏览器下载 `scene-config.json`
8. 如录入不合法（id 重复 / 必填缺失），导出前弹出校验错误提示，阻止导出

---

## 3. 功能需求

### 3.1 数据模型定义（`types/scene-config.ts`，新增）

- **描述**: 独立定义 scene-config.json 的类型，与现有 `types/scene.ts` 的 Scene**Object** 类型解耦（避免污染 meta 节点展示逻辑）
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
      id: string;                  // 必填、场景内唯一、英文
      name: string;                // 必填、中文描述
      description?: string;        // 可选
      type: 'floor';               // 字面量常量
      position: { x: number; y: number; z: number };
      dimensions: { width: number; depth: number }; // 不含 height
    }
    ```
  - [ ] 定义 `PropConfigItem`:
    ```ts
    interface PropConfigItem {
      id: string;                  // 必填、场景内唯一、英文
      name: string;                // 必填、通用化命名
      description?: string;        // 可选
      category?: PropCategory;     // 可选（首次新建可为空）
      type: 'prop';                // 字面量常量
      position: { x: number; y: number; z: number }; // 底部中心点
      dimensions: { x: number; y: number; z: number }; // 三维尺寸
      rotation: { y: number };     // 仅 y 轴，面向 +z 为 0°
    }
    ```
  - [ ] 定义 `PropCategory` 联合类型（首期支持）:
    ```ts
    type PropCategory =
      | 'landmark'    // 地标
      | 'furniture'   // 家具
      | 'residence'   // 住宅
      | 'nature'      // 自然
      | 'decoration'  // 装饰
      | 'vehicle'     // 交通工具
      | 'building'    // 建材
      | 'character';  // 角色
    ```
  - [ ] 导出 `PROP_CATEGORY_LABELS: Record<PropCategory, string>` 用于 UI 选项展示（中文 label）
  - [ ] 导出默认值工厂：`createDefaultSceneConfig() / createDefaultFloor() / createDefaultProp()`，用于「新建」操作

### 3.2 Store 扩展（`stores/scene.ts`）

- **描述**: 引入 scene-config 的响应式状态与 CRUD actions
- **优先级**: P0
- **验收标准**:
  - [ ] 新增 state：`sceneConfig: SceneConfig`（始终存在，初始值为 `createDefaultSceneConfig()`）
  - [ ] 新增 state：`selectedConfigKey: { kind: 'meta' } | { kind: 'floor'; id: string } | { kind: 'prop'; id: string } | null`（当前选中的可编辑节点，与现有 `selectedId` 独立）
  - [ ] 新增 action `updateSceneMeta(patch: Partial<Pick<SceneConfig, 'sceneId' | 'name' | 'description' | 'bounds'>>): void`
  - [ ] 新增 action `addFloor(): FloorConfigItem`（返回新建项，自动 `selectedConfigKey = { kind: 'floor', id: newId }`）
  - [ ] 新增 action `updateFloor(id: string, patch: Partial<FloorConfigItem>): void`
  - [ ] 新增 action `removeFloor(id: string): void`
  - [ ] 新增 action `addProp(): PropConfigItem`（同 Floor）
  - [ ] 新增 action `updateProp(id: string, patch: Partial<PropConfigItem>): void`
  - [ ] 新增 action `removeProp(id: string): void`
  - [ ] 新增 getter `configValidationErrors: ConfigValidationError[]`（按 § 3.6 规则计算）
  - [ ] 所有 update action 必须用 patch 合并（如 position 支持 `updateFloor(id, { position: { ...old, x: 10 } })`），**禁止直接替换整个对象**

### 3.3 场景面板重做（`components/panels/HierarchyPanel.vue`）

- **描述**: 按 `ui-ux-pro-max` 原则重做层级树，区分「**只读元数据**」与「**可编辑对象**」
- **优先级**: P0
- **验收标准**:
  - [ ] **顶部 Tab / 分组切换**（由 ui-ux-pro-max skill 设计阶段决定 Tab 还是 Accordion）:
    - 「**编辑**」Tab：展示 scene-config 的 Meta + Floor 列表 + Prop 列表（可编辑）
    - 「**元数据**」Tab：展示 meta.json 加载出的 5 个只读节点（延续前序需求的 MetaNodeObject）
  - [ ] **编辑** Tab 内结构（三段式）:
    1. **Meta 行**：单行展示 `scene.name || '未命名场景'`，点击选中（`selectedConfigKey = { kind: 'meta' }`）；左侧图标 `Globe`
    2. **Floor 分组**：分组头部显示 `地面（N）` + 「**+ 新增**」按钮；展开后列出所有 FloorConfigItem，每行 `name || id || '未命名地面'` + 删除图标（hover 显示）
    3. **Prop 分组**：分组头部显示 `对象（N）` + 「**+ 新增**」按钮；展开后列出所有 PropConfigItem，每行 `name || id || '未命名对象'` + category 小标签 + 删除图标（hover 显示）
  - [ ] 选中态视觉：延续当前 Tailwind 配色（`bg-accent/10` + `border-accent`），点击任意节点更新 `selectedConfigKey`
  - [ ] 空态设计（遵循 LL-007）:
    - Floor / Prop 分组为空时：一句话引导 + 「新增第一个地面/对象」单 CTA（实色 + 占满分组宽度）
    - 不堆砌说明文字、不放假按钮
  - [ ] 删除操作：点击删除图标 → 弹出轻量确认（原生 `confirm()` 或已有 Dialog 组件），确认后调用 `removeFloor/removeProp`
  - [ ] **保留** 原 HierarchyPanel 中场景管理卡片（加载 meta.json、关闭场景），位置延续现有设计（§ 5 约束）
  - [ ] **删除** 原 Mock 数据驱动的层级树展示逻辑（已被 Tab 替代）

### 3.4 属性面板重做（`components/panels/InspectorPanel.vue`）

- **描述**: 按 `ui-ux-pro-max` 原则重做表单布局，按 `selectedConfigKey.kind` 分三种表单模式
- **优先级**: P0
- **验收标准**:
  - [ ] 未选中任何节点（`selectedConfigKey == null` 且 `selectedId == null`）：保留现有空态（选择提示），不改
  - [ ] `selectedConfigKey.kind === 'meta'` → 展示 **Meta 表单**:
    - `sceneId`（text input，英文，placeholder: `chinese_courtyard`）
    - `name`（text input，中文）
    - `description`（textarea，可选，3-5 行）
    - `bounds` 分组（4 个 number input，两行两列：minX/maxX/minZ/maxZ）
  - [ ] `selectedConfigKey.kind === 'floor'` → 展示 **Floor 表单**:
    - 基础分组：`id`（text + 唯一性校验）、`name`、`description`
    - Position 分组（3 个 number input，一行三列：x/y/z）
    - Dimensions 分组（2 个 number input，一行两列：width/depth）
  - [ ] `selectedConfigKey.kind === 'prop'` → 展示 **Prop 表单**:
    - 基础分组：`id`、`name`、`description`、`category`（select，使用 `PROP_CATEGORY_LABELS` 作为选项）
    - Position 分组（3 个 number input：x/y/z）
    - Dimensions 分组（3 个 number input：x/y/z）
    - Rotation 分组（1 个 number input：y，单位 °，范围 0-360 循环）
  - [ ] 原 `floor` / `prop` / `meta` 节点（来自 MetaNodeObject）分支**保留不动**（存量只读分支，避免触碰现有 TS 错误）
  - [ ] 所有输入字段双向绑定 store 的 update actions，采用 **debounce 300ms** 或 **blur 提交** 避免高频 re-render
  - [ ] 字段级校验错误：在对应字段下方以红字展示（如"id 已存在"、"必填"、"必须 > 0"）
  - [ ] 视觉规范：延续现有 Tailwind 深色主题（`bg-panel` / `text-primary` / `border-border` 等已有变量），分组标题用已有 section header 样式

### 3.5 菜单栏导出（`components/layout/MenuBar.vue`）

- **描述**: 「文件」菜单新增「导出配置」入口
- **优先级**: P0
- **验收标准**:
  - [ ] 「文件」菜单新增 `导出配置` 项，位置在「关闭场景」之后（或由 ui-ux-pro-max 设计阶段调整）
  - [ ] 点击 → 若 `configValidationErrors.length > 0`：弹出错误列表（Dialog 或 toast），**阻止**导出
  - [ ] 点击 → 若校验通过：触发浏览器下载，文件名为 `${sceneConfig.sceneId || 'scene-config'}.json`
  - [ ] 下载内容：`JSON.stringify(sceneConfig, null, 2)`，UTF-8 编码
  - [ ] 下载实现：创建 Blob + `URL.createObjectURL` + 临时 `<a>` 点击 + revokeObjectURL 清理（无需新依赖）

### 3.6 校验规则（`utils/sceneConfigValidator.ts`，新增）

- **描述**: 纯函数，输出结构化错误列表
- **优先级**: P0
- **验收标准**:
  - [ ] 导出 `validateSceneConfig(config: SceneConfig): ConfigValidationError[]`
  - [ ] 导出类型 `ConfigValidationError = { path: string; kind: 'required' | 'duplicate-id' | 'invalid-id-format' | 'bounds-invalid' | 'dimensions-invalid'; message: string }`
  - [ ] 校验规则:
    - **sceneId**: 必填、非空、仅英文/数字/下划线（正则 `/^[a-zA-Z][a-zA-Z0-9_]*$/`）
    - **name**: 必填、非空
    - **bounds**: `minX < maxX` 且 `minZ < maxZ`
    - **floor[i].id**: 必填、非空、仅英文/数字/下划线、在 floor[] ∪ prop[] 中唯一
    - **floor[i].name**: 必填
    - **floor[i].dimensions**: `width > 0 && depth > 0`
    - **prop[i].id**: 同 floor[i].id（在 floor[] ∪ prop[] 全局唯一）
    - **prop[i].name**: 必填
    - **prop[i].dimensions**: `x > 0 && y > 0 && z > 0`
    - **prop[i].rotation.y**: 无硬约束（UI 层循环到 [0, 360)）
  - [ ] 纯函数、无副作用、不抛异常（返回空数组表示通过）

### 3.7 SplatStudio 桥接（`SplatStudio.vue`）

- **描述**: 挂载必要的 Dialog 或菜单事件桥接
- **优先级**: P1
- **验收标准**:
  - [ ] 监听 MenuBar 的 `export-config` 事件 → 调用导出逻辑
  - [ ] 如导出失败（校验错误）：展示错误 Dialog（可复用已有 Dialog 组件或 Toast 方案，由设计阶段决定）

---

## 4. 非功能需求

### 4.1 UI/UX 设计原则（交给 `ui-ux-pro-max` skill 落地）

- **风格基线**: 延续现有 splat-studio 的 Tailwind 深色主题（`bg-panel` / `bg-surface` / `text-primary` / `border-border` / `accent`），**不做颠覆性改版**，仅做精细化打磨
- **必须遵守 LL-007 三原则**:
  1. **主役原则**：每种状态只有 1 个主 CTA（如空态 Floor 分组的「新增第一个地面」）
  2. **删减原则**：禁止假按钮、禁止与其他面板重复的元数据展示
  3. **抑制原则**：次要动作（如删除）用 ghost 样式 + hover 才显示
- **信息密度**: 编辑器场景允许高信息密度（合理紧凑），但不牺牲可读性
- **层次感**: 分组标题 / 字段 label / input 之间通过字号、间距、颜色建立清晰层次
- **一致性**: 所有 number input 对齐、所有 select 样式统一、所有分组标题格式统一

### 4.2 性能

- 手动录入的 debounce / blur 策略必须避免每次按键触发 store 全量 re-compute
- `validateSceneConfig` 在 100 条 floor + 100 条 prop 的规模下执行时间 < 5ms（单元测试可验证）

### 4.3 兼容性

- 扩展 store 不破坏现有 `sdkSceneUrl` / `meta` / `objects` 状态的使用方（Viewport / 现有 InspectorPanel 存量分支）
- `selectedConfigKey` 与现有 `selectedId` 互斥或并存（设计阶段决定），不影响 meta 只读节点的选中行为

### 4.4 可访问性

- 所有可点击元素要有 hover/focus 视觉反馈
- 表单字段要有明确的 label（不能仅靠 placeholder）
- 删除按钮需要图标 + tooltip（纯图标按钮必须带 `aria-label`）

### 4.5 健壮性

- 导出前校验必须执行；校验失败的 scene-config **严格阻止**下载
- 用户删除选中节点时，`selectedConfigKey` 必须自动清空（避免引用不存在的 id）
- 新建节点的默认 id 必须保证当前场景内唯一（如 `floor_1` / `floor_2` 自增，跳过已占用编号）

---

## 5. 约束与假设

### 5.1 硬约束

1. **改动范围**: 严格限制在 `packages/scene-operator-template/h5/src/pages/splat-studio/`
2. **零改动 viewer-sdk / creative-viewer**
3. **不做 3D 交互**: 本期纯手动录入，禁止引入 TransformControls / raycaster / 鼠标框选
4. **不做导入**: 本期仅导出，scene-config.json 的加载回显留给下期
5. **不改前序只读能力**: meta.json 的 5 个只读节点及 Viewport 双引擎切换逻辑保持不变
6. **样式变量复用**: 严禁新增 Tailwind 颜色变量（LL-001），延续现有配色体系
7. **样式隔离**: Vue scoped 样式的全局重置规则遵循 LL-002（非 scoped + 通配符）

### 5.2 技术假设

- 浏览器支持 `Blob` + `URL.createObjectURL`（Chrome/Edge/Firefox 现代版本均支持）
- scene-config.json 规模假设 < 1MB（手动录入场景，不会爆炸）
- 用户的 meta.json 已经加载完成（不影响 scene-config 编辑，本需求的场景面板 Tab 独立于 meta 加载状态）

### 5.3 存量遗留（本次不处理）

- `InspectorPanel.vue` 原有访问 `selected.category` 的 TS 错误（来自前序 MetaNodeObject 分支）：**保留不修**
- `stores/scene.ts` 原有 Mock `loadScene()`：保留 `@deprecated` 注释

---

## 6. 影响范围

### 6.1 涉及模块

**全部集中在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内**

| 文件 | 操作 | 说明 |
|---|---|---|
| `types/scene-config.ts` | **新** | SceneConfig / FloorConfigItem / PropConfigItem 类型 + 默认值工厂 + PROP_CATEGORY_LABELS |
| `utils/sceneConfigValidator.ts` | **新** | 纯函数校验器 |
| `utils/sceneConfigExporter.ts` | **新**（可选，也可内联 MenuBar） | Blob 下载封装 |
| `stores/scene.ts` | 改 | 新增 sceneConfig 状态 + 8 个 CRUD actions + validation getter |
| `components/panels/HierarchyPanel.vue` | 改 | Tab 切换 + 编辑分组 + 新增/删除按钮 |
| `components/panels/InspectorPanel.vue` | 改 | 三种编辑表单分支（meta/floor/prop config） |
| `components/layout/MenuBar.vue` | 改 | 「导出配置」菜单项 |
| `SplatStudio.vue` | 改 | 事件桥接、可能的错误 Dialog 挂载 |

### 6.2 不涉及

- `packages/viewer-sdk/`（零改动）
- `packages/scene-operator-template/h5/src/pages/creative-viewer/`（零改动）
- 数据库 / 后端 / CI（N/A）

---

## 7. 开放问题

- [ ] **[AI 推断] 场景面板 Tab vs Accordion**：交给 ui-ux-pro-max skill 在 DESIGN 阶段最终决定（用户在 PRD 澄清中授权）
- [ ] **[AI 推断] 导出错误提示形式**：Dialog or Toast 由设计阶段决定
- [ ] **[AI 推断] Inspector 表单提交策略**：推荐 debounce 300ms；如用户偏好 blur 提交请在 DESIGN 阶段说明
- [ ] **[AI 推断] category 的默认值**：新建 prop 时 category 为 undefined（可选），要求用户在属性面板手动选择；如需预置默认值（如 `decoration`）请在 DESIGN 阶段说明
- [ ] **[AI 推断] Floor 的 position.y 默认值**：新建时取 `0`（用户示例中为 `0.01`，推测是业务侧避免 z-fighting，非强约束）；如需按示例默认 `0.01` 请在 DESIGN 阶段说明
- [ ] **下期联动**：scene-config.json 的**加载回显**、**3D 框选 / Gizmo 交互**、**localStorage 自动保存** 已列入 NON-GOAL，待本期落地后启动

---

## 8. 知识库参考

> 以下信息来自项目记忆与历史归档，**DESIGN 阶段必读**。

### 8.1 强相关历史归档

- **REQ-20260421-splat-studio-port**: SplatStudio UI 壳层移植，建立 Tailwind 配色体系（LL-001 / LL-002 / LL-003 来自此归档，必须遵守）
- **REQ-20260422-splat-studio-meta加载**（直接前序）:
  - 已落地 `sdkSceneUrl` / `meta` / `objects` / `OpenSceneUrlDialog` / Viewport 双引擎切换
  - 已沉淀 LL-004 / LL-005 / LL-006 / LL-007，本需求必须全部遵守
  - 本需求的 `types/scene-config.ts` 与前序的 `types/scene.ts` **并列独立**，不耦合

### 8.2 必须遵守的踩坑经验（硬约束）

- **LL-001 (high)**: Tailwind 颜色配置用嵌套对象结构 → 本需求**不新增颜色**，全部复用现有变量
- **LL-002 (medium)**: Vue scoped 样式无法穿透子组件 → 属性面板的 input focus 样式如需全局重置，放 `<style>` 非 scoped 块
- **LL-003 (medium)**: `overflow: overlay` 与 grid + aspect-square 冲突 → 场景面板列表区用 `overflow-y: auto`，禁止 overlay
- **LL-004 (medium)**: Pinia setup-style store 的 return 对象要一次性写完 → Phase 09/10 合并实现 `stores/scene.ts` 的扩展
- **LL-005 (high)**: Vue async watch 时序 `await nextTick() + setTimeout(0)` → 本需求无 async watch 场景，但导出前的 DOM 测试如涉及请遵循
- **LL-006 (high)**: ViewerSDK canvas 所有权 → 本需求不触碰 Viewport，延续前序方案
- **LL-007 (medium)**: 编辑器 UI 三原则（主役/删减/抑制）→ 本需求**核心验收标准**，§ 3.3 / § 3.4 已逐条映射

### 8.3 相关项目约定

- **INIT-005**: H5 演示应用基于 Vue3 + Vite + Pinia + Tailwind
- **INIT-006**: 数据流遵循"组件 → store action → 响应式 state → 组件 re-render"
- **CONV-001**: Node.js >= 22.0.0

### 8.4 风险盲区清单（来自 EV-004 方法论，DESIGN 阶段必须反向校准）

基于前序 splat-studio-meta加载 的盲区分析，本需求的**高盲区候选**：

1. **表单高频 re-render**: Inspector 每次键入都更新 store 可能触发整个面板树重算 → DESIGN 阶段必须指定 debounce/blur 策略并压测
2. **id 校验的竞态**: 用户连续新建 floor 时，`addFloor()` 的自增 id 生成必须避免撞号（原子递增 or 基于现有 ids 计算最大值 +1）
3. **删除选中节点的悬空引用**: 必须在 `removeFloor/removeProp` 内自动清空 `selectedConfigKey`
4. **Tab 切换时的选中态丢失**: 从「编辑」Tab 切到「元数据」Tab 再切回来，`selectedConfigKey` 应保持不变（用户心智模型）
5. **下载文件名的特殊字符**: 如用户 `sceneId = '中式庭院'`（含中文），下载文件名需 URL-encode 或 fallback 到 `scene-config.json`
6. **校验错误的国际化**：错误消息是否含业务术语直译（如"必填"vs"Required"）—本期统一中文
7. **Prop category 未选的导出表现**: 若 category 为 undefined，导出时是保留 key 还是省略 key？—建议省略（JSON.stringify 跳过 undefined）

---

## 9. 相关历史（由飞轮自动扫描 Phase 02）

| 归档 ID | 标题 | 重叠关键词 |
|---|---|---|
| `20260421-splat-studio-port` | SplatStudio 场景编辑器移植到 H5 项目 | `SplatStudio`, `h5` |
| `20260422-splat-studio-meta加载` | SplatStudio 接入 meta.json 加载（ViewerSDK 集成） | `SplatStudio`, `scene-operator-template`, `h5` |

> 这些归档的设计决策、踩坑经验已在 § 8 中合并引用，DESIGN 阶段必读。

---

<!-- @changelog -->
| 版本   | 变更说明           | 关联                                          |
| v1.0.0 | 初始 PRD          | REQ: 20260422-splat-studio-scene-config-editor |
<!-- /@changelog -->

@author v_djlzhou
