# Phase 07 — DESIGN_ARCHITECT 技术设计

**REQ**: 20260506-三模式变换  
**Phase**: 07 / 15  
**Agent**: 03-design-agent  
**依据**: `03_clarify_prd-refined.md`（真源） · `04_design_explore.md`（现状盘点）  
**搜索预算**: 0（本阶段使用 Phase 06 结果，不再检索）

---

## 0. 经验记忆参考

### Layer 1 — 飞轮长期记忆（Score ≥ 3）

| ID | 用途 | 落位设计章节 |
|---|---|---|
| **EV-002** | 模式分流三通路 | §3.4.3 Viewport 侧；§6 风险 R-02 |
| **EV-007** | 重激活陷阱 | §3.4.1 useTransformProxy；§6 风险 R-03 |
| **EV-011** | TransformControls.getHelper() | §3.4.1（已在 v1.4.0 处理） |
| **EV-012** | 多链路数据契约 | §3.4.1 单一事实源原则 |
| **EV-014** | 死按钮反模式 | §3.5.2 ViewportToolbar 按钮契约 |
| **EV-006** | e.code 键位 | §3.4.5 useTransformShortcuts |
| **LL-004** | setup-store 合并实现 | §3.3 editor store 扩展 |
| **LL-007** | UI 主役原则 | §3.5.2 ViewportToolbar 视觉设计 |

### Layer 3 — 归档需求经验

- `20260422-创造模式`：FlyCamera TRACKED_KEYS = `{W/A/S/D/Q/E/Shift}`，本期键位须避让 ✅（用 G/R/T + X/Y/Z + Backquote）
- `20260422-splat-studio-scene-config-editor`：`FloorConfigItem.dimensions = {width, depth}` + `PropConfigItem.dimensions = {x,y,z}`，rotation 仅 `{ y: number }`

---

## 1. 需求摘要

为 splat-studio 增加 **rotate / scale** 两种变换模式（补齐现有 translate），并提供 **轴锁（X/Y/Z）+ 坐标系切换（local/world）+ 双通道反馈（StatusBar 常驻 + ViewportOverlay 瞬时）** 的完整 DCC 编辑体验。

**关键收敛（来自 Phase 06）**：
- `useTransformProxy v1.4.0` 已完成 ~75%（三模式切换 / Floor/Prop 类型约束 / scale→dimensions 映射 / FlyCamera 分流 / r169+ getHelper）
- `ToolType` 已预定义 `'move' | 'rotate' | 'scale'` → **复用 `activeTool`，不新增 transformMode 字段**
- `Toolbar.vue` 已于 v3.0.0 下线 → **新建 `ViewportToolbar.vue` 浮动工具栏**

---

## 2. 现有代码分析

### 2.1 相关类和模块

```
packages/scene-operator-template/h5/src/pages/splat-studio/
├── SplatStudio.vue                         // 主入口，挂载全局 keydown（现仅 Escape）
├── composables/
│   └── useTransformProxy.ts                // v1.4.0 — 已 75% 实现，扩展 3 处
├── stores/
│   ├── editor.ts                           // v0.3.0 — 新增 axisLock / transformSpace
│   └── scene.ts                            // 写回 rotation.y / dimensions（已就绪）
├── types/
│   └── editor.ts                           // v0.3.0 — 新增 AxisLock / TransformSpace
├── components/
│   ├── viewport/
│   │   ├── Viewport.vue                    // 已 watch activeTool（无需改）
│   │   ├── ViewportOverlay.vue             // v3.0.0 pointer-none 容器（加 AxisLockToast）
│   │   └── ViewportToolbar.vue             // 【新建】浮动三模式/坐标系工具栏
│   └── layout/
│       └── StatusBar.vue                   // v2.0.0 右侧空闲（加模式/轴锁/坐标系徽标）
├── constants/
│   └── shortcuts.ts                        // 【新建】快捷键码表（含 SDK 黑名单注释）
```

