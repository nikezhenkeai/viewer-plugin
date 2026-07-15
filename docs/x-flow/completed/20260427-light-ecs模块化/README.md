# Light ECS 模块化改造（含 sky/cloud/ambient/directional 子模块）

- **REQ ID**: `REQ-20260427-light-ecs-module`
- **优先级**: P0
- **Owner**: fancylin
- **创建时间**: 2026-04-27 10:57
- **当前阶段**: `01-init-setup`
- **取代**: `20260424-sky-ecs模块化`（已归档至 `completed/20260424-sky-ecs模块化-superseded-by-20260427-light-ecs`）

## 核心目标

将场景渲染中的 **光照体系**（含天空盒、云层、环境光、平行光）从 `scene-manager` 中拆出，按 **ECS 父子模块** 模式重组：

```
LightModule (主，持 lightGroup 共享 state)
├── SkyModule       — Sky shader + Sun
├── CloudModule     — 粒子云 + 动画 system
├── AmbientModule   — THREE.AmbientLight
└── DirectionalModule — Map<name, DirectionalLight> 多盏
```

## 关键决策

| 维度 | 方案 |
|------|------|
| 架构关系 | 父子型：Light 主模块持 `lightGroup`，4 子模块挂载 |
| 大模块注册 | viewer-sdk 调用方显式声明（DESIGN 定型） |
| 子模块注册 | Light 主模块在 register 内按 `lighting.{sky/cloud/ambient/directional}` 子字段存在性主动 register |
| 配置缺失 | 完全不注册（零开销） |
| directional 多光 | 单次 register，内部按数组创建并 diff |
| API 策略 | Breaking — 删除 scene-manager 30+ 方法 + 8+ 字段 |
| 交付 | P0，一轮全交付 |

## 产物索引

- `prd.md` — PRD（来自 `docs/prd/20260427-light-ecs-module.md` 副本）
- `state.json` — 工作流状态机
- `risks.json` — 风险登记
- `artifacts/` — 阶段产物（rfe/spec/impl/qa/...)
- `logs/` — 阶段日志

## 阶段流转

```
01-init-setup → 02-context-recon → 03-rfe-charter → 04-rfe-evaluate
→ 05-rfe-resolve → 06-design-spec → 07-design-architect → 08-design-validate
→ 09-design-handoff → 10-implement → 11-self-test → 12-acceptance-test
→ 13-acceptance-fix → 14-finalize → 15-archive
```
