/**
 * @changelog
 * | 版本   | 变更说明                                                                                        | 关联                                                                       |
 * | v0.1.0 | 骨架：LightModule class 实现 IEngineModule<LightState>；create/init/update/dispose 仅占位       | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.2 ADR-5 |
 * | v1.0.0 | B1+B6 业务实现：init 内挂载 lightGroup → RendererModule.state.scene + 按 lighting 子字段存在性串行 await register 4 子模块（ambient/sky/directional/cloud）；dispose 清理 lightGroup + removeModuleState | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §3.3.2 D-6/D-9 CORR-007 |
 * | v1.1.0 | BUG-002 修复：当 `lighting` 整体缺失或 `lighting.ambient` / `lighting.directional` 缺失时，仍 register ambient + directional 兜底（恢复旧 createDefaultDirectionalLights 兜底语义）；防止人物等 PBR 模型在无配置场景下因缺光全黑 | REQ: 20260427-light-ecs-module TECH: tech-design §3.3.2 / EVOL-20260427-002 |
 * | v1.2.0 | DEC-20260427-001 范围扩展：init 追加 2 子模块 register — hdriModule（lighting.hdri 字段存在即启用，优先级 59 先于 LightModule 保证 scene.environment 在光源前就绪）+ pointLightModule（lighting.points.length > 0 启用）；HDRI/PointLight 按字段决策（DA-7 A 方案），不走 BUG-002 兜底 | REQ: 20260427-light-ecs-module TECH: 04_design_tech-design.md §8 §9 DA-7 |
 * | v1.3.0 | Phase1 阴影架构：新增 shadowModule（priority 65）默认注册，提供统一阴影调试能力（ShadowCatcher + 接收模型入口） | REQ: 20260519-light-shadow-phase1 TECH: phase-1 plan §关键设计 |
 * | v1.4.0 | Phase3：按 lighting.shadow.followDirectional.enabled 注册跟随人物定向光子模块 | REQ: 20260520-light-shadow-phase3 TECH: phase-3 plan §4.4 |
 * | v1.5.0 | Phase4：新增 applyLightingConfig 运行时入口，支持全局阴影与 catcher 参数热更新 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §6 |
 * | v1.6.0 | TOD Phase1：按 lighting.timeOfDay 字段决策 register todModule（DA-7 A 方案，priority=70；先于 cloud(81)，晚于所有光照子模块） | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §关键设计 §1 |
 * | v1.7.0 | TOD 成为唯一真相源：timeOfDay 存在时 sky 强制注册（TOD 承担初始化）、hdri 改由 timeOfDay.hdriUrls 决策（忽略 lighting.hdri） | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §关键设计 §1 |
 * | v1.8.0 | TOD Phase1 修复：移除 Sprite 假云 cloudModule 注册分支（模块已删除）；lighting.cloud 改为打印一次 deprecation warn 并忽略 | REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §4 |
 * | v1.9.0 | TOD 模式跳过 3 盏兜底平行光：TOD 开启且未显式配置 lighting.directional 时不注册 directionalModule（避免与 SkySun 叠加重复打光）；显式配置或非 TOD 仍按原逻辑注册 | REQ: 20260612-tod-skip-directional-fallback |
 * | v1.10.0 | TOD Phase 2.1：TOD 模式下默认注册 gaussianTintModule（priority=71，gaussianTint !== false 即开启），打通高斯整体昼夜染色事件桥接 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 |
 * | v1.11.0 | TOD Phase 2.2：envMapMode='renderEnvMap' 时 hdri 改按 envMapMode 决策注册（忽略 hdriUrls，接收 renderEnvMap 注入）+ 注册 gaussianEnvMapModule（priority=72）打通 renderEnvMap 反射桥接 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * | v1.12.0 | 新增 timeOfDay.hdriEnable 开关（默认 true）：显式 false 时关闭 TOD IBL 通道——不注册 hdri / gaussianEnvMap，并主动清空 scene.environment（清除残留 renderEnvMap 烘焙贴图），环境光改由关键帧 AmbientLight 提供（随时段变化） | REQ: 20260612-tod-hdri-enable-toggle |
 * | v1.13.0 | lightMesh Phase1：按 lighting.lightMeshes?.length > 0 注册 lightMeshModule（priority=66，晚于 shadow，早于 tod），加载含光源信息的 GLB 并还原内嵌灯光 | REQ: 20260615-light-mesh-glb-phase1 TECH: lightmesh-glb-perf-tod-phased plan §Phase1 |
 * | v1.14.0 | lightMesh Phase2：按 lighting.lightCulling.enabled===true 注册 lightCullingModule（priority=68），以角色为中心做光源槽位裁剪 | REQ: 20260615-light-mesh-perf-phase2 TECH: lightmesh-glb-perf-tod-phased plan §Phase2 |
 * | v1.15.0 | lightMesh Phase3：按 timeOfDay 存在且 lighting.lightSchedules?.length>0 注册 lightScheduleModule（priority=73），定时开关灯 + intensity 淡入淡出；无 TOD 时打印 warn 忽略 | REQ: 20260615-light-mesh-tod-phase3 TECH: lightmesh-glb-perf-tod-phased plan §Phase3 |
 * | v1.16.0 | 新增 gaussianDynamicLightModule 注册：当 points/lightMeshes 命中 affectGaussian=true 时启用（priority=74，晚于裁剪与调度），驱动 Spark 高斯局部加光 | REQ: 20260615-lightmesh-pointlight-gaussian-dynamiclight |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { IEngineModule, EngineContext, ModuleLoader } from '../types/engine';
import { getModule, removeModuleState } from '../types/ecs';
import type { LightState } from './types';
import { rendererModule, type RendererModuleState } from '../renderer/renderer-module';
import { RendererConfig } from '../renderer/components/renderer-components';
import type { LightingConfig, ShadowMapType } from '../../../../types/gs';
import { ambientModule } from './ambient/ambient-module';
import { skyModule } from './sky/sky-module';
import { directionalModule } from './directional/directional-module';
import { followDirectionalShadowModule } from './directional/follow-directional-shadow-module';
import { hdriModule } from './hdri/hdri-module';
import { pointLightModule } from './point-light/point-light-module';
import { lightMeshModule } from './light-mesh/light-mesh-module';
import { lightCullingModule } from './light-culling/light-culling-module';
import { shadowModule } from './shadow/shadow-module';
import { todModule } from './tod/tod-module';
import { lightScheduleModule } from './tod/light-schedule-module';
import { gaussianTintModule } from './tod/gaussian-tint-module';
import { gaussianEnvMapModule } from './tod/gaussian-envmap-module';
import { gaussianDynamicLightModule } from './gaussian/gaussian-dynamic-light-module';

// ======================== LightModule（主模块） ========================

function mapShadowType(type: ShadowMapType | undefined): THREE.ShadowMapType {
  switch (type) {
    case 'PCF':
      return THREE.PCFShadowMap;
    case 'VSM':
      return THREE.VSMShadowMap;
    case 'Basic':
      return THREE.BasicShadowMap;
    case 'PCFSoft':
    default:
      return THREE.PCFSoftShadowMap;
  }
}

/**
 * 诊断：遍历 scene 列出所有光源（type/name/color/intensity/visible/castShadow）+ IBL 环境贴图状态。
 *
 * 用途：排查「角色 PBR 受光」与「高斯染色」亮度不一致时，确认有哪些光源在生效、哪些受 TOD 调制。
 * - 在 LightModule.init 末尾打印一次基线；
 * - 同时挂到 `globalThis.__todDumpLights()` 供运行时按需重复调用（如切到夜晚后再 dump）。
 */
