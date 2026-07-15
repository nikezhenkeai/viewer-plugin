---
req_id: 20260422-splat-studio-meta加载
title: SplatStudio 接入 meta.json 加载（ViewerSDK 集成）
priority: P1
created_at: 2026-04-22T16:10:00+08:00
refined_at: 2026-04-22T16:27:00+08:00
author: v_djlzhou
keywords:
  - SplatStudio
  - meta.json
  - ViewerSDK
  - 双引擎切换
  - creative-mode
  - 场景加载
  - 层级树只读
related_archives:
  - 20260421-splat-studio-port
  - 20260422-创造模式
clarify_log: 02_clarify_log.md
---

# SplatStudio 接入 meta.json 加载（ViewerSDK 集成）— 精化版

> 本文档由 `01_init_prd.md` 合并 `02_clarify_log.md` 的澄清结论生成。
> 新增/修订内容用 `[澄清]` 前缀标注。

## 1. 背景与目标

### 1.1 背景

- 前序需求 `20260421-splat-studio-port` 完成了 SplatStudio UI 壳层从独立项目到 H5 monorepo 的移植，落地为路由 `/#/splat-studio`，当前使用本地 `SceneEngine`（Three.js 栅格占位）和 Mock 数据。
- 前序归档 `20260421-splat-studio-port` 第 8 节明确后续建议：**"若 SplatStudio 后续从 UI 原型走向真实业务接入，建议下一阶段优先替换 Mock 数据与场景加载逻辑。"** 本需求即该建议的落地。
- 前序需求 `20260422-创造模式` 已在 viewer-sdk 中完成 `mode='creative'` 能力（FlyCamera + 跳过 Character/NPC），SplatStudio 正好应使用该模式作为编辑器的底层引擎。

### 1.2 目标

将 SplatStudio 从"纯 UI 原型 + Mock"升级为"真实场景加载器"：
1. 支持通过 **meta.json URL** 动态加载真实高斯泼溅场景
2. 运行时从本地 `SceneEngine`（栅格占位）切换到 `ViewerSDK`（完整 3D 场景）
3. meta.json 的顶层节点以**只读**方式映射到场景层级树，作为未来编辑能力的可视锚点

### 1.3 非目标（本期不做）

- 不实现 meta.json 的**编辑/保存**（只读浏览）
- 不实现 Inspector 对 floor/prop 存量类型错误的修复（存量问题，保持现状）
- 不重构 `SceneEngine` 的本地栅格实现（作为"未加载"态的占位保留）
- 不做 creative 模式外的其他模式切换（固定 `mode='creative'`）
- 不做 meta.json 的 schema 校验（宽松解析，失败时给错误提示即可）

---

## 2. 用户角色与使用场景

| 角色 | 使用场景 |
|---|---|
| 内部开发者/编辑者 | 在 `/#/splat-studio` 中贴入一个 meta.json URL，加载真实高斯泼溅场景进行浏览和结构查看 |
| 场景制作 QA | 快速验证由外部工具导出的 meta.json 是否能被 viewer-sdk 正确渲染 |

**主流程**：
1. 进入 `/#/splat-studio`，看到本地 `SceneEngine` 栅格占位
2. 菜单栏 → 文件 → "打开场景 URL…"
3. 对话框弹出，输入 meta.json 的 URL（或点击"最近使用"列表回填）
4. 确认后：本地 SceneEngine 被销毁，ViewerSDK 接管 canvas，以 `mode='creative'` 加载场景
5. 左侧层级树显示 meta.json 解析出的只读节点（`gaussianSplatting` / `collision` / `terrain` / `lighting` / `camera`）
6. 点击层级节点，Inspector 显示只读的 JSON 内容
7. 可使用 FlyCamera（WASDQE + 左键旋转 + Shift 加速 + 滚轮缩放）自由漫游场景
8. 菜单栏 → 文件 → "关闭场景"：销毁 ViewerSDK，恢复本地 SceneEngine

