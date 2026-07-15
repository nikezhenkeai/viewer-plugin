# viewer-sdk `program-module` 微前端插件系统设计

> **状态**：ready（等待执行）
> **TAPD 需求单**：[1070211994135786420](https://tapd.woa.com/tapd_fe/70211994/story/detail/1070211994135786420)
> **负责人**：v_djlzhou
> **优先级**：High
> **创建时间**：2026-07-03
> **系统权威 plan 副本**：`~/Library/Application Support/CodeBuddy CN/User/globalStorage/tencent-cloud.coding-copilot/plans/3614eed613be41c8aff32ec4943fe153/plan.md`
>
> **决策历史（6 轮）**：
> 1. program 基本机制（沙箱 B 中隔离 / UI A ShadowRoot / API A capability / meta A 扁平 programs）
> 2. 微前端页面 & 通信（页面 C 混合 / 跳转 C 混合 / 通信 C 三通道）
> 3. qiankun 装载机制澄清（UMD + Proxy Realm + ShadowRoot 而非 iframe）
> 4. Tab-like 推翻 → 多 program 并列同屏
> 5. 外部真跳转（B 新 tab / A 完全放开 / C navigation.open 多态 / D _self 资源清理钩子）
> 6. 示例 program 具体化（官方基础 UI + 第三方背包玩法闭环）
>
> **历史草稿快照**（供回溯）：`viewer-sdk-program-module-design_3357699a(未完成).md` / `_7435a906(未完成).md` / `_e4378efd(未完成).md`

---

## 产品概述

在 viewer-sdk 中新增 `program-module` 微前端插件系统（独立于 `scene-viewer` 核心），承载「玩法脚本 + UI 页面」类扩展。类 single-spa 的 UMD 装载模型 + 独立 Proxy Realm 沙箱 + ShadowRoot 4-tier UI 分层；官方 program 走「组件树 + 内部 hash 路由 + 独占浏览器 back 键联动」，第三方 program 走「页面对象注册 + 各自独立页面栈」；多 program 并列同屏共存互不遮挡；program 间通过 capability token API / EventBus / SharedState 三通道受控通信；`navigation.open` 多态支持内部页面跳转与外部真跳转（新 tab）。**首版随 SDK 编译 2 个示例 program：官方基础 UI program（返回/全屏/加载条/Debug）和第三方 backpack program（场景放置物品+靠近提示+E 键拾取+背包弹窗）**。

## 核心功能

### 1. Program 加载与生命周期

- meta.json 新增 `programs: Record<string, ProgramEntry>`，官方固定 key `official`
- **新增 `builtin://` 协议**：`mainJS: "builtin://official"` 时走内置解析器，import 编译好的模块，不发网络请求；SDK 自带 zero-config 默认体验
- **新增 `params` 字段**：manifest 可透传 program 配置（如 backpack 的物品列表），program 与配置解耦
- 生命周期：`load` → `parseManifest` → `allocateCapabilities` → `createRealm` → `mount(shadowRoot)` → `init(ctx, params)` → `dispose`（`init` 延迟至 `onSceneReady`）
- 每 program 独立 try-catch，崩溃事件广播

### 2. 中隔离 Proxy Realm 沙箱

- 每 program 独立 realm，`globalThis`/`window` 替换为 `IProgramContext`
- 只读暴露 `THREE` + 白名单 window 原生 API（复制自 `sandbox/index.ts` 的 `NEED_BIND_TO_WINDOW`）
- 跨 program 只能走 `ctx.program('name').call(method, args)`
- **注意**：`builtin://` 程序仍走同一 realm 沙箱（不走 fetch，但仍受 capability/隔离约束），保证 samples 验证完整链路

### 3. Capability Token 授权

- manifest 声明 `exposedApi`（含隐式 `__page.<pageId>`）+ `requires` + `acl`
- 加载期 `CapabilityBroker` 校验并颁发 token；官方享 `acl:'*'` + 全局隐式 token
- dispose 时 token 失效

### 4. 混合页面模型

- **官方**：组件树 + 内部 hash 路由（`ctx.router.push('/inventory')` → 主 URL `#/program/official/inventory`）
- **第三方**：页面对象注册（`ctx.pages.register(pageId, { render(root, params), dispose? })`），被拉起时只切自己 ShadowRoot
- 每 program 独立页面栈（内存态）
- `manifest.mainPage` 预留 iframe 通道字段，首版不实现

### 5. Navigation API（多态：内部页面跳转 + 外部真跳转）

- 内部：`sdk.navigation.open(programId, pageId?, params?)` 走 capability 校验
- 外部：`sdk.navigation.open(url)` → `window.open(url, '_blank', 'noopener,noreferrer')`
- 首参区分：先查 Registry，否则 `new URL()` 解析，都不匹配抛 `NavigationError`
- 权限完全放开；`target: '_self'` TS 签名保留，首版按 `_blank` + warn 兜底
- `close()` 关闭调用者当前页；`back(programId?)` 默认回退调用者栈

### 6. 浏览器 back 键

- 仅官方 program 与 URL 双向绑定；浏览器 back → 驱动官方 `router.back`
- 第三方 back 只能显式 API 触发，不进 URL

### 7. EventBus + SharedState 双通信通道

- EventBus topic 强制 programId 前缀，可选 `sourceAcl`
- SharedState key 命名空间前缀，跨命名空间读透明、写走 capability

### 8. UI 层级 & 4-tier + 多 program 并列同屏

- `#ui-layer-root` 挂 canvas 之上；4-tier：`official-hud`(100-299) / `official-page`(300-499) / `thirdparty`(500-899) / `overlay`(900-999)
- 每 program 独立 ShadowRoot，一直挂载 & visible，program 自主 `ctx.ui.hide()/show()`
- program ShadowRoot 根节点默认透明（`position:fixed;inset:0;pointer-events:none`），program 自控填充区域

### 9. 与现有 thirdparty 并存

- `ThirdPartyController` 100% 保留，`third-party` 与 `programs` 双字段独立生效

### 10. 官方示例 program（builtin://official，随 SDK 编译）

- **返回按钮**（左上角）：`window.history.back()` 或 `ctx.sdk.ui.exit?.()`
- **全屏按钮**（右上角）：`ctx.sdk.ui.toggleFullscreen()`
- **加载状态条**（底部）：订阅 SDK 场景加载事件
- **Debug 面板**（左下角，URL `?debug=1` 显示）：FPS/位置/program 状态
- **exposedApi**：`showToast(msg, duration?)` / `showConfirm({title, content, onConfirm, onCancel})` / `setDebugVisible(bool)` — 供其他 program 复用

### 11. 第三方示例 program（builtin://backpack，完整玩法闭环）

- **场景放置**：init 从 `manifest.params.items` 读取物品列表（3-5 个 GLB + 世界坐标），`ctx.sdk.scene.addObject` 挂载并 track
- **靠近提示**：`setInterval(100ms)` 检测 `ctx.sdk.character.getPosition()` 与每个物品距离；<1.5m 显示头顶 "按 E 拾取" 提示
- **拾取交互**：`window.addEventListener('keydown')` 监听 E 键，从场景 remove + `ctx.state.set('backpack.items', [...])`
- **背包 icon**（ShadowRoot 内右侧中部）：显示物品数量红点，订阅自身 SharedState
- **背包弹窗**：点击 icon → `ctx.navigation.open('backpack', 'bag')` → `pages.render('bag')` 网格展示；含"清空/关闭"按钮
- **exposedApi**：`open()` / `add(itemId, count?)` / `list()` / `has(itemId)` — 供官方或其他 program 编程式操作

## 技术栈选择

- **语言**：TypeScript（对齐 viewer-sdk 基线）
- **沙箱**：新建 `program-realm.ts`（`new Function + with(proxy)`），Proxy has/get/set trap 完整命名空间替换
- **UI 隔离**：原生 `Element.attachShadow({ mode: 'closed' })`；小程序环境 no-op
- **路由**：`window.location.hash` + `hashchange`，按 `#/program/official/*` basename 分发
- **UMD 加载**：`fetch(mainJS) → new Function in realm → export.default`；builtin:// 协议走静态 import
- **配置合并**：复用 `ConfigManager.loadConfig` 深度合并（`programs` 字段透传）

## 关键技术决策

1. **中隔离而非强隔离**：Three.js scene/GPU 共享 → 排除 iframe/Worker
2. **多 program 并列同屏无 Tab 互斥**：符合游戏"HUD + 多浮层 icon"直觉
3. **每 program 独立页面栈**：避免全局单栈边界耦合
4. **官方独占 URL 双向绑定**：URL 只有一份，多 program 抢会冲突
5. **navigation.open 多态**：内部/外部统一入口，`_self` 保留 TS 签名首版按 `_blank` 兜底
6. **不进入 WebEngine ECS 主循环**（EVOL-20260529-001 Cargo Cult 教训）
7. **`builtin://` 协议**：samples 走同一 host/realm/capability 链路验证；同时提供 zero-config 默认体验（宿主可通过 meta 覆盖）
8. **`params` 字段透传**：program 与配置解耦，backpack 物品列表通过 meta 声明
9. **配置存在即启用**：meta 无 `programs` 时零开销、零 DOM 挂载
10. **拾取判定 setInterval 而非主循环 hook**：program-module 不进 ECS，100ms 轮询足够，避免耦合

## 架构设计

### 系统架构图

```mermaid
graph TB
    subgraph ViewerSDK
        VSDK[ViewerSDK.init]
        VSDK --> CM[ConfigManager]
        VSDK --> WE[WebEngine + ECS]
        VSDK --> SM[SceneManager]
        VSDK --> TPC[ThirdPartyController 保留]
        VSDK --> PH[ProgramHost 新增]
    end
    subgraph ProgramHost内部
        PH --> PL[ProgramLoader]
        PL --> BR[BuiltinResolver<br/>builtin://xxx]
        PL --> URL_FETCH[HTTP fetch mainJS]
        PH --> PR[ProgramRegistry]
        PH --> CB[CapabilityBroker]
        PH --> UL[UILayerManager<br/>4-tier ShadowRoot 并列]
        PH --> PM[PageManager<br/>每 program 独立栈]
        PH --> NAV[NavigationApi<br/>多态 open/close/back]
        PH --> BUS[EventBus + SharedState]
        PL --> RM[ProgramRealm<br/>Proxy 沙箱]
    end
    subgraph 示例Program并列
        RM --> Off[official sample<br/>返回/全屏/加载/Debug/Toast/Confirm]
        RM --> BP[backpack sample<br/>放置+提示+拾取+背包弹窗]
    end
    BR --> Samples[samples/official/*<br/>samples/backpack/*]
    CM -->|programs字段| PL
    SM -->|onSceneReady| PH
    NAV -.capability校验.-> CB
    HC[window hashchange] --> Off
    UL --> DOM[div#ui-layer-root<br/>4 tier 所有 ShadowRoot 并列 visible]
    Off -.showToast桥接.-> TM[ToastManager]
    Off -.toggleFullscreen桥接.-> FM[FullscreenManager]
```

### backpack 完整故事线时序

```mermaid
sequenceDiagram
    participant U as 用户
    participant SDK as ViewerSDK
    participant PH as ProgramHost
    participant BR as BuiltinResolver
    participant BP as backpack program
    participant Scene as Scene
    participant Char as Character
    participant State as SharedState

    SDK->>PH: init(meta.programs)
    PH->>BR: resolve('builtin://backpack')
    BR-->>PH: IProgram module
    PH->>BP: createRealm + init(ctx, params={items:[...]}
    BP->>Scene: params.items.forEach → addObject(glb mesh)
    BP->>BP: 挂载 icon(右侧) + pages.register('bag', render) + expose 4 API
    BP->>BP: setInterval(100ms) 距离检测
    BP->>BP: window.addEventListener('keydown', E)

    loop 每 100ms
        BP->>Char: ctx.sdk.character.getPosition()
        Char-->>BP: [x,y,z]
        alt 距离 < 1.5m
            BP->>BP: 头顶 DOM 显示"按 E 拾取"
        else 距离 >= 1.5m
            BP->>BP: 隐藏提示
        end
    end

    U->>BP: 按 E 键 (靠近 coin)
    BP->>Scene: removeObject(coinMesh)
    BP->>State: set('backpack.items', [...old, 'coin'])
    State-->>BP: subscribe 触发 → icon 红点 +1

    U->>BP: 点击 icon
    BP->>SDK: navigation.open('backpack','bag')
    SDK->>BP: __page.open({pageId:'bag'})
    BP->>BP: pages.render(shadowRoot,{}) 网格弹窗

    U->>BP: 点击弹窗内"关闭"
    BP->>SDK: navigation.close()
    SDK->>BP: page dispose

    U->>Off: 点击返回按钮
    Off->>Off: window.history.back()
```

### DOM 结构（多 program 并列 + 官方/backpack 具体元素）

```html
<div id="ui-layer-root">
  <div class="tier tier-official-hud" style="z-index:100">
    <div data-program="official-hud"><!-- #shadow-root(closed)
      .back-btn (左上角) / .fullscreen-btn (右上角)
      .loading-bar (底部) / .debug-panel (左下角,可选)
    --></div>
  </div>
  <div class="tier tier-official-page" style="z-index:300">
    <div data-program="official-page"><!-- #shadow-root 空占位 --></div>
  </div>
  <div class="tier tier-thirdparty" style="z-index:500">
    <div data-program="backpack" style="z-index:501"><!-- #shadow-root
      .backpack-icon (右侧中部) / .count-badge / .pickup-hint (跟随物品头顶)
      .bag-modal (被 render 时挂载,内含网格+清空+关闭)
    --></div>
  </div>
  <div class="tier tier-overlay" style="z-index:900">
    <div data-program="__sdk-toast"><!-- #shadow-root ToastManager 桥接 --></div>
    <div data-program="__sdk-confirm"><!-- #shadow-root official.showConfirm 挂 --></div>
  </div>
</div>
```

关键：每个 `<div data-program>` 根节点 `position:fixed;inset:0;pointer-events:none`，program 只在 icon/modal 子元素上 `pointer-events:auto`，避免整层遮挡兄弟 program。

## 目录结构

```
packages/viewer-sdk/src/
├── program/                                    # [NEW] program-module 根目录
│   ├── index.ts                               # [NEW] barrel export
│   ├── program-host.ts                        # [NEW] 对外 Facade
│   ├── program-registry.ts                    # [NEW] Map<id, ProgramInstance>
│   ├── program-realm.ts                       # [NEW] Proxy Realm 沙箱
│   ├── program-context.ts                     # [NEW] 构造 IProgramContext
│   ├── capability-broker.ts                   # [NEW] token 签发/验签/acl
│   ├── errors.ts                              # [NEW] ProgramLoadError/CapabilityDeniedError/NavigationError/RealmExecutionError
│   ├── types.ts                               # [NEW] 全套接口（含 params/sdk.ui 扩展）
│   ├── constants.ts                           # [NEW] OFFICIAL_PROGRAM_KEY / HASH_BASENAME / BUILTIN_PROTOCOL
│   ├── loader/                                # [NEW]
│   │   ├── program-loader.ts                 # [NEW] fetch+parse+分发到 builtin/http
│   │   └── builtin-resolver.ts               # [NEW] builtin:// 协议解析（表驱动）
│   ├── ui/
│   │   ├── ui-layer-manager.ts               # [NEW] 4-tier + ShadowRoot 并列 visible
│   │   └── tier-constants.ts                 # [NEW] TIER_RANGES
│   ├── navigation/
│   │   ├── program-router.ts                 # [NEW] 官方独占 hash router
│   │   ├── page-manager.ts                   # [NEW] 每 program 独立页面栈
│   │   ├── navigation-api.ts                 # [NEW] 多态 open + close + back
│   │   └── official-hashchange.ts            # [NEW] 官方独占 hashchange 桥
│   ├── comm/
│   │   ├── event-bus.ts                      # [NEW] emit/on + sourceAcl + 前缀
│   │   └── shared-state.ts                   # [NEW] namespace + 写 capability
│   ├── sdk-bridges/                           # [NEW] SDK 能力桥接层
│   │   ├── ui-bridge.ts                      # [NEW] toggleFullscreen/showToast 桥到 FullscreenManager/ToastManager
│   │   ├── scene-bridge.ts                   # [NEW] addObject/removeObject 桥到 SceneManager.getScene()
│   │   └── character-bridge.ts               # [NEW] getPosition 桥到 CharacterManager.getActiveCharacter()
│   └── samples/                               # [NEW] 内置示例 program 源码
│       ├── index.ts                          # [NEW] export { officialSample, backpackSample }
│       ├── official/
│       │   ├── index.ts                      # [NEW] IProgram 主入口，注册 4 UI + 3 exposedApi
│       │   ├── ui-styles.ts                  # [NEW] 内联 CSS 常量
│       │   ├── loading-bar.ts                # [NEW] 加载进度组件
│       │   ├── debug-panel.ts                # [NEW] FPS/位置/program 状态面板
│       │   └── overlay-components.ts         # [NEW] showToast / showConfirm 挂到 overlay tier 的实现
│       └── backpack/
│           ├── main.ts                       # [NEW] IProgram 主入口
│           ├── item-config.ts                # [NEW] Item 类型 + 默认值
│           ├── pickup-logic.ts               # [NEW] 距离检测 + E 键监听 + 拾取
│           └── bag-page.ts                   # [NEW] pages.register('bag') render 逻辑
│
├── sdk/index.ts                                # [MODIFY]
│                                               # 1) initManagers 末尾创建 ProgramHost（注入 fullscreenManager/toastManager/sceneManager 供 sdk-bridges 使用）
│                                               # 2) onSceneReady 调 programHost.activate()
│                                               # 3) dispose 联动
│                                               # 4) ViewerPluginConfig 新增 programsRootEl? / uiExitCallback?
├── types/gs.ts                                 # [MODIFY] ProjectConfig 新增 programs? + ProgramEntry（含 params）
└── infranstructure/viewers/scene-viewer/
    └── config-manager.ts                       # [VERIFY only] 深度合并透传，无需改

packages/viewer-sdk/src/program/__tests__/     # [NEW]
├── capability-broker.test.ts
├── ui-layer-manager.test.ts                    # 验证多 program 并列 visible 无 hidden
├── program-realm.test.ts
├── page-manager.test.ts                        # 每 program 独立栈互不干扰
├── navigation-api.test.ts                      # open 只切目标；外部 URL 走 _blank
├── event-bus.test.ts
├── builtin-resolver.test.ts                    # [NEW] builtin://xxx 表驱动查找 + 未知抛错
└── samples-integration.test.ts                 # [NEW] 官方 + backpack 装载 + backpack.expose('add') 被 official 调用
```

## 关键 TypeScript 接口（含新增字段）

```typescript
export type ProgramTrust = 'official' | 'thirdparty';
export type UITier = 'official-hud' | 'official-page' | 'thirdparty' | 'overlay';
export type NavigationTarget = '_program' | '_blank' | '_self';

export interface ProgramEntry {
  trust: ProgramTrust;
  mainJS: string;                       // 支持 http(s):// 和 builtin://<name>
  mainPage?: string;                    // 预留 iframe 通道
  exposedApi?: string[];
  requires?: string[];
  acl?: '*' | string[];
  uiTier?: UITier;
  permissions?: string[];
  pages?: PageDef[];
  hudSlots?: HudSlotDef[];
  params?: Record<string, unknown>;     // 透传给 program.init 的配置（如 backpack.items）
}

export interface IProgramContext {
  readonly id: string;
  readonly trust: ProgramTrust;
  readonly THREE: typeof import('three');
  readonly sdk: {
    scene: {
      addObject(o: object): void;
      removeObject(o: object): void;
    };
    character: { getPosition(): [number, number, number] };
    camera: unknown;
    audio: unknown;
    ui: {
      toggleFullscreen(): void;         // 桥到 FullscreenManager
      showToast(msg: string, duration?: number): void;  // 桥到 ToastManager
      exit?(): void;                    // 宿主可选提供
    };
  };
  readonly ui: {
    getRoot(): ShadowRoot;
    hide(): void;
    show(): void;
    isVisible(): boolean;
  };
  readonly router?: IProgramRouter;    // 官方独有
  readonly pages: IPageRegistry;
  readonly navigation: INavigationApi;
  readonly bus: IEventBus;
  readonly state: ISharedState;
  program(id: string): IProgramProxy | null;
  expose(method: string, impl: (...args: unknown[]) => unknown): void;
}

export interface IProgram {
  init(ctx: IProgramContext, params?: Record<string, unknown>): void | Promise<void>;
  dispose?(): void;
}

// 其余接口（IProgramRouter/IPageRegistry/INavigationApi/IEventBus/ISharedState/CapabilityToken）保持前版本
```

## meta.json 完整示例（含 backpack + params）

```json
{
  "programs": {
    "official": {
      "trust": "official",
      "mainJS": "builtin://official",
      "exposedApi": ["showToast", "showConfirm", "setDebugVisible"],
      "acl": "*",
      "permissions": ["ui.mount", "ui.overlay"]
    },
    "backpack": {
      "trust": "thirdparty",
      "mainJS": "builtin://backpack",
      "exposedApi": ["open", "add", "list", "has"],
      "acl": ["official"],
      "uiTier": "thirdparty",
      "permissions": ["scene.write", "character.read", "ui.mount", "state.write"],
      "pages": [{ "id": "bag", "title": "背包" }],
      "params": {
        "items": [
          { "id": "coin", "model": "https://cdn.example.com/coin.glb", "position": [2, 0, 3] },
          { "id": "gem",  "model": "https://cdn.example.com/gem.glb",  "position": [-1, 0, 4] },
          { "id": "key",  "model": "https://cdn.example.com/key.glb",  "position": [0, 0, 6] }
        ]
      }
    }
  }
}
```

## 示例 program 完整代码要点

**official/index.ts 骨架**：

- 挂载 4 UI 组件（返回/全屏/加载条/Debug）到 ShadowRoot
- 通过 `ctx.expose('showToast', overlayComponents.showToast)` 等注册 3 exposedApi
- 通过 `ctx.router.on(...)` 注册 hash 路由处理器
- 全屏按钮直接 `ctx.sdk.ui.toggleFullscreen()`，返回按钮先试 `ctx.sdk.ui.exit?.()` 无则 `window.history.back()`

**backpack/main.ts 骨架**：

- 从 params 读物品，`ctx.sdk.scene.addObject` 挂载并 track 到 `Map<itemId, Mesh>`
- 注册 icon click → `ctx.navigation.open('backpack','bag')`
- `pages.register('bag', { render(root, params) { /* 挂网格 modal，含关闭/清空按钮 */ }, dispose() {} })`
- `expose('open', ()=>ctx.navigation.open('backpack','bag'))` 等 4 API
- 启动 pickup-logic：setInterval + keydown E → `removeObject + state.set('backpack.items', [...])`
- `ctx.state.subscribe('backpack.items', ...)` 更新 icon 红点

## 实施要点

- **@changelog 强制**：所有新文件维护表 + `@author {git config user.name}`
- **复用**：`NEED_BIND_TO_WINDOW` 复制自 `sandbox/index.ts`；fetch 沿用 `thirdparty-controller.loadThirdParty` 模式
- **禁止污染**：不改 `types/engine.ts` EngineContext；不改 `WebEngine`/`SceneManager` 内部字段
- **日志**：console 前缀 `[program:{id}]`；warn/error 分级；不打脚本内容
- **炸半径**：老 thirdparty 100% 保留；meta 无 `programs` 零开销；hashchange 只匹配 `#/program/official/*` 前缀
- **BuiltinResolver 表驱动**：新增 sample 需在 `builtin-resolver.ts` 显式注册，避免动态 import 路径漂移
- **sdk-bridges 分层**：samples 通过 `ctx.sdk.*` 访问 SDK 能力，桥接层单点桥到具体 Manager，未来 Manager 迁移到 ECS 只改桥不改 samples

## 分阶段实施路线（9 阶段 todolist）

| # | 任务 ID | 内容 | 依赖 |
|---|---------|------|------|
| 1 | `types-schema` | 定义 `program/types.ts` 全套接口（含 ProgramEntry.params / IProgram.init 加 params / IProgramContext.sdk.ui 扩展 toggleFullscreen/showToast/exit）+ `types/gs.ts` 新增 programs 字段 | — |
| 2 | `host-skeleton` | 搭建 program/ 目录骨架 constants/errors/program-host/program-registry；实现 loader/program-loader.ts 分发 http/builtin 双路径 + loader/builtin-resolver.ts 表驱动查找 | types-schema |
| 3 | `realm-context` | 实现 program-realm.ts（Proxy+with+new Function，复制 NEED_BIND_TO_WINDOW）+ program-context.ts（含 params 透传给 init）+ capability-broker.ts（token 签发/验签/acl/requires） | host-skeleton |
| 4 | `sdk-bridges` | 实现 sdk-bridges/：ui-bridge（桥 FullscreenManager/ToastManager）+ scene-bridge（addObject/removeObject 桥 SceneManager.getScene()）+ character-bridge（getPosition 桥 CharacterManager.getActiveCharacter()） | host-skeleton |
| 5 | `ui-layer-parallel` | 实现 ui/ui-layer-manager.ts：#ui-layer-root + 4-tier + ShadowRoot 分配，所有 program 并列 visible，每 program 独立 ctx.ui.hide/show，platform 非 h5 走 no-op | host-skeleton |
| 6 | `navigation-routing` | 实现 navigation/：program-router（官方独占 hash router）+ page-manager（每 program 独立页面栈）+ navigation-api（多态 open：内部 programId 走 program.call / URL 走 window.open _blank 真跳转，_self 保留分支 warn 兜底 _blank；close/back）+ official-hashchange | realm-context, ui-layer-parallel |
| 7 | `communication` | 实现 comm/event-bus.ts + comm/shared-state.ts，注入 IProgramContext，落地 topic/key 命名空间前缀强制 + sourceAcl/写 capability 校验 | realm-context |
| 8 | `samples-programs` | 编写 samples/：official（5 文件；实现返回/全屏/加载条/Debug 面板 + 3 exposedApi）+ backpack（4 文件；实现场景放置 + 100ms 距离检测 + E 键拾取 + 背包弹窗 + 4 exposedApi + state 订阅红点）；在 builtin-resolver 注册两 sample | navigation-routing, communication, sdk-bridges |
| 9 | `sdk-integration-e2e` | 修改 sdk/index.ts 装配 ProgramHost（注入 fullscreenManager/toastManager/sceneManager/characterManager）+ onSceneReady 触发所有 program init + dispose 联动 + 错误隔离；ViewerPluginConfig 新增 uiExitCallback?；H5 DebugSceneViewer 集成验收覆盖：官方 4 UI 显示 + backpack 3 物品放置 + 靠近提示 + E 键拾取 + icon 红点更新 + 弹窗打开关闭 + 官方调 backpack.add 编程加物品 + acl 拒绝路径 + 浏览器 back 只影响官方 + navigation.open('https://example.com') 新 tab 打开不影响场景 | samples-programs |

## 不做 / 延后清单（YAGNI）

- iframe 完整装载（`manifest.mainPage` 保留字段）
- Web Worker / OffscreenCanvas
- hot reload / marketplace / 数字签名
- 小程序 UI（platform 非 h5 走 no-op）
- Tab-like 互斥 / suspend/resume
- 第三方 URL 持久化
- Program 版本管理 / 依赖版本约束
- 外部真跳转的域名白名单 / URL sanitization / 确认框
- `_self` 全屏跳走（TS 签名保留，实现回退 `_blank` + warn）
- 跨会话背包物品持久化（内存态即可）
- SDK 全局按键注册中心（backpack 直接 `window.addEventListener`）