### 2.2 现有模式识别

| 模式 | 现有实现 | 本期沿用 |
|-----|---------|---------|
| **Pinia setup-store** | `useEditorStore`（ref + function 合并 return） | ✅ LL-004 合并扩展 |
| **Three.js TransformControls** | `useTransformProxy` 单实例 + `getHelper()` 入场景 | ✅ EV-011 已处理 |
| **类型约束** | `applyTransformMode` 按 `kind=Floor/Prop` 收窄可见轴 | ✅ 本期作为"内层约束" |
| **Drag 期间焦点分流** | `onDraggingChanged` 禁用 FlyCamera | ✅ EV-007 扩展到 axisLock |
| **反馈组件分层** | ViewportOverlay（pointer-none，瞬时） + StatusBar（常驻） | ✅ Q4 双通道直接落位 |

---

## 3. 技术方案

### 3.1 整体方案

```
                ┌───────────────────────────────────┐
                │   editorStore（单一事实源）         │
                │  - activeTool: ToolType            │
                │  - axisLock: AxisLock              │
                │  - transformSpace: TransformSpace  │
                └─────────────┬─────────────────────┘
                              │ 订阅（ref / watch）
              ┌───────────────┼──────────────────┐
              │               │                   │
              ▼               ▼                   ▼
   useTransformProxy   ViewportToolbar       StatusBar
   （核心逻辑）         （UI 输入）           （常驻反馈）
              │                                    ▲
              │ 写 tc.mode/space/showXYZ            │
              │ 过滤 delta                          │
              ▼                                    │
   three.js TransformControls                      │
              │                                    │
              ▼                                    │
        AxisLockToast（瞬时反馈）────────────────────┘
              ▲
              │
    useTransformShortcuts
    （全局 keydown）
```

**核心原则（EV-012 单一事实源）**：
- UI 输入（按钮 / 快捷键）→ 只调用 `editorStore.setXxx(...)` actions
- 所有消费方（useTransformProxy / StatusBar / Toast）→ 只从 `editorStore` 读
- **禁止**组件间直接 prop 传递或双向绑定状态

### 3.2 数据库设计

不涉及（纯前端状态）。

### 3.3 接口设计

#### 3.3.1 `types/editor.ts` 新增类型

```ts
// v0.4.0 新增
export type AxisLock = 'X' | 'Y' | 'Z' | null
export type TransformSpace = 'world' | 'local'
```

#### 3.3.2 `stores/editor.ts` 扩展（v0.4.0）

```ts
export const useEditorStore = defineStore('editor', () => {
  const activeTool = ref<ToolType>('select')
  const cameraMode = ref<CameraMode>('Perspective')
  
  // 【新增】
  const axisLock = ref<AxisLock>(null)
  const transformSpace = ref<TransformSpace>(loadTransformSpace())  // localStorage 读
  
  function setTool(tool: ToolType) {
    // 切换模式时清轴锁（PRD §2.2 验收: 切换 G/R/T 自动清轴锁）
    if (tool !== activeTool.value) axisLock.value = null
    activeTool.value = tool
  }
  function setCameraMode(mode: CameraMode) { cameraMode.value = mode }
  
  // 【新增】
  function toggleAxisLock(axis: 'X' | 'Y' | 'Z') {
    axisLock.value = axisLock.value === axis ? null : axis
  }
  function clearAxisLock() { axisLock.value = null }
  function toggleTransformSpace() {
    transformSpace.value = transformSpace.value === 'world' ? 'local' : 'world'
    saveTransformSpace(transformSpace.value)  // 持久化
  }
  
  return {
    activeTool, cameraMode, axisLock, transformSpace,
    setTool, setCameraMode, toggleAxisLock, clearAxisLock, toggleTransformSpace,
  }
})

// 持久化辅助（参考 scene.ts 的 loadRecentUrlsSafe 模式）
const STORAGE_KEY = 'splat-studio.transform-space'
function loadTransformSpace(): TransformSpace {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'local' ? 'local' : 'world'
  } catch { return 'world' }
}
function saveTransformSpace(v: TransformSpace) {
  try { localStorage.setItem(STORAGE_KEY, v) } catch { /* quota / privacy */ }
}
```

