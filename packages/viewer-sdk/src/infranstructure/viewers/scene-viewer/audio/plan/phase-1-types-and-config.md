# Phase 1 — 类型与配置层

> **依赖**：无（起点）
> **下一阶段**：Phase 2 ECS 骨架

## 目标

- 在 `types/gs.ts` 与 `types/engine.ts` 中沉淀音频模块的所有公共类型，建立配置契约。
- 让 `ConfigManager` 能从 metajson 中读出 `audio` 配置，但**暂不消费**（消费在后续 Phase 完成）。
- 这一阶段**不引入任何运行时副作用**，是纯类型/读取层基础设施。

## 范围

- 仅修改：
  - `packages/viewer-sdk/src/types/gs.ts`
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts`
  - `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/config-manager.ts`
- 不涉及：任何 ECS 模块新增、Vue 面板、metajson 修改

## 关键设计

### 1. `types/gs.ts` — 新增类型

`ProjectConfig` 增加可选字段：

```typescript
export interface ProjectConfig {
  // ... existing
  /** 音频配置（可选，不配置则不启用音频模块） */
  audio?: AudioConfig;
}
```

新增类型（与 `LightingConfig` / `SkyConfig` 同层）：

```typescript
export interface AudioConfig {
  /** Listener 全局音量与静音 */
  listener?: AudioListenerConfig;
  /** 背景音乐（默认 2D） */
  bgm?: AudioBgmConfig[];
  /** 音效（支持 2D / 3D） */
  sfx?: AudioSfxConfig[];
  /** 音频触发空间定义（被 sfx/bgm 通过 trigger.zoneId 引用） */
  audioZones?: AudioZoneConfig[];
}

export interface AudioListenerConfig {
  /** 总主音量 0-1（默认 1） */
  masterVolume?: number;
  /** BGM 类音量 0-1（默认 1） */
  bgmMasterVolume?: number;
  /** SFX 类音量 0-1（默认 1） */
  sfxMasterVolume?: number;
  /** 全局静音 */
  muted?: boolean;
}

export interface AudioBgmConfig {
  id: string;
  url: string;
  /** BGM 默认 2D（语义清晰） */
  kind?: '2d';
  loop?: boolean;
  /** 单条音轨音量 0-1（默认 1） */
  volume?: number;
  /** trigger.type==='always' 时进入场景立即播放 */
  autoPlay?: boolean;
  trigger: AudioTriggerConfig;
}

export interface AudioSfxConfig {
  id: string;
  url: string;
  /** 必填：2d 全局 / 3d 空间音效 */
  kind: '2d' | '3d';
  loop?: boolean;
  volume?: number;
  autoPlay?: boolean;
  // ===== 3D-only =====
  /** 参考距离（默认 1，单位 m），refDistance 内为最大音量 */
  refDistance?: number;
  /** 衰减系数（默认 1，越大衰减越快） */
  rolloffFactor?: number;
  /** 最远可听距离（默认 10000） */
  maxDistance?: number;
  /** Web Audio 衰减模型（默认 'inverse'） */
  distanceModel?: 'linear' | 'inverse' | 'exponential';
  /** 3D 自定义音源世界坐标（与 trigger.zoneId 二选一；都缺时退化为 listener 位置即等同 2D） */
  position?: Vector3D;
  trigger: AudioTriggerConfig;
}

export type AudioTriggerConfig =
  | { type: 'always' }                              // 进入场景 + 首次手势后立即播放
  | { type: 'audioZone'; zoneId: string };          // 玩家进入 zone 才播放

export type AudioZoneConfig =
  | { id: string; shape: 'sphere'; center: Vector3D; radius: number }
  | { id: string; shape: 'box';    center: Vector3D; size: Vector3D };
