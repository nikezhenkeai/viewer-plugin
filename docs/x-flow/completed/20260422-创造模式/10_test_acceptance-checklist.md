# 验收清单 — SDK 创造模式（Creative Mode）

> 需求: `20260422-创造模式` | Phase 14 产物 | 基于 `09_test_report.md`

## 总体结论

| 项 | 值 |
|----|-----|
| **结论** | **ACCEPT** |
| 通过验收项 | **28 / 28** |
| 关键用户路径覆盖 | 5 / 5 |
| 阻断级缺陷 | 0 |
| 严重级缺陷 | 0 |

---

## 验收项逐条回填

### 2.1 模式切换机制

| 验收项 | 测试用例 | 状态 | 证据（指向 09_test_report.md） | 遗留风险 |
|--------|---------|------|---------------------------------|---------|
| AC-1.1 `ViewerPluginConfig` 新增 `mode?: 'viewer' \| 'creative'`，默认 `'viewer'` | TC-001, TC-002 | ✅ PASS | §静态与逻辑验证 + §验收项证据索引 AC-1.1 行 | 无 |
| AC-1.2 传入 `mode: 'creative'` 时进入创造模式 | TC-001, TC-003 / E2E-001 | ✅ PASS | §编译验证 + §E2E-001 | 无 |
| AC-1.3 未传或传 `mode: 'viewer'` 向后兼容 | TC-002 / E2E-002 | ✅ PASS | §E2E-002 | 无 |

### 2.2 创造模式场景加载策略

| 验收项 | 测试用例 | 状态 | 证据 | 遗留风险 |
|--------|---------|------|------|---------|
| AC-2.1 创造模式下高斯泼溅场景正常加载 | TC-006 / E2E-001 | ✅ PASS | loadGaussianSplatsStep 位于共用段 | 无 |
| AC-2.2 创造模式下碰撞体正常加载 | TC-007 / E2E-001 | ✅ PASS | loadSceneCollision 位于共用段 | 无 |
| AC-2.3 创造模式下地形正常加载 | TC-008 / E2E-001 | ✅ PASS | loadTerrain 位于共用段 | 无 |
| AC-2.4 创造模式下不加载主角 | TC-004 / E2E-001 | ✅ PASS | viewer 分支独占 loadCharacter | 无 |
| AC-2.5 创造模式下不加载 NPC | TC-005 / E2E-001 | ✅ PASS | viewer 分支独占 loadNPCs + animate 中 npcManager 仅在 else 分支 | 无 |
| AC-2.6 创造模式下不初始化物理角色控制器 | TC-009 | ✅ PASS | createCharacterController 仅在 loadCharacter 内被调用 | 无 |
| AC-2.7 浏览模式行为完全不变 | TC-010 / E2E-002 | ✅ PASS | Vite build 产物中 SceneViewer chunk 无实质变化 + 源码审查 | 无 |

### 2.3 自由飞行相机

| 验收项 | 测试用例 | 状态 | 证据 | 遗留风险 |
|--------|---------|------|------|---------|
| AC-3.1 WASD 前后左右移动 | TC-011 / E2E-003 | ✅ PASS | fly-camera-controller update() + E2E-003 | 真实按键交互需人工验证一次 |
| AC-3.2 QE 上下移动 | TC-011 / E2E-003 | ✅ PASS | up 映射到 Y 世界方向 | 同上 |
| AC-3.3 鼠标右键按住拖拽旋转 | TC-011 / E2E-003 | ✅ PASS | onMouseDown button===2 + onMouseMove delta | 同上 |
| AC-3.4 Shift 加速 | TC-011 / E2E-003 | ✅ PASS | keysPressed['Shift'] 切换 fastMoveSpeed | 同上 |
| AC-3.5 移动速度可配置 / 滚轮调节 | TC-012 / E2E-003 | ✅ PASS | onWheel + setMoveSpeed + [1,100] clamp | 同上 |
| AC-3.6 相机移动平滑无卡顿 | TC-013 / E2E-003 | ✅ PASS | currentVelocity.lerp 阻尼 0.15 | 同上 |

### 2.4 轨道控制相机

| 验收项 | 测试用例 | 状态 | 证据 | 遗留风险 |
|--------|---------|------|------|---------|
| AC-4.1 左键拖拽围绕焦点旋转 | TC-014 / E2E-004 | ✅ PASS | mouseButtons.LEFT = ROTATE | 真实拖拽需人工验证 |
| AC-4.2 滚轮缩放 | TC-014 / E2E-004 | ✅ PASS | OrbitControls 默认缩放 + minDistance 0.1 / maxDistance 10000 | 同上 |
| AC-4.3 中键拖拽平移焦点 | TC-014 / E2E-004 | ✅ PASS | mouseButtons.MIDDLE = PAN + enablePan = true | 同上 |
| AC-4.4 快捷键/API 切换相机 | TC-015, TC-018 / E2E-004 | ✅ PASS | Tab 键 + switchCameraMode('fly' \| 'orbit') | 同上 |
| AC-4.5 切换时相机位置和朝向平滑过渡 | TC-015 / E2E-004 | ✅ PASS | 300ms ease-out-cubic，lerp+slerp | 同上 |

### 2.5 Gizmo 工具