**[澄清] 异常主流程（加载失败）**：
- 任一环节抛错（fetch / CORS / JSON 解析 / `sdk.init()`）→ store 状态保持不变 → Viewport 保持当前画面（未加载过就栅格；已加载过就继续显示旧场景）→ 对话框不关闭，输入框下方显示红字错误提示

---

## 3. 功能需求

### 3.1 类型层扩展（`types/scene.ts`）

- **描述**: 扩展 SceneObject 类型，新增只读 Meta 节点类型
- **用户故事**: 作为开发者，我希望层级树能容纳来自 meta.json 的只读节点，以便统一展示
- **优先级**: P0
- **验收标准**:
  - [ ] `SceneObjectBase.type` 支持 `'floor' | 'prop' | 'meta'` 三值
  - [ ] 新增 `MetaNodeObject { type: 'meta'; nodeKey: string; summary: string; raw: unknown }`
  - [ ] `SceneMeta` 宽松化，追加 `gaussianSplatting` / `collision` / `terrain` / `lighting` / `camera` 等可选顶层字段（用 `any` 兜底，不强耦合 viewer-sdk 私有类型）
  - [ ] 原有 `FloorObject` / `PropObject` 的字段和行为不动

### 3.2 Meta 解析工具（`utils/metaParser.ts`，新增）

- **描述**: 纯函数，把 meta.json 顶层字段映射为 `MetaNodeObject[]`
- **用户故事**: 作为开发者，我希望解析逻辑是纯函数，以便独立单测和复用
- **优先级**: P0
- **验收标准**:
  - [ ] 导出 `parseMetaToObjects(meta: SceneMeta): MetaNodeObject[]`
  - [ ] 无副作用，不修改入参
  - [ ] 识别 5 个已知顶层 key：`gaussianSplatting`、`collision`、`terrain`、`lighting`、`camera`
  - [ ] 为每个已存在的 key 生成一个 `MetaNodeObject`，`summary` 基于内容生成（如 `gaussianSplatting.models?.length ? '${N} 个模型' : '无模型'`，`collision.enabled ? '已启用' : '已禁用'`）
  - [ ] 未识别的顶层 key 不处理（保持简洁）
  - [ ] 每个节点 `id` 稳定可复现（建议用 `nodeKey` 或 `meta-${nodeKey}`）

### 3.3 Store 扩展（`stores/scene.ts`）

- **描述**: 新增 URL 加载 action 和双引擎切换信号
- **用户故事**: 作为组件层，我通过 store 的响应式状态驱动 Viewport 切换引擎
- **优先级**: P0
- **验收标准**:
  - [ ] 新增 state：`sdkSceneUrl: string | null`（null = 未加载；有值 = 已加载）
  - [ ] 新增 state：`recentUrls: string[]`（localStorage key `splat-studio:recent-urls`，上限 10 条，去重置顶）
  - [ ] 新增 state：`meta: SceneMeta | null`（存放原始解析结果）
  - [ ] 新增 action `async loadSceneFromUrl(url: string): Promise<void>`
  - [ ] 新增 action `unloadScene(): void`：清空 `objects/meta/sdkSceneUrl`
  - [ ] 新增 action `pushRecentUrl(url: string): void`：去重 + 置顶 + 截断 + 持久化
  - [ ] 保留原 `loadScene()` Mock 方法，添加 `@deprecated` 注释但不迁移

#### **[澄清] 3.3.1 `loadSceneFromUrl` 错误传递与提交模式**

采用 **"先获取并校验成功后一次性提交"** 模式，**失败时 store 状态保持不变**：

```ts
async loadSceneFromUrl(url: string): Promise<void> {
  // 1. 预取 + 校验（任一步失败立即抛出，不触碰 state）
  const response = await fetch(url)
  if (!response.ok) {
    throw new LoadSceneError('HTTP_ERROR', `HTTP ${response.status}`)
  }
  let meta: SceneMeta
  try {
    meta = await response.json()
  } catch (e) {
    throw new LoadSceneError('JSON_PARSE_ERROR', 'URL 返回内容不是合法 JSON')
  }

  // 2. 成功后一次性提交（原子赋值）
  this.meta = meta
  this.objects = parseMetaToObjects(meta)
  this.sdkSceneUrl = url
  this.pushRecentUrl(url)
}
```

