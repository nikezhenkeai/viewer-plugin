---
req_id: 20260508-prop正面朝向指定
phase: DESIGN_TASK_SPLIT
author: v_djlzhou
created_at: 2026-05-08T16:34:00+08:00
tech_design: 04_design_tech-design.md
---

# 任务拆分 — splat-studio Prop 标注 · 正面朝向指定

> 单端需求（仅 H5 前端），按 Phase 09（架构骨架）/ Phase 10（业务实现）分组。

## 架构任务（Phase 09: IMPL_ARCHITECT_BACKEND）

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 技术栈 | 状态 |
|---|------|--------|--------|---------|--------|------|
| A-01 | `ToolType` 联合类型扩展 `\|'face-pick'` | P0 | 极小 | `types/editor.ts` | TS | ✅ DONE |
| A-02 | `useSceneStore` 新增 state 骨架：`pendingFaceOBB` / `pendingFaceIndex` + 5 个 actions 空实现（enterFacePicking / setPendingFaceIndex / confirmPropFace / cancelFacePicking / clearFacePicking）+ return 暴露 | P0 | 小 | `stores/scene.ts` | TS / Pinia | ⏭️ 合并到 B-02（LL-004） |
| A-03 | `FacePicker` class 骨架（构造 / show / hide / dispose 空实现 + 字段定义） | P0 | 中 | `composables/useSelection/face-picker.ts` (新增) | TS / three.js | ✅ DONE |
| A-04 | `useFacePicker` composable 骨架（返回 isReady / watch 骨架 / dispose 空实现） | P0 | 小 | `composables/useSelection/useFacePicker.ts` (新增) | Vue3 | ✅ DONE |
| A-05 | `facePickingMath` 纯函数骨架（`computeDefaultFaceIndex` / `computeFinalRotationY` 空签名 + TODO） | P0 | 极小 | `utils/facePickingMath.ts` (新增) | TS | ✅ DONE |
| A-06 | `useSelection/index.ts` 导出符号补充（FacePicker / useFacePicker / UseFacePickerOptions） | P0 | 极小 | `composables/useSelection/index.ts` | TS | ✅ DONE |

> **LL-004 约束**: Pinia setup-store 不再拆"骨架 + 业务填充"，A-02 在 Phase 09 直接合并写到 B 阶段的完整实现（架构和业务一次出），impl-log 标注此决策偏差。其它架构任务（A-01/03/04/05/06）走标准骨架路径。

---

## 业务任务（Phase 10: IMPL_CODE）

### 前端任务（Frontend — Vue3 + Pinia + three.js）