#### 3.3.3 `useTransformProxy.ts` 扩展点（v1.5.0）

**变更摘要**: +~30 行，三处扩展，零业务逻辑回退。

```ts
export interface UseTransformProxyOptions {
  // 现有字段（略）
  activeTool: Ref<ToolType>
  
  // 【新增】
  axisLock: Ref<AxisLock>
  transformSpace: Ref<TransformSpace>
}

// 【扩展 1】applyTransformMode —— 合并 axisLock 到 showX/Y/Z
function applyTransformMode(kind: 'Floor' | 'Prop' | null) {
  const mode = resolveTransformMode(activeTool.value)
  tc.setMode(mode)
  
  // 内层：类型约束（现有逻辑）
  const typeAllowed = computeTypeAllowedAxes(kind, mode)
  // 外层：轴锁收窄
  const lock = axisLock.value
  tc.showX = typeAllowed.X && (lock === null || lock === 'X')
  tc.showY = typeAllowed.Y && (lock === null || lock === 'Y')
  tc.showZ = typeAllowed.Z && (lock === null || lock === 'Z')
}

// 【扩展 2】watch transformSpace
watch(transformSpace, (v) => tc.setSpace(v), { immediate: true })
// watch axisLock / activeTool 都调用 applyTransformMode
watch([axisLock, activeTool], () => applyTransformMode(currentKind.value))

// 【扩展 3】onObjectChange —— delta 过滤兜底（Q1-B 真实约束，保险）
function onObjectChange() {
  const lock = axisLock.value
  if (lock && proxyObject) {
    // 与 snapshotBeforeDrag 比较，非锁定轴重置回 snapshot 值
    if (tc.getMode() === 'translate') {
      if (lock !== 'X') proxyObject.position.x = snapshot.position.x
      if (lock !== 'Y') proxyObject.position.y = snapshot.position.y
      if (lock !== 'Z') proxyObject.position.z = snapshot.position.z
    } else if (tc.getMode() === 'rotate') {
      // Floor/Prop 都仅 Y 可旋转，这里 lock 只能是 Y（其他已被 typeAllowed 阻挡）
      if (lock !== 'Y') {
        proxyObject.rotation.x = snapshot.rotation.x
        proxyObject.rotation.z = snapshot.rotation.z
      }
    } else if (tc.getMode() === 'scale') {
      if (lock !== 'X') proxyObject.scale.x = snapshot.scale.x
      if (lock !== 'Y') proxyObject.scale.y = snapshot.scale.y
      if (lock !== 'Z') proxyObject.scale.z = snapshot.scale.z
    }
  }
  // 以下为现有 onLiveTransform 回调逻辑（不改）
  options.onLiveTransform?.({...})
}
```

#### 3.3.4 新建 `composables/useTransformShortcuts.ts`

