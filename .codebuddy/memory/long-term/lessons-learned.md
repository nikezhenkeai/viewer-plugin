# 踩坑经验 — 长期记忆

> 本文件由 AI 记忆系统自动维护。

---

## LESSON-001 | PlayCanvas GSplat 异步双阶段渲染（on-demand 模式下不补渲染画面永远是黑的） {#LESSON-001}

- **触发**: defect-trace（on-demand render 模式下高斯点云不显示）
- **日期**: 2026-04-22
- **优先级**: high
- **关键词**: playcanvas, gsplat, gaussian-splatting, on-demand-render, autoRender, sorter, worker, instancingCount, pendingSorted, renderFrame, PlayCanvasGaussianComponent, 双阶段渲染, 异步排序

### 现象
- 页面只有纯黑色，framebuffer 左下角 512×512 扫描 262144 个像素全为 0
- app.render() 正常返回，frameGraph 有 2 个 pass，`processingMeshInstances.size=1`，`mi.visibleThisFrame=true`
- 但 `mi.instancingCount = 0` → instanced drawcall 画 0 个高斯点 → 屏幕全黑
- drawcall 数 = 0，bindFramebuffer = 0，clear = 0

### 根因（PlayCanvas gsplat 设计）
PlayCanvas 2.x 的 GSplat 渲染**本质上是异步双阶段**（见 `playcanvas/src/scene/gsplat/gsplat-instance.js` 和 `gsplat-sorter.js`）：

```
第 N 次 app.render()：
  cull → drawCall.gsplatInstance.cameras.push(camera)
  gpuUpdate → instance.update():
    a. applyPendingSorted() 返回 -1（pendingSorted 还没准备好）
    b. instancingCount 保持 0 → 这次渲染画 0 个 splat
    c. sort(camera) → sorter.setCamera(pos, dir) → worker.postMessage
    d. cameras.length = 0 清空
  frameGraph.render → 画 0 个高斯点 ❌

worker 异步排序（约 15-20ms）→ messageHandler 设置 pendingSorted → fire('updated')

第 N+1 次 app.render()：
  instance.update() → applyPendingSorted() 返回有效 count
  → instancingCount = count / instanceSize（例如 4575）→ 真正画出高斯点 ✅
```

**关键点**: 第一次 app.render() 永远不会画出 splat，只是把相机位置 postMessage 给 worker。必须等 worker 回消息 + 再次 app.render()，才会 apply pendingSorted 并填充 instancingCount。

### 为什么 PlayCanvas 官方 demo 不会踩坑
官方用 `app.start()` 的内部 rAF 循环，每帧都在调 render，worker 回消息后下一帧自然就 apply 了。所以只有在 **on-demand 渲染**（`autoRender=false`，由外部调度每帧手动调一次 `app.render()`）时才会暴露这个时序问题——如果外部 rAF 的节奏和 worker 完成时机不同步，会长时间看不到 splat。

### 修复方案（本项目采用）
在 `PlayCanvasGaussianComponent.renderFrame()` 里：
1. 每帧扫描 `app.root.findComponents('gsplat')`，对每个 `GSplatInstance` 的 `sorter` 只挂一次 `sorter.on('updated', ...)` 监听（用 `WeakSet` 去重）
2. 回调里设 `this._needsResort = true`
3. `app.render()` 调用后立即判断：`if (this._needsResort) { this._needsResort = false; this.app.render(); }` → 同帧内补一次渲染吃掉 `pendingSorted`

代码位置: `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/components/playcanvas-gaussian-component.ts`

### 适用场景
- 任何 **on-demand 渲染**、`autoRender=false` 的 PlayCanvas 集成（包括嵌入 Three.js/React/自定义 rAF 调度器等）
- 只要依赖 `GSplatInstance` + `GSplatSorter`（worker 排序）的 gsplat 加载方式都会遇到

### 验证指标
- `sorter.worker.postMessage` 累计次数 > 0（说明 setCamera 触发了）
- `sorter.worker` 的 `onmessage` 累计次数 > 0（说明 worker 确实回消息了）
- `sorter.updated` 事件触发 ≥ 2 次后，`mi.instancingCount > 0`
- 正常值示例: `count=585594, sortTime=15ms, instancingCount=4575`（58 万高斯点）

### 相关源码行号参考（playcanvas 2.18.0）
- `src/scene/gsplat/gsplat-instance.js:97-103` `update()` 里的 `applyPendingSorted()`
- `src/scene/gsplat/gsplat-instance.js:112` update 末尾 `this.cameras.length = 0`
- `src/scene/gsplat/gsplat-sorter.js` messageHandler 设置 `pendingSorted` 并 fire('updated')
- `src/scene/renderer/renderer.js:560-580` cull 里 `drawCall.gsplatInstance.cameras.push(camera)`