function logSceneLights(scene: THREE.Scene, label: string): void {
  const lights: THREE.Light[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) lights.push(o as THREE.Light);
  });

  console.log(`[LightModule] 🔦 场景光源清单（${label}）— 共 ${lights.length} 盏：`);
  for (const l of lights) {
    const { color } = l as THREE.Light & { color?: THREE.Color };
    const colorHex = color ? `#${color.getHexString()}` : '(无 color)';
    const castShadow = (l as THREE.Light & { castShadow?: boolean }).castShadow ?? false;
    console.log(
      `  · ${l.type} "${l.name || '(未命名)'}" color=${colorHex} ` +
        `intensity=${l.intensity.toFixed(3)} visible=${l.visible} castShadow=${castShadow}`,
    );
  }

  // IBL 环境贴图（非 Light，但通过 scene.environment 影响所有 PBR 材质受光）
  const env = (scene as THREE.Scene & { environment?: THREE.Texture | null }).environment;
  const bg = scene.background;
  console.log(
    `  · IBL: scene.environment=${env ? env.name || '(已设置)' : 'null'} | ` +
      `scene.background=${bg ? '(已设置)' : 'null'}`,
  );
}

/**
 * LightModule — 灯光层主模块（v1.0.0 — B1+B6 业务实现）
 *
 * 职责（§3.3.2）：
 * - **create**：new THREE.Group() 作为 lightGroup 容器
 * - **init**：
 *   1. 挂载 lightGroup → RendererModule.state.scene
 *   2. 按 configManager.getLightingConfig() 子字段存在性，主动串行 await `engine.register` 4 个子模块：
 *      - lighting.ambient                → ambientModule       (priority 61)
 *      - lighting.sky                     → skyModule           (priority 62)
 *      - lighting.directional?.length > 0 → directionalModule   (priority 63)
 *      - lighting.cloud                   → cloudModule         (priority 81)
 *   3. 返回 cleanup：lightGroup 从 scene 移除（子模块自身的 cleanup 由 unregister 链路处理）
 * - **dispose**：lightGroup.clear() + removeModuleState
 *
 * 设计要点：
 * - 子模块按 priority 排序后顺序执行 update（60 → 61 → 62 → 63 → 81）
 * - 「字段存在性 = register 信号」语义（D-6）：未配置 lighting.cloud 即不 register cloudModule
 * - register 串行 await（CORR-007）：保证子模块 create/init 完成后才进入下一个，避免依赖未就绪
 */
