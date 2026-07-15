/**
 * @changelog
 * | 版本   | 变更说明                                                                                           | 关联                                                                           |
 * | v0.1.0 | 骨架：SkyModule class 实现 IEngineModule<SkyState>；D-5 含 sun DirectionalLight；create/init 占位    | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.3 ADR-4/D-5 |
 * | v1.0.0 | B4 业务实现：create 按 lighting.sky 全字段配置 + sun 子配置；init 挂载 sky+sun 到 lightGroup + 首次 recomputeSunPosition；10 静态 API 全部 throw 风格护栏；setElevation/setAzimuth/updateUniforms 内联触发 recomputeSunPosition；按需重算 sun.position（ADR-4） | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.3 ADR-4/D-5/D-8 |
 * | v1.1.0 | Phase1 阴影架构：SkySun 默认启用 castShadow 并补齐 shadow map/camera/bias 参数 | REQ: 20260519-light-shadow-phase1 TECH: phase-1 plan §关键设计 |
 * | v1.2.0 | Phase4：SkySun 阴影参数接入 resolveShadowConfig，支持 sky.sun.shadow 与全局 default* | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * | v1.3.0 | TOD Phase1 修复：克隆 SkyShader 注入 showSunDisc 开关（视觉太阳圆盘显隐，片元一处改动）+ 云五参数占位 uniform（cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation，无 GLSL）；SkySun.visible 独立显隐；新增 setShowSunDisc/setSunLightVisible/setCloud* API；updateUniforms/getUniforms 全量化 | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §4 §5 |
 * | v1.4.0 | 方案A：改用 vendored 新版 Sky（./sky-shader，原生 fbm 云 + showSunDisc + time uniform）。删除 patchSkyMaterial 的 fragmentShader 注入（showSunDisc 改用原生 uniform），改为 applyExtendedUniforms 只写初始值；云五参数从「占位无效果」升级为真实出云；新增 update 推进 time uniform 驱动云漂移（cloudSpeed 生效） | REQ: 20260612-sky-vendor-clouds |
 * | v1.5.0 | 新增 setSkyVisible API（程序化天空穹顶 mesh 显隐）：供 TOD 开启 hdriAsBackground 时隐藏 Sky 穹顶，露出 HDRI 背景（否则穹顶完全遮挡 scene.background） | REQ: 20260612-hdri-as-background-toggle |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import { Sky } from './sky-shader';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { SkyState, SkyShaderUniforms, LightState } from '../types';
import type { ColorValue, LightingConfig, SkyConfig } from '../../../../../types/gs';
import { lightModule } from '../light-module';
import { parseColor } from '../color-utils';
import { resolveShadowConfig } from '../shadow/resolve-shadow-config';

// ======================== 内部工具 ========================

/**
 * 从球坐标重算 sun.position（按需重算 — ADR-4）。
 *
 * - phi   = 90 - elevation（°）
 * - theta = azimuth（°）
 * 同步写入 uniforms.sunPosition 和 sky.material.uniforms.sunPosition.value、sun.position。
 */
function recomputeSunPosition(uniforms: SkyShaderUniforms, sky: Sky, sun: THREE.DirectionalLight): void {
  const phi = THREE.MathUtils.degToRad(90 - uniforms.elevation);
  const theta = THREE.MathUtils.degToRad(uniforms.azimuth);
  uniforms.sunPosition.setFromSphericalCoords(1, phi, theta);

  sky.material.uniforms.sunPosition.value.copy(uniforms.sunPosition);
  // sun 实际放远一点（4 万），方向与 sunPosition 一致即可（DirectionalLight 不依赖距离，仅方向）
  sun.position.copy(uniforms.sunPosition).multiplyScalar(40000);
}

/**
 * 将 SkyShaderUniforms 中的大气参数同步到 sky.material.uniforms。
 * 不含 sunPosition（由 recomputeSunPosition 同步）。
 */
function syncAtmosphere(uniforms: SkyShaderUniforms, sky: Sky): void {
  const u = sky.material.uniforms;
  u.turbidity.value = uniforms.turbidity;
  u.rayleigh.value = uniforms.rayleigh;
  u.mieCoefficient.value = uniforms.mieCoefficient;
  u.mieDirectionalG.value = uniforms.mieDirectionalG;
}

/** 云参数 uniform 键集合（v1.4.0；由 vendored Sky 原生 fbm 云 GLSL 消费） */
type CloudUniformKey = 'cloudScale' | 'cloudSpeed' | 'cloudCoverage' | 'cloudDensity' | 'cloudElevation';

