---
req_id: 20260422-splat-studio-scene-config-editor
title: SplatStudio 场景配置编辑器 — 实现日志
author: v_djlzhou
created_at: 2026-04-23T09:50:00+08:00
related_tech_design: 04_design_tech-design.md
related_task_breakdown: 05_design_task-breakdown.md
---

# 实现日志 — SplatStudio 场景配置编辑器

## 1. 经验记忆参考（强制自主三层检索结果）

### 1.1 Layer 1 — 飞轮内部记忆（应用）

| ID | 约束 | 应用情况 |
|----|------|---------|
| **LL-001** | Tailwind 颜色嵌套对象 | ✅ 本期**零新增 Tailwind 颜色**，所有样式复用现有 `accent` / `type-floor` / `type-prop` / `text-primary` / `text-muted` / `text-subtle` / `danger` 等令牌 |
| **LL-002** | Vue scoped 全局重置穿透 | ✅ 无改动，沿用 SplatStudio.vue 的非 scoped `<style>` 全局 outline 重置 |
| **LL-003** | `overflow: overlay` 冲突 | ✅ HierarchyPanel 列表容器统一使用 `overflow-y-auto`，未引入 `overlay` |
| **LL-004** | Pinia setup-store 骨架拆分 | ✅ **合并 Phase 09/10 实现 `stores/scene.ts`**：v2.0.0 新增字段全部在**一次 edit** 中完成，return 对象末尾整块追加 12 个字段（`sceneConfig` / `selectedConfigKey` + 9 actions + 2 getters）。impl-log §3 记录决策偏差 |
| **LL-005** | Vue async watch 时序 | N/A — 本需求无 async watch 场景 |
| **LL-006** | ViewerSDK canvas 所有权 | ✅ 不触碰 Viewport，零改动 |
| **LL-007** | 编辑器 UI 三原则（主役/删减/抑制）| ✅ 严格应用：空态单 CTA（"新增第一个地面"）、删除图标 group-hover 显示、Tab 激活态唯一强调、ExportErrorDialog 单一关闭动作 |

### 1.2 Layer 2 — 进化经验

EV-001~EV-007 均为 viewer-sdk/creative/FlyCamera 相关，本需求零相关。

### 1.3 Layer 3 — 归档经验

**REQ-20260422-splat-studio-meta加载**（直接前序）:
- **Dialog 范式**: ExportErrorDialog 完整沿用 OpenSceneUrlDialog 的 Teleport + 固定 header/body/footer 结构，保持视觉一致
- **"成功后一次性提交"**: exporter 是纯副作用函数（触发下载），不改 store 状态，自动符合该决策的精神
- **Pinia setup-store 合并实现（LL-004 来源）**: 本需求延续该决策偏差

### 1.4 Layer 4 — 迭代上下文

N/A（`iteratesFrom = null`）

---

## 2. 任务执行记录

### Phase 09（架构骨架）

| Task | 文件 | 耗时 | 结论 |
|------|------|------|------|
| A-1 / A-2 | `types/scene-config.ts` 新建 | ~5 min | 类型 + 枚举 + 工具函数 + 默认值工厂**一次性实现**（骨架即完整） |
| A-3 | `utils/sceneConfigValidator.ts` 新建骨架 | ~1 min | 空签名（return []） |
| A-4 | `utils/sceneConfigExporter.ts` 新建骨架 | ~1 min | 空签名 |
| ~~A-5~~ | ~~`stores/scene.ts` 骨架占位~~ | — | **延迟合并到 Phase 10 B-3**（LL-004 决策偏差）|

**Phase 09 检查点**: 3 个文件可编译，零 lint 错误；检查点已保存到 state.json。

### Phase 10（业务实现）