**错误类型枚举**（供对话框分类展示，对应 PRD § 4.3）：
| 错误类型 | 触发条件 | 对话框文案 |
|---|---|---|
| `CORS_ERROR` | fetch 抛 TypeError（无 CORS 头） | "URL 跨域失败，请确认服务端已配置 CORS 头" |
| `NETWORK_ERROR` | fetch 抛其他 TypeError / 网络异常 | "网络请求失败" |
| `HTTP_ERROR` | response.ok === false | "URL 不可达（HTTP {status}）" |
| `JSON_PARSE_ERROR` | response.json() 抛错 | "URL 返回内容不是合法 JSON" |
| `SDK_INIT_ERROR` | Viewport 内 `sdk.init()` 抛错 | "场景加载失败，请检查 meta.json 内容" |

**对话框侧的调用模式**：
```ts
try {
  await sceneStore.loadSceneFromUrl(url)
  emit('update:visible', false)
} catch (e: unknown) {
  errorMsg.value = formatLoadSceneError(e)  // 根据错误类型映射文案
}
```

**关键约束**：
- action 不做 try/catch 兜底，抛错给调用方
- store 内的 `sdkSceneUrl` / `meta` / `objects` 在失败时**保持原值**，不出现"半加载"状态
- Viewport watch 只在 `sdkSceneUrl` **真的变了**时才切换引擎，不处理中间态

### 3.4 URL 输入对话框（`components/dialogs/OpenSceneUrlDialog.vue`，新增）

- **描述**: 收集用户输入的 meta.json URL
- **用户故事**: 作为用户，我希望有一个简洁的对话框让我贴入 URL 并能看到最近使用过的地址
- **优先级**: P0
- **验收标准**:
  - [ ] 受控组件：`v-model:visible`
  - [ ] 内容结构：URL 输入框 + "最近使用" 列表（可点击回填）+ 确定/取消按钮
  - [ ] 点击确定 → 调 `sceneStore.loadSceneFromUrl(url)`，成功则关闭，失败则在输入框下方显示红字错误（区分 CORS / HTTP / JSON 解析 / 网络错误）
  - [ ] 点击取消 / ESC → 直接关闭，不触发加载
  - [ ] 加载中态：按钮置 loading + 禁用输入

### 3.5 MenuBar 触发（`components/layout/MenuBar.vue`）

- **描述**: "文件" 菜单新增两个菜单项
- **优先级**: P0
- **验收标准**:
  - [ ] "文件" 菜单新增 `打开场景 URL…` → emit `open-scene-url` 事件
  - [ ] "文件" 菜单新增 `关闭场景` → 仅当 `sceneStore.sdkSceneUrl != null` 时可点击；点击后调 `sceneStore.unloadScene()`
  - [ ] 菜单项位置与已有菜单结构视觉协调

### 3.6 SplatStudio 挂载对话框（`SplatStudio.vue`）

- **描述**: 挂载对话框组件并桥接事件
- **优先级**: P0
- **验收标准**:
  - [ ] 挂载 `<OpenSceneUrlDialog v-model:visible="showOpenDialog" />`
  - [ ] 监听 MenuBar 的 `open-scene-url` 事件 → `showOpenDialog = true`

### 3.7 Viewport 双引擎切换（`components/viewport/Viewport.vue`）

