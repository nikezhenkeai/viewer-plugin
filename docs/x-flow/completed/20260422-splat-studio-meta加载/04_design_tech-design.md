# 技术设计 — SplatStudio 接入 meta.json 加载（ViewerSDK 集成）

**REQ**: `20260422-splat-studio-meta加载`
**作者**: v_djlzhou
**DESIGN 日期**: 2026-04-22

---

## 1. 需求摘要

将 `/#/splat-studio` 路由从 UI 原型升级为真实场景加载器：
1. 菜单栏"文件 → 打开场景 URL…" 对话框收集 meta.json URL
2. Store 以"成功后一次性提交"模式加载 meta.json，解析顶层节点为只读 `MetaNodeObject[]`
3. Viewport 根据 `sdkSceneUrl` 状态在本地 `SceneEngine`（栅格占位）与 `ViewerSDK`（`mode='creative'`）之间互斥切换
4. 支持"关闭场景" 卸载 SDK 返回栅格态

**改动范围**：严格限制在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内，viewer-sdk 和 creative-viewer 零改动。

---

## 2. 现有代码分析

### 2.1 相关类和模块

| 文件 | 形态 | 关键发现 |
|---|---|---|
| `splat-studio/components/viewport/Viewport.vue` | `<div ref=containerRef>` 外层 + 预置 `<canvas ref=canvasRef>` + `<ViewportOverlay />` | `SceneEngine(canvas, container)` 接收 **2 个参数**（已验证） |
| `splat-studio/SplatStudio.vue` | 标准 flex 布局：MenuBar + `<div class="relative flex-1">` 内挂 Viewport + 浮动面板 + StatusBar | Dialog 可直接挂在 `SplatStudio.vue` 根层 |
| `packages/viewer-sdk/src/sdk/index.ts` | `class ViewerSDK { init(config); animate(); dispose(); ... }` | **构造无参**；`init()` 用 `config.container`（HTMLElement）；**SceneManager 内部自己在 container 里 append canvas**；`sceneUrl` 字段可选 |

### 2.2 现有模式识别

- **前序 creative-viewer 模式（20260422-创造模式归档）**：
  ```ts
  const sdk = new ViewerSDK()
  await sdk.init({ container, mode: 'creative', sceneUrl, interactionRef: ... })
  sdk.animate()  // 必须！（EV-001）
  onUnmounted(() => sdk.dispose())
  ```
- **Tailwind token 结构**：嵌套对象（LL-001，本次不改配置无影响）
- **Vue scoped 限制**：全局重置放非 scoped 块（LL-002，已是现状）

### 2.3 关键技术要点（来自源码精读）

- ViewerSDK 的 `init()` **不**接收外部 canvas，只接 container (HTMLElement)，SceneManager 会在 container 内部自行创建/append canvas
- Viewport.vue 的预置 `<canvas>` 是给 SceneEngine 专用的，ViewerSDK 会忽略并 append 自己的 canvas
- 两个 canvas 共存会导致视觉冲突 → 切换时必须**显式隐藏/移除 SceneEngine 的 canvas**

---

## 3. 技术方案

### 3.1 整体方案

#### 数据流（双引擎切换）

```
用户点 "打开场景 URL…"
  ↓
OpenSceneUrlDialog (v-model:visible)
  ↓ 确定
sceneStore.loadSceneFromUrl(url)
  ├─ fetch(url) + json()  [失败抛 LoadSceneError]
  └─ 成功 → 原子提交: meta / objects / sdkSceneUrl / recentUrls
       ↓
       Viewport watch(sceneStore.sdkSceneUrl)
         ├─ null → 有值: teardownSceneEngine() → hideStaticCanvas() → setupViewerSDK(url)
         └─ 有值 → null: teardownViewerSDK() → showStaticCanvas() → setupSceneEngine()
```

#### 失败路径（CLARIFY P0 澄清结论）

```
loadSceneFromUrl 抛错
  ↓ store 状态不变（原子提交失败）
OpenSceneUrlDialog catch(e)
  ↓
显示对话框红字错误（按 LoadSceneError.code 分类）
  ↓
用户修正 URL 重试 / 取消
```

#### Viewport 内 sdk.init 失败兜底（新增盲区处理）

