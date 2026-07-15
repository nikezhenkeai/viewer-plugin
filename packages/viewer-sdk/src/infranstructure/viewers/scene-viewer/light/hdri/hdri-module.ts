/**
 * @changelog
 * | 版本   | 变更说明                                                                                                                    | 关联                                                                                        |
 * | v1.0.0 | B8 业务实现：HdriModule — HDRI 环境贴图子模块（priority 59）；state(environment/debugTexture/originalBackground/originalEnvironment)；12 静态 API + 3 private loader；assertModuleRegistered 护栏；init 按 lighting.hdri.url 加载生产 HDRI；cleanup 清理 scene.environment/background + dispose texture | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §8 ADR-8 DA-7 DEC-20260427-001 |
 * | v2.0.0 | 去静态化（C3 方案）：12 public + 4 private static 全部去 static 改为实例方法；签名保持 (ctx, ...) 不变；内部自调 HdriModule.xxx → this.xxx；assertModuleRegistered 第二参由 hdriModule 单例改为 this（更符合实例方法语义）；外部调用方需从 HdriModule.foo(ctx, ...) 改为 hdriModule.foo(ctx, ...) | REQ: viewer-sdk-light-static-to-instance |
 * | v2.1.0 | TOD Phase1 修复（目标4）：HDRI 跨 phase 过渡。新增 transitionMode('none'|'intensity')/transitionDurationSec 状态 + setTransitionMode/setTransitionDuration API；loadHDRI 在 intensity 模式且已有旧环境贴图时启动「淡出→中点换图→淡入」过渡（否则硬切，首次加载与 none 模式零回归）；update 每帧推进过渡 + 中点 dispose 旧贴图；cleanup 收尾未完成过渡 | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §7 |
 * | v2.2.0 | intensity 过渡补偿环境光：新增私有补偿 AmbientLight（compLight）+ compFactor 状态 + setTransitionAmbientCompensation API；过渡期间按 comp.intensity = max(0, compFactor × (target − environmentIntensity)) 反向补光（两端为 0、中点峰值），消除 PBR 物体「先暗后亮」突变；update 完成/finalizeTransition 归零、cleanupScene 从 scene 移除补偿光 | REQ: 20260612-hdri-intensity-ambient-compensation |
 * | v2.3.0 | intensity 过渡曲线调整：默认 transitionDurationSec 1.5→0.5；新增 swapAlpha 状态（最暗点系数，默认 0.5）+ setTransitionSwapAlpha API；update 淡入淡出由 target→0→target 改为 target→alpha×target→target（在 alpha×target 最暗点 swap），缓解金属/镜面物体过渡中全黑 | REQ: 20260612-hdri-intensity-ambient-compensation |
 * | v2.4.0 | HDRI 作为背景持久开关：新增 backgroundEnabled 状态；setHDRIBackground 持久化标记，loadHDRI/过渡按 wantBackground(=config.background ?? backgroundEnabled) 同步 scene.background（TOD 跨 phase 背景跟随，不再停留旧贴图）；blurriness/intensity 未显式配置时沿用当前 scene 值；isHDRIBackgroundEnabled 返回标记 | REQ: 20260612-hdri-as-background-toggle |
 * | v2.5.0 | IBL 强度解耦为「基准值 baseIntensity（外部/TOD 连续驱动）× 过渡 dip 系数」：scene.environmentIntensity = baseIntensity × dip。setEnvironmentIntensity 改写 baseIntensity（无过渡时直接应用，过渡中交由 update 叠加，避免覆盖淡入淡出）；过渡运行态由绝对 targetIntensity 改为 0~1 dip（1→swapAlpha→1），换图淡入淡出始终以当前 base 为上限等比缩小，绝不超过原值；补偿光按 compFactor×base×(1−dip) 反向补光。loadHDRI 仅在 config.intensity 显式给定时改写 base，否则沿用当前 base（供 TOD 每帧曲线驱动 IBL 随时间变化） | REQ: 20260612-tod-ibl-intensity-curve |
 * | v2.6.0 | Phase 2.2：新增 setEnvironmentTexture(ctx, texture) 直接注入通道（只改 scene.environment，不做逐材质 recurseSetEnvMap），供 GaussianEnvMapModule 注入 Spark renderEnvMap 烘焙的程序化天空 IBL；注入前 dispose 旧贴图，强度沿用 baseIntensity | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import { UltraHDRLoader } from 'three/examples/jsm/loaders/UltraHDRLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import { rendererModule, type RendererModuleState } from '../../renderer';
import type { HDRIConfig, LightingConfig } from '../../../../../types/gs';

// ======================== HdriState ========================

/**
 * HdriModule 的运行时状态
 *
 * 设计说明（§8.3）：
 * - `config`：init 时从 configManager 缓存的 HDRIConfig（供 getHDRIConfig 实例 API 查询）
 * - `environment`：生产路径 loadHDRI 成功后的纹理引用
 * - `debugTexture`：DebugPanel 用户上传 HDR 加载的纹理（原 scene-manager.debugUltraHDRTexture）
 * - `originalBackground/originalEnvironment`：Debug 加载前的场景快照，供 removeDebugUltraHDR 还原
 */