- **描述**: 根据 `sceneStore.sdkSceneUrl` 在本地 SceneEngine 与 ViewerSDK 之间互斥切换
- **用户故事**: 作为用户，我希望切换引擎时画面无残影、无多 canvas 残留
- **优先级**: P0
- **验收标准**:
  - [ ] `watch(() => sceneStore.sdkSceneUrl, ..., { immediate: true })`
  - [ ] URL 从 null → 有值：销毁 SceneEngine、清空容器 DOM、new ViewerSDK、await `sdk.init({ mode: 'creative', sceneUrl: url })`、**显式调用 `sdk.animate()`**（见 § 5.4 EV-001）
  - [ ] URL 从有值 → null：销毁 ViewerSDK、清空容器 DOM、重建 SceneEngine 栅格占位
  - [ ] 任意时刻只有一个引擎持有 canvas
  - [ ] `onUnmounted` 中销毁两个引用并置 null
  - [ ] 容器切换时显式清理 DOM，避免多 `<canvas>` 叠加
  - [ ] **[澄清] `sdk.init()` 抛错时**：catch 异常并通过"沉默回滚"策略——因 store 未变 `sdkSceneUrl` 保持有值，此时应在 catch 分支内调 `sceneStore.unloadScene()` 让 store 与 DOM 一致，并 re-throw 给上游对话框。**注意**：这是 Viewport watch 内部的兜底处理，正常情况下 `loadSceneFromUrl` 已先校验 fetch/JSON，`sdk.init` 错误是少数情况

#### **[澄清] 3.7.1 容器 DOM 形态待 DESIGN 阶段确定**

- PRD 编写时无法断定 `Viewport.vue` 当前 SceneEngine 是挂在 `<canvas>` 还是 `<div>` 容器上
- **DESIGN 阶段 (Phase 06) 必须读取以下文件**后在技术设计中固化 DOM 切换方案：
  - `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue`
  - `SceneEngine` 类定义（从 Viewport.vue 的 import 语句定位）
  - `packages/viewer-sdk/src/sdk/index.ts`（用户已授权，确认 ViewerSDK 的 canvas append 方式）
- 读完后需在 `04_design_tech-design.md` 中明确写出：
  - (a) 当前容器 DOM 形态（canvas 直挂 / div 容器）
  - (b) 切换时的 DOM 操作步骤清单
  - (c) 是否需要调整 Viewport.vue 的模板结构

### 3.8 Inspector 只读分支（`components/panels/InspectorPanel.vue`）

- **描述**: 为 `type === 'meta'` 新增只读展示分支
- **优先级**: P0
- **验收标准**:
  - [ ] 新增 `v-else-if="selected?.type === 'meta'"` 分支
  - [ ] 展示 `nodeKey`、`summary`、`<pre>JSON.stringify(raw, null, 2)</pre>`
  - [ ] 不提供任何可编辑控件（纯只读）
  - [ ] 原有 `floor` / `prop` 分支一行不动（避免触碰存量 TS 错误）

---

## 4. 非功能需求

### 4.1 性能

- meta.json 解析必须是纯函数，不做 IO，首次调用 < 10ms（单元测试可验证）
- 引擎切换总耗时（含 fetch + init + animate 首帧）目标 < 3s（依赖网络，不做硬约束，但 UI 要有 loading 态）

### 4.2 兼容性

- 保留既有 Mock `loadScene()` 不动，不影响 `/#/splat-studio` 原有 UI 展示
- `types/scene.ts` 的扩展必须向后兼容，不破坏现有 `FloorObject` / `PropObject` 使用方

### 4.3 健壮性 [澄清细化]

**错误分类与提示**（与 § 3.3.1 错误类型枚举一一对应）：

| 错误类型 | 触发条件 | 对话框文案 |
|---|---|---|
| `CORS_ERROR` | fetch 抛 TypeError（无 CORS 头） | "URL 跨域失败，请确认服务端已配置 CORS 头" |
| `NETWORK_ERROR` | fetch 抛其他 TypeError / 网络异常 | "网络请求失败" |
| `HTTP_ERROR` | response.ok === false | "URL 不可达（HTTP {status}）" |
| `JSON_PARSE_ERROR` | response.json() 抛错 | "URL 返回内容不是合法 JSON" |
| `SDK_INIT_ERROR` | Viewport 内 `sdk.init()` 抛错 | "场景加载失败，请检查 meta.json 内容" |