```
Viewport watch 中:
try {
  teardownSceneEngine()
  hideStaticCanvas()
  sdk = new ViewerSDK()
  await sdk.init({ container, mode: 'creative', sceneUrl })
  sdk.animate()
} catch (e) {
  sdk?.dispose(); sdk = null
  sceneStore.unloadScene()  // 让 store 与 DOM 一致
  throw new LoadSceneError('SDK_INIT_ERROR', ...)  // 让上游重新展示错误
}
```

### 3.2 数据库设计

N/A（纯前端）

### 3.3 接口设计

#### 3.3.1 类型定义（`types/scene.ts`）

```ts
export interface SceneObjectBase {
  id: string
  name: string
  type: 'floor' | 'prop' | 'meta'  // 扩展
  // 原有字段保留不动
}

// 新增（与 FloorObject / PropObject 并列）
export interface MetaNodeObject extends SceneObjectBase {
  type: 'meta'
  nodeKey: MetaNodeKey
  summary: string
  raw: unknown
}

export type MetaNodeKey =
  | 'gaussianSplatting'
  | 'collision'
  | 'terrain'
  | 'lighting'
  | 'camera'

export type SceneObject = FloorObject | PropObject | MetaNodeObject

// 宽松化（不强耦合 viewer-sdk 私有类型）
export interface SceneMeta {
  sceneName?: string
  sceneId?: string
  splatFile?: string
  gaussianSplatting?: any
  collision?: any
  terrain?: any
  camera?: any
  lighting?: any
  [key: string]: any
}
```

#### 3.3.2 Store 签名（`stores/scene.ts`）

```ts
// 新增 state
sdkSceneUrl: string | null
recentUrls: string[]     // localStorage: 'splat-studio:recent-urls'，上限 10
meta: SceneMeta | null

// 新增 actions
async loadSceneFromUrl(url: string): Promise<void>   // 抛 LoadSceneError
unloadScene(): void
pushRecentUrl(url: string): void
private loadRecentUrls(): string[]  // 读 localStorage（带 try/catch）
private saveRecentUrls(urls: string[]): void  // 写 localStorage
```

#### 3.3.3 错误类型（内联 `stores/scene.ts` 或独立 `utils/loadSceneErrors.ts`）

**决策**：**内联到 `stores/scene.ts`**（简化结构，本期仅 1 个类即可）

```ts
export type LoadSceneErrorCode =
  | 'CORS_ERROR'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'JSON_PARSE_ERROR'
  | 'SDK_INIT_ERROR'

export class LoadSceneError extends Error {
  constructor(public code: LoadSceneErrorCode, message: string, public cause?: unknown) {
    super(message)
    this.name = 'LoadSceneError'
  }
}

export function formatLoadSceneError(e: unknown): string {
  if (e instanceof LoadSceneError) {
    switch (e.code) {
      case 'CORS_ERROR': return 'URL 跨域失败，请确认服务端已配置 CORS 头'
      case 'NETWORK_ERROR': return '网络请求失败'
      case 'HTTP_ERROR': return e.message  // "URL 不可达（HTTP 404）"
      case 'JSON_PARSE_ERROR': return 'URL 返回内容不是合法 JSON'
      case 'SDK_INIT_ERROR': return '场景加载失败，请检查 meta.json 内容'
    }
  }
  return '未知错误，请检查控制台'
}
```

#### 3.3.4 metaParser（`utils/metaParser.ts`）

```ts
import type { SceneMeta, MetaNodeObject, MetaNodeKey } from '../types/scene'

const KNOWN_KEYS: MetaNodeKey[] = [
  'gaussianSplatting', 'collision', 'terrain', 'lighting', 'camera'
]

export function parseMetaToObjects(meta: SceneMeta): MetaNodeObject[] {
  if (!meta || typeof meta !== 'object') return []
  return KNOWN_KEYS
    .filter(key => meta[key] !== undefined && meta[key] !== null)
    .map(key => ({
      id: `meta-${key}`,
      name: displayName(key),
      type: 'meta' as const,
      nodeKey: key,
      summary: makeSummary(key, meta[key]),
      raw: meta[key],
    }))
}

function displayName(key: MetaNodeKey): string { /* 中文展示名 */ }
function makeSummary(key: MetaNodeKey, data: unknown): string { /* 按 key 分支 */ }
```

