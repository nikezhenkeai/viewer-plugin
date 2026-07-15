# 任务拆分清单 — 20260427-框选迁移H5

> **PRD**: docs/prd/20260427-selection-migration-to-h5.md（精化版 03_clarify_prd-refined.md）
> **技术设计**: 04_design_tech-design.md
> **拆分日期**: 2026-04-27

---

## 任务总览

| 阶段 | 任务数 | 复杂度 |
|------|-------|-------|
| Phase 09 (IMPL_ARCHITECT_BACKEND) — 架构骨架 | 4 | 低 |
| Phase 10 (IMPL_CODE) — 业务实现 | 7 | 中 |
| **总计** | **11** | **中** |

---

## 架构任务（Phase 09: IMPL_ARCHITECT_BACKEND）

> 仅做"接口定义/文件骨架/导出契约"，不写业务实现。骨架阶段保证 IMPL_CODE 可并行展开各业务任务。

| # | 任务 ID | 任务 | 优先级 | 复杂度 | 涉及文件 | 技术栈 | 状态 |
|---|---------|------|--------|--------|---------|--------|------|
| 1 | T-A1 | **SDK 顶层暴露 4 个低层 getter（接口骨架）** — 在 `ViewerSDK` 类上新增 `getCamera/getScene/getRenderer/getDomElement` 方法签名 + JSDoc + 直接 return null/转发实现（仅 ≈ 30 行）；`@changelog` 追加 v1.2.0 | P0 | 低 | `packages/viewer-sdk/src/sdk/index.ts` | TypeScript | PENDING |
| 2 | T-A2 | **H5 useSelection Composable 接口骨架** — 创建 `composables/useSelection/useSelection.ts`：导出 `useSelection` 函数空骨架 + `UseSelectionOptions`/`UseSelectionReturn` 接口定义 + `@changelog` v1.0.0；同时创建 `index.ts` 桶导出。骨架内函数 `return` 占位对象（每个方法 `noop`），让 Viewport.vue 能 import 不报编译错 | P0 | 低 | `composables/useSelection/useSelection.ts`<br>`composables/useSelection/index.ts` | Vue3 + TypeScript | PENDING |
| 3 | T-A3 | **H5 三件套底层类文件平移（仅文件搬迁 + import 路径调整）** — 把 SDK creative/ 下的 `selection-manager.ts` / `selection-overlay.ts` / `bounds-highlight-renderer.ts` 三个文件**整文件复制**到 `composables/useSelection/` 目录；调整 import 路径为同目录引用；`@changelog` 头部追加 v1.0.0 标注「从 viewer-sdk 平移，REQ: 20260427-框选迁移H5」；**逻辑零修改** | P0 | 低 | `composables/useSelection/selection-manager.ts`<br>`composables/useSelection/selection-overlay.ts`<br>`composables/useSelection/bounds-highlight-renderer.ts` | TypeScript | PENDING |
| 4 | T-A4 | **SDK 创造模式接口删减骨架** — `creative-mode-manager.ts` 删除 SelectionManager 相关字段/方法签名（保留方法名占位以便 IMPL_CODE 阶段查 grep 引用，但 method body 改为 `throw new Error('removed')`）；`creative/index.ts` 删除 SelectionManager / BoundsHighlightRenderer / SelectionOverlay 等导出 | P0 | 低 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts`<br>`packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/index.ts` | TypeScript | PENDING |

**Phase 09 完成标准**：
- ✅ TypeScript 编译通过（接口齐全，无 import 缺失）
- ✅ Viewport.vue 等消费方暂时**还能编译**（因为旧 API 保留方法名占位）
- ✅ 三件套底层文件物理上已存在于 H5 目录
- ✅ ★ 检查点保存（Phase 09 唯一检查点机制）

---

## 业务任务（Phase 10: IMPL_CODE）

> 本需求仅涉及前端（H5 + SDK 都属于 TypeScript/前端工程链路），无后端/小程序分组。

### 前端任务（Frontend — H5 splat-studio + viewer-sdk）

| # | 任务 ID | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|---------|------|--------|--------|---------|------|------|
| 5 | T-B1 | **useSelection.ts Composable 业务实现** — 实现 ADR-002/003/004：trySetup + watch(sdk) 双保险等待就绪、响应式 enabled watch + 命令式 setEnabled fallback、onMounted 实例化 SelectionManager + 独立 BoundsHighlightRenderer、onBeforeUnmount 自动 dispose；onCommitted/onStateChange 回调透传 | P0 | 中 | `composables/useSelection/useSelection.ts` | T-A2, T-A3, T-A1 | PENDING |
| 6 | T-B2 | **Viewport.vue 改造（v3.0.0）** — 引入 useSelection；新增 `sdkRef = ref<ViewerSDK \| null>(null)`（ADR-005）；删除 setupSelectionBridge / syncToolToSDK / watch(activeTool)；改造 watch(pendingSelection / cancelSelectionTick / selectedConfigKey / hasPendingSelection) 内的 SDK 框选 API 调用为 `selection.xxx()`；setupViewerSDK 末尾 `sdkRef.value = sdk`；teardownViewerSDK 末尾 `sdkRef.value = null`（在 sdk.dispose 之后）；`@changelog` 追加 v3.0.0 | P0 | 中 | `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue` | T-B1 | PENDING |
| 7 | T-B3 | **SDK creative-mode-manager.ts 删减完成（v3.0.0 Breaking）** — T-A4 仅做接口骨架，本任务真正删除：`selectionManager` / `highlightRenderer` 字段 + `setTool/getActiveTool/getSelectionManager/onSelectionChange/onSelectionStateChange/highlightAABB/clearHighlight` 7 个方法（连同私有 activateTool/deactivateTool）+ `selectionChangeCallback/selectionStateChangeCallback` 字段 + `activeTool` 字段 + init() 内步骤 3-4；删除 `CreativeTool` 类型 export；`CreativeModeManagerOptions` 评估是否还需要 `gaussianSplattingManager` 字段（OQ-4-bis）；`@changelog` 追加 v3.0.0 Breaking 说明 | P0 | 中 | `creative-mode-manager.ts` | T-A4, T-B2 (确认 H5 已无引用) | PENDING |
| 8 | T-B4 | **SDK creative/index.ts 导出最终清理** — T-A4 已删除 SelectionManager 等导出，本任务确认顶层 export 链路（`packages/viewer-sdk/src/index.ts` 如有透传也清掉）；执行 grep 验证 SDK 包内无遗漏；`@changelog` 追加 v2.0.0 | P0 | 低 | `creative/index.ts`<br>`packages/viewer-sdk/src/index.ts`（如适用） | T-B3 | PENDING |
| 9 | T-B5 | **SDK 删除三个业务文件物理删除** — `delete_file` 删除 SDK creative/ 下的 selection-manager.ts / selection-overlay.ts / bounds-highlight-renderer.ts 三个文件；执行 SDK 包 `npm run build` 确保编译通过 | P0 | 低 | （DELETE）`packages/viewer-sdk/.../creative/selection-manager.ts`<br>（DELETE）`...selection-overlay.ts`<br>（DELETE）`...bounds-highlight-renderer.ts` | T-B4 | PENDING |
| 10 | T-B6 | **H5 全局 grep 验证 + 微调清理** — 执行 PRD §F-5 全部 6 个 SDK 框选 API + 7 个类型 import 的 grep 命中数 = 0 验证；如有命中点改本地 import；执行 H5 包 `npm run build` 确保编译通过 | P1 | 低 | 全 H5 工程（grep + 微调） | T-B2, T-B5 | PENDING |
| 11 | T-B7 | **SceneManager.getSelectionManager() 删除** — 删除 SceneManager line 408-411 的 `getSelectionManager()` 方法（因为返回类型 `SelectionManager` 已不存在），同时清理对应的 import；`@changelog` 追加版本说明 | P0 | 低 | `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | T-B5 | PENDING |

