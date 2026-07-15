<!--
  AxesGizmo — 跟随相机旋转的 3 轴指示器（左下角）

  视觉参考：Blender / Unity 风格轴 gizmo。
  X 红 / Y 绿 / Z 蓝；正半轴实心彩色大球带白色字母标签，负半轴深色球带彩色描边环。
  全部 6 轴均可点击切换视角。

  v3.0.0 新增：6 轴均可点击切换正交视角（Top/Bottom/Front/Back/Left/Right）；
  再次点击已激活轴 → 切回 Perspective（toggle 行为）。
  接收 activeMode prop 高亮当前激活轴球。

  实现要点：
  - 不依赖 Vue reactive 触发重绘：自驱 rAF，每帧从 props.getCameraQuaternion() 拉相机姿态
  - 把世界 3 轴单位向量按 camera.quaternion 的逆变换映射到相机空间，再做一个简单的正交投影
    （世界轴在屏幕上的方向 = 把世界轴向量从世界系变到相机系）
  - SVG 绘制；按 z 排序保证近端遮挡远端

  @changelog
  | 版本   | 变更说明                                                                         | 关联                                                             |
  | v1.0.0 | 初始实现：rAF 驱动、SVG 渲染、相机姿态投影 X/Y/Z 6 端点                          | REQ: 替换左下角无效坐标显示为方向 gizmo (h5)                      |
  | v2.0.0 | 新增点击交互：正半轴球点击切换正交视角；activeMode prop 高亮当前激活轴；pointer-events-auto | REQ: 正交视角切换                                         |
  | v3.0.0 | UI 重构：去掉背景圆遮罩；尺寸放大到 100px；负半轴深色球+彩色描边环可点击；6 轴全部支持视角切换（Top/Bottom/Front/Back/Left/Right）；固定像素定位 | REQ: 正交视角切换（6 方向 + UI 优化） |

  @author v_djlzhou
-->
<script setup lang="ts">
import { onMounted, onBeforeUnmount, shallowRef } from 'vue'
import * as THREE from 'three'
import type { CameraMode } from '../../types/editor'

const props = defineProps<{
  /**
   * 相机四元数获取器。返回 null 表示当前没有可用相机（例如 SDK 还没就绪），
   * 此时维持上一帧画面，不报错。
   */
  getCameraQuaternion: () => THREE.Quaternion | null
  /**
   * 当前激活的相机模式，用于高亮对应轴球。
   */
  activeMode?: CameraMode
}>()

const emit = defineEmits<{
  (e: 'viewChange', mode: CameraMode): void
}>()

/* ----- 几何常量 ----- */
const SIZE = 140          // SVG viewBox 尺寸
const CENTER = SIZE / 2
const ARM = 40            // 轴线长度（像素）
const KNOB_R = 10         // 正半轴实心端球半径
const KNOB_R_NEG = 10     // 负半轴端球半径（与正半轴相同）
const LINE_W = 2          // 轴线粗细

/* ----- 6 个端点（世界系单位向量 + 颜色 + 标签 + 视角模式） ----- */
type Endpoint = {
  /** 世界系方向（单位向量） */
  dir: THREE.Vector3
  color: string
  /** 正半轴显示字母；负半轴 null（画描边环） */
  label: string | null
  /** 点击后切换到的视角 */
  viewMode: Exclude<CameraMode, 'Perspective'>
}

const ENDPOINTS: Endpoint[] = [
  { dir: new THREE.Vector3(1, 0, 0),  color: '#f44', label: 'X',  viewMode: 'Right' },
  { dir: new THREE.Vector3(-1, 0, 0), color: '#f44', label: null, viewMode: 'Left'  },
  { dir: new THREE.Vector3(0, 1, 0),  color: '#4f4', label: 'Y',  viewMode: 'Top'   },
  { dir: new THREE.Vector3(0, -1, 0), color: '#4f4', label: null, viewMode: 'Bottom'},
  { dir: new THREE.Vector3(0, 0, 1),  color: '#77f', label: 'Z',  viewMode: 'Front' },
  { dir: new THREE.Vector3(0, 0, -1), color: '#77f', label: null, viewMode: 'Back'  },
]

/* ----- 投影后的端点（按 z 排序后用于绘制） ----- */
type ProjectedEndpoint = {
  /** 屏幕坐标（已加 CENTER 偏移） */
  x: number
  y: number
  /** 相机空间 z（越小越靠后；用于排序与不透明度） */
  z: number
  color: string
  label: string | null
  viewMode: Exclude<CameraMode, 'Perspective'>
}

// 用 shallowRef 持有数组引用整体替换；端点对象内部值每帧重写。
const projected = shallowRef<ProjectedEndpoint[]>([])

/**
 * 计算轴线终点：从中心沿方向到端点球心前一个半径处，
 * 避免轴线伸入球内部。
 */
