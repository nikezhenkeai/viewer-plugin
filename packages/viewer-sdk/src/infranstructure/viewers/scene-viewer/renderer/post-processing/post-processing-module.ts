/**
 * @changelog
 * | 版本   | 变更说明                                                                                  | 关联                                                       |
 * | v1.0.0 | 初始实现：PostProcessingModule —— 基于 pmndrs/postprocessing 的 EffectComposer 管线          | REQ: 20260617-postprocessing TECH: postprocessing-pmndrs-integration |
 * | v1.1.0 | 色调映射接管：composer 创建后将 renderer.toneMapping 置 NoToneMapping（dispose 还原），由 ToneMappingEffect 接管，修复开启效果后画面整体偏亮 | REQ: 20260617-postprocessing 色调映射接管 |
 * | v1.2.0 | 接管/还原同步 toneMappingExposure；新增 setToneMappingExposure：经全局 exposure 实时控制 ToneMappingEffect 曝光 | REQ: 20260617-postprocessing 曝光配置 |
 * | v1.3.0 | 新增 warnIfGaussianNotLinear：后处理启用但 spark encodeLinear≠true 时告警（避免高斯 double sRGB 编码发白） | REQ: 20260617-postprocessing 高斯颜色空间校验 |
 * | v1.4.0 | 修复 pixelRatio 不生效：update 的 resize 检测增加 pixelRatio 监测，使 loadScene 后 setPixelRatio 能重建 composer buffer（原仅比较逻辑尺寸，pixelRatio 变化被漏检，buffer 停留在创建时分辨率） | REQ: 20260617-postprocessing BUG: PP-PIXELRATIO-001 |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import {
  EffectComposer,
  EffectPass,
  NormalPass,
  RenderPass,
  type BloomEffect,
  type SMAAEffect,
  type SSAOEffect,
  type ToneMappingEffect,
} from 'postprocessing';
import type { IEngineModule, EngineContext, ModuleLoader, ConfigManagerLike } from '../../types/engine';
import { getModule, removeModuleState } from '../../types/ecs';
import { rendererModule, type RendererModuleState } from '../renderer-module';
import { cameraModule, type CameraModuleState } from '../../camera/camera-module';
import type { PmndrsToneMappingMode, PostProcessingConfig, SmaaQuality } from '../../../../../types';
import {
  TONE_MAPPING_MODE_MAP,
  SMAA_PRESET_MAP,
  createBloomEffect,
  createSmaaEffect,
  createSsaoEffect,
  createToneMappingEffect,
  resolvePostProcessingConfig,
  type ResolvedPostProcessingConfig,
} from './effects';

// ======================== PostProcessingModuleState ========================

/**
 * PostProcessingModule 的运行时状态
 *
 * 仅当场景配置存在 renderer.postProcessing 时由调用方注册本模块（extraModules）。
 * composer 为 null 表示配置缺失/总开关关闭，主渲染循环应回退到原生 renderer.render。
 */
export interface PostProcessingModuleState {
  /** 效果合成器（null = 未启用，主循环走原生 renderer.render） */
  composer: EffectComposer | null;
  /** 基础渲染通道（始终为第一个 pass） */
  renderPass: RenderPass | null;
  /** SSAO 依赖的法线通道（仅启用 SSAO 时存在） */
  normalPass: NormalPass | null;
  /** 承载所有屏幕空间效果的合成通道 */
  effectPass: EffectPass | null;
  /** SMAA 抗锯齿效果实例 */
  smaa: SMAAEffect | null;
  /** Bloom 泛光效果实例 */
  bloom: BloomEffect | null;
  /** SSAO 环境光遮蔽效果实例 */
  ssao: SSAOEffect | null;
  /** pmndrs ToneMapping 效果实例 */
  toneMapping: ToneMappingEffect | null;
  /** 接管前的原生 renderer.toneMapping（dispose 时还原；null = 未接管） */
  previousToneMapping: THREE.ToneMapping | null;
  /** 接管前的原生 renderer.toneMappingExposure（随 previousToneMapping 一起还原） */
  previousToneMappingExposure: number;
  /** 归一化后的运行时配置（DebugPanel setter 直接修改其镜像并应用到效果实例） */
  config: ResolvedPostProcessingConfig;
  /** 上一帧同步的渲染尺寸宽（用于 resize 检测） */
  lastWidth: number;
  /** 上一帧同步的渲染尺寸高 */
  lastHeight: number;
  /**
   * 上一帧同步的 pixelRatio（用于 resize 检测）。
   *
   * renderer.getSize() 返回的是不含 pixelRatio 的逻辑尺寸，而 setPixelRatio 不改逻辑尺寸。
   * 若仅比较逻辑宽高，pixelRatio 运行时变化（如 loadScene 后 setPixelRatio(config.scale)）
   * 不会触发 composer.setSize，导致 composer buffer 停留在创建时的旧 pixelRatio 分辨率。
   */
  lastPixelRatio: number;
}

