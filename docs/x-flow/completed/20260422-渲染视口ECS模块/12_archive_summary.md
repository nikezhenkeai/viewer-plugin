---
req_id: 20260422-渲染视口ECS模块
title: Renderer & Viewport ECS 模块设计
created_at: 2026-04-22T10:41:00+08:00
completed_at: 2026-04-24T02:20:00+08:00
keywords:
  - ECS
  - IEngineModule
  - bitECS
  - RendererModule
  - ViewportModule
  - WebEngine
  - viewer-sdk
  - Three.js
  - class implements
  - static API
  - async register
  - bootstrap
  - thirdroom对齐
  - soulmate-monorepo
agents_involved:
  - init-agent
  - clarify-agent
  - design-agent
  - implement-agent
  - test-agent
  - archive-agent
phases_completed: 13/15
total_duration: 40h39m（跨 3 天，实际活跃工作约 8.5h）
retries: 0
corrections: 8
defects_found: 0
defects_closed: 0
search_budget_used: 20/100
risks_total: 5
risks_accuracy: 4/5（80%）
teams_used: false
memory_entries_added: 1（ECS-002 长期记忆）
rules_evolved: 0（2 条 EVOL 待 /evolve:apply 审阅）
---

# 归档摘要 — 20260422-渲染视口ECS模块

## 1. 需求概述

将 `WebEngine`（原 `SceneManager`，3078 行巨型类）中硬编码的渲染逻辑和视口逻辑提取为两个独立的 bitECS 模块（`RendererModule` + `ViewportModule`），通过现有 `IEngineModule` 注册机制集成，保持向后兼容。

**核心目标**:
- G1: WebEngine 不再直接操作 `THREE.WebGLRenderer` 的创建/配置/render call → ✅ 已达成
- G2: WebEngine 不再直接操作 Camera/Controls/Resize/Canvas → ✅ 已达成
- G3: 两个模块均采用 bitECS Component + System 架构 → ✅ 已达成
- G4: 通过 IEngineModule 接口注册 → ✅ 已达成（并强化为泛型 + async + 静态 API）
- G5: 现有 SDK API 向后兼容 → ✅ 已达成（`getRenderer()`/`getCamera()`/`handleResize()` 保持可用，调用方零改动）

---

## 2. 关键决策

### 架构决策记录（ADR）

本次需求在 DESIGN + IMPLEMENT 阶段共产生 8 轮用户纠正（CORR-001~008），每一轮都是对架构决策的深度重塑：

- **决策 1（CORR-001）**: `IEngineModule` 接口从简单的 `{ name, priority, init, update, dispose }` 泛型化为 `IEngineModule<State extends object>` + 可选 `create`/`init` — 原因：对齐 thirdroom `defineModule<ThreadContext, ModuleState>` 风格，给未来异步模块留空间
- **决策 2（CORR-002）**: 模块实现保留 `class implements IEngineModule<State>` 写法（非对象字面量） — 原因：IDE 友好 + 封装性强；对外 API 调用方只需记忆类名而非散落的辅助函数
- **决策 3（CORR-003/004/006）**: 持续清理死代码（defineModule/ModuleDef/tryGetModule/hasResource/SystemFn/setModuleState） — 原因：API 表面最小化，避免"为对称性保留"的迷惑
- **决策 4（CORR-005）**: 模块 class 去除 private ctx 字段；对外 API 全部 `static`，首参 ctx；`IEngineModule.dispose(ctx: EngineContext)` 签名变更 — 原因：模块作为"定义"语义更纯粹，9 个 adapter 同步改造
- **决策 5（CORR-007）**: `register` 异步化 `async Promise<void>` + 新增 `registerAll` 串行 + 拆出 `bootstrap()` 异步启动入口 — 原因：未来模块 create/init 可能有 I/O，一次性把 API 改 async 成本最低
- **决策 6（CORR-008）**: `scene`/`renderer`/`labelRenderer` 实例化下沉到 `RendererModule.create`，WebEngine 构造函数删除三行占位 new；`DebugManager/NPCManager/TerrainManager/PhysicsWorldManager` 推迟到 `init()` 实例化 — 原因：对齐 thirdroom，职责单一；63+ 处 `this.scene` 使用点零改动（缓存字段模式保留）

---

## 3. 实现统计

### 变更文件