export interface HdriState {
  config: HDRIConfig | undefined;
  environment: THREE.Texture | null;
  debugTexture: THREE.Texture | null;
  originalBackground: THREE.Color | THREE.Texture | null;
  originalEnvironment: THREE.Texture | null;
  /** HDRI 跨 phase 过渡模式（v2.1.0；默认 'none'，由 TodModule.init 按配置设置） */
  transitionMode: 'none' | 'intensity';
  /** 过渡时长（秒，v2.1.0；默认 0.5） */
  transitionDurationSec: number;
  /**
   * intensity 过渡淡入淡出的「最暗点」系数（0~1，v2.3.0；默认 0.5，由 TodModule.init 按配置下发）。
   * 过渡中点 environmentIntensity 只降到 swapAlpha×target（并在此换图），而非降到 0；
   * 越小越暗（换图越不易察觉），越大越亮（金属物体不易变暗，但换图 pop 越明显）。
   */
  swapAlpha: number;
  /** 进行中的 intensity 过渡运行态（null = 无过渡） */
  transition: HdriIntensityTransition | null;
  /**
   * intensity 过渡补偿环境光（v2.2.0）。懒创建后常驻 scene、空闲 intensity=0；
   * 过渡期间反向补光以消除 PBR 物体「先暗后亮」突变。
   */
  compLight: THREE.AmbientLight | null;
  /**
   * 补偿系数（v2.2.0；默认 1.0，由 TodModule.init 按配置下发）。
   * 峰值补偿强度 = compFactor × 目标 environmentIntensity；设为 0 关闭补偿。
   */
  compFactor: number;
  /**
   * 是否把 HDRI 环境贴图同时作为 scene.background 显示（v2.4.0；默认 false）。
   * 持久开关：开启后每次 loadHDRI / 跨 phase 过渡都会把新贴图同步到 scene.background，
   * 由 setHDRIBackground 切换、TodModule.init 按 timeOfDay.hdriAsBackground 下发。
   */
  backgroundEnabled: boolean;
  /**
   * IBL 环境强度基准值（v2.5.0）。scene.environmentIntensity 的「目标值」，
   * 实际 environmentIntensity = baseIntensity × 过渡 dip 系数（无过渡时 dip=1）。
   * 由 setEnvironmentIntensity 写入（TOD 模式下 applyTime 每帧按关键帧曲线连续驱动，使 IBL 随时间变化）。
   */
  baseIntensity: number;
}

/**
 * intensity 淡入淡出过渡运行态（v2.1.0；v2.5.0 改为 dip 系数模型）。
 *
 * v2.5.0 起，过渡只动画一个「dip 系数」（0~1），实际强度 = state.baseIntensity × dip：
 * - t ∈ [0, 0.5)：淡出 —— dip 从 1 线性降到 swapAlpha（旧贴图仍挂着）
 * - t = 0.5：最暗点 swap —— 在反射最弱的瞬间把 scene.environment 换成 pendingTexture 并 dispose 旧贴图
 * - t ∈ [0.5, 1]：淡入 —— dip 从 swapAlpha 升回 1（新贴图）
 *
 * 因实际强度 = base × dip 且 dip ≤ 1，过渡期间 environmentIntensity 始终 ≤ 当前 base（不超过原值），
 * 以当前值为上限等比缩小。base 由 TOD/外部连续驱动，故过渡与时间曲线叠加平滑。
 * swapAlpha=0 时退化为淡到全黑再换图；>0 时最暗点保留底光，缓解金属/镜面物体全黑，但换图瞬间有轻微 pop。
 */
