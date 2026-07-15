<!--
  ViewportToolbar.vue — splat-studio Viewport 底部浮动工具栏

  三模式切换（移动 / 旋转 / 缩放）+ 坐标系切换（世界 / 本地），
  Blender/Figma 风格浮动 icon button group，位于 Viewport 底部中央。

  @changelog
  | 版本   | 变更说明                                                                                         | 关联                                                                                       |
  | v1.0.0 | 骨架创建：空 template + 挂载点 + props/refs 占位（不含交互与视觉实现）                            | REQ: 20260506-三模式变换 TECH: 05_design_tech.md §3.5.1 (A05 骨架)                         |
  | v1.1.0 | B09 / B10：填充三模式按钮组 + 坐标系 toggle + 可见性控制（activeTool ∈ {select,move,rotate,scale} && selectedConfigKey !== null；region-select 下隐藏） | REQ: 20260506-三模式变换 TECH: 05_design_tech.md §3.5.1 ADR-001（方案 A） |
  | v1.2.0 | 业务约束视觉反馈（EV-014 死按钮反模式）：rotate / scale 模式下坐标系按钮 disabled（opacity-40 + cursor-not-allowed + 拒绝点击）+ tooltip 说明原因。配对 store 层（editor.ts v1.1.0）toggleTransformSpace 守卫 | REQ: 20260506-三模式变换（死按钮清理）
  | v1.2.1 | UX 改进：静默 → 告知。取消 :disabled（仍保留 opacity-40 + cursor-not-allowed 视觉），允许用户点击；点击时：若 rotate/scale → toast.warning 差异化告知原因（2s 去重），否则正常切换坐标系。与 useTransformShortcuts v1.2.1 对齐 | REQ: 20260506-三模式变换（死按钮 UX 改进）
  | v1.3.0 | 位置调整：顶部居中 → 底部居中（top-3 → bottom-3）。原因：顶部居中与 AxisLockToast（ViewportOverlay 挂载的瞬时轴锁反馈）在同一区域，两者视觉会打架；底部中央是 Blender/Figma/Unity 等工具主流位置（"操作面板靠近手"），且不会遮挡选中对象的轴锁提示（锁定时视线在对象中央偏上） | REQ: 20260506-三模式变换（UI 位置优化） |
  | v1.3.1 | Bug 修复 + UX 增强：激活态改用 `bg-accent`。原 `bg-primary` 是空 class（tailwind.config.js 里只定义了 `accent`，没有 `primary`），Tailwind 静默输出空样式 → 激活按钮实际只有 text-white 白字叠透明底，跟非激活区别微弱。改为与 IconButton / MenuBar / HierarchyPanel 等项目其他位置一致的 `bg-accent text-white`（#4184d2 蓝底白字）+ 微光 shadow（与 IconButton 同款），激活态明显可辨 | REQ: 20260506-三模式变换（激活视觉修复）<br/>EVOLVE: bg-primary 失效 → 遵循主题 token，不凭印象用 Tailwind 默认色名 |
  | v1.4.0 | Tooltip 视觉统一：原生 :title（~1s 延迟 + 系统样式）替换为自定义气泡（深底白字 + 小三角 + 150ms 淡入），样式复制自 IconButton.vue 的 .icon-btn-tooltip（项目未抽 Tooltip 组件，本组件因 36×36 尺寸 + dimmed 可点击语义无法直接使用 IconButton，短期重复 ~30 行 CSS）。坐标系按钮在 rotate/scale 下文案较长（~40 字），叠加 .tool-btn-tooltip--wrap 修饰类允许换行（max-width 240px），保留 EV-014"告知而非静默"的完整说明。视觉与 IconButton 完全一致，与 MenuBar/HierarchyPanel 的 :title 原生样式仍有差异（PRD 范围外，后续另开） | REQ: 20260506-三模式变换（tooltip 视觉统一） |
  | v1.4.1 | Hotfix：坐标系按钮 tooltip 换行条件修正。v1.4.0 无条件叠加 .tool-btn-tooltip--wrap，导致 move 模式下短文案（"坐标系：本地 (\`)" ~8 字）也被 max-width:240px 压成窄柱子逐字换行。改为按 spaceDimmed 条件挂：仅 rotate/scale 的长文案 wrap，正常 move 模式沿用 nowrap | REQ: 20260506-三模式变换（tooltip 样式修正）<br/>EVOLVE: 样式修饰类要按内容实际长度条件挂，不能"一刀切" |
  | v1.5.0 | 新增撤销/重做按钮组（最左侧，与三模式/坐标系并列）：图标 Undo2/Redo2，disabled 态由 historyStore.canUndo/canRedo 驱动，tooltip 静态显示"撤销 (Ctrl+Z)"/"重做 (Ctrl+Y)"；外层可见性从 visible 拆出 toolbarVisible（场景已加载即显示），三模式组+坐标系组保留原 visible 守卫。原因：撤销/重做语义不依赖选中对象，"删完对象想 undo 找不到按钮"是反模式（EV-014 类） | REQ: 20260512-splat-studio-undo-redo TECH: 编辑器撤销重做方案 §4 |
  | v1.5.1 | 撤销/重做按钮外包 `<div data-tour="undo-redo-controls">` 供 Phase F（高效编辑）引导锚定 | REQ: 编辑快捷键引导 |
  | v1.6.0 | 新增"已标实体边框"可见性切换按钮（Eye/EyeOff 图标，右侧独立段）：绑定 editorStore.persistentHighlightEnabled / togglePersistentHighlight；tooltip 按 enabled 态差异化文案；场景已加载即常驻，不随选中态变化 | REQ: 大场景标注辅助 |
  /@changelog

  DESIGN_GATE 裁决（RISK-DA001）：采纳方案 A（新建浮动工具栏，而非挂 StatusBar/HierarchyPanel）。

  视觉规范（LL-007 主役原则，§3.5.1；v1.3.1 激活态对齐项目 tokens）：
    - 非激活：bg-transparent + text-gray-400 (ghost)
    - 激活：bg-accent text-white + 微光 shadow（项目强调色 #4184d2，与 IconButton/MenuBar 一致）
    - hover：bg-gray-700/50
    - 按钮尺寸 36×36px，间距 2px，圆角 6px
    - 容器：bg-black/70 backdrop-blur-sm + 圆角 8px + 4px padding
    - 分隔线：w-px h-6 bg-gray-600 分隔三模式组与坐标系组

  可见性（§3.5.1，v2.2.0 全部常驻）：
    - 三模式按钮：场景已加载即常驻，所有工具态可见
      · select 态：三按钮无高亮（默认态，无 Gizmo），可点击进入变换
      · move/rotate/scale：对应按钮高亮，可点击切换
      · region-select / face-pick：三按钮 dimmed，点击 toast 提示"请先完成或取消创建流程"
    - 坐标系按钮（v2.2.0）：与三模式同生命周期常驻，dimmed 分两层语义：
      · 结构性 dimmed（A）：无选中 / select / region-select / face-pick
        点击 toast 提示具体原因（按场景差异化文案）
      · 业务约束 dimmed（B，已有）：rotate（仅 Y 轴）/ scale（强制 local）
        点击 toast 提示业务原因
    - 撤销/重做：场景已加载即显示（v1.5.0）

  交互契约（EV-014 死按钮反模式规避）：
    - 点击模式按钮 → editorStore.setTool(mode)
      · setTool 内部（editor store B01）自动 clearAxisLock；避免"按 G X 后点 R 按钮还卡 X 锁"
    - 点击坐标系 toggle → editorStore.toggleTransformSpace()
      · 与 Backquote 快捷键等价入口，持久化到 localStorage
    - 均通过 editorStore 单一事实源；useTransformProxy 已 watch 相应字段（B05），
      TransformControls.mode / space / showX/Y/Z 自动同步，无需在此组件做额外桥接。

  @author v_djlzhou