**健壮性额外约束**：
- 任何错误都不污染 store 状态（§ 3.3.1 保证）
- Viewport 切换的 try/catch 必须在 `sdk.init()` 失败时调用 `sceneStore.unloadScene()` 保持 store/DOM 一致
- 对话框错误展示不自动关闭，用户可修正 URL 后重试

### 4.4 内存

- 引擎切换时必须显式销毁上一个引擎（SceneEngine / ViewerSDK）并置 null，避免内存泄漏
- localStorage 的 recentUrls 上限严格 10 条

---

## 5. 约束与假设

### 5.1 硬约束

1. **固定 `mode='creative'`**：ViewerSDK 初始化时传入 `{ mode: 'creative', sceneUrl }`，不提供模式切换 UI
2. **不触碰 viewer-sdk / creative-viewer**：改动范围严格限制在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内
3. **meta.json 节点只读**：MetaNodeObject 没有 position/rotation/scale/visible 等可编辑字段，Inspector 仅展示 JSON
4. **单向数据流**：ViewerSDK 内部状态变化不回流到 SplatStudio 的层级树（ViewerSDK 是"黑盒"引擎）
5. **[澄清] Store 原子性**：`loadSceneFromUrl` 失败时 store 状态不变，不出现"半加载"

### 5.2 技术假设

- `new ViewerSDK(container).init({ mode, sceneUrl })` 能直接接受外部 URL 作为 sceneUrl（DESIGN 阶段通过用户已授权的 `packages/viewer-sdk/src/sdk/index.ts` 精读签名验证）
- ViewerSDK 会自己在 container 内 append canvas；SceneEngine 销毁后需要清空 container DOM 再实例化 ViewerSDK，避免多 canvas
- meta.json 的 5 个已知顶层 key 结构由外部工具产出，本期只做宽松识别，不做 schema 校验

### 5.3 存量遗留（本次不处理）

- `InspectorPanel.vue` 访问 `selected.category` 但 `FloorObject/PropObject` 未定义该字段，属存量 TS 错误，本期不修
- `stores/scene.ts` 的 `loadScene()` Mock 方法保留，加弃用注释，不迁移调用方

### 5.4 核心进化经验（必须遵守）

- **EV-001 (high)**: `sdk.init()` 不会自动启动渲染循环，**必须显式调用 `sdk.animate()`**（验收标准见 § 3.7）
- **EV-002 (high)**: 双引擎分流必须覆盖三组清理点：加载阶段 / 每帧循环 / 全局监听
- **EV-003 (medium)**: FlyCamera 由 ViewerSDK 内部负责 lookAt，本层不管
- **EV-004 (medium)**: DESIGN 阶段主动加载风险盲区清单做反向校准

---

## 6. 影响范围

### 6.1 涉及模块

**全部集中在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内**

| 文件 | 操作 | 说明 |
|---|---|---|
| `types/scene.ts` | 改 | 类型扩展 |
| `stores/scene.ts` | 改 | 新增 action 和 state |
| `utils/metaParser.ts` | 新 | 纯函数解析工具 |
| `components/viewport/Viewport.vue` | 改 | 双引擎切换 |
| `components/layout/MenuBar.vue` | 改 | 菜单项 |
| `components/dialogs/OpenSceneUrlDialog.vue` | 新 | URL 对话框 |
| `components/panels/InspectorPanel.vue` | 改 | meta 分支 |
| `SplatStudio.vue` | 改 | 挂载对话框 |

**[澄清] 可能新增的错误类型文件**：`utils/loadSceneErrors.ts`（可选）— 用于定义 `LoadSceneError` 类和错误类型枚举。DESIGN 阶段可决定内联到 `stores/scene.ts` 还是独立文件。

### 6.2 不涉及

- `packages/viewer-sdk/`（零改动）
- `packages/scene-operator-template/h5/src/pages/creative-viewer/`（零改动）
- 数据库 / 后端 / CI（N/A）

---

## 7. 开放问题

