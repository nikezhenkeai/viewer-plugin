# TOD Phase 1 - MVP（Sky / Sun / Ambient / HDRI 整合 + 24h 控制）

## 目标

为 viewer-sdk 引入独立的 **TOD（Time of Day）协调子模块** `todModule`，将一维 0–24h 时间映射到 Sky shader、太阳光、环境光、HDRI 环境贴图，对外提供统一的 24 小时控制 API 与时间事件总线。子模块完全零感知 TOD 概念，TOD 仅以协调器身份"主动 push"参数。

## 范围（MVP）

- **子模块整合**：`skyModule`（含 sun 子模型）、`ambientModule`、`hdriModule`
- **不在 MVP 范围**：`directionalModule`（用户灯）、`pointLightModule`（点光源）、`cloudModule`、`shadowModule` camera 跟随 → 留 Phase 2+

## 关键设计

### 1. 模块注册与 priority

- **priority = 70**：晚于所有现有光照子模块（59 hdri / 60 light / 61 ambient / 62 sky / 63 directional / 64 pointLight + followDirectional / 65 shadow），先于 cloud(81)
- 在 `LightModule.init` 内按 `lighting.timeOfDay` 字段存在性追加 `await engine.register(todModule)`（DA-7 A 方案，与 sky/cloud/hdri 一致语义）
- 不走 BUG-002 兜底注册（缺省 lighting 时不启用 TOD）
- 由于 `engine.register` 串行 await create + init，TOD `init` 中可立即 `getModule(ctx, skyModule)` 等

#### 1.1 TOD 作为唯一真相源（v1.7.0）

`timeOfDay` 存在时，TOD 接管 sky/hdri 的初始化与运行时驱动，用户**无需再写** `lighting.sky` / `lighting.hdri`：

| 子模块 | 非 TOD 模式 | TOD 模式 |
|--------|------------|----------|
| `sky` | `lighting.sky` 存在才注册 | **强制注册**（TOD 依赖其实例 API；用户写不写 `lighting.sky` 都会被 TOD 首帧 `applyTime` 覆盖） |
| `hdri` | `lighting.hdri` 存在才注册 | 改由 **`timeOfDay.hdriUrls` 非空** 决策（完全忽略 `lighting.hdri`） |
| `ambient` | 永远注册（BUG-002 兜底） | 永远注册，被 TOD 首帧覆盖 |

- **诉求 1（无 timeOfDay）**：sky/hdri/ambient 完全走原逻辑，零行为变化
- **诉求 2（初始化交给 TOD）**：sky/ambient create 阶段即使读了各自配置，也在 `init` 末尾被 TOD 首帧 `applyTime` 立即覆盖（首次渲染前同步完成，用户不可见中间值）
- **诉求 3（以 TOD 为准）**：`lighting.sky` 被覆盖失效；`lighting.hdri` 不再作为注册依据，HDRI 完全由 `timeOfDay.hdriUrls` 驱动

### 2. 5 段关键帧曲线（DEFAULT_KEYFRAMES）

| Phase | hour | 含义 |
|-------|------|------|
| midnight | 0 | 子夜，太阳在地平线下；近黑环境，最低亮度 |
| dawn | 5.5 | 黎明日出，暖橙色，太阳刚出地平线 |
| day | 9 | 白天正午前，冷白色，最高亮度 |
| dusk | 18.5 | 黄昏日落，红橙色，太阳低斜 |
| night | 20.5 | 入夜，深蓝调，仅星光与环境光 |

时间维度循环：`midnight(24) ≡ midnight(0)`，跨 night → midnight 的插值需特殊处理（hour 空间 +24 后 lerp 再 mod）

### 3. TOD 状态机

```
playback: 'paused' | 'playing'
update(dt) 仅当 playing 时执行：
  accumulator += dt * speed
  hour = (hour + accumulator * HOUR_PER_SECOND) % 24
  accumulator -= consumed
  if (|hour - lastAppliedHour| >= THROTTLE_THRESHOLD):
    applyTime(hour)
```

- `THROTTLE_THRESHOLD = 0.25h`（15 模拟分钟）
- 默认 `speed = 1.0`，`HOUR_PER_SECOND = 1/3600`（即 speed=1 对应真实时间流逝：真实 86400 秒走完游戏 24 小时；想 N 秒一天设 speed=86400/N）
- `setTime(hour)` 强制立即触发 applyTime，不受节流

### 4. applyTime 流程（核心）