// ======================== PostProcessingModule ========================

/**
 * PostProcessingModule — 后处理管线 ECS 模块（基于 pmndrs/postprocessing）
 *
 * 职责：
 * - 按 renderer.postProcessing 配置构建 EffectComposer（RenderPass + NormalPass + EffectPass）
 * - 第一期支持 Antialiasing(SMAA) / Bloom / SSAO / pmndrsToneMapping 四种效果
 * - 暴露业务 API 供 DebugPanel 实时开关与调参
 * - 每帧检测渲染尺寸变化并同步 composer.setSize（自包含 resize，不污染 viewport 模块）
 *
 * 设计要点：
 * - **可选模块**：仅当配置存在时由调用方通过 extraModules 注入；不注册即零开销
 * - **单例模式**：文件末尾导出 `export const postProcessingModule = new PostProcessingModule()`
 * - **priority=1000**：晚于 renderer(999) / camera(0) / viewport(1)，保证依赖就绪
 * - **不替代渲染提交**：composer.render 由 SceneManager.animate 在纯 Three.js 分支手动驱动
 *   （与 RendererModule 的渲染时序约定一致，避免高斯 rebase 花屏）
 */
export class PostProcessingModule implements IEngineModule<PostProcessingModuleState> {
  readonly name = 'post-processing';

  readonly priority = 1000;