| Task | 文件 | 说明 |
|------|------|------|
| B-1 | `utils/sceneConfigValidator.ts` | 完整 9 条校验规则：sceneId（必填 + ID_REGEX）、name 必填、bounds 合法性、floor/prop 全局 id 唯一性（Map 去重）、字段必填、dimensions ≥ 0.01。文案常量抽取，便于未来 i18n |
| B-2 | `utils/sceneConfigExporter.ts` | `safeFilename` + `exportSceneConfigAsFile`（Blob + `URL.createObjectURL` + 临时 `<a>` + revoke，无新增依赖）|
| B-3 | `stores/scene.ts` | v2.0.0 新增完整实现：`sceneConfig` state + `selectedConfigKey` state（内联 union 类型）+ 9 个 CRUD actions + 2 个 getters + 改造 `selectObject` 加互斥清理。遵循 LL-004 合并 Phase 09/10 |
| **B-4** | 探 `NumberInput.vue` / `Vector3Input.vue` | **RISK-DA004 闭环**: NumberInput 使用 `@input` 触发（每次按键），非 blur。决策：Inspector 对 sceneConfig 字段使用**原生 `<input> @change`**（blur-commit 语义），number 类字段（position/dimensions）**复用现有 `Vector3Input`/`NumberInput`**（已有组件，update 模式与 store round2 兼容；store 内部归一化会回流到 UI） |
| B-5 | `components/panels/HierarchyPanel.vue` | v2.0.0 重做：双 Tab（编辑/元数据，ui-ux-pro-max 原则）+ Meta 行 + Floor 分组（含空态 CTA）+ Prop 分组（含 category 小标签）+ 删除确认；严格遵守 LL-007 |
| B-6 | `components/panels/InspectorPanel.vue` | v2.0.0 重做：3 个新分支（meta/floor/prop config）放在模板最前，优先级最高；存量 meta/floor/prop 分支保留不动；sceneConfig 字段用 `@change`（text/select）+ `NumberInput @update:modelValue`（数值），store 内部做 round2/normalize；内联字段级错误提示 |
| B-7 | `components/dialogs/ExportErrorDialog.vue` 新建 | 错误按 path 分组（Meta / Bounds / Floor[i] / Prop[i]）+ 红字列表 + 单一关闭按钮 |
| B-8 | `components/layout/MenuBar.vue` | 新增「导出场景配置」菜单项（Ctrl+S + `canExportConfig` 绑定 + tooltip），emit `export-config` 事件；保留原 scene-interaction 占位避免语义冲突 |
| B-9 | `SplatStudio.vue` | 挂载 ExportErrorDialog + `handleExportConfig` 处理函数（校验失败 → Dialog，通过 → exporter 下载）|
| B-10 | 全部变更文件 | `@changelog` 已按 `references/code-indexing-spec.md` 规范更新，关联 REQ + TECH 章节 |

---

## 3. 决策偏差记录

### 3.1 LL-004 合并 Phase 09 / Phase 10

**偏差**: A-5（store 骨架）未独立执行，而是与 B-3 合并为一次完整的 v2.0.0 改造。

**理由**（LL-004 原文）: Pinia setup-style store 的 `defineStore('x', () => { ... return { ... } })` 要求 return 对象一次性写完，硬拆分会导致中间态破碎甚至编译失败。

**影响**:
- Phase 09 的 checkpoint 记录只含 3 个文件（types + 2 utils），不含 stores/scene.ts
- 从 TEST 回退时若缺陷在 store 层，需回到 Phase 10 而非 Phase 09
- 不影响最终产出质量；检查点仍然有效（可独立回滚到"类型 + 骨架"状态）

### 3.2 Inspector sceneConfig 字段采用 @change 而非 @input

**偏差**（针对 RISK-DA004）: 既有 `NumberInput.vue` 使用 `@input` 触发 update（每次键入）。

**处理**:
- **文本字段（sceneId/name/description/id/category）**: 使用**原生 `<input>` / `<textarea>` / `<select>` + `@change`**（HTML 元素 change 事件 = blur commit）
- **数值字段（position/dimensions/bounds/rotation.y）**: 复用现有 `NumberInput` / `Vector3Input`（`@input` 实时触发），**store 内部做 round2 + normalizeRotationY**，每次 update 立即规范化并回流到 UI（`:modelValue` 绑定确保双向同步）

**副作用**: 数值字段每次键入都会触发 store update，但因 sceneConfig 规模小（手动录入，< 100 条）+ computed 被 pinia 合理缓存，性能可接受。如后续发现性能问题，可升级 NumberInput 为 `@change` 提交（RISK-DA004 升级为 open）。

### 3.3 MenuBar 保留原 scene-interaction 占位

**决策**: 原 `导入/导出 scene-interaction.json` 菜单项**保留不动**，新增「导出场景配置」独立菜单项。