`makeSummary` 规则：
| key | summary 逻辑 |
|---|---|
| `gaussianSplatting` | `models?.length ? '${N} 个模型' : '无模型'` |
| `collision` | `enabled ? '已启用' : '已禁用'` |
| `terrain` | `tiles?.length ? '${N} 个地块' : '无地块'` |
| `lighting` | `type ?? '默认'` |
| `camera` | `position ? '已定义初始位置' : '默认相机'` |

### 3.4 核心逻辑

#### 3.4.1 `loadSceneFromUrl` 完整实现

```ts
async loadSceneFromUrl(url: string) {
  let response: Response
  try {
    response = await fetch(url)
  } catch (e: any) {
    // TypeError: CORS / 网络
    const code: LoadSceneErrorCode =
      /CORS|cross-origin/i.test(String(e?.message)) ? 'CORS_ERROR' : 'NETWORK_ERROR'
    throw new LoadSceneError(code, String(e?.message || e), e)
  }
  if (!response.ok) {
    throw new LoadSceneError('HTTP_ERROR', `URL 不可达（HTTP ${response.status}）`)
  }
  let meta: SceneMeta
  try {
    meta = await response.json()
  } catch (e) {
    throw new LoadSceneError('JSON_PARSE_ERROR', '响应不是合法 JSON', e)
  }

  // 原子提交（无异常后才一次性赋值）
  this.meta = meta
  this.objects = parseMetaToObjects(meta)
  this.sdkSceneUrl = url
  this.pushRecentUrl(url)
}
```

#### 3.4.2 Viewport 双引擎切换完整逻辑（覆盖 EV-002 三组清理点）

```ts
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { SceneEngine } from '../../engine/SceneEngine'
import { useSceneStore } from '../../stores/scene'
import { useEditorStore } from '../../stores/editor'
import { LoadSceneError } from '../../stores/scene'
import { ViewerSDK } from '@/viewer-sdk-import-path'  // 实际路径 DESIGN 阶段待 IMPL 读 package.json 的 exports 确认
import ViewportOverlay from './ViewportOverlay.vue'

const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)
const sceneStore = useSceneStore()

let engine: SceneEngine | null = null
let sdk: ViewerSDK | null = null

function setupSceneEngine() {
  if (!canvasRef.value || !containerRef.value) return
  canvasRef.value.style.display = ''  // 恢复可见（三组清理点 B: 每帧循环重启）
  engine = new SceneEngine(canvasRef.value, containerRef.value)
  engine.start()
}

function teardownSceneEngine() {
  engine?.dispose()  // SceneEngine.dispose() 应停 rAF + removeEventListener (EV-002 三组)
  engine = null
}

async function setupViewerSDK(url: string) {
  if (!containerRef.value) return
  if (canvasRef.value) canvasRef.value.style.display = 'none'  // 让位给 SDK append 的 canvas
  sdk = new ViewerSDK()
  await sdk.init({
    container: containerRef.value,
    mode: 'creative',
    sceneUrl: url,
    interactionRef: 'none',  // DESIGN 待定: creative 模式不需要 dialogRef，确认最小必传字段
  })
  sdk.animate()  // EV-001！
}

function teardownViewerSDK() {
  sdk?.dispose()
  sdk = null
  // SDK 自己 append 的 canvas 在 dispose 时应被清理，但防御性补一次：
  if (containerRef.value) {
    containerRef.value.querySelectorAll('canvas').forEach(c => {
      if (c !== canvasRef.value) c.remove()  // 只移除 SDK 的 canvas，保留预置的
    })
  }
}

onMounted(() => setupSceneEngine())

watch(
  () => sceneStore.sdkSceneUrl,
  async (url) => {
    try {
      if (url) {
        teardownSceneEngine()
        await setupViewerSDK(url)
      } else {
        teardownViewerSDK()
        setupSceneEngine()
      }
    } catch (e) {
      // sdk.init 失败兜底
      teardownViewerSDK()
      setupSceneEngine()
      sceneStore.unloadScene()  // 保持 store/DOM 一致
      // re-throw 让 OpenSceneUrlDialog 捕获（action 层已先 resolve 了 sdkSceneUrl 赋值，
      // 但 dialog 还在 await 中，watch 是同步触发但 setupViewerSDK 是 async）
      // 实际上 dialog 的 await store.loadSceneFromUrl 已 return，此处只能通过别的通道
      // → 改为 store 层增加 lastInitError 字段让 Dialog 拉取
      throw new LoadSceneError('SDK_INIT_ERROR', String(e), e)
    }
  },
)

onBeforeUnmount(() => {
  teardownSceneEngine()
  teardownViewerSDK()
})
</script>
```