```

设计说明：

- 「字段存在即启用」（与 `lighting.cloud / sky` 一致，无 `enabled` 字段，ADR-7 / D-6）。
- `Vector3D` 复用 `gs.ts` 已有定义（line 27），保持一致。
- 不在本期定义 `kind: 'positional'` 的 BGM —— BGM 概念上就是 2D 全场覆盖；强制 `kind?: '2d'` 是为编辑器提示，不限制运行时（实现侧仍按 2D 处理）。
- `AudioZoneConfig` 用区分联合（discriminated union by `shape`），TS 可在使用处自动收窄。

### 2. `types/engine.ts` — 扩展 `ConfigManagerLike`

参考 v2.4 引入 `getLightingConfig` 的方式：

```typescript
export interface ConfigManagerLike {
  getLightingConfig(): unknown;
  /** v2.5 新增：返回 SceneConfig.audio；audioModule.init 内做鸭子类型收窄 */
  getAudioConfig?(): unknown;
}
```

加 `?` 保持向后兼容（仅 audioModule 需要它）；`audioModule.init` 内 `(ctx.configManager as ConfigManager).getAudioConfig?.()` 收窄。

### 3. `config-manager.ts` — 实现 `getAudioConfig`

镜像 `getLightingConfig` 的实现：

```typescript
public getAudioConfig(): AudioConfig | undefined {
  return this._projectConfig?.audio;
}
```

无副作用，纯字段透出。

### 4. `@changelog` 更新

- `types/gs.ts` 新增 `v1.3.0` 条目：「新增 AudioConfig 系列类型；ProjectConfig 增加 audio?: AudioConfig」
- `types/engine.ts` 新增 `v2.5.0` 条目：「ConfigManagerLike 追加 getAudioConfig?；audioModule 鸭子类型收窄入口」
- `config-manager.ts` 新增条目：「实现 getAudioConfig() 透出 ProjectConfig.audio」

## 交付物

- `types/gs.ts` 新增 7 个 export interface / type（`AudioConfig` / `AudioListenerConfig` / `AudioBgmConfig` / `AudioSfxConfig` / `AudioTriggerConfig` / `AudioZoneConfig`）+ `ProjectConfig.audio` 字段
- `types/engine.ts` 的 `ConfigManagerLike` 扩展 `getAudioConfig?`
- `config-manager.ts` 新增 `getAudioConfig(): AudioConfig | undefined`
- 三个文件的 `@changelog` 头注释同步更新

## 验证方式

| # | 步骤 | 通过标准 |
|---|---|---|
| 1 | 在 viewer-sdk 根目录执行 `tsc --noEmit` | 0 error |
| 2 | 在任意一个 metajson 文件（如 `proj_chinese_garden/model.meta.region_replace_spark_npc-v3.json`）追加一段 dummy `audio: { bgm: [{ id:"t", url:"x", trigger:{type:"always"} }] }` | metajson schema 不报错；ts 端 `ProjectConfig` 类型推断正确 |
| 3 | 在 `config-manager.ts` 临时 console.log `this.getAudioConfig()` | 进入有 audio 字段的场景能打印出对象；进入无 audio 字段的场景打印 undefined |
| 4 | grep 全工程 `LightingConfig` 引用未受影响 | 旧调用全部存活 |
| 5 | （清理）移除步骤 2、3 的临时代码 | git status 干净 |

## 验收标准（DoD）

- ✅ 类型在 IDE 中可被引用（`import type { AudioConfig } from '@/types/gs'` 可解析）
- ✅ tsc 全工程构建通过
- ✅ 旧 lighting / cloud 等模块功能完全不受影响（grep 验证）
- ✅ 三个文件 `@changelog` 块完整、`@author` 字段填正确

## 风险与注意

- **风险 1**：`Vector3D` 已被多处使用，复用而非新建，避免类型分裂。
- **风险 2**：本 Phase **不能**触发 audioModule 的 register —— 只是定义类型与读取入口；任何运行时行为都留给 Phase 2+。
- **注意**：`AudioZoneConfig.size`（box）按 **AABB 全尺寸** 语义（`size.x` = 完整 X 长度），不是半边长；后续判定函数遵循此约定。
