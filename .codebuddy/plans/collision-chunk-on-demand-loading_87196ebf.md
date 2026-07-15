---
name: collision-chunk-on-demand-loading
overview: 梳理 viewer-sdk 当前各资源（高斯泼溅/collision/terrain/NPC/角色/阴影）加载流程并输出流程图；为 collision 设计独立分块的输入数据结构（中心点/长宽高/旋转），并基于用户位置实现"简策略"按需加载（当前块+紧邻块加载、离开即卸载、不预加载、不空气墙），同时评估其他模块是否需要同步修正。
todos:
  - id: design-doc
    content: 在 docs/design/collision-chunked-loading.md 落地设计文档（含三张 Mermaid 流程图、类型定义、评估结论与风险表）
    status: completed
  - id: explore-apis
    content: 使用 [subagent:code-explorer] 扫描 PhysicsWorldManager / ShadowModule / RegionReplaceStrategy 现有 API 契约，输出复用清单到设计文档附录
    status: completed
  - id: types-extend
    content: 扩展 types/gs.ts：新增 CollisionModule / CollisionLoadConfig / ChunkedCollision，将 Collision 类型整体替换为 ChunkedCollision（不再保留单文件路径）
    status: completed
    dependencies:
      - design-doc
  - id: collision-manager-rewrite
    content: 重写 collision-manager.ts：实现分块状态机、OBB 包含/紧邻判定、loadChunk/unloadChunk、onChunkChanged 事件、isInitialChunkReady、保持 getCollisionMeshes 调用签名
    status: completed
    dependencies:
      - types-extend
      - explore-apis
  - id: scene-manager-integrate
    content: 改造 scene-manager.ts：loadSceneCollision 改为 await isInitialChunkReady、animate 增加 collisionManager.update 调用、注册 onChunkChanged 回调刷新弹簧臂 Fallback
    status: completed
    dependencies:
      - collision-manager-rewrite
  - id: self-verify
    content: 联调验证：单文件降级路径、分块首屏加载、跨块移动加载/卸载、保留脚下块、World Origin Rebase 协同、Rapier/Fallback 弹簧臂双模式
    status: completed
    dependencies:
      - scene-manager-integrate
---

## 用户需求

阅读 viewer-sdk 各资源加载逻辑，输出当前加载流程图，并基于「collision 已经做好分块（中心点位置、长宽高、旋转角度）」的前提，设计：

1. collision 每个分块的输入数据结构
2. 基于用户实时位置的 collision 按需加载策略
3. 评估其他模块（terrain / npc / 高斯泼溅 / 阴影 lightMesh / 弹簧臂）是否需要相应修正

## 已确认的边界条件

- **分块对齐**：collision 与高斯泼溅 RegionModule 完全解耦，自有一套位置→分块映射索引
- **承载格式**：每块为独立 GLB 文件，沿用 `createMeshColliderFromGLB`
- **加载策略**：简策略 — 仅按当前位置加载/卸载当前块及紧邻块，不预加载远处块、不创建空气墙
- **本次范围**：只设计 collision 分块，其他模块仅给出"是否需要修正"的明确结论，不展开设计

## 核心交付物

- 当前各资源加载流程图（高斯泼溅 / collision / terrain / npc / 角色 / 阴影 lightMesh / 弹簧臂）
- `CollisionConfig` + `CollisionModule` 类型设计（含向后兼容降级路径）
- 位置→分块映射算法（OBB 包含判定 + 紧邻判定 + 是否需要空间加速）
- collision 分块按需加载状态机与触发流程（含 World Origin Rebase 协同）
- 其他模块影响评估结论清单
- 改造代码落点清单 + 风险与缓解建议

## 视觉效果

非 UI 类需求，输出方案文档为主，包含 Mermaid 流程图与 TypeScript 类型定义。

## 1. 技术栈选型

延续 viewer-sdk 现有技术栈，**不引入新依赖**：

- **TypeScript** + Three.js（场景图、Mesh、Vector3、Euler、Box3）
- **Rapier 3D**（@dimforge/rapier3d-compat）— 通过现有 `PhysicsWorldManager` 封装
- **GLTFLoader** — three/examples/jsm/loaders/GLTFLoader.js，复用现有 GLB 加载链路
- **类型替换** — `packages/viewer-sdk/src/types/gs.ts`，`Collision` 整体替换为 `ChunkedCollision`（仅支持分块模式，不再保留单文件路径）

## 2. 实现策略（高层方案）