-->
<script setup lang="ts">
import { computed } from 'vue'
import { Move3D, RotateCw, Maximize2, Globe, Box, Undo2, Redo2, Eye, EyeOff } from 'lucide-vue-next'
import { useEditorStore } from '../../stores/editor'
import { useSceneStore } from '../../stores/scene'
import { useHistoryStore } from '../../stores/history'
import { toast } from '../../composables/useToast'
import type { ToolType } from '../../types/editor'

defineOptions({ name: 'ViewportToolbar' })

const editorStore = useEditorStore()
const sceneStore = useSceneStore()
const historyStore = useHistoryStore()

/**
 * 三模式按钮组可见性（v2.1.0 真正常驻）：
 *   - 三模式按钮在所有工具态下常驻可见，不再要求 selectedConfigKey
 *   - 在 region-select / face-pick 创建流程下视觉灰化（dimmed）+ 禁用点击，
 *     保持视觉锚点不消失，避免按钮闪烁（v2.0.0 漏处理 region-select 态）
 *
 * 坐标系按钮额外要求有选中对象（无选中时切坐标系无意义），
 * 且仅在变换工具态（move/rotate/scale）下显示——select 态下也不显示坐标系按钮。
 */
const TRANSIENT_TOOLS: ReadonlySet<ToolType> = new Set<ToolType>(['region-select', 'face-pick'])

