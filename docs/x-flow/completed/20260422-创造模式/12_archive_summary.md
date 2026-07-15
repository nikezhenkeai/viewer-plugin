---
req_id: 20260422-创造模式
title: SDK 创造模式（Creative Mode）
created_at: 2026-04-22T10:13:00+08:00
completed_at: 2026-04-22T15:25:00+08:00
keywords:
  - 创造模式
  - creative-mode
  - 自由飞行相机
  - FlyCamera
  - viewer-sdk
  - SceneManager
  - 模式分流
  - 高斯泼溅
  - 相机控制
  - Three.js
  - h5
agents_involved:
  - init-agent
  - design-agent
  - implement-agent
  - test-agent
  - archive-agent
phases_completed: 12/15
total_duration: 5h 12min
retries: 0
corrections: 4
defects_found: 0
defects_closed: 0
post_test_fixes: 4
search_budget_used: 38/100
risks_total: 5
risks_accuracy: 0/5 (0%)
teams_used: false
memory_entries_added: 4
rules_evolved: 0_pending_evolve
evol_pending: 3
---

# 归档摘要 — 20260422-创造模式

## 1. 需求概述

为 viewer-sdk 新增「创造模式」（Creative Mode），通过 `ViewerPluginConfig.mode` 字段切换：
- **viewer 模式**（默认）：保留原有浏览体验（第三人称角色、NPC、弹簧臂相机）
- **creative 模式**：跳过角色/NPC 加载，提供自由飞行相机用于场景浏览与未来的编辑功能

**核心验收**：
- mode 字段向后兼容（不传 = viewer，行为 100% 与原有一致）
- creative 模式跳过 Character/NPC/弹簧臂加载
- 提供 FlyCamera（WASDQE + 左键旋转 + Shift 加速 + 滚轮缩放）

原 PRD 范围包含 OrbitCamera / Gizmo / ModuleSelection，用户在 TEST 后手工验证时**主动精简**，
本次实际交付仅 FlyCamera 部分。

---

## 2. 关键决策

- **决策 1: mode 字段加在 ViewerPluginConfig 顶层而非嵌套对象** — 原因: 保持扁平，与现有 `interactionRef`/`gaussianAutoLoad` 等字段风格一致，简化消费方使用
- **决策 2: creative 专属逻辑全部放入 `scene-viewer/creative/` 目录** — 原因: 与浏览模式强隔离，未来扩展编辑功能时边界清晰，可独立演进
- **决策 3: FlyCamera 旋转使用左键而非右键（最终版）** — 原因: 用户在手工验证时指出左键更符合编辑器操作直觉
- **决策 4: 滚轮行为 = 沿相机前方位移（zoom），而非调整 moveSpeed** — 原因: Shift 加速已覆盖"速度调节"需求，滚轮直接做视觉缩放语义更清晰
- **决策 5: 暂不实现 Orbit / Gizmo / ModuleSelection** — 原因: 用户在 TEST 阶段后简化需求范围，保留精简可用版本先行落地

---

## 3. 实现统计

### 变更文件数: 11

**新增文件（7）**:
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/index.ts`（导出聚合）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/creative-mode-manager.ts`（编排管理器）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/creative/fly-camera-controller.ts`（飞行相机）
- `packages/scene-operator-template/h5/src/pages/creative-viewer/CreativeViewer.vue`（测试入口页面）
- `docs/evolve-log/pending/EVOL-20260422-001.md`（进化记录）
- `docs/evolve-log/pending/EVOL-20260422-002.md`（进化记录）
- `docs/evolve-log/pending/EVOL-20260422-003.md`（进化记录）

**修改文件（4）**:
- `packages/viewer-sdk/src/types/gs.ts`（新增 `ViewerMode` 类型）
- `packages/viewer-sdk/src/sdk/index.ts`（`ViewerPluginConfig.mode` + 传递到 SceneManager）
- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts`（mode 分流 + OrbitControls 禁用）
- `packages/scene-operator-template/h5/src/router/index.ts`（新增 `/creative` 路由）

**中途删除（3）**（用户简化需求）:
- `creative/orbit-camera-controller.ts`
- `creative/gizmo-manager.ts`
- `creative/module-selection-manager.ts`