/**
 * 写入扩展 uniform 初始值（v1.4.0）：showSunDisc + 云五参数。
 *
 * vendored Sky（./sky-shader）的 ShaderMaterial 已原生克隆出 showSunDisc、cloud 五参数、time 等 uniform，
 * 此处仅把内部快照（来自 lighting.sky 配置）写入对应 uniform.value，**不改动 fragmentShader 文本、无需重编译**。
 */
function applyExtendedUniforms(sky: Sky, uniforms: SkyShaderUniforms): void {
  const u = sky.material.uniforms;
  if (u.showSunDisc) u.showSunDisc.value = uniforms.showSunDisc ? 1.0 : 0.0;
  if (u.cloudScale) u.cloudScale.value = uniforms.cloudScale;
  if (u.cloudSpeed) u.cloudSpeed.value = uniforms.cloudSpeed;
  if (u.cloudCoverage) u.cloudCoverage.value = uniforms.cloudCoverage;
  if (u.cloudDensity) u.cloudDensity.value = uniforms.cloudDensity;
  if (u.cloudElevation) u.cloudElevation.value = uniforms.cloudElevation;
}

/**
 * 写入云 uniform（同步内部快照 + shader uniform）。
 */
function writeCloudUniform(state: SkyState, key: CloudUniformKey, value: number): void {
  state.uniforms[key] = value;
  const u = state.sky.material.uniforms;
  if (u[key]) u[key].value = value;
}

// ======================== SkyModule（天空子模块） ========================

/**
 * SkyModule — Three.js Sky shader 子模块（v1.0.0 — B4 业务实现）
 *
 * 设计说明（§3.3.3 / ADR-4 / D-5）：
 * - `create` 中同时 `new Sky()` 与 `new THREE.DirectionalLight(sun)`，position 强制由 elevation/azimuth 换算
 * - 不实现 `update` — sun.position 仅在 setElevation/setAzimuth/updateUniforms 时重算（按需重算）
 *
 * 静态 API（D-8 throw 风格护栏 — assertModuleRegistered 仅 Light 子模块接入，ADR-2）：
 * - 大气：setTurbidity / setRayleigh / setMieCoefficient / setMieDirectionalG
 * - 太阳方向：setElevation / setAzimuth（两者均触发 recomputeSunPosition）
 * - 批量：updateUniforms(partial) / getUniforms()
 * - 太阳光（D-5 sun 子模型）：setSunColor / setSunIntensity
 */
export class SkyModule implements IEngineModule<SkyState> {
  readonly name = 'sky';

  /** priority=62：紧跟 ambientModule(61) 之后 */
  readonly priority = 62;