---

## LESSON-002 | 空气墙（AirWall）动态策略设计 {#LESSON-002}

- **触发**: key-info（空气墙逻辑重构设计决策）
- **日期**: 2026-05-20
- **优先级**: high
- **关键词**: 空气墙, airwall, region-replace, updateAirWalls, 相邻地块, 加载状态, 幂等, 物理屏障, createAirWallsForCurrentScenes, removeAirWalls, reachabilityChecker

### 核心设计

空气墙是动态物理屏障，用于在 3D 场景地块加载过程中限制用户移动范围。空气墙的创建和移除逻辑完全独立于地块加载流程，由 `updateAirWalls(worldPosition)` 方法统一管理。

### 判断规则

1. **基于用户实时位置**：通过 `isPositionInModule` 检测用户当前在哪个已加载地块上（`findUserModule`）
2. **基于相邻地块加载状态**：
   - 用户在 A 地块，B 是相邻可达地块
   - B **未加载完**（`!preloadedModuleIds.has(B) && !info.isLoaded`）→ A 创建 1.5 倍空气墙
   - B **已加载完** → A 移除空气墙
   - 核心：只要相邻可达地块中有**任意一个**未加载完 → 建墙；**全部**加载完 → 拆墙
3. **首场景特殊处理**：`currentModuleIds.size === 0` 时由 `onEnterModule` 创建空气墙

### 相邻可达判断（hasUnloadedAdjacentModule）

- 距离过滤：地块中心距离 < 当前地块对角线长度 × 2
- 可达性过滤：`reachabilityChecker.isReachable()`（排除被实体墙隔开的地块）
- 只有同时满足距离+可达的地块才参与空气墙判断

### 幂等设计

- `airWallForModuleId` 记录当前空气墙所属模块
- 如果 `airWallForModuleId === currentModuleId`，说明空气墙已存在且正确，跳过不重复创建
- 用户切换地块时才重建（先 removeAirWalls 再 createAirWallsForCurrentScenes）

### 性能考量

- 跟随 `checkRegionsWithPosition` 的 300ms 检查间隔
- 大多数帧通过 early return 快速跳过（无物理引擎/非自动加载/首场景/用户不在任何地块）
- 避免每帧重复创建/销毁物理碰撞体

### 历史修复记录

曾有 bug：空气墙移除条件 `targetModuleId !== this.firstModuleId` 导致用户从 B 回到首场景 A 时不移除空气墙。修复：去掉 firstModuleId 排除限制，只要目标地块已预加载完成就移除。

### 调用链路

```
update(300ms) → checkRegionsWithPosition → updateAirWalls(worldPosition)
  → findUserModule(worldPosition)  // 实时位置检测
  → hasUnloadedAdjacentModule(...)  // 相邻地块加载状态
  → createAirWallsForCurrentScenes / removeAirWalls  // 执行动作
```

### 关键代码位置

- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/strategies/region-replace-strategy.ts`
  - 属性: `airWallForModuleId`, `airWallIds`, `physicsWorldBoxTag`
  - 方法: `updateAirWalls`, `findUserModule`, `hasUnloadedAdjacentModule`, `createAirWallsForCurrentScenes`, `removeAirWalls`, `createSingleWall`

---

## LESSON-003 | 场景音频 ECS 子系统（audio-module 五件套） {#LESSON-003}

- **触发**: key-info（feat/bgm 分支 7-phase 落地的整体设计沉淀）
- **日期**: 2026-06-03
- **优先级**: high
- **关键词**: audio-module, bgm-module, sfx-module, listener-module, audio-zone-module, AudioConfig, three-audio, AudioListener, PannerNode, audioZones, triggerZoneId, pauseZoneId, zoneLazy, unloadDelayMs, reenterPlayheadMode, AudioPanel, DebugPanel, BgmHelpers, SfxHelpers

### 模块组成（5 个 ECS 子模块）

`packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/audio/` 下：

| 模块 | priority | 职责 | State 关键字段 |
|---|---|---|---|
| `audio-module.ts`（AudioModule） | 70 | 总入口，挂 `audioGroup` 到 scene，按 AudioConfig 决定子模块 register；Debug 本地试听 API（`loadAndPlayLocal` / `getDebugSnapshot`） | `audioGroup`, `localTracks`, `localBlobUrls` |
| `listener/listener-module.ts` | 71 | `THREE.AudioListener` 跟随相机/角色；分级音量（master/bgm/sfx）；首交互 unlock | `listener`, `masterVolume`, `bgmMasterVolume`, `sfxMasterVolume`, `muted`, `unlockHandler` |
| `bgm/bgm-module.ts` | 72 | 2D 背景音乐；支持 always / zone 触发；`zoneLazy` 懒加载 + `unloadDelayMs` 延迟卸载 | `tracks: Map<id, BgmTrackRuntime>`, `pendingPlay`, `helpers` |
| `sfx/sfx-module.ts` | 73 | 音效（2D / 3D 空间音 PannerNode）；同 BGM 触发模型；3D 时 `holder: THREE.Group` 挂载位置 | `tracks: Map<id, SfxTrackRuntime>`, `helpers` |
| `audio-zone/audio-zone-module.ts` | 74 | 玩家位置检测（球/盒形 zone）；enter/leave 差集联动 BGM/SFX | `zones`, `prevInside`, `tmpPos`, `detectInterval`, `frameCounter` |

### 关键设计 1：双区触发模型（trigger / pause 拆分）

`AudioZoneTriggerConfig` 三态兼容（`gs.ts`）：

```ts
zoneId?: string;          // 单区，等价 trigger=pause
triggerZoneId?: string;   // 进 A 区起播
pauseZoneId?: string;     // 进 B 区暂停（可与 trigger 不同 → 进 A 播、进 B 停）
```

`resolveZoneIds` fallback 链：`triggerZoneId ?? zoneId`、`pauseZoneId ?? zoneId ?? triggerZoneId`。
**v1.4.1 缺陷**：早期版本 pauseZoneId 反向兜底 triggerZoneId 会引入"反向暂停"歧义，已移除。

### 关键设计 2：zoneLazy 懒加载（Phase 7）

- `loadMode: 'eager' | 'lazyOnce' | 'zoneLazy'`
- `zoneLazy`：进 trigger zone 才发起 fetch，离开 pause zone 后 `setTimeout(unloadDelayMs)` 卸载（默认 30s）
- `loadingPromise` 字段防并发重复加载
- 离区再进区的播放头策略：`reenterPlayheadMode: 'restart' | 'resume' | 'continue'`

### 关键设计 3：BgmHelpers / SfxHelpers 注入

`BgmState.helpers` / `SfxState.helpers` 在 `init()` 期注入 `playWhenReady` / `scheduleUnload` 工具集——**让 audio-module 的外部 API（playBgm / stopSfx 等）直接调 helpers，不再复制内部播放/卸载逻辑**。这是消除"外部 API 闭包"与"内部 update 闭包"重复实现的标准模式。

### 关键设计 4：AudioPanel 持久化解耦

`AudioPanel.vue` + `useAudioParams.ts` 把"通道开关"与"通道音量"作为**两个独立 localStorage 维度**保存。
**踩坑**（v1.x）：早期把"主音量为 0 / muted"当作"自动停起播 always 轨道"的信号，违反产品口径（音量只决定响度），Phase 7 已回滚——**AudioModule 不能在音量层做播放决策**。

### 关键设计 5：3D 空间音的 holder

3D SFX/local 轨道用 `THREE.Group` 作为 holder 挂在 `audioGroup` 下，`THREE.Audio<PannerNode>` attach 到 holder 上即可被 listener 计算 3D 衰减。修改位置只需改 `holder.position`（不直接动 audio 节点）。

### 引擎接入点

- `scene-manager.ts` register `audioModule`（同时是 `getCharacterManager()` 单例的暴露方）
- `web-engine.ts` 入口注入；`config-manager.ts` 透传 `getAudioConfig()`
- `gs.ts` 扩展 `AudioConfig`：`master / listener / bgms[] / sfxs[] / audioZones[]` 五段
- `model.meta.region_replace_spark_npc-v3.json` 提供 v3 模板默认配置

### 与既有架构的关系

- **不依赖 character ECS 化**：audio-zone 通过 `getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition()` 单例链路读位置（过渡方案，详见 EVOL-20260529-001）
- **不引入新抽象层**：复用 ConfigManagerLike + EngineRegistrar 鸭子类型，不污染 types/engine.ts
- **配置存在即启用**：AudioModule.init 按 `audio.bgms?.length` / `audio.sfxs?.length` / `audio.audioZones?.length` 决定 register 哪些子模块

### 适用场景

新增任何"按配置决定子模块、需要玩家位置、需要 zone 检测、需要 web audio"的子系统时：
1. 借鉴五件套结构（主模块 + listener/source/zone-detector）
2. helpers 注入消除外部 API 重复
3. zoneLazy + unloadDelayMs 处理大资源懒加载
4. 持久化把"开关"与"参数"双维度独立存储

---
