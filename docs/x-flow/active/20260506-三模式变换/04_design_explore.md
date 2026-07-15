# Phase 06 — DESIGN_EXPLORE 探索报告

**REQ**: 20260506-三模式变换  
**Phase**: 06 / 15  
**Agent**: 03-design-agent  
**探索耗时**: ~35 min | **搜索预算**: 9 / 50

> 本阶段目标：盘点代码库现状，识别复用点与改动面，为 DESIGN_ARCHITECT 提供架构决策输入。

---

## 0. 🔴 头条结论（颠覆性）

> **精化 PRD 的实现假设需要大幅修正，工作量大幅下调 + 一个 P1 决策需重估**

### 0.1 `useTransformProxy` 已实现本期 **~75% 功能**（头号利好）

实际版本 `v1.4.0` 已完成：
- ✅ `setMode('translate'/'rotate'/'scale')` 切换
- ✅ Floor / Prop **类型约束**（Floor 无旋转 + 薄片 Y 钉死 + scale Y = 0.02；Prop 仅 Y 旋转 + XYZ 缩放）
- ✅ **Scale → dimensions 映射**（`commitProxyToStore` 写回 `scale.x → dimensions.width`，无需另起 adapter）
- ✅ FlyCamera 分流禁用（EV-007 已处理）
- ✅ three r169+ `getHelper()` 适配（EV-011 已处理）
- ✅ `onLiveTransform` 回调 + rotationY 跟手（EV-012 数据契约已闭环）

**本期真正需要新增的**：
1. **全局轴锁 `axisLock: 'X' | 'Y' | 'Z' | null`**（delta 过滤层 + `tc.showX/Y/Z` 同步）
2. **坐标系 `transformSpace: 'world' | 'local'`**（`tc.setSpace()` + 持久化到 localStorage）
3. **三模式 UI 入口**（见 0.2）
4. **反馈双通道**（StatusBar 常驻 + Overlay 瞬时 toast）
5. **全局键位（Q/W/E/R + X/Y/Z 加锁）**

### 0.2 Toolbar 已下线（v3.0.0，2026-04-27）→ CLARIFY Q3 前提失效

精化 PRD §2.4 的"在 Toolbar.vue 新增三个按钮"**前提已废止**。当前布局：

```
┌─ MenuBar ─────────────────────────────┐
├─ Viewport（主区）                       │
│   ├─ ViewportOverlay（pointer-none） │
│   │   └─ AxesGizmo（左下角）          │
│   ├─ HierarchyPanel（浮动）           │
│   └─ InspectorPanel（浮动）            │
├─ StatusBar（底部）                      │
└───────────────────────────────────────┘
```

**无现成工具栏可挂载**。三模式按钮需要从 3 个方案中选一：
- **方案 A**（推荐）: 新建 `ViewportToolbar.vue` 浮动工具栏 — 放 Viewport 顶部中央，Blender/Figma 风格
- **方案 B**: 挂到 `StatusBar` 右侧（现有 `SplatStudio v0.1` 位置）— 纯文字/小按钮，低成本但视觉不足以"主役"
- **方案 C**: 挂到 `HierarchyPanel` 顶部 — 违反"按钮应靠近视口"原则，Pass

> 📌 交付 DESIGN_GATE 裁决

### 0.3 `ToolType` 已预定义 `'move' | 'rotate' | 'scale'` → 直接复用

`types/editor.ts` 中：`ToolType = 'select' | 'move' | 'rotate' | 'scale' | 'region-select'`。

`resolveTransformMode` 已映射：`tool === 'scale' → 'scale'` / `tool === 'rotate' → 'rotate'` / 其他 → `'translate'`。

> **语义对齐**：本 PRD 的"三模式" = ToolType 的 `'move' | 'rotate' | 'scale'`，无需新增独立 `transformMode` 字段，直接扩展 `activeTool` 值域即可。PRD §2 的 "move" 语义 = "translate"。

