<!--
  InspectorPanel — 属性检查器面板

  @changelog
  | 版本   | 变更说明                                                          | 关联                                                                 |
  | v0.1.0 | 初始实现：floor/prop 属性编辑                                      | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design.md §3.3 |
  | v1.0.0 | 新增 type==='meta' 只读分支：展示 nodeKey / summary / raw JSON     | REQ: 20260422-splat-studio-meta加载 TECH: 04_design_tech-design.md §3.8 |
  | v2.0.0 | 新增 selectedConfigKey 三个分支（meta/floor/prop config）：基于 scene-config 的可编辑表单；采用 @change blur 提交策略（CLARIFY Q4 + RISK-DA004 mitigation）；rotation.y 归一化在 store 内部处理；存量分支保留不动 | REQ: 20260422-splat-studio-scene-config-editor TECH: 04_design_tech-design.md §3.4.6 & §8.2 |
  | v3.0.0 | 顶部插入 AnnotationBar（flex-shrink:0，OP-6/ADR-003）：框选标注操作条 | REQ: 20260423-splat-studio-region-selection TECH: 04_design_tech-design.md §3.3.4 |
  | v4.0.0 | 移除 AnnotationBar 及 hasPendingSelection guard：标注交互改为"创建驱动"，pendingSelection 生命周期极短（框选完即被 Viewport 自动提交），Inspector 不再感知该中间态 | REQ: 20260427-创建驱动标注 TECH: 04_design_tech-design.md §3.6 |
  | v4.1.0 | 「场景边界 (Bounds)」分组标题右侧追加 ↻ 重算按钮 + 反馈条：按钮调 sceneStore.requestRecomputeBounds() → Viewport 监听 tick → 拿 SDK 真实 AABB 强制覆盖（仅 sdkSceneUrl 非空时启用，否则 disabled + tooltip）；按钮下方反馈条由 sceneStore.lastBoundsComputeStatus 驱动：成功显示绿色 ✓ + 来源（region-modules / single-scene-aabb）+ 命中数，失败显示橙色 ⚠ + 中文 reason。这是方案 D 的兜底入口（store 自动回填只在默认值时生效，用户改过后想恢复靠这个按钮） | REQ: 20260428-bounds 自动回填 |
  | v4.2.0 | Floor 表单新增「旋转 (Rotation)」PropertyGroup：Y 轴旋转度输入，调 updateFloorRotationY → store.updateFloor({ rotation }) → normalizeRotationY → floorToAABB 输出 rotationY → BoundsHighlightRenderer OBB 跟随 | REQ: floor Y轴旋转 |
  | v5.0.0 | Floor/Prop 表单更新函数改为通过 ReplaceEntityCommand + historyStore.dispatch 走 undo 栈；before 快照从 getFloorSnapshot/getPropSnapshot 获取，after 由 before + patch 合成 | REQ: 20260512-splat-studio-undo-redo TECH: 编辑器撤销重做方案 §8.3 |

  @author v_djlzhou
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useSceneStore } from '../../stores/scene'
import { useHistoryStore } from '../../stores/history'
import { ReplaceEntityCommand } from '../../commands/ReplaceEntityCommand'
import FloatingPanel from './FloatingPanel.vue'
import PropertyGroup from '../inspector/PropertyGroup.vue'
import Vector3Input from '../inspector/Vector3Input.vue'
import NumberInput from '../inspector/NumberInput.vue'
import { IconSettings, IconReload } from '../../utils/icons'
import type { FloorObject, PropObject, MetaNodeObject } from '../../types/scene'
import type {
  FloorConfigItem,
  PropConfigItem,
} from '../../types/scene-config'
import { PROP_CATEGORIES, PROP_CATEGORY_LABELS } from '../../types/scene-config'

const sceneStore = useSceneStore()
const historyStore = useHistoryStore()

/* ===================================================================
 * v2.0.0: 选中态分发（互斥保证 selectedConfigKey 和 selected 不同时非空）
 * 渲染优先级（tech-design §3.4.6）:
 *   1. selectedConfigKey.kind === 'meta'/'floor'/'prop' → 新的 scene-config 表单
 *   2. selected（存量 MetaNodeObject / Mock FloorObject / Mock PropObject）→ 存量分支
 *   3. 都为空 → 空态
 * ================================================================ */

