---
req_id: 20260508-prop正面朝向指定
phase: DESIGN_ARCHITECT
author: v_djlzhou
created_at: 2026-05-08T16:15:00+08:00
related_prd: 03_clarify_prd-refined.md
---

# 技术设计 — splat-studio Prop 标注 · 正面朝向指定

## 1. 需求摘要

在 prop 框选 `pointerUp` → `commitPendingAsProp` 之间**插入一个中间态 `facePicking`**，让用户指定 OBB 的"正面"（4 个竖直面之一，90° 步长）。核心能力：

- **默认面** = 最朝向相机的那一面（只在进入瞬间计算一次，CL-2 锁定）
- **点选切换** = 鼠标左键点击 OBB 四面之一切换正面；空白处无操作（CL-1）
- **确认** = Enter / 双击 / 右键 → 按 `rotation.y = normalize(obbDeg + faceIndex × 90)` 写入 sceneConfig
- **取消** = ESC → 丢弃 pendingSelection，回 `region-select` 保留 `pendingCreateKind`
- **切工具** = 完全放弃，`pendingCreateKind` 一并清（CL-4）

**范围外**: floor 行为不变；任意角度手动输入走 Inspector；sceneConfig schema 不新增字段。

---

## 2. 现有代码分析

### 2.1 相关类和模块

| 模块 | 路径 | 角色 |
|------|------|------|
| `useSelection` | `composables/useSelection/useSelection.ts` | 提供 camera/scene/domElement 的标准获取链路，供 FacePicker 复用 |
| `SelectionManager` | `composables/useSelection/selection-manager.ts` | 已产出 OBB（含 `rotationY` 弧度、`minY/maxY` 真实 Y 维度） |
| `BoundsHighlightRenderer` | `composables/useSelection/bounds-highlight-renderer.ts` v1.3 | OBB 线框渲染器；材质契约 `transparent:false / depthTest:true / depthWrite:true`（EV-009/10/13） |
| `SelectionAABB` | `stores/scene.ts` line 57-73 | OBB 数据契约，`rotationY` 弧度 |
| `useSceneStore` | `stores/scene.ts` | `pendingSelection` / `pendingCreateKind` / `commitPendingAsProp` |
| `useEditorStore` | `stores/editor.ts` | `activeTool` + `setTool()`（切工具时自动 clearAxisLock） |
| `Viewport.vue` watch | `components/viewport/Viewport.vue` line 273-298 | 现有 prop 分支**直接 commit**（需改造） |
| `SplatStudio.handleGlobalKeyDown` | `SplatStudio.vue` line 111-160 | ESC 双档；需插入新的 `face-pick` 分支 |
| `useTransformShortcuts` | `composables/useTransformShortcuts.ts` | G/R/T/X/Y/Z/`/Esc；**face-pick 工具不在 TRANSFORM_TOOLS**，轴锁快捷键天然静默 |

### 2.2 现有模式识别

- **数据-生产-消费分层**: store = 单一事实源；SDK 不持久化；watch 驱动副作用（BoundsHighlight/TransformControls）
- **Tick 信号模式**: `cancelSelectionTick` / `focusRequestTick` / `recomputeBoundsTick` — 同值赋值无法触发 watch 时的递增信号
- **鸭子类型 + 本地 composable**: FlyCameraController / SelectionManager 等经由 `sdk.getXxx()?.getXxx()` 级联获取
- **OBB 几何约定**: 12 段线在本地坐标系构造 → `group.position` 平移 + `group.rotation.y` 应用朝向（BoundsHighlightRenderer v1.2 范式）
- **材质严格字段对齐**（EV-009/10/13）: 任何新增 mesh 的材质参数必须与 BoundsHighlightRenderer 兼容

---

## 3. 技术方案

### 3.1 整体方案

```
┌─────────────────────────────────────────────────────────────────┐
│  SelectionManager (已有)                                        │
│     pointerUp → pendingSelection = OBB                          │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│  Viewport.vue  watch(pendingSelection)                          │
│     kind === 'prop' → enterFacePicking(obb)  ★改造              │
│     kind === 'floor' → commitPendingAsFloor  (不变)             │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│  useFacePicker  (★新增 composable)                              │
│    · FacePicker class: 4 个 PlaneGeometry + raycast + 高亮      │
│    · 进入时 computeDefaultFaceIndex(camera, obb) 算一次         │
│    · 暴露 setFaceIndex / confirm / cancel                       │
│    · 订阅 keydown (Enter/Escape) + pointerdown/dblclick/contextmenu │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     ├── click face → store.setPendingFaceIndex(i)
                     ├── ESC  → store.cancelFacePicking()
                     └── confirm → store.confirmPropFace()
                                     · rotation.y = normalize(obbDeg + idx*90)
                                     · commitPendingAsProp(rotation.y)
                                     · 清 pendingCreateKind
                                     · setTool('move')
