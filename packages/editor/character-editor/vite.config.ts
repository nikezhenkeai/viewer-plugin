/**
 * @changelog
 * - v1.0.0 初始实现：character-editor Vite 配置
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [vue()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true
  },
  optimizeDeps: {
    include: ['@gltf-transform/core', '@gltf-transform/extensions', '@gltf-transform/functions'],
    exclude: ['draco3dgltf']
  },

  build: {
    target: 'es2022',
    sourcemap: true,
    outDir: 'dist'
  }
});

