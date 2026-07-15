---
req_id: 20260422-splat-studio-meta加载
title: SplatStudio 接入 meta.json 加载（ViewerSDK 集成）
created_at: 2026-04-22T16:15:00+08:00
completed_at: 2026-04-22T17:12:00+08:00
keywords:
  - SplatStudio
  - meta.json
  - ViewerSDK
  - 双引擎切换
  - creative-mode
  - Pinia setup-store
  - 场景加载
  - canvas 所有权
  - scene-operator-template
  - h5
agents_involved:
  - init-agent
  - clarify-agent
  - design-agent
  - implement-agent
  - archive-agent
phases_completed: 12/15
total_duration: 57min
retries: 0
corrections: 0
defects_found: 0
defects_closed: 0
search_budget_used: 5/100
risks_total: 7
risks_accuracy: N/A
teams_used: false
memory_entries_added: 4
rules_evolved: 0
test_skipped: true
---

# 归档摘要 — 20260422-splat-studio-meta加载

## 1. 需求概述

将 `/#/splat-studio` 路由从"UI 原型 + Mock 数据"升级为"真实场景加载器"：
1. 菜单栏 + HierarchyPanel 双入口的"打开场景 URL" 对话框收集 meta.json URL
2. Store 以"成功后一次性提交"模式加载 meta.json，解析 5 个顶层节点为只读 `MetaNodeObject[]`
3. Viewport 根据 `sdkSceneUrl` 状态在本地 `SceneEngine`（栅格占位）与 `ViewerSDK`（`mode='creative'`）之间互斥切换
4. Inspector 面板新增 meta 节点只读分支（nodeKey + summary + raw JSON）
5. HierarchyPanel "场景管理"卡片按 ui-ux-pro-max 原则重做（未加载态单 CTA，已加载态精简信息）

**改动范围**：严格限制在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内，viewer-sdk 和 creative-viewer 零改动。

## 2. 关键决策

- **决策 1（ADR-001）**：双引擎**互斥切换**而非双 canvas 叠加 — 原因：ViewerSDK `dispose()` 清理 rAF 和 listener 更彻底（避免 EV-002 幽灵监听），SceneEngine 重建成本极低
- **决策 2（ADR-002）**：Store action `loadSceneFromUrl` 采用**"成功后一次性提交"** — 原因：避免"半加载"状态污染，通过抛 `LoadSceneError` 让调用方分类展示错误
- **决策 3（ADR-003）**：SDK 生命周期归 Viewport 管理，错误通过 `store.lastLoadError` 字段回流 Dialog — 原因：保持 store 纯数据层，Viewport 持 DOM 的分层清晰
- **决策 4（ADR-004）**：`LoadSceneError` 类内联 `stores/scene.ts` — 原因：仅 1 个类，独立文件过度拆分
- **决策 5（ADR-005）**：Viewport 保留预置 `<canvas>` + display hide/show 切换 — 原因：ViewerSDK 自己 append canvas，预置 canvas 需让位但不销毁，Vue 模板管理 DOM 更清晰
- **决策 6（UI 重做）**：HierarchyPanel "场景管理"区按 ui-ux-pro-max 的三原则重做 — 原因：原 UI 含 4 个假按钮 + 冗余元数据 + 过时"meta.json 文件"心智模型

## 3. 实现统计

- **变更文件数**: 10（2 新增 + 8 修改）
- **新增文件**:
  - `packages/scene-operator-template/h5/src/pages/splat-studio/utils/metaParser.ts`
  - `packages/scene-operator-template/h5/src/pages/splat-studio/components/dialogs/OpenSceneUrlDialog.vue`
- **修改文件**:
  - `types/scene.ts` / `stores/scene.ts` / `utils/icons.ts`
  - `SplatStudio.vue` / `components/layout/MenuBar.vue`
  - `components/viewport/Viewport.vue` / `components/panels/HierarchyPanel.vue` / `components/panels/InspectorPanel.vue`
- **涉及模块**: 类型层、Store、纯函数工具、Dialog 组件、菜单栏、视口双引擎、层级面板、属性面板
- **新增依赖**: 0（复用现有 `@tencent/viewer-sdk`、`lucide-vue-next`）

## 4. 质量回顾

- **TEST 阶段**: ⏭️ 用户主动 SKIP（Phase 12-14）
  - 决策理由：Phase 11 + UI 重做共 2 次 Vite HMR + preview_url 验证均通过
  - 真实 URL E2E 由用户在实际使用中完成
  - 跳过风险由用户承担（已记入 state.evolution.learnings LEARN-001）
