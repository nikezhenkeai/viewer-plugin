# 任务拆分 — SplatStudio 接入 meta.json 加载

**REQ**: `20260422-splat-studio-meta加载`
**前置文档**: `04_design_tech-design.md`
**总任务数**: 3 架构 + 10 业务 = **13 个任务**

---

## 架构任务（Phase 09: IMPL_ARCHITECT_BACKEND）

> 本阶段搭建契约骨架：类型、错误类、接口签名，不写业务逻辑。

| # | 任务 | 优先级 | 复杂度 | 涉及文件 | 技术栈 | 状态 |
|---|------|--------|--------|---------|--------|------|
| A1 | 确认 ViewerSDK import 路径 | P0 | XS | `h5/package.json` + workspace 解析（只读） | Node/npm workspaces | ⬜ |
| A2 | 扩展 `types/scene.ts` 类型定义 | P0 | S | `types/scene.ts` | TypeScript | ⬜ |
| A3 | 在 `stores/scene.ts` 中**预声明** LoadSceneError 类与 action 签名（空实现/TODO） | P0 | S | `stores/scene.ts` | TypeScript + Pinia | ⬜ |

**完成条件**：
- TypeScript 类型完整可编译
- 下游文件 import 不会报 "not found"
- 无业务逻辑（全部为空函数 + `throw new Error('not implemented')`）

---

## 业务任务（Phase 10: IMPL_CODE）

> 单端需求（前端 H5 Vue3），无需按端分组标注。

| # | 任务 | 优先级 | 复杂度 | 涉及文件 | 依赖 | 状态 |
|---|------|--------|--------|---------|------|------|
| B1 | 实现 `parseMetaToObjects` 纯函数 | P0 | S | `utils/metaParser.ts`（新） | A2 | ⬜ |
| B2 | 实现 `loadSceneFromUrl` + `unloadScene` + `pushRecentUrl` + localStorage 读写 | P0 | M | `stores/scene.ts` | A3, B1 | ⬜ |
| B3 | 新增 `lastLoadError` 状态 + `formatLoadSceneError` 工具 | P0 | XS | `stores/scene.ts` | A3 | ⬜ |
| B4 | 新建 `OpenSceneUrlDialog.vue`（模态框 + 最近列表 + loading + 错误展示） | P0 | M | `components/dialogs/OpenSceneUrlDialog.vue`（新） | B2, B3 | ⬜ |
| B5 | `MenuBar.vue` 新增"打开场景 URL…" + "关闭场景" 菜单项 + emit 事件 | P0 | S | `components/layout/MenuBar.vue` | — | ⬜ |
| B6 | `SplatStudio.vue` 挂载 Dialog + 监听 MenuBar 事件 | P0 | XS | `SplatStudio.vue` | B4, B5 | ⬜ |
| B7 | `Viewport.vue` 重构为双引擎切换（setup/teardown SceneEngine / ViewerSDK + watch） | P0 | **L** | `components/viewport/Viewport.vue` | A1, B2 | ⬜ |
| B8 | Viewport `sdk.init` 失败兜底：调 `unloadScene()` + 写 `lastLoadError` | P0 | S | `components/viewport/Viewport.vue` | B3, B7 | ⬜ |
| B9 | `OpenSceneUrlDialog` 的 `await nextTick` + 检查 `lastLoadError` 逻辑 | P0 | XS | `components/dialogs/OpenSceneUrlDialog.vue` | B4, B8 | ⬜ |
| B10 | `InspectorPanel.vue` 新增 `v-else-if="selected.type === 'meta'"` 只读分支 | P0 | S | `components/panels/InspectorPanel.vue` | A2 | ⬜ |

**完成条件**：
- 所有验收标准勾选完成（PRD § 3.1-3.8）
- 用户提供的真实 URL 能成功加载
- Viewport 引擎切换不留残影
- 错误场景有对应文案

---

## 依赖图

```
A1 (SDK 路径)
  ↓
  B7 (Viewport 双引擎)
  ↓
  B8, B9 (错误兜底链路)

A2 (types)
  ├→ B1 (metaParser)
  │    ↓
  │    B2 (store actions)
  │         ↓
  │         B3 (lastLoadError)
  │         ↓
  │         B4 (Dialog)
  │              ↓
  │              B9 (Dialog 错误链路)
  └→ B10 (Inspector meta 分支)

B5 (MenuBar) ─┐
B4 (Dialog) ──┤→ B6 (SplatStudio 挂载)
```

---

## 复杂度评估

| 复杂度 | 数量 | 预估工时 |
|---|---|---|
| **XS** (< 30min) | 3 | 1.5h |
| **S** (30min-2h) | 6 | 8h |
| **M** (2-4h) | 2 | 6h |
| **L** (4-8h) | 1 | 6h |
| **总计** | **12 个任务+1 探查** | **~21.5h** |

> 注：L 级任务是 Viewport.vue 双引擎切换（B7），是本需求的核心复杂度所在。需严格按 EV-002 三组清理点 + ADR-005 canvas 策略实现。

---

## Phase 10 Teams 评估

- 涉及独立模块数：1（全部在 splat-studio/）
- 跨服务：否
- 多端：否
- **结论**：**不启用 Agent Teams**，单 Agent 串行执行。

---

## 风险关联

每个任务对应的 DESIGN 阶段风险：

| 任务 | 关联风险 | 执行注意 |
|---|---|---|
| B2 | RISK-DA001, DA007 | fetch 错误分类 + localStorage try/catch |
| B4 | RISK-DA006 | loading 态禁用按钮 + 输入 |
| B7 | RISK-DA005 | canvas hide/show + querySelectorAll 清理 |
| B7, B8 | RISK-DA002 | sdk.init catch → unloadScene + lastLoadError |
| 全部 | EV-001 | Viewport setupViewerSDK 必须显式 `sdk.animate()` |
| 全部 | EV-002 | teardownSceneEngine 和 teardownViewerSDK 必须覆盖三组清理点（rAF 停、listener 清、资源释放） |

---

<!-- @changelog -->
| 版本   | 变更说明         | 关联                                          |
| v1.0.0 | 初始任务拆分      | REQ: 20260422-splat-studio-meta加载          |
<!-- /@changelog -->

@author v_djlzhou
