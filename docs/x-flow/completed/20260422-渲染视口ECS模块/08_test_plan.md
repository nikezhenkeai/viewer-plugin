# 测试计划 — 20260422-渲染视口ECS模块

> **Phase**: 12 TEST_PLAN
> **日期**: 2026-04-24
> **覆盖变更**: CORR-001 ~ CORR-008（共 8 轮架构迭代）
> **作者**: fancylin（通过 x-flow 编排）

---

## 1. 测试策略总览

本需求属于 **架构重构型变更**（非业务功能新增），测试重点不在"功能覆盖"而在：

1. **行为等价性**：ECS 模块化改造前后，用户可见行为（场景渲染、镜头控制、交互响应）必须完全一致
2. **API 契约稳定性**：`ViewerSDK.init/setToneMappingType/getCamera/...` 等对外 API 的签名与语义不变
3. **生命周期正确性**：构造 → `await bootstrap()` → `await register()` → `animate()` → `dispose()` 全链路无泄漏
4. **类型系统健康**：`tsc --noEmit` 零错误（过滤预存 TS6133）

> **关键约束**：本项目无现成单元测试框架（`packages/viewer-sdk/package.json` 无 `jest/vitest`），也无现成 E2E 自动化（h5 Vue 项目仅有手动联调页面）。
> 测试方式以 **编译验证 + 静态代码审查 + 手动冒烟 + 浏览器可视化验证** 为主，辅以 **运行时断言脚本**。

---

## 2. 测试层次

### 2.1 L1: 编译 & 类型验证（必过）

| 检查项 | 命令 / 方法 | 预期结果 |
|---|---|---|
| T1.1 viewer-sdk TypeScript 编译 | `npx tsc -p packages/viewer-sdk/tsconfig.json --noEmit` | 过滤 TS6133 后 **零错误** |
| T1.2 根项目 TypeScript 编译 | `npx tsc -p tsconfig.json --noEmit` | 零错误 |
| T1.3 h5 子项目编译 | `cd packages/scene-operator-template/h5 && npx vue-tsc --noEmit` | 零错误 |
| T1.4 RendererModule 的 lint | `read_lints` on renderer-module.ts | 零警告 |
| T1.5 scene-manager.ts lint | `read_lints` on scene-manager.ts | 仅预存警告（TS6133/no-param-reassign/RGBELoader 弃用），无 CORR-001~008 引入的新警告 |

### 2.2 L2: 静态代码审查（必过）

| 检查项 | 方法 | 预期结果 |
|---|---|---|
| T2.1 构造函数无 this.xxx 访问（CORR-008） | `awk '/^  constructor\(/{flag=1} flag && /^  }/{flag=0; exit} flag{print}' scene-manager.ts \| grep "this\.(scene\|renderer\|labelRenderer\|camera\|debugManager\|npcManager)"` | 仅命中注释行（无实际语句） |
| T2.2 register 调用点均带 await（CORR-007） | `grep -nE "this\.register\(\|engine\.register\(" scene-manager.ts sdk/index.ts` 排查缺 await | 所有活跃调用点均 `await` |
| T2.3 IEngineModule<State> 泛型正确性 | `grep -n "implements IEngineModule" viewport-module.ts renderer-module.ts adapters/*.ts` | viewport/renderer 为 `<XxxModuleState>`，9 个 adapter 为 `<object>`（无 state） |
| T2.4 所有 Adapter.dispose 签名统一 | `grep -E "dispose\((_?ctx)?:? ?EngineContext\)" adapters/*.ts` | 10/10 统一带 `(_ctx: EngineContext)` 参数 |
| T2.5 setModuleState 已删除（CORR-006） | `grep -rn "setModuleState" packages/viewer-sdk/src` | 仅 index.md/changelog 提及，无 import/调用 |
| T2.6 tryGetModule / hasResource / SystemFn 已删除（CORR-004） | `grep -rn "tryGetModule\|hasResource\|^export type SystemFn"` | 仅 changelog 历史记录 |
| T2.7 defineModule 等死代码已删除（CORR-003） | `grep -rn "defineModule\|ModuleDef\b\|initializeModules"` | 仅 docs/ 下 PRD/tech-design 提及历史 |
| T2.8 RendererModule.getScene 存在（CORR-008） | `grep -n "static getScene" renderer-module.ts` | 有 |
| T2.9 没有模块在类上缓存 private ctx（CORR-005） | `grep -E "private (ctx\|gameContext):" viewport-module.ts renderer-module.ts` | 零匹配 |
| T2.10 register 为 async（CORR-007） | `grep "public async register" scene-manager.ts` | 命中 1 行 |

