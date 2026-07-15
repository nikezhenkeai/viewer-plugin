/**
 * @changelog
 * | 版本   | 变更说明                                                                                           | 关联                                                          |
 * | v1.0.0 | 初始实现：ShadowModule（调试阴影能力）—— 提供 ShadowCatcher 与阴影接收模型（初期碰撞体）支持，统一 cast/receive 应用 API | REQ: 20260519-light-shadow-phase1 TECH: phase-1 plan §关键设计 |
 * | v1.1.0 | Phase2 实现：ShadowCatcher 升级为双 Pass（depth/color）+ GS 节点跳过守卫，按 renderOrder=1/2 执行阴影锚定与着色 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.1/§3.2 |
 * | v1.2.0 | ShadowCatcher 结构调整：双 Mesh 改为单 Mesh 双材质分组（同一 Mesh 先 depth pass 再 color pass） | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.1 |
 * | v1.3.0 | depth pass 材质改为 MeshBasicMaterial（colorWrite=false/depthWrite=true），保持透明队列深度锚定语义 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.1 |
 * | v1.4.0 | applyShadow 增强为 mesh 双 pass 链路：color(pass=2)+depth 代理(pass=1)，统一渲染顺序并补充代理清理 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.3 |
 * | v1.5.0 | depthProxy 增加可视化调试态：开启 colorWrite 并提升到 color pass 之后渲染，便于定位深度代理覆盖范围 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.3 |
 * | v1.6.0 | depthProxy 调试挂载修正：碰撞 GLTF 未加入 scene 时，代理改挂 renderer scene 并用世界变换同步，确保可被渲染 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.3 |
 * | v1.7.0 | ShadowCatcher color pass 由 Three.js ShadowMaterial 替换为 CustomShadowMaterial，统一多 mesh 重叠阴影合成策略 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.3 |
 * | v1.8.0 | 精简 depth proxy 生命周期：移除未用 rendererScene，补齐代理 Map 注册、重复应用清理与显隐联动 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.3 |
 * | v1.9.0 | Phase3：收口 lightMesh 配置化生命周期，接入 worldOffset 同步与阴影颜色/透明度运行时配置 | REQ: 20260520-light-shadow-phase3 TECH: phase-3 plan §4 |
 * | v2.0.0 | Phase4：接入 catcher/objects 配置初始化与对象过滤策略，setter 自动触发 shadowMap 更新 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5/§6 |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { IEngineModule, EngineContext, ModuleLoader } from '../../types/engine';
import { getModule, removeModuleState, assertModuleRegistered } from '../../types/ecs';
import type { RendererModuleState } from '../../renderer/renderer-module';
import { rendererModule } from '../../renderer/renderer-module';
import { RendererConfig } from '../../renderer/components/renderer-components';
import type {
  Collision,
  LegacyCollision,
  LightingShadowConfig,
  ShadowLightMeshConfig,
  ShadowObjectsConfig,
} from '../../../../../types/gs';
import { isChunkedCollision } from '../../../../../types/gs';
import { convertRotationToRadians } from '../../../../../utils';
import { parseColor } from '../color-utils';
import { CustomShadowMaterial, createDepthOnlyMaterial } from './custom-shadow-material';

const SHADOW_CATCHER_SIZE = 200;
const SHADOW_CATCHER_OPACITY = 1;
const SHADOW_DEFAULT_COLOR = 0x000000;
const SHADOW_DEFAULT_OPACITY = 0.3;
const SHADOW_DEPTH_RENDER_ORDER = 1;
const SHADOW_COLOR_RENDER_ORDER = 2;
const DEPTH_PROXY_DEBUG_VISIBLE = false;

type LightMeshTransform = NonNullable<ShadowLightMeshConfig['transform']> | LegacyCollision['transform'];

export interface ShadowLightMeshSetupOptions {
  collision?: Collision | null;
  collisionRoot?: THREE.Object3D | null;
  shadow?: LightingShadowConfig;
}

/** ShadowModule 运行时状态 */
export interface ShadowState {
  shadowCatcher: THREE.Group;
  shadowDepthMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  shadowColorMesh: THREE.Mesh<THREE.PlaneGeometry, CustomShadowMaterial>;