```

**关键协同规则**:
1. **face-pick 工具激活期间**，H5 本地 `useSelection` 的 `enabled` 必须为 `false`（SelectionManager 不监听 pointer，CL-1 保证"空白处拖动无操作"由 FacePicker 的 pointer 事件独占实现）
2. **4 个面 mesh 的 OBB 数据源**唯一来自 `sceneStore.pendingFaceOBB`（= 进入瞬间的 `pendingSelection` 快照，避免 EV-012 多通路问题）
3. **BoundsHighlightRenderer 继续显示 OBB 线框**（facePicking 期间保持拖框完成态样式：`unlabeled` 黄色）—— 不换颜色（P2，Q5 沿用）
4. **FacePicker 的高亮面材质**必须与 BoundsHighlightRenderer 字段对齐（EV-009/10/13）

### 3.2 数据结构设计

#### 3.2.1 `ToolType` 扩展（`types/editor.ts`）

```typescript
export type ToolType =
  | 'select' | 'move' | 'rotate' | 'scale' | 'region-select'
  | 'face-pick'   // ★新增：prop 正面指定中间态
```

**约束**: `face-pick` 不在 `TRANSFORM_TOOLS` 集合内 → 轴锁快捷键 X/Y/Z 天然静默（无需改 `useTransformShortcuts`）。

#### 3.2.2 `useSceneStore` 新增 state/actions

```typescript
// state
const pendingFaceOBB = ref<SelectionAABB | null>(null)     // 进入 facePicking 瞬间的 OBB 快照
const pendingFaceIndex = ref<0 | 1 | 2 | 3 | null>(null)  // 当前选定面

