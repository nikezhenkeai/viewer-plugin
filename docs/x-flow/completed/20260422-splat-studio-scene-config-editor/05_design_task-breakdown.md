---
req_id: 20260422-splat-studio-scene-config-editor
title: SplatStudio 场景配置编辑器 — 任务拆分
author: v_djlzhou
created_at: 2026-04-23T09:22:00+08:00
related_tech_design: 04_design_tech-design.md
---

# 任务拆分 — SplatStudio 场景配置编辑器

> **端类型**: 单端前端需求（仅 h5 项目的 splat-studio 页面），**无后端/小程序任务**

---

## 架构任务（Phase 09: IMPL_ARCHITECT_BACKEND）

> ⚠️ **LL-004 决策偏差**: `stores/scene.ts` 为 Pinia setup-style store，本需求新增的 state/actions/getters 必须与业务逻辑合并在 Phase 10 一次性实现，Phase 09 只做类型骨架。
> **本需求 Phase 09 的实际产出**: 仅类型定义文件 + 校验器/导出器的函数签名骨架。

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 技术栈 | 依赖 | 状态 |
|---|------|--------|--------|---------|-------|------|------|
| A-1 | 新建 `types/scene-config.ts`，定义 `SceneExportConfig` / `FloorConfigItem` / `PropConfigItem` / `PropCategory` / `PROP_CATEGORY_LABELS` / `PROP_CATEGORIES` | P0 | 小 | `types/` | TypeScript | 无 | pending |
| A-2 | 在 `types/scene-config.ts` 追加纯函数骨架：`round2` / `normalizeRotationY` / `generateUniqueId` / `createDefaultSceneConfig` / `createDefaultFloor` / `createDefaultProp` + `ID_REGEX` 导出 | P0 | 小 | `types/` | TypeScript | A-1 | pending |
| A-3 | 新建 `utils/sceneConfigValidator.ts`，定义 `ConfigValidationError` / `ConfigValidationErrorKind` 类型 + `validateSceneConfig` 函数签名（空实现 `return []`） | P0 | 小 | `utils/` | TypeScript | A-1 | pending |
| A-4 | 新建 `utils/sceneConfigExporter.ts`，定义 `safeFilename` / `exportSceneConfigAsFile` 函数签名（空实现） | P0 | 小 | `utils/` | TypeScript | A-1 | pending |
| A-5 | 在 `stores/scene.ts` 末尾 **合并追加** 新 state 占位（`sceneConfig` / `selectedConfigKey` ref 初始化）+ 在 return 对象末尾追加字段名占位（LL-004：一次性写完） | P0 | 小 | `stores/` | Pinia | A-1,A-2 | pending |

**Phase 09 完成条件**: 5 个新增/改动的文件**可编译**（`tsc --noEmit` 无新增错误）。骨架完成后立即保存检查点，Phase 10 基于此检查点继续。

---

## 业务任务（Phase 10: IMPL_CODE）