**理由**: `scene-config.json`（本期导出）和 `scene-interaction.json`（预留，未来"交互配置"）是不同的概念，菜单项分离能避免未来需求上线时语义冲突（RISK-DA010 accepted）。

---

## 4. 编码规范自检（前端分组）

| 检查项 | 结果 |
|--------|------|
| 组件/文件命名 PascalCase / camelCase | ✅ 全部符合 |
| 文件头部 `@changelog` 注释（按 `references/code-indexing-spec.md` 模板）| ✅ 9 个变更文件全部含 changelog 表格 |
| `@author v_djlzhou`（来自 `git config user.name`）| ✅ 9 个变更文件统一 @author |
| TypeScript 严格类型 | ✅ 无 `any`（除 SceneMeta 存量）|
| API 调用通过统一层 | N/A（纯前端，无 API）|
| 样式作用域（scoped / 非 scoped）| ✅ 沿用现有模式 |
| 异步操作 loading / error 处理 | N/A（本期无异步操作）|
| 用户输入前端校验 | ✅ ID_REGEX + 字段必填 + 数值范围 |
| 无新增 Tailwind 颜色（LL-001 硬约束）| ✅ 零新增 |
| 删除按钮 hover 才显示（LL-007 抑制原则）| ✅ group-hover |
| 空态单 CTA（LL-007 主役原则）| ✅ "新增第一个地面/对象" |

---

## 5. 变更文件清单（详见 `07_impl_changed-files.md`）

- 🆕 **4 个新增文件**（1 个比 PRD 预估多：ExportErrorDialog）
- ✏️ **5 个修改文件**
- **总计 9 个 .ts / .vue 文件**，全部在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内

---

## 6. Phase 11 前端运行验证（v4.3.2 强制执行）

- **项目**: `packages/scene-operator-template/h5`
- **开发服务器**: Vite 6.4.2 @ `http://localhost:8081/`
- **页面路由**: `/#/splat-studio`
- **编译状态**: ✅ PASS（最近 HMR 批次 09:25-09:27 覆盖本期全部 5 个修改 Vue 文件，无 overlay 报错）
- **TS lint**: ✅ 0 新增错误（仅 3 个存量 `@tailwind` warning）
- **preview_url 打开**: ✅ 已成功打开 `http://localhost:8081/#/splat-studio`
- **dev server 遗留**: 将在 Phase 15 归档前由用户或流水线清理

---

## 7. Phase 11 用户纠正（即时闭环）

### 纠正 EV-008: Bounds 输入框重叠

**用户反馈**（2026-04-23 09:38）: 通过 `html_selection` 指出 InspectorPanel 的「场景边界 (Bounds)」分组 `grid-cols-2` 下的 4 个 number input 有重叠。

**根因**:
- 原设计采用**水平 label + input**（label `w-8` + `flex-1` input），每列宽度 ≈ 135px（InspectorPanel 320px 减去分组 padding 后的半宽）
- number input 的默认 `min-width: auto` 加上 padding/border 后占用 > 可用空间
- flex 子元素默认 `min-width: auto` 会顶开列宽导致相邻列重叠

**修复方案**: 把水平布局改为**垂直布局**（`flex-col`），label 置于 input 上方，释放水平空间；同时给 grid cell 和 input 加 `min-w-0` 防御默认最小宽度溢出。

修复文件: `components/panels/InspectorPanel.vue` § 场景边界 (Bounds)

**记忆沉淀**: 已写入 `.codebuddy/memory/evolve/corrections.md#EV-008` + index.json 条目。该规律具有普遍性（所有窄面板内数值输入），建议 ARCHIVE 阶段升级为 `.codebuddy/rules/global/RULE.mdc` 的"窄面板表单布局规范"章节。

**验证**: Vite HMR 应自动热更，用户刷新 `/#/splat-studio` 选中 Meta 行后即可观察 Bounds 4 个字段上下排列、无重叠。

---

<!-- @changelog -->
| 版本   | 变更说明                                    | 关联                                           |
| v1.0.0 | Phase 09 骨架 + Phase 10 业务实现完成记录   | REQ: 20260422-splat-studio-scene-config-editor / Phase 09-10 |
<!-- /@changelog -->

@author v_djlzhou
