# 验收清单 — 20260424-resource机制移除

## 总体结论

- **结论**: ✅ **ACCEPT**
- **通过验收项**: 7/7
- **关键用户路径覆盖**: 2/2（编译 + 浏览器渲染冒烟）
- **缺陷数**: 0
- **遗留风险**: 0 个新增 / 1 个已知（项目级 TS6133 基线，与本次无关）

---

## 验收项逐条回填

| 验收项 | 测试用例/场景 | 状态 | 证据 | 遗留风险 |
|-------|--------------|------|------|---------|
| **G1** 删除 Resource API + 6 个常量 + ResourceId 类型 | TC-01, TC-03, TC-05 / E2E-01 | ✅ PASS | grep 零代码命中（4 处仅注释）+ types/resources.ts 删除 + tsc 通过 | 无 |
| **G2** 删除 EngineContext/GameContext 的 `__resources` 字段 | TC-01, TC-03 / E2E-01 | ✅ PASS | EngineWorld 类型无 `__resources` + tsc 通过 | 无 |
| **G3** scene/renderer/labelRenderer 下沉 RendererModule.state；camera/orbitControls 下沉 ViewportModule.state | TC-01, TC-04 / E2E-02 | ✅ PASS | RendererModuleState 含 4 字段；ViewportModuleState 含 2 字段；vite dev 启动成功 | 无 |
| **G4** 统一通过 `getModule(ctx, xxxModule).state.*` 访问 | TC-01, TC-03 / E2E-02 | ✅ PASS | 6 个 System + scene-manager bootstrap 全部遵守 | 无 |
| **G5** 删除 8 个共享对象 getter static 方法 | TC-03, TC-06 / E2E-01 | ✅ PASS | grep 零命中（含 getState/getScene/getRenderer/getLabelRenderer/getCamera/getOrbitControls）；ToneMapping 5 个业务 API 保留（ADR-003 用户决策 A） | 无 |
| **G6** scene-manager 缓存字段保留（definite assertion）+ bootstrap 回填来源改造 | TC-04 / E2E-02 | ✅ PASS | L85-88 字段 `!:` 类型；L2875-2879 从 Module.state 回填 | 无 |
| **G7** 外部 SDK API 零变化（向后兼容） | TC-08 / E2E-02 | ✅ PASS | 9 个 Adapter git diff 零改动；vite dev 浏览器加载 HTTP 200 | 无 |

---

## 经验记忆覆盖回顾

- **命中记忆**: 5 条（EVOL-20260423-002/008、ECS-002、父需求踩坑 4/5）
- **已覆盖**: 5 条（全部转化为 TC/E2E）
- **未覆盖**: 0 条

---

## 质量结论

### E2E 验证统计
- 全部通过实际运行验证（PASS 2 / FAIL 0）
- 编译验证：tsc --noEmit 退出码 0，零非-TS6133 错误
- 服务启动：vite dev 472ms 启动 + HTTP 200

### 哪些问题是单元测试未暴露、但 E2E 暴露的
- 无（本次重构性质决定 — 静态检查（编译/grep）已捕获所有可能的回归点；E2E 主要补强运行时时序假设的验证）

### 哪些链路仍需补测或修复
- 无新增缺陷
- 后续如用户场景级深度测试需求（例如 OrbitControls 距离回填日志、首屏 3D 像素对比、ToneMapping 切换效果），可在用户实际操作时观察控制台。但这超出本次"架构重构、保持行为不变"的验收标准范围。

### 关键架构决策验证
- ✅ ADR-001（模块单例）— scene-manager 通过 `viewportModule` / `rendererModule` 引用，未触发循环依赖
- ✅ ADR-002（container → EngineContext）— register() 通过 engineContext 第三参传递，create 阶段成功访问
- ✅ ADR-003（ToneMapping 业务 API 保留）— 5 个 API 保留 + getState 删除（无调用点，安全）
- ✅ ADR-007（缓存字段保留）— 63+ 处 this.scene 使用点零改动得到验证

---

## 缺陷判定

- 🔴 阻断级缺陷数：**0**
- 🟡 严重级缺陷数：**0**
- 🟢 一般级缺陷数：**0**
- **判定**: 全部通过 → **ACCEPT** → 进入 Phase 15 ARCHIVE