export class LightModule implements IEngineModule<LightState> {
  readonly name = 'light';

  /** priority=60：在 cloud(81) / debug(90) / renderer(999) 之前注册，确保 lightGroup 已挂载到 scene */
  readonly priority = 60;

  /**
   * create — 仅返回 lightGroup 容器
   */
  create(_ctx: EngineContext, _loader: ModuleLoader): LightState {
    const lightGroup = new THREE.Group();
    lightGroup.name = 'LightGroup';
    return { lightGroup };
  }

  /**
   * init — 挂载 lightGroup 到 scene + 按配置子字段存在性 register 4 子模块
   *
   * @returns cleanup：将 lightGroup 从 scene 移除（子模块的 cleanup 由 WebEngine.unregister 链路处理）
   */
  async init(context: EngineContext): Promise<() => void> {
    const { engine, configManager } = context;
    const lightState = getModule<LightState>(context, lightModule);

    // 1. 挂载 lightGroup → RendererModule.state.scene
    const rendererState = getModule<RendererModuleState>(context, rendererModule);
    rendererState.scene.add(lightState.lightGroup);

    // 2. 按 lighting 子字段存在性主动 register 子模块（D-9 / D-6：字段存在 = register 信号）
    //    类型收窄：configManager.getLightingConfig() 返回 unknown（鸭子接口），转为 LightingConfig
    const lighting = configManager.getLightingConfig() as LightingConfig | undefined;

    // BUG-002 / EVOL-20260427-002：兜底语义恢复
    // 旧实现（scene-manager.createDefaultDirectionalLights）在 lighting 整体缺失或某些子字段缺失时
    // 会创建 1 ambient + 3 directional（主/补/背）保证人物 PBR 材质不会全黑。
    // 新 ECS 路径若仅按字段存在性 register，会导致「无 lighting 配置 → 0 光源」的渲染回归。
    //
    // 修复策略：
    // - ambient / directional：永远 register。子模块在配置缺失时使用内置默认值
    //   （AmbientModule 默认 #fff/0.8；DirectionalModule 默认 3 灯主/补/背）。
    // - sky / cloud / hdri / pointLight：仍按字段决策。装饰性场景元素，缺失更符合直觉，不影响人物可见性。
    const usingAmbientFallback = !lighting?.ambient;
    const usingDirectionalFallback = !lighting?.directional || lighting.directional.length === 0;

    // TOD（Time of Day）模式判定：timeOfDay 存在时，TOD 成为 sky/hdri 的唯一真相源（v1.7.0）。
    // - sky：强制注册（TOD 依赖其实例 API；用户无需再写 lighting.sky，写了也会被 TOD 首帧 applyTime 覆盖）
    // - hdri：以 timeOfDay.hdriUrls 为准（忽略 lighting.hdri 决策），配了 url 才注册
    const todEnabled = !!lighting?.timeOfDay;
    const todHdriUrls = lighting?.timeOfDay?.hdriUrls;
    const todHasHdri = !!(todHdriUrls && Object.keys(todHdriUrls).length > 0);
    // hdriEnable（默认 true）：显式置 false 时彻底关闭 TOD 的 IBL 通道（不注册 hdri / gaussianEnvMap），
    // 环境光改由关键帧 AmbientLight 提供（随时段 color/intensity 变化）。
    const todHdriEnable = lighting?.timeOfDay?.hdriEnable !== false;
    // Phase 2.2：envMapMode='renderEnvMap' 时由 Spark renderEnvMap 烘焙注入 scene.environment（忽略 hdriUrls）；
    // 此时 hdri 仍需注册（接收 setEnvironmentTexture 注入），且额外注册 gaussianEnvMapModule 桥接。
    const todRenderEnvMap = todEnabled && todHdriEnable && lighting?.timeOfDay?.envMapMode === 'renderEnvMap';
    // TOD 是否启用 IBL（hdri 子模块）：hdriEnable 开 且（配了 hdriUrls 或 renderEnvMap）。
    const todUseHdri = todEnabled && todHdriEnable && (todHasHdri || todRenderEnvMap);

    // 动态点光高斯加光：点光源 / lightMesh 组任一命中 affectGaussian=true 即注册。
    const gaussianDynamicLightOn =
      (lighting?.points ?? []).some((item) => item.affectGaussian === true) ||
      (lighting?.lightMeshes ?? []).some((item) => item.affectGaussian === true);

    // HDRI 先于 ambient/directional register：HDRI 影响 scene.environment，任何 PBR 材质（被光源照亮的 Mesh）
    // 都会读取 scene.environment 做反射计算；必须在任何光源创建前就绪。
    // DA-7 A 方案：字段存在即启用（不走 BUG-002 兜底）；TOD 模式下按 hdriEnable + hdriUrls/renderEnvMap 决策。
    if (todEnabled ? todUseHdri : !!lighting?.hdri) {
      await engine.register(hdriModule);
    } else if (todEnabled && !todHdriEnable) {
      // hdriEnable=false：主动清除可能残留的 IBL 环境贴图（如同一 session 内上次 renderEnvMap 烘焙的
      // scene.environment），保证 PBR 物体仅受 ambient + sun 照明，夜晚能真正变暗（否则旧 IBL 会持续打光）。
      rendererState.scene.environment = null;
    }
    await engine.register(ambientModule);
    // Sky：非 TOD 模式按 lighting.sky 决策；TOD 模式强制注册（TOD 承担其初始化与运行时驱动）
    if (lighting?.sky || todEnabled) {
      await engine.register(skyModule);
    }
    // Directional：显式配置（lighting.directional 非空）始终注册；
    // 但「3 盏兜底主/补/背」仅在非 TOD 时启用 —— TOD 模式下 SkySun + 关键帧 ambient + HDRI 已提供完整光照，
    // 再叠加兜底平行光会与 SkySun 重复打光（v1.9.0）。
    const registerDirectional = !usingDirectionalFallback || !todEnabled;
    if (registerDirectional) {
      await engine.register(directionalModule);
    }
    // PointLight：字段存在且非空才启用（ADR-9 YAGNI）
    if (lighting?.points && lighting.points.length > 0) {
      await engine.register(pointLightModule);
    }
    if (lighting?.shadow?.followDirectional?.enabled) {
      await engine.register(followDirectionalShadowModule);
    }
    await engine.register(shadowModule);
    // lightMesh（Phase1）：含光源信息的 GLB，字段存在且非空才注册（DA-7 A 方案）。
    // 注意与 lighting.shadow.lightMesh（阴影接收网格）区分；priority=66 晚于 shadow，早于 tod。
    if (lighting?.lightMeshes && lighting.lightMeshes.length > 0) {
      await engine.register(lightMeshModule);
    }
    // lightCulling（Phase2）：以角色为中心的光源槽位裁剪，仅显式 enabled===true 才注册。
    // priority=68 晚于所有光源（含 lightMesh=66）与 shadow，早于 tod；保证候选灯光均已挂载。
    if (lighting?.lightCulling?.enabled === true) {
      await engine.register(lightCullingModule);
    }
    // TOD（Time of Day）：字段存在即启用（DA-7 A 方案）；priority=70 晚于所有光照子模块
    if (lighting?.timeOfDay) {
      await engine.register(todModule);
    }
    // TOD Phase 2.1：高斯整体昼夜染色桥接（priority=71）。TOD 模式下默认开启（gaussianTint !== false），
    // 须在 todModule 之后（init 内订阅 onTimeChanged + 读取初始快照）。DEC-TOD-001：显式置 false 即不注册。
    const gaussianTintOn = todEnabled && lighting?.timeOfDay?.gaussianTint !== false;
    if (gaussianTintOn) {
      await engine.register(gaussianTintModule);
    }
    // TOD Phase 2.2：高斯 envMap（renderEnvMap 反射）桥接（priority=72）。仅 envMapMode='renderEnvMap' 时注册，
    // 须在 todModule 之后（init 内订阅 onPhaseChanged）。DEC-TOD-001：默认 'hdriUrls' 不注册，零副作用。
    if (todRenderEnvMap) {
      await engine.register(gaussianEnvMapModule);
    }
    // lightSchedule（Phase3）：定时开关灯，仅 TOD 启用且 lightSchedules 非空才注册。
    // priority=73 晚于 tod(70)/gaussianTint(71)/gaussianEnvMap(72)，保证订阅时 TOD 已就绪、灯光均已挂载。
    if (todEnabled && lighting?.lightSchedules && lighting.lightSchedules.length > 0) {
      await engine.register(lightScheduleModule);
    } else if (!todEnabled && lighting?.lightSchedules && lighting.lightSchedules.length > 0) {
      console.warn(
        '[LightModule] 配置了 lightSchedules 但未启用 timeOfDay（TOD），定时开关灯依赖 TOD 时间事件，已忽略。',
      );
    }
    // 动态点光高斯加光（priority=74）：晚于裁剪/调度，读取最终 visible/intensity/color/worldPosition。
    if (gaussianDynamicLightOn) {
      await engine.register(gaussianDynamicLightModule);
    }
    // v1.8.0：Sprite 假云模块已废弃移除。旧场景 JSON 若仍含 lighting.cloud，打印一次 deprecation warn 并忽略。
    if (lighting?.cloud) {
      console.warn(
        '[LightModule] lighting.cloud 已废弃（Sprite 假云模块已移除），该字段被忽略，不再渲染贴图云。' +
          '云相关参数请改用 lighting.sky 的 cloudScale/cloudSpeed/cloudCoverage/cloudDensity/cloudElevation（当前为 uniform 占位）。',
      );
    }

    const fallbackTags: string[] = [];
    if (usingAmbientFallback) fallbackTags.push('ambient-default');
    if (usingDirectionalFallback && registerDirectional) fallbackTags.push('directional-default');
    const fallbackNote = fallbackTags.length > 0 ? ` (fallback: ${fallbackTags.join(', ')})` : '';

    const subModuleTags = ['ambient'];
    if (registerDirectional) subModuleTags.push('directional');
    if (todEnabled ? todUseHdri : !!lighting?.hdri) subModuleTags.unshift('hdri');
    if (lighting?.sky || todEnabled) subModuleTags.push('sky');
    if (lighting?.points && lighting.points.length > 0) subModuleTags.push('pointLight');
    if (lighting?.shadow?.followDirectional?.enabled) subModuleTags.push('followDirectionalShadow');
    subModuleTags.push('shadow');
    if (lighting?.lightMeshes && lighting.lightMeshes.length > 0) subModuleTags.push('lightMesh');
    if (lighting?.lightCulling?.enabled === true) subModuleTags.push('lightCulling');
    if (lighting?.timeOfDay) subModuleTags.push('tod');
    if (gaussianTintOn) subModuleTags.push('gaussianTint');
    if (todRenderEnvMap) subModuleTags.push('gaussianEnvMap');
    if (todEnabled && lighting?.lightSchedules && lighting.lightSchedules.length > 0)
      subModuleTags.push('lightSchedule');
    if (gaussianDynamicLightOn) subModuleTags.push('gaussianDynamicLight');

    console.log(
      `[LightModule] init done: lightGroup mounted, subModules registered = [${subModuleTags.join(', ')}]${fallbackNote}`,
    );

    // 诊断：列出当前场景全部光源（基线快照）+ 暴露按需重复调用入口（切到夜晚后可在 console 调 __todDumpLights()）
    logSceneLights(rendererState.scene, 'after light init');
    (globalThis as unknown as { __todDumpLights?: () => void }).__todDumpLights = () =>
      logSceneLights(rendererState.scene, 'on-demand');

    // 3. cleanup：从 scene 移除 lightGroup（子模块由各自 unregister 处理光源拆除）
    return () => {
      rendererState.scene.remove(lightState.lightGroup);
    };
  }

