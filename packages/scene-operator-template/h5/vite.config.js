import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'path';
import { vitePrerenderPlugin } from 'vite-prerender-plugin';
// import basicSsl from '@vitejs/plugin-basic-ssl';

// https://vite.dev/config/
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    }
  },
  assetsInclude: ['**/*.glb', '**/*.fbx', '**/*.png'],
  optimizeDeps: {
    // 排除大型库，让它们按需加载
    exclude: [
      '@tencent/spark',
      '@tencent/spark2.0',
      '@sparkjsdev/spark2.0',
      '@mkkellogg/gaussian-splats-3d',
      'gsplat',
      '@tencent/web-sdk',
    ],
    // 包含需要预构建的库
    include: [
      'three',
      'playcanvas',
      'vue',
      'react',
      'react/jsx-runtime',
      'react-dom',
      // 'gl-matrix'
    ],
  },
  plugins: [
    vue(),
    // basicSsl(),
    {
      name: 'configure-response-headers',
      configureServer: (server) => {
        server.middlewares.use((_req, res, next) => {
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          // 允许被跨域父页面（如 museum localhost:8080）通过 iframe 嵌入。
          // 父页面设置了 COEP: require-corp 时，要求 iframe 文档必须带此头，否则被阻止加载。
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
          next();
        });
      },
    },
    // 预渲染插件 - 构建时生成静态 HTML（SEO 友好）
    vitePrerenderPlugin({
      renderTarget: '#prerender',
      prerenderScript: path.resolve(__dirname, 'src/entry-prerender.ts'),
      additionalPrerenderRoutes: ['/', '/viewer2', '/debug-viewer', '/creative'],
    }),
    // 构建时把 VITE_SITE_URL 注入到 HTML 的 %SITE_URL% 占位符
    // 未设置时替换为空字符串，运行时会 fallback 到 window.location.origin
    {
      name: 'inject-site-url',
      transformIndexHtml(html) {
        return html.replace(/%SITE_URL%/g, process.env.VITE_SITE_URL || '');
      },
    },
  ],
  // Worker 默认以 IIFE 格式打包，但 GraciaWebCore.js 中的 worker 包含 await，
  // 需要使用 ES module 格式
  worker: {
    format: 'es',
  },
  build: {
    outDir: path.resolve(__dirname, '../dist/h5'),
    emptyOutDir: true,
    sourcemap: true, // 开启 source map
    // 优化构建性能
    target: 'esnext',
    chunkSizeWarningLimit: 1000, // 提高警告阈值到 1000kb
    rollupOptions: {
      // input: {
      //   home: resolve(__dirname, 'home.html'),
      //   viewer: resolve(__dirname, 'index.html'),
      // },
      output: {
        // 给异步 chunk 起一个有语义的名字。
        // 默认情况下 Rollup 会用源文件名（比如 playcanvas 的入口是 build/playcanvas.mjs/index.js
        // → 切出来的 chunk 就叫 index-xxxx.js，看起来像入口，容易误会）。
        // 这里按 facadeModuleId / moduleIds 里包含的包名给 chunk 重命名。
        chunkFileNames(chunkInfo) {
          // Draco 解码器相关 chunk 必须保留原始文件名（不加 hash）。
          // 因为 three.js 的 DRACOLoader 内部通过 `decoderPath + 'draco_wasm_wrapper.js'`
          // 字符串拼接的方式加载 wasm wrapper / decoder，路径里硬编码了原始文件名。
          // 一旦被 Vite 加 hash，运行时拼接出的 URL 就找不到文件（404）。
          // 参考：node_modules/three/examples/jsm/loaders/DRACOLoader.js
          if (/^draco_(decoder|wasm_wrapper|encoder)$/.test(chunkInfo.name || '')) {
            return 'assets/[name].js';
          }
          // 收集这个 chunk 涉及到的所有模块路径
          const ids = [
            chunkInfo.facadeModuleId,
            ...(chunkInfo.moduleIds || []),
          ].filter(Boolean);
          // 命中其中任意一个模块路径，就用对应的别名
          // 顺序很重要：更具体的规则放前面
          // 注意：@tencent/web-sdk 包内有两个独立入口需要区分：
          //   - dist/GraciaWebCore.js → wasm 子入口（@tencent/web-sdk/wasm）
          //   - dist/GraciaAIO.js     → 主入口（@tencent/web-sdk）
          // 用文件名精确区分，避免都被归到同一个 web-sdk-vendor 名字下混淆
          const rules = [
            { test: /[\\/]node_modules[\\/]playcanvas[\\/]/, name: 'playcanvas-vendor' },
            { test: /[\\/]node_modules[\\/]@tencent[\\/]web-sdk[\\/].*GraciaWebCore/, name: 'web-sdk-wasm-vendor' },
            { test: /[\\/]node_modules[\\/]@tencent[\\/]web-sdk[\\/].*GraciaAIO/, name: 'web-sdk-aio-vendor' },
            // 兜底：web-sdk 其他文件（理论上不会有，留作保险）
            { test: /[\\/]node_modules[\\/]@tencent[\\/]web-sdk[\\/]/, name: 'web-sdk-vendor' },
          ];
          for (const { test, name } of rules) {
            if (ids.some((id) => test.test(id))) {
              return `assets/${name}-[hash].js`;
            }
          }
          // 其他保持默认命名
          return 'assets/[name]-[hash].js';
        },
        // 同理处理静态资源（draco_decoder.wasm 等），保留原始文件名不加 hash
        assetFileNames(assetInfo) {
          const name = assetInfo.name || '';
          if (/^draco_(decoder|wasm_wrapper|encoder)\.(wasm|js)$/.test(name)) {
            return 'assets/[name][extname]';
          }
          return 'assets/[name]-[hash][extname]';
        },
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // 高斯点云相关库 - 按需加载
            if (id.includes('@mkkellogg/gaussian-splats-3d')) return '@mkkellogg/gaussian-splats-3d-vendor';
            if (id.includes('@sparkjsdev/spark2.0')) return '@sparkjsdev/spark2.0-vendor';
            if (id.includes('@sparkjsdev/spark')) return '@sparkjsdev/spark-vendor';
            if (id.includes('@tencent/spark')) return '@tencent/spark-vendor';
            if (id.includes('@tencent/spark2.0')) return '@tencent/spark2.0-vendor';

            // 物理引擎
            if (id.includes('@dimforge/rapier')) return 'rapier-vendor';

            // Three.js 核心库（限定 node_modules/three/ 严格匹配，避免误命中
            // 像 playcanvas/scene/threed-helper.js 这种带 three 子串的路径）
            if (/[\\/]node_modules[\\/]three[\\/]/.test(id)) return 'three-vendor';

            // Vue 相关（限定包名严格匹配，避免命中 vue-* 第三方库或源码里带 vue 字样的文件）
            if (/[\\/]node_modules[\\/]@?vue[\\/]/.test(id)) return 'vue-vendor';

            // 工具库
            if (/[\\/]node_modules[\\/]lil-gui[\\/]/.test(id)) return 'lil-gui-vendor';
            // 严格匹配 node_modules/stats.js/ 包，否则会把 playcanvas 的
            // extras/mini-stats/mini-stats.js 等带 "stats.js" 子串的文件误归类，
            // 导致一部分 playcanvas 代码被切成单独的 stats-vendor chunk
            if (/[\\/]node_modules[\\/]stats\.js[\\/]/.test(id)) return 'stats-vendor';
          }
        },
      },
    },
  },
  // build: {
  //   outDir: "dist",
  //   sourcemap: true,
  //   // 监听模式构建
  //   watch: process.env.NODE_ENV === "development" ? {} : null,
  // },
  // // 如果需要在开发时强制写入文件，可以使用以下配置
  server: {
    open: true,
    // 强制优化依赖预构建
    force: true,
    host: '0.0.0.0',
    port: 8081,
    allowedHosts: ['vincentzsun-any1.devcloud.woa.com', 'd3-world.woa.com'],
    proxy: {
      // 配置 Gracia 4DGS 相关代理（web-sdk 部署在 vincentzsun-any1.devcloud.woa.com）
      '/api/streaming': {
        target: 'https://vincentzsun-any1.devcloud.woa.com',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => '/api' + path,
      },
      '/api/streaming-storage': {
        target: 'https://vincentzsun-any1.devcloud.woa.com',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => '' + path,
      },
      '/data': {
        target: 'https://vincentzsun-any1.devcloud.woa.com',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => '/api' + path,
      },
      // 配置 Gracia demo 接口代理
      '/api/demo': {
        target: 'https://vincentzsun-any1.devcloud.woa.com',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => '/api' + path,
      },
      // 配置 Gracia scene assets 代理（用于音频等资源）
      '/api/scene-assets': {
        target: 'https://scene.gracia.ai',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/scene-assets/, '/assets'),
        headers: {
          'Origin': 'https://scene.gracia.ai',
          'Referer': 'https://scene.gracia.ai/',
        },
      },
      // 配置无极 API 代理
      '/api_wuji': {
        target: 'https://api.wuji.qq.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api_wuji/, '/x/api'),
      },
    }
  },
});
