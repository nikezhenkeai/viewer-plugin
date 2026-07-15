/**
 * @changelog
 * - v1.0.0 初始实现：character-editor 环境类型
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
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
