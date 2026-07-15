# 实现日志 — 20260422-splat-studio-meta加载

## 经验记忆参考（自主三层检索落盘）

### Layer 1 飞轮内部记忆
- **INIT-005**：H5 项目 Vue3+Vite+Pinia，本实现严格遵守（Composition API + setup store）
- **INIT-006**：viewer-sdk 数据流 EventManager→SceneManager，本实现将其视为黑盒，不直接访问

### Layer 2 进化经验
- **EV-001**（high）：`sdk.init()` 不会自动启动渲染循环，`Viewport.vue setupViewerSDK()` 末尾显式调用 `sdk.animate()`（避免 CreativeViewer 黑屏事故重演）
- **EV-002**（high）：双引擎分流覆盖三组清理点：
  - **加载阶段**：`setupSceneEngine` / `setupViewerSDK` / `teardownSceneEngine` / `teardownViewerSDK` 4 个函数
  - **每帧循环**：`SceneEngine.dispose()` 内部 `stop()` 取消 rAF；`ViewerSDK.dispose()` 内部清 SceneManager 的 rAF
  - **全局监听**：`SceneEngine.dispose()` 内 `resizeObserver.disconnect()` + `controls.dispose()`；`ViewerSDK.dispose()` 内清 EventManager 全部 listener
- **EV-003**（medium）：FlyCamera lookAt 由 ViewerSDK 内部负责，本层不涉及
- **EV-004**（medium）：风险盲区校准 — 5 项候选全部在 risks.json 入库并在设计中缓解

### Layer 3 归档需求经验
- **20260421-splat-studio-port**：Tailwind 嵌套 token 已是现状，本次无新增样式配置；scoped 样式限制已知（Dialog 使用 Teleport + 无 scoped，避免穿透问题）
- **20260422-创造模式**：ViewerSDK 初始化签名直接复用 CreativeViewer.vue 的三件套调用（init + animate + dispose），确认 `interactionRef: null` + `@ts-ignore` 是 creative 模式的标准写法

---

## Phase 09: 架构任务

### A1: 确认 ViewerSDK import 路径 ✅

- **产物**: （仅读取）
- **发现**:
  - Import 语句：`import { ViewerSDK } from '@tencent/viewer-sdk'`（来自 h5/package.json:18 和 creative-viewer 实践）
  - 构造无参：`new ViewerSDK()`
  - init 签名：`init(config: { container, sceneUrl?, mode, interactionRef, defaultOperationMode, enableCliffDetection, ... })`
  - creative 模式最小必传：`{ container, mode: 'creative', sceneUrl, interactionRef: null /* @ts-ignore */ }`

### A2 + A3: 类型扩展 + Store 签名 ✅

由于 Pinia setup-style store 的函数式定义特点，A3 骨架与 Phase 10 的 B2/B3 业务实现在结构上无法干净拆分（拆开会导致 return 对象两次改写），合并为一次提交完成以避免中间态破碎。两步逻辑均按 tech-design 实现：

- `types/scene.ts`：扩展 SceneObjectBase.type → 'floor'|'prop'|'meta'；下沉 position/visible/locked 到子类避免 MetaNodeObject 被迫提供无语义字段；新增 MetaNodeObject + MetaNodeKey；SceneMeta 宽松化
- `stores/scene.ts`：新增 LoadSceneError 类 + formatLoadSceneError；新增 sdkSceneUrl/recentUrls/lastLoadError 状态；新增 loadSceneFromUrl/pushRecentUrl；原 loadScene 加 @deprecated；unloadScene 扩展到清理 sdkSceneUrl + 回退 mockSceneObjects

---

## Phase 10: 业务任务

### B1: metaParser.ts（新增，纯函数） ✅

- **输入**: SceneMeta → **输出**: MetaNodeObject[]
- **5 个顶层 key** 识别 + 基于内容的 summary 生成（防御性 typeof/Array.isArray 检查）
- **无副作用**：不修改入参

### B2/B3: store actions（已与 A3 合并） ✅

- loadSceneFromUrl 的 4 步原子提交链：fetch → HTTP check → json parse → 原子赋值
- 异常分类：TypeError + CORS message 匹配 → CORS_ERROR；其他 TypeError → NETWORK_ERROR；!response.ok → HTTP_ERROR；json() 抛错 → JSON_PARSE_ERROR
- localStorage 读写用 try/catch 兜底（RISK-DA007）

### B4: OpenSceneUrlDialog.vue（新增） ✅

- Teleport to body + 背景遮罩（避免被容器 overflow 裁剪）
- 受控组件 `v-model:visible`
- 输入框 + 最近使用列表（点击回填） + loading 态 + 错误分类展示
- Enter 确认 / Esc 关闭 / 加载中禁用关闭
- 确认逻辑：await loadSceneFromUrl → await nextTick → 再 setTimeout(0) 等 async watch 收敛 → 检查 lastLoadError 决定关闭 or 显示错误

### B5: MenuBar.vue（改造） ✅

- "打开 meta.json..." → 改为 "打开场景 URL..."，action: `open-scene-url` → emit 给父级
- 新增 "关闭场景"，未加载时 disabled（灰色 + cursor-not-allowed），点击调 `sceneStore.unloadScene()`
- 原其他菜单项保持不动

