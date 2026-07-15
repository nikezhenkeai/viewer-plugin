# 变更清单 — 20260427 Light ECS 模块化

> Phase 11 IMPL_SELF_CHECK 自动生成。基于 `git status` + `git diff --stat` 的工作树快照。
> 净变化：**+500 / −852 = −352 行**（典型重构，门面消化）。

## 一、新增文件（11 个）

### 1.1 ECS Light 子模块（10 个，光照系统门面 + 三个子域）

| 路径 | 类型 | 行数 | 用途 | 关联任务 |
|------|------|------|------|----------|
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/index.ts` | barrel export | ~10 | 统一导出 LightModule + 子模块 | T0 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/types.ts` | 类型定义 | ~80 | LightingConfig / Sky/Cloud/Ambient/Directional 配置类型 | T0 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/light-module.ts` | 门面模块 | 141 | 光照根模块，负责 register 4 个子模块 + 加载 lighting.json | T0/T1 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/color-utils.ts` | 工具函数 | ~40 | hex/rgb 颜色转换 | T0 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/ambient/ambient-module.ts` | ECS 模块 | ~80 | 环境光（占位实现，DebugPanel 2 项空操作） | A1 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/directional/directional-module.ts` | ECS 模块 | ~100 | 方向光（含位置/强度/颜色/阴影） | A2 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/sky/sky-module.ts` | ECS 模块 | ~140 | 天空光（6 个 setter 静态 API：setSkyTime/Brightness/Exposure/Contrast/Saturation/Atmosphere） | A3 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/sky/sky-uniforms.ts` | shader uniform | ~60 | 天空 shader 参数 | A3 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/cloud/cloud-module.ts` | ECS 模块 | ~180 | 云层（9 个 setter 静态 API：Density/Coverage/Speed/Scale/Fade/Color/Wind/Height/Layer） | A4 |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/light/cloud/cloud-texture.ts` | 资源加载 | ~50 | 云层 noise texture 生成 | A4 |

**全部新增文件 `@changelog` 头部已合规**：版本号 v1.0.0、变更说明、REQ/TECH 关联、`@author fancylin` 齐全 ✅

### 1.2 PRD/X-flow 文档（1 个）

- `docs/prd/20260427-light-ecs-module.md`（PRD 主文档）
- `docs/x-flow/active/20260427-light-ecs模块化/`（含 state.json、01..06 各阶段产物，本文件即 Phase 11 输出）

## 二、修改文件（10 个）

| 路径 | 改动量 | 改动摘要 | @changelog |
|------|-------|---------|-----------|
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/scene-manager.ts` | +/-886（−700 净） | 删除 6 个 setSky*/9 个 setCloud*/2 个 setAmbient* 实例方法（共 17 个），删除内部 sky/cloud 状态字段；新增 `ctx` getter 用于 SkyModule.peek/CloudModule.peek 探测 | ✅ v2.4.0（已提前合规） |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/config-manager.ts` | +50/-0 | **Hotfix BUG-001**：getLightingConfig 改为幂等加载 + 并发去重（避免 LightModule.init 期间多模块并发触发抛错） | ✅ v1.1.0（Phase 11 补） |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/index.ts` | +16/-0 | 导出 LightModule、SkyModule、CloudModule、AmbientModule、DirectionalModule 及配置类型 | ✅ |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/adapters/index.ts` | +1/-1 | 移除 cloud-animation-module-adapter 引用 | — (一行改动) |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/ecs.ts` | +38/-0 | 新增 LightModuleId / SkyModuleId / CloudModuleId / AmbientModuleId / DirectionalModuleId 常量与 Symbol | ✅ |
| `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/types/engine.ts` | +37/-0 | 新增 `WebEngine.ctx` getter（暴露 ctx 给 Module 静态方法的 try/catch peek 路径） | ✅ |
| `packages/viewer-sdk/src/sdk/index.ts` | +17/-0 | initManagers 内调用从 `bootstrap()` 改为 `use(lightModule).launch()` 链式 API | ✅ v1.1.0（Phase 11 补） |
| `packages/viewer-sdk/src/types/gs.ts` | +42/-0 | 新增 LightingConfig 顶层类型 + Sky/Cloud/Ambient/Directional 子配置类型 | ✅ |
| `packages/scene-operator-template/h5/src/components/DebugPanel.vue` | +137/-? | DebugPanel 26 处 `sceneManager.setSky*`/`setCloud*` 调用迁移到 `SkyModule.set*(ctx, ...)` / `CloudModule.set*(ctx, ...)` 静态 API；try/catch 探测 enabled 状态 | ✅ v1.1.0（Phase 11 修订：避开 markdown table + `*/`） |
| `packages/scene-operator-template/h5/public/config/proj_chinese_garden/model.meta.region_replace_spark_npc*.json` | -1×3 | 三个配置文件移除 npcConfig 末尾杂散逗号（顺手清理） | n/a |

## 三、删除文件（1 个）

- `packages/viewer-sdk/src/infranstructure/viewers/scene-viewer/adapters/cloud-animation-module-adapter.ts`（−36 行）— 旧 adapter，云模块迁入 light/cloud/ 后冗余

## 四、规范自检结论

- [x] **`@changelog` 合规**：全部新增文件 + 重度修改文件均含规范头部（10 + 6 = 16 个文件；adapters/index.ts 一行改动免）
- [x] **`@author fancylin` 一致**：通过 `git config user.name = fancylin` 验证
- [x] **REQ/TECH 关联**：所有 changelog 均关联 `REQ: 20260427-light-ecs-module` + `TECH: 04_design_tech-design.md §X.X` 或 `task-breakdown.md X`
- [x] **lint**：scene-manager.ts 0 ERROR；config-manager.ts、light/* 0 ERROR；DebugPanel.vue ESLint parser 警告为既有 tsconfig 包含问题（非本次引入）；sdk/index.ts 2 prettier 既有错误（与本次改动行无关）
- [x] **前端运行验证（v4.3.2 强制）**：`npm run dev` 在 `http://localhost:8081/` 启动成功；DebugPanel.vue 重新编译 0 错误；`tail /tmp/h5-dev.log` 无异常
- [x] **进化信号已沉淀**：EVOL-20260427-001（Vue SFC `<script>` 内 @changelog 不能用 markdown 表格 + 裸 `*/`）已写入 `corrections.md` + `index.json`

## 五、待 Phase 12 手动回归

按 `05_design_task-breakdown.md` T2，DebugPanel 17 项手动回归用例待用户在浏览器中执行：

- Sky 6 slider（time / brightness / exposure / contrast / saturation / atmosphere）
- Cloud 9 slider（density / coverage / speed / scale / fade / color / wind / height / layer）
- Ambient 2 项空操作（占位 OK，不抛错即通过）

预览 URL：<http://localhost:8081/>（已通过 preview_url 打开）