  /**
   * applyLightingConfig — 运行时应用光照配置（Phase-4 热更新入口）
   *
   * 当前实现：优先覆盖全局阴影与 ShadowModule 外观/catcher 参数。
   */
  applyLightingConfig(ctx: EngineContext, next: LightingConfig): void {
    const rendererState = getModule<RendererModuleState>(ctx, rendererModule);
    const { configEid } = rendererState;
    const globalShadow = next.shadow;

    if (globalShadow) {
      const enabled = globalShadow.enabled ?? true;
      const type = mapShadowType(globalShadow.type);
      const autoUpdate = globalShadow.autoUpdate ?? true;

      rendererState.renderer.shadowMap.enabled = enabled;
      rendererState.renderer.shadowMap.type = type;
      rendererState.renderer.shadowMap.autoUpdate = autoUpdate;
      rendererState.renderer.shadowMap.needsUpdate = true;

      RendererConfig.shadowMapEnabled[configEid] = enabled ? 1 : 0;
      RendererConfig.shadowMapType[configEid] = type;
      RendererConfig.shadowMapAutoUpdate[configEid] = autoUpdate ? 1 : 0;
      RendererConfig.needsUpdate[configEid] = 1;

      try {
        shadowModule.setShadowAppearance(ctx, globalShadow);
        if (globalShadow.catcher?.visible !== undefined) {
          shadowModule.setShadowCatcherVisible(ctx, globalShadow.catcher.visible);
        }
        if (globalShadow.catcher?.y !== undefined) {
          shadowModule.setShadowCatcherY(ctx, globalShadow.catcher.y);
        }
        if (globalShadow.catcher?.opacity !== undefined) {
          shadowModule.setShadowCatcherOpacity(ctx, globalShadow.catcher.opacity);
        }
      } catch {
        // shadowModule 可能尚未注册，忽略
      }
    }
  }

  /**
   * update — LightModule 自身无每帧逻辑（cloud 动画在 CloudModule.update 内）
   */
  update(_deltaTime: number, _context: EngineContext): void {
    // LightModule 无每帧行为；保留接口以符合 IEngineModule 约束
  }

  /**
   * dispose — 清理 lightGroup 容器 + removeModuleState
   *
   * 时序约束：dispose 由 WebEngine.unregister 在 init-cleanup 之后调用，
   * 此时 lightGroup 已从 scene 移除；本方法只负责释放 group 内残留引用。
   */
  dispose(context: EngineContext): void {
    try {
      const state = getModule<LightState>(context, lightModule);
      state.lightGroup.clear();
    } catch {
      // 可能已被 unregister 移除，忽略
    }
    removeModuleState(context, lightModule);
  }
}

// ======================== 模块单例导出（ADR-1 全局单例范式） ========================

/**
 * LightModule 全局单例
 *
 * 使用方式：
 * - 调用方：`engine.use(lightModule).launch()`
 * - 静态 API 访问：后续 B 类任务中各子模块通过 getModule(ctx, lightModule).state 访问 lightGroup
 */
export const lightModule = new LightModule();