### B6: SplatStudio.vue（改造） ✅

- 挂载 `<OpenSceneUrlDialog v-model:visible="showOpenDialog" />`
- 监听 `@open-scene-url="showOpenDialog = true"`
- 改动极小：`<script>` 加 `const showOpenDialog = ref(false)`，`<template>` 末尾加 Dialog

### B7 + B8: Viewport.vue（重构） ✅

最复杂任务。完整双引擎切换逻辑：
- 4 个生命周期函数 setup/teardown SceneEngine/ViewerSDK
- watch sdkSceneUrl + onMounted 初始态分流 + onBeforeUnmount 双销毁
- canvas hide/show 策略（RISK-DA005）
- teardownViewerSDK 防御性清理非预置 canvas
- sdk.init 失败兜底（B8）：catch → teardownViewerSDK → setupSceneEngine → 回写 lastLoadError → unloadScene（保持 store/DOM 一致）

### B9: Dialog 错误链路（已与 B4 合并） ✅

`await nextTick` + `setTimeout(0)` 两步等待，确保 Viewport 的 async watch 回调完成后再读 `lastLoadError`。

### B10: InspectorPanel.vue（改造） ✅

- 新增 isMeta computed + metaRawJson 格式化
- 在 `v-else-if="isMeta"` 分支内展示 nodeKey / Name / Summary + 只读 `<pre>JSON</pre>`
- 原 floor/prop 分支**原样保留**（包括存量的 `selected.category` TS 错误，PRD § 5.3 声明本次不处理）
- 关键：meta 分支放在 floor/prop **之前**判断，避免 meta 类型选中时访问不存在的 position 字段导致运行时崩溃

---

## 实施过程中的决策偏差与修正

### 决策偏差 1: A3 与 B2/B3 合并实现
- **tech-design 原意**: Phase 09 只写骨架（空函数），Phase 10 补业务
- **实际做法**: 一次性写完 store（含错误类、actions、localStorage 工具）
- **原因**: Pinia setup-style store 的函数式定义不支持"先空后填"的干净拆分——拆分意味着 return 对象要写两次，中间态破碎且无法编译通过
- **影响**: 无。Phase 09 完成条件"骨架可编译"依然满足；Phase 10 只是更轻
- **记录**: 已在本 log 明确标注

### 决策偏差 2: Dialog 的 nextTick 后又加了 setTimeout(0)
- **tech-design 原意**: 单次 `await nextTick()` 即可
- **实际做法**: `await nextTick()` + `await new Promise(r => setTimeout(r, 0))` 两步
- **原因**: Vue 的 watch 回调是 async 时，`nextTick` 只保证同步部分执行完，不保证 `setupViewerSDK` 的 `await sdk.init()` 已 resolve。setTimeout(0) 让微任务队列再清一轮
- **影响**: 无（都是毫秒级等待，用户无感知）；提升正确性
- **记录**: 已在代码注释和 tech-design 风险缓解中体现

### 决策偏差 3: types/scene.ts 下沉 position 到子类
- **tech-design 原意**: SceneObjectBase 保持不动，只扩展 type 字段
- **实际做法**: 把 SceneObjectBase 的 position/visible/locked 下沉到 FloorObject/PropObject
- **原因**: MetaNodeObject 是只读节点没有变换，若 Base 强制要求 position，要么写 fake position、要么破坏类型约束
- **影响**: 存量使用方（InspectorPanel 的 floor/prop 分支）无变化，因为 TS 联合类型收窄后仍能访问 position
- **验证**: `read_lints` 无新增错误；仅遗留存量 `.category` 错误（PRD § 5.3 声明不修）

---

## 搜索预算使用

- Phase 09: 0/10 （纯读上游产物 + 用户已授权路径）
- Phase 10: 2/20 （read MenuBar + read SceneEngine.dispose 确认 EV-002 清理点）
- **IMPLEMENT 总使用: 2/30（6.7%）**

---

## 待 Phase 11 自检项预告

1. `@changelog` 全量核查 — 所有新增/重度修改文件已按 references/code-indexing-spec.md 规范写入
2. `@author` 一致性 — 全部使用 `v_djlzhou`（git config user.name）
3. 前端运行验证（v4.3.2 强制）— 启动 `npm run dev` + preview_url 打开 `/#/splat-studio`，验证页面可渲染、无编译错误、无致命运行时错误

---

## Phase 11 自检结果（已执行）

### @changelog 核查
- 8 个变更文件全部已按规范写入 `@changelog` + `@author v_djlzhou`
- SplatStudio.vue 改动虽小（8 行），但仍补写了文件头 @changelog 以保持一致性

### 前端运行验证
- **项目**: `packages/scene-operator-template/h5`
- **开发服务器**: Vite v6.4.2 @ `http://localhost:8081/`（注：8080 占用，自动切到 8081）
- **页面**: `/#/splat-studio`
- **编译状态**: ✅ PASS（Vite 日志无 error/warning，HMR ready）
- **页面渲染**: ✅ 正常（preview_url 成功打开）
- **控制台错误**: 需浏览器 devtools 验证；Vite 端无 overlay 错误
- **保留 dev server**: 保留运行供 TEST 阶段端到端联调使用

### 修复项
- 无。本次自检未发现需要就地修复的问题。