// 三模式按钮：始终显示，但 region-select/face-pick 下 dimmed
const modeButtonsDimmed = computed(() => TRANSIENT_TOOLS.has(editorStore.activeTool))

/**
 * 坐标系按钮（v2.2.0 真正常驻）：始终显示，dimmed 条件分两层语义：
 *
 *   A. 结构性 dimmed（业务无目标）：以下场景下按钮没有作用对象
 *      · 无选中对象（selectedConfigKey === null）
 *      · select 态（无 Gizmo，切坐标系无视觉效果）
 *      · region-select / face-pick（创建流程独占，按钮被三按钮 dimmed 一并连带）
 *
 *   B. 业务约束 dimmed（已有 v1.2.x 实现）：rotate/scale 模式下切换视觉等价
 *      · rotate：prop 业务锁 rotation.x=z=0 → local Y ≡ world Y
 *      · scale：three r169 强制 local
 *      此场景按钮可点击但 toast 提示原因（EV-014 告知而非静默）
 *
 * dimmed = A || B，统一灰化样式；点击行为按 onSpaceToggle 内部分支处理。
 */
const spaceButtonStructurallyDimmed = computed(
  () =>
    sceneStore.selectedConfigKey === null ||
    editorStore.activeTool === 'select' ||
    TRANSIENT_TOOLS.has(editorStore.activeTool),
)

/**
 * v1.5.0: 整个工具栏的可见性（与原 visible 解耦）。
 * 只要场景已加载，外壳就显示；内部三段按各自语义独立 v-if。
 * 撤销重做不依赖选中对象——"删完对象想 undo 找不到按钮"是反模式。
 */
const toolbarVisible = computed(() => sceneStore.sdkSceneUrl !== null)

/* ============================================================
 * v1.5.0 撤销 / 重做按钮
 * ============================================================ */
const undoTooltip = '撤销 (Ctrl+Z)'
const redoTooltip = '重做 (Ctrl+Y)'

function onUndoClick(): void {
  if (!historyStore.canUndo) return
  historyStore.undo()
}

function onRedoClick(): void {
  if (!historyStore.canRedo) return
  historyStore.redo()
}

/**
 * 三模式按钮配置（图标 + tooltip + store 工具值）。
 *
 * 图标选型（复用项目已装 lucide-vue-next，与 StatusBar v2.1.0 同源）：
 *   - Move3D：带箭头的移动，直观表示 translate
 *   - RotateCw：顺时针旋转弧线
 *   - Maximize2：外扩方形，表示缩放
 *
 * tooltip 文案匹配 PRD §2.3 验收："悬停 500ms 显示中英文 + 快捷键"
 * v1.4.0 起使用自定义气泡（.tool-btn-tooltip，见 <style>），150ms 淡入，
 * 样式与 IconButton 统一，替代原生 :title（~1s 延迟 + 系统样式）。
 */
const modeButtons: ReadonlyArray<{ tool: ToolType; icon: typeof Move3D; label: string; shortcut: string }> = [
  { tool: 'move', icon: Move3D, label: '移动', shortcut: 'G' },
  { tool: 'rotate', icon: RotateCw, label: '旋转', shortcut: 'R' },
  { tool: 'scale', icon: Maximize2, label: '缩放', shortcut: 'T' },
]

function onModeClick(tool: ToolType): void {
  // v2.1.0：region-select / face-pick 态下 dimmed，告知用户原因而非静默切走（EV-014）
  if (modeButtonsDimmed.value) {
    warnModeDimmed()
    return
  }
  // 重复点击同一工具：setTool 内部已判定（不改 activeTool 时不清锁，见 editor store v1.0.0 第 77 行）
  editorStore.setTool(tool)
}

const MODE_DIMMED_MSG = '请先完成或取消当前创建流程（ESC 取消）'
let lastModeWarnAt = 0
function warnModeDimmed(): void {
  const now = Date.now()
  if (now - lastModeWarnAt < SPACE_WARN_SUPPRESS_MS) return
  lastModeWarnAt = now
  toast.warning(MODE_DIMMED_MSG)
}

