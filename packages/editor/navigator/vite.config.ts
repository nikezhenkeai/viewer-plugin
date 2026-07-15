/**
 * @changelog
 * | 版本   | 变更说明                                                                                                | 关联                       |
 * | v2.0.0 | 简化为单一 build 产物，移除按 mode 分 outDir 的设计                                                    | REQ: navigator-single-build |
 * | v1.2.0 | build outDir 按 mode 区分（dist/dev、dist/prod）—— 避免 dev/prod 产物互相覆盖                           | REQ: feat-navigator |
 * | v1.1.0 | 配置加固：补 @ alias / emptyOutDir / Rollup external 兜底排除测试文件 / optimizeDeps 显式预构建        | REQ: feat-navigator |
 * | v1.0.0 | 初始实现：编辑器导航页 Vite 配置                                                                        | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import path from 'node:path';

// https://vite.dev/config/
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  plugins: [vue()],
  optimizeDeps: {
    include: ['vue', 'vue-router', 'pinia', 'lucide-vue-next']
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: true
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      external: [/__tests__\//, /\.(spec|test)\.[tj]sx?$/]
    }
  }
});




