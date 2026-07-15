// @ts-nocheck
import { createWXRequestArrayBuffer } from './fetch-array-buffer';
import { createWechatTouchHandler } from './touch-controller';
import type { CreateWechatGLBViewerOptions, WechatGLBViewerHandle } from './types';
import { GLBViewer, GLTFLoader, OrbitControls, PLATFORM, THREE, WechatPlatform } from '../adapters/wechat-deps';

export function createWechatGLBViewer(options: CreateWechatGLBViewerOptions): WechatGLBViewerHandle {
  const {
    modelUrl,
    canvas,
    width,
    height,
    pixelRatio = 2,
    requestArrayBuffer = createWXRequestArrayBuffer(),
    ...viewerOptions
  } = options;

  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;

  const platform = new WechatPlatform(canvas);
  PLATFORM.set(platform);

  const viewer = new GLBViewer(
    modelUrl,
    { clientWidth: width, clientHeight: height } as any,
    {
      ...viewerOptions,
      platform,
      canvas,
      threeModule: THREE,
      gltfLoaderCtor: GLTFLoader,
      orbitControlsCtor: OrbitControls,
      maxPixelRatio: pixelRatio,
      fetchArrayBuffer: requestArrayBuffer,
    },
  );

  console.log('[viewer-sdk/mp] create viewer:', { modelUrl, width, height, pixelRatio });
  viewer.init();


  return {
    viewer,
    platform,
    handleTouchEvent: createWechatTouchHandler(platform, viewer),
    dispose: () => {
      viewer.dispose();
      platform.dispose?.();
    },
  };
}