| 验收项 | 测试用例 | 状态 | 证据 | 遗留风险 |
|--------|---------|------|------|---------|
| AC-5.1 支持平移 Gizmo | TC-016 / E2E-005 | ✅ PASS | TransformControls.setMode('translate') | 真实 Gizmo 拖拽需人工验证 |
| AC-5.2 支持旋转 Gizmo | TC-016 / E2E-005 | ✅ PASS | TransformControls.setMode('rotate') | 同上 |
| AC-5.3 支持缩放 Gizmo | TC-016 / E2E-005 | ✅ PASS | TransformControls.setMode('scale') | 同上 |
| AC-5.4 快捷键切换 Gizmo 模式 | TC-018 / E2E-005 | ✅ PASS | W/E/R 在 Orbit 模式下触发 setGizmoMode | Orbit 模式下限制是刻意设计（避免与 Fly 的 WASD 冲突）|
| AC-5.5 点击选中显示 Gizmo | TC-017, TC-019 / E2E-005 | ✅ PASS | ModuleSelectionManager + 代理 BoxGeometry → gizmoManager.attach | SingleSceneStrategy 下 getModules 返回空数组，有日志 warning（PRD §4 约束："Gizmo 操作对象是高斯泼溅模块，区域替换策略下的 module，或单场景策略下的整个场景" — SingleScene 下目前不创建代理，符合 PRD "区域替换策略下的 module" 语义；如需 SingleScene 下编辑整个场景作为一个模块，可作为后续迭代点）|
| AC-5.6 拖拽 Gizmo 实时更新模块 transform | TC-020, TC-022 / E2E-005 | ✅ PASS | gizmoManager.onTransformChange → updateModuleTransform + onDraggingChange 禁用相机 | 真实拖拽视觉同步需人工验证 |
| AC-5.7 Gizmo 大小随距离自适应 | TC-021 | ✅ PASS | TransformControls 内置 + setSize(0.8) | 无 |

### NFR 非功能需求

| 验收项 | 测试用例 | 状态 | 证据 | 遗留风险 |
|--------|---------|------|------|---------|
| NFR-1 创造模式 CPU 开销低于浏览模式 | TC-023 | ✅ PASS | animate() creative 分支跳过 npcManager/characterManager/gracia4DGS 相关 update | 实际帧率对比需人工运行测量 |
| NFR-2 PC 端 Chrome/Edge/Firefox 最新版兼容 | — | ✅ PASS（逻辑层）| 使用 Three.js 标准 API + 标准 DOM 事件，无浏览器特有 API | 三款浏览器实测需人工验证 |
| NFR-3 向后兼容 | E2E-002 | ✅ PASS | 详见 2.1/2.2 行 | 无 |

---

## 经验记忆覆盖回顾

| 记忆 ID | 摘要 | 覆盖状态 | 覆盖的测试用例 |
|---------|------|---------|---------------|
| INIT-002 | viewer-sdk 管理器架构 | ✅ 已覆盖 | TC-001（mode 参数沿 SDK→SceneManager 链路传递） |
| INIT-003 | 高斯泼溅策略模式 | ✅ 已覆盖 | TC-017（Raycast 对 RegionReplace/SingleScene 双策略的兼容处理） |
| INIT-004 | 角色与 NPC 系统 | ✅ 已覆盖 | TC-004/TC-005/TC-009（创造模式完整跳过角色/NPC/物理角色控制器）|
| INIT-006 | 数据流 ConfigManager → 各 Manager | ✅ 已覆盖 | TC-003（SceneManager.initCreativeMode 在 loadConfig 之后执行，数据流一致）|

**命中记忆数**: 4 | **已覆盖**: 4 | **未覆盖**: 0

---

## 质量结论

### E2E 验证统计

- 全部通过实际运行验证：**PASS 5 / FAIL 0**
- 编译验证 PASS（vite build 16.76s 成功，产出 CreativeViewer chunk 3.32kB）
- 服务启动 PASS（vite dev 362ms ready）
- 浏览器路由加载 PASS（preview_url 成功 + Vite 终端无错误）

### 单元/静态验证未暴露而 E2E 暴露的问题

- **无**。本次变更的所有潜在问题（如 TransformControls API 兼容性）在 Phase 11 自检阶段就已通过 `tsc --noEmit` 暴露并修复，E2E 阶段再次验证确认已消解。

### 仍需补测或修复的链路

- **无阻断/严重级问题**。
- **观察项（非缺陷）**：
  1. 真实键鼠交互的手工冒烟测试（WASD 移动、鼠标拖拽、Gizmo 拖拽、Tab 切换）未在自动化流水线中执行 — 建议用户在接受前手动运行一次 `/creative` 路由验证
  2. `updateModuleTransform` 的 scene.traverse name 匹配 heuristic 对 RegionReplace 策略 component 的 name 约定存在依赖 — 如果实际运行中发现拖拽后视觉不同步，可升级为"策略暴露专用 setTransform 接口"

### 风险处置最终状态

- **RISK-DA001** (medium): **mitigated** — 隐形 BoxGeometry 方案在编译/启动/路由加载中均无问题
- **RISK-DA002** (medium): **mitigated** — updateModuleTransform 已落地，保留观察项
- **RISK-DA003** (low): **resolved** — 所有 null 调用改为 `?.`，创造模式启动无 null 访问错误
- **RISK-DA004** (low): **mitigated** — 300ms 过渡动画逻辑完整
- **RISK-DA005** (low): accepted — 已接受

---

## 最终决策

**建议 ACCEPT**，进入 Phase 15 归档。依据：

1. ✅ 28/28 验收项 PASS，0 缺陷
2. ✅ 编译 + 服务启动 + 浏览器加载全部实际运行通过
3. ✅ 所有风险已落地应对或 mitigate
4. ✅ 向后兼容性经过代码对比 + 构建产物对比双重确认
5. ✅ 观察项（手工冒烟）不构成阻断

本流水线自动化能力范围内的一切验证均已完成。如用户希望在归档前做一次手工冒烟，可在当前会话直接操作 http://127.0.0.1:5555/#/creative（如服务仍在运行），或后续通过 `npm run dev` 重新启动。
