/**
 * @changelog
 * | 版本   | 变更说明                                        | 关联                                                          |
 * | v1.0.0 | 初始实现：Renderer 初始化 System                  | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.3.3        |
 * | v1.1.0 | 重构：创建后自动 setResource 到 World（ADR-003 v1.1） | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4    |
 * | v2.0.0 | ECS 原语规范适配：签名升级为 EngineContext，命名 PascalCase | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.5 |
 * | v3.0.0 | 移除 Resource 机制：container 改为参数传入（替代 getResource(ContainerResource)），renderer/labelRenderer 仅通过返回值交给 RendererModule.state 持有 | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 ADR-004 Task 10-2 |
 * | v3.1.0 | Phase1 阴影架构：renderer 默认启用 `PCFSoftShadowMap`，提升软阴影观感 | REQ: 20260519-light-shadow-phase1 TECH: phase-1 plan §关键设计 |
 * | v3.2.0 | Phase2 排序防御：显式设置 `renderer.sortObjects = true`，确保 renderOrder 管线稳定 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.4 |
 * | v3.3.0 | Phase4：RendererInit 支持 lighting.shadow.enabled/type/autoUpdate 初始化 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5 |
 * | v3.4.0 | 修复材质偏暗：默认启用 antialias/sRGB/ACES，并注入 PMREM+RoomEnvironment 到 scene.environment | REQ: 20260603-fix-character-material-hacks TECH: plan.md renderer section |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RendererConfig } from '../components/renderer-components';
import { CSS2DLabelRenderer } from '../../css2d-label-renderer';
import { ensureSingletonEntity } from '../../types/ecs';
import type { EngineContext } from '../../types/engine';
import type { LightingShadowConfig, ShadowMapType } from '../../../../../types/gs';

/**
 * RendererInitSystem 返回值
 */
export interface RendererInitResult {
  renderer: THREE.WebGLRenderer;
  labelRenderer: CSS2DLabelRenderer;
  pmremGenerator: THREE.PMREMGenerator;
  environmentMap: THREE.Texture;
}

export interface RendererInitConfig {
  scene: THREE.Scene;
  shadow?: LightingShadowConfig;
}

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
 * RendererInitSystem — 初始化 WebGLRenderer 和 CSS2DLabelRenderer
 *
 * 只在 RendererModule.create() 中调用一次。
 * v3.0：container 从参数传入（替代 Resource 机制），返回值供调用方存入 RendererModule.state。
 *
 * @param ctx EngineContext
 * @param container DOM 容器元素（由 RendererModule.create 透传自 EngineContext）
 * @returns 创建的 renderer 和 labelRenderer 实例
 */
export function RendererInitSystem(
  ctx: EngineContext,
  container: HTMLElement,
  config: RendererInitConfig,
): RendererInitResult {
  const shadowEnabled = config.shadow?.enabled ?? true;
  const shadowType = mapShadowType(config.shadow?.type);
  const shadowAutoUpdate = config.shadow?.autoUpdate ?? true;

  // 初始化 RendererConfig Component
  const configEid = ensureSingletonEntity(ctx.world, RendererConfig);
  RendererConfig.pixelRatio[configEid] = 1.5;
  RendererConfig.antialias[configEid] = 1; // true
  RendererConfig.shadowMapEnabled[configEid] = shadowEnabled ? 1 : 0;
  RendererConfig.shadowMapType[configEid] = shadowType;
  RendererConfig.shadowMapAutoUpdate[configEid] = shadowAutoUpdate ? 1 : 0;
  RendererConfig.toneMapping[configEid] = THREE.ACESFilmicToneMapping;
  RendererConfig.toneMappingExposure[configEid] = 1.0;
  RendererConfig.needsUpdate[configEid] = 0;

  // 创建 WebGLRenderer
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(1.5);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = shadowEnabled;
  renderer.shadowMap.type = shadowType;
  renderer.shadowMap.autoUpdate = shadowAutoUpdate;
  // Phase2 依赖 renderOrder 组合：显式防御，避免外部误改导致排序不稳定
  renderer.sortObjects = true;
  container.appendChild(renderer.domElement);

  // 注入默认 PBR 环境光照（与 sky.background 独立）
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const environmentMap = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  config.scene.environment = environmentMap;

  // 创建 CSS2DLabelRenderer
  const labelRenderer = new CSS2DLabelRenderer();
  labelRenderer.init(container);

  console.log(
    '🎨 RendererInitSystem: WebGLRenderer + CSS2DLabelRenderer + PMREM 环境已创建',
    `| pixelRatio=${renderer.getPixelRatio()}（设备 devicePixelRatio=${window.devicePixelRatio}）` +
      ` | drawingBuffer=${renderer.domElement.width}x${renderer.domElement.height}`,
  );

  return { renderer, labelRenderer, pmremGenerator, environmentMap };
}

