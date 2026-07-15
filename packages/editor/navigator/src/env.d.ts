/**
 * @changelog
 * | 版本   | 变更说明                                                      | 关联                        |
 * | v3.0.0 | 移除 VITE_* URL 声明，URL 改为运行时推导                      | REQ: navigator-single-build |
 * | v2.0.0 | 接入 VITE_* 环境变量声明（splat-studio URL 区分 dev/prod）   | REQ: splat-studio-extract-to-editor |
 * | v1.0.0 | 初始实现：编辑器导航页环境类型                                | REQ: feat-navigator                 |
 * /@changelog
 *
 * @author DannyCheung
 */
/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>;
  export default component;
}