```
applyTime(hour):
  if (manualOverride) return                 // DebugPanel 锁定时跳过
  snapshot = curve.evaluate(hour)
  
  // Sky 批量更新（避免多次 recomputeSunPosition）
  skyModule.updateUniforms(ctx, {
    elevation, azimuth, turbidity, rayleigh
  })
  skyModule.setSunColor(ctx, snapshot.sun.color)
  skyModule.setSunIntensity(ctx, snapshot.sun.intensity)
  
  // Ambient
  ambientModule.setColor(ctx, snapshot.ambient.color)
  ambientModule.setIntensity(ctx, snapshot.ambient.intensity)
  
  // HDRI（懒加载）
  applyHdri(snapshot.hdriPhase)
  
  // 事件
  prevPhase = state.currentPhase
  state.currentPhase = snapshot.phase
  state.lastAppliedHour = hour
  
  emitTimeChanged({ hour, phase, prevPhase, snapshot })
  if (phase !== prevPhase) emitPhaseChanged({ phase, prevPhase, hour })
```

### 5. HDRI 按需懒加载 + LRU

```
applyHdri(phase):
  url = state.hdriUrls[phase]                // 已合并 keyframe.hdriUrl 覆盖
  if (!url) return                            // 零图启动 / 该 phase 未配置 → noop
  
  if (state.hdriCache.has(phase)):
    swap(phase)                               // 命中 → 立即应用
    touchLRU(phase)                           // 更新访问顺序
    return
  
  if (state.hdriInFlight.has(phase)):
    return                                    // 并发去重，等首次回调
  
  promise = hdriModule.loadHDRI(ctx, url)
    .then(texture => {
      state.hdriCache.set(phase, texture)
      evictLRU(phase)                         // 超 maxCachedPhases 则淘汰
      if (state.currentPhase === phase) swap(phase)  // 加载完才知是否仍是当前
    })
    .catch(err => console.warn('[TodModule] HDRI load failed', phase, err))
    .finally(() => state.hdriInFlight.delete(phase))
  
  state.hdriInFlight.set(phase, promise)
```

**LRU 淘汰约束**：
- `maxCachedPhases` 默认 2
- 当前显示中的 phase 永不淘汰
- 淘汰时 `texture.dispose()` 释放显存

**hdriUrl 优先级链**：`keyframe.hdriUrl > config.hdriUrls[phase]`（init 时一次性合并到 `state.hdriUrls`）

### 6. initialTime 多形态解析

```
resolveInitialTime(input): number {
  if (typeof input === 'number') return clamp(input, 0, 24)
  if (input === 'system') {
    const d = new Date()
    return d.getHours() + d.getMinutes() / 60
  }
  if (typeof input === 'string' && /^\d{1,2}:\d{2}$/.test(input)) {
    const [h, m] = input.split(':').map(Number)
    return clamp(h + m / 60, 0, 24)
  }
  if (input && typeof input === 'object' && 'hour' in input) {
    return clamp(input.hour + (input.minute ?? 0) / 60, 0, 24)
  }
  console.warn('[TodModule] invalid initialTime, fallback to 12')
  return 12
}
```

### 7. Keyframes 深合并

按 `phase` 主键合并（不是 hour，避免 hour 微调失效）：

```
mergeKeyframes(defaults, user) {
  const map = new Map(defaults.map(k => [k.phase, k]))
  for (const partial of user) {
    const base = map.get(partial.phase) ?? defaults[0]
    map.set(partial.phase, {
      ...base,
      ...partial,
      sky:     { ...base.sky,     ...(partial.sky     ?? {}) },
      sun:     { ...base.sun,     ...(partial.sun     ?? {}) },
      ambient: { ...base.ambient, ...(partial.ambient ?? {}) },
    })
  }
  return [...map.values()].sort((a, b) => a.hour - b.hour)
}
```

### 8. DebugPanel 互锁（接口预留）

- `lockManualOverride(ctx)`：pause + 设置 `manualOverride = true`，applyTime 内 early return
- `unlockManualOverride(ctx)`：清 flag，下次 setTime/play 恢复正常
- MVP **仅留接口**，DebugPanel 适配在二期或外部独立 PR 完成

### 9. 事件总线（双 Set）

```
state.timeListeners: Set<TimeChangedListener>
state.phaseListeners: Set<PhaseChangedListener>
```

- `onTimeChanged(ctx, listener)` / `offTimeChanged(ctx, listener)`：每次 applyTime 都触发
- `onPhaseChanged(ctx, listener)` / `offPhaseChanged(ctx, listener)`：仅 phase 跨界时触发
- 调用顺序：先 timeListeners 后 phaseListeners
- 每个 listener 用 `try-catch` 包裹，单订阅者抛错不影响其它订阅者与时间循环

## 交付物