const configKey = computed(() => sceneStore.selectedConfigKey)
const isConfigMeta = computed(() => configKey.value?.kind === 'meta')
const isConfigFloor = computed(() => configKey.value?.kind === 'floor')
const isConfigProp = computed(() => configKey.value?.kind === 'prop')

/** 当前选中的 floor config 项（computed 防御性查找） */
const selectedFloorConfig = computed<FloorConfigItem | null>(() => {
  if (!isConfigFloor.value) return null
  const id = (configKey.value as { kind: 'floor'; id: string }).id
  return sceneStore.sceneConfig.floor.find((f) => f.id === id) ?? null
})

/** 当前选中的 prop config 项 */
const selectedPropConfig = computed<PropConfigItem | null>(() => {
  if (!isConfigProp.value) return null
  const id = (configKey.value as { kind: 'prop'; id: string }).id
  return sceneStore.sceneConfig.prop.find((p) => p.id === id) ?? null
})

const sceneConfig = computed(() => sceneStore.sceneConfig)

/* ===================================================================
 * 存量分支（保留不动，避免触碰现有 TS 错误）
 * ================================================================ */

const selected = computed(() => sceneStore.selectedObject)
const isFloor = computed(() => selected.value?.type === 'floor')
const isProp = computed(() => selected.value?.type === 'prop')
const isMeta = computed(() => selected.value?.type === 'meta')

const metaRawJson = computed(() => {
  if (!isMeta.value) return ''
  const raw = (selected.value as MetaNodeObject).raw
  try {
    return JSON.stringify(raw, null, 2)
  } catch {
    return String(raw)
  }
})

/* ===================================================================
 * v2.0.0: 统一提交辅助（@change 触发，对应 blur 提交语义）
 * 所有 text / number input 都在 @change 时调用这些方法，
 * store 内部会做数值规范化（round2 / normalizeRotationY）
 * ================================================================ */

function getFieldErrorMessage(path: string): string | null {
  const err = sceneStore.configValidationErrors.find((e) => e.path === path)
  return err ? err.message : null
}

// ---- Meta 表单 ----
function updateSceneId(e: Event) {
  sceneStore.updateSceneMeta({
    sceneId: (e.target as HTMLInputElement).value.trim(),
  })
}
function updateSceneName(e: Event) {
  sceneStore.updateSceneMeta({
    name: (e.target as HTMLInputElement).value,
  })
}
function updateSceneDescription(e: Event) {
  sceneStore.updateSceneMeta({
    description: (e.target as HTMLTextAreaElement).value,
  })
}
function updateBoundField(field: 'minX' | 'maxX' | 'minZ' | 'maxZ', e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isNaN(v)) return
  sceneStore.updateSceneMeta({
    bounds: { ...sceneConfig.value.bounds, [field]: v },
  })
}

/* ---- v4.1.0: 「从场景重新计算 bounds」兜底入口 ----
 * 仅在已加载场景（sdkSceneUrl 非空）时启用；
 * 通过 store 信号 tick 让 Viewport 拿当前 SDK 算 AABB → 强制覆盖 bounds，
 * 不在 InspectorPanel 直接持有 SDK 引用，保持面板纯粹（只读 store / 写 store）。
 */
const canRecomputeBounds = computed(() => sceneStore.sdkSceneUrl !== null)
function handleRecomputeBounds() {
  if (!canRecomputeBounds.value) return
  sceneStore.requestRecomputeBounds()
}

/* v4.1.0: 反馈最近一次 bounds 重算状态（成功来源 / 失败原因）；
 * 由 Viewport 算完后通过 setLastBoundsComputeStatus 写入 store。 */
const boundsComputeStatus = computed(() => sceneStore.lastBoundsComputeStatus)

// ---- Floor 表单（v6.0.0: 走 ReplaceEntityCommand 进 undo 栈）----
function dispatchFloorUpdate(id: string, patch: Partial<FloorConfigItem>, label?: string): void {
  const before = sceneStore.getFloorSnapshot(id)
  if (!before) return
  const after: FloorConfigItem = {
    ...before,
    ...patch,
    position: patch.position ? { ...before.position, ...patch.position } : before.position,
    dimensions: patch.dimensions ? { ...before.dimensions, ...patch.dimensions } : before.dimensions,
    ...(patch.rotation !== undefined ? { rotation: patch.rotation } : {}),
  }
  historyStore.dispatch(
    new ReplaceEntityCommand(
      sceneStore,
      { kind: 'floor', data: before },
      { kind: 'floor', data: after },
      label ?? `编辑 ${before.name || before.id}`,
    ),
  )
}