  geometry: THREE.PlaneGeometry;
  debugReceiverModel: THREE.Object3D | null;
  appliedRoots: WeakSet<THREE.Object3D>;
  depthProxyMap: Map<THREE.Mesh, THREE.Mesh>;
  shadowMaterialMap: Map<THREE.Mesh, CustomShadowMaterial>;
  lightMesh: THREE.Object3D | null;
  lightMeshFollowWorldOffset: boolean;
  lastWorldOffset: THREE.Vector3;
  shadowColor: THREE.Color;
  shadowOpacity: number;
  objectDefaultCast: boolean;
  objectDefaultReceive: boolean;
  objectIncludes?: Set<string>;
  objectExcludes?: Set<string>;
}

/**
 * ShadowModule — 阴影调试子模块
 *
 * 职责：
 * - 提供 `ShadowCatcher` 调试平面（双 Mesh 双 Pass：depth + color）
 * - 提供统一 `applyShadow` 批量应用入口
 * - 提供“阴影接收模型”调试入口（初期直接使用碰撞体）
 */
export class ShadowModule implements IEngineModule<ShadowState> {
  readonly name = 'shadow';

  /** priority=65：晚于 directional(63)/pointLight(64)，早于 cloud(81) */
  readonly priority = 65;

  create(_ctx: EngineContext, _loader: ModuleLoader): ShadowState {
    const geometry = new THREE.PlaneGeometry(SHADOW_CATCHER_SIZE, SHADOW_CATCHER_SIZE);

    const shadowDepthMaterial = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      transparent: true,
    });

    const shadowColorMaterial = new CustomShadowMaterial({
      color: SHADOW_DEFAULT_COLOR,
      opacity: SHADOW_CATCHER_OPACITY,
      side: THREE.DoubleSide,
    });
    shadowColorMaterial.colorWrite = true;

    const shadowDepthMesh = new THREE.Mesh(geometry, shadowDepthMaterial);
    shadowDepthMesh.name = 'ShadowCatcherDepth';
    shadowDepthMesh.rotation.x = -Math.PI / 2;
    shadowDepthMesh.position.set(0, 0, 0);
    shadowDepthMesh.renderOrder = SHADOW_DEPTH_RENDER_ORDER;
    shadowDepthMesh.receiveShadow = false;
    shadowDepthMesh.castShadow = false;

    const shadowColorMesh = new THREE.Mesh(geometry, shadowColorMaterial);
    shadowColorMesh.name = 'ShadowCatcherColor';
    shadowColorMesh.rotation.x = -Math.PI / 2;
    shadowColorMesh.position.set(0, 0, 0);
    shadowColorMesh.renderOrder = SHADOW_COLOR_RENDER_ORDER;
    shadowColorMesh.receiveShadow = true;
    shadowColorMesh.castShadow = false;

    const shadowCatcher = new THREE.Group();
    shadowCatcher.name = 'ShadowCatcher';
    shadowCatcher.position.set(0, 0, 0);
    shadowCatcher.visible = false;
    shadowCatcher.add(shadowDepthMesh);
    shadowCatcher.add(shadowColorMesh);

    return {
      shadowCatcher,
      shadowDepthMesh,
      shadowColorMesh,
      geometry,
      debugReceiverModel: null,
      appliedRoots: new WeakSet<THREE.Object3D>(),
      depthProxyMap: new Map<THREE.Mesh, THREE.Mesh>(),
      shadowMaterialMap: new Map<THREE.Mesh, CustomShadowMaterial>(),
      lightMesh: null,
      lightMeshFollowWorldOffset: true,
      lastWorldOffset: new THREE.Vector3(),
      shadowColor: new THREE.Color(SHADOW_DEFAULT_COLOR),
      shadowOpacity: SHADOW_DEFAULT_OPACITY,
      objectDefaultCast: true,
      objectDefaultReceive: true,
      objectIncludes: undefined,
      objectExcludes: undefined,
    };
  }

  init(context: EngineContext): () => void {
    const rendererState = getModule<RendererModuleState>(context, rendererModule);
    const state = getModule<ShadowState>(context, shadowModule);

    rendererState.scene.add(state.shadowCatcher);
    const shadowConfig = (context.configManager.getLightingConfig() as { shadow?: LightingShadowConfig })?.shadow;
    this.applyObjectStrategy(state, shadowConfig?.objects);
    this.applyCatcherConfig(state, shadowConfig);
    this.setShadowAppearance(context, shadowConfig);

    return () => {
      rendererState.scene.remove(state.shadowCatcher);
      this.disposeLightMesh(state);

      state.depthProxyMap.forEach((depthProxy) => this.disposeDepthProxy(depthProxy));
      state.depthProxyMap.clear();
      state.shadowMaterialMap.clear();
      state.appliedRoots = new WeakSet<THREE.Object3D>();

      state.shadowDepthMesh.material.dispose();
      state.shadowColorMesh.material.dispose();
      state.geometry.dispose();
      state.debugReceiverModel = null;
    };
  }

  update(_deltaTime: number, _context: EngineContext): void {
    // ShadowModule 无每帧逻辑（调试参数通过 API 即时生效）
  }

  dispose(context: EngineContext): void {
    removeModuleState(context, shadowModule);
  }

  private applyObjectStrategy(state: ShadowState, objects?: ShadowObjectsConfig): void {
    state.objectDefaultCast = objects?.defaultCast ?? true;
    state.objectDefaultReceive = objects?.defaultReceive ?? true;
    state.objectIncludes = objects?.includes?.length ? new Set(objects.includes) : undefined;
    state.objectExcludes = objects?.excludes?.length ? new Set(objects.excludes) : undefined;
  }

  private applyCatcherConfig(state: ShadowState, shadowConfig?: LightingShadowConfig): void {
    const catcher = shadowConfig?.catcher;
    const size = catcher?.size ?? SHADOW_CATCHER_SIZE;
    const scale = size / SHADOW_CATCHER_SIZE;

    state.shadowCatcher.visible = catcher?.visible ?? false;
    state.shadowCatcher.position.y = catcher?.y ?? 0;
    state.shadowDepthMesh.scale.set(scale, scale, 1);
    state.shadowColorMesh.scale.set(scale, scale, 1);

    const appearanceOpacity = catcher?.opacity ?? shadowConfig?.opacity;
    const appearance = {
      color: shadowConfig?.color,
      opacity: appearanceOpacity,
    };
    state.shadowColor.setHex(parseColor(appearance.color, SHADOW_DEFAULT_COLOR));
    state.shadowOpacity = THREE.MathUtils.clamp(appearance.opacity ?? SHADOW_DEFAULT_OPACITY, 0, 1);
    state.shadowColorMesh.material.color = state.shadowColor;
    state.shadowColorMesh.material.opacity = state.shadowOpacity;
  }

  private markShadowMapNeedsUpdate(ctx: EngineContext): void {
    const rendererState = getModule<RendererModuleState>(ctx, rendererModule);
    rendererState.renderer.shadowMap.needsUpdate = true;

    if (!rendererState.renderer.shadowMap.autoUpdate) {
      RendererConfig.needsUpdate[rendererState.configEid] = 1;
    }
  }

  private shouldApplyShadowForObject(state: ShadowState, obj: THREE.Object3D): boolean {
    const name = obj.name ?? '';
    if (state.objectIncludes && !state.objectIncludes.has(name)) return false;
    if (state.objectExcludes?.has(name)) return false;
    return true;
  }

  async setupLightMesh(ctx: EngineContext, options: ShadowLightMeshSetupOptions): Promise<THREE.Object3D | null> {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    const rendererState = getModule<RendererModuleState>(ctx, rendererModule);
    const shadowConfig = options.shadow;
    const lightMeshConfig = shadowConfig?.lightMesh;

    this.setShadowAppearance(ctx, shadowConfig);
    this.disposeLightMesh(state);

    if (lightMeshConfig?.enabled === false) {
      return null;
    }

    const lightMesh = await this.createLightMesh(lightMeshConfig, options.collision, options.collisionRoot);
    if (!lightMesh) return null;

    const collisionTransform = options.collision && !isChunkedCollision(options.collision)
      ? options.collision.transform
      : undefined;
    const transform = lightMeshConfig?.transform ?? collisionTransform;
    if (transform) this.applyTransform(lightMesh, transform);
    lightMesh.visible = lightMeshConfig?.visible ?? false;
    lightMesh.name = lightMesh.name || 'ShadowLightMesh';
    lightMesh.updateMatrixWorld(true);

    rendererState.scene.add(lightMesh);
    state.lightMesh = lightMesh;
    state.lightMeshFollowWorldOffset = lightMeshConfig?.followWorldOffset ?? true;
    this.applyShadow(ctx, lightMesh, { cast: false, receive: true });

    return lightMesh;
  }

  onWorldOffsetChanged(ctx: EngineContext, deltaOffset: THREE.Vector3, totalWorldOffset: THREE.Vector3): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    if (!state.lightMesh || !state.lightMeshFollowWorldOffset) return;

    state.lightMesh.position.sub(deltaOffset);
    state.lightMesh.updateMatrixWorld(true);
    state.lastWorldOffset.copy(totalWorldOffset);
  }

  setShadowAppearance(ctx: EngineContext, appearance?: Partial<Pick<LightingShadowConfig, 'color' | 'opacity'>>): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    const color = parseColor(appearance?.color, state.shadowColor.getHex());
    const opacity = THREE.MathUtils.clamp(appearance?.opacity ?? state.shadowOpacity, 0, 1);

    state.shadowColor.setHex(color);
    state.shadowOpacity = opacity;
    state.shadowColorMesh.material.color = state.shadowColor;
    state.shadowColorMesh.material.opacity = opacity;
    state.shadowMaterialMap.forEach((material) => {
      const shadowMaterial = material;
      shadowMaterial.color = state.shadowColor;
      shadowMaterial.opacity = opacity;
    });
    this.markShadowMapNeedsUpdate(ctx);
  }

  setShadowColor(ctx: EngineContext, color: THREE.ColorRepresentation): void {
    const next = color instanceof THREE.Color ? color.getHex() : color;
    this.setShadowAppearance(ctx, { color: next });
  }

  private async createLightMesh(
    lightMeshConfig: ShadowLightMeshConfig | undefined,
    collision: Collision | null | undefined,
    collisionRoot: THREE.Object3D | null | undefined,
  ): Promise<THREE.Object3D | null> {
    if (lightMeshConfig?.url) {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(lightMeshConfig.url);
      gltf.scene.name = 'ShadowLightMesh';
      return gltf.scene;
    }

    if (collision && !isChunkedCollision(collision) && collision.cloneAsLightMesh) {
      if (collisionRoot) {
        const cloned = this.cloneObjectForLightMesh(collisionRoot);
        cloned.name = 'CollisionShadowLightMesh';
        return cloned;
      }
      if (collision.url) {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(collision.url);
        gltf.scene.name = 'CollisionShadowLightMesh';
        return gltf.scene;
      }
    }

    return null;
  }

  private cloneObjectForLightMesh(root: THREE.Object3D): THREE.Object3D {
    const clone = root.clone(true);
    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((material) => material.clone())
        : mesh.material.clone();
    });
    return clone;
  }

  private applyTransform(root: THREE.Object3D, transform: LightMeshTransform): void {
    const position = transform.position ?? [0, 0, 0];
    const rotation = convertRotationToRadians(transform.rotation ?? [0, 0, 0]);
    const scale = transform.scale ?? [1, 1, 1];

    root.position.set(position[0], position[1], position[2]);
    root.rotation.set(rotation[0], rotation[1], rotation[2]);
    root.scale.set(scale[0], scale[1], scale[2]);
  }

  private disposeLightMesh(state: ShadowState): void {
    if (!state.lightMesh) return;

    state.lightMesh.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;

      const depthProxy = state.depthProxyMap.get(mesh);
      if (depthProxy) {
        this.disposeDepthProxy(depthProxy);
        state.depthProxyMap.delete(mesh);
      }
      state.shadowMaterialMap.delete(mesh);
      this.disposeMaterial(mesh.material);
    });

    state.lightMesh.parent?.remove(state.lightMesh);
    state.lightMesh = null;
  }

  private disposeDepthProxy(depthProxy: THREE.Mesh): void {
    depthProxy.parent?.remove(depthProxy);
    this.disposeMaterial(depthProxy.material);
  }

  private disposeMaterial(material: THREE.Material | THREE.Material[]): void {
    if (Array.isArray(material)) {
      material.forEach((item) => item.dispose());
      return;
    }
    material.dispose();
  }

  private isGaussianNode(obj: THREE.Object3D): boolean {
    const constructorName = obj.constructor?.name ?? '';
    const objectName = obj.name ?? '';
    return (
      obj.userData?.isGaussianSplat === true ||
      /SplatMesh|SparkRenderer|GaussianSplats3D/.test(constructorName) ||
      /splat|spark/i.test(objectName)
    );
  }

  /**
   * 统一应用阴影标记到对象树。
   * 默认同时打开 cast/receive。
   */
  applyShadow(ctx: EngineContext, root: THREE.Object3D, options?: { cast?: boolean; receive?: boolean }): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    const cast = options?.cast ?? state.objectDefaultCast;
    const receive = options?.receive ?? state.objectDefaultReceive;

    const shadowMat = new CustomShadowMaterial({
      color: state.shadowColor,
      opacity: state.shadowOpacity,
      side: THREE.DoubleSide,
    });
    const depthMat = createDepthOnlyMaterial(THREE.DoubleSide);

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || this.isGaussianNode(obj)) return;
      if (!this.shouldApplyShadowForObject(state, obj)) return;

      const previousDepthProxy = state.depthProxyMap.get(mesh);
      if (previousDepthProxy) {
        this.disposeDepthProxy(previousDepthProxy);
        state.depthProxyMap.delete(mesh);
      }
      state.shadowMaterialMap.delete(mesh);

      this.disposeMaterial(mesh.material);

      const material = shadowMat.clone();
      mesh.material = material;
      state.shadowMaterialMap.set(mesh, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      mesh.renderOrder = SHADOW_COLOR_RENDER_ORDER;

      const depthClone = mesh.clone();
      depthClone.name = `${mesh.name || 'ShadowReceiver'}DepthProxy`;
      depthClone.material = depthMat.clone();
      depthClone.renderOrder = SHADOW_DEPTH_RENDER_ORDER;
      depthClone.castShadow = cast;
      depthClone.receiveShadow = receive;
      depthClone.visible = DEPTH_PROXY_DEBUG_VISIBLE ? true : mesh.visible;
      mesh.parent?.add(depthClone);
      state.depthProxyMap.set(mesh, depthClone);
    });

    state.appliedRoots.add(root);
    this.markShadowMapNeedsUpdate(ctx);
  }

  /**
   * 调试入口：设置“阴影接收模型”（初期直接传入碰撞体 root）。
   * 默认：仅接收阴影，不投射阴影。
   */
  setDebugReceiverModel(ctx: EngineContext, root: THREE.Object3D | null): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    state.debugReceiverModel = root;
    if (root) {
      this.applyShadow(ctx, root, { cast: false, receive: true });
    }
  }

  /** 设置阴影接收模型可见性（用于调试碰撞体显隐） */
  setDebugReceiverVisible(ctx: EngineContext, visible: boolean): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    if (!state.debugReceiverModel) return;

    state.debugReceiverModel.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.visible = visible;
      const depthProxy = state.depthProxyMap.get(mesh);
      if (depthProxy) {
        depthProxy.visible = DEPTH_PROXY_DEBUG_VISIBLE ? true : visible;
      }
    });
  }

  /** 控制 ShadowCatcher 显隐 */
  setShadowCatcherVisible(ctx: EngineContext, visible: boolean): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    state.shadowCatcher.visible = visible;
    this.markShadowMapNeedsUpdate(ctx);
  }

  /** 控制 ShadowCatcher 高度（Y） */
  setShadowCatcherY(ctx: EngineContext, y: number): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    const state = getModule<ShadowState>(ctx, shadowModule);
    state.shadowCatcher.position.y = y;
    this.markShadowMapNeedsUpdate(ctx);
  }

  /** 控制 ShadowCatcher 透明度（0-1） */
  setShadowCatcherOpacity(ctx: EngineContext, opacity: number): void {
    assertModuleRegistered(ctx, this, 'lighting.shadow');
    this.setShadowAppearance(ctx, { opacity });
  }
}

export const shadowModule = new ShadowModule();