  /**
   * create — 构造 Sky shader + 跟随太阳光，并按 lighting.sky 配置覆盖所有 uniforms 与 sun。
   *
   * 默认值与原 sceneManager.setupSky / SkyConfig 注释保持一致：
   * - turbidity=10, rayleigh=3, mieCoefficient=0.005, mieDirectionalG=0.7
   * - elevation=2°, azimuth=180°
   * - sun.color=0xffffff, sun.intensity=1
   *
   * 注意：仅 create 阶段构造对象与初始化数值，sun.position 的同步留给 init 完成
   *      （sky.material.uniforms 的 sunPosition 也是同样在 init 阶段首次同步）。
   */
  create(ctx: EngineContext, _loader: ModuleLoader): SkyState {
    const lighting = ctx.configManager.getLightingConfig() as LightingConfig | undefined;
    const skyCfg: SkyConfig | undefined = lighting?.sky;

    // Sky shader（覆盖半径 450000，与旧实现一致）
    const sky = new Sky();
    sky.scale.setScalar(450000);
    sky.name = 'Sky';

    // uniforms 内部快照（用配置覆盖默认值）
    const uniforms: SkyShaderUniforms = {
      turbidity: skyCfg?.turbidity ?? 10,
      rayleigh: skyCfg?.rayleigh ?? 3,
      mieCoefficient: skyCfg?.mieCoefficient ?? 0.005,
      mieDirectionalG: skyCfg?.mieDirectionalG ?? 0.7,
      elevation: skyCfg?.elevation ?? 2,
      azimuth: skyCfg?.azimuth ?? 180,
      sunPosition: new THREE.Vector3(),
      // v1.3.0：太阳圆盘显隐（默认 true）+ 云五参数占位
      showSunDisc: skyCfg?.showSunDisc ?? true,
      cloudScale: skyCfg?.cloudScale ?? 0.0002,
      cloudSpeed: skyCfg?.cloudSpeed ?? 0.0001,
      cloudCoverage: skyCfg?.cloudCoverage ?? 0.4,
      cloudDensity: skyCfg?.cloudDensity ?? 0.4,
      cloudElevation: skyCfg?.cloudElevation ?? 0.5,
    };

    // 立即把大气参数同步到 sky.material.uniforms
    syncAtmosphere(uniforms, sky);
    // v1.4.0：写入扩展 uniform 初始值（showSunDisc + 云五参数；vendored Sky 已原生声明，无需改 shader）
    applyExtendedUniforms(sky, uniforms);

    // 跟随 sun 的 DirectionalLight（D-5）
    // 注意：position 字段被忽略（始终由 elevation/azimuth 计算），仅取 color/intensity/visible
    const sunColor = parseColor(skyCfg?.sun?.color, 0xffffff);
    const sunIntensity = skyCfg?.sun?.intensity ?? 1;
    const sun = new THREE.DirectionalLight(sunColor, sunIntensity);
    sun.name = 'SkySun';
    // v1.3.0：SkySun 平行光显隐（默认 true，独立于视觉太阳圆盘）
    sun.visible = skyCfg?.sun?.visible ?? true;
    const resolvedSunShadow = resolveShadowConfig(lighting?.shadow, skyCfg?.sun?.shadow, {
      defaultEnabled: true,
      defaultCamera: {
        left: -30,
        right: 30,
        top: 30,
        bottom: -30,
        near: 0.5,
        far: 100,
      },
    });
    sun.castShadow = resolvedSunShadow.enabled;
    sun.shadow.mapSize.set(resolvedSunShadow.mapSize, resolvedSunShadow.mapSize);
    sun.shadow.camera.left = resolvedSunShadow.camera.left;
    sun.shadow.camera.right = resolvedSunShadow.camera.right;
    sun.shadow.camera.top = resolvedSunShadow.camera.top;
    sun.shadow.camera.bottom = resolvedSunShadow.camera.bottom;
    sun.shadow.camera.near = resolvedSunShadow.camera.near;
    sun.shadow.camera.far = resolvedSunShadow.camera.far;
    sun.shadow.bias = resolvedSunShadow.bias;
    sun.shadow.normalBias = resolvedSunShadow.normalBias;

    return { sky, sun, uniforms };
  }

  /**
   * init — 挂载 sky+sun 到 LightState.lightGroup；首次 recomputeSunPosition 同步 sun.position 与 shader uniforms.sunPosition。
   *
   * @returns cleanup：从 lightGroup 移除 sky/sun，并 dispose sky 的 GPU 资源
   */
  init(context: EngineContext): () => void {
    const state = getModule<SkyState>(context, skyModule);
    const { lightGroup } = getModule<LightState>(context, lightModule);

    lightGroup.add(state.sky);
    lightGroup.add(state.sun);

    // 首次同步太阳方向（uniforms.sunPosition + shader uniforms + sun.position）
    recomputeSunPosition(state.uniforms, state.sky, state.sun);

    console.log(
      `[SkyModule] init done: turbidity=${state.uniforms.turbidity}, rayleigh=${state.uniforms.rayleigh}, ` +
        `elevation=${state.uniforms.elevation}°, azimuth=${state.uniforms.azimuth}°`,
    );

    return () => {
      lightGroup.remove(state.sky);
      lightGroup.remove(state.sun);
      // sky 持有 ShaderMaterial / BoxGeometry，需 dispose；sun 是普通 DirectionalLight 无需 dispose
      state.sky.geometry.dispose();
      (state.sky.material as THREE.Material).dispose();
    };
  }

  /**
   * update — 推进云动画 time uniform（v1.4.0）。
   *
   * sun.position 仍按需重算（ADR-4，仅在 setter 内）；此处仅每帧自增 time，
   * 供 vendored Sky 的 fbm 云按 cloudSpeed 漂移（cloudCoverage=0 时云块不渲染，仍为零开销级别）。
   */
  update(deltaTime: number, context: EngineContext): void {
    let state: SkyState;
    try {
      state = getModule<SkyState>(context, skyModule);
    } catch {
      return; // 模块未注册 / 已 dispose
    }
    const u = state.sky.material.uniforms;
    if (u.time) u.time.value += deltaTime;
  }

