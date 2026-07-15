# Phase 5 — AudioZone 触发联动

> **依赖**：Phase 3（bgmModule.handleZoneEnter/Leave）+ Phase 4（sfxModule.handleZoneEnter/Leave；3D SFX holder 定位需要 zone center）
> **下一阶段**：Phase 6 Vue 面板 + 文档

## 目标

- 引入 `audioZoneModule`（priority=74），从 metajson `audio.audioZones[]` 解析触发空间。
- 每帧从 characterManager 取玩家位置，做 sphere/box 包含判定，对比上帧状态计算 enter/leave 集合。
- enter → 调用 `bgmModule.handleZoneEnter` + `sfxModule.handleZoneEnter`；leave → handleZoneLeave。
- 玩家进 zone 才播放、出 zone 即暂停（保留进度，重入续播）。
- **回填**：将 3D SFX 中以 `trigger:{type:'audioZone', zoneId:...}` 绑定的 holder 重定位到 zone center（修正 Phase 4 的 (0,0,0) 兜底）。

## 范围

- **新增**：
  - `audio/audio-zone/audio-zone-module.ts`
  - `audio/audio-zone/zone-utils.ts` — 纯函数 + AudioZoneRuntime 类型
- **修改**：
  - `audio/types.ts` — 追加 `AudioZoneState`
  - `audio/audio-module.ts` — `init` 内按 `audio.audioZones?.length > 0` 注册 audioZoneModule
  - `audio/sfx/sfx-module.ts` — Phase 4 创建 3D SFX 时若绑定 zoneId，定位逻辑从 (0,0,0) 兜底改为查 audioZones（zone 不存在仍兜底 + warn）
- **不涉及**：Vue 面板、metajson 实际样本（Phase 6 一起）

## 关键设计

### 1. zone-utils.ts — 纯函数 + Runtime 类型

- `AudioZoneRuntime` —— 把 `AudioZoneConfig` 从联合类型展开为运行时友好的对象，预算 `radiusSq`（避免每帧 sqrt）+ `halfSize`（box 半边长缓存）：
  ```typescript
  export interface AudioZoneRuntime {
    id: string;
    shape: 'sphere' | 'box';
    center: THREE.Vector3;
    radiusSq?: number;            // sphere
    halfSize?: THREE.Vector3;     // box
    config: AudioZoneConfig;
  }
  export function buildZoneRuntime(cfg: AudioZoneConfig): AudioZoneRuntime;
  export function isPointInZone(pos: THREE.Vector3, zone: AudioZoneRuntime): boolean;
  ```
- `isPointInZone`：sphere 用 `pos.distanceToSquared(center) <= radiusSq`；box 用 6 次比较（`Math.abs(pos.x-c.x) <= halfSize.x` 三个轴）。
- 纯函数无状态，便于单测。

### 2. AudioZoneState

```typescript
export interface AudioZoneState {
  zones: AudioZoneRuntime[];
  /** 上一帧玩家所在 zone 的 id 集合（用于差集计算 enter/leave） */
  prevInside: Set<string>;
  /** 复用的玩家位置临时变量（避免每帧 new Vector3） */
  tmpPos: THREE.Vector3;
  /** 节流：每隔 N 帧检测一次（性能预留，默认 1=每帧） */
  detectInterval: number;
  frameCounter: number;
}
```

### 3. 每帧检测算法（O(N)，N≤10）

```
update(dt, ctx):
  if (++frameCounter % detectInterval !== 0) return;

  playerPos = characterManager.getCharacter()?.getPosition()  // null-safe
  if (playerPos == null) return;                              // 角色未就绪，跳过

  currInside = new Set()
  for zone in zones:
    if isPointInZone(playerPos, zone):
      currInside.add(zone.id)

  // 差集
  for id in currInside:
    if !prevInside.has(id):
      bgmModule.handleZoneEnter(ctx, id)
      sfxModule.handleZoneEnter(ctx, id)

  for id in prevInside:
    if !currInside.has(id):
      bgmModule.handleZoneLeave(ctx, id)
      sfxModule.handleZoneLeave(ctx, id)

  prevInside = currInside  // 引用替换
```

注意点：
- **节流策略**：默认每帧检测（detectInterval=1）；后续若 zone 数量增多，可调高到 5（约 12Hz @60fps），人耳可接受
- **角色未就绪**：character-manager 在 SceneManager.bootstrap 之前可能未创建；early-return 不报错
- **嵌套/重叠 zone**：差集逻辑天然支持同一玩家同时位于多个 zone（每个 zone 独立 enter/leave 事件流）
- **跨场景重置**：dispose 时清空 prevInside；玩家位置不会触发"上次场景的 leave"
- **进入即播规则**：玩家初始位置就在 zone 内时，第一次 update 即触发 enter（prevInside 初始为空集 → 立即视为新进入，符合直觉）