// actions
function enterFacePicking(defaultFaceIndex: 0|1|2|3): void
function setPendingFaceIndex(idx: 0|1|2|3): void
function confirmPropFace(): void   // 计算最终 rotation.y → commitPendingAsProp → 清理
function cancelFacePicking(): void  // ESC: 丢弃 pendingSelection，保留 pendingCreateKind
function clearFacePicking(): void   // 通用清理（切工具/卸载/再次点入口/commit 完成）
```

**关键设计**:
- `pendingFaceOBB` 是 `pendingSelection` **进入瞬间的快照**（不是响应式别名）—— 即使 `pendingSelection` 后续被清也不影响正在渲染的面 mesh（EV-012 对称遗漏防御）
- `confirmPropFace` 在 store 内部完成**完整事务**（算角度 → commit → 清理），外部不需要知道公式

#### 3.2.3 `commitPendingAsProp` 签名扩展

**不改签名**（保持 floor/prop 对称）。改内部实现：如果 `pendingFaceIndex` 非空，用 `faceIndex * 90` 叠加；否则走旧路径（直接 `obbDeg`）。这样 `commitPendingAsProp` 仍可被既有调用方无差别使用。

```typescript
function commitPendingAsProp(): void {
  if (!pendingSelection.value) return
  const aabb = pendingSelection.value
  const obbDeg = (aabb.rotationY ?? 0) * (180 / Math.PI)
  const faceIdx = pendingFaceIndex.value ?? 0  // null 时走旧公式（等价 face 0）
  const finalRotY = normalizeRotationY(obbDeg + faceIdx * 90)
  // ...其他不变，用 finalRotY 写入 rotation.y
}
```

### 3.3 faceIndex 对照表（CL-3 固化）

> OBB 本地坐标系约定：原点 = OBB 中心；+X 向右；+Y 向上（世界 Y）；+Z 向前（"正面"默认方向）。
> 4 面均为**竖直面**（法线在 XZ 平面内）。面尺寸由 `SelectionAABB` 推导：
> - `halfW = (maxX − minX) / 2`
> - `halfD = (maxZ − minZ) / 2`
> - `yBase = minY ?? 0.02`, `yTop = maxY ?? yBase + 1`（与 BoundsHighlightRenderer 同源，EV-012）
> - `faceHeight = yTop − yBase`

| faceIndex | 本地法线 (Vec3) | 面中心 offset (local) | 面半尺寸 (width × height) | Quaternion (from +Z plane) | faceDeg 贡献 |
|-----------|-------------|----------------------|--------------------------|---------------------------|--------------|
| **0** (+Z / 前) | `( 0, 0, +1)` | `( 0, (yTop+yBase)/2,  +halfD )` | `halfW × faceHeight/2` | `identity` (PlaneGeometry 默认法线 = +Z) | 0° |
| **1** (+X / 右) | `(+1, 0,  0)` | `( +halfW, (yTop+yBase)/2,  0 )` | `halfD × faceHeight/2` | `rotateY(-90°)` (即 `quat(Y, -π/2)`) | 90° |
| **2** (−Z / 后) | `( 0, 0, −1)` | `( 0, (yTop+yBase)/2,  −halfD )` | `halfW × faceHeight/2` | `rotateY(180°)` | 180° |
| **3** (−X / 左) | `(−1, 0,  0)` | `( −halfW, (yTop+yBase)/2,  0 )` | `halfD × faceHeight/2` | `rotateY(+90°)` | 270° |

> **Quaternion 推导**: Three.js `PlaneGeometry` 默认法线是 `+Z`。
> - 面 0：法线就是 +Z，无旋转
> - 面 1：法线要指向 +X，从 +Z 绕 Y 轴 **顺时针（-90°）** 旋转到 +X → `quat(Y, -π/2)`
> - 面 2：法线指向 -Z，绕 Y 轴 180° → `quat(Y, π)`
> - 面 3：法线指向 -X，绕 Y 轴 **逆时针（+90°）** → `quat(Y, +π/2)`

**整体 face mesh Group 再叠加 OBB rotation**:
- 最外层 `THREE.Group`：`position = (centerX, 0, centerZ)`，`rotation.y = obb.rotationY`（弧度）
- 4 个 face mesh 放进 Group 内部（local coords），各自用上表的 position / quaternion

这样**点击 raycast 命中面时，该面在局部系里的 `faceIndex` 对应表格第一列**，与 `computeDefaultFaceIndex` 的本地系语义一致（EV-012 同源数据契约）。

### 3.4 核心逻辑

#### 3.4.1 默认面计算 `computeDefaultFaceIndex(camera, obb)`

```typescript
function computeDefaultFaceIndex(
  camera: THREE.PerspectiveCamera,
  obb: SelectionAABB,
): 0 | 1 | 2 | 3 {
  // 1. 相机视线方向（世界系）
  const camDir = new THREE.Vector3()
  camera.getWorldDirection(camDir)       // 已归一化

  // 2. 物体正面法线 ≈ 与相机视线反向；投影到 XZ 平面
  const frontWorld = new THREE.Vector3(-camDir.x, 0, -camDir.z).normalize()

  // 3. 反旋转 OBB.rotationY 转入本地系
  const cosA = Math.cos(-obb.rotationY ?? 0)   // 注意负号
  const sinA = Math.sin(-obb.rotationY ?? 0)
  const localX = frontWorld.x * cosA - frontWorld.z * sinA
  const localZ = frontWorld.x * sinA + frontWorld.z * cosA

  // 4. 与 4 候选法线 (+Z,+X,-Z,-X) 点积取最大
  //    简化: 在本地系直接看 |localX| vs |localZ|
  if (Math.abs(localZ) >= Math.abs(localX)) {
    return localZ >= 0 ? 0 : 2   // +Z / -Z
  } else {
    return localX >= 0 ? 1 : 3   // +X / -X
  }
}
```

**退化处理**: camera 完全正俯视（`camDir ≈ (0,-1,0)`）时 `frontWorld` 接近 0 向量，`|localX| ≈ |localZ| ≈ 0`；此时两个分支都可能命中，返回 `0`（+Z）作为确定性 fallback — 已在 PRD §6.2 接受（极端视角降级）。

#### 3.4.2 `rotation.y` 最终值

```
obbDeg  = obb.rotationY * (180 / π)      // [弧度 → 度]
faceDeg = faceIndex * 90                  // 见 §3.3 对照表
finalRotationY = ((obbDeg + faceDeg) % 360 + 360) % 360
```

**6 个验收用例**（PRD §3.5 已列）→ 全部通过上式。

### 3.5 `FacePicker` class 设计

文件：`packages/scene-operator-template/h5/src/pages/splat-studio/composables/useSelection/face-picker.ts`（放 useSelection 模块内，与 SelectionManager 同级）

```typescript
export interface FacePickerOptions {
  camera: THREE.PerspectiveCamera
  scene: THREE.Scene
  domElement: HTMLElement
  onFaceChange: (idx: 0|1|2|3) => void     // raycast 命中切换面
  onConfirm: () => void                    // Enter / 双击 / 右键
  onCancel: () => void                     // ESC
}