---

## 1. 进化经验检索

### 1.1 Layer 1/2 命中记忆（Score ≥ 3）

| ID | 关键词 | 对本期的直接指导 |
|---|---|---|
| **EV-002** | 模式分流三通路（加载/每帧/全局事件） | 三模式切换需检查：① Gizmo 切换、② 每帧无残留状态、③ 键盘事件不被其他 handler 抢 |
| **EV-007** | `handleMouseDown.activate()` 重激活陷阱 | 轴锁进入后若用户点击 Viewport，不能让 OrbitControl/RegionSelection 抢焦点重激活 Gizmo 默认状态。useTransformProxy 的 `onDraggingChanged` 已处理 FlyCamera，但要扩展到 axisLock 场景 |
| **EV-011** | TransformControls r169+ `getHelper()` | ✅ 已在 useTransformProxy v1.3.0 中处理 |
| **EV-012** | 多链路数据契约 | 轴锁的 delta 过滤 + `tc.showX/Y/Z` 必须同源（单一事实源：editorStore.axisLock），否则会出现"UI 隐藏某轴但 delta 仍进来" 的裂缝 |
| **EV-006** | `e.code` 而非 `e.key` | 键位监听必须用 `KeyQ/KeyW/KeyE/KeyR/KeyX/KeyY/KeyZ` 的 `e.code`，避免 Shift 组合键残留 |
| **EV-014** | False affordance 反模式 | 新增的三模式按钮必须有真实功能，不能做占位死按钮 |
| **LL-004** | setup-store 合并实现 | `editorStore` 新增 `axisLock` / `transformSpace` 时同一 action 一次写完 |

### 1.2 Layer 3 归档经验

| 归档 | 相关度 | 可复用经验 |
|-----|-------|-----------|
| `20260422-创造模式` | ★★★ | EV-002/007 的模式分流、EV-006 e.code 键位 |
| `20260422-splat-studio-scene-config-editor` | ★★★ | LL-004 setup-store、EV-008 窄面板 number input（本期不涉及但要避免回归） |
| `20260422-splat-studio-meta加载` | ★ | 场景加载时序（本期不触及） |

---

## 2. 代码库现状盘点

### 2.1 关键文件清单

| 文件 | 存在 | 现版本 | 本期需求改动 | 风险 |
|------|------|--------|------------|------|
| `composables/useTransformProxy.ts` | ✅ | v1.4.0 | **扩展 3 处**: axisLock、transformSpace、showX/Y/Z 联动 | 🟡 中 — 已有业务逻辑需谨慎保护 |
| `stores/editor.ts` | ✅ | v0.3.0 | **新增字段**: `axisLock` / `transformSpace`、action | 🟢 低 |
| `types/editor.ts` | ✅ | v0.3.0 | 新增 `AxisLock = 'X'\|'Y'\|'Z'\|null`、`TransformSpace = 'world'\|'local'` | 🟢 低 |
| `components/viewport/Viewport.vue` | ✅ | v2.3.0+ | **已 watch activeTool** | 🟢 低 — 几乎无改动 |
| `components/layout/StatusBar.vue` | ✅ | v2.0.0 | 右侧槽位新增"模式徽标 + 轴锁徽标 + 坐标系标识" | 🟢 低 — 右侧已空闲（仅版本号） |
| `components/viewport/ViewportOverlay.vue` | ✅ | v3.0.0 | 新增瞬时 toast 层（顶部居中，Blender 风格） | 🟢 低 — 组件为 pointer-none 容器 |
| `components/panels/Toolbar.vue` | ❌ | — | **已下线**（v3.0.0 下线） | 🔴 高 — PRD §2.4 前提废止 |
| 新建 `components/viewport/ViewportToolbar.vue` | ❌ | — | **候选新建**（若采纳方案 A） | 🟡 中 — 需 DESIGN_GATE 裁决 |
| 全局 keydown handler | ✅ | SplatStudio.vue v3.x | **扩展 8 个按键** (Q/W/E/R + X/Y/Z) | 🟡 中 — 避键位冲突（见 3.2） |