- `light/tod/plan/tod-phase-1-mvp.md`（本文件）
- `light/tod/plan/tod-roadmap.md`（Phase 2-5 路线大纲）
- `light/tod/tod-types.ts`
- `light/tod/curves/keyframe-curve.ts`
- `light/tod/curves/default-keyframes.ts`
- `light/tod/tod-module.ts`
- `light/types.ts` 追加 TodState 类型 re-export
- `light/index.ts` 桶导出 todModule + TOD 类型
- `light/light-module.ts` 注册分支
- `types/gs.ts` LightingConfig.timeOfDay 字段 + TodConfig 类型
- 测试：`test/tod-module.test.mjs` + `test/tod-keyframe-curve.test.mjs`

## 验收标准

### 业务验收

1. **零配置回归**：`lighting` 完全不含 `timeOfDay` 字段时，整套链路与改造前一致；不加载、不打印任何 TOD 相关日志（除 register 跳过的 info 级 tag）
2. **零图启动**：`lighting.timeOfDay = {}` 即可启动，sky/sun/ambient 跟随 5 段默认关键帧表正常变化；HDRI 通道空转、不报错
3. **24 整点快照**：`setTime(0…23)` 共 24 次调用后，`getSnapshot()` 返回的 sky.elevation / sun.color / ambient.color 与预期默认曲线一致（误差 < 1e-6）
4. **跨 midnight 插值**：`setTime(23.75)` → `setTime(0.25)` 后，phase 应从 night → midnight 渐变（非瞬切到 dawn）
5. **节流**：`play(speed=3600)` 状态下 1 真实秒推进 1 模拟小时；listener 触发次数 ∈ [3, 5]（节流阈值 0.25h，期望 4 次±误差）
6. **事件正确性**：`onTimeChanged` 每次 applyTime 都触发；`onPhaseChanged` 仅在 phase 跨界时触发；payload 字段完整且 `prevPhase !== phase` 仅在跨界时成立
7. **HDRI LRU**：`maxCachedPhases = 2` 时连续访问 3 个 phase，第 1 个被淘汰且 `dispose()` 被调用；当前显示 phase 永不淘汰
8. **HDRI 并发去重**：连续两次 `setTime` 落在同一 phase 触发的两次 applyHdri 仅产生 1 次实际加载请求
9. **manualOverride**：`lockManualOverride()` 后 `setTime(8)` 不会调用任何 sky/ambient/hdri setter；`unlockManualOverride()` 后恢复正常

### 工程验收

1. **ESLint 两步流程通过**：`pnpm eslint --fix` 后 `pnpm eslint --max-warnings=0` 零错误零警告
2. **单元测试通过**：`pnpm build:cjs && node --test test/tod-module.test.mjs test/tod-keyframe-curve.test.mjs`
3. **行数合规**：tod-module.ts 业务行（去注释/空行）≤ 600；keyframe-curve.ts 业务行 ≤ 200
4. **`@changelog` 完整**：所有新增/修改文件头部均有规范的 `@changelog` 块与 `@author DannyCheung`
5. **回归测试**：现有 `test/shadow-module.test.mjs` 等测试套件全部通过，无回归

## 风险与注意

1. **HDRI 加载延迟视觉错位**：首次跨入未缓存 phase 时，sky/sun/ambient 已切但 environment 滞后 200ms~2s。MVP 接受此 trade-off，文档显式告知；Phase 3 用 cross-fade 解决
2. **DebugPanel 适配滞后**：MVP 仅暴露 lockManualOverride 接口，未真正接管 DebugPanel；用户在 DebugPanel 调 sky setter 时 TOD 仍会覆盖，需 DebugPanel 主动调 lock。文档中**显式**声明该约束
3. **shadow camera 跟随**：太阳 elevation 大变化（如 0° → 60°）时，固定的 shadow camera 范围可能裁切阴影。MVP 不处理，Phase 2 评估是否需要 todModule 协调 shadowModule.applyShadow
4. **时区抽象**：仅游戏内 0–24h，不绑定真实日期；`'system'` 模式仅取本地小时+分钟（受系统时区影响），不做任何时区/夏令时处理
5. **首帧时机**：todModule.init 末尾必须主动 setTime(initialHour)，否则 sky/ambient 会停留在 create 时配置的静态值上
6. **Phase 主键合并**：用户 keyframes 必须包含 `phase` 字段（partial 形态唯一必填），否则无法定位合并目标 → init 时校验，缺失抛 warn

## 后续阶段简述（不在本次范围）

- **Phase 2**：DirectionalModule 用户灯按时段调强度 + CloudModule 亮度/透明度联动
- **Phase 3**：PointLightModule 昼隐夜显 + HDRI cross-fade（双纹理渐变）
- **Phase 4**：物理近似曲线（经纬度 + 日期）+ 关键帧调试编辑器
- **Phase 5（可选）**：月相、shadowModule camera 自适应、雾色/天空盒色调联动