**Phase 10 完成标准**：
- ✅ 全部 7 个业务任务完成
- ✅ SDK 包 + H5 包独立 `npm run build` 都通过
- ✅ Viewport.vue 内无 `creativeManager.setTool/onSelectionChange/...` 任何调用
- ✅ H5 全局 grep 验证（PRD §F-5 + §8 第 11 步架构验收）通过

### 任务依赖图

```
T-A1 (SDK 4 getter 骨架)  ─┐
T-A2 (useSelection 骨架)  ─┤
T-A3 (三件套平移)         ─┴─→  T-B1 (useSelection 业务实现)
T-A4 (SDK 接口骨架)        ──→  T-B2 (Viewport 改造)  ──→  T-B3 (SDK 删减)  ──→  T-B4 (导出清理)  ──→  T-B5 (物理删除)  ──→  T-B6 (H5 grep 验证) + T-B7 (SceneManager getSelectionManager 删除)
```

**关键路径**：T-A2 → T-A3 → T-B1 → T-B2 → T-B3 → T-B4 → T-B5 → T-B6/T-B7

**可并行**：T-A1 / T-A2 / T-A3 / T-A4 在 Phase 09 完全可并行

---

## 端到端验收映射

PRD §8 共 11 步端到端验收，与本拆分对应：

