/**
 * @changelog
 * | 版本   | 变更说明                                                                  | 关联                  |
 * | v1.0.0 | 初始实现：meta-editor Vite 配置                                           | REQ: feat-meta-editor |
 * | v1.1.0 | 对齐 h5 包配置：optimizeDeps.exclude 排除含 top-level await 的 spark/web-sdk；worker.format=es；build.target=esnext；COOP/COEP header 开启 SharedArrayBuffer | REQ: feat-meta-editor |
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * ## 关键配置说明
 *
 * 1. **optimizeDeps.exclude**：spark / web-sdk / gaussian-splats-3d 这些大型渲染 SDK
 *    内部用了 top-level await（如 `await import('node:worker_threads')`）和 SIMD/SharedArrayBuffer，
 *    esbuild 的 deps 预构建会因 ES2020 target 不支持 top-level await 而报错。
 *    排出预构建后 Vite 走原生 ESM 加载，浏览器自行处理。
 *
 * 2. **worker.format='es'**：GraciaWebCore 内含的 worker 也用了 await，
 *    默认 IIFE 格式不允许，必须用 ES module worker。
 *
 * 3. **COOP/COEP header**：sparkjsdev/spark2.0 和 gaussian-splats-3d 在跨 worker
 *    传递点云数据时需要 SharedArrayBuffer，必须开启这两个头。
 *
 * 4. **build.target='esnext'**：让 esbuild 不要降级 top-level await 等新特性。
 */
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    vue(),
    {
      // 开启 SharedArrayBuffer 需要的跨源隔离头
      name: 'configure-response-headers',
      configureServer: (server) => {
        server.middlewares.use((_req, res, next) => {
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          next();
        });
      },
    },
  ],
  optimizeDeps: {
    // 排除大型 / 含 top-level await 的库，让它们按需加载（绕开 esbuild 预构建）
    exclude: [
      '@tencent/spark',
      '@tencent/spark2.0',
      '@sparkjsdev/spark',
      '@sparkjsdev/spark2.0',
      '@mkkellogg/gaussian-splats-3d',
      'gsplat',
      '@tencent/web-sdk',
    ],
  },
  // GraciaWebCore.js 内的 worker 含 await，必须用 ES module worker（默认 IIFE 不允许）
  worker: {
    format: 'es',
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    allowedHosts: true,
  },
  build: {
    target: 'esnext',
    sourcemap: true,
    outDir: 'dist',
    chunkSizeWarningLimit: 1000,
  },
});