**涉及模块**: viewer-sdk 核心 SDK、scene-viewer 下 creative/ 新子模块、h5 消费方

---

## 4. 质量回顾

- **测试结论**: ACCEPT（用户验证通过）
- **验收通过率**: 28/28（验收清单项）
- **E2E 覆盖**: 编译 ✅ / 服务启动 ✅ / 浏览器加载 ✅ / 用户手工交互 ✅
- **流水线内缺陷**: 发现 0 / 修复 0 / 遗留 0
- **流水线外修复（手工验证阶段）**: 4 项（详见 §6 踩坑经验）

---

## 5. 风险回顾

### 5.1 预测准确的风险
无。

### 5.2 过度评估的风险（本次实际未发生 / 被需求简化规避）

| ID | 描述 | 原因 |
|----|------|------|
| RISK-DA001 | 高斯泼溅 Raycast 需额外包围盒 | 用户砍掉 ModuleSelection，风险消失 |
| RISK-DA002 | TransformControls 同步 | 用户砍掉 Gizmo，风险消失 |
| RISK-DA004 | 相机切换跳变 | 用户砍掉 OrbitCamera，风险消失 |
| RISK-DA005 | Gizmo 拖拽性能 | 同上 |

> 注：这 4 个风险并非"过度评估"（预测的子系统本身会有这些问题），而是**需求在实施过程中被简化导致风险对象消失**。建议在 risks.json schema 中新增 `obsoleted-by-requirement-change` 状态（详见 EVOL-20260422-003）。

### 5.3 低估的风险（未预测但实际爆发）★ 飞轮盲区

| 实际问题 | 对应维度 | 为何未被扫描到 |
|---------|---------|--------------|
| 漏调 sdk.animate() 致黑屏 | existing-api-contract | 设计只关注"改 SDK"，未评估"如何正确调用 SDK" |
| WASDQE 绕圈（orbitControls.update 每帧覆盖）| existing-system-interference | 设计只分流了 loadScene，未扫描既有 animate() 的每帧循环 |
| 相机初始朝向（无 lookAt）| design-gap | tech-design §3.3 未列出创造模式的相机初始朝向处理 |

### 5.4 开放风险
- RISK-DA003（characterManager null 引用）— 已通过可选链防御，status=open 但实际已 mitigated，归档时更新为 mitigated

### 5.5 风险预测准确率校准表

| 维度 | 本次表现 |
|------|---------|
| 预测准确数 / 总预测数 | 0 / 5 |
| 预测准确率 | **0%** |
| 被"需求降级"规避掉的风险数 | 4 |
| 真实爆发但未在预测中的问题数 | **3** |

### 5.6 风险盲区分析（强制产出）

**盲区 1: existing-api-contract（既有 API 调用契约）**
- 表现：漏调 sdk.animate()
- 改进：在 DESIGN 阶段扫描 SDK 的完整生命周期 API（init / animate / dispose / event），形成调用检查清单
- 规则建议：EVOL-20260422-001

**盲区 2: existing-system-interference（既有系统干扰）**
- 表现：orbitControls.update() 每帧覆盖 + OrbitControls event listener 抢夺输入
- 改进：DESIGN 阶段增加第九维度风险扫描，强制产出"运行时循环分流矩阵"
- 规则建议：EVOL-20260422-002

**盲区 3: design-completeness-gap（设计完整性缺口）**
- 表现：相机初始朝向遗漏 lookAt
- 改进：每个新增子系统的初始化契约必须在 tech-design §3.3 显式列出前置条件和副作用
- 规则建议：合并到 EVOL-20260422-002

---

## 6. 踩坑经验

| # | 踩坑 | 现象 | 解决 | 普遍性 |
|---|------|------|------|-------|
| 1 | 漏调 sdk.animate() | 场景加载成功但画面黑屏，无错误日志 | 显式调用 `sdk.animate()` 启动渲染循环 | **高** — 所有 SDK 消费方 |
| 2 | OrbitControls 每帧干扰 FlyCamera | WASDQE 移动变成"绕一个点转圈" | animate() 末尾 `orbitControls.update()` 按 mode 分流 + `initCreativeMode()` 禁用 OrbitControls | **高** — 所有模式分流 |
| 3 | 相机初始朝向错误 | FlyCamera 初始化后视角背对场景 | 在 FlyCamera 构造前 `camera.lookAt(sceneCenter)` | 中 — 自定义相机 |
| 4 | 需求在实施阶段被砍半 | 写完 Gizmo/Orbit 后用户要求精简 | 删除 3 个文件 + 重构 CreativeModeManager | 中 — 提示前期沟通需求范围 |