### 4. characterManager 引用方式

`getModule(ctx, viewportModule)` 不直接持有 character；character-manager 仍是非 ECS 风格的旧管理器（scene-manager.ts 持有）。两种方案：

- **方案 A（原推荐 / 已废弃）**：通过 `EngineContext` 临时暴露 `characterManagerLike` 鸭子接口（仅 `getCharacterPosition(): Vector3 | null`），与 `ConfigManagerLike` 同套手法。需要在 `types/engine.ts` 追加，并由 SceneManager 在传入 EngineContext 时桥接。
- **方案 B（备选 / EVOL-20260529-001 重新启用）**：audio-zone-module 内部 `import { getSceneManagerInstance } from ...` —— 简单但污染 ECS 依赖洁净度。

**【EVOL-20260529-001 决策更新（2026-05-29）】方案 A 已废弃，回滚到方案 B。**

> 历史：本文档原采用方案 A，引入 `CharacterPositionProvider` 接口（types/engine.ts v2.6.0）、`EngineContext.character` 字段、`WebEngine.setCharacterProvider()` 注入通道（v1.1.0）、`SceneManager` 构造尾桥接（v3.2.0）。
>
> 反向决策原因：
> 1. **WebEngine 抽象层污染**：character 是业务概念，不应进入 `types/engine.ts` / `web-engine.ts` 抽象。`CharacterPositionProvider` 与 `ConfigManagerLike` 不同 —— 后者是引擎级配置门面（每个模块都可能用到），前者只服务 audio 一个模块，性价比不对等。
> 2. **过渡定位明确**：character-manager 后续会 ECS 化，届时 audio 模块改用 `getModule(ctx, characterModule)` 获取，与"sceneManager 单例直读"耦合度本质等价。
> 3. **项目内已有先例**：scene-manager.ts 中 4DGS 模块（`gracia4DGSThreeJSManager.updateListenerPosition`）即采用 `characterManager.getActiveCharacter().getPosition()` 直读模式，说明业务直读是项目内已被接受的过渡范式。
>
> 落地方式（方案 B 实现细节）：
> - `scene-manager.ts` 模块作用域新增 `let _sceneManagerInstance: SceneManager | null` + 导出 `getSceneManagerInstance()` 函数；构造尾赋值，dispose 末尾清空。
> - SceneManager 类新增 `public getCharacterManager(): CharacterManager | null` 方法（不开放写入权限，仅暴露只读引用）。
> - audio-zone-module.ts 改用 `getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition() ?? null`，整链路 optional chaining 保证角色未就绪时返回 null（行为与原 `character?.getCharacterPosition()` 完全一致）。
> - WebEngine 层全量清理：删除 `CharacterPositionProvider` 接口（types/engine.ts v2.7.0）、`EngineContext.character` 字段、`WebEngine._characterProvider` 字段 / 构造参数 / `setCharacterProvider` 方法 / `buildEngineContext` 中 character 字段（web-engine.ts v1.2.0）、`SceneManager` 构造尾桥接调用（scene-manager.ts v3.3.0）。
>
> 未来迁移路径（character ECS 化完成后）：
> - 新增 `characterModule: IEngineModule<CharacterModuleState>`，state 持有 active character 引用与位置访问 API。
> - audio-zone-module 内 `getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition()` 改为 `getModule(gameContext, characterModule).getActivePosition()`。
> - 移除 `getSceneManagerInstance()` / `getCharacterManager()` 桥接（如无其它消费者）。

> ⚠️ **注意**：以下 §4 后半段（含示意代码 `CharacterPositionProvider` 接口定义、`SceneManager.bootstrap` 桥接示意）仅作为历史记录保留，实际代码以 EVOL-20260529-001 落地版本为准。

**采用方案 A**：与 light-ecs 引入 ConfigManagerLike 的范式一致；新增 `CharacterPositionProvider` 接口：

```typescript
export interface CharacterPositionProvider {
  /** 返回 null 表示角色未就绪（zone 检测应跳过本帧） */
  getCharacterPosition(): THREE.Vector3 | null;
}
```

