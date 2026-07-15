// @ts-nocheck
import { createWechatGLBViewer } from './core/create-wechat-glb-viewer';
import type { CreateWechatGLBViewerOptions, WechatGLBViewerHandle } from './core/types';

export interface MpGLBViewerComponentData {
  loading: boolean;
  error: boolean;
  errorMessage: string;
  canvasWidth: number;
  canvasHeight: number;
}

export interface MpGLBViewerComponentProperties {
  modelUrl: string;
  width?: number | string;
  height?: number | string;
  pixelRatio?: number;
  type?: 'webgl' | 'webgl2';
  enableZoom?: boolean;
  autoRotate?: boolean;
  autoRotateSpeed?: number;
  shadows?: boolean;
  groundOpacity?: number;
}

export type MpGLBViewerInitOptions = Omit<CreateWechatGLBViewerOptions, 'modelUrl' | 'canvas' | 'width' | 'height' | 'pixelRatio'>;

function parseSize(value: number | string | undefined, fallback: number) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function getPixelRatio(explicitRatio?: number) {
  if (typeof explicitRatio === 'number' && explicitRatio > 0) return explicitRatio;
  if (typeof uni !== 'undefined') {
    const sysInfo = (uni as any).getWindowInfo ? (uni as any).getWindowInfo() : uni.getSystemInfoSync?.();
    return sysInfo?.pixelRatio || 2;
  }
  return 2;
}

function setError(instance: WechatMiniprogram.Component.TrivialInstance, message: string) {
  instance.setData({
    loading: false,
    error: true,
    errorMessage: message || '模型加载失败',
  });
  instance.triggerEvent('error', { message });
}

function disposeHandle(instance: WechatMiniprogram.Component.TrivialInstance & { _viewerHandle?: WechatGLBViewerHandle | null }) {
  try {
    instance._viewerHandle?.dispose();
  } catch (error) {
    console.warn('[viewer-sdk/mp] dispose viewer error:', error);
  }
  instance._viewerHandle = null;
}

function createInitOptions(instance: WechatMiniprogram.Component.TrivialInstance) {
  const props = instance.properties as MpGLBViewerComponentProperties;
  const options: MpGLBViewerInitOptions = {
    enableZoom: props.enableZoom,
    autoRotate: props.autoRotate,
    autoRotateSpeed: props.autoRotateSpeed,
    shadows: props.shadows,
    groundOpacity: props.groundOpacity,
  };
  return options;
}

export function createWechatGLBViewerComponent() {
  return Component({
    properties: {
      modelUrl: { type: String, value: '' },
      width: { type: null, value: '100%' },
      height: { type: null, value: 520 },
      pixelRatio: { type: Number, value: 0 },
      type: { type: String, value: 'webgl2' },
      enableZoom: { type: Boolean, value: true },
      autoRotate: { type: Boolean, value: true },
      autoRotateSpeed: { type: Number, value: 0.3 },
      shadows: { type: Boolean, value: true },
      groundOpacity: { type: Number, value: 0.45 },
    },
    data: {
      loading: true,
      error: false,
      errorMessage: '',
      canvasWidth: 300,
      canvasHeight: 520,
    } as MpGLBViewerComponentData,
    lifetimes: {
      attached() {
        this._viewerHandle = null;
      },
      ready() {
        this.initViewer();
      },
      detached() {
        disposeHandle(this as any);
      },
    },
    observers: {
      modelUrl(val: string) {
        if (!val) return;
        const instance = this as WechatMiniprogram.Component.TrivialInstance & { isReady?: boolean };
        if (instance.isReady) {
          // ready 已触发，直接重载
          instance.reload();
        }
        // 若 ready 未触发，ready() 里 initViewer 会读到最新的 modelUrl
      },
    },
    methods: {
      initViewer() {
        const instance = this as WechatMiniprogram.Component.TrivialInstance & {
          _viewerHandle?: WechatGLBViewerHandle | null;
          isReady?: boolean;
        };
        instance.isReady = true;

        const props = instance.properties as MpGLBViewerComponentProperties;
        console.log('[viewer-sdk/mp] initViewer properties:', JSON.stringify(props));
        if (!props.modelUrl) {
          // modelUrl 可能还未通过 setData 传入（onLoad 异步），等 observer 触发 reload
          console.log('[viewer-sdk/mp] modelUrl not ready, waiting for observer...');
          return;
        }

        disposeHandle(instance);
        instance.setData({ loading: true, error: false, errorMessage: '' });

        const query = instance.createSelectorQuery();
        query.select('.viewer-sdk-mp-canvas').fields({ node: true, size: true }).exec((res: any[]) => {
          const node = res?.[0]?.node;
          const measuredWidth = res?.[0]?.width || 0;
          const measuredHeight = res?.[0]?.height || 0;

          console.log('[viewer-sdk/mp] canvas query result:', {
            hasNode: !!node,
            measuredWidth,
            measuredHeight,
            modelUrl: props.modelUrl,
          });

          if (!node) {
            setError(instance, '未获取到 canvas 节点');
            return;
          }

          const width = parseSize(props.width, measuredWidth || 300);
          const height = parseSize(props.height, measuredHeight || 520);
          const pixelRatio = getPixelRatio(props.pixelRatio);

          instance.setData({ canvasWidth: width, canvasHeight: height }, () => {
            const retryQuery = instance.createSelectorQuery();
            retryQuery.select('.viewer-sdk-mp-canvas').fields({ node: true, size: true }).exec((retryRes: any[]) => {
              const actualNode = retryRes?.[0]?.node || node;

              console.log('[viewer-sdk/mp] canvas retry result:', {
                hasNode: !!actualNode,
                width,
                height,
                pixelRatio,
              });

              if (!actualNode) {
                setError(instance, '未获取到 canvas 节点');
                return;
              }

              try {
                instance._viewerHandle = createWechatGLBViewer({
                  modelUrl: props.modelUrl,
                  canvas: actualNode,
                  width,
                  height,
                  pixelRatio,
                  ...createInitOptions(instance),
                  onLoad: () => {
                    console.log('[viewer-sdk/mp] model loaded');
                    instance.setData({ loading: false, error: false, errorMessage: '' });
                    instance.triggerEvent('load');
                  },
                  onError: (error: Error) => {
                    console.error('[viewer-sdk/mp] load error:', error?.message || String(error));
                    setError(instance, error?.message || '模型加载失败');
                  },
                });
              } catch (error) {
                console.error('[viewer-sdk/mp] init error:', error instanceof Error ? error.message : String(error));
                setError(instance, error instanceof Error ? error.message : '模型初始化失败');
              }
            });
          });
        });

      },
      reload() {
        this.initViewer();
      },
      onTouch(event: WechatMiniprogram.TouchEvent) {
        (this as any)._viewerHandle?.handleTouchEvent(event as any);
      },
    },
  });
}