> ⚠️ **IMPL 阶段需解决**: `sdk.init` 失败时如何把错误传回 Dialog（因 `loadSceneFromUrl` 已 resolve）。方案：
> - **方案 A（推荐）**：把 sdk.init 调用提前到 store action（不再是 Viewport 的 watch 内做 init），action 同时负责"加载 meta + 初始化 SDK"。这样错误自然抛给 Dialog。但会使 store 直接耦合 ViewerSDK 和 DOM（container 传递）。
> - **方案 B**：Viewport 保留 SDK 生命周期但新增 `sceneStore.lastInitError: LoadSceneError | null` 字段，Dialog 关闭前等一小段时间观察该字段。
>
> **DESIGN 决策**：**方案 A**。语义上 `loadSceneFromUrl` 的职责就是"把 URL 转为可渲染场景"，应覆盖 fetch + init 全链路。Viewport 的 watch 只负责响应式 DOM 切换，不做业务逻辑。
>
> **但 store 不应持有 DOM 引用** — 解决方式：由 Viewport 通过 `sceneStore.$onAction` 钩子或提供"container ref 供给者"模式。最终选择：
>
> **方案 C（最终采用）**：保持 store 纯数据层，不触碰 DOM；SDK 初始化仍在 Viewport 的 watch 内执行；**Dialog 关闭逻辑调整为"等 watch 完成"**：
> 1. 在 `sceneStore` 中新增 `async loadSceneFromUrl(url)` 只做 fetch + 解析 + 原子提交 `sdkSceneUrl`
> 2. Viewport watch 内 try-catch SDK init，失败时调 `sceneStore.unloadScene()`（此时 sdkSceneUrl 被清空）+ 写 `sceneStore.lastLoadError = LoadSceneError`
> 3. Dialog 在 `await store.loadSceneFromUrl` resolve 后，**再等一帧 `await nextTick()`** 让 watch 跑完，然后检查 `store.sdkSceneUrl != null && !store.lastLoadError` 判断最终成功

#### 3.4.3 Dialog 调用模式（修正后）

```ts
async function onConfirm() {
  loading.value = true
  errorMsg.value = ''
  try {
    await sceneStore.loadSceneFromUrl(url.value)
    await nextTick()  // 等 Viewport watch 跑完 SDK init
    if (sceneStore.lastLoadError) {
      errorMsg.value = formatLoadSceneError(sceneStore.lastLoadError)
      sceneStore.lastLoadError = null  // 清掉避免污染下次
      return
    }
    emit('update:visible', false)
  } catch (e) {
    errorMsg.value = formatLoadSceneError(e)
  } finally {
    loading.value = false
  }
}
```

对应 store 新增字段：`lastLoadError: LoadSceneError | null`

#### 3.4.4 unloadScene 原子性

```ts
unloadScene() {
  this.sdkSceneUrl = null
  this.meta = null
  this.objects = []
  this.lastLoadError = null  // 保留，清零
  // 注意：不清 recentUrls（那是历史，不应因卸载而丢失）
}
```

### 3.5 多端架构设计

N/A（单端：仅 H5 前端）

---

## 4. 影响评估

### 4.1 文件变更矩阵

| 文件 | 操作 | 行数估 | 风险 |
|---|---|---|---|
| `types/scene.ts` | 改 | +20 | 低（扩展只加不减） |
| `stores/scene.ts` | 改 | +120 | 中（新增 action + 错误类 + 原子逻辑） |
| `utils/metaParser.ts` | 新 | ~80 | 低（纯函数） |
| `components/dialogs/OpenSceneUrlDialog.vue` | 新 | ~150 | 低（标准模态框） |
| `components/layout/MenuBar.vue` | 改 | +15 | 低（加 2 项菜单） |
| `SplatStudio.vue` | 改 | +8 | 低（挂 Dialog） |
| `components/viewport/Viewport.vue` | 改 | +100 | **中**（双引擎生命周期是本次最复杂改动） |
| `components/panels/InspectorPanel.vue` | 改 | +25 | 低（加 v-else-if 分支） |