export class FacePicker {
  // --- 生命周期 ---
  constructor(options)
  show(obb: SelectionAABB, initialFaceIndex: 0|1|2|3): void  // 创建 4 面 + 高亮初始面
  setFaceIndex(idx: 0|1|2|3): void                            // 仅更新高亮，不重建 mesh
  hide(): void                                                 // 移除 4 面 + dispose，解绑事件
  dispose(): void                                              // hide 的别名

  // --- 内部 ---
  private group: THREE.Group | null
  private faceMeshes: [Mesh, Mesh, Mesh, Mesh] | null  // 按 faceIndex 索引
  private raycaster: THREE.Raycaster
  private boundOnPointerDown / onDblClick / onContextMenu / onKeyDown
}
```

**事件绑定策略**:
- `pointerdown` / `dblclick` / `contextmenu`：绑在 `domElement`（仅 viewport 区域生效）
- `keydown`：绑在 `window`（Enter/Escape 全局可达；但 FacePicker 仅在工具 = 'face-pick' 时才挂载实例 → 自动生命周期守卫）

**raycast 规则**:
- 左键 `pointerdown` 命中任一 face mesh → `onFaceChange(idx)`，无命中 → 静默（CL-1）
- 左键 **拖拽**：只在 `pointerdown` 时 raycast；`pointermove`/`pointerup` 不处理 → "拖动空白"天然无效果（符合 CL-1 验收：拖动 100px 释放默认面不变）
- 双击、右键：**不做 raycast**，直接 `onConfirm()`（PRD §3.4 双击/右键一律 confirm）

**materials（对齐 BoundsHighlightRenderer）**:
```typescript
// 非高亮面：完全透明（hit-test only，不可见）
const idleMat = new THREE.MeshBasicMaterial({
  color: 0x000000, transparent: true, opacity: 0,
  depthTest: true, depthWrite: false,
  side: THREE.DoubleSide,  // OBB 内外都能 raycast
})

