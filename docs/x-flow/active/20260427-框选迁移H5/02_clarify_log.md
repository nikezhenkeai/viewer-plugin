# 需求澄清记录 — 20260427-框选迁移H5

## 审阅摘要
- **PRD 总体评估**: 完整度高（PRD 已在 prd-creator 阶段经过结构化询问 + Markdown 对话两轮收集）
- **待澄清项**: 4 个（P0: 1, P1: 3, P2: 0）
- **已澄清**: 4 个
- **总轮次**: 1

---

## 轮次 1 (2026-04-27 16:18)

### 问题 1: [P0] F-2 SDK 4 个低层访问器的实现路径
- **PRD 位置**: §3.2 验收标准第 6 条；§7 OQ-1
- **问题**: SceneManager 是否已有 `getCamera/getScene/getRenderer/getDomElement` 公开 getter？决定 SDK 内部链路是直接转发还是需要补 SceneManager API
- **用户回答**: D — 不确定，授权 DESIGN_EXPLORE 阶段读取 `scene-manager.ts` 后给出最终方案（搜索预算 1-2 次）
- **✅ 澄清结论**: F-2 实施路径推迟到 DESIGN_EXPLORE 决策。本阶段不预设结论，但 DESIGN_EXPLORE 必须将"读取 scene-manager.ts 检查现有 getter"作为 P0 探索项，并在技术设计文档中给出最终的 SDK 调用链方案

### 问题 2: [P1] F-2 4 个 getter 的 TypeScript 类型签名
- **PRD 位置**: §3.2 验收标准第 1-4 条
- **问题**: 4 个 getter 的返回类型用通用基类还是具体子类？
- **用户回答**: C — 混合方案：camera 用 `PerspectiveCamera`，renderer 用 `WebGLRenderer`，scene 用 `Scene`，domElement 用 `HTMLCanvasElement`（即原 PRD 方案）
- **✅ 澄清结论**: 4 个 getter 的最终签名锁定如下（与 PRD 完全一致，无需变更）：
  - `ViewerSDK.getCamera(): THREE.PerspectiveCamera | null`
  - `ViewerSDK.getScene(): THREE.Scene | null`
  - `ViewerSDK.getRenderer(): THREE.WebGLRenderer | null`
  - `ViewerSDK.getDomElement(): HTMLCanvasElement | null`

### 问题 3: [P1] §5.2 假设 3 — 其他模块对 SDK 框选导出的依赖
- **PRD 位置**: §5.2 第 3 条 [AI 推断]
- **问题**: 是否还有其他子项目（mini-plugin / mp 等）通过 `@tencent/viewer-sdk` 导入了 `SelectionManager / SelectionAABB / BoundsHighlightRenderer / SelectionOverlay / HighlightLabel / CreativeTool` 等？
- **用户回答**: A — 我确认：仅 splat-studio 使用，其他子项目不涉及框选
- **✅ 澄清结论**: 本次迁移**不需要兼容层**，也不需要同步迁移其他消费方。SDK 删除框选导出后，唯一受影响的下游就是 splat-studio（同步在 F-4/F-5 中改造）。`§5.2 假设 3` 可从「[AI 推断]」升级为「[已确认]」。`mini-plugin / mp` 等子项目无需 DESIGN_EXPLORE 阶段花搜索预算验证

### 问题 4: [P1] F-1 H5 框选三件套的封装位置与形态
- **PRD 位置**: §6.3 新增文件路径；§7 OQ-3
- **问题**: 框选三件套放在 `selection/` 目录裸类暴露，还是包成 Vue Composable hook？
- **用户回答**: D — `splat-studio/composables/useSelection/`（包成 Vue Composable hook，更 Vue 惯用）
- **✅ 澄清结论**: 框选能力以 **Vue Composable 形式**对外暴露，三件套底层 TS 类作为 Composable 的内部实现细节。具体落地约束：
  1. 新建目录 `packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/`
  2. 内部包含三个底层类文件（从 SDK 平移）：`selection-manager.ts`、`selection-overlay.ts`、`bounds-highlight-renderer.ts`
  3. 新增入口文件 `useSelection.ts` 暴露 Composable，内部 `new SelectionManager(...)` + `new BoundsHighlightRenderer(...)`，并管理生命周期（`onMounted/onBeforeUnmount` 自动 init/dispose）
  4. Viewport.vue 改为：`const { setEnabled, cancelSelection, highlightAABB, clearHighlight, currentAABB, state } = useSelection({ sdk: viewerSdk, onCommitted: (aabb) => sceneStore.setPendingSelection(aabb) })`
  5. 入口文件 `useSelection/index.ts` 桶导出 useSelection + 类型（`SelectionAABB / SelectionState / HighlightLabel`）
  6. 底层三件套不对外导出（避免 H5 其他位置直接 new 实例绕过 Composable）

---

## 关键澄清结论汇总（供 DESIGN 阶段直接引用）

1. **API 形态**：H5 暴露 `useSelection(options)` Vue Composable，不再有裸 SelectionManager 类
2. **目录位置**：`splat-studio/composables/useSelection/`（与 splat-studio 现有 Vue 风格一致）
3. **生命周期**：Composable 内置 `onMounted` / `onBeforeUnmount` 钩子自动管理，调用方无需手动 dispose
4. **SDK 4 个 getter 签名**：保持原 PRD（具体强类型，无 cast 成本）
5. **SDK 内部实现路径**：DESIGN_EXPLORE 必须读取 `scene-manager.ts` 决策最终方案
6. **影响范围已收敛**：仅 splat-studio 一个消费方，无需兼容层
