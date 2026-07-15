const path = require('path');
const webpack = require('webpack');

// Spark 包也作为外部依赖，让下游打包工具（如 Vite）自行处理 code-splitting
// 这样 dist/esm/index.js 中会保留 import('@sparkjsdev/spark') 原始模块标识符

// 不需要 splitChunks 配置，因为所有第三方依赖都是 external
// 内部模块的动态 import() 也通过 module.parser 设置为 eager 模式，避免产生额外 chunk

// 基础配置
const baseConfig = {
  mode: 'production',
  devtool: 'source-map',
  entry: {
    index: './src/index.ts',
  },

  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: {
          loader: 'ts-loader',
          options: {
            transpileOnly: true,
            compilerOptions: {
              noUnusedLocals: false,
              noUnusedParameters: false,
            },
          },
        },
        exclude: /node_modules/,
      },
    ],
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  performance: {
    maxEntrypointSize: 10 * 1024 * 1024,
    maxAssetSize: 5 * 1024 * 1024,
    hints: 'warning',
    assetFilter: (assetFilename) => !assetFilename.endsWith('.map'),
  },
};

// 外部依赖配置（包括 spark，全部作为外部依赖）
const externalsConfig = [
  ({ request }, callback) => {
    if (request && /^[a-z@]/.test(request) && !request.startsWith('.') && !request.startsWith('/')) {
      const externalPackages = [
        'three',
        '@mkkellogg/gaussian-splats-3d',
        '@dimforge/rapier3d-compat',
        '@tencent/spark',
        '@tencent/spark2.0',
        '@sparkjsdev/spark',
        '@tencent/web-sdk',
        'playcanvas',
        'lil-gui',
        'stats.js',
        'vconsole',
      ];

      if (externalPackages.some(pkg => request === pkg || request.startsWith(pkg + '/'))) {
        return callback(null, request);
      }
    }
    callback();
  },
];

// ESM 格式配置
const esmConfig = {
  ...baseConfig,
  name: 'esm',
  output: {
    filename: '[name].js',
    chunkFilename: '[name].js',
    path: path.resolve(__dirname, 'dist/esm'),
    library: { type: 'module' },
    clean: true,
  },
  experiments: {
    outputModule: true,
  },
  // 使用 module-import 类型：静态 import 保持为 import，动态 import() 保持为 import()
  // 这样 Spark 等按需加载的外部依赖不会被提升为同步加载
  externalsType: 'module-import',
  // 所有第三方依赖（含 Spark）均作为外部依赖，由下游处理
  externals: externalsConfig,
  optimization: {
    minimize: true,
    runtimeChunk: false,
    splitChunks: false,
  },
  // 让内部模块的动态 import() 以 eager 模式加载（不产生额外 chunk）
  // 注意：需要配合源码中将外部大型包改为动态 import()，否则会被提升为静态依赖
  module: {
    ...baseConfig.module,
    parser: {
      javascript: {
        dynamicImportMode: 'eager',
      },
    },
  },
};

// CJS 格式配置
const cjsConfig = {
  ...baseConfig,
  name: 'cjs',
  output: {
    filename: '[name].js',
    chunkFilename: '[name].js',
    path: path.resolve(__dirname, 'dist/cjs'),
    library: { type: 'commonjs2' },
    clean: true,
  },
  // 所有第三方依赖（含 Spark）均作为外部依赖，由下游处理
  externals: externalsConfig,
  optimization: {
    minimize: true,
    runtimeChunk: false,
    splitChunks: false,
  },
  module: {
    ...baseConfig.module,
    parser: {
      javascript: {
        dynamicImportMode: 'eager',
      },
    },
  },
};

// 微信小程序组件 bundle 配置
// 入口是 src/mp/component-bundle-entry.ts，把所有依赖打进去，输出到 miniprogram_dist/index.js
// 微信小程序原生 API（wx、WechatMiniprogram 等）不需要 external，它们是运行时全局变量
const mpBundleConfig = {
  ...baseConfig,
  name: 'mp',
  entry: {
    index: ['./src/mp/component-bundle-entry.ts'],
  },
  output: {
    filename: '[name].js',
    path: path.resolve(__dirname, 'miniprogram_dist'),
    library: { type: 'commonjs2' },
    clean: false, // 不清空，保留 .wxml/.wxss/.json
  },
  resolve: {
    ...baseConfig.resolve,
    alias: {
      ...baseConfig.resolve.alias,
      // 把 three 及其子路径全部替换为 platformize 版，避免标准 three 里的 AbortController 在微信小程序报错
      // 用 require.resolve 动态定位，兼容 monorepo hoist（包可能在根 node_modules 而非本包 node_modules）
      'three/examples/jsm': path.resolve(path.dirname(require.resolve('@tencent/three-platformize-adapt/package.json')), 'examples/jsm'),
      'three': require.resolve('@tencent/three-platformize-adapt/build/three.js'),
    },
  },
  // 全部打进 bundle，不外部化任何依赖
  externals: {},
  plugins: [
    // three.js r182+ 用了 AbortController，微信小程序不支持，在产物最前面注入 polyfill
    new webpack.BannerPlugin({
      banner: `if(typeof globalThis!=="undefined"&&!globalThis.AbortController){globalThis.AbortController=function(){this.signal={aborted:false,onabort:null};this.abort=function(){this.signal.aborted=true;if(this.signal.onabort)this.signal.onabort();};};}`,
      raw: true,
    }),
  ],
  optimization: {
    minimize: true,
    runtimeChunk: false,
    splitChunks: false,
  },
  module: {
    ...baseConfig.module,
    parser: {
      javascript: {
        dynamicImportMode: 'eager',
      },
    },
  },
};

module.exports = [esmConfig, cjsConfig, mpBundleConfig];
