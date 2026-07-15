/**
 * @tencent/web-sdk 类型声明
 * 4DGS 人物模型播放 SDK
 */

// PlayCanvas 模块声明
declare module 'playcanvas' {
  // 基础类型
  export class Application {
    constructor(canvas: HTMLCanvasElement, options?: any);
    setCanvasFillMode(mode: number): void;
    setCanvasResolution(mode: number): void;
    resizeCanvas(): void;
    start(): void;
    destroy(): void;
    on(event: string, callback: (...args: any[]) => void): void;
    off(event: string, callback: (...args: any[]) => void): void;
    graphicsDevice: any;
    scene: any;
    root: Entity;
    assets: any;
  }

  export class Entity {
    constructor(name?: string);
    addComponent(type: string, data?: any): any;
    addChild(entity: Entity): void;
    setLocalPosition(x: number | Vec3, y?: number, z?: number): void;
    setLocalEulerAngles(x: number, y: number, z: number): void;
    setLocalRotation(rotation: Quat): void;
    setLocalScale(x: number | Vec3, y?: number, z?: number): void;
    lookAt(target: Vec3): void;
    script: any;
    render: any;
    name: string;
  }

  export class Vec2 {
    constructor(x?: number, y?: number);
    x: number;
    y: number;
  }

  export class Vec3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
  }

  export class Quat {
    constructor(x?: number, y?: number, z?: number, w?: number);
    x: number;
    y: number;
    z: number;
    w: number;
    setFromEulerAngles(x: number, y: number, z: number): Quat;
    copy(other: Quat): Quat;
    mul(other: Quat): Quat;
  }

  export class Color {
    constructor(r?: number, g?: number, b?: number, a?: number);
    r: number;
    g: number;
    b: number;
    a: number;
  }

  export class Asset {
    constructor(name: string, type: string, file: any, data?: any);
    on(event: string, callback: (...args: any[]) => void): void;
    resource: any;
  }

  export class MeshInstance {
    constructor(mesh: any, material: any);
    material: any;
  }

  export class StandardMaterial {
    diffuse: Color;
    gloss: number;
    metalness: number;
    useMetalness: boolean;
    update(): void;
  }

  // 常量
  export const FILLMODE_FILL_WINDOW: number;
  export const RESOLUTION_AUTO: number;
  export const TONEMAP_ACES: number;
  export const GAMMA_SRGB: number;
  export const SHADOW_PCF5_16F: number;
  export const SKYTYPE_DOME: number;
  export const SKYTYPE_INFINITE: number;

  // 辅助函数
  export function createCylinder(device: any, opts?: any): any;

  // EnvLighting 辅助类
  export namespace EnvLighting {
    function generateSkyboxCubemap(texture: any): any;
    function generateLightingSource(texture: any): any;
    function generateAtlas(lighting: any): any;
  }
}

declare module 'playcanvas/scripts/esm/camera-controls.mjs' {
  export class CameraControls {
    focusPoint: any;
    zoomRange: any;
    pitchRange: any;
    reset(focusPoint: any, position: any): void;
  }
}

declare module 'playcanvas/scripts/esm/shadow-catcher.mjs' {
  export class ShadowCatcher {}
}

declare module '@tencent/web-sdk1' {
  /**
   * Gracia 4DGS Splats 播放器
   */
  export class GraciaSplats {
    /**
     * 创建 GraciaSplats 实例
     * @param wasmFactory WASM 模块工厂函数
     * @param app 渲染引擎实例（如 PlayCanvas Application）
     * @param camera 摄像机实体
     */
    static create(
      wasmFactory: (opts: any) => Promise<any>,
      app: any,
      camera: any,
    ): Promise<GraciaSplats>;

    /** 播放器实例 */
    player: GraciaPlayer;

    /** 实体 */
    entity: any;

    /** 是否启用 mesh 模式 */
    enableMesh: boolean;

    /**
     * 渲染帧
     */
    renderFrame(): void;

    /**
     * 设置音频
     * @param audioUrl 音频文件 URL
     */
    setAudio(audioUrl: string): void;
  }

  /**
   * Gracia 播放器
   */
  export interface GraciaPlayer {
    /** 是否正在播放 */
    isPlaying: boolean;

    /** 是否正在缓冲 */
    isBuffering: boolean;

    /** 是否正在 seek */
    isSeeking: boolean;

    /** 当前播放时间（秒） */
    currentTime: number;

    /** 总时长（秒） */
    duration: number;

    /**
     * 打开数据源
     * @param source 数据源配置
     */
    open(source: any): void;

    /**
     * 播放
     */
    play(): void;

    /**
     * 暂停
     */
    pause(): void;

    /**
     * 跳转到指定时间
     * @param time 时间（秒）
     */
    seek(time: number): void;

    /**
     * 关闭当前播放
     */
    close(): void;

    /**
     * 设置环境光照
     * @param env 环境光照配置
     * @param scale 强度缩放
     */
    setEnvLighting(env: any, scale?: number): void;

    /**
     * 清除环境光照
     */
    clearEnvLighting(): void;
  }

  /**
   * 环境光照处理类
   */
  export class EnvLighting {
    /** 球谐系数 */
    coefficients: number[];

    /**
     * 构造函数
     * @param sh 球谐系数（27个浮点数）
     */
    constructor(sh: number[]);

    /**
     * 准备光照
     * @param lightDir 光照方向
     */
    prepare(lightDir: { x: number; y: number; z: number }): EnvLighting;
  }

  /**
   * 构建 API 数据源
   * @param items 数据项列表
   * @param baseUrl 基础 URL
   */
  export function buildApiSources(items: any[], baseUrl: string): Promise<any[]>;
}

/**
 * @tencent/web-sdk/wasm WASM 模块类型声明
 */
declare module '@tencent/web-sdk/wasm' {
  /**
   * WASM 模块工厂函数
   * @param opts 配置选项
   */
  export default function ModuleFactory(opts?: {
    print?: (...args: any[]) => void;
    printErr?: (...args: any[]) => void;
    [key: string]: any;
  }): Promise<any>;
}
