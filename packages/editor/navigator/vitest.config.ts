/**
 * @changelog
 * | 版本   | 变更说明                                                              | 关联                |
 * | v1.1.0 | 显式声明 test.include / exclude，与 tsconfig.test.json 边界对齐       | REQ: feat-navigator |
 * | v1.0.0 | 初始实现：编辑器导航页测试配置                                        | REQ: feat-navigator |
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
    include: ['src/**/__tests__/**/*.{spec,test}.{ts,tsx}', 'src/**/*.{spec,test}.{ts,tsx}'],
    exclude: ['node_modules/**', 'dist/**']
  }
});