interface HdriIntensityTransition {
  /** 已累计时间（秒） */
  elapsed: number;
  /** 过渡总时长（秒） */
  durationSec: number;
  /** 最暗点 dip 系数（0~1，过渡启动时从 state.swapAlpha 快照，避免中途配置变更影响进行中的过渡） */
  swapAlpha: number;
  /** 待切入的新贴图（中点 swap） */
  pendingTexture: THREE.Texture;
  /** 旧贴图（中点 swap 后 dispose） */
  prevTexture: THREE.Texture | null;
  /** 是否已完成中点 swap */
  swapped: boolean;
  /** 新贴图是否也作为 scene.background */
  applyBackground: boolean;
  /** 背景模糊度（applyBackground 时生效） */
  backgroundBlurriness: number;
  /** 背景强度（applyBackground 时生效） */
  backgroundIntensity: number;
}

// ======================== HdriModule ========================

/**
 * HdriModule — HDRI 环境贴图子模块（v1.0.0 — B8 业务实现）
 *
 * 设计说明（§8）：
 * - **priority=59**：先于 LightModule(60)，保证 scene.environment 在任何光源创建前就绪
 *   （scene.environment 影响所有 PBR 材质的反射/折射计算）
 * - **注册时机**：LightModule.init 内按 `lighting.hdri` 字段存在性决策 register（字段存在即启用，DA-7 / RISK-DA011 A 方案）
 * - **create**：返回空 state（纹理在 init 中异步加载）
 * - **init**：按 lighting.hdri?.url 加载生产 HDRI；返回 cleanup（清理 scene.environment/background + dispose textures）
 * - **dispose**：removeModuleState
 *
 * 12 静态 API（对应原 scene-manager public API）：
 * - 生产加载：loadHDRI（内部路由 3 个 loader）
 * - Debug 加载/卸载：loadDebugUltraHDR / removeDebugUltraHDR
 * - 强度调节：setEnvironmentIntensity / getEnvironmentIntensity
 * - 背景显隐：setHDRIBackground / isHDRIBackgroundEnabled
 * - 背景参数：setBackgroundBlurriness / getBackgroundBlurriness / setBackgroundIntensity / getBackgroundIntensity
 * - 配置查询：getHDRIConfig / hasHDRIEnvironment
 *
 * v2.0.0 改造：上述 12 个 API 已从 static 改为实例方法；外部通过 `hdriModule.xxx(ctx, ...)` 单例调用。
 */
export class HdriModule implements IEngineModule<HdriState> {
  readonly name = 'hdri';

  /** priority=59：先于 LightModule(60)，保证环境贴图在任何光源前就绪 */
  readonly priority = 59;

  /**
   * create — 返回空 state（异步加载延迟到 init）
   */
  create(_ctx: EngineContext, _loader: ModuleLoader): HdriState {
    return {
      config: undefined,
      environment: null,
      debugTexture: null,
      originalBackground: null,
      originalEnvironment: null,
      // v2.1.0：过渡默认关闭（'none'），保证非 TOD / 独立使用时硬切行为零回归；TOD init 会按配置覆盖
      transitionMode: 'none',
      transitionDurationSec: 0.5,
      // v2.3.0：最暗点系数默认 0.25（不淡到全黑），TOD init 会按配置覆盖
      swapAlpha: 0.5,
      transition: null,
      // v2.2.0：补偿环境光懒创建（首次 intensity 过渡时）；compFactor 默认 1.0，TOD init 会按配置覆盖
      compLight: null,
      compFactor: 1.0,
      // v2.4.0：HDRI 作为背景默认关闭；TOD init 会按 timeOfDay.hdriAsBackground 覆盖
      backgroundEnabled: false,
      // v2.5.0：IBL 强度基准默认 1.0；loadHDRI(config.intensity)/setEnvironmentIntensity/TOD applyTime 会覆盖
      baseIntensity: 1.0,
    };
  }

  /**
   * init — 按 lighting.hdri?.url 加载生产 HDRI
   *
   * @returns cleanup：清理 scene.environment/background 引用 + dispose textures
   */
  async init(context: EngineContext): Promise<() => void> {
    const { configManager } = context;
    const lighting = configManager.getLightingConfig() as LightingConfig | undefined;
    const hdriCfg = lighting?.hdri;

    // 缓存配置（供 getHDRIConfig 实例 API 查询）
    const state = getModule<HdriState>(context, hdriModule);
    state.config = hdriCfg;

    if (hdriCfg?.url) {
      await this.loadHDRI(context, hdriCfg);
    }

    console.log(`[HdriModule] init done: env=${hdriCfg?.url ?? '(no config)'}`);

    return () => {
      this.cleanupScene(context);
    };
  }