**核心思路**：将 `CollisionManager` 从「单文件整体加载」升级为「分块按需加载」，独立维护一套与高斯地块解耦的位置→分块映射。由 `SceneManager.animate()` 主循环每帧驱动 `CollisionManager.update(worldPosition)`，状态机判断进入新块时加载、离开紧邻范围时卸载（不在 CollisionManager 内部做 throttle，每帧一次的 O(N) OBB 扫描在 N<100 量级下开销可忽略；如未来需要节流，由调用方 SceneManager 统一控制频率）。每个 collision 块复用现有 `createMeshColliderFromGLB` 单元，块 id 直接作为 `physicsWorldManager.rigidBodies` 的 key，卸载时调用 `removeRigidBody(id)` 回收。

**关键技术决策**：

| 决策点 | 选择 | 理由 |
| --- | --- | --- |
| 分块定位算法 | **OBB 包含判定**（中心+长宽高+旋转） | 用户已声明每块为带旋转的 OBB；将世界点逆变换到块本地坐标系后做 AABB 判定即可，简单可靠 |
| 紧邻判定 | **OBB 中心距离 + 包围球半径粗筛 + AABB 距离细筛** | 简策略不需要可达性检查；分块数预期 < 100 量级，线性扫描 O(N) 足够，无需空间加速结构 |
| 状态机 | **loadedModuleIds + loadingPromises + currentModuleId + neighborModuleIds** | 复刻 RegionReplaceStrategy 的状态管理范式，降低认知成本；不引入 preloadedModuleIds（简策略不预加载远处块） |
| 检测频率 | **每帧调用 update**，CollisionManager 内部不做 throttle | OBB 扫描 O(N) 在 N<100 时单帧 <0.1ms 可忽略；保持单一职责，节流策略（若未来需要）由调用方 SceneManager 统一管理 |
| World Origin Rebase 协同 | **加载时位置 = block.center + currentWorldOffset** | physicsWorldManager.offsetAllBodies 已平移所有 rigidBody，新加载块必须按当前 worldOffset 偏移，否则错位 |
| 卸载策略 | **离开当前块且超出紧邻范围立即卸载**，但**强制保留角色脚下块** | 防止角色坠落；脚下块通过 isPositionInOBB 判定 |
| 类型设计 | **Collision 整体替换为 ChunkedCollision** | 业务侧统一切换到分块格式，类型简单清晰；上游配置同步迁移 |


**性能与可靠性**：

- 时间复杂度：每帧 O(N) 扫描（N < 100 块），单帧 <0.1ms，CPU 可忽略
- 异步链路：GLTFLoader 加载非阻塞，紧邻块用 `Promise.allSettled` 并发，单块失败不阻断
- 内存：常驻 trimesh BVH 与可见区域成正比，相比单文件整张加载显著降低
- 失败兜底：失败 id 记入黑名单避免反复重试

## 3. 实现注意事项（执行细节）

- **沿用现有日志风格**：`console.log('🏗️ ...')` / `console.warn` / `console.error`，与 CollisionManager 现有日志保持一致；勿引入新 logger 库
- **避免 N+1 加载**：紧邻块批量加载用 `Promise.allSettled`，单块失败不阻断其他块
- **避免重复创建**：进入新块前先查 `loadedModuleIds` / `loadingPromises`；同 id 的并发加载请求合并到同一个 Promise
- **isCharacterAndCollidersReady 语义**：当前判定 `rigidBodies.size > 0`，分块化后首屏只要加载了 1 个块就为 true，语义自然兼容；首屏块（角色出生点+紧邻）的 await 由 SceneManager 通过新增的 `isInitialChunkReady()` 控制
- **collisionMeshes 池动态化**：内部用 `Map<moduleId, Mesh[]>` 维护，对外仍 flatten 返回数组以保持调用签名不变
- **shadowModule.setupLightMesh 时机**：分块化下仅用首屏块的 collisionRoot，其他块加载时 lightMesh 不动态更新（评估结论：本次不展开实现）
- **入口签名**：`loadSceneCollisionFromUrl(collision: ChunkedCollision, characterSpawnPosition: THREE.Vector3)`，单文件路径已废弃，调用方需迁移到分块配置
- **dispose 完整性**：分块化后 dispose 需遍历 loadedModuleIds 调用 removeRigidBody，并清空 collisionMeshes Map
- **World Origin Rebase 期间加载**：rebase 开始时 abort 进行中的块加载请求；rebase 结束后由下一轮 update 自然触发重新加载

## 4. 架构设计

### 4.1 当前各资源加载流程图（改造前）