```ts
/**
 * 全局快捷键监听（Blender 风格，修正 S → T）
 * EV-006: 使用 e.code，非 e.key
 */
export function useTransformShortcuts() {
  const editor = useEditorStore()
  
  function onKeyDown(e: KeyboardEvent) {
    // 守卫 1: 修饰键 → 透传（保留 Ctrl+S 保存等）
    if (e.ctrlKey || e.metaKey || e.altKey) return
    
    // 守卫 2: 输入焦点 → 透传
    const tag = (e.target as HTMLElement)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' ||
        (e.target as HTMLElement)?.isContentEditable) return
    
    switch (e.code) {
      case 'KeyG': editor.setTool('move'); e.preventDefault(); break
      case 'KeyR': editor.setTool('rotate'); e.preventDefault(); break
      case 'KeyT': editor.setTool('scale'); e.preventDefault(); break
      case 'KeyX':
      case 'KeyY':
      case 'KeyZ': {
        // 轴锁仅在三模式下响应；select / region-select 静默
        if (!TRANSFORM_TOOLS.has(editor.activeTool)) return
        const axis = e.code.slice(-1) as 'X' | 'Y' | 'Z'
        editor.toggleAxisLock(axis)
        e.preventDefault(); break
      }
      case 'Backquote':
        editor.toggleTransformSpace(); e.preventDefault(); break
      case 'Escape':
        if (editor.axisLock) { editor.clearAxisLock(); e.preventDefault() }
        // 不消费：region-select 退出 / Dialog 关闭由既有 handler 处理
        break
    }
  }
  
  onMounted(() => window.addEventListener('keydown', onKeyDown))
  onUnmounted(() => window.removeEventListener('keydown', onKeyDown))
}

const TRANSFORM_TOOLS = new Set<ToolType>(['move', 'rotate', 'scale'])
```

#### 3.3.5 新建 `constants/shortcuts.ts`

```ts
/**
 * splat-studio 快捷键码表
 *
 * ⚠️ SDK FlyCamera 占用的物理键位（禁止复用）：
 *    KeyW / KeyA / KeyS / KeyD / KeyQ / KeyE / ShiftLeft / ShiftRight
 *    见 viewer-sdk/.../FlyCameraController.ts > TRACKED_KEYS
 */
export const SHORTCUTS = {
  MODE_TRANSLATE: 'KeyG',    // Blender 习惯 G
  MODE_ROTATE: 'KeyR',       // Blender 习惯 R
  MODE_SCALE: 'KeyT',        // S 让位于 FlyCamera 后退 → 改用 T（Transform-scale）
  AXIS_X: 'KeyX',
  AXIS_Y: 'KeyY',
  AXIS_Z: 'KeyZ',
  SPACE_TOGGLE: 'Backquote', // ` 反引号（Tab 被浏览器焦点占用）
  ESCAPE: 'Escape',
} as const
```

### 3.4 核心逻辑

#### 3.4.1 useTransformProxy 单一事实源

**原则**：`editorStore.axisLock` 是**唯一真源**，通过 watch 驱动 `tc.showX/Y/Z` 和 `onObjectChange` 的 delta 过滤两条链路。

**解决 EV-012 多链路裂缝**：
```
axisLock ──┬──> watch → applyTransformMode → tc.showX/Y/Z  （UI 层）
           └──> onObjectChange 闭包引用 → delta 过滤          （约束层）
