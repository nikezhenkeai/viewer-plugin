# Audio ECS 模块迭代计划总览

> 本目录存放音频模块（BGM + SFX + AudioZone 触发）的渐进式迭代计划。
> 风格与 `light/plan/phase-N-*.md` 对齐：每个 Phase 都是**独立可联调**的最小闭环，按编号串行执行。
>
> **最终目标**：基于 ECS 标准（与 `lightModule` 完全同构）实现 viewer-sdk 的音频能力，支持 metajson 配置驱动、AudioZone 进入触发、Debug 面板与产品级音量面板。

---

## 设计基线（不可违背）

- **完全复用 light-ecs 范式**：`class implements IEngineModule<State>` + 全局单例导出 + `getModule(ctx, this)` 取 state + `assertModuleRegistered` 静态 API 护栏 + 「字段存在即启用」（无 `enabled`）+ 串行 `await engine.register` 子模块。
- **不新增第三方音频库**：仅使用 `THREE.Audio` / `THREE.PositionalAudio` / `THREE.AudioListener` / `THREE.AudioLoader`（项目已依赖 `three`）。
- **音量层级**：`trackVolume * categoryMaster (Bgm/Sfx) * masterVolume * (muted ? 0 : 1)`，统一通过 listener.gain 与各 Audio.gain 节点协同。
- **`@changelog` 头注释**：所有新增 / 重度修改的代码文件必须维护 `@changelog` 表格 + `@author {git_user}`（项目规则 §3.1）。

---

## 模块编排（最终态）

| 模块 | priority | 职责 | 引入 Phase |
|---|---|---|---|
| `audioModule` (主) | **70** | 创建 `audioGroup: THREE.Group` 挂到 scene；按 audio 子字段串行 register 子模块；暴露统一静态 API | Phase 2 |
| `listenerModule` | **71** | `THREE.AudioListener` 挂到 viewport.camera；首次手势 `AudioContext.resume()`；维护音量/静音 flag | Phase 2 |
| `bgmModule` | **72** | `Map<id, THREE.Audio>` 2D BGM；预加载 + autoPlay；`handleZoneEnter/Leave` | Phase 3 |
| `sfxModule` | **73** | `Map<id, THREE.Audio \| PositionalAudio>` + 3D holder Group；2D/3D 双轨；`handleZoneEnter/Leave` | Phase 4 |
| `audioZoneModule` | **74** | 每帧从 characterManager 取玩家位置；sphere/box 包含判定；prev/curr Set 差集 → enter/leave；调子模块 handler | Phase 5 |

priority 选位（70 段）说明：character=20、npc=30、light=60、cloud=81、debug=90、renderer=999；70 段位于角色 / 光照之后，云 / 调试 / 渲染之前，符合「先有玩家位置 + 灯光，再处理音频」的逻辑顺序。

---

## 6 个迭代（依赖关系 & 可验证产物）

```
Phase 1 (types & config)
   │
   ▼
Phase 2 (audioModule + listenerModule 骨架) ── 此时已能在 DevTools 看到 listener 挂相机、AudioContext 解锁
   │
   ▼
Phase 3 (bgmModule, 2D + always 触发) ── 此时进入场景能听到 BGM
   │
   ▼
Phase 4 (sfxModule, 2D + 3D) ── 此时能 always 播放 3D 音源（走近变响）
   │
   ▼
Phase 5 (audioZoneModule) ── 此时进入 zone 才播放对应音频
   │
   ▼
Phase 6 (Vue 面板 + 对比文档 + metajson 示例) ── 此时面向用户的完整功能闭环
```

