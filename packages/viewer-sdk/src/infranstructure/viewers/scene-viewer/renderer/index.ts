/**
 * @changelog
 * | 版本   | 变更说明                                                                      | 关联                                                    |
 * | v1.0.0 | 初始实现：RendererModule 导出桶                                                | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3    |
 * | v2.0.0 | ECS 原语规范适配：新增 RendererModuleDef + PascalCase System 导出               | REQ: 20260422-ECS原语定义规范                          |
 * | v2.1.0 | 删除 RendererModuleDef；RendererModule 保留为 class implements IEngineModule<State>（CORR-002 恢复 class 写法） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-001/002 |
 * | v3.0.0 | 新增导出 rendererModule 单例（ADR-001）                                         | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md ADR-001 |
 * | v4.0.0 | 收敛桶导出：仅暴露跨模块所需的 rendererModule 单例 + RendererModuleState 类型；ModuleClass / Components / Systems / Types 一律由消费方相对路径直引（外部 ts 全无消费） | YAGNI / 内聚 |
 * /@changelog
 *
 * @author fancylin
 */

// 跨模块所需：模块单例 + state 类型（其他 ECS 模块用 getModule<RendererModuleState>(ctx, rendererModule)）
export { rendererModule } from './renderer-module';
export type { RendererModuleState } from './renderer-module';

// 后处理（pmndrs/postprocessing）：可选模块单例 + state 类型 + 归一化配置类型
export { postProcessingModule } from './post-processing/post-processing-module';
export type { PostProcessingModuleState } from './post-processing/post-processing-module';
export type { ResolvedPostProcessingConfig } from './post-processing/effects';