### 4.2 不变

- `packages/viewer-sdk/`（零改动）
- `packages/scene-operator-template/h5/src/pages/creative-viewer/`（零改动）
- SplatStudio 的其他组件（Toolbar / StatusBar / HierarchyPanel / ViewportOverlay 等）

### 4.3 测试数据依赖

- 用户提供的真实 URL（PRD § 7）：
  `https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/nobody/gs-viewer/models/showcase/acg_street/700k/acg_v2.json`

---

## 5. 技术决策记录（ADR）

### ADR-001: 双引擎互斥切换而非双 canvas 叠加

- **决策**：ViewerSDK 激活时销毁 SceneEngine；SceneEngine 激活时销毁 ViewerSDK
- **备选**：保留两个 canvas 用 `display` 切换（SceneEngine 内存小，rAF 停就行）
- **采纳理由**：
  1. ViewerSDK 的 rAF 和 EventListener 销毁更彻底，避免幽灵监听（EV-002）
  2. SceneEngine 自身 `dispose()` 已成熟，重建成本极低
  3. 栅格是占位状态，不需要持续保活
- **代价**：切换耗时多一次 new/dispose，但用户感知范围 < 1s，可接受

### ADR-002: Store action 采用"成功后一次性提交"模式

- **决策**：`loadSceneFromUrl` 失败时 store 状态不变，通过抛 `LoadSceneError` 传递错误
- **来源**：CLARIFY P0 澄清（用户选 B）
- **采纳理由**：避免"半加载"状态；Viewport watch 逻辑简化（只响应"真的变化"）

### ADR-003: SDK 生命周期归属 Viewport，但错误通过 store.lastLoadError 字段回流

- **决策**：store 不持有 DOM 引用；Viewport watch 做 SDK init；SDK init 失败回写 `store.lastLoadError` 并调 `unloadScene()`；Dialog 通过 `await nextTick()` 观察该字段
- **备选**：把 SDK init 搬到 store（需把 container ref 注入 store）
- **采纳理由**：保持 store 纯数据层、Viewport 持 DOM 的分层清晰；代价是 Dialog 需要等一帧 `nextTick`，但这是 Vue 标准做法

### ADR-004: LoadSceneError 内联 stores/scene.ts

- **决策**：不独立 `utils/loadSceneErrors.ts`
- **采纳理由**：错误类仅 1 个、定义 < 30 行，内联避免过度拆分；未来需要复用再抽取

### ADR-005: Viewport 保留预置 canvas + hide/show 切换

- **决策**：切换到 SDK 时 `canvasRef.style.display = 'none'`；切换回 SceneEngine 时恢复
- **备选**：切换时销毁预置 canvas 再重建（重 Vue 模板）
- **采纳理由**：display 切换最简单；预置 canvas 是 Vue 模板管理的，不随引擎切换销毁更清晰
- **防御**：teardownViewerSDK 时显式 `container.querySelectorAll('canvas')` 清理非预置的 canvas

---

## 6. 风险评估

### 6.1 风险清单

