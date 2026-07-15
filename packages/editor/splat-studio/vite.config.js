/**
 * @changelog
 * | 版本   | 变更说明                                                                                       | 关联                                |
 * | v1.0.0 | 初始实现：从 h5/vite.config.js 裁剪 — 保留 base/alias/COOP-COEP/worker.format/api_wuji proxy   | REQ: splat-studio-extract-to-editor |
 * /@changelog
 *
 * @author v_djlzhou
 */
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'path';

// https://vite.dev/config/
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  assetsInclude: ['**/*.glb', '**/*.fbx', '**/*.png'],
  optimizeDeps: {
    // 排除大型库，让它们按需加载
    exclude: [
      '@tencent/spark',
      '@sparkjsdev/spark2.0',
      '@mkkellogg/gaussian-splats-3d',
      'gsplat',
      '@tencent/web-sdk',
    ],
    // 包含需要预构建的库
    include: ['three', 'vue', 'pinia'],
  },
  plugins: [
    vue(),
    {
      name: 'configure-response-headers',
      configureServer: (server) => {
        // 跨域隔离头：splat-studio 用到 Worker / WASM / SharedArrayBuffer 相关能力
        server.middlewares.use((_req, res, next) => {
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          next();
        });
      },
    },
  ],
  // Worker 默认以 IIFE 格式打包，但部分 worker 内部包含 await，需要使用 ES module 格式
  worker: {
    format: 'es',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    target: 'esnext',
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        chunkFileNames(chunkInfo) {
          const ids = [chunkInfo.facadeModuleId, ...(chunkInfo.moduleIds || [])].filter(Boolean);
          const rules = [
            { test: /[\\/]node_modules[\\/]playcanvas[\\/]/, name: 'playcanvas-vendor' },
            { test: /[\\/]node_modules[\\/]@tencent[\\/]web-sdk[\\/].*GraciaWebCore/, name: 'web-sdk-wasm-vendor' },
            { test: /[\\/]node_modules[\\/]@tencent[\\/]web-sdk[\\/].*GraciaAIO/, name: 'web-sdk-aio-vendor' },
            { test: /[\\/]node_modules[\\/]@tencent[\\/]web-sdk[\\/]/, name: 'web-sdk-vendor' },
          ];
          for (const { test, name } of rules) {
            if (ids.some((id) => test.test(id))) {
              return `assets/${name}-[hash].js`;
            }
          }
          return 'assets/[name]-[hash].js';
        },
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@mkkellogg/gaussian-splats-3d')) return '@mkkellogg/gaussian-splats-3d-vendor';
            if (id.includes('@sparkjsdev/spark2.0')) return '@sparkjsdev/spark2.0-vendor';
            if (id.includes('@sparkjsdev/spark')) return '@sparkjsdev/spark-vendor';
            if (id.includes('@tencent/spark')) return '@tencent/spark-vendor';
            if (id.includes('@tencent/spark2.0')) return '@tencent/spark2.0-vendor';
            if (id.includes('@dimforge/rapier')) return 'rapier-vendor';
            if (/[\\/]node_modules[\\/]three[\\/]/.test(id)) return 'three-vendor';
            if (/[\\/]node_modules[\\/]@?vue[\\/]/.test(id)) return 'vue-vendor';
            if (/[\\/]node_modules[\\/]lil-gui[\\/]/.test(id)) return 'lil-gui-vendor';
            if (/[\\/]node_modules[\\/]stats\.js[\\/]/.test(id)) return 'stats-vendor';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    open: true,
    force: true,
    host: '0.0.0.0',
    port: 8081,
    proxy: {
      // 无极 API 代理（与 h5 一致：rewrite 必须补 /x/api，否则 HierarchyPanel 取不到数据）
      '/api_wuji': {
        target: 'https://api.wuji.qq.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api_wuji/, '/x/api'),
      },
    },
  },
});