在 EngineContext 中追加 `character?: CharacterPositionProvider`（v2.6.0）；SceneManager.bootstrap 时由实例桥接 `() => characterManager.getCharacter()?.getPosition() ?? null`。

### 5. SFX 3D holder 定位回填

Phase 4 中 SFX trigger.type==='audioZone' 时 holder 定位走 (0,0,0) 兜底。Phase 5 引入 audioZones 后，sfxModule 在自身 init 内也读 audio.audioZones[] 临时建索引（不依赖 audioZoneModule 是否注册），把 holder 定位到对应 zone center；audioZones 缺失或 zoneId 找不到时仍兜底 (0,0,0) + warn。

## 交付物

- `audio/audio-zone/audio-zone-module.ts`（新增）
- `audio/audio-zone/zone-utils.ts`（新增，含 buildZoneRuntime + isPointInZone + 类型）
- `audio/types.ts`（追加 AudioZoneState）
- `audio/audio-module.ts`（追加 register 分支；`@changelog` v1.3.0）
- `audio/sfx/sfx-module.ts`（holder 定位逻辑回填；`@changelog` 追加条目）
- `types/engine.ts`（追加 `CharacterPositionProvider` + EngineContext.character；`@changelog` v2.6.0）
- `scene-manager.ts`（bootstrap 桥接，1-3 行）
- 所有变更文件 `@changelog` + `@author` 完整

## 验证方式

| # | 步骤 | 通过标准 |
|---|---|---|
| 1 | tsc --noEmit | 0 error |
| 2 | metajson 配 1 条 sphere zone(center, r=8) + 1 条 audioZone-trigger 的 3D SFX | 玩家走入 → 听到 SFX；走出 → 静音；再走入 → 续播（有进度） |
| 3 | 进入 zone 时观察控制台 | 见 `[AudioZoneModule] enter zone=xxx`（建议加 debug 级日志，可通过 ?audioDebug=1 打开） |
| 4 | metajson 配 box zone(center, size:{x:10,y:4,z:10}) | 玩家在长方体内播放；走出立即停 |
| 5 | 配 2 个嵌套 zone（小球在大球内）+ 各自绑定 SFX | 进小球时两个都响；离开小球只剩大球响；离开大球全停 |
| 6 | 角色未创建（character-manager 还没 bootstrap）就有 audio update | 不报错；early-return |
| 7 | 玩家初始位置已在 zone 内 | 进入场景 + 解锁后立即触发 enter（不需要先离开再进入） |
| 8 | sfx trigger 引用不存在的 zoneId | warn；不阻塞其他正确配置 |
| 9 | 销毁场景 | prevInside 清空；ZoneRuntime 清空；无监听残留 |
| 10 | 性能：单场景 5 个 zone，每帧 update 耗时 | < 0.05ms（profiler 抓帧确认） |

## 验收标准（DoD）

- ✅ tsc 通过；无 console.error
- ✅ enter / leave 检测准确（无误触、无漏触）
- ✅ 嵌套 / 重叠 zone 行为正确
- ✅ 暂停后续播（玩家走出再走回，从原进度继续，不是从头）
- ✅ 角色未就绪时不崩溃
- ✅ unregister 干净（无监听 / 引用残留）
- ✅ `@changelog` + `@author` 完整

## 风险与注意

- **风险 1**：character-manager 是旧风格管理器，引入鸭子接口有一定改造成本但低风险（参考 ConfigManagerLike 已有先例）。若团队不接受可降级方案 B。
- **风险 2**：边界抖动 —— 玩家正好站在 zone 边界，每帧来回穿越会导致频繁 enter/leave。当前不实现迟滞（hysteresis）；若联调发现严重抖动 → Phase 6 加 `enterRadius < leaveRadius` 软迟滞（YAGNI 暂不做）。
- **风险 3**：zone 旋转 —— 当前 box zone 仅支持 AABB（无旋转）。如需 OBB → 后续扩展 `rotation?: Vector3D`，判定改为先把 pos 反变换到 zone 局部空间再 AABB。本期不做。
- **风险 4**：`pos.distanceToSquared` 与 `radiusSq` 单位一致；config 中的 radius 单位为米（与 metajson 中 `meterScale` 已对齐，不需额外换算）。
- **注意**：zone 中心 `center` 是世界坐标；与场景中 region-replace 的世界原点 rebase 不冲突（character.getPosition 返回的是 rebase 后的世界坐标，zone center 在 metajson 中也是世界坐标）。如未来引入大场景 rebase，需要把 zone center 也加上 worldOffset 修正——本期不涉及。