  /**
   * update — 推进 intensity 淡入淡出过渡（无过渡时 noop）。
   *
   * 时间线见 HdriIntensityTransition 注释：前半淡出、中点 swap、后半淡入。
   * priority=59 早于 TodModule(70)，过渡每帧平滑推进。
   */
  update(deltaTime: number, context: EngineContext): void {
    let state: HdriState;
    try {
      state = getModule<HdriState>(context, hdriModule);
    } catch {
      return; // 模块未注册或已 dispose
    }
    const tr = state.transition;
    if (!tr) return;

    let scene: THREE.Scene;
    try {
      scene = getModule<RendererModuleState>(context, rendererModule).scene;
    } catch {
      return;
    }

    tr.elapsed += deltaTime;
    const t = tr.durationSec > 0 ? Math.min(1, tr.elapsed / tr.durationSec) : 1;
    const HALF = 0.5;
    // v2.5.0：过渡只动画 dip 系数（1→swapAlpha→1），实际强度 = baseIntensity × dip（≤ base，绝不超过当前值）
    const span = 1 - tr.swapAlpha; // dip 需淡出/淡入的跨度
    let dip: number;

    if (t < HALF) {
      // 淡出：dip 1 → swapAlpha
      dip = 1 - span * (t / HALF);
    } else {
      // 最暗点 swap（仅一次）
      if (!tr.swapped) {
        scene.environment = tr.pendingTexture;
        state.environment = tr.pendingTexture;
        if (tr.applyBackground) {
          scene.background = tr.pendingTexture;
          scene.backgroundBlurriness = tr.backgroundBlurriness;
          scene.backgroundIntensity = tr.backgroundIntensity;
        }
        if (tr.prevTexture && tr.prevTexture !== tr.pendingTexture) {
          try {
            tr.prevTexture.dispose();
          } catch {
            // ignore
          }
        }
        tr.swapped = true;
      }
      // 淡入：dip swapAlpha → 1
      dip = tr.swapAlpha + span * ((t - HALF) / HALF);
    }

    scene.environmentIntensity = state.baseIntensity * dip;

    // v2.2.0：反向补偿——dip 越低补越多，过渡两端为 0、中点峰值，消除 PBR 物体先暗后亮
    if (state.compLight) {
      state.compLight.intensity = Math.max(0, state.compFactor * state.baseIntensity * (1 - dip));
    }

    if (t >= 1) {
      scene.environmentIntensity = state.baseIntensity;
      if (state.compLight) state.compLight.intensity = 0;
      state.transition = null;
    }
  }

  /**
   * dispose — removeModuleState
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, hdriModule);
  }

  // ==================== 实例方法 API（12 个，assertModuleRegistered 护栏） ====================

  /**
   * 生产路径加载 HDRI 环境贴图（由 init 内部调用，也可外部手动触发）
   *
   * 支持 RGBE (.hdr), UltraHDR (.hdr.jpg) 和 FastHDR (.ktx2) 格式；按后缀路由到对应 loader。
   *
   * @throws Error 若 hdriModule 未注册
   */
  async loadHDRI(ctx: EngineContext, config: HDRIConfig): Promise<void> {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const state = getModule<HdriState>(ctx, hdriModule);
    const { scene, renderer } = getModule<RendererModuleState>(ctx, rendererModule);

    const { url } = config;
    const lowerUrl = url.toLowerCase();

    console.log(`🌅 开始加载 HDRI 环境贴图: ${url}`);

    let texture: THREE.Texture;
    if (lowerUrl.endsWith('.ktx2')) {
      console.log('📦 使用 KTX2Loader 加载 FastHDR 格式');
      texture = await this.loadFastHDR(url, renderer);
    } else if (lowerUrl.endsWith('.hdr')) {
      console.log('📦 使用 RGBELoader 加载 RGBE 格式');
      texture = await this.loadRGBEHDR(url);
    } else {
      console.log('📦 使用 UltraHDRLoader 加载 UltraHDR 格式');
      texture = await this.loadUltraHDR(url);
    }

    // 应用到场景
    // v2.5.0：仅当 config.intensity 显式给定时改写 IBL 基准值；否则沿用当前 base
    // （TOD 跨 phase 调 loadHDRI 不传 intensity，使 base 仍由 applyTime 按时间曲线连续驱动）。
    if (config.intensity !== undefined) {
      state.baseIntensity = config.intensity;
    }
    // v2.4.0：背景是否跟随 —— 显式 config.background 优先，否则用持久开关 state.backgroundEnabled
    const wantBackground = config.background ?? state.backgroundEnabled;
    // blurriness/intensity 未显式配置时沿用当前 scene 值（避免 TOD 跨 phase 切换重置用户调过的背景参数）
    const bgBlurriness = config.backgroundBlurriness ?? scene.backgroundBlurriness;
    const bgIntensity = config.backgroundIntensity ?? scene.backgroundIntensity;
    // 过渡条件：intensity 模式 + 有有效时长 + 已存在本模块加载的旧环境贴图（首次加载无可淡出对象→硬切）
    const canTransition =
      state.transitionMode === 'intensity' &&
      state.transitionDurationSec > 0 &&
      scene.environment !== null &&
      state.environment !== null;

    if (canTransition) {
      // 若已有进行中的过渡，先立即收尾，避免叠加/旧贴图泄漏
      this.finalizeTransition(ctx);
      // v2.2.0：确保补偿环境光就绪（首次懒创建并加入 scene），起点 intensity=0，由 update 反向驱动
      this.ensureCompLight(scene, state);
      // 启动 intensity 过渡：暂不换图，等中点 swap（update 推进）；强度始终 = base × dip
      state.transition = {
        elapsed: 0,
        durationSec: state.transitionDurationSec,
        swapAlpha: state.swapAlpha,
        pendingTexture: texture,
        prevTexture: state.environment,
        swapped: false,
        applyBackground: wantBackground,
        backgroundBlurriness: bgBlurriness,
        backgroundIntensity: bgIntensity,
      };
      console.log(
        `🎚️ HDRI intensity 过渡开始（${state.transitionDurationSec}s, alpha=${state.swapAlpha}, comp=${state.compFactor}, base=${state.baseIntensity.toFixed(2)}）: ${url}`,
      );
    } else {
      // 硬切（首次加载 / none 模式）
      scene.environment = texture;
      scene.environmentIntensity = state.baseIntensity;
      state.environment = texture;

      if (wantBackground) {
        scene.background = texture;
        scene.backgroundBlurriness = bgBlurriness;
        scene.backgroundIntensity = bgIntensity;
      }
    }

    console.log('✅ HDRI 环境贴图加载成功:', url);
  }