// 高亮面：半透明绿色
const activeMat = new THREE.MeshBasicMaterial({
  color: 0x4ade80, transparent: true, opacity: 0.25,
  depthTest: true, depthWrite: false,      // 遵守深度遮挡，跟 splat / 地面 fight（EV-010/13 字段对齐）
  side: THREE.DoubleSide,
})
```

**EV-010 规避**：不用 `colorWrite:false`，不挂 `onBeforeRender clearDepth`，不设 `renderOrder` 上拉；纯透明材质解决。

**EV-014 规避**：每个 face mesh 实际大小 = OBB 真实面大小，raycast 必定命中（no dead zone）。

#### 3.5.1 `useFacePicker` composable

```typescript
export function useFacePicker(options: {
  sdk: ShallowRef<ViewerSDK | null>
  enabled: Ref<boolean>      // editorStore.activeTool === 'face-pick'
  obb: Ref<SelectionAABB | null>
  faceIndex: Ref<0|1|2|3 | null>
  onFaceChange: (idx) => void
  onConfirm: () => void
  onCancel: () => void
}): { isReady }
```

职责：
- `watch(enabled)`：`true` 时 `trySetup + show`；`false` 时 `hide`
- `watch(faceIndex)`：增量 `setFaceIndex`（不重建）
- `watch(obb)`：obb 引用变化时重建（理论上 facePicking 期间不会变，但防御）
- `onBeforeUnmount`：`dispose`

### 3.6 Viewport 集成改造

**File**: `components/viewport/Viewport.vue`

#### 3.6.1 改造 `watch(pendingSelection)` 的 prop 分支（line 287-290）

```typescript
// 原代码
} else if (kind === 'prop') {
  sceneStore.commitPendingAsProp()
  sceneStore.clearPendingCreateKind()
  editorStore.setTool('move')
}