### 前端任务（Frontend — Vue3 + Pinia + Tailwind）

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|--------|--------|---------|------|------|
| B-1 | 实现 `utils/sceneConfigValidator.ts` 的 `validateSceneConfig` 完整 9 条校验规则（sceneId/name/bounds + floor/prop 的 id 唯一性、字段必填、dimensions 范围）| P0 | 中 | `utils/` | A-3 | pending |
| B-2 | 实现 `utils/sceneConfigExporter.ts` 的 `safeFilename` + `exportSceneConfigAsFile`（Blob + `URL.createObjectURL` + 临时 `<a>` 下载 + `revokeObjectURL`）| P0 | 小 | `utils/` | A-4 | pending |
| B-3 | **改造 `stores/scene.ts`**：补齐 9 个 actions（selectConfig/selectMetaNode/clearSelection/updateSceneMeta/addFloor/updateFloor/removeFloor/addProp/updateProp/removeProp）+ 2 个 getters（canExportConfig/configValidationErrors）+ 改造现有 `selectObject` 加互斥清理。严格遵循 LL-004，return 对象一次性写完 | P0 | 中 | `stores/` | A-5, B-1 | pending |
| B-4 | **读探 `NumberInput.vue` / `Vector3Input.vue` 源码**（RISK-DA004 mitigation），决定是否需要在 Inspector 层用 local ref + @blur 中转 | P0 | 小 | `components/inspector/` | 无 | pending |
| B-5 | **重做 `HierarchyPanel.vue`**：调用 `ui-ux-pro-max` skill 基于技术设计 §3.4.5 + §8.1 的 ASCII 线框做精细化打磨；保留场景管理卡片；新增 Tab Bar（编辑/元数据）；「编辑」Tab 三段式结构（Meta 行 + Floor 分组 + Prop 分组），遵守 LL-007 三原则；「元数据」Tab 复用现有 objects 列表过滤 type='meta' | P0 | 大 | `components/panels/` | B-3 | pending |
| B-6 | **重做 `InspectorPanel.vue`**：在现有空态/meta/floor/prop 分支之前新增三个 `v-else-if selectedConfigKey.kind==='meta'/'floor'/'prop'` 分支；采用 blur 提交策略；rotation.y 归一化时机（store 内处理），UI 通过 `:modelValue` 绑定 store 值自动回显 | P0 | 大 | `components/panels/` | B-3, B-4 | pending |
| B-7 | 新建 `components/dialogs/ExportErrorDialog.vue`：参照 `OpenSceneUrlDialog.vue` 结构，`v-model:visible` + props `errors: ConfigValidationError[]` + 错误列表渲染（path 分组）+ 关闭按钮 | P0 | 中 | `components/dialogs/` | A-3 | pending |
| B-8 | **改造 `MenuBar.vue`**：「文件」菜单新增「导出场景配置」项（shortcut Ctrl+S，action `'export-config'`）；`disabled: !sceneStore.canExportConfig`；tooltip「请先录入场景信息或新增至少一个对象/地面」；emit `(e: 'export-config'): void` | P0 | 中 | `components/layout/` | B-3 | pending |
| B-9 | **改造 `SplatStudio.vue`**：import `ExportErrorDialog` + `exportSceneConfigAsFile`；新增 ref `showExportErrorDialog` + `handleExportConfig` 方法；MenuBar 监听 `@export-config="handleExportConfig"`；挂载 `<ExportErrorDialog v-model:visible errors />` | P0 | 小 | `SplatStudio.vue` | B-2, B-7, B-8 | pending |
| B-10 | **`@changelog` 更新**：所有 8 个变更文件补充 `v1.x.x` changelog 行，关联 REQ + TECH-DESIGN §章节（编码索引规范强制要求）| P0 | 小 | 全部变更文件 | B-1 ~ B-9 | pending |

---

## 任务依赖图

```
  A-1 (types) ────┬── A-2 (factories/utils)
                  │            │
                  ├── A-3 (validator skeleton) ── B-1 (validator impl)
                  │                                 │
                  ├── A-4 (exporter skeleton) ── B-2 (exporter impl)
                  │                                    │
                  └── A-5 (store skeleton) ──────── B-3 (store impl)
                                                       │
                                                       ├──── B-5 (HierarchyPanel)
                                                       │
                            B-4 (探现有 input) ───────┤
                                                       │
                                                       └──── B-6 (InspectorPanel)

  B-1 (validator) ─── B-7 (ExportErrorDialog)
                            │
  B-2 (exporter)  ─── B-9 (SplatStudio.vue) ── B-10 (changelog)
  B-3 (store)    ─── B-8 (MenuBar)     ┘
```

**关键路径**: A-1 → A-5 → B-3 → (B-5 || B-6 || B-8) → B-9 → B-10

---

## Agent Teams 策略评估

本需求涉及 1 个模块（`splat-studio/`）、无跨服务、任务链条清晰但数量中等（5+10=15 个任务）。

**Teams 触发条件（≥3 个独立模块 OR ≥2 个端）**: ❌ 不满足 → **单 Agent 模式**执行 Phase 10。

**潜在并行机会**: B-5 / B-6 / B-7 / B-8 在 B-3 完成后可并行；若 Phase 10 执行时间过长可考虑 spawn 2 个 team member 分别处理面板（B-5+B-6）和外围（B-7+B-8+B-9），但由于 LL-004 要求 store 集中改造，且各面板都依赖 store，保持单 Agent 串行更安全。

---

## 预计工作量

| 阶段 | 任务数 | 预估时长 | 搜索预算预留 |
|------|-------|---------|------------|
| Phase 09 (IMPL_ARCHITECT_BACKEND) | 5 | ~20 min | 0/10（无需搜索） |
| Phase 10 (IMPL_CODE) | 10 | ~80 min | 2/20（B-4 读现有 inspector 组件） |
| Phase 11 (IMPL_SELF_CHECK) | — | ~15 min | 0 |
| **总计** | **15** | **~115 min** | **2/30** |

---

<!-- @changelog -->
| 版本   | 变更说明                 | 关联                                           |
| v1.0.0 | 初始任务拆分（5 架构 + 10 业务）| REQ: 20260422-splat-studio-scene-config-editor / Phase 08 |
<!-- /@changelog -->

@author v_djlzhou