```mermaid
sequenceDiagram
    autonumber
    participant SM as SceneManager
    participant CFG as loadConfig
    participant GS as GaussianSplattingManager
    participant CM as CollisionManager
    participant TM as TerrainManager
    participant CH as CharacterManager
    participant SH as ShadowModule
    participant NPC as NPCManager
    participant SA as SpringArm

    SM->>CFG: 1. loadConfig 读 sceneConfig
    CFG-->>SM: collision/terrain/gs/npcs 配置

    par 并行启动
        SM->>GS: 2a. loadGaussianSplatsStep 启动 RegionReplaceStrategy
    and
        SM->>CM: 2b. loadSceneCollision 整张 GLB
        CM->>CM: GLTFLoader.loadAsync
        CM->>CM: traverse 收集 collisionMeshes
        CM->>CM: createMeshColliderFromGLB scene_collision
        CM-->>SM: collisionRoot
        SM->>SH: setupLightMesh collisionConfig collisionRoot
    and
        SM->>TM: 2c. loadTerrain 整张 R16 heightfield
    end

    SM->>CH: 3. loadCharacter viewer 模式
    CH-->>SM: characterRigidBody

    SM->>GS: 4. await 首块高斯加载完成
    GS-->>SM: ready

    SM->>GS: 5. setEnablePreloadNearest true
    SM->>SA: 6. setupSpringArmCollision 弹簧臂 raycast
    SM->>NPC: 7. loadNPCs 全量加载

    Note over GS: 主循环 animate 每帧 RegionReplaceStrategy.update<br/>每 300ms checkRegionsWithPosition<br/>预加载相邻 / 卸载远块 / 空气墙 / WorldOriginRebase
```

### 4.2 改造后 collision 分块按需加载流程

```mermaid
flowchart TD
    Start([SceneManager.animate 主循环 每帧]) --> Pos[获取角色 worldPosition]
    Pos --> Locate[locateModulesAtPosition OBB 包含判定]
    Locate --> CurMod[确定 currentModuleId]
    CurMod --> Neighbors[计算 neighborIds OBB 距离阈值]

    Neighbors --> Diff{与上次状态对比}
    Diff -->|无变化| End2([跳过])
    Diff -->|有变化| ToLoad[计算 toLoad = 新增 - 已加载]
    ToLoad --> ToUnload[计算 toUnload = 已加载 - 当前 - 紧邻]

    ToUnload --> KeepFoot[保留角色脚下块 从 toUnload 排除]
    KeepFoot --> Unload[Promise.all removeRigidBody blockId]
    Unload --> CleanMesh[从 collisionMeshes Map 删除]

    ToLoad --> WO[读取 currentWorldOffset]
    WO --> Concurrent[Promise.allSettled 并发加载 GLB]
    Concurrent --> Each[GLTFLoader.loadAsync]
    Each --> Adjust[position = block.center + worldOffset<br/>rotation = block.rotation 度转弧度]
    Adjust --> Create[createMeshColliderFromGLB blockId]
    Create --> AddMesh[加入 collisionMeshes Map]
    AddMesh --> Update[更新 loadedModuleIds]

    CleanMesh --> Notify[触发 onChunkChanged 事件]
    Update --> Notify
    Notify --> Spring{弹簧臂模式?}
    Spring -->|Rapier| Skip[无需刷新 物理世界自动同步]
    Spring -->|Fallback| Refresh[重新 setupSpringArmCollisionFallback]
    Skip --> End3([完成])
    Refresh --> End3
```

### 4.3 模块关系与数据流（改造后）

```mermaid
flowchart LR
    Pos[角色 worldPosition] --> CM[CollisionManager]
    CM -- 查询 worldOffset --> PWM[PhysicsWorldManager]
    CM -- createMeshColliderFromGLB blockId --> PWM
    CM -- removeRigidBody blockId --> PWM
    CM -- getCollisionMeshes flatten --> SA[SpringArm Fallback]
    CM -- 首屏块 collisionRoot --> SH[ShadowModule.setupLightMesh]
    PWM -- isReady --> RR[RegionReplaceStrategy]
    PWM -- offsetAllBodies --> CMSync[CollisionManager 已加载块自动同步]
```

## 5. 目录结构

### 改造范围概览

本次改造主要聚焦在 **3 个文件**：collision-manager（主重写）、types/gs.ts（类型扩展）、scene-manager（编排微调）。其他文件（physics-world-manager / region-replace-strategy / terrain-manager / npc-manager）**不修改**。