// 改造为
} else if (kind === 'prop') {
  const defaultIdx = computeDefaultFaceIndex(sdk.getCamera()!, val)
  sceneStore.enterFacePicking(defaultIdx)   // 内部：快照 OBB、写 faceIndex、setTool('face-pick')
}
```

#### 3.6.2 挂载 `useFacePicker`

```typescript
const facePicker = useFacePicker({
  sdk: sdkRef,
  enabled: computed(() => editorStore.activeTool === 'face-pick'),
  obb: computed(() => sceneStore.pendingFaceOBB),
  faceIndex: computed(() => sceneStore.pendingFaceIndex),
  onFaceChange: (idx) => sceneStore.setPendingFaceIndex(idx),
  onConfirm: () => sceneStore.confirmPropFace(),
  onCancel: () => sceneStore.cancelFacePicking(),
})
```

#### 3.6.3 useSelection 禁用策略

当前 `useSelection` 的 `enabled` 绑定到 `isRegionSelectActive`（line 67）。face-pick 下该值为 false → SelectionManager 自动不监听 pointer，符合 CL-1 的"空白拖动无操作"约束。**无需额外改动**。

#### 3.6.4 BoundsHighlightRenderer 联动

face-pick 期间 OBB 线框保持显示：在 `enterFacePicking` 后调用 `syncSelectedConfigHighlight`（或直接 `selection.highlightAABB(obb, 'unlabeled')`）。commit / cancel 时由 `setTool('move'/'region-select')` 的既有同步逻辑清理。

### 3.7 ESC / 切工具语义协调

#### 3.7.1 ESC 分层（修改 `SplatStudio.handleGlobalKeyDown`）

原有 region-select 双档保持不变。在 ESC 入口新增 **face-pick 分支（放最前）**：

```typescript
if (e.code === 'Escape') {
  // ...Dialog 前置拦截（保持原样）

  // ★新增：face-pick 工具下，ESC → cancelFacePicking
  if (editorStore.activeTool === 'face-pick') {
    e.preventDefault()
    sceneStore.cancelFacePicking()   // 内部：丢 pendingFaceOBB/Index、丢 pendingSelection
                                     //       setTool('region-select')，保留 pendingCreateKind
    return
  }

  // 既有 region-select 双档（保持）
  if (editorStore.activeTool === 'region-select') { ... }
}
```

#### 3.7.2 切工具清理（CL-4）

`useFacePicker.watch(enabled)` 在 `false` 时自动 `hide + dispose`。
切工具路径还要清 store 状态：在 `useEditorStore.setTool()` 里**不能**硬编码 face-pick 清理（setTool 不应该知道 face-picking），改由 **`sceneStore` 内部 watch** 实现 — 不合适（store 不含 watch）。**采用方案**：在 `Viewport.vue` 的 `watch(editorStore.activeTool)` 中增加清理逻辑：

```typescript
watch(() => editorStore.activeTool, (next, prev) => {
  // 原逻辑：syncSelectedConfigHighlight / transformProxy.syncSelectedProxy
  ...
  // ★新增：离开 face-pick 工具且非 confirm 路径 → 完全放弃（CL-4）
  if (prev === 'face-pick' && next !== 'face-pick'
      && next !== 'move') {       // move 是 confirm 的自然落点，豁免
    // 用户点了别的工具 = 改变主意
    sceneStore.clearFacePicking()
    sceneStore.clearPendingCreateKind()
    sceneStore.discardPendingSelection()
  }
})
```

**边界说明**：
- `face-pick → move`（confirm 路径）: store.confirmPropFace 内部已完成全部清理，不二次清
- `face-pick → region-select`（ESC 路径）: cancelFacePicking 内部已清，watch 此处 next='region-select' 不在豁免列表但状态已干净，再调一次 clearFacePicking 幂等（防御性）
- `face-pick → select / rotate / scale`（用户切其它工具）: CL-4 完全放弃

### 3.8 影响范围确认（对照 PRD §7.1）

| 文件 | 改动 | 具体内容 |
|------|------|---------|
| `types/editor.ts` | 修改 | `ToolType` 加 `'face-pick'` |
| `stores/scene.ts` | 修改 | 新增 state `pendingFaceOBB` / `pendingFaceIndex`；新增 actions `enterFacePicking` / `setPendingFaceIndex` / `confirmPropFace` / `cancelFacePicking` / `clearFacePicking`；改 `commitPendingAsProp` 公式 |
| `stores/editor.ts` | **不改** | `setTool` 已自动清 axisLock，face-pick 工具天然适配 |
| `components/viewport/Viewport.vue` | 修改 | watch(pendingSelection) prop 分支 / 新增 `useFacePicker` 挂载 / watch(activeTool) 增 CL-4 清理 |
| `components/viewport/SplatStudio.vue` | 修改 | `handleGlobalKeyDown` Esc 入口新增 face-pick 分支 |
| `composables/useSelection/face-picker.ts` | **新增** | FacePicker class |
| `composables/useSelection/useFacePicker.ts` | **新增** | composable 包装 |
| `composables/useSelection/index.ts` | 修改 | 导出新符号 |
| `utils/facePickingMath.ts` | **新增** | `computeDefaultFaceIndex` / `computeFinalRotationY` 纯函数（便于单测） |

**不涉及**: viewer-sdk、scene-config schema、后端、路由、其他页面

---

## 4. 影响评估

- **破坏性**: 无（ToolType 扩展向后兼容；`commitPendingAsProp` 在 `pendingFaceIndex=null` 时行为与旧版等价 — 允许其它调用方在不走 facePicking 的路径下继续工作）
- **性能**: 4 个 PlaneGeometry + raycast，每帧开销 < 0.1ms；切换 faceIndex 走材质替换（不重建 geometry）
- **UX 回归**: region-select 双档 ESC / floor 流程 / Inspector rotation.y 手动输入 — 均不变
- **前置依赖**: 20260427-创建驱动标注（创建意图链路）已完成

---

## 5. 技术决策记录（ADR）

### ADR-001: FacePicker 独立于 BoundsHighlightRenderer

**决策**: FacePicker 内部**自建** 4 面 Group + 高亮 mesh，不复用 BoundsHighlightRenderer。

**理由**:
- BoundsHighlightRenderer 职责是"画线框"；加入 4 面会破坏 LineSegments2 单 drawcall 设计
- FacePicker 生命周期独立（仅 face-pick 工具期），不应绑定线框渲染器
- 数据源仍然统一（都从 `pendingFaceOBB` 取同一份 AABB），EV-012 原则通过 store 层保证，不是物理绑定保证

**替代**: 扩展 BoundsHighlightRenderer 新增 `showFrontFace()` 方法 — 被否决（职责混合、live 更新两阶段策略会复杂化）

### ADR-002: `pendingFaceOBB` 作为 OBB 快照（不是响应式别名）

**决策**: `enterFacePicking` 调用时用结构化拷贝把 `pendingSelection` 的值快照进 `pendingFaceOBB`。

**理由**:
- EV-012 对称遗漏教训：多通路 OBB 数据必须确定性，`pendingSelection` 可能被其它路径（cancelSelectionTick）清空，若面 mesh 绑 pendingSelection 会瞬间失显
- 进入 facePicking 后 OBB 本身不应该变（CL-2 锁定），快照语义更清晰

### ADR-003: 默认面"进入瞬间锁定"（CL-2）

**决策**: `defaultFaceIndex` 在 `Viewport.watch(pendingSelection)` 的 prop 分支中**同步**计算一次写入 store，后续 camera 变化不重算。

**理由**: CL-2 用户明确选择。实现上避免挂 `sdk.animate` 回调，节省每帧开销。

### ADR-004: face-pick 工具下 useSelection 自动禁用（CL-1 实现支撑）

**决策**: `useSelection.enabled` 绑定 `isRegionSelectActive`，而不是扩展为 `['region-select', 'face-pick']`。

**理由**:
- face-pick 工具期间用户不应该能画新 OBB（CL-1）
- SelectionManager 禁用后 pointer 事件不会进入它的路径，天然让 FacePicker 的 raycast 独占
- 零改动 useSelection API

### ADR-005: `commitPendingAsProp` 签名不变

**决策**: 不给 `commitPendingAsProp` 加 `faceIndex` 参数，改读 `pendingFaceIndex` state。

**理由**:
- 保持 floor/prop 对称（commitPendingAsFloor 也无参数）
- `pendingFaceIndex=null` 时天然回退到旧行为（face 0 = 等价于直接用 obbDeg），对既有调用方无破坏
- 单一事实源：faceIndex 从 state 取，不经由函数参数"偷运"

---

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| **RISK-DA001** | integration | medium | possible | 4 面 PlaneGeometry 的 material 字段若与 BoundsHighlightRenderer 不一致，可能复现 EV-009/10/13（紫屏/黑块/深度清除） | mitigate | §3.5 明确 `transparent:true + depthTest:true + depthWrite:false + 不挂 onBeforeRender`；IMPL 自检 diff | open |
| **RISK-DA002** | technical | medium | possible | `computeDefaultFaceIndex` 在相机正俯视（camDir ≈ -Y）时 frontWorld 近 0，localX/localZ 都接近 0，可能不稳定 | mitigate | 代码显式 fallback 返回 face 0；PRD §6.2 已接受该极端视角的降级 | mitigated |
| **RISK-DA003** | integration | low | possible | `watch(activeTool)` 中清理 face-pick 的副作用可能与 transformProxy.syncSelectedProxy 的副作用时序冲突 | mitigate | 清理顺序：先 store clearFacePicking → 再 discardPendingSelection → 最后 clearPendingCreateKind；transformProxy 不依赖这些字段 | open |
| **RISK-DA004** | design | low | unlikely | PRD §6.2 提到"正俯视下 4 面重合难点击"，本期不实现 Tab/数字键切换 | accept | 已接受：用户可先旋转到斜视角再点；PRD §6.2 明确本期范围外 | accepted |
| **RISK-DA005** | requirement | low | unlikely | P2 项 Q5（OBB 线框颜色）IMPL 阶段未决，若选错颜色影响 UX 一致性 | accept | CLARIFY 建议"沿用拖框完成态样式（黄色）"；IMPL 自检环节可微调 | accepted |
| **RISK-DA006** | integration | medium | unlikely | FacePicker 的 keydown 监听（全局 window）可能与 `useTransformShortcuts` 的 Enter 冲突 —— 实际 useTransformShortcuts 不监听 Enter，但若未来扩展会冲突 | mitigate | FacePicker 的 onKeyDown 命中 Enter/Escape 时立即 `stopPropagation + preventDefault`，显式抢占；生命周期与 face-pick 工具严格对齐 | open |
| **RISK-DA007** | technical | low | unlikely | Raycaster 对 `DoubleSide` 材质 + `transparent:true opacity:0` 的 mesh 是否能命中？ | mitigate | Three.js 文档确认 raycast 只看几何/matrix，不看材质可见性；已验证实际 API 行为一致；IMPL 阶段 SelfCheck 用最小测试验证 | open |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |   -    |    -     |    -
medium  |   -    |  🟡3     |   🟡1
low     |   -    |  🟢1     |   🟢2

🟡 = DA001 / DA002 / DA003 / DA006（建议处理 + 监控）
🟢 = DA004 / DA005 / DA007（记录即可）
```

