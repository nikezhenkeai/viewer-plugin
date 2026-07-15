/**
 * @changelog
 * | 版本   | 变更说明                                                                                         | 关联                                                                        |
 * | v1.0.0 | 初始实现：ViewportModule — Camera/OrbitControls/Resize 管理                                        | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4, ADR-003/004/006/007   |
 * | v1.1.0 | 重构：Side-Table → World Resource（ADR-003 v1.1）                                                   | REQ: 20260422-渲染视口ECS模块 TECH: tech-design §3.4                        |
 * | v2.0.0 | ECS 原语规范适配：defineModule + GameContext + System PascalCase                                    | REQ: 20260422-ECS原语定义规范 TECH: PRD §3.1/§3.5                           |
 * | v2.1.0 | 适配 v2.1 IEngineModule<State>：class 实现 create/init/update/dispose；对外 API 保留为实例方法      | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-001/002           |
 * | v2.1.1 | 清理未使用的 getGameContext / setRenderSizeLimit / getRenderScale                                  | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-004                |
 * | v2.2.0 | 去除 private ctx 缓存；对外 API 改为静态方法（首参 ctx: GameContext）；dispose 增加 ctx 参数          | REQ: 20260422-渲染视口ECS模块 TECH: tech-design v2.1 CORR-005                |
 * | v3.0.0 | 移除 Resource 机制：state 新增 camera/orbitControls；删除 static getState/getCamera/getOrbitControls 共享对象 getter；保留业务 static（setInitialCameraDistance/handleResize，简化签名删 instance 参）；跨模块访问 renderer/labelRenderer 改用 getModule(ctx, rendererModule).state；文件末尾导出单例 viewportModule | REQ: 20260424-resource机制移除 TECH: 04_design_tech-design.md §3.5 ADR-001/005/006 Task 10-4 |
 * | v3.1.0 | 风格对齐 LightModule：去掉 setInitialCameraDistance/handleResize/applyRenderScale 的 `static` 关键字，统一为实例方法（首参仍 `ctx: GameContext`）。applyRenderScale 仍为 private 实例方法。调用方改为 `viewportModule.handleResize(ctx, ...)` 等。class 自身仍无可变字段，单例模式不变。 | 重构对齐：light-module.ts 风格 |
 * | v4.0.0 | Breaking 重构：合并 GameContext 进 EngineContext。create 第一参由 GameContext 改为 EngineContext，第三参 engineCtx 移除（与首参重复）；init / update / dispose 删除 `const ctx = context.gameContext` 二级访问，统一直接使用 ctx；update 不再原地修改 dt / elapsed / tick（该逻辑上移到 WebEngine.animate 主循环）；业务 API（setInitialCameraDistance / handleResize / applyRenderScale / tryReadState）首参均改为 EngineContext | REQ: merge-game-context-into-engine-context |
 * | v4.1.0 | 修复模块边界违规：handleResize 移除越界调用 `CameraConfigSystem(ctx)`（属于 camera-module 的内部 System）。CameraConfig 脏标记仅由 ResizeViewportSystem 写入，由下一帧 cameraModule.update（priority=2）统一消费。横竖屏切换路径在 SceneManager.applyCameraParams 内已显式 updateProjectionMatrix，不依赖此 flush。 | 重构：camera-module 拆分后遗留耦合裂缝 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { IEngineModule, EngineContext, ModuleLoader } from '../types/engine';
import { ensureSingletonEntity, getModule, removeModuleState } from '../types/ecs';

import { ViewportSize, OrbitControlsConfig, CanvasContainer } from './components/viewport-components';
import { cameraModule, type CameraModuleState } from '../camera/camera-module';
import { ResizeViewportSystem } from './systems/resize-viewport-system';
import { OrbitControlsSystem } from './systems/orbit-controls-system';
import { CanvasManagementSystem } from './systems/canvas-management-system';
import { ORBIT_CONTROLS_CONFIG } from '../constant/character';
import { getElementSize } from '../../../../utils/index';
import { rendererModule, type RendererModuleState } from '../renderer/renderer-module';

// ======================== ViewportModuleState ========================

/**
 * ViewportModule 的运行时状态
 *
 * v3.0.0（移除 Resource 机制）：
 * - 新增 camera 字段（原 CameraResource）—— 由 create() 中实例化
 * - 新增 orbitControls 字段（原 OrbitControlsResource）—— init() 阶段赋值（依赖 RendererModule.state.renderer），
 *   create 阶段为 null
 */