/* ============================================================
 * v1.2.1 业务守卫 toast 去重抑制（与 useTransformShortcuts v1.2.1 策略对齐）
 *
 * 用户可能连点坐标系按钮（hover 提示不一定看到），需避免 ToastHost 堆叠 N 条相同 warning。
 * 2 秒内同一消息只弹一次；不同消息（rotate/scale 文案不同）互不抑制。
 * ============================================================ */
const SPACE_WARN_SUPPRESS_MS = 2000
let lastSpaceWarnAt = 0
let lastSpaceWarnMsg = ''

function onSpaceToggle(): void {
  // v2.2.0：结构性 dimmed（无选中 / select / region-select / face-pick）
  // 此时切坐标系无目标或在创建独占流程中，告知原因不静默切换
  if (spaceButtonStructurallyDimmed.value) {
    warnSpace(structuralDimmedReason.value)
    return
  }
  // rotate：prop 锁 rotation.x=z=0 → local Y ≡ world Y；scale：three r169 强制 local
  // 两种情况切换视觉均无效，点击时提示原因而非静默（EV-014 死按钮反模式修正）
  if (editorStore.activeTool === 'rotate') {
    warnSpace('当前模式仅支持 Y 轴旋转，世界/本地坐标系等价')
    return
  }
  if (editorStore.activeTool === 'scale') {
    warnSpace('缩放强制使用本地坐标系（Three.js 限制）')
    return
  }
  editorStore.toggleTransformSpace()
}

function warnSpace(msg: string): void {
  const now = Date.now()
  if (msg === lastSpaceWarnMsg && now - lastSpaceWarnAt < SPACE_WARN_SUPPRESS_MS) return
  lastSpaceWarnAt = now
  lastSpaceWarnMsg = msg
  toast.warning(msg)
}

/* ============================================================
 * v1.6.0 已标实体边框可见性切换
 * ============================================================ */

function onPersistentHighlightToggle(): void {
  editorStore.togglePersistentHighlight()
}

const persistentHighlightTooltip = computed(() =>
  editorStore.persistentHighlightEnabled ? '隐藏已标实体边框' : '显示已标实体边框',
)

/** 结构性 dimmed 时的提示文案（按场景差异化） */
const structuralDimmedReason = computed(() => {
  if (TRANSIENT_TOOLS.has(editorStore.activeTool)) {
    return '请先完成或取消当前创建流程（ESC 取消）'
  }
  if (sceneStore.selectedConfigKey === null) {
    return '请先选中地面或对象，再切换坐标系'
  }
  // editorStore.activeTool === 'select'
  return '请先按 G/R/T 进入变换模式，再切换坐标系'
})

/* ============================================================
 * v1.2.0 业务约束视觉反馈 → v1.2.1 调整为"可点击但视觉灰化"
 *
 * rotate / scale 模式下坐标系切换视觉无效：
 *   · rotate：prop 业务锁死 rotation.x=z=0 → local Y ≡ world Y
 *   · scale：three r169 TransformControls 源码硬编码 scale 强制 local
 *
 * v1.2.0：按钮 disabled（拒绝点击）
 * v1.2.1：取消 disabled（允许点击并 toast 告知原因），保留 opacity-40 + cursor-not-allowed
 *         视觉线索，让用户看得出"这按钮状态不对"但仍能点击获得反馈。
 * v2.2.0：合并结构性 dimmed（无选中 / select / region-select / face-pick），
 *         统一灰化，分支由 onSpaceToggle 内部处理。
 * ============================================================ */
const spaceDimmed = computed(
  () =>
    spaceButtonStructurallyDimmed.value ||
    editorStore.activeTool === 'rotate' ||
    editorStore.activeTool === 'scale',
)

const spaceTitle = computed(() => {
  const cur = editorStore.transformSpace === 'world' ? '世界' : '本地'
  if (spaceButtonStructurallyDimmed.value) {
    return `坐标系：${cur}（${structuralDimmedReason.value}）`
  }
  if (editorStore.activeTool === 'rotate') {
    return `坐标系：${cur}（当前仅支持 Y 轴旋转，世界/本地等价，点击查看说明）`
  }
  if (editorStore.activeTool === 'scale') {
    return `坐标系：${cur}（缩放强制本地坐标系，Three.js 限制，点击查看说明）`
  }
  return `坐标系：${cur} (\`)`
})
</script>