  /**
   * 构建模块状态：读取配置、构建 EffectComposer 与效果链
   */
  create(ctx: EngineContext, _loader: ModuleLoader): PostProcessingModuleState {
    const rawConfig = readPostProcessingConfig(ctx.configManager);
    const config = resolvePostProcessingConfig(rawConfig ?? {});

    const state: PostProcessingModuleState = {
      composer: null,
      renderPass: null,
      normalPass: null,
      effectPass: null,
      smaa: null,
      bloom: null,
      ssao: null,
      toneMapping: null,
      previousToneMapping: null,
      previousToneMappingExposure: 1.0,
      config,
      lastWidth: 0,
      lastHeight: 0,
      lastPixelRatio: 1,
    };

    // 总开关关闭 → 不创建 composer（主循环回退原生渲染）
    if (!config.enabled) {
      console.log('[PostProcessingModule] postProcessing.enabled=false，跳过 composer 构建');
      return state;
    }

    const renderer = this.tryGetRenderer(ctx);
    const scene = this.tryGetScene(ctx);
    const camera = this.tryGetCamera(ctx);
    if (!renderer || !scene || !camera) {
      console.warn('[PostProcessingModule] renderer/scene/camera 未就绪，后处理未启用');
      return state;
    }

    const composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: config.multisampling,
    });
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    state.composer = composer;
    state.renderPass = renderPass;

    // 初始化渲染尺寸
    const size = renderer.getSize(new THREE.Vector2());
    composer.setSize(size.width, size.height);
    state.lastWidth = size.width;
    state.lastHeight = size.height;
    state.lastPixelRatio = renderer.getPixelRatio();

    this.buildEffectChain(state, scene, camera);

    // 仅当真正生成了 EffectPass 时才接管色调映射（详见 syncToneMappingTakeover）
    this.syncToneMappingTakeover(renderer, state);

    console.log('[PostProcessingModule] EffectComposer 已构建', {
      antialiasing: config.antialiasing.enabled,
      bloom: config.bloom.enabled,
      ssao: config.ssao.enabled,
      pmndrsToneMapping: config.pmndrsToneMapping.enabled,
    });

    // 高斯泼溅颜色空间校验：后处理为 linear 工作流，若 spark 未开 encodeLinear 会 double sRGB 编码导致发白
    this.warnIfGaussianNotLinear(ctx);

    return state;
  }

  /**
   * 依赖初始化 — 无额外跨模块初始化，返回 noop cleanup
   */
  init(_ctx: EngineContext): () => void {
    return () => {};
  }

  /**
   * 每帧更新 — 检测渲染尺寸变化并同步 composer.setSize
   *
   * 自包含 resize：viewport 模块对 renderer.setSize 后，下一帧本方法读取 renderer 实际尺寸，
   * 与上次记录不一致则同步 composer，避免在 viewport-module 内反向依赖 post-processing。
   */
  update(_deltaTime: number, ctx: EngineContext): void {
    const state = tryReadState(ctx);
    if (!state?.composer) return;

    const renderer = this.tryGetRenderer(ctx);
    if (!renderer) return;

    const size = renderer.getSize(_sizeScratch);
    const pixelRatio = renderer.getPixelRatio();
    // 同时监测逻辑尺寸与 pixelRatio：composer.setSize 内部按 renderer.getPixelRatio() 重算 buffer，
    // 故 pixelRatio 运行时变化（如 loadScene 后 setPixelRatio）也必须触发，否则 buffer 停留在创建时的旧分辨率。
    if (size.width !== state.lastWidth || size.height !== state.lastHeight || pixelRatio !== state.lastPixelRatio) {
      state.composer.setSize(size.width, size.height);
      state.lastWidth = size.width;
      state.lastHeight = size.height;
      state.lastPixelRatio = pixelRatio;
    }
  }

  /**
   * 销毁模块，释放 composer / passes / effects
   */
  dispose(ctx: EngineContext): void {
    const state = tryReadState(ctx);
    if (state) {
      // 还原接管前的原生 toneMapping，保证关闭后处理后原生渲染路径观感不变
      if (state.previousToneMapping !== null) {
        const renderer = this.tryGetRenderer(ctx);
        if (renderer) {
          renderer.toneMapping = state.previousToneMapping;
          renderer.toneMappingExposure = state.previousToneMappingExposure;
        }
      }
      if (state.composer) {
        // EffectPass.dispose 会一并释放其承载的 effects
        state.composer.dispose();
      }
    }
    removeModuleState(ctx, postProcessingModule);
    console.log('[PostProcessingModule] 已销毁');
  }

  // ====================================================================
  // 内部：效果链构建 / 重建
  // ====================================================================

  /**
   * 按当前 state.config 的 enabled 标记构建效果链（NormalPass + EffectPass）。
   *
   * RenderPass 始终保留为第一个 pass，本方法只负责创建并追加 NormalPass / EffectPass。
   * 调用前应确保旧的 NormalPass / EffectPass 已通过 disposeEffectChain 清理。
   */
  private buildEffectChain(state: PostProcessingModuleState, scene: THREE.Scene, camera: THREE.Camera): void {
    const { composer, config } = state;
    if (!composer) return;

    const effects: Array<BloomEffect | SSAOEffect | ToneMappingEffect | SMAAEffect> = [];

    // SSAO 需要法线纹理：单独追加 NormalPass（在 RenderPass 之后、EffectPass 之前）
    if (config.ssao.enabled) {
      const normalPass = new NormalPass(scene, camera);
      composer.addPass(normalPass);
      state.normalPass = normalPass;

      const ssao = createSsaoEffect(camera, normalPass.texture, config.ssao);
      state.ssao = ssao;
      effects.push(ssao);
    }

    if (config.bloom.enabled) {
      const bloom = createBloomEffect(config.bloom);
      state.bloom = bloom;
      effects.push(bloom);
    }

    if (config.pmndrsToneMapping.enabled) {
      const toneMapping = createToneMappingEffect(config.pmndrsToneMapping);
      state.toneMapping = toneMapping;
      effects.push(toneMapping);
    }

    // 抗锯齿（SMAA）放在最后，作用于已合成的 LDR 画面
    if (config.antialiasing.enabled) {
      const smaa = createSmaaEffect(config.antialiasing);
      state.smaa = smaa;
      effects.push(smaa);
    }

    if (effects.length > 0) {
      const effectPass = new EffectPass(camera, ...effects);
      composer.addPass(effectPass);
      state.effectPass = effectPass;
    }
  }

  /**
   * 清理当前效果链（NormalPass / EffectPass 及其 effects），保留 RenderPass。
   */
  private disposeEffectChain(state: PostProcessingModuleState): void {
    const { composer } = state;
    if (composer) {
      if (state.normalPass) composer.removePass(state.normalPass);
      if (state.effectPass) composer.removePass(state.effectPass);
    }
    state.normalPass?.dispose();
    // EffectPass.dispose 会释放其 effects（smaa/bloom/ssao/toneMapping）
    state.effectPass?.dispose();

    state.normalPass = null;
    state.effectPass = null;
    state.smaa = null;
    state.bloom = null;
    state.ssao = null;
    state.toneMapping = null;
  }

  /**
   * 重建效果链（用于「启用/禁用某效果」「切换 SMAA 预设」等需要增删 pass 的场景）。
   */
  private rebuild(ctx: EngineContext): void {
    const state = tryReadState(ctx);
    if (!state?.composer) return;
    const scene = this.tryGetScene(ctx);
    const camera = this.tryGetCamera(ctx);
    if (!scene || !camera) return;

    this.disposeEffectChain(state);
    this.buildEffectChain(state, scene, camera);

    // 效果链增删后，重新同步色调映射接管状态（EffectPass 有无可能已变化）
    const renderer = this.tryGetRenderer(ctx);
    if (renderer) {
      this.syncToneMappingTakeover(renderer, state);
    }
  }

  /**
   * 同步色调映射接管状态。
   *
   * pmndrs/postprocessing 线性 HDR 工作流要求：当存在 EffectPass 时，RenderPass 渲染到离屏 buffer，
   * Three.js 会把原生 renderer.toneMapping 旁路为 NoToneMapping，必须由链尾 ToneMappingEffect 接管，
   * 否则画面整体偏亮。
   *
   * - 有 EffectPass 且尚未接管 → 关闭原生 toneMapping（记录原值）；
   * - 无 EffectPass 且已接管 → 还原原生 toneMapping（仅 RenderPass 时其直接渲染到屏幕，原生 ACES 重新生效）。
   *
   * 注意：接管期间请勿调用原生 setToneMappingType 等 API，否则 ToneMappingSystem 脏标记刷新会覆盖本设置。
   */
  private syncToneMappingTakeover(renderer: THREE.WebGLRenderer, state: PostProcessingModuleState): void {
    const needTakeover = state.effectPass !== null;
    if (needTakeover && state.previousToneMapping === null) {
      // 接管：记录并关闭原生 toneMapping；exposure 经全局 toneMappingExposure 应用到 ToneMappingEffect
      state.previousToneMapping = renderer.toneMapping;
      state.previousToneMappingExposure = renderer.toneMappingExposure;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = state.config.pmndrsToneMapping.exposure;
    } else if (!needTakeover && state.previousToneMapping !== null) {
      // 还原：RenderPass 直接渲染到屏幕，原生 toneMapping/exposure 重新生效
      renderer.toneMapping = state.previousToneMapping;
      renderer.toneMappingExposure = state.previousToneMappingExposure;
      state.previousToneMapping = null;
    }
  }

  /**
   * 校验高斯泼溅的颜色空间配置（仅告警，不强制修改）。
   *
   * 后处理是 linear HDR 工作流：场景渲染到 linear 中间 buffer，末尾统一做一次 sRGB 编码。
   * 但 SparkRenderer 默认输出 sRGB 显示颜色，会被末尾再编码一次（double sRGB），导致高斯椭球发白褪色。
   * 因此开启后处理时，必须把 gaussianSplatting.sparkOption.encodeLinear 设为 true（让 spark 输出 linear）。
   */
  private warnIfGaussianNotLinear(ctx: EngineContext): void {
    try {
      const gaussianConfig = ctx.configManager.getGaussianSplattingConfig?.() as
        | { sparkOption?: { encodeLinear?: boolean } }
        | undefined;
      if (gaussianConfig && gaussianConfig.sparkOption?.encodeLinear !== true) {
        console.warn(
          '[PostProcessingModule] ⚠️ 后处理已启用，但 gaussianSplatting.sparkOption.encodeLinear 未设为 true。' +
            ' SparkRenderer 默认输出 sRGB 颜色，经后处理 linear 工作流会被二次 sRGB 编码，导致高斯椭球发白褪色。' +
            ' 请在场景配置中设置 gaussianSplatting.sparkOption.encodeLinear = true。',
        );
      }
    } catch {
      /* 配置不可用时静默跳过 */
    }
  }

  // ====================================================================
  // 业务 API（实例方法，首参 ctx: EngineContext）—— 供 DebugPanel composable 调用
  // ====================================================================

  /** 是否已启用后处理（composer 存在） */
  hasComposer(ctx: EngineContext): boolean {
    return !!tryReadState(ctx)?.composer;
  }

  /** 读取当前归一化配置快照（DebugPanel 初始化用） */
  getConfigSnapshot(ctx: EngineContext): ResolvedPostProcessingConfig | null {
    const state = tryReadState(ctx);
    return state ? structuredCloneConfig(state.config) : null;
  }

  /** 启用/禁用单个效果（触发效果链重建） */
  setEffectEnabled(
    ctx: EngineContext,
    effect: 'antialiasing' | 'bloom' | 'ssao' | 'pmndrsToneMapping',
    enabled: boolean,
  ): void {
    const state = tryReadState(ctx);
    if (!state?.composer) return;
    if (state.config[effect].enabled === enabled) return;
    state.config[effect].enabled = enabled;
    this.rebuild(ctx);
  }

  /** 设置 Bloom 强度（实时，无需重建） */
  setBloomIntensity(ctx: EngineContext, intensity: number): void {
    const state = tryReadState(ctx);
    if (!state) return;
    state.config.bloom.intensity = intensity;
    if (state.bloom) state.bloom.intensity = intensity;
  }

  /** 设置 Bloom 亮度阈值（实时） */
  setBloomThreshold(ctx: EngineContext, threshold: number): void {
    const state = tryReadState(ctx);
    if (!state) return;
    state.config.bloom.luminanceThreshold = threshold;
    if (state.bloom) state.bloom.luminanceMaterial.threshold = threshold;
  }

  /** 设置 Bloom 模糊半径（实时，仅 mipmapBlur 生效） */
  setBloomRadius(ctx: EngineContext, radius: number): void {
    const state = tryReadState(ctx);
    if (!state) return;
    state.config.bloom.radius = radius;
    if (state.bloom) state.bloom.mipmapBlurPass.radius = radius;
  }

  /** 设置 SSAO 强度（实时） */
  setSsaoIntensity(ctx: EngineContext, intensity: number): void {
    const state = tryReadState(ctx);
    if (!state) return;
    state.config.ssao.intensity = intensity;
    if (state.ssao) state.ssao.intensity = intensity;
  }

  /** 设置 SSAO 采样半径（实时） */
  setSsaoRadius(ctx: EngineContext, radius: number): void {
    const state = tryReadState(ctx);
    if (!state) return;
    state.config.ssao.radius = radius;
    if (state.ssao) state.ssao.radius = radius;
  }

  /** 设置 pmndrs ToneMapping 模式（实时） */
  setToneMappingMode(ctx: EngineContext, mode: PmndrsToneMappingMode): void {
    const state = tryReadState(ctx);
    if (!state) return;
    state.config.pmndrsToneMapping.mode = mode;
    if (state.toneMapping) state.toneMapping.mode = TONE_MAPPING_MODE_MAP[mode];
  }

  /**
   * 设置 pmndrs ToneMapping 曝光（实时）。
   *
   * ToneMappingEffect 无独立 exposure 参数，经全局 renderer.toneMappingExposure 生效。
   * 仅在已接管（previousToneMapping !== null）时写入 renderer，避免影响非后处理路径。
   */
  setToneMappingExposure(ctx: EngineContext, exposure: number): void {
    const state = tryReadState(ctx);
    if (!state) return;
    state.config.pmndrsToneMapping.exposure = exposure;
    if (state.previousToneMapping !== null) {
      const renderer = this.tryGetRenderer(ctx);
      if (renderer) renderer.toneMappingExposure = exposure;
    }
  }

  /** 设置抗锯齿 SMAA 预设（需重建效果链，因 preset 为构造期参数） */
  setAntialiasingPreset(ctx: EngineContext, preset: SmaaQuality): void {
    const state = tryReadState(ctx);
    if (!state?.composer) return;
    state.config.antialiasing.preset = preset;
    if (!state.config.antialiasing.enabled) return;
    // SMAAEffect 暴露 applyPreset，可避免整链重建
    state.smaa?.applyPreset(SMAA_PRESET_MAP[preset]);
  }

  // ====================================================================
  // 内部：跨模块依赖读取
  // ====================================================================

  private tryGetRenderer(ctx: EngineContext): THREE.WebGLRenderer | null {
    try {
      return getModule<RendererModuleState>(ctx, rendererModule).renderer;
    } catch {
      return null;
    }
  }

  private tryGetScene(ctx: EngineContext): THREE.Scene | null {
    try {
      return getModule<RendererModuleState>(ctx, rendererModule).scene;
    } catch {
      return null;
    }
  }

  private tryGetCamera(ctx: EngineContext): THREE.Camera | null {
    try {
      return getModule<CameraModuleState>(ctx, cameraModule).camera;
    } catch {
      return null;
    }
  }
}