```

两条链路同一 ref 值快照，Vue 响应式保证同步。

#### 3.4.2 约束优先级（类型约束 >> 全局轴锁）

```
tc.showX = typeAllowed.X && lockAllowed.X
```

- **Floor · rotate**：`typeAllowed = {Y: true, X: false, Z: false}` → 无论 lock 是什么，X/Z 均不可见
- **Floor · scale**：`typeAllowed = {X: true, Y: false, Z: true}` → lock='Y' 时全部隐藏（等价于操作被阻断）
- **Prop · rotate**：`typeAllowed = {Y: true}` → 同 Floor
- **Prop · scale**：`typeAllowed = {X,Y,Z: true}` → lock 自由

**边界情形**（来自 RISK-04）：用户按 `R` 切 rotate 后按 `X` 锁 X 轴 → 三轴全部隐藏，用户看到"无 Gizmo"。  
**处理**：本期**不加 toast 提示**（避免噪音），依赖 StatusBar 徽标"旋转 · X锁" 让用户自行发现"此对象不支持 X 旋转"，再按 `X` 解锁即可。未来可选增强。

#### 3.4.3 模式分流（EV-002）三通路一致性

| 通路 | 响应 | 保证 |
|-----|------|------|
| 加载期 | 选中对象 attach 时调用 `applyTransformMode(kind)` | Gizmo 初始化正确 |
| 每帧期 | `watch([axisLock, activeTool, transformSpace])` 响应式触发 | 状态变化立即生效 |
| 全局事件期 | keydown → store action → watch 流转 | 不走组件内部 emit，避免事件竞速 |

#### 3.4.4 FlyCamera 分流扩展（EV-007）

现有 `onDraggingChanged(true)` 已禁用 FlyCamera。  
**本期新增场景**：
- 用户按 `X` 锁 X → 未进入 drag 状态，**不需**禁用 FlyCamera（轴锁不影响相机）
- 用户按 `G` 切 move → 未 drag，**不需**禁用

→ **结论**：EV-007 分流逻辑无需扩展，仅保留"drag 期间禁用"即可。

#### 3.4.5 快捷键冲突守卫（EV-006）

严格使用 `e.code`，原因：Shift+X 组合时 `e.key === 'X'`，但 `e.code === 'KeyX'`（与纯 X 相同）。我们在入口前已白名单 `!e.ctrlKey && !e.metaKey && !e.altKey`，**但未排除 Shift**（因为 Shift 在 FlyCamera 中作"加速飞行"，此时用户仍可能意图按轴锁）。

→ **决策**：本期**不排除 Shift**，允许 Shift+X 触发轴锁。理由：PRD §2.5 验收"先按 R 再按 W 不阻塞" 的互不阻塞原则，Shift 本身是 FlyCamera 的修饰键，不代表用户禁止其他快捷键。

### 3.5 UI 设计

#### 3.5.1 ViewportToolbar.vue（新建 · 浮动工具栏）

**位置**：Viewport 顶部中央，`position: absolute; top: 12px; left: 50%; transform: translateX(-50%)`。

**布局**（Blender/Figma 风格，icon button group）：
```
┌──────────────────────────────┐
│  [↔]  [↻]  [◳]   |  [世/本]  │
│  移动 旋转 缩放    坐标系      │
│   G    R    T        `        │
└──────────────────────────────┘
```

**视觉规范（LL-007 主役原则）**：
- 非激活：`bg-transparent + text-gray-400` (ghost)
- 激活：`bg-primary text-white`（主色实底）
- hover：`bg-gray-700/50`
- 按钮尺寸：36×36px，间距 2px，圆角 6px
- 整体容器：`bg-black/70 backdrop-blur-sm` + 圆角 8px + 4px padding
- 分隔线：`w-px h-6 bg-gray-600` 分隔三模式组与坐标系组

**交互**：
- 点击 → `editorStore.setTool(...)` / `toggleTransformSpace()`
- hover → 原生 `title` 属性："移动 (G)" / "旋转 (R)" / "缩放 (T)" / "切换坐标系 (\`)"

**可见性**：
- 仅在 `activeTool ∈ {select, move, rotate, scale}` 且存在选中对象时可见（与 TransformControls 可见性一致）
- region-select 模式下隐藏（避免视觉干扰框选）

#### 3.5.2 AxisLockToast.vue（新建 · 瞬时反馈）

**位置**：`ViewportOverlay` 顶部居中，`absolute top-20 left-1/2 translate-x-[-50%]`。

**触发**：`watch(axisLock)` + `watch(activeTool)` 任一变化。

**内容**（Blender 风格短提示）：
- 轴锁变化：`"G X"` / `"R Z"` / `"S Y"`（mode 符号 + 锁定轴）
- 解锁：`"解锁"`
- 模式切换：`"移动"` / `"旋转"` / `"缩放"`

**动效**：300ms 淡入 → 3s 停留 → 500ms 淡出（CSS transition + setTimeout 驱动）。