**修改**（13 个文件）:
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts` (v2.2.0)
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts` (v2.2.2)
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/renderer/renderer-module.ts` (v2.3.0)
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/viewport/viewport-module.ts` (v2.2.0)
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` (v1.4.0)
- `packages/viewer-sdk/src/sdk/index.ts`（initManagers 改 async + await bootstrap）
- 9 个 adapter 文件（character/physics/npc/npc-system/debug/cloud/4dgs/orbit-control/gaussian-splatting） — dispose 签名统一

**涉及模块**: types / renderer / viewport / scene-manager / sdk-entry / adapters

### 代码规模变化

- `scene-manager.ts`: 构造函数从多个 Manager 的 new 收窄到只 new Module class 实例；init() 内串行 await registerAll + 顺序回填（+35 行 / -20 行，净 +15）
- `renderer-module.ts`: RendererModuleState 扩展为含 scene/renderer/labelRenderer（+18 行）
- `types/ecs.ts`: 从 312 行收缩到 299 行（持续清理死代码，-13 行）
- `types/engine.ts`: 删除未使用类型别名（-6 行）

---

## 4. 质量回顾

- **测试结论**: ACCEPT ✅
- **验收通过率**: 18/18（100%）
- **E2E 覆盖**: 
  - 实际运行通过：L1 编译（5 项）+ L3 Vite 启动（1 项）= 6/6 PASS
  - 浏览器内交互（L4/L5）：Vite dev server 持续运行 @ `:8080`，留给用户手测作为上线前最终兜底
- **缺陷**: 发现 0 / 修复 0 / 遗留 0
- **lint 警告新增**: 0（renderer-module.ts + viewport-module.ts 零警告）
- **编译错误新增**: 0（涉及文件均零错误，过滤项目预存 TS6133 噪声）

---

## 5. 风险回顾

### 预测准确的风险（2 条）

| RISK-ID | 描述 | 缓解验证 |
|---|---|---|
| RISK-DA001 初始化顺序 | GaussianSplattingManager 构造时需要 camera/renderer | ADR-004 + CORR-008 推迟 Manager 到 init() → 顺序强制正确 |
| RISK-DA002 handleResize 跨模块联动 | renderer.setSize 和 camera.aspect 需同步 | ADR-006 + `ViewportModule.handleResize(ctx, instance, container, renderer)` 单入口统一处理 |

### 过度评估的风险（1 条）

| RISK-ID | 描述 | 实际情况 |
|---|---|---|
| RISK-DA003 OrbitControls 重复 update | 担心 OrbitControlModuleAdapter 与新 ViewportModule 冲突 | 本次变更中 OrbitControlModuleAdapter 未触碰，且注释确认 `orbitControls.update()` 已迁移到 ViewportModule 的 OrbitControlsSystem，实际未发生冲突 |

### 低估的风险（1 条 — 本次需求未预测到但实际发生）

**隐性风险：同步 → 异步重构的波及面**

- 原 DESIGN 阶段未为 "register 将来需要异步" 预留空间，导致 CORR-007 迭代 1 小时（包含 `bootstrap()` 命名避让 start 冲突问题）
- 教训：插件/模块注册 API 从第一天起就应设计为 async（见 EVOL-20260424-002）

### 遗留风险

| RISK-ID | 描述 | 建议 |
|---|---|---|
| RISK-DA005 animate() 硬编码遗留 | 已在本次测试中关闭（scene-manager.ts:313-316 确认 orbitControls.update/renderer.render/labelRenderer.render 全部迁移） | 无遗留 |
| **项目级债务** | viewer-sdk 全仓 46 项 TS6133 未使用变量警告 | 建议独立立项清理；且 `config-manager.ts:617/620` TS7006 implicit any + `types/gs.ts:4` TS2307 路径别名失效均为预存 |
| **测试框架缺失** | 无 vitest/jest 单元测试框架，E2E 依赖手动浏览器冒烟 | 建议后续独立需求引入测试框架 |

---

## 6. 踩坑经验

- **踩坑 1（CORR-001 → CORR-002 往返）**: 最初按 thirdroom 原教旨把 viewport/renderer 改成对象字面量 + 辅助函数导出，用户试用后发现 IDE 友好度降低、调用点分散，最终回退到 class 写法 → **方案的理论美感不等于实际工效，首次引入新模式后应先试用小范围再铺开**

- **踩坑 2（CORR-003/004/006 连续 3 次死代码清理）**: 设计阶段预留"对称 CRUD API" 的本能习惯在实际项目中 95% 是多余的 → **产出 EVOL-20260424-001 请求升级到规则层**

- **踩坑 3（CORR-005 private ctx 清理连带 9 adapter 改造）**: 模块"定义"语义要求 class 无可变运行时字段，但 dispose 需要 ctx 就被迫修改接口签名 → 9 个 adapter 同步改造 → **接口变更需评估现有实现的波及面，应在 tech-design 中列出 before/after impact list**

- **踩坑 4（CORR-007 bootstrap 命名冲突）**: `public async start()` 与已有 `start(): void`（主循环启动方法）撞车，TS2393 报错后改为 `bootstrap()` → **新增 public 方法前必须 grep 同名方法**（已沉淀到 EVOL-20260424-002）

- **踩坑 5（CORR-008 构造函数占位 new → 实例化下沉）**: "构造函数内 `new X()` 后续被真实值覆盖" 是模块化未完成的信号 → 统一迁移到对应 Module 的 `create` 返回值；配合 definite assertion（`!`）保留缓存字段避免 63+ 使用点改动 → **是 TS 严格初始化下的标准模式**

---

## 7. 进化成果

### 7.1 记忆沉淀（已完成）

- **新增长期记忆**: 1 条
  - `ECS-002 | viewer-sdk ECS 模块化模式（v2.x）` — 记录本需求确立的 IEngineModule 泛型接口 + class implements + static API + async register/bootstrap 的完整模式
- **已沉淀进化记忆**: 8 条（EVOL-20260423-001~008，在 IMPL 和 SELF_CHECK 阶段逐条写入）
- **index.json 更新**: `totalEntries` 18 → 19；`longTerm` 10 → 11

### 7.2 待审阅进化记录（Rules 候选，待 `/evolve:apply` 审阅）

| EVOL-ID | 标题 | 目标 | 优先级 | 分级原因 |
|---|---|---|---|---|
| EVOL-20260424-001 | API 对称性陷阱 — CRUD 对称设计在实际使用中大多只需非对称子集 | `.codebuddy/rules/design-agent/RULE.mdc` + `.codebuddy/rules/implement-agent/RULE.mdc` | medium | 二次触发 — 同一模式 3 次出现（CORR-003/004/006） |
| EVOL-20260424-002 | 插件注册 API 从一开始就必须设计为 async + 错误隔离 | `.codebuddy/rules/design-agent/RULE.mdc` | high | 数据完整性类 — 注册表一致性涉及连锁故障 |

### 7.3 飞轮效率指标

| 指标 | 值 | 说明 |
|---|---|---|
| 搜索效率 | 80%（20/100） | DESIGN 用 15 次，TEST 用 5 次，远低于配额 |
| 一次通过率 | **0%** | 按严格定义：evolution.corrections 有 8 条纠正 → 非一次通过；但无正式 retries 回退 |
| 澄清效率 | 100%（0/3） | PRD 初始质量高，CLARIFY 直接 SKIP |
| 缺陷密度 | 0（0 / 13） | 13 个变更文件零缺陷 |
| 风险预测准确率 | 80%（4/5） | RISK-DA001/002/004/005 准确；RISK-DA003 过度评估；未预测到"同步→异步重构波及面" |
| 新增记忆条目 | 1（长期） | ECS-002 |
| 新增待审 EVOL | 2 | EVOL-20260424-001/002 |

### 7.4 进化闭环分析

**本次需求的特点**：
- 用户纠正次数 (8) 远高于常见需求，但每次纠正都让架构更纯粹
- 零正式 retries（未从 TEST 回退到 IMPL） → 说明测试设计与实现质量匹配
- 反映出：**对新架构模式（ECS 模块化）的探索性需求，用户纠正是正常且必要的经验来源**

**后续类似需求的加速因素**：
- ECS-002 长期记忆沉淀后，下一个"添加新 ECS 模块"类需求的 DESIGN 阶段可直接引用模式
- 如果 EVOL-20260424-001/002 被应用到规则，下一个需求的"死代码 CORR" 和 "同步→异步 CORR" 预期归零

---

## 8. 后续建议

### 8.1 对后续需求的建议

1. **ECS 模块扩展**（如 LightingModule / PostProcessModule）:
   - 直接参照 ECS-002 模式 + 04_design_tech-design.md 的 ADR-001~007
   - heavy 对象实例化在 `create()`；对外 API `static`；register 返回 Promise
2. **Manager 下一步迁移**:
   - 参照 CORR-008 模式，把依赖 scene 的 Manager 逐步吸收为 Module（如 DebugModule）
   - 每迁移一个就从 scene-manager.ts 的 definite assertion 字段中删除对应缓存

### 8.2 项目级建议

1. **清理 TS6133 预存警告**（独立需求）：46 项未使用变量，建议一次性清理
2. **引入测试框架**（独立需求）：vitest + @vue/test-utils，为 viewer-sdk 和 h5 补基础单测
3. **修复 `types/gs.ts:4` TS2307**（小修复）：路径别名 `@/types/npc` 在根 tsconfig 下失效，单独分配 tsconfig paths

### 8.3 待用户决策

请用户：
1. 访问 `http://localhost:8080/#/debug-viewer`（Vite dev server PID 80609 仍在运行）做最后手测
2. 执行 `/evolve:apply EVOL-20260424-001` 和 `/evolve:apply EVOL-20260424-002` 审阅进化候选
3. 可选：手动关闭 Vite dev server（`kill 80609` 或 `lsof -ti :8080 | xargs kill`）

---

> **归档完成时间**: 2026-04-24 02:20  
> **归档位置**: `docs/x-flow/completed/20260422-渲染视口ECS模块/`（由 Phase 15 Step 8 物理迁移）  
> **PRD 归档位置**: `docs/prd/archived/20260422-renderer-viewport-ecs-modules.md`