### 6.3 需要用户决策的风险

**无**。所有 high 风险已在 CLARIFY 阶段消化（CL-1/2/3/4）；剩余 medium/low 风险均有明确应对措施，不需用户选择。

### 6.4 已缓解的风险（沿用历史经验）

- **EV-012 数据契约一致性** → ADR-002 快照模式 + §3.3 同源对照表
- **EV-009/10/13 材质字段对齐** → §3.5 明确材质参数 + RISK-DA001 自检
- **EV-014 死按钮反模式** → 4 面真实大小 + 高亮反馈 + FacePicker 确保 raycast 命中
- **EV-006 键盘 e.code** → FacePicker 使用 `e.code === 'Enter' / 'Escape'`
- **LL-004 Pinia setup-store 合并实现** → 所有新 state/actions 一次性加入 return 对象

---

## 7. 经验记忆参考

### 7.1 命中记忆（Score ≥ 3）

| 记忆 ID | 类型 | 应用点 |
|---------|------|--------|
| EV-012 | evolve | ADR-002 快照 / 同源 OBB 数据契约 |
| EV-009 / EV-010 / EV-013 | evolve | FacePicker 材质字段对齐 |
| EV-014 | evolve | 4 面真实可点击 + 高亮反馈 |
| EV-006 | evolve | keydown 用 `e.code` |
| LL-004 | long-term | Pinia setup-store 一次性 return |
| LL-005 | long-term | Vue3 watch + nextTick 时序（如需要） |
| INIT-005 | long-term | H5 Vue3+Pinia+Vite 约定 |

### 7.2 归档经验（最近 3 个）

- `20260422-splat-studio-scene-config-editor`: prop 数据契约、rotation.y 归一化、导出流程
- `20260422-splat-studio-meta加载`: Viewport 双引擎切换 / watch / sdk 生命周期
- `20260422-creative-camera-scene-loading`: FlyCamera / 相机控制器协同

### 7.3 关联活跃需求

- `20260427-创建驱动标注`: pendingCreateKind / commitPendingAsProp / watch(pendingSelection) 基础设施

---

## 8. 开放问题（留 IMPL / DESIGN_TASK_SPLIT）

- [ ] 是否在 ViewportOverlay 叠加提示文字（"点击物体某一面，按 Enter 确认"）— P2，IMPL 按视觉效果决定
- [ ] 高亮色 `#4ade80 / opacity 0.25` 是否与现有 prop 绿线框（`#00cc66`）视觉冲突 — IMPL 阶段对照视觉效果微调
