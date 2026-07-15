import type { GLBViewer, GLBViewerOptions } from '../../sdk/glb-viewer';

export interface WechatGLBViewerTouchEvent {
  type: string;
  touches?: ArrayLike<{ clientX: number; clientY: number }>;
  changedTouches?: ArrayLike<{ clientX: number; clientY: number }>;
  targetTouches?: any;
  timeStamp?: number;
  target?: any;
}

export interface CreateWechatGLBViewerOptions extends Omit<GLBViewerOptions, 'platform' | 'canvas' | 'threeModule' | 'gltfLoaderCtor' | 'orbitControlsCtor' | 'fetchArrayBuffer'> {
  modelUrl: string;
  canvas: any;
  width: number;
  height: number;
  pixelRatio?: number;
  requestArrayBuffer?: (url: string) => Promise<ArrayBuffer>;
}

export interface WechatGLBViewerHandle {
  viewer: GLBViewer;
  platform: any;
  handleTouchEvent: (event: WechatGLBViewerTouchEvent) => void;
  dispose: () => void;
}