| §8 步骤 | 主要任务 |
|--------|---------|
| 1 启动加载场景 | T-A1（getter 转发）+ T-B2（sdkRef 同步）+ T-B1（trySetup） |
| 2 无 Toolbar/KeyB | v1 已完成 — 不在本工作流范围 |
| 3-5 框选交互 | T-A3（三件套平移逻辑零修改）+ T-B1 + T-B2 |
| 6 自动创建 + 高亮 | T-B2（watch 链路全部接到 selection 上） |
| 7-8 Inspector + 高亮变色 | T-B2 watch(selectedConfigKey) → selection.highlightAABB |
| 9 ESC 取消 | T-B2 watch(cancelSelectionTick) → selection.cancelSelection |
| 10 意图覆盖 | sceneStore 不动 — 自动支持 |
| 11 架构验收 | T-B5（物理删除）+ T-B6（grep 验证）+ T-B7 |

---

## 风险关联

每个任务关联的风险（详见 `risks.json`）：

| 任务 | 关联风险 |
|------|---------|
| T-B1 | RISK-DA001 (sdk 异步就绪)、RISK-DA003 (parentElement)、RISK-DA004 (scene 引用) |
| T-B2 | RISK-DA005 (teardown 时序)、RISK-DA006 (FlyCamera 抢键) |
| T-B3 | RISK-DA002 (Breaking Change 影响) |
| T-B4 | RISK-DA008 (导出鬼影) |
| T-B5 | RISK-DA002（最终验证） |
| T-B6 | RISK-DA002 + RISK-DA008（最终验证） |

---

## ⚠️ IMPL 阶段需特别关注

1. **T-A3 平移时禁止"顺手优化"**：三件套底层类逻辑零修改，仅做 import 路径与 @changelog 调整。任何"看起来更好"的重构留到下一个独立工作流（避免本次迁移背锅）
2. **T-B2 时序**：`sdkRef.value = sdk` 必须在 `sdk.animate()` 之后；`sdkRef.value = null` 必须在 `sdk.dispose()` 之后（ADR-005 + RISK-DA005）
3. **T-B3 是 Breaking Change**：完成后 SDK 包独立 build 必须先通过，再做 H5 端 build（CLARIFY-Q3 已确认仅 splat-studio 一个消费方）
4. **T-A4 与 T-B3 的衔接**：骨架阶段保留方法名占位（method body 抛错），让 Viewport.vue 在 T-B2 完成前不会编译失败；T-B3 才真正删除方法签名
