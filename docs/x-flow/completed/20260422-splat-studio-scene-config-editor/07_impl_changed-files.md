---
req_id: 20260422-splat-studio-scene-config-editor
title: 变更文件清单
created_at: 2026-04-23T09:55:00+08:00
author: v_djlzhou
---

# 变更文件清单 — 20260422-splat-studio-scene-config-editor

> **改动范围**: 全部文件严格限制在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内
> **viewer-sdk / creative-viewer**: 零改动 ✅

## 新增文件（ADD，3 个）

| # | 文件路径 | 说明 | 阶段 | 行数 |
|---|---------|------|------|------|
| 1 | `packages/scene-operator-template/h5/src/pages/splat-studio/types/scene-config.ts` | SceneExportConfig 独立类型 + 8 类 PropCategory 枚举 + 工具函数（round2 / normalizeRotationY / generateUniqueId）+ 默认值工厂（createDefaultSceneConfig / createDefaultFloor / createDefaultProp）+ ID_REGEX | Phase 09 (A-1, A-2) | 178 |
| 2 | `packages/scene-operator-template/h5/src/pages/splat-studio/utils/sceneConfigValidator.ts` | 纯函数 `validateSceneConfig` + `ConfigValidationError` 类型；9 条校验规则：sceneId（必填+ID_REGEX）、name 必填、bounds 合法性、floor/prop 全局 id 唯一、字段必填、dimensions ≥ 0.01 | Phase 09 骨架 (A-3) + Phase 10 业务 (B-1) | 132 |
| 3 | `packages/scene-operator-template/h5/src/pages/splat-studio/utils/sceneConfigExporter.ts` | Blob + `URL.createObjectURL` 下载实现 + `safeFilename` ASCII fallback | Phase 09 骨架 (A-4) + Phase 10 业务 (B-2) | 55 |
| 4 | `packages/scene-operator-template/h5/src/pages/splat-studio/components/dialogs/ExportErrorDialog.vue` | 导出校验错误 Dialog；按路径分组展示（Meta / Bounds / Floor[i] / Prop[i]）+ 单一关闭动作（LL-007 主役）| Phase 10 (B-7) | 163 |

> 说明：A-5（store 骨架）按 LL-004 决策偏差合并到 Phase 10 B-3，不独立计入新增文件。

**新增文件总计: 4 个**（PRD 预估 3 个，多出 1 个 ExportErrorDialog）

## 修改文件（MODIFY，5 个）

| # | 文件路径 | 说明 | 阶段 |
|---|---------|------|------|
| 1 | `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts` | v2.0.0: 新增 sceneConfig state + selectedConfigKey（内联 union 类型）+ 11 个 actions（selectConfig / selectMetaNode / clearSelection / updateSceneMeta / addFloor / updateFloor / removeFloor / addProp / updateProp / removeProp + 内部辅助 collectAllIds）+ 2 个 getters（canExportConfig / configValidationErrors）+ 改造 selectObject 加互斥清理（CLARIFY Q1）；LL-004 决策偏差：合并 Phase 09/10 实现 | Phase 10 (B-3) |
| 2 | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/HierarchyPanel.vue` | v2.0.0: 重做为「编辑」/「元数据」双 Tab 结构；编辑 Tab = Meta 行 + Floor 分组 + Prop 分组（含空态主役 CTA + hover 删除）；元数据 Tab = 只读 meta 节点列表；严格遵守 LL-007 三原则 + ui-ux-pro-max 主役原则 | Phase 10 (B-5) |
| 3 | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/InspectorPanel.vue` | v2.0.0: 新增 3 个 sceneConfig 分支（meta/floor/prop config），置于模板最前；text/textarea/select 使用 `@change` blur 提交；数值字段复用现有 NumberInput/Vector3Input（store 内部规范化）；内联字段级错误提示；存量 meta/floor/prop 分支保留不动避免触碰现有 TS 错误 | Phase 10 (B-6) |
| 4 | `packages/scene-operator-template/h5/src/pages/splat-studio/components/layout/MenuBar.vue` | v2.0.0: 新增「导出场景配置」菜单项（Ctrl+S + `disabled: !canExportConfig` + tooltip 解释禁用原因）；emit `export-config` 事件；保留原 scene-interaction 占位菜单 | Phase 10 (B-8) |
| 5 | `packages/scene-operator-template/h5/src/pages/splat-studio/SplatStudio.vue` | v2.0.0: 挂载 `<ExportErrorDialog>` + 新增 `handleExportConfig` 处理函数（校验失败→Dialog，通过→exporter 下载）+ import 新增依赖 | Phase 10 (B-9) |

**修改文件总计: 5 个**

---

## 合计

- 🆕 **新增**: 4 个文件（3 个 .ts + 1 个 .vue）
- ✏️ **修改**: 5 个文件（1 个 .ts + 4 个 .vue）
- **总计**: **9 个文件**，零新增 npm 依赖

## 改动范围验证

- ✅ 全部文件在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内
- ✅ `packages/viewer-sdk/` 零改动
- ✅ `packages/scene-operator-template/h5/src/pages/creative-viewer/` 零改动
- ✅ 数据库 / 后端 / CI 无涉及（N/A）

## 静态验证

| 验证项 | 状态 |
|--------|------|
| Vite HMR 编译 | ✅ 本期全部变更文件 HMR 成功（09:25-09:27）|
| TypeScript lint | ✅ 0 新增错误（仅 3 个存量 `@tailwind` warning，前序归档已标注）|
| `@changelog` 完整性 | ✅ 9 个变更文件全部含规范 changelog + `@author v_djlzhou` |
| 前端运行验证 | ✅ Vite dev server @ localhost:8081 正常启动 + 已通过 `preview_url` 打开 `/#/splat-studio` |

## 下一阶段（TEST 阶段）关注点

基于 DESIGN 阶段的风险清单（`risks.json`）和设计盲区：

1. **RISK-DA002**: 验证 selectObject 改造后，元数据 Tab 下点击只读节点仍能正常显示 Inspector
2. **RISK-DA004**: 观察数值字段（position/dimensions/bounds）每次键入触发 update 的性能是否可接受
3. **RISK-DA005**: 观察 rotation.y 输入 370 → blur 归一化到 10 的 UI 交互是否违和
4. **RISK-DA006**: 对照 tech-design §8.1 线框确认 HierarchyPanel UI 是否对齐基线
5. **主流程 E2E**: 新建 → 录入 → 校验错误 → Dialog 显示 → 修复 → 下载 scene-config.json

---

<!-- @changelog -->
| 版本   | 变更说明                       | 关联                                           |
| v1.0.0 | 初始变更清单（4 新增 + 5 修改 = 9 个文件）| REQ: 20260422-splat-studio-scene-config-editor / Phase 11 |
<!-- /@changelog -->

@author v_djlzhou