| # | 任务 | 优先级 | 复杂度 | 涉及模块 | 依赖 | 状态 |
|---|------|--------|--------|---------|------|------|
| **B-01** | **纯函数实现**: `computeDefaultFaceIndex(camera, obb)` + `computeFinalRotationY(obb, faceIndex)` — 按 tech-design §3.4.1/§3.4.2 公式；含正俯视 fallback（RISK-DA002） | P0 | 小 | `utils/facePickingMath.ts` | A-05 | ✅ DONE |
| **B-02** | **Store 业务填充**: enterFacePicking（OBB 快照 + 写 faceIndex + setTool('face-pick')） / setPendingFaceIndex / confirmPropFace（算最终 rotation.y → commitPendingAsProp → setTool('move') + 清理） / cancelFacePicking（丢 OBB + discardPendingSelection + setTool('region-select')，保留 pendingCreateKind）/ clearFacePicking | P0 | 中 | `stores/scene.ts` | A-02（合并进 A-02） | ✅ DONE |
| **B-03** | **`commitPendingAsProp` 公式改造**: 读 `pendingFaceIndex`（null 时等价旧公式） + 用 `computeFinalRotationY` 算角度 | P0 | 小 | `stores/scene.ts` | B-01 | ✅ DONE |
| **B-04** | **FacePicker 业务填充**（核心）: 4 个 PlaneGeometry + idle/active 材质（按 §3.5 字段对齐，RISK-DA001）+ §3.3 对照表构造 4 面 transform + Group 旋转应用 obb.rotationY | P0 | 中 | `composables/useSelection/face-picker.ts` | A-03, B-01 | ✅ DONE |
| **B-05** | **FacePicker 交互层**: pointerdown raycast（仅左键，命中切面）/ dblclick → onConfirm / contextmenu → onConfirm（preventDefault）/ keydown（`e.code === 'Enter'` confirm / `'Escape'` cancel，stopPropagation 防冒泡 RISK-DA006）| P0 | 中 | `composables/useSelection/face-picker.ts` | B-04 | ✅ DONE |
| **B-06** | **useFacePicker composable 业务**: `watch(enabled)` 切 trySetup/show/hide；`watch(faceIndex)` 增量 setFaceIndex；`watch(obb)` 重建防御；onBeforeUnmount dispose | P0 | 小 | `composables/useSelection/useFacePicker.ts` | A-04, B-04 | ✅ DONE |
| **B-07** | **Viewport 集成**: 改造 `watch(pendingSelection)` 的 prop 分支（commitPendingAsProp → enterFacePicking(defaultIdx)）+ 挂载 `useFacePicker` + `watch(activeTool)` 新增 CL-4 清理分支（RISK-DA003） | P0 | 中 | `components/viewport/Viewport.vue` | B-02, B-06 | ✅ DONE |
| **B-08** | **ESC 语义协调**: `SplatStudio.handleGlobalKeyDown` Esc 入口新增 `activeTool === 'face-pick'` 分支（cancelFacePicking），放在 region-select 双档**之前** | P0 | 小 | `SplatStudio.vue` | B-02 | ✅ DONE |
| **B-09** | **BoundsHighlightRenderer 联动**: facePicking 进入后保持 OBB 线框显示（`selection.highlightAABB(obb, 'unlabeled')`）；离开时随 setTool 自然清理 | P1 | 极小 | `components/viewport/Viewport.vue`（B-07 内嵌入） | B-07 | ✅ DONE |
| **B-10** | **`@changelog` 头更新**: 所有修改/新增文件加 v 版本号条目（types/editor.ts → v0.5.0；stores/scene.ts → v4.7.0；Viewport.vue → v3.11.0；SplatStudio.vue → v3.6.0）+ 新文件创建初始 v1.0.0/v1.1.0 头 | P0 | 极小 | 所有改动文件 | B-01..B-09 | ✅ DONE |

### 测试任务（预留给 Phase 12-14）

- **T-01**（Phase 12 起）: `computeDefaultFaceIndex` 单元验收用例（含正俯视）
- **T-02**（Phase 12 起）: `computeFinalRotationY` 6 个 PRD §3.5 验收用例
- **T-03**（Phase 13-14）: 手工 E2E 验收矩阵（见 PRD §3 各节验收标准 + §6 风险验证）

---

## 执行依赖图

```
  A-01 (ToolType)
    │
    ▼
  A-05 ─────► B-01 (纯函数)
                │
                ├─► B-03 (commitPendingAsProp 改造)
                │
                └─► B-04 (FacePicker 几何+材质)
                       │
                       ├─► B-05 (FacePicker 事件)
                       │
                       └─► B-06 (useFacePicker)
                              │
  A-02 ─► B-02 ─────────────────┤
                                │
                                ├─► B-07 (Viewport 集成)
                                │       │
                                │       └─► B-09 (BoundsHighlight 联动)
                                │
                                └─► B-08 (ESC 协调)
  A-03 ─► B-04
  A-04 ─► B-06
  A-06 (export) ── 独立，A 阶段最后

  B-10 (changelog) ── 贯穿所有改动文件
```

**关键路径**: A-05 → B-01 → B-04 → B-05 → B-06 → B-07 → 验收

---

## 执行建议

- **Phase 09 (架构骨架)**: A-01 / A-03 / A-04 / A-05 / A-06 合并为一个提交（所有新文件创建 + 类型签名就位）。**A-02 合并到 B-02 一次实现**（LL-004）
- **Phase 10 (业务实现)** 建议执行顺序（一次提交一块，便于回滚）：
  1. **P1**: B-01（纯函数 + 内联测试）
  2. **P2**: B-02 + B-03（store 完整业务，含 commitPendingAsProp 改造）
  3. **P3**: B-04 + B-05（FacePicker 几何 + 交互，最核心）
  4. **P4**: B-06（useFacePicker）
  5. **P5**: B-07 + B-09（Viewport 集成）
  6. **P6**: B-08（ESC 协调）
  7. **P7**: B-10（全量 @changelog）

## 任务统计

| 阶段 | 数量 |
|------|------|
| 架构任务（Phase 09） | 6 个（A-01..A-06）|
| 业务任务（Phase 10 前端） | 10 个（B-01..B-10）|
| **合计** | **16 个** |

**涉及端**: 仅前端（H5 / Vue3）—— 无后端/小程序