  /**
   * 设置 HDRI 跨 phase 过渡模式（由 TodModule.init 按配置调用）。
   * @throws Error 若 hdriModule 未注册
   */
  setTransitionMode(ctx: EngineContext, mode: 'none' | 'intensity'): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    getModule<HdriState>(ctx, hdriModule).transitionMode = mode;
  }

  /**
   * 设置 HDRI 过渡时长（秒）。
   * @throws Error 若 hdriModule 未注册
   */
  setTransitionDuration(ctx: EngineContext, seconds: number): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    getModule<HdriState>(ctx, hdriModule).transitionDurationSec = Math.max(0, seconds);
  }

  /**
   * 设置 intensity 过渡的最暗点系数 swapAlpha（0~1，由 TodModule.init 按配置调用）。
   *
   * 过渡中点 environmentIntensity 只降到 alpha×target（并在此换图），而非降到 0；
   * 越小越暗（换图越不易察觉），越大越亮（金属物体不易变暗，但换图 pop 越明显）。clamp 到 [0,1]。
   * @throws Error 若 hdriModule 未注册
   */
  setTransitionSwapAlpha(ctx: EngineContext, alpha: number): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    getModule<HdriState>(ctx, hdriModule).swapAlpha = Math.max(0, Math.min(1, alpha));
  }

  /**
   * 设置 intensity 过渡的补偿环境光系数（由 TodModule.init 按配置调用）。
   *
   * 峰值补偿强度 = factor × 目标 environmentIntensity（落在 IBL 最暗的中点时刻）；
   * factor <= 0 关闭补偿（不创建补偿光）。
   * @throws Error 若 hdriModule 未注册
   */
  setTransitionAmbientCompensation(ctx: EngineContext, factor: number): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    getModule<HdriState>(ctx, hdriModule).compFactor = Math.max(0, factor);
  }

  /**
   * 懒创建补偿环境光并加入 scene（v2.2.0）。
   *
   * compFactor <= 0 时不创建（补偿关闭）。补偿光空闲时 intensity=0，对画面零影响；
   * 多盏 AmbientLight 在 three 中汇总进单个 ambientLightColor uniform，增删不触发 shader 重编译。
   */
  private ensureCompLight(scene: THREE.Scene, state: HdriState): void {
    if (state.compFactor <= 0) return;
    if (!state.compLight) {
      const light = new THREE.AmbientLight(0xffffff, 0);
      light.name = 'HdriTransitionCompensation';
      state.compLight = light;
      scene.add(light);
    }
  }

  /**
   * 立即收尾进行中的 intensity 过渡（被新过渡打断 / cleanup 时调用）：
   * 完成中点 swap（若未 swap）、把强度拉回目标值、dispose 旧贴图、清空过渡态。
   */
  private finalizeTransition(ctx: EngineContext): void {
    const state = getModule<HdriState>(ctx, hdriModule);
    const tr = state.transition;
    if (!tr) return;
    try {
      const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
      if (!tr.swapped) {
        scene.environment = tr.pendingTexture;
        if (tr.applyBackground) {
          scene.background = tr.pendingTexture;
          scene.backgroundBlurriness = tr.backgroundBlurriness;
          scene.backgroundIntensity = tr.backgroundIntensity;
        }
      }
      scene.environmentIntensity = state.baseIntensity;
      // v2.2.0：收尾时补偿光归零（环境强度已拉回 base，无需再补）
      if (state.compLight) state.compLight.intensity = 0;
      state.environment = tr.pendingTexture;
      if (tr.prevTexture && tr.prevTexture !== tr.pendingTexture) {
        tr.prevTexture.dispose();
      }
    } catch {
      // renderer state 不可达，忽略
    }
    state.transition = null;
  }

  /**
   * Debug 路径加载 HDR（DebugPanel 用户上传或默认示例）
   *
   * 支持 RGBE (.hdr), UltraHDR (.hdr.jpg) 和 FastHDR (.ktx2) 格式
   *
   * @param url 可选的 HDR 图片 URL，默认使用内置测试图片
   * @param fileName 可选的文件名，用于判断文件类型（当 URL 是 blob URL 时需要提供）
   * @throws Error 若 hdriModule 未注册
   */
  async loadDebugUltraHDR(ctx: EngineContext, url?: string, fileName?: string): Promise<void> {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const state = getModule<HdriState>(ctx, hdriModule);
    const { scene, renderer } = getModule<RendererModuleState>(ctx, rendererModule);

    // 保存原始背景和环境设置（仅首次 Debug 加载时）
    if (state.originalBackground === null && state.originalEnvironment === null) {
      state.originalBackground = scene.background as THREE.Color | THREE.Texture | null;
      state.originalEnvironment = scene.environment;
    }

    // 默认使用 three.js 官方示例中的测试图片
    const hdrUrl = url || 'https://threejs.org/examples/textures/equirectangular/spruit_sunrise_2k.hdr.jpg';

    // 使用文件名或 URL 来判断格式（优先使用文件名，因为 blob URL 不包含后缀）
    const identifierForFormat = (fileName || hdrUrl).toLowerCase();

    let texture: THREE.Texture;
    if (identifierForFormat.endsWith('.ktx2')) {
      console.log(`⚡ 开始加载 FastHDR 环境贴图: ${hdrUrl}`);
      texture = await this.loadFastHDR(hdrUrl, renderer);
    } else if (identifierForFormat.endsWith('.hdr')) {
      console.log(`🌄 开始加载 RGBE HDR 环境贴图: ${hdrUrl}`);
      texture = await this.loadRGBEHDR(hdrUrl);
    } else {
      console.log(`🌅 开始加载 UltraHDR 环境贴图: ${hdrUrl}`);
      texture = await this.loadUltraHDR(hdrUrl);
    }

    // 保存纹理引用（替代原 scene-manager.debugUltraHDRTexture）
    state.debugTexture = texture;
    // 应用到场景
    scene.background = texture;
    scene.environment = texture;

    console.log('✅ Debug HDR 环境贴图加载成功');
  }

  /**
   * 移除 Debug HDR 环境贴图，恢复原始设置
   *
   * @throws Error 若 hdriModule 未注册
   */
  removeDebugUltraHDR(ctx: EngineContext): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const state = getModule<HdriState>(ctx, hdriModule);
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);

    // 恢复原始背景和环境设置
    if (state.originalBackground !== null || state.originalEnvironment !== null) {
      scene.background = state.originalBackground;
      scene.environment = state.originalEnvironment;
      state.originalBackground = null;
      state.originalEnvironment = null;
    }

    // 清理 Debug 纹理
    if (state.debugTexture) {
      state.debugTexture.dispose();
      state.debugTexture = null;
    }

    console.log('✅ Debug HDR 环境贴图已卸载，恢复原始设置');
  }

  /**
   * 直接注入外部环境贴图到 scene.environment（v2.6.0，Phase 2.2 renderEnvMap 通道）。
   *
   * 绕开文件 loader，供 GaussianEnvMapModule 把 Spark renderEnvMap 烘焙的程序化天空贴图注入为 IBL。
   * 按用户约定**只改 scene.environment**（不做逐材质 recurseSetEnvMap）：所有 PBR 材质经 scene.environment 统一反射。
   * 强度沿用当前 baseIntensity（由 TOD applyTime 按时间曲线驱动），本方法不改 environmentIntensity。
   * 注入新贴图前 dispose 本模块持有的上一张贴图，避免多次烘焙累积显存。
   *
   * @throws Error 若 hdriModule 未注册
   */
  setEnvironmentTexture(ctx: EngineContext, texture: THREE.Texture): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const state = getModule<HdriState>(ctx, hdriModule);
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);

    // 释放上一张本模块持有的贴图（renderEnvMap 模式与 hdriUrls 互斥，state.environment 仅持烘焙贴图）
    if (state.environment && state.environment !== texture) {
      try {
        state.environment.dispose();
      } catch {
        // ignore
      }
    }
    scene.environment = texture;
    state.environment = texture;
    if (state.backgroundEnabled) {
      scene.background = texture;
    }
  }

  /**
   * 设置环境光强度（v2.5.0：写入 IBL 基准值 baseIntensity）。
   *
   * - 无过渡进行时：直接应用到 scene.environmentIntensity。
   * - 过渡进行中：仅更新 base，实际 environmentIntensity 由 update 按 base × dip 叠加，
   *   避免覆盖正在进行的淡入淡出（TOD applyTime 每帧驱动 base 时也走此路径）。
   *
   * @param intensity 环境光强度（0-2，默认 1.0）
   * @throws Error 若 hdriModule 未注册
   */
  setEnvironmentIntensity(ctx: EngineContext, intensity: number): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const state = getModule<HdriState>(ctx, hdriModule);
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
    state.baseIntensity = intensity;
    if (!state.transition) {
      scene.environmentIntensity = intensity;
    }
  }

  /**
   * 获取当前环境光强度
   *
   * @throws Error 若 hdriModule 未注册
   */
  getEnvironmentIntensity(ctx: EngineContext): number {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
    return scene.environmentIntensity;
  }

  /**
   * 设置是否显示 HDRI 背景
   *
   * @param show 是否显示背景
   * @throws Error 若 hdriModule 未注册
   */
  setHDRIBackground(ctx: EngineContext, show: boolean): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const state = getModule<HdriState>(ctx, hdriModule);
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);

    // v2.4.0：持久化开关 —— 后续 loadHDRI / 跨 phase 过渡都会据此决定是否同步背景
    state.backgroundEnabled = show;

    if (show) {
      // 优先使用 Debug 纹理，其次使用当前环境贴图
      if (state.debugTexture) {
        scene.background = state.debugTexture;
      } else if (scene.environment) {
        scene.background = scene.environment;
      }
    } else {
      scene.background = null;
    }
  }

  /**
   * 获取是否显示 HDRI 背景（v2.4.0：返回持久开关状态）。
   *
   * @throws Error 若 hdriModule 未注册
   */
  isHDRIBackgroundEnabled(ctx: EngineContext): boolean {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    return getModule<HdriState>(ctx, hdriModule).backgroundEnabled;
  }

  /**
   * 设置背景模糊度
   *
   * @param blurriness 模糊度（0-1）
   * @throws Error 若 hdriModule 未注册
   */
  setBackgroundBlurriness(ctx: EngineContext, blurriness: number): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
    scene.backgroundBlurriness = blurriness;
  }

  /**
   * 获取当前背景模糊度
   *
   * @throws Error 若 hdriModule 未注册
   */
  getBackgroundBlurriness(ctx: EngineContext): number {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
    return scene.backgroundBlurriness;
  }

  /**
   * 设置背景强度
   *
   * @param intensity 背景强度（0-2，默认 1.0）
   * @throws Error 若 hdriModule 未注册
   */
  setBackgroundIntensity(ctx: EngineContext, intensity: number): void {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
    scene.backgroundIntensity = intensity;
  }

  /**
   * 获取当前背景强度
   *
   * @throws Error 若 hdriModule 未注册
   */
  getBackgroundIntensity(ctx: EngineContext): number {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
    return scene.backgroundIntensity;
  }

  /**
   * 获取配置中的 HDRI 配置（init 时从 configManager 缓存）
   *
   * @throws Error 若 hdriModule 未注册
   */
  getHDRIConfig(ctx: EngineContext): HDRIConfig | undefined {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const state = getModule<HdriState>(ctx, hdriModule);
    return state.config;
  }

  /**
   * 检查是否已加载 HDRI 环境（配置加载或 Debug 加载）
   *
   * @throws Error 若 hdriModule 未注册
   */
  hasHDRIEnvironment(ctx: EngineContext): boolean {
    assertModuleRegistered(ctx, this, 'lighting.hdri');
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);
    return scene.environment !== null;
  }

  // ==================== 内部辅助（3 个 private loader，Promise 化） ====================

  /**
   * 使用 RGBELoader 加载标准 .hdr 格式的环境贴图
   */
  private loadRGBEHDR(hdrUrl: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      const loader = new RGBELoader();
      loader.setDataType(THREE.HalfFloatType);
      loader.load(
        hdrUrl,
        (texture) => {
          texture.mapping = THREE.EquirectangularReflectionMapping;
          texture.needsUpdate = true;
          resolve(texture);
        },
        (progress) => {
          if (progress.lengthComputable) {
            const percent = ((progress.loaded / progress.total) * 100).toFixed(1);
            console.log(`📦 RGBE HDR 加载进度: ${percent}%`);
          }
        },
        (error) => {
          console.error('❌ RGBE HDR 加载失败:', error);
          reject(error);
        },
      );
    });
  }

  /**
   * 使用 UltraHDRLoader 加载 HDR JPEG 格式的环境贴图
   */
  private loadUltraHDR(hdrUrl: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      const loader = new UltraHDRLoader();
      loader.setDataType(THREE.HalfFloatType);
      loader.load(
        hdrUrl,
        (texture) => {
          texture.mapping = THREE.EquirectangularReflectionMapping;
          texture.needsUpdate = true;
          resolve(texture);
        },
        (progress) => {
          if (progress.lengthComputable) {
            const percent = ((progress.loaded / progress.total) * 100).toFixed(1);
            console.log(`📦 UltraHDR 加载进度: ${percent}%`);
          }
        },
        (error) => {
          console.error('❌ UltraHDR 加载失败:', error);
          reject(error);
        },
      );
    });
  }

  /**
   * 使用 KTX2Loader 加载 FastHDR 格式的环境贴图
   */
  private loadFastHDR(hdrUrl: string, renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      const loader = new KTX2Loader();
      loader.setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/libs/basis/');
      loader.detectSupport(renderer);
      loader.load(
        hdrUrl,
        (texture) => {
          // FastHDR 使用 CubeUVReflectionMapping
          texture.mapping = THREE.CubeUVReflectionMapping;
          texture.needsUpdate = true;
          resolve(texture);
        },
        (progress) => {
          if (progress.lengthComputable) {
            const percent = ((progress.loaded / progress.total) * 100).toFixed(1);
            console.log(`📦 FastHDR 加载进度: ${percent}%`);
          }
        },
        (error) => {
          console.error('❌ FastHDR 加载失败:', error);
          reject(error);
        },
      );
    });
  }

  /**
   * cleanup 辅助：清理 scene.environment / scene.background 引用 + dispose textures
   *
   * 由 init-cleanup 调用；调用前假设 hdriModule state 仍存在（WebEngine unregister 链路）
   */
  private cleanupScene(ctx: EngineContext): void {
    const state = getModule<HdriState>(ctx, hdriModule);
    const { scene } = getModule<RendererModuleState>(ctx, rendererModule);

    // 收尾进行中的过渡：未 swap 的 pendingTexture 需 dispose（避免泄漏）
    if (state.transition) {
      if (!state.transition.swapped) {
        try {
          state.transition.pendingTexture.dispose();
        } catch {
          // ignore
        }
      }
      state.transition = null;
    }

    // 清空 scene 引用（避免与其他模块 dispose 时序冲突）
    if (scene.environment === state.environment || scene.environment === state.debugTexture) {
      scene.environment = null;
    }
    if (scene.background === state.environment || scene.background === state.debugTexture) {
      scene.background = null;
    }

    // dispose textures
    state.environment?.dispose();
    state.debugTexture?.dispose();
    state.environment = null;
    state.debugTexture = null;
    state.originalBackground = null;
    state.originalEnvironment = null;

    // v2.2.0：移除补偿环境光（AmbientLight 无 GPU 资源，无需 dispose）
    if (state.compLight) {
      scene.remove(state.compLight);
      state.compLight = null;
    }
  }
}

// ======================== 模块单例导出（ADR-1 全局单例范式） ========================

/**
 * HdriModule 全局单例
 *
 * 使用方式：
 * - 由 LightModule.init 按 `lighting.hdri` 字段存在性决策 register（DA-7 A 方案）
 * - 外部调用方（DebugPanel 等）通过 `hdriModule.xxx(sceneManager.ctx, ...)` 实例方法调用（v2.0.0 起）
 */
export const hdriModule = new HdriModule();