**实现细节**：
```vue
<script setup lang="ts">
const editor = useEditorStore()
const visible = ref(false)
const text = ref('')
let timer: number | null = null

watch([() => editor.axisLock, () => editor.activeTool], ([lock, tool]) => {
  text.value = formatToast(tool, lock)
  visible.value = true
  if (timer) clearTimeout(timer)
  timer = window.setTimeout(() => visible.value = false, 3000)
})
</script>

<template>
  <div
    class="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2
           px-4 py-2 rounded-lg bg-black/80 text-white font-mono text-lg
           transition-opacity duration-300"
    :class="visible ? 'opacity-100' : 'opacity-0'"
  >
    {{ text }}
  </div>
</template>
```

#### 3.5.3 StatusBar.vue 扩展（v2.1.0）

**位置**：现有右侧槽位，版本号之前。

**布局**：
```
...左侧已有... | [↔ 移动]  [⎇ X]  [🌐 世界]  |  SplatStudio v0.1
                常驻三元组（单向读 store）
```

**视觉**：
- 背景：`bg-gray-800/60` 胶囊 padding-x-2 padding-y-0.5
- 字号：`text-xs`
- 图标库：沿用现有 `lucide-vue-next`（项目已装）
- 轴锁无激活时：徽标 opacity-40 + "—" 占位（占位避免抖动）

### 3.6 多端架构设计

**不适用**（单端 — splat-studio H5 端内，无后端/小程序交互）。

---

## 4. 影响评估

### 4.1 代码变更清单

| 类型 | 文件 | 行数估计 | 风险 |
|-----|------|---------|------|
| 修改 | `types/editor.ts` | +2 | 🟢 |
| 修改 | `stores/editor.ts` | +30 | 🟢 LL-004 合并 |
| 修改 | `composables/useTransformProxy.ts` | +35 | 🟡 业务保护 |
| 修改 | `components/layout/StatusBar.vue` | +40 | 🟢 右侧空闲 |
| 修改 | `components/viewport/ViewportOverlay.vue` | +15（挂 toast） | 🟢 |
| 修改 | `SplatStudio.vue` | +5（挂 shortcuts） | 🟢 |
| 新建 | `components/viewport/ViewportToolbar.vue` | ~120 | 🟡 Q-D1 裁决 |
| 新建 | `components/viewport/AxisLockToast.vue` | ~60 | 🟢 |
| 新建 | `composables/useTransformShortcuts.ts` | ~70 | 🟢 |
| 新建 | `constants/shortcuts.ts` | ~25 | 🟢 |
| 新建 | `__tests__/useTransformProxy.spec.ts`（补 axisLock 用例） | ~80 | 🟡 |

**总计**：~480 行（新增 ~355 + 修改 ~125）

### 4.2 向后兼容性

- ✅ `useTransformProxy` 扩展参数都是 **必填 Ref** 注入（由调用方 Viewport.vue 传），签名变更但无默认值需求
- ✅ `editorStore` 新增字段不影响现有消费者
- ✅ `types/editor.ts` 新增导出不影响现有类型推导

### 4.3 性能影响

- 模式切换：仅调用 `tc.setMode()` + `tc.showX/Y/Z =`，无 Gizmo 重建（复用单实例，PRD §3 性能要求 < 16ms ✅）
- keydown handler：每次按键 O(1) 分支，无昂贵计算
- Toast 组件：`setTimeout` + CSS transition，无持续 RAF

---

## 5. 技术决策记录 (ADR)

### ADR-001 三模式按钮依附点 → 新建 ViewportToolbar.vue（采纳方案 A）

**背景**：Toolbar.vue 已于 v3.0.0 下线，PRD §2.4 的依附点前提失效。

**决策**：新建 `components/viewport/ViewportToolbar.vue` 浮动工具栏（Viewport 顶部中央）。

**选项对比**：