export interface ViewportModuleState {
  /** 渲染分辨率限制 [width, height] */
  renderSizeLimit: [number, number] | null;
  /** 当前渲染缩放比 */
  rendererScale: number;
  /** 初始相机距离（用于 OrbitControls 距离限制计算） */
  initialCameraDistance: number | null;
  /** 轨道控制器（由 init() 阶段创建，依赖 RendererModule 的 renderer.domElement） */
  orbitControls: OrbitControls | null;
}

// ======================== ViewportModule（class 实现 IEngineModule<State>） ========================

/**
 * ViewportModule — 视口管理 ECS 模块（v4.0 — 单一 EngineContext）
 *
 * 职责：
 * - PerspectiveCamera 的创建和配置管理
 * - OrbitControls 的创建和每帧更新
 * - Resize 处理（camera aspect + renderer.setSize + CSS transform）
 * - Canvas 容器管理（渲染分辨率缩放）
 *
 * 设计要点：
 * - **单例模式**：文件末尾导出 `export const viewportModule = new ViewportModule()`
 * - **无共享对象 static getter**：getCamera/getOrbitControls/getState 已删除，改用 `getModule(ctx, viewportModule).state`
 * - **业务 API 保留**（setInitialCameraDistance/handleResize），简化签名删除 instance 参
 * - 跨模块读取 renderer 通过 `getModule(ctx, rendererModule).state.renderer`
 * - v4.0：update 不再驱动 dt/elapsed/tick 自增，全部交由 WebEngine.animate 主循环统一更新
 */
export class ViewportModule implements IEngineModule<ViewportModuleState> {
  readonly name = 'viewport';

  readonly priority = 1; // 最先执行

  /**
   * 构建模块状态：读取 CameraModule 的相机、初始化 ECS Components
   *
   * 注意：OrbitControls 不在这里创建（依赖 renderer.domElement，而 RendererModule 可能尚未 create）。
   * OrbitControls 的创建放到 init() 阶段。
   */
  create(ctx: EngineContext, _loader: ModuleLoader, _engineCtx?: EngineContext): ViewportModuleState {
    // 1. 确认 CameraModule 已就绪（CameraModule 已先于 ViewportModule 完成 create）
    try {
      getModule<CameraModuleState>(ctx, cameraModule);
    } catch {
      console.warn('[ViewportModule] create: CameraModule 尚未 register，无法获取 camera');
    }

    // 2. 初始化 ViewportSize Component（之前由 CameraInitSystem 负责）
    const vpEid = ensureSingletonEntity(ctx.world, ViewportSize);
    ViewportSize.width[vpEid] = window.innerWidth;
    ViewportSize.height[vpEid] = window.innerHeight;
    ViewportSize.dpr[vpEid] = window.devicePixelRatio || 1;
    ViewportSize.needsUpdate[vpEid] = 0;

    // 3. 初始化 CanvasContainer Component
    const canvasEid = ensureSingletonEntity(ctx.world, CanvasContainer);
    CanvasContainer.renderScale[canvasEid] = 1;
    CanvasContainer.renderSizeLimitWidth[canvasEid] = 0;
    CanvasContainer.renderSizeLimitHeight[canvasEid] = 0;
    CanvasContainer.needsUpdate[canvasEid] = 0;

    console.log('[ViewportModule] state 已创建');
    return {
      renderSizeLimit: null,
      rendererScale: 1,
      initialCameraDistance: null,
      orbitControls: null,
    };
  }