### 2.2 useTransformProxy 内部能力映射

```
现有接口（v1.4.0）              本期扩展                      改动量
─────────────────────────────────────────────────────────────
options.activeTool              ✅ 复用                       无
options.axisLock                ❌ 新增参数                   +1 Ref
options.transformSpace          ❌ 新增参数                   +1 Ref
applyTransformMode(kind)        ⚠️ 合并 axisLock 到 showX/Y/Z  +8 行
onObjectChange                  ⚠️ 新增 delta 过滤（Q1-B）    +15 行
setSpace (transformControls)    ❌ 新增 watch transformSpace   +5 行
commitProxyToStore              ✅ 无改动（映射已闭环）        无
```

### 2.3 StatusBar 现状（常驻反馈的最佳载体）

右侧当前**完全空闲**（只有 `SplatStudio v0.1` 版本号），可直接新增：

```
[图标]移动 [X]lock [世界]  SplatStudio v0.1
```

紧凑度：~150px，足够容纳三个徽标。

### 2.4 ViewportOverlay 现状（瞬时反馈的最佳载体）

现为 `pointer-events-none` 的绝对定位容器，已挂载 AxesGizmo（左下）。顶部居中位置空闲，可新增 `AxisLockToast.vue` 组件：
- 接收 `editorStore.axisLock` 变化
- 触发 300ms 淡入 + 1.5s 停留 + 500ms 淡出
- Blender 风格："锁定 X 轴" / "解锁"

---

## 3. 技术可行性评估

### 3.1 three.js TransformControls API 现状（r169+）

已验证能力：
- ✅ `tc.showX / showY / showZ` — 轴向 gizmo 显示/隐藏，**实测 three.js 内部也会过滤该轴的 drag 输入**（即 Q1-B 的"真实约束" 部分可由 three.js 原生保证，但不 100%）
- ✅ `tc.setMode('translate' | 'rotate' | 'scale')` — 模式切换
- ✅ `tc.setSpace('world' | 'local')` — 坐标系切换
- ✅ `tc.setTranslationSnap(n)` / `setRotationSnap(n)` / `setScaleSnap(n)` — snap（本期未要求）
- ✅ `dragging-changed` / `objectChange` / `mouseUp` 事件完整

### 3.2 键位冲突扫描

全局 `SplatStudio.vue` keydown handler 现占用：
- ✅ `Escape` — region-select 退出 / Dialog 关闭

**需新增**（均为单键，无 Ctrl/Meta，不冲突）：
- `KeyQ` — 选择模式（对应 `activeTool='select'`，替代 region-select）
- `KeyW` — 移动（`activeTool='move'`）
- `KeyE` — 旋转（`activeTool='rotate'`）
- `KeyR` — 缩放（`activeTool='scale'`）
- `KeyX` / `KeyY` / `KeyZ` — 轴锁（**需 activeTool 为三模式之一才响应**，否则静默）

⚠️ **潜在冲突**：`HierarchyPanel` 是否有行内快捷键？搜索结果：无（仅通过点击 + +新增按钮）。

### 3.3 Scale → Dimensions 映射的边界

`commitProxyToStore` 已经实现了映射（`Math.max(Math.abs(scale), MIN_DIMENSION)` + `round2`），但**缺少最大值裁剪**。用户若疯狂缩放可能导致 scale 爆炸（但写回时已取绝对值 + 最小值兜底，**非阻塞风险**）。

### 3.4 Blender G/R/S 模式的"数字输入" — **本期不纳入**

Blender 的 `G Y 5 Enter` 数字精确输入在 PRD 中**未要求**，且 `InspectorPanel` 已提供 number input 精确调整，无需在 Gizmo 流程中重复。延后为下期建议。