function updateFloorField(
  id: string,
  field: 'id' | 'name' | 'description',
  e: Event,
) {
  const value = (e.target as HTMLInputElement | HTMLTextAreaElement).value
  dispatchFloorUpdate(id, { [field]: field === 'id' ? value.trim() : value } as Partial<FloorConfigItem>)
}
function updateFloorPosition(id: string, axis: 'x' | 'y' | 'z', value: number) {
  const f = selectedFloorConfig.value
  if (!f) return
  dispatchFloorUpdate(id, { position: { ...f.position, [axis]: value } })
}
function updateFloorDim(id: string, axis: 'width' | 'depth', value: number) {
  const f = selectedFloorConfig.value
  if (!f) return
  dispatchFloorUpdate(id, { dimensions: { ...f.dimensions, [axis]: value } })
}
function updateFloorRotationY(id: string, value: number) {
  dispatchFloorUpdate(id, { rotation: { y: value } })
}

// ---- Prop 表单（v6.0.0: 走 ReplaceEntityCommand 进 undo 栈）----
function dispatchPropUpdate(id: string, patch: Partial<PropConfigItem>, label?: string): void {
  const before = sceneStore.getPropSnapshot(id)
  if (!before) return
  const after: PropConfigItem = {
    ...before,
    ...patch,
    position: patch.position ? { ...before.position, ...patch.position } : before.position,
    dimensions: patch.dimensions ? { ...before.dimensions, ...patch.dimensions } : before.dimensions,
    ...(patch.rotation !== undefined ? { rotation: patch.rotation } : {}),
  }
  historyStore.dispatch(
    new ReplaceEntityCommand(
      sceneStore,
      { kind: 'prop', data: before },
      { kind: 'prop', data: after },
      label ?? `编辑 ${before.name || before.id}`,
    ),
  )
}

function updatePropField(
  id: string,
  field: 'id' | 'name' | 'description',
  e: Event,
) {
  const value = (e.target as HTMLInputElement | HTMLTextAreaElement).value
  dispatchPropUpdate(id, { [field]: field === 'id' ? value.trim() : value } as Partial<PropConfigItem>)
}
function updatePropCategory(id: string, e: Event) {
  const v = (e.target as HTMLSelectElement).value as PropConfigItem['category']
  dispatchPropUpdate(id, { category: v })
}
function updatePropPosition(id: string, axis: 'x' | 'y' | 'z', value: number) {
  const p = selectedPropConfig.value
  if (!p) return
  dispatchPropUpdate(id, { position: { ...p.position, [axis]: value } })
}
function updatePropDim(id: string, axis: 'x' | 'y' | 'z', value: number) {
  const p = selectedPropConfig.value
  if (!p) return
  dispatchPropUpdate(id, { dimensions: { ...p.dimensions, [axis]: value } })
}
function updatePropRotationY(id: string, value: number) {
  dispatchPropUpdate(id, { rotation: { y: value } })
}
function rotateProp90(id: string, delta: 90 | -90) {
  const p = selectedPropConfig.value
  if (!p) return
  dispatchPropUpdate(id, { rotation: { y: p.rotation.y + delta } }, `旋转 ${delta > 0 ? '+' : ''}${delta}° ${p.name || p.id}`)
}
</script>