- **静态验证（Phase 11）**:
  - ✅ TypeScript lint: 0 新增错误（仅 3 个存量 @tailwind 警告）
  - ✅ Vite HMR 2 次全部成功，无编译错误
  - ✅ `preview_url` 打开 `/#/splat-studio` 页面渲染正常
  - ✅ 10 个变更文件 `@changelog` + `@author` 完整
- **建议用户手动验证**（`08_test_plan.md` SKIPPED 版已列出 E2E 清单）

## 5. 风险回顾

### 预测准确的风险
- **本次 TEST SKIPPED，无法验证**。7 个 DESIGN 阶段登记的风险（RISK-DA001~007）全部标记为 **N/A**。

### 过度评估的风险
- 无（未验证）

### 低估的风险
- 无（未暴露）

### 遗留风险
- **RISK-DA001（medium, open）**: 用户贴 CDN URL 的 CORS / 证书 / 可达性 — 由用户实际使用时验证
- **RISK-DA002~007**: 其余 6 条已在设计阶段缓解或接受，具体见 `risks.json`

## 6. 踩坑经验

本次开发过程中遇到的 4 类实施挑战，已沉淀为记忆：

- **踩坑 1（LL-004）**: Pinia setup-style store 的"先骨架后业务"拆分不干净 → 合并 Phase 09/10 实现，impl-log 标注决策偏差
- **踩坑 2（LL-005）**: Vue async watch 的 await 不被 nextTick 覆盖 → `await nextTick()` + `await new Promise(r => setTimeout(r, 0))` 两步等待
- **踩坑 3（LL-006）**: ViewerSDK 的 canvas 由 SDK 自己 append，与预置 canvas 冲突 → hide/show 预置 canvas + teardown 时 querySelectorAll 防御性清理
- **踩坑 4（LL-007）**: UI 原型阶段的"资源管理"卡片常有假按钮 + 冗余元数据 → ui-ux-pro-max 三原则（主役/删减/抑制）重做

## 7. 进化成果

- **新增记忆条目**: **4 条**
  - `LL-004` Pinia setup-store 架构骨架拆分（medium）
  - `LL-005` Vue async watch 时序等待（**high**）
  - `LL-006` ViewerSDK canvas 所有权（**high**）
  - `LL-007` 编辑器 UI 主役原则（medium）
- **新增/更新 Rules**: **0 条**（全部为首次出现，先沉淀记忆观察飞轮检索效果）
- **待审阅 EVOL**: 0 条
- **飞轮效率指标**:
  - 搜索效率: **95%**（5/100，极佳）
  - 一次通过率: **100%**（0 回退）
  - 澄清效率: **67%**（1/3 轮搞定）
  - 缺陷密度: N/A（TEST SKIPPED）
  - 风险预测准确率: N/A（TEST SKIPPED）

## 8. 后续建议

1. **用户实际使用时的 E2E 验证清单**（见 `08_test_plan.md`）：
   - 主流程：加载真实 URL → 看到场景渲染（EV-001 关键验证点）
   - 双引擎切换 3 次 → 观察控制台无幽灵报错（EV-002）
   - 错误分类：输入无效 URL → 红字文案与 PRD 一致；失败后 store 未被污染（CLARIFY P0）
   - UI 重做：HierarchyPanel 单 CTA、meta 节点 Link2 图标、关闭按钮

2. **本期遗留可选项**（未来扩展）：
   - "最近使用" 列表如需调整上限（当前 10 条），修改 `stores/scene.ts` 的 `RECENT_URLS_MAX` 常量
   - Inspector 存量 TS 错误（访问 `selected.category`）未处理，如后续编辑需求开启可一并修复
   - 超大 meta.json（>10MB）性能优化（RISK-DA004 accept 的风险）

3. **飞轮方法论观察**：
   - 本次风险评估预测了 7 个风险全部为 medium/low，无 high 风险 — 说明需求边界清晰、设计阶段充分
   - TEST SKIP 是合理决策（静态验证充分 + 内部工具 + 非阻塞），但后续需求如涉及用户交付或对外接口，不建议跳过 TEST
   - Pinia setup-style store 的阶段拆分决策偏差是首次出现，已沉淀 LL-004；如下次类似场景 AI 仍然想硬拆，说明飞轮检索未命中，届时升级为 EVOL-Rules

## 9. 未完成事项

- **dev server 清理**：Vite dev server 仍在后台运行 @ `http://localhost:8081/`，用户可自行 `Ctrl+C` 或关闭终端
- **临时日志**：`packages/scene-operator-template/h5/dev-server.log` 是本次 TEST 验证的临时输出，可保留也可删除（不在 git 跟踪内）

---

<!-- @changelog -->
| 版本   | 变更说明     | 关联                                         |
| v1.0.0 | 归档摘要生成  | REQ: 20260422-splat-studio-meta加载         |
<!-- /@changelog -->

@author v_djlzhou