---

## 4. 风险清单（待 DESIGN_ARCHITECT 评估）

| ID | 描述 | 严重度 | 依据 | 缓解 |
|----|------|-------|------|------|
| **RISK-01** | Toolbar 已下线，三模式入口无依附点 | 🔴 High | 0.2 发现 | DESIGN_GATE 裁决方案 A/B/C |
| **RISK-02** | axisLock 真实约束需同时改 delta 过滤 + UI 显示，两处失同步（EV-012） | 🟡 Med | EV-012 复盘 | 单一事实源：`editorStore.axisLock` 驱动 `tc.showX/Y/Z` + delta 过滤 |
| **RISK-03** | 全局 keydown 新增 8 个按键，与浏览器/输入框可能冲突 | 🟡 Med | EV-006 | `tagName !== INPUT/TEXTAREA` 守卫（已在 SplatStudio 模板中）+ `e.ctrlKey/metaKey` 白名单 |
| **RISK-04** | Prop 非 Y 轴旋转被 useTransformProxy 硬件限制为不可；若用户按了 X/Z 锁 + rotate 模式，应显示哪种反馈？ | 🟢 Low | 代码现状 | 在 applyTransformMode 中：rotate 模式 + axisLock!=Y 时 toast "当前对象仅支持 Y 轴旋转"（1 次） |
| **RISK-05** | FloorConfigItem.rotation 是**可选字段**，而 Prop 是必填；写回逻辑存在但初次创建的 floor 可能无 rotation 字段 | 🟢 Low | scene-config.ts | sceneStore v4.5.0 已处理（updateFloor 会补 rotation.y） |
| **RISK-06** | `transformSpace` 切换需 localStorage 持久化，但本期 editor store 无任何持久化逻辑 | 🟢 Low | editor.ts 现状 | 采纳 scene.ts 中 `recentUrls` 的 `loadRecentUrlsSafe` 模式 |
| **RISK-07** | 三模式按钮主役错位（违反 LL-007） | 🟡 Med | LL-007 | DESIGN 阶段按 LL-007 的"主役原则"评估按钮组尺寸/颜色/间距 |

---

## 5. 完成条件自检

- ✅ P0 功能点（三模式切换 / 轴锁 / 坐标系 / 反馈）全部已探索
- ✅ 搜索预算记录：9 次（远低于 50 上限）
- ✅ 记忆命中：7 条长期 + 3 条归档
- ✅ 风险清单 7 项已归类
- ✅ Toolbar 下线 / ToolType 已预定义 / useTransformProxy 已实现 75% 三大头条结论已披露
- ✅ 移交 DESIGN_ARCHITECT 的 3 个关键决策点已识别

---

## 6. 交付 DESIGN_ARCHITECT 的决策点

1. **[Q-D1]** Toolbar 已下线 → 三模式按钮挂在哪（方案 A/B/C）？— **推荐 A 新建 ViewportToolbar.vue**
2. **[Q-D2]** ToolType 扩展 vs 新增 transformMode 字段？— **推荐复用 activeTool，PRD 语义层仅有三模式，无需物理分离**
3. **[Q-D3]** Q1-B 轴锁"真实约束"的实现路径：
   - 选项 1: 仅靠 `tc.showX/Y/Z = false` + three.js 内部过滤（最简，~0 代码）
   - 选项 2: `tc.showX/Y/Z` + `onObjectChange` 中额外 delta 过滤（保险，~10 行）
   - **推荐 1 先行；实测若仍有漏则补 2**（TDD 思路）
4. **[Q-D4]** 轴锁延续到下次拖动？— PRD §2.2 已明确"延续到下次拖动"，无需再澄清
5. **[Q-D5]** 持久化策略：`transformSpace` 是否真持久化？— **推荐 localStorage `splat-studio.transform-space`，与 `recentUrls` 同级 key 命名风格**