  /**
   * 依赖初始化：在 Renderer 已创建后调用，创建 OrbitControls。
   *
   * 返回的 cleanup 函数会在 WebEngine.unregister() 时被调用，用于注销 init 期间注册的副作用。
   */
  init(ctx: EngineContext): () => void {
    const state = getModule<ViewportModuleState>(ctx, viewportModule);

    // v3.0：从 rendererModule.state 取 renderer（替代 tryGetResource(RendererResource)）
    let rendererState: RendererModuleState | null = null;
    try {
      rendererState = getModule<RendererModuleState>(ctx, rendererModule);
    } catch {
      console.warn('[ViewportModule] init: RendererModule 尚未 register，跳过 OrbitControls 创建');
      return () => {};
    }

    // 从 CameraModule 获取相机实例
    let camera: THREE.PerspectiveCamera;
    try {
      const cameraState = getModule<CameraModuleState>(ctx, cameraModule);
      camera = cameraState.camera;
    } catch {
      console.warn('[ViewportModule] init: CameraModule 尚未 register，跳过 OrbitControls 创建');
      return () => {};
    }

    const { renderer } = rendererState;
    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.enablePan = false;
    orbitControls.maxPolarAngle = ORBIT_CONTROLS_CONFIG.MAX_POLAR_ANGLE;

    if (state.initialCameraDistance !== null) {
      const d = state.initialCameraDistance;
      orbitControls.minDistance = Math.max(
        ORBIT_CONTROLS_CONFIG.ABSOLUTE_MIN_DISTANCE,
        d * ORBIT_CONTROLS_CONFIG.MIN_DISTANCE_RATIO,
      );
      orbitControls.maxDistance = d * ORBIT_CONTROLS_CONFIG.MAX_DISTANCE_RATIO;
      console.log(
        `🎮 [ViewportModule] OrbitControls 距离限制: min=${orbitControls.minDistance.toFixed(2)}, max=${orbitControls.maxDistance.toFixed(2)}`,
      );
    }
    orbitControls.update();

    // v3.0：写入 state 而非 setResource
    state.orbitControls = orbitControls;

    // 同步到 ECS Component
    const eid = ensureSingletonEntity(ctx.world, OrbitControlsConfig);
    OrbitControlsConfig.enableDamping[eid] = 1;
    OrbitControlsConfig.enablePan[eid] = 0;
    OrbitControlsConfig.maxPolarAngle[eid] = ORBIT_CONTROLS_CONFIG.MAX_POLAR_ANGLE;
    OrbitControlsConfig.minPolarAngle[eid] = 0;
    OrbitControlsConfig.minDistance[eid] = orbitControls.minDistance;
    OrbitControlsConfig.maxDistance[eid] = orbitControls.maxDistance;
    OrbitControlsConfig.autoRotate[eid] = 0;
    OrbitControlsConfig.needsUpdate[eid] = 0;

    console.log('[ViewportModule] 初始化完成（OrbitControls 已挂载）');

    // 返回 cleanup（闭包捕获 ctx + state，用于 unregister 时注销 OrbitControls）
    return () => {
      if (state.orbitControls) {
        state.orbitControls.dispose();
        state.orbitControls = null;
      }
    };
  }

  /**
   * 每帧更新 — 按顺序调用各 System
   *
   * v4.0：删除 ctx.dt / ctx.elapsed / ctx.tick 的原地更新（已由 WebEngine.animate 主循环统一接管）。
   */
  update(_deltaTime: number, ctx: EngineContext): void {
    // 1. ResizeViewportSystem — 检查并处理 resize
    ResizeViewportSystem(ctx);

    // 2. OrbitControlsSystem — 更新 OrbitControls
    OrbitControlsSystem(ctx);

    // 3. CanvasManagementSystem — 处理渲染缩放
    CanvasManagementSystem(ctx);
  }

  /**
   * 销毁模块
   *
   * camera 由 CameraModule 生命周期管理；OrbitControls 的清理由 init 返回的 cleanup 处理。
   */
  dispose(ctx: EngineContext): void {
    removeModuleState(ctx, viewportModule);
    console.log('[ViewportModule] 已销毁');
  }