```
packages/viewer-sdk/
├── src/
│   ├── infranstructure/viewers/scene-viewer/
│   │   ├── collision-manager.ts              # [MODIFY] 主改造目标
│   │   │   # 职责：从「单文件整体加载」升级为「分块按需加载」
│   │   │   # 新增私有状态：
│   │   │   #   - loadedModuleIds: Set<string>
│   │   │   #   - loadingPromises: Map<string, Promise<void>>
│   │   │   #   - currentModuleId: string | null
│   │   │   #   - neighborModuleIds: Set<string>
│   │   │   #   - collisionMeshesByModule: Map<string, THREE.Mesh[]>
│   │   │   #   - failedModuleIds: Set<string> 失败黑名单
│   │   │   # 新增公开方法：
│   │   │   #   - update(worldPosition): 主循环入口（每帧调用，无内部 throttle）
│   │   │   #   - locateModulesAtPosition(pos): {current, neighbors} OBB 包含判定
│   │   │   #   - isInitialChunkReady(): boolean 供 SceneManager 等待首屏块
│   │   │   #   - onChunkChanged(callback): () => void 块加载/卸载事件订阅
│   │   │   # 修改/兼容方法：
│   │   │   #   - loadSceneCollisionFromUrl(collision, spawnPos?): 根据 type 分发新旧
│   │   │   #   - getCollisionMeshes(): flatten Map 后返回（保持签名）
│   │   │   #   - getCollisionModel(): 返回首屏块 root（保持签名）
│   │   │   #   - dispose(): 遍历所有已加载块调用 removeRigidBody，清空 Map
│   │   │   # 私有方法：
│   │   │   #   - loadChunk(moduleId): Promise<void> 单块加载封装
│   │   │   #   - unloadChunk(moduleId): void 单块卸载封装
│   │   │   #   - isPositionInOBB(pos, module): boolean OBB 包含判定
│   │   │   #   - obbDistance(a, b): number OBB 距离估算
│   │   │
│   │   ├── scene-manager.ts                  # [MODIFY] 编排串行点微调
│   │   │   # 修改点：
│   │   │   #   - loadSceneCollision: 分块模式下传入角色出生点用于首屏块预定位
│   │   │   #     await collisionManager.isInitialChunkReady() 而非整张加载完
│   │   │   #   - animate(): 在物理 update 后调用 collisionManager.update(characterWorldPosition)
│   │   │   #   - shadowModule.setupLightMesh 时机不变（首屏块就绪后调用，仅用首屏块）
│   │   │   #   - 在 collisionManager 初始化后注册 onChunkChanged 回调，
│   │   │   #     在 Fallback 模式下重新 setupSpringArmCollisionFallback
│   │   │
│   │   └── physics-world-manager.ts          # [NO CHANGE] 不修改
│   │       # 复用：createMeshColliderFromGLB / removeRigidBody / 
│   │       #       offsetAllBodies / isCharacterAndCollidersReady
│   │
│   └── types/
│       └── gs.ts                              # [MODIFY] Collision 类型整体替换为 ChunkedCollision
│           # 修改点：
│           #   - 删除旧的单文件 Collision 接口
│           #   - 新增 CollisionModule / CollisionLoadConfig / ChunkedCollision
│           #   - Collision 直接等同于 ChunkedCollision（type alias）
│
└── docs/
    └── design/
        └── collision-chunked-loading.md      # [NEW] 设计文档
            # 内容：4.1/4.2/4.3 流程图、6.1/6.2 类型与接口、7 评估表、8 风险表
```

## 6. 关键代码结构（接口级，不含实现体）

### 6.1 Collision 分块数据结构（types/gs.ts）

```typescript
/** 单个 collision 分块定义 */
export interface CollisionModule {
  /** 分块唯一标识（直接作为 PhysicsWorldManager.rigidBodies 的 key） */
  id: string;
  /** GLB 文件名（相对 baseUrl 拼接，或绝对 URL） */
  file: string;
  /** OBB 中心点世界坐标 */
  center: [number, number, number];
  /** OBB 长宽高（旋转前的本地尺寸） */
  size: [number, number, number];
  /** OBB 欧拉旋转角度（度），XYZ 顺序 */
  rotation: [number, number, number];
}

export interface CollisionLoadConfig {
  /** 紧邻块距离阈值（米） */
  neighborDistance: number;
  /** 是否强制保留角色脚下块（防坠落），默认 true */
  keepFootChunk?: boolean;
}

export interface ChunkedCollision {
  /** GLB URL 前缀（可选，用于拼接 module.file） */
  baseUrl?: string;
  /** 所有分块定义 */
  modules: CollisionModule[];
  /** 加载策略配置 */
  loadConfig: CollisionLoadConfig;
}

/** Collision 即 ChunkedCollision（不再保留单文件模式） */
export type Collision = ChunkedCollision;
```

