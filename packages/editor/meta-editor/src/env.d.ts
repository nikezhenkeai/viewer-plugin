/**
 * @changelog
 * | 版本   | 变更说明                       | 关联                  |
 * | v1.0.0 | 初始实现：meta-editor 环境类型 | REQ: feat-meta-editor |
 * /@changelog
 *
 * @author v_weiqinlin
 */
/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<Record<string, never>, Record<string, never>, unknown>;
  export default component;
}
