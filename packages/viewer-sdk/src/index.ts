import { runJsInSandbox } from './sandbox';
import { getPlatformAdapter } from './platform-adapter';
import { GLBViewer } from './sdk/glb-viewer';
import { thirdPartyController } from './thirdparty/thirdparty-controller';

// 导出 ViewerPlugin 及其相关类型
// 注意：ViewerSDK 仍从 ./sdk 导出（H5 场景需要），但 sdk/index.ts 里的 scene-viewer import
// 会被 rollupOptions.external 排除，不影响小程序编译
export { ViewerSDK } from './sdk';

// 导出 GLBViewer（独立 GLB 模型查看器）
// 直接从 glb-viewer.ts 导出，不经过 sdk/index.ts
export { GLBViewer } from './sdk/glb-viewer';
export type { GLBViewerOptions, AnimationItem } from './sdk/glb-viewer';

// 导出平台适配器
export { getPlatformAdapter } from './platform-adapter';

// scene-viewer / managers / types / utils 的静态 export * 已移除
// 静态 export * 会让 vite 解析整个模块树（含 .wasm 本地资源），小程序编译报 ENOENT
// H5 如需使用，直接子路径导入：
//   import { ... } from '@tencent/viewer-sdk/src/infranstructure/viewers/scene-viewer'

export * from './infranstructure/viewers/scene-viewer';

// 导出 managers 模块
export * from './infranstructure/managers';

// 导出 types
export * from './types';

// 导出 utils
export * from './utils';

// 导出第三方控制器单例（供外部订阅 onDialogAction 等）
export { thirdPartyController };

// 导出第三方 API 基类（第三方脚本应继承此类）
export { BaseThirdPartyApi } from './thirdparty/base-thirdparty-api';
export type { ZoneConfig } from './thirdparty/base-thirdparty-api';
const GSViewerSDK = {
  runJsInSandbox,
  getPlatformAdapter,
  GLBViewer,
};

export default GSViewerSDK;