function lineEnd(px: number, py: number, r: number): { lx: number; ly: number } {
  const dx = px - CENTER
  const dy = py - CENTER
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len < 1e-6) return { lx: px, ly: py }
  const shrink = Math.max(0, len - r) / len
  return { lx: CENTER + dx * shrink, ly: CENTER + dy * shrink }
}

// 临时变量复用，避免每帧 new
const tmpInvQuat = new THREE.Quaternion()
const tmpVec = new THREE.Vector3()

let rafId: number | null = null

function tick(): void {
  rafId = requestAnimationFrame(tick)

  const quat = props.getCameraQuaternion()
  if (!quat) return

  // 世界 → 相机：用相机四元数的逆变换世界向量
  tmpInvQuat.copy(quat).invert()

  const next: ProjectedEndpoint[] = ENDPOINTS.map((ep) => {
    tmpVec.copy(ep.dir).applyQuaternion(tmpInvQuat)
    // 相机空间约定：+X 右、+Y 上、相机看 -Z；屏幕 y 下为正，所以 y 取反
    const sx = CENTER + tmpVec.x * ARM
    const sy = CENTER - tmpVec.y * ARM
    return {
      x: sx,
      y: sy,
      z: tmpVec.z,
      color: ep.color,
      label: ep.label,
      viewMode: ep.viewMode,
    }
  })

  // 按 z 升序绘制：z 小（远）先画，z 大（近）后画 → 近的覆盖远的
  next.sort((a, b) => a.z - b.z)
  projected.value = next
}

onMounted(() => {
  rafId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
})

/* ----- 模板辅助 ----- */
function endpointOpacity(z: number): number {
  // z 范围 [-1, 1]：远端淡一点，近端最实
  return 0.55 + (z + 1) * 0.225
}

/** 轴球是否处于激活（高亮）状态 */
function isActive(viewMode: Exclude<CameraMode, 'Perspective'>): boolean {
  return props.activeMode === viewMode
}

/** 点击轴球：toggle 逻辑（再次点击已激活的 → 切回 Perspective） */
function handleAxisClick(viewMode: Exclude<CameraMode, 'Perspective'>): void {
  const next: CameraMode = props.activeMode === viewMode ? 'Perspective' : viewMode
  emit('viewChange', next)
}
</script>

<template>
  <div
    class="absolute bottom-4 left-4 pointer-events-none select-none"
    style="width: 140px; height: 140px;"
    aria-label="Scene axes orientation"
    data-tour="axes-gizmo"
  >
    <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" class="w-full h-full block">
      <!-- 6 个端点：按 z 排序后从远到近绘制 -->
      <g v-for="(p, i) in projected" :key="i">
        <!-- 轴线：从中心连到端点球边缘（不伸入球内） -->
        <line
          :x1="CENTER"
          :y1="CENTER"
          :x2="lineEnd(p.x, p.y, p.label !== null ? KNOB_R : KNOB_R_NEG).lx"
          :y2="lineEnd(p.x, p.y, p.label !== null ? KNOB_R : KNOB_R_NEG).ly"
          :stroke="p.color"
          :stroke-width="LINE_W"
          :opacity="endpointOpacity(p.z)"
        />
        <!-- 端点：正半轴实心彩色球带字母；负半轴深色球带彩色描边 -->
        <template v-if="p.label !== null">
          <!-- 激活时额外渲染一个白色描边光晕环 -->
          <circle
            v-if="isActive(p.viewMode)"
            :cx="p.x"
            :cy="p.y"
            :r="KNOB_R + 3"
            fill="none"
            stroke="rgba(255,255,255,0.7)"
            stroke-width="1.5"
          />
          <circle
            :cx="p.x"
            :cy="p.y"
            :r="KNOB_R"
            :fill="p.color"
            :stroke="p.color"
            stroke-width="2"
            :opacity="endpointOpacity(p.z)"
            class="cursor-pointer"
            pointer-events="all"
            @click.stop="handleAxisClick(p.viewMode)"
          />
          <text
            :x="p.x"
            :y="p.y"
            text-anchor="middle"
            alignment-baseline="central"
            font-size="10"
            font-family="Arial"
            font-weight="bold"
            fill="white"
            :opacity="endpointOpacity(p.z)"
            style="pointer-events: none"
          >{{ p.label }}</text>
        </template>
        <template v-else>
          <!-- 负半轴：深色填充 + 彩色描边，可点击 -->
          <!-- 激活时额外渲染一个白色描边光晕环 -->
          <circle
            v-if="isActive(p.viewMode)"
            :cx="p.x"
            :cy="p.y"
            :r="KNOB_R_NEG + 3"
            fill="none"
            stroke="rgba(255,255,255,0.7)"
            stroke-width="1.5"
          />
          <circle
            :cx="p.x"
            :cy="p.y"
            :r="KNOB_R_NEG"
            fill="#222"
            :stroke="p.color"
            stroke-width="2"
            :opacity="endpointOpacity(p.z)"
            class="cursor-pointer"
            pointer-events="all"
            @click.stop="handleAxisClick(p.viewMode)"
          />
        </template>
      </g>
    </svg>
  </div>
</template>
