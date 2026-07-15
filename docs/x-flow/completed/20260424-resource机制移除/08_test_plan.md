# 测试计划 — 20260424-resource机制移除

> **测试范围**: viewer-sdk ECS 架构内部重构 — 删除 Resource 机制，运行时对象下沉到 Module.state。
> **测试性质**: 纯架构重构，无业务逻辑变化、无新接口、无 SQL/数据库。
> **核心验证**: 编译通过 + 启动渲染正常 + 全仓 Resource 残留为零 + 业务 API 仍可用。

---

## 测试范围

- 变更文件数: **14 个**（13 修改 + 1 删除）
- 验收标准数: **7 个 PRD 目标 G1-G7**
- 测试用例数: **8 个 TC**
- E2E 场景数: **2 个 E2E**（启动冒烟 + 浏览器渲染）

---

## 命中的经验记忆

| 记忆 ID | 摘要 | 转化为 |
|--------|------|-------|
| EVOL-20260423-002 (反冗余原则) | API 对称性陷阱 — 不要"为了对称"预留 CRUD | TC-08 grep 验证 Resource 全部删除 |
| EVOL-20260423-008 (CORR-008) | scene 实例化下沉 + Module.state 模式 | E2E-01 启动冒烟验证 init 时序 |
| ECS-002 (父需求归档摘要) | 父需求 testReport 显示 dev server 启动成功（运行 8s 端口 5173 无错误） | E2E-02 复用 vite dev 验证模式 |
| 父需求踩坑 5（占位 new + definite assertion） | bootstrap 后回填缓存字段 | TC-04 验证 scene-manager 字段在 bootstrap 后正确赋值 |
| 父需求踩坑 4（命名冲突） | 删 Module 静态方法时 grep 同名调用点 | TC-03 验证 8 个删除的 getter 在 SDK 内零调用 |

---

## 测试用例

### TC-01: TypeScript 编译验证（tsc --noEmit）
- **关联验收**: G1, G2, G7（所有变更必须编译通过）
- **类型**: 静态/编译
- **前置**: 14 个文件已变更
- **步骤**:
  1. `cd packages/viewer-sdk`
  2. `npx tsc --noEmit 2>&1`
- **预期**: 仅有预存 TS6133 unused variable 警告（项目基线 46 项），**零新增错误**

### TC-02: ESLint 检查
- **关联验收**: G7（代码规范）
- **类型**: 静态
- **前置**: TC-01 通过
- **步骤**: 执行 `npm run lint 2>&1 | grep -E "scene-viewer/(types|renderer|viewport|scene-manager)"`
- **预期**: 14 个变更文件零新增警告

### TC-03: Resource API 全仓残留验证
- **关联验收**: G1（Resource API 完全删除）, G5（共享对象 getter 删除）
- **类型**: 回归
- **前置**: 所有改动已提交
- **步骤**:
  ```bash
  # G1: 8 个 Resource API + 6 个 Resource 常量 + ResourceId 类型
  grep -rE "setResource\(|getResource\(|tryGetResource|removeResource|hasResource|SceneResource|CameraResource|RendererResource|LabelRendererResource|OrbitControlsResource|ContainerResource|ResourceToken|defineResource|__resources" packages/viewer-sdk/src --include='*.ts' \
    | grep -v "@changelog" | grep -v "v[0-9]\+\.[0-9]\+\.[0-9]\+ "
  
  # G5: 8 个共享对象 getter 静态方法
  grep -rE "(RendererModule|ViewportModule)\.(getScene|getRenderer|getLabelRenderer|getCamera|getOrbitControls)\(" packages/viewer-sdk/src --include='*.ts'
  ```
- **预期**: 两条命令均**零命中**（不含 @changelog 历史注释）

### TC-04: scene-manager 缓存字段回填正确性（静态对照）
- **关联验收**: G6（缓存字段保留 + bootstrap 回填）
- **类型**: 静态/逻辑
- **前置**: scene-manager.ts v2.0.0
- **步骤**: 检查 `init()` 方法的回填逻辑（约 L2870-L2880）
- **预期**:
  - `this.scene = getModule(ctx, rendererModule).state.scene` ✅
  - `this.renderer = getModule(...).state.renderer` ✅
  - `this.labelRenderer = getModule(...).state.labelRenderer` ✅
  - `this.camera = getModule(ctx, viewportModule).state.camera` ✅
  - `this.scene/renderer/camera/labelRenderer` 字段类型仍为 definite assertion（`!`）
  - 4 个字段在 init() 中赋值后，63+ 处 `this.scene` 等使用点零改动

### TC-05: 文件 types/resources.ts 已删除
- **关联验收**: G1（彻底清理）
- **类型**: 静态
- **步骤**: `test -f packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/resources.ts`
- **预期**: 文件不存在（exit code 1）