| 方案 | 优点 | 缺点 | 选择 |
|-----|------|------|------|
| A 新建浮动工具栏 | Blender/Figma 主流；主役突出；不占屏幕布局 | +1 组件 | ✅ |
| B 挂 StatusBar 右侧 | 零新建 | 底部远离视口；视觉非主役（违 LL-007） | ❌ |
| C 挂 HierarchyPanel | 零新建 | 左侧列表区域语义混淆 | ❌ |

**后果**：
- 正面：符合用户习惯，视觉主役清晰
- 负面：`ViewportOverlay` 层级需让位（toolbar 需 `pointer-events-auto`，而 overlay 是 `pointer-events-none` 容器 → toolbar 不挂 overlay 内，而是 Viewport.vue 内与 overlay 同级）

### ADR-002 三模式字段复用 activeTool（不新增 transformMode）

**决策**：复用 `editorStore.activeTool: ToolType`，不引入 `transformMode`。

**依据**：
1. `ToolType` 已预定义 `'move' | 'rotate' | 'scale'`
2. `useTransformProxy.resolveTransformMode(activeTool)` 已映射完毕
3. 用户语义上"工具"="变换模式"，无需物理分离
4. LL-004 "一次合并" 原则

**后果**：
- region-select / select 模式下 TransformControls 自然不显示（activeTool 决定）
- 缺点：`activeTool` 概念被稍微扩展（select / region-select 本不是"变换"），但既有注释已修正

### ADR-003 Q1-B 轴锁真实约束实现 → UI + delta 双层（采纳选项 2）

**决策**：`tc.showX/Y/Z` 控制 UI + `onObjectChange` delta 过滤双层保险。

**依据**：
- PRD §2.2 [澄清 Q1] 明确要求"即使来自未来扩展的其他输入源（数值面板等）也遵守锁"
- 仅 UI 过滤不足以保证 InspectorPanel 未来引入的 number input 自动遵守
- +15 行代码换取 EV-012 裂缝免疫

**后果**：
- snapshot 机制必须在 `dragging-changed(true)` 时快照 position/rotation/scale
- 当前 useTransformProxy 已有 `snapshotBeforeDrag`（Phase 06 探索确认），仅需扩展

### ADR-004 轴锁跨 drag 延续 + 切模式清零（采纳 PRD）

**决策**：
- 轴锁延续到**下次 drag**（PRD §2.2 明确）
- 切换模式（G/R/T）自动清 axisLock（PRD §2.2 验收要求）
- 按 Esc 解锁（`editor.axisLock = null`）

**实现**：`setTool()` action 内判断 `tool !== activeTool` 时 `axisLock = null`。

### ADR-005 transformSpace 持久化 → localStorage（splat-studio.transform-space）

**决策**：使用 `localStorage` 持久化 `transformSpace`，key 命名对齐 `recentUrls` 风格。

**依据**：
- PRD §2.3 验收"瞬间更新" 要求响应式
- scene.ts 已有 `loadRecentUrlsSafe` 模式可复用
- transformSpace 是用户偏好，跨会话保留合理

**Fallback**：try/catch 包裹（隐身模式或配额满时静默降级）。