  /**
   * dispose — removeModuleState（lightGroup 移除 + GPU dispose 由 init-cleanup 处理）
   */
  dispose(context: EngineContext): void {
    removeModuleState(context, skyModule);
  }

  // ==================== 实例方法 API（D-8：assertModuleRegistered 护栏） ====================

  // ---------- 大气参数 ----------

  /**
   * 设置天空浑浊度（0-20）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setTurbidity(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.uniforms.turbidity = Math.max(0, Math.min(20, value));
    state.sky.material.uniforms.turbidity.value = state.uniforms.turbidity;
  }

  /**
   * 设置瑞利散射系数（0-4）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setRayleigh(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.uniforms.rayleigh = Math.max(0, Math.min(4, value));
    state.sky.material.uniforms.rayleigh.value = state.uniforms.rayleigh;
  }

  /**
   * 设置米氏散射系数（0-0.1）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setMieCoefficient(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.uniforms.mieCoefficient = Math.max(0, Math.min(0.1, value));
    state.sky.material.uniforms.mieCoefficient.value = state.uniforms.mieCoefficient;
  }

  /**
   * 设置米氏方向性（0-1）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setMieDirectionalG(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.uniforms.mieDirectionalG = Math.max(0, Math.min(1, value));
    state.sky.material.uniforms.mieDirectionalG.value = state.uniforms.mieDirectionalG;
  }

  // ---------- 太阳方向（联动 recomputeSunPosition） ----------

  /**
   * 设置太阳高度角（0-90°），同时重算 sun.position 与 shader sunPosition。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setElevation(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.uniforms.elevation = Math.max(0, Math.min(90, value));
    recomputeSunPosition(state.uniforms, state.sky, state.sun);
  }

  /**
   * 设置太阳方位角（-180°~180°），同时重算 sun.position 与 shader sunPosition。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setAzimuth(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.uniforms.azimuth = Math.max(-180, Math.min(180, value));
    recomputeSunPosition(state.uniforms, state.sky, state.sun);
  }

  // ---------- 批量 / 读取 ----------

  /**
   * 批量更新 uniforms（partial）。任一大气字段会同步到 shader；
   * 任一 elevation/azimuth 字段变化会触发 recomputeSunPosition。
   *
   * @param partial 任意字段子集（不含 sunPosition — 由 elevation/azimuth 决定）
   * @throws Error 若 skyModule 未注册（D-8）
   */
  updateUniforms(ctx: EngineContext, partial: Partial<Omit<SkyShaderUniforms, 'sunPosition'>>): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    let sunDirChanged = false;

    if (partial.turbidity !== undefined) state.uniforms.turbidity = partial.turbidity;
    if (partial.rayleigh !== undefined) state.uniforms.rayleigh = partial.rayleigh;
    if (partial.mieCoefficient !== undefined) state.uniforms.mieCoefficient = partial.mieCoefficient;
    if (partial.mieDirectionalG !== undefined) state.uniforms.mieDirectionalG = partial.mieDirectionalG;
    if (partial.elevation !== undefined) {
      state.uniforms.elevation = partial.elevation;
      sunDirChanged = true;
    }
    if (partial.azimuth !== undefined) {
      state.uniforms.azimuth = partial.azimuth;
      sunDirChanged = true;
    }
    // v1.3.0：太阳圆盘显隐 + 云五参数占位（批量入口同样支持）
    if (partial.showSunDisc !== undefined) this.setShowSunDisc(ctx, partial.showSunDisc);
    if (partial.cloudScale !== undefined) writeCloudUniform(state, 'cloudScale', partial.cloudScale);
    if (partial.cloudSpeed !== undefined) writeCloudUniform(state, 'cloudSpeed', partial.cloudSpeed);
    if (partial.cloudCoverage !== undefined) writeCloudUniform(state, 'cloudCoverage', partial.cloudCoverage);
    if (partial.cloudDensity !== undefined) writeCloudUniform(state, 'cloudDensity', partial.cloudDensity);
    if (partial.cloudElevation !== undefined) writeCloudUniform(state, 'cloudElevation', partial.cloudElevation);