// ======================== 内部工具 ========================

/** 复用的尺寸临时向量，避免 update 每帧分配 */
const _sizeScratch = new THREE.Vector2();

/**
 * 鸭子类型收窄读取 renderer.postProcessing 配置。
 */
function readPostProcessingConfig(configManager: ConfigManagerLike): PostProcessingConfig | undefined {
  try {
    return (configManager.getPostProcessingConfig?.() as PostProcessingConfig | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * 安全读取 postProcessingModule state。
 */
function tryReadState(ctx: EngineContext): PostProcessingModuleState | null {
  try {
    return getModule<PostProcessingModuleState>(ctx, postProcessingModule);
  } catch {
    return null;
  }
}

/**
 * 深拷贝归一化配置（快照用，避免 DebugPanel 直接持有可变引用）。
 */
function structuredCloneConfig(config: ResolvedPostProcessingConfig): ResolvedPostProcessingConfig {
  return {
    enabled: config.enabled,
    multisampling: config.multisampling,
    antialiasing: { ...config.antialiasing },
    bloom: { ...config.bloom },
    ssao: { ...config.ssao },
    pmndrsToneMapping: { ...config.pmndrsToneMapping },
  };
}

// ======================== 模块单例导出 ========================

/**
 * PostProcessingModule 全局单例
 *
 * 调用方：仅当 renderer.postProcessing 配置存在时 `engine.use(postProcessingModule)`。
 * DebugPanel：通过 usePostProcessingParams composable 调用本单例实例方法。
 */
export const postProcessingModule = new PostProcessingModule();