  // ====================================================================
  // 业务 API（实例方法） — ADR-003 保留
  // v4.0.0：首参由 GameContext 改为 EngineContext。
  // 内部通过 getModule(ctx, viewportModule).state 访问。
  // ====================================================================

  /** 设置初始相机距离（影响 OrbitControls 距离限制） */
  setInitialCameraDistance(ctx: EngineContext, distance: number): void {
    const state = tryReadState(ctx);
    if (state) state.initialCameraDistance = distance;
  }

  /**
   * 处理窗口 resize（ADR-006: 统一处理完整 resize 流程）
   * 由 WebEngine.handleResize() 代理调用。
   *
   * v3.0：简化签名 — 删除 instance 参；renderer 从参数传入（兼容旧调用方），
   * 也可通过 `getModule(ctx, rendererModule).state.renderer` 自行读取。
   */
  handleResize(ctx: EngineContext, container: HTMLElement, renderer: THREE.WebGLRenderer): void {
    const size = getElementSize(container || document.body);

    // 更新 ViewportSize Component（触发 ResizeViewportSystem）
    const vpEid = ensureSingletonEntity(ctx.world, ViewportSize);
    ViewportSize.width[vpEid] = size.width;
    ViewportSize.height[vpEid] = size.height;
    ViewportSize.dpr[vpEid] = window.devicePixelRatio || 1;
    ViewportSize.needsUpdate[vpEid] = 1;

    // 立即执行 resize 相关 System（仅写 CameraConfig 脏标记，由 cameraModule.update 下一帧消费）
    // v4.1.0：移除越界调用 CameraConfigSystem(ctx) — camera 拆出 ECS 模块后，
    // viewport 不再直接 flush 其他模块的 System，遵守模块边界。
    ResizeViewportSystem(ctx);

    this.applyRenderScale(ctx, container, renderer);
  }

  /**
   * 应用渲染分辨率缩放（对应旧版 applyRenderScale）
   */
  private applyRenderScale(ctx: EngineContext, container: HTMLElement, renderer: THREE.WebGLRenderer): void {
    const state = tryReadState(ctx);
    if (!state) return;

    const size = getElementSize(container || document.body);

    if (state.renderSizeLimit) {
      const maxArea = state.renderSizeLimit[0] * state.renderSizeLimit[1];
      state.rendererScale = Math.min(1, Math.sqrt(maxArea / (size.width * size.height)));
    } else {
      state.rendererScale = 1;
    }

    // canvas 用 CSS scale 放大回原始视觉尺寸
    renderer.domElement.style.transform = `scale(${1 / state.rendererScale})`;
    renderer.domElement.style.transformOrigin = '0 0';

    const width = size.width * state.rendererScale;
    const height = size.height * state.rendererScale;
    renderer.setSize(width, height);

    container.style.width = `${width}px`;
    container.style.height = `${height}px`;
    container.style.transformOrigin = '0 0';

    // 同步 label renderer（v3.0：从 rendererModule.state 读取）
    try {
      const rendererState = getModule<RendererModuleState>(ctx, rendererModule);
      rendererState.labelRenderer.resize(width, height);
    } catch {
      // RendererModule 未注册，忽略
    }

    if (state.rendererScale < 1) {
      console.log(
        `🖥️ [ViewportModule] renderScale=${state.rendererScale.toFixed(4)}, renderSize=${width.toFixed(0)}x${height.toFixed(0)}`,
      );
    }
  }
}

/**
 * 内部辅助：安全读取 viewportModule state
 */
function tryReadState(ctx: EngineContext): ViewportModuleState | null {
  try {
    return getModule<ViewportModuleState>(ctx, viewportModule);
  } catch {
    return null;
  }
}

// ======================== 模块单例导出（v3.0 新增 — ADR-001） ========================

/**
 * ViewportModule 全局单例
 *
 * 所有 System/Adapter 通过导入此单例引用使用 `getModule(ctx, viewportModule).state.*`。
 */
export const viewportModule = new ViewportModule();