<template>
  <FloatingPanel
    title="属性 (Inspector)"
    :icon="IconSettings"
    position="right"
    :width="320"
    data-tour="inspector-panel"
  >
    <!-- v4.0.0: AnnotationBar 已删除；pendingSelection 在"创建驱动"流程中生命周期极短，
         Viewport watch 会在 committed 后立即自动 commit，Inspector 不再感知该中间态 -->

    <!-- ============================================================
         v2.0.0: scene-config Meta 表单
       ============================================================ -->
    <template v-if="isConfigMeta">
      <PropertyGroup title="场景信息">
        <div class="space-y-2">
          <!-- sceneId -->
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <label class="text-2xs text-text-muted w-16 text-right shrink-0">
                sceneId
              </label>
              <input
                :value="sceneConfig.sceneId"
                type="text"
                placeholder="chinese_courtyard"
                class="flex-1 h-[26px] px-2 text-xs font-mono bg-[#242428] text-text-primary
                       rounded-md border border-border hover:border-border-strong
                       focus:border-accent focus:ring-1 focus:ring-accent/30 focus:outline-none
                       transition-all duration-100"
                @change="updateSceneId"
              />
            </div>
            <div
              v-if="getFieldErrorMessage('sceneId')"
              class="text-2xs text-red-400 pl-[72px]"
            >
              ⚠ {{ getFieldErrorMessage('sceneId') }}
            </div>
          </div>

          <!-- name -->
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <label class="text-2xs text-text-muted w-16 text-right shrink-0">
                名称
              </label>
              <input
                :value="sceneConfig.name"
                type="text"
                placeholder="中式庭院"
                class="flex-1 h-[26px] px-2 text-xs bg-[#242428] text-text-primary
                       rounded-md border border-border hover:border-border-strong
                       focus:border-accent focus:ring-1 focus:ring-accent/30 focus:outline-none
                       transition-all duration-100"
                @change="updateSceneName"
              />
            </div>
            <div
              v-if="getFieldErrorMessage('name')"
              class="text-2xs text-red-400 pl-[72px]"
            >
              ⚠ {{ getFieldErrorMessage('name') }}
            </div>
          </div>

          <!-- description -->
          <div class="flex items-start gap-2">
            <label class="text-2xs text-text-muted w-16 text-right shrink-0 mt-1">
              描述
            </label>
            <textarea
              :value="sceneConfig.description"
              rows="3"
              placeholder="对场景的简要描述"
              class="flex-1 px-2 py-1 text-xs bg-[#242428] text-text-primary
                     rounded-md border border-border hover:border-border-strong
                     focus:border-accent focus:ring-1 focus:ring-accent/30 focus:outline-none
                     transition-all duration-100 resize-none"
              @change="updateSceneDescription"
            />
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup title="场景边界 (Bounds)">
        <div class="space-y-2">
          <!-- v4.1.0: 「从场景重新计算」兜底按钮 —— 文字+图标，stretched 一行
               与 4 个数字输入对齐布局视觉重量；只读用 disabled 态 + tooltip 解释 -->
          <button
            type="button"
            :disabled="!canRecomputeBounds"
            :title="
              canRecomputeBounds
                ? '根据当前已加载场景的真实模块边界重新计算并覆盖 bounds（不可撤销）'
                : '请先加载场景'
            "
            class="flex items-center justify-center gap-1.5 w-full h-[26px] px-2
                   text-[11px] font-medium rounded-md border border-border
                   bg-[#242428] text-text-secondary
                   hover:not(:disabled):border-accent hover:not(:disabled):text-accent
                   disabled:opacity-40 disabled:cursor-not-allowed
                   transition-colors"
            @click="handleRecomputeBounds"
          >
            <component :is="IconReload" :size="12" />
            从场景重新计算
          </button>
          <!-- v4.1.0: 上次计算状态反馈（成功/失败诊断），点按钮后由 store 写入。
               成功显示来源标签（区分 region-modules / single-scene-aabb 兜底），
               失败显示中文 reason 帮助用户/排查者定位"哪一步算不出"。 -->
          <div
            v-if="boundsComputeStatus"
            :class="[
              'text-[10px] leading-snug px-2 py-1 rounded border',
              boundsComputeStatus.ok
                ? 'border-emerald-700/40 bg-emerald-900/15 text-emerald-300'
                : 'border-amber-700/40 bg-amber-900/15 text-amber-300',
            ]"
          >
            <template v-if="boundsComputeStatus.ok">
              ✓ 已重算（来源 <span class="font-mono">{{ boundsComputeStatus.source }}</span>，命中 {{ boundsComputeStatus.hitCount }}）
            </template>
            <template v-else>
              ⚠ 重算失败：{{ boundsComputeStatus.message }}
            </template>
          </div>
          <!-- 2x2 网格；label 上置以避免宽度挤压导致输入框重叠 -->
          <div class="grid grid-cols-2 gap-2">
            <div class="flex flex-col gap-0.5 min-w-0">
              <label class="text-[10px] text-text-subtle font-mono uppercase tracking-wide">
                minX
              </label>
              <input
                :value="sceneConfig.bounds.minX"
                type="number"
                step="0.01"
                class="w-full min-w-0 h-[26px] px-2 text-xs font-mono bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updateBoundField('minX', $event)"
              />
            </div>
            <div class="flex flex-col gap-0.5 min-w-0">
              <label class="text-[10px] text-text-subtle font-mono uppercase tracking-wide">
                maxX
              </label>
              <input
                :value="sceneConfig.bounds.maxX"
                type="number"
                step="0.01"
                class="w-full min-w-0 h-[26px] px-2 text-xs font-mono bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updateBoundField('maxX', $event)"
              />
            </div>
            <div class="flex flex-col gap-0.5 min-w-0">
              <label class="text-[10px] text-text-subtle font-mono uppercase tracking-wide">
                minZ
              </label>
              <input
                :value="sceneConfig.bounds.minZ"
                type="number"
                step="0.01"
                class="w-full min-w-0 h-[26px] px-2 text-xs font-mono bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updateBoundField('minZ', $event)"
              />
            </div>
            <div class="flex flex-col gap-0.5 min-w-0">
              <label class="text-[10px] text-text-subtle font-mono uppercase tracking-wide">
                maxZ
              </label>
              <input
                :value="sceneConfig.bounds.maxZ"
                type="number"
                step="0.01"
                class="w-full min-w-0 h-[26px] px-2 text-xs font-mono bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updateBoundField('maxZ', $event)"
              />
            </div>
          </div>
          <div
            v-if="getFieldErrorMessage('bounds')"
            class="text-2xs text-red-400"
          >
            ⚠ {{ getFieldErrorMessage('bounds') }}
          </div>
        </div>
      </PropertyGroup>
    </template>

    <!-- ============================================================
         v2.0.0: scene-config Floor 表单
       ============================================================ -->
    <template v-else-if="isConfigFloor && selectedFloorConfig">
      <PropertyGroup title="基本属性">
        <div class="space-y-2">
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Type</label>
            <span class="px-2 py-0.5 rounded-md text-2xs font-semibold bg-type-floor/20 text-type-floor">
              floor
            </span>
          </div>
          <!-- id -->
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <label class="text-2xs text-text-muted w-14 text-right shrink-0">ID</label>
              <input
                :value="selectedFloorConfig.id"
                type="text"
                class="flex-1 h-[26px] px-2 text-xs font-mono bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updateFloorField(selectedFloorConfig.id, 'id', $event)"
              />
            </div>
            <div
              v-for="err in sceneStore.configValidationErrors.filter(
                (e) => e.path === `floor[${sceneStore.sceneConfig.floor.indexOf(selectedFloorConfig!)}].id`
              )"
              :key="err.path"
              class="text-2xs text-red-400 pl-16"
            >
              ⚠ {{ err.message }}
            </div>
          </div>
          <!-- name -->
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <label class="text-2xs text-text-muted w-14 text-right shrink-0">名称</label>
              <input
                :value="selectedFloorConfig.name"
                type="text"
                placeholder="中心广场"
                class="flex-1 h-[26px] px-2 text-xs bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updateFloorField(selectedFloorConfig.id, 'name', $event)"
              />
            </div>
            <div
              v-for="err in sceneStore.configValidationErrors.filter(
                (e) => e.path === `floor[${sceneStore.sceneConfig.floor.indexOf(selectedFloorConfig!)}].name`
              )"
              :key="err.path"
              class="text-2xs text-red-400 pl-16"
            >
              ⚠ {{ err.message }}
            </div>
          </div>
          <!-- description -->
          <div class="flex items-start gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0 mt-1">描述</label>
            <textarea
              :value="selectedFloorConfig.description"
              rows="2"
              placeholder="（可选）"
              class="flex-1 px-2 py-1 text-xs bg-[#242428] text-text-primary
                     rounded-md border border-border focus:border-accent focus:outline-none resize-none"
              @change="updateFloorField(selectedFloorConfig.id, 'description', $event)"
            />
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup title="位置 (Position)">
        <Vector3Input
          :x="selectedFloorConfig.position.x"
          :y="selectedFloorConfig.position.y"
          :z="selectedFloorConfig.position.z"
          @update:x="updateFloorPosition(selectedFloorConfig!.id, 'x', $event)"
          @update:y="updateFloorPosition(selectedFloorConfig!.id, 'y', $event)"
          @update:z="updateFloorPosition(selectedFloorConfig!.id, 'z', $event)"
        />
      </PropertyGroup>

      <PropertyGroup title="尺寸 (Dimensions)">
        <div class="space-y-2">
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">宽度 W</label>
            <NumberInput
              class="flex-1"
              :modelValue="selectedFloorConfig.dimensions.width"
              :step="0.1"
              @update:modelValue="updateFloorDim(selectedFloorConfig!.id, 'width', $event)"
            />
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">深度 D</label>
            <NumberInput
              class="flex-1"
              :modelValue="selectedFloorConfig.dimensions.depth"
              :step="0.1"
              @update:modelValue="updateFloorDim(selectedFloorConfig!.id, 'depth', $event)"
            />
          </div>
          <div
            v-for="err in sceneStore.configValidationErrors.filter(
              (e) => e.path === `floor[${sceneStore.sceneConfig.floor.indexOf(selectedFloorConfig!)}].dimensions`
            )"
            :key="err.path"
            class="text-2xs text-red-400"
          >
            ⚠ {{ err.message }}
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup title="旋转 (Rotation)">
        <div class="flex items-center gap-2">
          <label class="text-2xs text-text-muted w-14 text-right shrink-0">Y 轴 °</label>
          <NumberInput
            class="flex-1"
            :modelValue="selectedFloorConfig.rotation?.y ?? 0"
            :step="1"
            @update:modelValue="updateFloorRotationY(selectedFloorConfig!.id, $event)"
          />
        </div>
      </PropertyGroup>
    </template>

    <!-- ============================================================
         v2.0.0: scene-config Prop 表单
       ============================================================ -->
    <template v-else-if="isConfigProp && selectedPropConfig">
      <PropertyGroup title="基本属性">
        <div class="space-y-2">
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Type</label>
            <span class="px-2 py-0.5 rounded-md text-2xs font-semibold bg-type-prop/20 text-type-prop">
              prop
            </span>
          </div>
          <!-- id -->
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <label class="text-2xs text-text-muted w-14 text-right shrink-0">ID</label>
              <input
                :value="selectedPropConfig.id"
                type="text"
                class="flex-1 h-[26px] px-2 text-xs font-mono bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updatePropField(selectedPropConfig.id, 'id', $event)"
              />
            </div>
            <div
              v-for="err in sceneStore.configValidationErrors.filter(
                (e) => e.path === `prop[${sceneStore.sceneConfig.prop.indexOf(selectedPropConfig!)}].id`
              )"
              :key="err.path"
              class="text-2xs text-red-400 pl-16"
            >
              ⚠ {{ err.message }}
            </div>
          </div>
          <!-- name -->
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <label class="text-2xs text-text-muted w-14 text-right shrink-0">名称</label>
              <input
                :value="selectedPropConfig.name"
                type="text"
                placeholder="主宫殿"
                class="flex-1 h-[26px] px-2 text-xs bg-[#242428] text-text-primary
                       rounded-md border border-border focus:border-accent focus:outline-none"
                @change="updatePropField(selectedPropConfig.id, 'name', $event)"
              />
            </div>
            <div
              v-for="err in sceneStore.configValidationErrors.filter(
                (e) => e.path === `prop[${sceneStore.sceneConfig.prop.indexOf(selectedPropConfig!)}].name`
              )"
              :key="err.path"
              class="text-2xs text-red-400 pl-16"
            >
              ⚠ {{ err.message }}
            </div>
          </div>
          <!-- category -->
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">分类</label>
            <select
              :value="selectedPropConfig.category"
              class="flex-1 h-[26px] px-2 text-xs bg-[#242428] text-text-primary
                     rounded-md border border-border hover:border-border-strong
                     focus:border-accent focus:outline-none cursor-pointer"
              @change="updatePropCategory(selectedPropConfig.id, $event)"
            >
              <option
                v-for="cat in PROP_CATEGORIES"
                :key="cat"
                :value="cat"
              >
                {{ PROP_CATEGORY_LABELS[cat] }}
              </option>
            </select>
          </div>
          <!-- description -->
          <div class="flex items-start gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0 mt-1">描述</label>
            <textarea
              :value="selectedPropConfig.description"
              rows="2"
              placeholder="（可选）"
              class="flex-1 px-2 py-1 text-xs bg-[#242428] text-text-primary
                     rounded-md border border-border focus:border-accent focus:outline-none resize-none"
              @change="updatePropField(selectedPropConfig.id, 'description', $event)"
            />
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup title="位置 (Position)">
        <Vector3Input
          :x="selectedPropConfig.position.x"
          :y="selectedPropConfig.position.y"
          :z="selectedPropConfig.position.z"
          @update:x="updatePropPosition(selectedPropConfig!.id, 'x', $event)"
          @update:y="updatePropPosition(selectedPropConfig!.id, 'y', $event)"
          @update:z="updatePropPosition(selectedPropConfig!.id, 'z', $event)"
        />
      </PropertyGroup>

      <PropertyGroup title="尺寸 (Dimensions)">
        <div class="space-y-2">
          <Vector3Input
            :x="selectedPropConfig.dimensions.x"
            :y="selectedPropConfig.dimensions.y"
            :z="selectedPropConfig.dimensions.z"
            @update:x="updatePropDim(selectedPropConfig!.id, 'x', $event)"
            @update:y="updatePropDim(selectedPropConfig!.id, 'y', $event)"
            @update:z="updatePropDim(selectedPropConfig!.id, 'z', $event)"
          />
          <div
            v-for="err in sceneStore.configValidationErrors.filter(
              (e) => e.path === `prop[${sceneStore.sceneConfig.prop.indexOf(selectedPropConfig!)}].dimensions`
            )"
            :key="err.path"
            class="text-2xs text-red-400"
          >
            ⚠ {{ err.message }}
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup title="旋转 (Rotation)">
        <div class="flex items-center gap-2">
          <label class="text-2xs text-text-muted w-14 text-right shrink-0">Y 轴</label>
          <NumberInput
            class="flex-1"
            :modelValue="selectedPropConfig.rotation.y"
            label="°"
            :step="1"
            @update:modelValue="updatePropRotationY(selectedPropConfig!.id, $event)"
          />
          <button
            class="h-[22px] px-1.5 flex items-center justify-center rounded
                   text-2xs text-text-muted bg-[#2a2a2e] border border-[#3a3a3e]
                   cursor-pointer transition-all duration-150
                   hover:bg-[#3a3a42] hover:text-text-primary whitespace-nowrap"
            @click="rotateProp90(selectedPropConfig!.id, -90)"
          >-90°</button>
          <button
            class="h-[22px] px-1.5 flex items-center justify-center rounded
                   text-2xs text-text-muted bg-[#2a2a2e] border border-[#3a3a3e]
                   cursor-pointer transition-all duration-150
                   hover:bg-[#3a3a42] hover:text-text-primary whitespace-nowrap"
            @click="rotateProp90(selectedPropConfig!.id, 90)"
          >+90°</button>
        </div>
        <div class="text-2xs text-text-subtle pl-16 mt-1">
          允许任意角度；失焦后自动归一化到 [0, 360)
        </div>
      </PropertyGroup>
    </template>

    <!-- ============================================================
         存量空态（selectedConfigKey 和 selectedObjectId 都为 null）
       ============================================================ -->
    <template v-else-if="!selected">
      <div class="flex flex-col items-center justify-center py-12 text-center">
        <div class="w-8 h-8 mb-3 rounded-full bg-bg-hover flex items-center justify-center">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M3 3L8 1L13 3V8L8 13L3 8V3Z" stroke="currentColor" stroke-width="1.2" class="text-text-subtle"/>
          </svg>
        </div>
        <span class="text-xs text-text-muted">选中对象以查看属性</span>
      </div>
    </template>

    <!-- ============================================================
         存量 meta 只读分支（MetaNodeObject）— 保留不动
       ============================================================ -->
    <template v-else-if="isMeta">
      <PropertyGroup title="基本属性">
        <div class="space-y-2">
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Type</label>
            <span class="px-2 py-0.5 rounded-md text-2xs font-semibold bg-accent/20 text-accent">
              meta
            </span>
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Node</label>
            <span class="text-xs text-text-primary font-mono">
              {{ (selected as MetaNodeObject).nodeKey }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Name</label>
            <span class="text-xs text-text-primary">{{ selected.name }}</span>
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Summary</label>
            <span class="text-xs text-text-secondary">
              {{ (selected as MetaNodeObject).summary }}
            </span>
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup title="原始 JSON (只读)">
        <pre
          class="text-2xs text-text-secondary bg-[#1a1a1d] border border-border rounded p-2
                 overflow-auto max-h-[320px] font-mono leading-relaxed whitespace-pre"
        >{{ metaRawJson }}</pre>
      </PropertyGroup>
    </template>

    <!-- ============================================================
         存量 floor/prop Mock 分支（保留不动，避免触碰现有 TS 错误）
       ============================================================ -->
    <template v-else>
      <PropertyGroup title="基本属性">
        <div class="space-y-2">
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Type</label>
            <span
              :class="[
                'px-2 py-0.5 rounded-md text-2xs font-semibold',
                isFloor ? 'bg-type-floor/20 text-type-floor' : 'bg-type-prop/20 text-type-prop',
              ]"
            >{{ selected.type }}</span>
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">ID</label>
            <span
              :class="[
                'px-2 py-0.5 rounded-md text-2xs font-semibold',
                isFloor ? 'bg-type-floor/20 text-type-floor' : 'bg-type-prop/20 text-type-prop',
              ]"
            >{{ (selected as PropObject).propId }}</span>
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Name</label>
            <input
              :value="selected.name"
              class="flex-1 h-[26px] px-2 text-xs bg-[#242428] text-text-primary
                     rounded-md border border-border hover:border-border-strong
                     focus:border-accent focus:ring-1 focus:ring-accent/30 focus:outline-none
                     transition-all duration-100"
              @input="sceneStore.updateObject(selected!.id, { name: ($event.target as HTMLInputElement).value })"
            />
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">Description</label>
            <input
              :value="selected.comment"
              class="flex-1 h-[26px] px-2 text-xs bg-[#242428] text-text-primary
                     rounded-md border border-border hover:border-border-strong
                     focus:border-accent focus:ring-1 focus:ring-accent/30 focus:outline-none
                     transition-all duration-100"
              placeholder="添加备注..."
              @input="sceneStore.updateObject(selected!.id, { comment: ($event.target as HTMLInputElement).value })"
            />
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup title="变换 (Transform)">
        <div class="space-y-2">
          <div class="flex items-start gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0 mt-1.5">位置</label>
            <Vector3Input
              class="flex-1"
              :x="(selected as FloorObject | PropObject).position.x"
              :y="(selected as FloorObject | PropObject).position.y"
              :z="(selected as FloorObject | PropObject).position.z"
              @update:x="sceneStore.updateObject(selected!.id, { position: { ...(selected as FloorObject | PropObject).position, x: $event } })"
              @update:y="sceneStore.updateObject(selected!.id, { position: { ...(selected as FloorObject | PropObject).position, y: $event } })"
              @update:z="sceneStore.updateObject(selected!.id, { position: { ...(selected as FloorObject | PropObject).position, z: $event } })"
            />
          </div>
          <div v-if="isProp" class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">旋转 Y</label>
            <NumberInput
              class="flex-1"
              :modelValue="(selected as PropObject).rotation.y"
              label="°"
              :step="1"
              @update:modelValue="sceneStore.updateObject(selected!.id, { rotation: { y: $event } } as any)"
            />
            <button
              class="h-[22px] px-1.5 flex items-center justify-center rounded
                     text-2xs text-text-muted bg-[#2a2a2e] border border-[#3a3a3e]
                     cursor-pointer transition-all duration-150
                     hover:bg-[#3a3a42] hover:text-text-primary whitespace-nowrap"
              @click="sceneStore.updateObject(selected!.id, { rotation: { y: (selected as PropObject).rotation.y - 90 } } as any)"
            >-90°</button>
            <button
              class="h-[22px] px-1.5 flex items-center justify-center rounded
                     text-2xs text-text-muted bg-[#2a2a2e] border border-[#3a3a3e]
                     cursor-pointer transition-all duration-150
                     hover:bg-[#3a3a42] hover:text-text-primary whitespace-nowrap"
              @click="sceneStore.updateObject(selected!.id, { rotation: { y: (selected as PropObject).rotation.y + 90 } } as any)"
            >+90°</button>
          </div>
        </div>
      </PropertyGroup>

      <PropertyGroup v-if="isFloor" title="尺寸 (Dimensions)">
        <div class="space-y-2">
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">宽度</label>
            <NumberInput
              class="flex-1"
              :modelValue="(selected as FloorObject).dimensions.width"
              label="W"
              :step="1"
              @update:modelValue="sceneStore.updateObject(selected!.id, { dimensions: { ...(selected as FloorObject).dimensions, width: $event } } as any)"
            />
          </div>
          <div class="flex items-center gap-2">
            <label class="text-2xs text-text-muted w-14 text-right shrink-0">深度</label>
            <NumberInput
              class="flex-1"
              :modelValue="(selected as FloorObject).dimensions.depth"
              label="D"
              :step="1"
              @update:modelValue="sceneStore.updateObject(selected!.id, { dimensions: { ...(selected as FloorObject).dimensions, depth: $event } } as any)"
            />
          </div>
        </div>
      </PropertyGroup>
    </template>

  </FloatingPanel>
</template>