---

## 7. 进化成果

### 7.1 新增记忆条目: **4** 条

| ID | 类型 | 子类型 | 摘要 |
|----|------|-------|------|
| EV-001 | evolve | user-correction | sdk.init() 后必须显式调用 sdk.animate() |
| EV-002 | evolve | user-correction | 模式分流必须覆盖每帧循环和全局监听 |
| EV-003 | evolve | user-correction | 自定义相机控制器必须显式 lookAt |
| EV-004 | evolve | retry-success | ARCHIVE 必须对未命中风险做反向校准 |

### 7.2 生成待审阅 EVOL: **3** 条

| EVOL-ID | 标题 | 建议目标 | 优先级 |
|---------|------|---------|-------|
| EVOL-20260422-001 | SDK API 生命周期完整调用契约 | implement-agent/RULE.mdc | high |
| EVOL-20260422-002 | 模式分流设计必须覆盖每帧循环所有子系统 | design-agent/RULE.mdc + phases/07 | high |
| EVOL-20260422-003 | 风险评估准确率诚实回顾机制（反向校准）| phases/15 + design-agent/RULE.mdc | medium |

### 7.3 飞轮效率指标

| 指标 | 值 | 说明 |
|------|-----|-----|
| 搜索效率 | 0.62 (38/100 = 38%) | 良好，远低于预算上限 |
| 一次通过率 | 100% | 流水线内无回退（但有 4 次流水线外手工修正） |
| 澄清效率 | 1.00 (0/3) | PRD 质量高，未触发澄清 |
| 缺陷密度 | 0/11 = 0 | 流水线内零缺陷 |
| 风险预测准确率 | **0% (0/5)** ⚠️ | 本次飞轮最大短板 |
| 手工修正率 | 4/12 = 33% ⚠️ | 业务任务 12 个中有 3 个受手工修正影响 |

---

## 8. 后续建议

### 8.1 技术后续

1. **补全创造模式功能**（如用户需求回归）：OrbitCamera / Gizmo / ModuleSelection 三模块已有接口骨架和 PRD 依据，可作为独立需求（`20260423-creative-editor` 或类似）重启
2. **GaussianSplattingManager.updateModuleTransform** 已实现但当前无调用方，保留作为未来 Gizmo 恢复时的接入点
3. **CreativeViewer.vue** 是测试入口而非正式产品页，若需正式发布应合并到 SceneViewer.vue 并通过 URL 参数切换 mode

### 8.2 流水线后续（飞轮进化）

1. **优先应用 EVOL-20260422-001 和 EVOL-20260422-002**：这两条规则能显著降低未来"模式分流/SDK 改造"类需求的隐性 Bug 发生率
2. **EVOL-20260422-003** 的落地会改变 Phase 15 产物模板，建议与 `/evolve:apply` 联动批量审阅
3. **风险评估能力校准**：建议下一个涉及 viewer-sdk 改造的需求，在 DESIGN 阶段强制引用 EV-002 的"运行时循环分流矩阵"

### 8.3 与现有经验的关系

- 本次生成的 EV-001/002/003 与现有 LL-001/002/003（Tailwind/Vue scoped/CSS overflow）是不同维度的经验沉淀，互补不冲突
- 首次产生 evolve 类记忆条目，之前 12 条全是 long-term。建议未来记忆检索时优先匹配 evolve 类（相关性权重可高于 long-term）

---

> **本次归档是飞轮"首次产生进化经验"的里程碑**。尽管风险预测准确率为 0%，但通过诚实的盲区分析，
> 为飞轮未来的风险评估能力奠定了第一批校准样本。请 Owner 通过 `/evolve:apply` 审阅 3 条 EVOL 记录。

@author v_djlzhou