<template>
  <!--
    v1.5.0：外层可见性改用 toolbarVisible（场景已加载即显示），
    内部三段（撤销重做 / 三模式 / 坐标系）按各自语义独立 v-if。
  -->
  <div
    v-if="toolbarVisible"
    class="viewport-toolbar absolute bottom-3 left-1/2 -translate-x-1/2 z-10
           flex items-center gap-0.5 p-1 rounded-lg
           bg-black/70 backdrop-blur-sm pointer-events-auto"
    role="toolbar"
    aria-label="变换工具栏"
    data-tour="viewport-toolbar"
  >
    <!-- 撤销 / 重做组（v1.5.0，最左；v1.5.1 外包 data-tour 供新手引导锚定） -->
    <div data-tour="undo-redo-controls" class="flex items-center gap-0.5">
      <button
        type="button"
        class="tool-btn relative w-9 h-9 flex items-center justify-center rounded-md transition-colors"
        :class="
          historyStore.canUndo
            ? 'bg-transparent text-gray-300 hover:bg-gray-700/50 hover:text-white'
            : 'bg-transparent text-gray-500 opacity-40 cursor-not-allowed'
        "
        :aria-disabled="!historyStore.canUndo"
        :aria-label="undoTooltip"
        @click="onUndoClick"
      >
        <component :is="Undo2" :size="18" />
        <span class="tool-btn-tooltip tool-btn-tooltip--wrap">{{ undoTooltip }}</span>
      </button>

      <button
        type="button"
        class="tool-btn relative w-9 h-9 flex items-center justify-center rounded-md transition-colors"
        :class="
          historyStore.canRedo
            ? 'bg-transparent text-gray-300 hover:bg-gray-700/50 hover:text-white'
            : 'bg-transparent text-gray-500 opacity-40 cursor-not-allowed'
        "
        :aria-disabled="!historyStore.canRedo"
        :aria-label="redoTooltip"
        @click="onRedoClick"
      >
        <component :is="Redo2" :size="18" />
        <span class="tool-btn-tooltip tool-btn-tooltip--wrap">{{ redoTooltip }}</span>
      </button>
    </div>

    <!-- 分隔线（撤销重做 ↔ 三模式）：三模式常驻，分隔线常显 -->
    <div
      class="w-px h-6 bg-gray-600 mx-1"
      aria-hidden="true"
    />

    <!-- 三模式按钮组（v2.1.0：真正常驻，所有工具态可见） -->
    <button
      v-for="btn in modeButtons"
      :key="btn.tool"
      type="button"
      class="tool-btn relative w-9 h-9 flex items-center justify-center rounded-md transition-colors"
      :class="
        modeButtonsDimmed
          ? 'bg-transparent text-gray-500 opacity-40 cursor-not-allowed hover:bg-gray-700/30'
          : editorStore.activeTool === btn.tool
            ? 'bg-accent text-white shadow-[0_0_8px_rgba(65,132,210,0.35)]'
            : 'bg-transparent text-gray-400 hover:bg-gray-700/50 hover:text-gray-200'
      "
      :aria-pressed="editorStore.activeTool === btn.tool"
      :aria-disabled="modeButtonsDimmed"
      :aria-label="`${btn.label} (${btn.shortcut})`"
      @click="onModeClick(btn.tool)"
    >
      <component :is="btn.icon" :size="18" />
      <span
        class="tool-btn-tooltip"
        :class="{ 'tool-btn-tooltip--wrap': modeButtonsDimmed }"
      >{{ modeButtonsDimmed ? `${btn.label}（${MODE_DIMMED_MSG}）` : `${btn.label} (${btn.shortcut})` }}</span>
    </button>

    <!-- 分隔线（三模式 ↔ 坐标系）：v2.2.0 常驻 -->
    <div
      class="w-px h-6 bg-gray-600 mx-1"
      aria-hidden="true"
    />

    <!-- 坐标系 toggle（v2.2.0：真正常驻，结构性 + 业务约束 dimmed 由 spaceDimmed 统一控制） -->
    <button
      type="button"
      class="tool-btn relative w-9 h-9 flex items-center justify-center rounded-md transition-colors"
      :class="
        spaceDimmed
          ? 'bg-transparent text-gray-500 opacity-40 cursor-not-allowed hover:bg-gray-700/30'
          : 'bg-transparent text-gray-300 hover:bg-gray-700/50 hover:text-white'
      "
      :aria-disabled="spaceDimmed"
      :aria-label="spaceTitle"
      @click="onSpaceToggle"
    >
      <component
        :is="editorStore.transformSpace === 'world' ? Globe : Box"
        :size="18"
      />
      <span
        class="tool-btn-tooltip"
        :class="{ 'tool-btn-tooltip--wrap': spaceDimmed }"
      >{{ spaceTitle }}</span>
    </button>

    <!-- 分隔线（坐标系 ↔ 已标实体边框） -->
    <div
      class="w-px h-6 bg-gray-600 mx-1"
      aria-hidden="true"
    />

    <!-- 已标实体边框可见性切换（v1.6.0） -->
    <button
      type="button"
      class="tool-btn relative w-9 h-9 flex items-center justify-center rounded-md transition-colors"
      :class="
        editorStore.persistentHighlightEnabled
          ? 'bg-transparent text-gray-300 hover:bg-gray-700/50 hover:text-white'
          : 'bg-transparent text-gray-500 opacity-50 hover:bg-gray-700/50 hover:text-gray-300'
      "
      :aria-pressed="editorStore.persistentHighlightEnabled"
      :aria-label="persistentHighlightTooltip"
      @click="onPersistentHighlightToggle"
    >
      <component :is="editorStore.persistentHighlightEnabled ? Eye : EyeOff" :size="18" />
      <span class="tool-btn-tooltip">{{ persistentHighlightTooltip }}</span>
    </button>
  </div>