---

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|-------|------|------|------|---------|------|
| **RISK-DA001** | design | high | likely | Toolbar 已下线，三模式 UI 入口无依附点 | mitigate | ADR-001 新建 ViewportToolbar.vue（方案 A） | 待用户 DESIGN_GATE 确认 |
| **RISK-DA002** | technical | medium | possible | axisLock 双链路（UI + delta 过滤）同步失效（EV-012） | mitigate | 单一事实源：editorStore.axisLock 驱动 tc.showX/Y/Z + onObjectChange 闭包引用 | open |
| **RISK-DA003** | integration | medium | possible | 全局 keydown 新增 8 按键与浏览器/input 冲突（EV-006） | mitigate | 三层守卫：修饰键过滤 + INPUT/TEXTAREA 守卫 + isContentEditable | open |
| **RISK-DA004** | requirement | low | possible | Floor 不支持 X/Z 旋转，用户按 X/Z 锁 + rotate 时无反馈 | accept | 本期不加 toast；依赖 StatusBar 徽标可见；未来可增强 | accepted |
| **RISK-DA005** | technical | low | unlikely | FloorConfigItem.rotation 可选字段，初次创建的 floor 可能无 rotation | mitigate | sceneStore v4.5.0 updateFloor 已补 rotation.y（Phase 06 确认） | mitigated |
| **RISK-DA006** | technical | low | possible | localStorage 隐身模式或配额满时写入失败 | mitigate | try/catch 静默降级，默认 world | open |
| **RISK-DA007** | design | medium | possible | ViewportToolbar 视觉主役错位（违反 LL-007） | mitigate | 非激活 ghost + 激活主色实底 + hover 过渡（§3.5.1） | open |
| **RISK-DA008** | technical | medium | possible | useTransformProxy 扩展破坏既有业务（75% 已实现代码需谨慎保护） | mitigate | 仅新增参数不改原有签名；IMPL 阶段全量跑既有测试 + 新增 axisLock 用例 | open |

### 6.2 风险矩阵

```
              概率
           likely   | possible  | unlikely
high    |  🔴 DA001 |            |
medium  |           |  🔴 DA002 |
        |           |  🔴 DA003 |
        |           |  🔴 DA007 |
        |           |  🔴 DA008 |
low     |           |  🟢 DA004 | 🟢 DA005
        |           |  🟢 DA006 |

🔴 = 必须处理（avoid/mitigate）
🟢 = 记录即可（accept）
```

### 6.3 需要用户决策的风险

> ⚠️ 仅 **RISK-DA001** 需要用户在 DESIGN_GATE 阶段裁决：

**RISK-DA001** — Toolbar 已下线，三模式 UI 入口无依附点
- **影响**: PRD §2.4 的实现前提失效，需新建组件或妥协
- **建议**: 方案 A 新建 `ViewportToolbar.vue` 浮动工具栏（Blender/Figma 风格）
- **备选**:
  1. **方案 A（推荐）**: 新建 ViewportToolbar.vue — Viewport 顶部中央浮动；优点：主役突出、习惯对齐；缺点：+1 组件 ~120 行
  2. **方案 B**: 挂 StatusBar 右侧 — 零新建；缺点：底部远离视口、视觉非主役（违 LL-007）
  3. **方案 C**: 挂 HierarchyPanel 顶部 — 零新建；缺点：左侧列表区域语义混淆
- **请确认**: 采纳方案 A / 选择 B or C / 提供其他处理方式

### 6.4 已缓解的风险

- **RISK-DA002**：单一事实源 + Vue 响应式（ADR-003）
- **RISK-DA003**：三层守卫（修饰键 + 表单元素 + contentEditable）
- **RISK-DA005**：sceneStore v4.5.0 已处理
- **RISK-DA008**：useTransformProxy 仅新增可选参数，不破坏现有签名；配合回归测试

---

## 7. 完成条件自检

- ✅ tech-design.md 已生成（含 §6 风险评估）
- ✅ 八维度风险扫描完成（technical × 3 / design × 2 / integration × 1 / requirement × 1 / performance 隐式通过）
- ✅ 所有风险分类入 `risks.json`
- ✅ high 风险（DA001）已 `needsUserDecision=true`
- ✅ 每个风险有策略 + 具体措施
- ✅ 5 个 ADR 对应 Phase 06 交付的 5 个决策点（Q-D1~D5）

---

## 8. 移交 DESIGN_GATE 的关键事项

1. **RISK-DA001 等待用户裁决**（ViewportToolbar 方案 A/B/C）
2. ADR-002~005 为 AI 自主决策，若用户无异议默认采纳
3. 任务拆分可按模块并行：editor store → useTransformProxy / useTransformShortcuts / ViewportToolbar / AxisLockToast / StatusBar 扩展