### TC-06: ToneMapping 业务 static API 保留性
- **关联验收**: ADR-003（ToneMapping API 保留）
- **类型**: 逻辑
- **前置**: renderer-module.ts v3.0.0
- **步骤**: 检查 `RendererModule` 类内是否仍存在 `setToneMappingType / setToneMappingExposure / setupToneMapping / getToneMappingType / getToneMappingExposure / getState` 6 个 static 方法
- **预期**: 6 个方法仍存在，且内部实现使用 `getModule(ctx, rendererModule).state.renderer` 替代了原 `tryGetResource(RendererResource)`

### TC-07: EngineContext.container 字段验证
- **关联验收**: ADR-002（container → EngineContext）
- **类型**: 静态
- **步骤**: 读取 `types/engine.ts`，检查 `EngineContext` 接口包含 `container: HTMLElement`
- **预期**: 字段存在；`IEngineModule.create` 签名扩展为 3 参（含可选 `engineCtx?: EngineContext`）

### TC-08: 9 个 Adapter 文件零改动验证
- **关联验收**: G7（外部 SDK API 零变化）
- **类型**: 回归
- **步骤**: 
  ```bash
  cd packages/viewer-sdk && git diff --stat HEAD -- 'src/infranstructure/viewers/scene-viewer/adapters/' 2>/dev/null \
    || find src/infranstructure/viewers/scene-viewer/adapters -name '*.ts' | xargs grep -l "Resource"
  ```
- **预期**: 9 个 Adapter 零变更（PRD 预估为 9 个 Adapter 需排查，DESIGN 阶段确认零命中）

---

## 端到端场景

### E2E-01: viewer-sdk 编译 + 类型检查全链路
- **来源**: PRD 关键路径（架构重构必须保编译）
- **链路**: `npx tsc --noEmit` → 输出错误清单 → 过滤本次变更文件
- **关键断言**: 
  - 本次 14 个变更文件**零编译错误**
  - 仅基线 TS6133 警告（项目级债务，与本次无关）
- **风险关注**: 类型断言 `as any` 在 register() 中用于 scene/camera/renderer 占位，需确认未引入运行时风险

### E2E-02: h5 项目浏览器启动渲染冒烟
- **来源**: 父需求 ECS-002 归档经验（vite dev 启动 + 端口 5173 + 8s 稳定 = PASS 标准）
- **链路**: 
  1. `cd packages/scene-operator-template/h5`
  2. `npm run dev`（vite 启动）
  3. 监控 vite 输出：等待 `Local: http://localhost:xxxx/`
  4. `preview_url` 打开页面
  5. 验证页面无白屏、无 Vite overlay 错误、无控制台 ReferenceError/TypeError
- **关键断言**:
  - vite 编译通过（无 ts/import 错误）
  - 页面可访问（HTTP 200）
  - 控制台首屏无 `setResource is not a function` / `Cannot read property 'getScene' of undefined` 等运行时错误
  - 控制台日志显示 `[WebEngine] 模块已注册: RendererModule` + `ViewportModule`
  - 控制台日志显示 `🎮 [WebEngine] OrbitControls 距离限制回填: ...`（说明 init() 时 orbitControls 从 viewportState 正确读出）
- **风险关注点**:
  - register() 阶段构造 EngineContext 时 scene/camera/renderer 用 `as any` 占位，create 阶段如有意外访问会触发运行时 undefined 错误
  - bootstrap 时序：RendererModule 注册完成后 ViewportModule 才能在 init() 通过 `getModule(ctx, rendererModule).state.renderer` 读到 renderer

---

## 验收追踪设计

| 验收项 (PRD G) | 对应 TC | 对应 E2E | 后续证据要求 |
|--------------|---------|---------|------------|
| G1 删除 Resource API + 常量 | TC-01, TC-03, TC-05 | E2E-01 | grep 输出 + tsc 输出 |
| G2 删除 EngineContext/GameContext.__resources | TC-01, TC-03 | E2E-01 | tsc 输出 |
| G3 运行时对象下沉 Module.state | TC-01, TC-04 | E2E-02 | 控制台启动日志 + 渲染截图 |
| G4 统一通过 getModule.state 访问 | TC-01, TC-03 | E2E-02 | grep + 启动日志 |
| G5 删除共享对象 getter static 方法 | TC-03, TC-06 | E2E-01 | grep 输出（TC-06 反向验证 ToneMapping 保留） |
| G6 scene-manager 缓存字段保留 + bootstrap 回填 | TC-04 | E2E-02 | 字段类型 + 启动日志 |
| G7 外部 SDK API 零变化 | TC-08 | E2E-02 | git diff 统计 + 渲染冒烟 |

---

## 通用检查项

- ✅ 编译检查 → TC-01
- ✅ 代码规范检查 → TC-02
- ⚪ SQL 安全检查 → 不适用（无数据库）
- ⚪ 空值/边界防护检查 → register() 中的 `as any` 是有意的占位，已在设计中说明
- ✅ 关键链路回归检查 → E2E-02（浏览器渲染冒烟）
- ⚪ 单元测试 → 不适用（项目无单测框架）