## 7. 其他模块影响评估（明确结论）

| 模块 | 是否需要修正 | 结论与理由 |
| --- | --- | --- |
| **terrain** (terrain-manager.ts) | **不需要** | 当前为整张 R16 heightfield，单 rigidBody 内存占用低；地形分块需重做 heightfield 拼接与缝隙修补，复杂度远高于 collision；本次不动 |
| **npc** (npc-manager.ts) | **不需要**（短期）；建议后续单独排期 | 当前一次性加载所有 NPC；按块绑定 NPC 出生/卸载需重设计 NPCSpawnConfig.belongToBlock 字段，超出本次范围 |
| **高斯泼溅** (region-replace-strategy.ts) | **不需要** | 高斯地块自有按区域加载策略，与 collision 完全解耦；位置驱动逻辑互相独立，无交叉依赖 |
| **阴影 lightMesh** (shadowModule.setupLightMesh) | **需要修正**（建议方向，本次不实现） | 当前接收 `collisionConfig + collisionRoot`，分块模式下首屏只能拿到首屏块。**本次结论**：仅用首屏块 collisionRoot，其他块加载时 lightMesh 不动态更新；如需完美阴影，建议后续由 ShadowModule 监听 onChunkChanged 增量重建，单独排期 |
| **弹簧臂** (setupSpringArmCollision) | **轻微修正** | Rapier 模式下用物理世界 raycast，自动跟随 rigidBodies 增删，**无需改动**；THREE.js Fallback 模式下需在 onChunkChanged 回调中重新调用 setupSpringArmCollisionFallback；本次顺手修正 |
| **首屏加载时序** (scene-manager.loadScene) | **需要修正** | 原 `await loadSceneCollisionFromUrl` 等整张加载完才放行；分块化后改为传入角色出生点 + await `isInitialChunkReady()`；shadowModule.setupLightMesh 时机不变 |
| **isCharacterAndCollidersReady** (physics-world-manager) | **不需要修正** | 当前判定 `rigidBodies.size > 0`，分块化后首屏至少有 1 个块就为 true，语义自然兼容 |
| **animate 主循环** (scene-manager.animate) | **需要修正** | 在物理 update 后增加 `collisionManager.update(characterWorldPosition)`，每帧调用，无 throttle |


## 8. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 用户高速跨块时短暂掉入"无碰撞"区域 | 角色穿模/坠落 | (1) `neighborDistance` 略大于 1 块尺寸 + 角色最大移速 × 加载耗时；(2) 卸载延迟 500ms（块离开紧邻范围后延迟卸载） |
| 相邻 GLB 块边界未精确对齐 | 物理穿透/卡墙 | 资源管线导出时块边界重叠 0.1m；运行期日志告警块加载耗时异常 |
| 卸载角色脚下块导致坠落 | 角色穿地 | `keepFootChunk: true` 时强制保留角色当前所处块；通过 `isPositionInOBB` 判定脚下块 |
| 单块 GLB 加载失败 | 局部碰撞缺失 | `Promise.allSettled` 容错 + 失败 id 记入 `failedModuleIds` 黑名单避免反复重试 + console.error 级日志 |
| World Origin Rebase 时正在加载块 | 新块位置错位 | rebase 开始时 abort 进行中的加载请求；rebase 结束后由下一轮 update 自然触发重新加载；加载完成时再次按当前 currentWorldOffset 校准 |
| getCollisionMeshes 数组动态变化 | 弹簧臂 raycast 不一致 | Fallback 模式下监听 onChunkChanged 重新 setupSpringArmCollisionFallback；Rapier 模式天然兼容 |
| 首屏 await 块过多导致启动慢 | 首屏耗时增加 | 仅 await 角色出生点所在块（必需）+ 紧邻块（可选 race timeout 500ms 后放行） |


## Agent Extensions

### SubAgent

- **code-explorer**
- **Purpose**: 在落地实现阶段深入扫描 `region-replace-strategy.ts` 的 World Origin Rebase 与 abort 下载机制、`physics-world-manager.ts` 的 offsetAllBodies / removeRigidBody / 当前 worldOffset 暴露方式、`shadowModule.setupLightMesh` 的入参与 collisionRoot 的 dispose 时机，确保 collision-manager 改造时复用现有 API 而非重复实现。
- **Expected outcome**: 输出"复用 API 清单 + 调用示例"补充到设计文档，明确 collision-manager 与 physics-world-manager / shadow-module 之间的契约边界，避免实现期返工。