- [x] **[AI 推断] 优先级 = P1**：用户 ACCEPT 未修正，维持 P1。
- [x] **ViewerSDK 的 canvas 所有权模式**：用户已授权精读 `packages/viewer-sdk/src/sdk/index.ts`。DESIGN 阶段直接读取。
- [x] **meta.json 测试样例 URL**：
  `https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/nobody/gs-viewer/models/showcase/acg_street/700k/acg_v2.json`
- [x] **"最近使用" 条数上限 10**：默认 10 条（用户未否定，视为 ACCEPT）
- [x] **[CLARIFY-P0] 加载失败的引擎状态回滚**：已澄清为 **方案 B（成功后一次性提交）**
- [x] **[CLARIFY-P1] Viewport 容器 DOM 形态**：已澄清为 **方案 C（DESIGN 阶段读源码确定）**

---

## 8. 知识库参考

> 以下信息来自项目记忆与历史归档，供 DESIGN 阶段必读。

### 8.1 强相关历史归档

- **REQ-20260421-splat-studio-port**（前序）：完成了 SplatStudio UI 壳层移植，建立了路由/组件/Store/Tailwind 基础。本次在其基础上做业务对接。
- **REQ-20260422-创造模式**（前序）：viewer-sdk 已支持 `mode='creative'`，包含 FlyCamera 控制器。本次直接复用该模式，**无需对 viewer-sdk 再做任何修改**。

### 8.2 必须遵守的踩坑经验

- **EV-001 (high)**: `sdk.init()` 不会自动启动渲染循环，**必须显式调用 `sdk.animate()`**。漏调症状：页面加载完成但 canvas 永远黑屏，无任何错误日志。
  → 本 PRD § 3.7 已明确写入验收标准。

- **EV-002 (high)**: 多模式/双引擎分流设计必须覆盖**三组问题**：
  1. **加载阶段**（本次：Viewport watch sdkSceneUrl 切换）
  2. **每帧循环**（本次：ViewerSDK 接管 animate 后，本地 SceneEngine 的 requestAnimationFrame 必须停掉）
  3. **全局监听**（本次：SceneEngine 的键盘/鼠标/resize listener 必须 removeEventListener；ViewerSDK 卸载时同理）
  → DESIGN 阶段必须在双引擎切换流程图中标注这 3 个清理点，避免只清理其中一项导致幽灵事件。

- **EV-003 (medium)**: FlyCamera 要求相机在构造前 `camera.lookAt(target)`。
  → 本需求由 ViewerSDK 内部负责，不关心，但提示 DESIGN 注意场景初始视角可能需要通过 meta.json 的 `camera` 字段驱动。

- **EV-004 (medium)**: DESIGN 阶段应主动加载"风险盲区清单"做反向校准。
  → 本需求的**高盲区候选**：① ViewerSDK canvas append 策略；② CORS；③ localStorage 容量 / 隐私模式回退；④ 引擎切换中途用户再次点"打开" 的并发；⑤ **[新增 from CLARIFY]** `sdk.init()` 失败时 store 与 DOM 的一致性恢复。

### 8.3 相关项目约定

- **INIT-005**: H5 演示应用基于 Vue3 + Vite + Pinia，与 viewer-sdk 是 workspace 引用
- **INIT-006**: viewer-sdk 数据流：消费方 → EventManager → SceneManager → 各子 Manager
- **CONV-001**: Node.js >= 22.0.0，项目根 `.nvmrc` 管理

### 8.4 前序归档建议的直接落地

来自 `20260421-splat-studio-port` 第 8 节后续建议：
> *"若 SplatStudio 后续从 UI 原型走向真实业务接入，建议下一阶段优先替换 Mock 数据与场景加载逻辑。"*

本 PRD 即该建议的实现。

---

<!-- @changelog -->
| 版本   | 变更说明                                       | 关联                                          |
| v1.0.0 | 初始 PRD                                       | REQ: 20260422-splat-studio-meta加载          |
| v1.1.0 | CLARIFY 精化：错误传递模式 + DOM 形态待 DESIGN | CLARIFY: 02_clarify_log.md                   |
<!-- /@changelog -->

@author v_djlzhou