### 2.3 L3: 运行时启动冒烟（必过）

在 h5 项目中跑起 SceneViewer 页面，验证：

| 用例 | 前置 | 步骤 | 预期 |
|---|---|---|---|
| T3.1 引擎启动链路 | h5 dev server 启动 | 访问 `#/viewer`，打开浏览器 Console | 看到 `[RendererModule] state 已创建（scene + renderer + labelRenderer）` + `[ViewportModule] state 已创建` + `[WebEngine] 模块已注册: renderer (priority: 999)` + `[WebEngine] 模块已注册: viewport (priority: ...)` 日志 |
| T3.2 scene/renderer 实例存在 | T3.1 完成 | Console 执行 `viewerSDK.getSceneManager().getScene?.()` 或查看渲染 | 页面有黑色背景、有 3D 内容渲染 |
| T3.3 ViewerSDK.init 仍为 async | 手动查看 Vue 文件 | `await viewerSDK.init({...})` | 调用方无语法/类型错误 |
| T3.4 无未捕获 Promise 拒绝 | T3.1 完成 | Console 观察 | 无 `Unhandled Promise Rejection` |
| T3.5 OrbitControls 距离限制回填 | T3.1 完成 | Console 看日志 | 看到 `🎮 [WebEngine] OrbitControls 距离限制回填: min=..., max=...` |

### 2.4 L4: 行为等价性回归（必过）

与 CORR-000（重构前）作对比，下列业务行为必须**完全一致**：

| 用例 | 操作 | 预期 |
|---|---|---|
| T4.1 镜头拖动 | 鼠标左键拖动画布 | OrbitControls 旋转镜头，与重构前手感一致 |
| T4.2 镜头缩放 | 鼠标滚轮 | 距离变化受 `ORBIT_CONTROLS_CONFIG.ABSOLUTE_MIN_DISTANCE/MAX_DISTANCE_RATIO` 限制 |
| T4.3 角色模型加载 | 默认进入即有角色 | 人物渲染位置正确（`characterSpawnTransform`） |
| T4.4 ToneMapping 切换 | DebugPanel 切换 ToneMapping | 画面色调实时变化，对应 `RendererModule.setToneMappingType` |
| T4.5 ToneMapping 曝光 | DebugPanel 调整 exposure | 画面亮度实时变化 |
| T4.6 高斯泼溅加载 | 触发加载场景 | GaussianSplattingManager 正常加载（`this.renderer` 在 bootstrap 后已就绪） |
| T4.7 窗口 resize | 调整浏览器窗口大小 | `ViewportModule.handleResize` 触发，Camera aspect 更新，Renderer setSize 正确 |
| T4.8 NPC 交互 | 走近 NPC 触发对话 | NPCManager 在 init() 内 new（依赖 this.scene），交互正常 |
| T4.9 Debug 面板 | 切换 debug 可视化 | DebugManager 在 init() 内 new，各 debug 工具可用 |
| T4.10 dispose 清理 | Vue 页面卸载 → `viewerSDK.dispose()` | 无内存泄漏；Console 看到 `[RendererModule] 已销毁 + [ViewportModule] 已销毁` |

### 2.5 L5: 异步 register 契约（CORR-007 专项）

| 用例 | 场景 | 预期 |
|---|---|---|
| T5.1 同步模块零代价兼容 | 当前所有 ECS 模块（viewport/renderer）create/init 返回同步值 | `await register(m)` 一帧内完成，无人为延迟 |
| T5.2 异步模块支持 | **Mock** 写一个 `async create() { await delay(100); return state; }` 测试模块，调用 `await engine.register(mockModule)` | 等待 100ms 后模块 state 正确写入 `__modules`，`getModule` 能取到 |
| T5.3 registerAll 串行语义 | Mock 两个模块，A.create 用 100ms 后设置 flag，B.create 断言 A.flag===true | 串行保证断言成立（不会并行） |
| T5.4 register 内抛错不污染注册表 | Mock 一个 create 抛错的模块 | `await register(m)` reject；`moduleRegistry` 不含该模块；`__modules` 不含该 state |