    syncAtmosphere(state.uniforms, state.sky);
    if (sunDirChanged) recomputeSunPosition(state.uniforms, state.sky, state.sun);
  }

  /**
   * 读取当前 uniforms 快照（深拷贝防止外部直接改内部状态）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  getUniforms(ctx: EngineContext): SkyShaderUniforms {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    return {
      turbidity: state.uniforms.turbidity,
      rayleigh: state.uniforms.rayleigh,
      mieCoefficient: state.uniforms.mieCoefficient,
      mieDirectionalG: state.uniforms.mieDirectionalG,
      elevation: state.uniforms.elevation,
      azimuth: state.uniforms.azimuth,
      sunPosition: state.uniforms.sunPosition.clone(),
      showSunDisc: state.uniforms.showSunDisc,
      cloudScale: state.uniforms.cloudScale,
      cloudSpeed: state.uniforms.cloudSpeed,
      cloudCoverage: state.uniforms.cloudCoverage,
      cloudDensity: state.uniforms.cloudDensity,
      cloudElevation: state.uniforms.cloudElevation,
    };
  }

  // ---------- 太阳圆盘 / 平行光显隐（v1.3.0） ----------

  /**
   * 设置视觉太阳圆盘显隐（克隆版 SkyShader 的 showSunDisc uniform）。
   * 关闭后大气散射仍在、仅圆盘高光消失；独立于 SkySun 平行光打光。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setShowSunDisc(ctx: EngineContext, on: boolean): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.uniforms.showSunDisc = on;
    const u = (state.sky.material as THREE.ShaderMaterial).uniforms;
    if (u.showSunDisc) u.showSunDisc.value = on ? 1.0 : 0.0;
  }

  /**
   * 设置 SkySun 平行光（DirectionalLight）显隐。
   * 关闭后停止打光与投影，但视觉太阳圆盘仍可独立存在；不改动 castShadow / shadow camera 配置。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setSunLightVisible(ctx: EngineContext, on: boolean): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.sun.visible = on;
  }

  /**
   * 设置程序化天空穹顶（Sky dome mesh）显隐（v1.5.0）。
   *
   * 关闭后整片程序化天空（含太阳圆盘）不再绘制，露出其后的 `scene.background`（如 HDRI 背景）；
   * SkySun 平行光与大气 uniform 不受影响。TOD 模式开启 hdriAsBackground 时由 TodModule 调用关闭，
   * 让 HDRI 充当可见天空背景（否则 Sky 穹顶会完全遮挡 scene.background）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setSkyVisible(ctx: EngineContext, on: boolean): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.sky.visible = on;
  }

  /**
   * 读取 SkySun 平行光当前显隐状态。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  isSunLightVisible(ctx: EngineContext): boolean {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    return getModule<SkyState>(ctx, skyModule).sun.visible;
  }

  // ---------- 云五参数（v1.4.0；由 vendored Sky 原生 fbm 云 GLSL 消费，真实出云） ----------

  /**
   * 设置云噪声尺度（越小云团越大/越稀疏）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setCloudScale(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    writeCloudUniform(getModule<SkyState>(ctx, skyModule), 'cloudScale', value);
  }

  /**
   * 设置云流动速度（配合每帧推进的 time uniform 产生漂移；0=静止）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setCloudSpeed(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    writeCloudUniform(getModule<SkyState>(ctx, skyModule), 'cloudSpeed', value);
  }

  /**
   * 设置云覆盖度（0=无云，越大云越多）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setCloudCoverage(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    writeCloudUniform(getModule<SkyState>(ctx, skyModule), 'cloudCoverage', value);
  }

  /**
   * 设置云浓度（云与天空混合权重，越大越不透明）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setCloudDensity(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    writeCloudUniform(getModule<SkyState>(ctx, skyModule), 'cloudDensity', value);
  }

  /**
   * 设置云高度（影响云投影平面与地平线淡出）。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setCloudElevation(ctx: EngineContext, value: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    writeCloudUniform(getModule<SkyState>(ctx, skyModule), 'cloudElevation', value);
  }

  // ---------- 太阳光（D-5 sun 子模型） ----------

  /**
   * 设置太阳光颜色。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setSunColor(ctx: EngineContext, color: ColorValue): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.sun.color.setHex(parseColor(color, 0xffffff));
  }

  /**
   * 设置太阳光强度。
   * @throws Error 若 skyModule 未注册（D-8）
   */
  setSunIntensity(ctx: EngineContext, intensity: number): void {
    assertModuleRegistered(ctx, this, 'lighting.sky');
    const state = getModule<SkyState>(ctx, skyModule);
    state.sun.intensity = intensity;
  }
}

// ======================== 模块单例导出 ========================

export const skyModule = new SkyModule();
