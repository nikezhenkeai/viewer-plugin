/**
 * @changelog
 * | 版本   | 变更说明                                                                                  | 关联                                |
 * | v1.0.0 | 初始实现：vite + vue 基础配置（base 默认 /、host 0.0.0.0）                                  | REQ: map-editor-init                |
 * | v1.1.0 | 参照 splat-studio：base 改 './' 输出相对路径产物；新增 alias/worker.format/manualChunks 切分 | REQ: map-editor-build-relative-base |
 * /@changelog
 *
 * @author v_weiqinlin
 */
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  // 产物使用相对路径，便于本地直接打开 dist/index.html 或部署到任意子路径
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  plugins: [vue()],
  // Worker 默认 IIFE 格式不支持 top-level await；统一切到 ES module
  worker: {
    format: 'es'
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    target: 'esnext',
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (/[\\/]node_modules[\\/]three-mesh-bvh[\\/]/.test(id)) return 'three-mesh-bvh-vendor'
            if (/[\\/]node_modules[\\/]three[\\/]/.test(id)) return 'three-vendor'
            if (/[\\/]node_modules[\\/]@?vue[\\/]/.test(id)) return 'vue-vendor'
            if (/[\\/]node_modules[\\/]pinia[\\/]/.test(id)) return 'pinia-vendor'
            if (/[\\/]node_modules[\\/]lucide-vue-next[\\/]/.test(id)) return 'lucide-vendor'
          }
          return undefined
        }
      }
    }
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: true
  }
})