**测试脚手架**（可复用）：在 `packages/viewer-sdk/__tests__/async-register.test.ts` 或浏览器 console 片段中运行。

### 2.6 L6: 体系完整性（记忆驱动检查）

基于 **EVOL-20260423-001~008** 的进化经验，做如下一致性审查：

| 经验编号 | 审查项 | 检查方法 |
|---|---|---|
| EVOL-001/002 | viewport/renderer 保留 class implements（非对象字面量） | 读文件头 |
| EVOL-003/004 | ecs.ts 死代码清理完整 | L2 T2.5/2.6/2.7 |
| EVOL-005 | 模块无 private ctx，对外 API 为 static | L2 T2.9 |
| EVOL-006 | setModuleState 已删除 | L2 T2.5 |
| EVOL-007 | register async + bootstrap 命名避让 | L2 T2.10 + `grep "public async bootstrap" scene-manager.ts` |
| EVOL-008 | scene/renderer 下沉 RendererModule.create | L2 T2.1 + T2.8 |

---

## 3. 测试执行计划

### 3.1 执行顺序

```
Phase 13 TEST_EXECUTE:
  Step 1  → L1 (编译)       — 工具自动，快速反馈
  Step 2  → L2 (静态审查)    — grep/awk/read_lints 批量执行
  Step 3  → L3 (启动冒烟)    — 启动 h5 dev server + preview_url 打开浏览器 + 看 console
  Step 4  → L4 (行为回归)    — 手动操作验证
  Step 5  → L5 (register 契约) — 构造 Mock 模块，可在浏览器 console 即时验证
  Step 6  → L6 (记忆一致性)   — 对照 corrections.md 8 条 EVOL 逐项核对
```

### 3.2 准入/准出

- **准入**：Phase 11 IMPL_SELF_CHECK 通过，`state.json.phases.IMPL_SELF_CHECK.status == "COMPLETED"`
- **准出**：L1/L2/L3/L6 必须 100% 通过；L4 核心 5 项（T4.1/4.3/4.6/4.7/4.10）必过，其余作为观察项；L5 的 T5.1/5.2/5.3 必过

### 3.3 缺陷等级判定

| 级别 | 触发条件 | 处理 |
|---|---|---|
| 🔴 阻断 | L1 编译失败 / L3 页面白屏 / L3 Console 有红色错误 / T4.1~4.3 行为与旧版不一致 | 回退到 Phase 09 或 10 |
| 🟡 严重 | L4 非核心项与旧版差异 / L5 非必过项失败 | 用户决策：MODIFY/ACCEPT/SKIP |
| 🟢 轻微 | L2 警告数略增 / 控制台冗余日志 | 记录但不阻断 |

---

## 4. 关键风险点（基于 risks.json + 记忆检索）

| 风险 | 来源 | 测试用例 |
|---|---|---|
| R1: 构造函数→bootstrap 期间访问器被调用会崩（定义断言运行时风险） | CORR-008 Q2=A | T3.1 + T3.3（ViewerSDK.initManagers 已保证顺序） |
| R2: `await` 顺序错写成并行，导致 viewport.init 读不到 renderer.domElement | CORR-007 | T3.1（观察 OrbitControls 创建日志） |
| R3: dispose 异常导致下一次 register 同名模块时残留 state | CORR-005 + 005-A 的 dispose 签名变更 | T4.10 + 重新 init 场景 |
| R4: SceneResource 提前 / 延后注册导致 `getResource(world, SceneResource)` 某处拿到 undefined | CORR-008 将 SceneResource 设置从构造函数移到 create | 全仓 grep `getResource.*SceneResource`，看消费者是否在 bootstrap 之后才调用（预期都是） |

---

## 5. 不做测试的范围

- 性能基准（帧率、内存占用） —— 本次重构预期对性能**无感**影响，且项目无基准线
- 多浏览器兼容性 —— 项目默认只在 Chrome 联调
- 小程序端（mini-plugin）—— 本次变更仅影响 viewer-sdk + h5，未触碰 mini-plugin
- 单元测试框架搭建 —— 超出本需求范围（建议独立需求引入 vitest）

---

## 6. 产出

- `09_test_report.md` — 测试执行结果
- `11_test_defects.md` — 缺陷清单（如有）
- `10_test_acceptance-checklist.md` — 用户验收清单
