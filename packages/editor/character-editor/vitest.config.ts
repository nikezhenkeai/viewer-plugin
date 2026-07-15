/**
 * @changelog
 * - v1.0.0 初始实现：character-editor 测试配置
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    globals: true,
    css: true,
    coverage: {
      include: ['src/**', 'tests/**']
    }
  }
});