</template>

<style scoped>
/*
 * bg-accent 映射到 tailwind.config.js 的 accent token → tokens.css 的 --color-accent (#4184d2)。
 * 项目所有激活态（IconButton / MenuBar / HierarchyPanel tab 等）统一使用此色，
 * 主题色变更时只改一处 CSS 变量即可，此处无需硬编码。
 *
 * ⚠️ 历史坑（v1.3.1 修复）：v1.1.0~v1.3.0 错误使用 `bg-primary`，但项目主题只有 `accent`，
 *   没有 `primary`。Tailwind 对未定义 class 静默输出空样式，激活态实际上只有 text-white，
 *   与非激活区别微弱。写自定义 class 前务必核对 tailwind.config.js 的 theme.extend.colors。
 */

/* ============================================================
 * v1.4.0 自定义 tooltip 气泡（复用 IconButton 私藏样式）
 *
 * 背景：原方案使用 HTML 原生 :title 提示，浏览器默认延迟 ~1s 且样式不可控，
 *   与 IconButton 的深底白字气泡（项目其他位置统一视觉）割裂。IconButton 的
 *   .icon-btn-tooltip 样式未抽成独立组件（参见 IconButton.vue 第 35-68 行），
 *   本组件因业务约束（36×36 尺寸、dimmed 可点击语义）无法直接使用 IconButton
 *   本体，故此处复制一份气泡样式并改名 .tool-btn-tooltip 作短期重复。
 *
 * 位置：按钮上方（bottom: calc(100% + 8px)），与 IconButton 一致——ViewportToolbar
 *   在 Viewport 底部中央，向上弹气泡会覆盖 Canvas ~30px，可接受（hover 即消失），
 *   向下会被父容器 overflow 裁切风险更高。
 *
 * 换行支持：坐标系按钮在 rotate/scale 下 spaceTitle 文案较长（~40 字解释禁用原因，
 *   见 script 第 137-146 行），nowrap 会横线拉出 Viewport 外。给该按钮叠加
 *   .tool-btn-tooltip--wrap 修饰类，放开换行并限制最大宽度。
 *
 * 后续重构提示：若第三处需要同款气泡，应抽 components/ui/Tooltip.vue 统一。
 * ============================================================ */
.tool-btn-tooltip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 10px;
  border-radius: 4px;
  background: #242428;
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
  color: rgba(255, 255, 255, 0.85);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
  z-index: 100;
}

/* 底部小三角（指向按钮） */
.tool-btn-tooltip::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-top-color: #242428;
}

/* 长文案换行变体（坐标系按钮 / 三模式按钮 dimmed 时的说明文案）
 *
 * ⚠️ 修复（v2.2.1）：原仅设 max-width:240px 不够。absolute 定位元素无显式 width 时，
 *   浏览器会按"最小内容宽度"收缩；CJK 文本默认按字符为断点，结果被压成"每行一字"
 *   的窄柱（见 fix bug 截图）。
 *   解法：设固定 width:220px（< max-width 兜底视觉一致），让浏览器不再收缩。
 *   word-break:break-word 兜底超长拼音/英文单词的换行。
 */
.tool-btn-tooltip--wrap {
  width: 220px;
  max-width: 240px;
  white-space: normal;
  text-align: center;
  word-break: break-word;
}

.tool-btn:hover .tool-btn-tooltip {
  opacity: 1;
}
</style>