| ID | 类别 | 严重度 | 概率 | 描述 | 策略 | 应对措施 | 状态 |
|----|------|--------|------|------|------|---------|------|
| RISK-DA001 | dependency | medium | possible | 用户贴的 CDN URL 没配 CORS 头 / 证书过期 | mitigate | Dialog 错误分类文案 + 用户提供的测试 URL 已验证 CORS 正常 | open |
| RISK-DA002 | technical | medium | unlikely | sdk.init 失败时 store 与 DOM 一致性 | mitigate | ADR-003 方案 C 的 lastLoadError + unloadScene 兜底 | mitigated |
| RISK-DA003 | security | low | unlikely | 用户贴恶意 URL，meta.json 内容被 ViewerSDK 解析 | accept | meta.json 结构在本期只做宽松识别，不调用用户内容里的 URL 做二次加载（ViewerSDK 内部有自己的资源加载策略，超出本需求范围） | accepted |
| RISK-DA004 | performance | low | unlikely | 巨大 meta.json（>10MB）阻塞 UI | accept | 本期不做大小校验，超大 JSON 是边缘场景 | accepted |
| RISK-DA005 | integration | medium | possible | ViewerSDK append canvas 与预置 canvas 共存冲突 | mitigate | ADR-005 hide/show + teardownViewerSDK 显式清理非预置 canvas | mitigated |
| RISK-DA006 | integration | low | possible | 加载中用户再次点"打开" URL 导致并发 | mitigate | Dialog 的 loading 态禁用确定按钮 + 禁用输入；sdkSceneUrl 变化触发 watch 的过程中若再次 set 同值 watch 不触发（Vue 默认） | mitigated |
| RISK-DA007 | technical | low | unlikely | localStorage 在隐私模式/配额满时抛错 | mitigate | `pushRecentUrl` 写入用 try/catch 兜底，失败时仅内存维护本次会话的 recentUrls | mitigated |

### 6.2 风险矩阵

```
              概率
           likely | possible | unlikely
high    |   无    |   无     |   无
medium  |   无    | 🟡×3     |   🟢×1
low     |   无    | 🟢×2     |   🟢×1
```

**结论**：**0 个 high 风险**，无 needsUserDecision=true，**不需要在 Phase 07 末 HALT 报备**，直接流转 Phase 08。

### 6.3 需要用户决策的风险

**无**。所有风险已在设计阶段缓解或接受。

### 6.4 已缓解的风险

详见 § 6.1 status 列。

---

## 7. 经验记忆参考（强制落盘）

| 记忆 ID | 来源 | 本设计应用位置 |
|---|---|---|
| **EV-001** | 进化经验 | § 3.4.2 Viewport `setupViewerSDK` 内显式 `sdk.animate()`；ADR-001 依赖 dispose 彻底性 |
| **EV-002** | 进化经验 | § 3.4.2 三组清理点（加载/每帧/监听）在 `teardownSceneEngine` 和 `teardownViewerSDK` 中实现；`onBeforeUnmount` 双销毁 |
| **EV-003** | 进化经验 | 本层不涉及（FlyCamera 由 ViewerSDK 内部 lookAt） |
| **EV-004** | 进化经验 | § 6 盲区校准项：sdk.init 失败 / canvas 冲突 / 并发打开 / localStorage 容量 全部已入库 |
| **INIT-005** | 飞轮记忆 | 项目 H5 基于 Vue3+Vite+Pinia，本设计严格遵守 |
| **INIT-006** | 飞轮记忆 | viewer-sdk 通过 `new ViewerSDK().init(config)` 消费，本设计参照 creative-viewer 模式 |
| **LL-002** | 归档经验 | Vue scoped 穿透限制；Dialog 样式本期使用 scoped（不穿透子组件即可） |
| **归档 20260421-splat-studio-port** | 历史归档 | 后续建议直接落地（§ 1 背景） |
| **归档 20260422-创造模式** | 历史归档 | creative 模式签名；`init + animate + dispose` 三件套 |

---

## 8. 待 IMPL 阶段确认的最小集

1. **ViewerSDK 的 import 路径**：从 h5 项目 `package.json` 的 dependencies 或 workspace 别名查得（Phase 09 第一个任务）
2. **`SceneEngine.dispose()` 是否已覆盖三组清理点**：Phase 09 读 `engine/SceneEngine.ts` 确认；如未完全覆盖，在 Phase 10 补齐
3. **`interactionRef` 在 creative 模式下的最小必传值**：PRD 无明确要求；Phase 09 读 creative-viewer 或 viewer-sdk types 确认，若必传则取最简默认

以上 3 项**不是风险**，只是实施细节，IMPL 阶段第一个任务即可解决。

---

<!-- @changelog -->
| 版本   | 变更说明                                   | 关联                                          |
| v1.0.0 | 初始技术设计 + 风险评估                     | REQ: 20260422-splat-studio-meta加载          |
<!-- /@changelog -->

@author v_djlzhou