| # | 文件 | 标题 | 关键交付 | 主要验证 |
|---|---|---|---|---|
| 1 | [phase-1-types-and-config.md](./phase-1-types-and-config.md) | 类型与配置层 | `AudioConfig` 等 types；`ConfigManager.getAudioConfig`；`ConfigManagerLike` 鸭子接口扩展 | tsc 通过；metajson 写 `audio` 字段无报错；`configManager.getAudioConfig()` 返回正确 |
| 2 | [phase-2-ecs-skeleton.md](./phase-2-ecs-skeleton.md) | ECS 骨架（audioModule + listenerModule） | 主模块 + listener 子模块骨架；audioGroup 挂 scene；listener 挂 camera；首次手势解锁 AudioContext | DevTools scene 树见 `AudioGroup`；camera 子节点见 `AudioListener`；首次点击后 `audioCtx.state==='running'` |
| 3 | [phase-3-bgm-2d.md](./phase-3-bgm-2d.md) | BGM 子模块（2D + always 触发） | `bgmModule` 预加载 + 播放；静态 API：`playBgm/stopBgm/pauseBgm/setBgmMasterVolume/setMuted` | metajson 配 always BGM → 进入场景自动播放；控制台调 API 暂停/恢复/调音量生效 |
| 4 | [phase-4-sfx-2d-3d.md](./phase-4-sfx-2d-3d.md) | SFX 子模块（2D + 3D PositionalAudio） | `sfxModule`；2D `THREE.Audio`、3D `THREE.PositionalAudio` + holder Group；静态 API：`playSfx/stopSfx/setSfxMasterVolume` | always 2D SFX 全场恒定；3D SFX 走近变响 / 远离变弱；左右移动声像切换 |
| 5 | [phase-5-audio-zone.md](./phase-5-audio-zone.md) | AudioZone 触发联动 | `audioZoneModule`；sphere/box 包含判定；prev/curr Set 差集；enter/leave 调子模块 handler | 玩家进 zone → 关联音频开始/恢复；出 zone → 暂停；切换无突变；嵌套 zone 行为正确 |
| 6 | [phase-6-panels-and-docs.md](./phase-6-panels-and-docs.md) | 调试面板 + 产品面板 + 对比文档 + metajson 示例 | `useAudioParams`；DebugPanel 音频分区（含本地文件测试）；新建 `AudioPanel.vue`；`docs/audio-spatial-vs-2d-comparison.md`；metajson 追加示例 | 本地文件上传可试听；两面板音量/静音双向同步；对比文档可读；示例 metajson 联调通过 |

---

## 全局验证矩阵（执行完 6 Phase 后必须全部通过）

| 维度 | 验证点 | 通过标准 |
|---|---|---|
| **构建** | `tsc --noEmit` 在 viewer-sdk 与 scene-operator-template 全部通过 | 0 error |
| **ECS 注册** | `webEngine.use(audioModule).launch()` 后 audioModule + 子模块全部注册成功 | 控制台见 `[AudioModule] init done` 与各子模块同款日志 |
| **配置驱动** | `audio` 字段缺失 → 不 register audioModule（最小开销） | 控制台无 audio 相关日志、scene 中无 AudioGroup |
| **BGM 自动播放** | metajson 配 `trigger:{type:'always'}` 的 BGM | 进入场景 + 首次点击后立即播放 |
| **空间音效** | 3D SFX 距离衰减与声像 | 走近响、远离弱；左右移动左右声道切换 |
| **AudioZone 触发** | 进入 sphere/box zone 时 enter，离开时 leave | 触发 / 暂停 时机准确，无误触 |
| **本地文件调试** | DebugPanel 上传本地音频 → 选 BGM/SFX、2D/3D → 播放 | 试听成功，停止/移除可用 |
| **音量面板同步** | DebugPanel 与 AudioPanel 调音量双向同步 | 任一处变更，另一处滑条与数值同步 |
| **资源释放** | `webEngine.unregister(audioModule)` / 页面销毁 | listener 从 camera 移除；audioGroup 从 scene 移除；无 GPU/AudioContext 残留 |
| **iOS Safari** | 真机 / Safari + iPhone 模拟器 | 首次手势后 AudioContext.state === 'running'，BGM 播放正常 |

---

## 不在本批次范围（明确排除）

- 音频淡入 / 淡出（fade in/out） —— 留作下期；本期 play/stop 即时切换
- region-based 触发 / InteractionZone 触发 —— 用户已选 AudioZone 唯一
- 微信小程序适配（`packages/mini-plugin`） —— 仅 H5
- 音频流式加载（streaming） —— 全部一次性 buffer 加载
- 混响、3D occlusion、动态遮挡 —— 高级效果，下期评估

---

## 完成定义（DoD）

- ✅ 6 个 Phase 全部完成且通过各自的"验收标准"
- ✅ 全局验证矩阵全部通过
- ✅ 所有新增 / 重度修改文件维护 `@changelog` + `@author`
- ✅ `docs/audio-spatial-vs-2d-comparison.md` 输出
- ✅ 至少 1 个 metajson 文件包含 audio 示例可联调
