import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PhysicsWorldManager } from './physics-world-manager';
import { convertRotationToRadians } from '../../../utils';
import {
  Collision,
  LegacyCollision,
  ChunkedCollision,
  CollisionModule,
  isChunkedCollision,
} from '../../../types';

/**
 * @changelog
 * | 版本   | 变更说明                                                                 | 关联                                                    |
 * | v1.0.0 | 初始实现：单文件碰撞 GLB 整体加载                                          | REQ: 20260421-ViewerSDK-WebEngine重构                    |
 * | v2.0.0 | 分块按需加载：OBB 状态机 + loadChunk/unloadChunk + LegacyCollision 兼容      | REQ: collision-chunk-on-demand-loading                   |
 * | v2.1.0 | Region-Replace 碰撞路径：initRegionMode() + isRegionMode 标志 + regionCollisionMeshes | REQ: collision-region-replace-loading TECH: collision-region-replace-loading.md §6 |
 * | v2.2.0 | 紧邻块判定改为预计算空间邻接图：用扩展 OBB 的世界 AABB 相交替代中心距阈值，降低 neighborDistance 配置敏感性 | REQ: collision-chunk-on-demand-loading TECH: analysis §neighbor-graph |
 * | v2.3.0 | 分块加载重试机制：指数退避（最多3次）+ 成功/卸载/销毁/重初始化时清理重试状态 | REQ: collision-chunk-retry TECH: collision-manager §retry |
 * /@changelog
 *
 * @author v_djlzhou
 */

const DEG2RAD = Math.PI / 180;

/** 退避重试常量 */
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 2000; // 基础退避延迟
const RETRY_MAX_DELAY_MS = 30000; // 退避延迟上限

/**
 * CollisionManager — 碰撞模型管理器
 *
 * 支持两种模式：
 * 1. LegacyCollision：单 GLB 整体加载（向后兼容）
 * 2. ChunkedCollision：分块按需加载（基于角色位置的 OBB 状态机）
 */
export class CollisionManager {
  private scene: THREE.Scene;
  private physicsWorldManager: PhysicsWorldManager;

  // ===== Legacy 模式字段 =====
  private collisionMeshes: THREE.Object3D[] = [];
  private collisionModel: THREE.Object3D | null = null;

  // ===== Chunked 模式字段 =====
  private isChunkedMode = false;
  private isRegionMode = false;
  private chunkedConfig: ChunkedCollision | null = null;
  private modulesById: Map<string, CollisionModule> = new Map();
  private loadedModuleIds: Set<string> = new Set();
  private loadingPromises: Map<string, Promise<void>> = new Map();
  /** 重试状态：失败块的当前次数和上次尝试时间 */
  private retryState: Map<string, { retryCount: number; lastAttemptMs: number }> = new Map();
  /** 达到最大重试次数的永久失败块 */
  private permanentFailedIds: Set<string> = new Set();
  private unloadTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private abortControllers: Map<string, AbortController> = new Map();
  private collisionMeshesByModule: Map<string, THREE.Object3D[]> = new Map();
  private regionCollisionMeshes: Map<string, THREE.Object3D[]> = new Map();
  private chunkChangedCallbacks: Set<() => void> = new Set();
  /** 已加载块的 GLTF root Object3D（用于 shadow clone） */
  private moduleRoots: Map<string, THREE.Object3D> = new Map();

  private currentModuleId: string | null = null;
  private neighborModuleIds: Set<string> = new Set();
  private neighborGraph: Map<string, Set<string>> = new Map();

  /** 首屏块是否已就绪（至少加载了出生点所在块） */
  private initialChunkLoaded = false;

  /** 是否禁用动态加载（kill-switch，用于调试） */
  public disableDynamicLoad = false;

  // 复用的临时矩阵对象，避免每帧分配
  private _tmpMat4 = new THREE.Matrix4();
  private _tmpInvMat4 = new THREE.Matrix4();
  private _tmpEuler = new THREE.Euler();
  private _tmpLocalPos = new THREE.Vector3();

  constructor(scene: THREE.Scene, physicsWorldManager: PhysicsWorldManager) {
    this.scene = scene;
    this.physicsWorldManager = physicsWorldManager;
    console.log('🏗️ CollisionManager 初始化完成');
  }

  // ═══════════════════════════════════════════════════════════
  // 公开 API
  // ═══════════════════════════════════════════════════════════

  /**
   * 获取所有碰撞网格（用于弹簧臂碰撞检测）
   * 分块模式下 flatten 所有已加载块的 mesh
   */
  public getCollisionMeshes(): THREE.Object3D[] {
    const result: THREE.Object3D[] = [];
    // Chunked 模式：flatten 所有已加载块的 mesh
    if (this.isChunkedMode) {
      this.collisionMeshesByModule.forEach((meshes) => {
        result.push(...meshes);
      });
    }
    // Region-Replace 碰撞体 mesh
    this.regionCollisionMeshes.forEach((meshes) => {
      result.push(...meshes);
    });
    // Legacy 模式
    if (!this.isChunkedMode) {
      result.push(...this.collisionMeshes);
    }
    return result;
  }

  /** 获取已加载的碰撞模型根节点（Legacy 返回整体模型；Chunked 返回首屏块根节点） */
  public getCollisionModel(): THREE.Object3D | null {
    return this.collisionModel;
  }

  /** 获取指定分块的 GLTF root（用于 shadow clone 等外部操作） */
  public getModuleRoot(moduleId: string): THREE.Object3D | undefined {
    return this.moduleRoots.get(moduleId);
  }

  /** 获取当前已加载的分块 ID 集合 */
  public getLoadedModuleIdentifiers(): string[] {
    return [...this.loadedModuleIds];
  }

  /**
   * 加载场景碰撞模型（统一入口）
   * @param collision 碰撞配置（LegacyCollision 或 ChunkedCollision）
   * @param spawnPosition 角色出生点（分块模式需要用于首屏块定位）
   */
  public async loadSceneCollisionFromUrl(collision: Collision, spawnPosition?: THREE.Vector3): Promise<void> {
    if (isChunkedCollision(collision)) {
      await this.initChunkedMode(collision, spawnPosition);
    } else {
      await this.loadLegacyCollision(collision);
    }
  }

  /**
   * 以 region-replace 模块初始化碰撞体（复用 ChunkedCollision 状态机）
   *
   * 与 ChunkedCollision 完全相同的 OBB 状态机语义，仅数据来源不同：
   * - modules 来自 region-replace-config.json 中 collision_name 模块的转换
   * - file 已是完整 URL（由 SceneManager 调用方拼接好），不需要 baseUrl
   * - doLoadChunk 中通过 isRegionMode 标志跳过 worldOffset 补偿
   *
   * @param modules  从 region-replace-config.json 转换来的 CollisionModule[]
   * @param spawnPos 角色出生点（首屏块定位用）
   */
  public async initRegionMode(modules: CollisionModule[], spawnPos?: THREE.Vector3): Promise<void> {
    this.isRegionMode = true;

    const config: ChunkedCollision = {
      baseUrl: '', // file 已是完整 URL
      modules,
      loadConfig: {
        neighborDistance: 40,
        unloadDelay: 500,
        keepFootChunk: true,
      },
    };

    console.log(`🏗️ CollisionManager Region 模式初始化: ${modules.length} 个碰撞模块`);
    await this.initChunkedMode(config, spawnPos);
  }

  /**
   * 分块模式：首屏块是否已就绪
   * Legacy 模式下始终返回 true（同步加载完毕才返回）
   */
  public isInitialChunkReady(): boolean {
    if (!this.isChunkedMode) return true;
    return this.initialChunkLoaded;
  }

  /**
   * 当前是否启用 ChunkedCollision 模式
   */
  public isChunkedModeEnabled(): boolean {
    return this.isChunkedMode;
  }

  /**
   * 确保指定世界坐标所在碰撞分块已加载完成
   * @returns 成功返回 moduleId；无匹配块或加载失败返回 null
   */
  public async ensureChunkReadyAtPosition(position: THREE.Vector3): Promise<string | null> {
    if (!this.isChunkedMode || this.disableDynamicLoad || !this.chunkedConfig) {
      return null;
    }

    const { current } = this.locateModulesAtPosition(position);
    if (!current) {
      return null;
    }

    if (this.loadedModuleIds.has(current)) {
      return current;
    }

    // 注意：不检查 retryState 退避 — 主动 await 场景（如 NPC 创建等待）允许立即重试。
    // update() 中的退避延迟仅适用于被动帧循环场景，避免每帧无意义重试。
    if (this.permanentFailedIds.has(current)) {
      return null;
    }

    const existing = this.loadingPromises.get(current);
    if (existing) {
      await existing;
      return this.loadedModuleIds.has(current) ? current : null;
    }

    await this.loadChunk(current);
    return this.loadedModuleIds.has(current) ? current : null;
  }


  /**
   * 分块模式：注册块加载/卸载变化事件回调
   * @returns 取消注册函数
   */
  public onChunkChanged(callback: () => void): () => void {
    this.chunkChangedCallbacks.add(callback);
    return () => {
      this.chunkChangedCallbacks.delete(callback);
    };
  }

  /**
   * 每帧更新入口（由 SceneManager.animate() 调用）
   * 非分块模式下为空操作
   */
  public update(worldPosition: THREE.Vector3): void {
    if (!this.isChunkedMode || this.disableDynamicLoad || !this.chunkedConfig) return;

    const { current, neighbors } = this.locateModulesAtPosition(worldPosition);

    // 方案A：角色在区域间隙中（current=null）时，维持上一帧状态不动
    if (current === null && this.currentModuleId !== null) {
      return;
    }

    // 计算期望加载的块集合（必须在 early return 之前，因为重试需要）
    const desired = new Set<string>();
    if (current) desired.add(current);
    neighbors.forEach((id) => desired.add(id));

    // 重试用尽的模块在角色离开后重置：下次重新进入获得新机会
    this.permanentFailedIds.forEach((id) => {
      if (!desired.has(id)) {
        this.permanentFailedIds.delete(id);
      }
    });

    // ─── 重试：无论位置是否变化，始终检查退避重试 ───
    const toLoad: string[] = [];
    desired.forEach((id) => {
      if (this.loadedModuleIds.has(id)) return;
      if (this.loadingPromises.has(id)) return;
      if (this.permanentFailedIds.has(id)) return;

      const rs = this.retryState.get(id);
      if (rs) {
        const delay = Math.min(
          RETRY_BASE_DELAY_MS * Math.pow(2, rs.retryCount - 1),
          RETRY_MAX_DELAY_MS,
        );
        if (Date.now() - rs.lastAttemptMs < delay) return; // 未到重试时间
      }

      toLoad.push(id);
    });

    // 执行加载（包括退避到期的重试和首次加载）
    for (const id of toLoad) {
      this.loadChunk(id);
    }

    // 如果与上一帧相同且没有待重试的加载，跳过后续处理（unload、日志等无需重复）
    if (current === this.currentModuleId && this.setsEqual(neighbors, this.neighborModuleIds)) {
      return;
    }

    // ─── DEBUG: 定位变化日志 ───
    const prevCurrent = this.currentModuleId;
    if (current !== prevCurrent) {
      console.log(
        `🔍 [CollisionChunk] 定位变化: ${prevCurrent || 'null'} → ${current || 'null'}`,
        `\n   角色坐标: (${worldPosition.x.toFixed(2)}, ${worldPosition.y.toFixed(2)}, ${worldPosition.z.toFixed(2)})`,
        current ? `\n   新块center: (${this.modulesById.get(current)!.center.join(', ')}) size: (${this.modulesById.get(current)!.size.join(', ')})` : '',
      );
    }
    // ─── END DEBUG ───

    this.currentModuleId = current;
    this.neighborModuleIds = neighbors;


    // toUnload：已加载中 - 期望集合（但保留角色脚下块）
    const toUnload: string[] = [];
    const keepFootChunk = this.chunkedConfig.loadConfig.keepFootChunk !== false;
    this.loadedModuleIds.forEach((id) => {
      if (!desired.has(id)) {
        // 保留脚下块：如果角色当前在这个块内则不卸载
        if (keepFootChunk && current === id) return;
        toUnload.push(id);
      }
    });

    // ─── DEBUG: 加载/卸载决策日志 ───
    if (toLoad.length > 0 || toUnload.length > 0) {
      console.log(
        `🔍 [CollisionChunk] desired: [${[...desired].join(', ')}]`,
        `\n   loaded: [${[...this.loadedModuleIds].join(', ')}]`,
        `\n   toLoad: [${toLoad.join(', ')}]`,
        `\n   toUnload: [${toUnload.join(', ')}]`,
      );
    }
    // ─── END DEBUG ───

    // 执行卸载（带延迟）
    const unloadDelay = this.chunkedConfig.loadConfig.unloadDelay ?? 500;
    for (const id of toUnload) {
      if (!this.unloadTimers.has(id)) {
        const timer = setTimeout(() => {
          this.unloadTimers.delete(id);
          // 二次检查：卸载时仍不在期望集合中才真卸载
          if (!this.neighborModuleIds.has(id) && this.currentModuleId !== id) {
            this.unloadChunk(id);
          }
        }, unloadDelay);
        this.unloadTimers.set(id, timer);
      }
    }

    // 取消那些重新进入期望范围的块的卸载定时器
    desired.forEach((id) => {
      const timer = this.unloadTimers.get(id);
      if (timer) {
        clearTimeout(timer);
        this.unloadTimers.delete(id);
      }
    });

    // 注意：toLoad 的 loadChunk 执行已提前到 early return 之前（支持退避重试）
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    // 取消所有进行中的加载
    this.abortControllers.forEach((ctrl) => ctrl.abort());
    this.abortControllers.clear();

    // 清除所有卸载定时器
    this.unloadTimers.forEach((timer) => clearTimeout(timer));
    this.unloadTimers.clear();

    // 卸载所有已加载块
    if (this.isChunkedMode) {
      this.loadedModuleIds.forEach((id) => {
        this.physicsWorldManager.removeRigidBody(id);
        this.disposeModuleMeshes(id);
      });
      this.loadedModuleIds.clear();
      this.collisionMeshesByModule.clear();
    }

    // 清理 region-replace 碰撞体 mesh
    this.regionCollisionMeshes.forEach((meshes, id) => {
      this.physicsWorldManager.removeRigidBody(id);
      meshes.forEach((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else if (obj.material) {
            obj.material.dispose();
          }
        }
      });
    });
    this.regionCollisionMeshes.clear();

    this.retryState.clear();
    this.permanentFailedIds.clear();

    this.collisionModel = null;
    this.collisionMeshes = [];
    this.moduleRoots.clear();
    this.chunkChangedCallbacks.clear();
    console.log('🏗️ CollisionManager 资源已清理');
  }

  // ═══════════════════════════════════════════════════════════
  // 分块模式 — 内部方法
  // ═══════════════════════════════════════════════════════════

  /**
   * 初始化分块模式
   */
  private async initChunkedMode(config: ChunkedCollision, spawnPosition?: THREE.Vector3): Promise<void> {
    this.isChunkedMode = true;
    this.chunkedConfig = config;

    // 重置重试状态（新场景 = 新周期）
    this.retryState.clear();
    this.permanentFailedIds.clear();

    // 建立 modulesById 索引
    for (const module of config.modules) {
      this.modulesById.set(module.id, module);
    }

    console.log(`🏗️ CollisionManager 分块模式初始化: ${config.modules.length} 个分块`);
    this.buildNeighborGraph();

    // 定位出生点所在块及紧邻块，加载首屏
    if (spawnPosition) {
      const { current, neighbors } = this.locateModulesAtPosition(spawnPosition);
      this.currentModuleId = current;
      this.neighborModuleIds = neighbors;

      const initialIds: string[] = [];
      if (current) initialIds.push(current);
      neighbors.forEach((id) => initialIds.push(id));

      if (initialIds.length > 0) {
        // 并发加载首屏块（loadChunk 内部自动存入 loadingPromises）
        initialIds.forEach((id) => this.loadChunk(id));
        // 只 await 出生点块（必需），失败时 catch 住不阻塞初始化
        // loadChunk 内部已记录 retryState，update() 会在退避后自动重试
        if (current) {
          try {
            await this.loadingPromises.get(current);
          } catch {
            // loadChunk 已记录 retryState，首屏不阻塞
          }
        }
      }
    }

    this.initialChunkLoaded = true;
  }

  /**
   * 加载单个分块
   */
  private loadChunk(moduleId: string): Promise<void> {
    // 合并重复请求
    const existing = this.loadingPromises.get(moduleId);
    if (existing) return existing;

    const module = this.modulesById.get(moduleId);
    if (!module) {
      console.warn(`🏗️ CollisionManager: 未找到分块定义 ${moduleId}`);
      return Promise.resolve();
    }

    const abortController = new AbortController();
    this.abortControllers.set(moduleId, abortController);

    const promise = this.doLoadChunk(module, abortController.signal)
      .then(() => {
        this.retryState.delete(moduleId);
        this.loadedModuleIds.add(moduleId);
        this.loadingPromises.delete(moduleId);
        this.abortControllers.delete(moduleId);

        // 首个块加载完成时设置 collisionModel（用于 shadow setupLightMesh）
        if (!this.collisionModel && this.collisionMeshesByModule.has(moduleId)) {
          const meshes = this.collisionMeshesByModule.get(moduleId)!;
          if (meshes.length > 0) {
            this.collisionModel = meshes[0].parent || meshes[0];
          }
        }

        this.emitChunkChanged();
        console.log(`✅ 碰撞分块加载完成: ${moduleId}`);
      })
      .catch((err) => {
        this.loadingPromises.delete(moduleId);
        this.abortControllers.delete(moduleId);

        if (abortController.signal.aborted) {
          console.log(`⏹️ 碰撞分块加载已取消: ${moduleId}`);
          return;
        }

        const rs = this.retryState.get(moduleId) || { retryCount: 0, lastAttemptMs: 0 };
        rs.retryCount += 1;
        rs.lastAttemptMs = Date.now();

        if (rs.retryCount >= MAX_RETRIES) {
          this.permanentFailedIds.add(moduleId);
          this.retryState.delete(moduleId);
          console.error(`❌ 碰撞分块永久加载失败（${rs.retryCount}次）: ${moduleId}`, err);
        } else {
          this.retryState.set(moduleId, rs);
          const nextDelay = Math.min(
            RETRY_BASE_DELAY_MS * Math.pow(2, rs.retryCount - 1),
            RETRY_MAX_DELAY_MS,
          );
          console.warn(
            `⚠️ 碰撞分块加载失败（${rs.retryCount}/${MAX_RETRIES}），` +
            `约 ${(nextDelay / 1000).toFixed(1)}s 后重试: ${moduleId}`,
            err instanceof Error ? err.message : err,
          );
        }
      });

    this.loadingPromises.set(moduleId, promise);
    return promise;
  }

  /**
   * 实际加载单块 GLB 并创建物理碰撞体
   */
  private async doLoadChunk(module: CollisionModule, signal: AbortSignal): Promise<void> {
    const baseUrl = this.chunkedConfig?.baseUrl || '';
    const url = module.file.startsWith('http') ? module.file : baseUrl + module.file;

    console.log(`🏗️ 开始加载碰撞分块: ${module.id} (${url})`);

    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);

    // 检查是否已被 abort
    if (signal.aborted) {
      this.disposeGltfScene(gltf.scene);
      throw new Error('aborted');
    }

    const sceneModel = gltf.scene;

    
    const worldOffset =  this.physicsWorldManager.getWorldOffset();
    const position = new THREE.Vector3(
      -worldOffset.x,
      -worldOffset.y,
      -worldOffset.z,
    );

    const rotation = convertRotationToRadians(module.rotation);
    const euler = new THREE.Euler(rotation[0], rotation[1], rotation[2]);

    // 创建物理碰撞体
    this.physicsWorldManager.createMeshColliderFromGLB(
      module.id,
      sceneModel,
      position,
      euler,
      new THREE.Vector3(1, 1, 1),
      true,
    );

    // 收集碰撞网格
    const meshes: THREE.Object3D[] = [];
    sceneModel.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData.isCollider = true;
        meshes.push(child);
      }
    });

    this.collisionMeshesByModule.set(module.id, meshes);
    this.moduleRoots.set(module.id, sceneModel);
  }

  /**
   * 卸载单个分块
   */
  private unloadChunk(moduleId: string): void {
    if (!this.loadedModuleIds.has(moduleId)) return;

    // 移除物理刚体
    this.physicsWorldManager.removeRigidBody(moduleId);

    // 回收 mesh 资源
    this.disposeModuleMeshes(moduleId);

    this.loadedModuleIds.delete(moduleId);
    this.retryState.delete(moduleId);
    this.moduleRoots.delete(moduleId);
    this.emitChunkChanged();
    console.log(`🗑️ 碰撞分块已卸载: ${moduleId}`);
  }

  // ═══════════════════════════════════════════════════════════
  // OBB 算法
  // ═══════════════════════════════════════════════════════════

  /**
   * OBB 包含判定：世界点逆变换到块本地坐标系后做 AABB 检测
   */
  public isPositionInOBB(pos: THREE.Vector3, module: CollisionModule): boolean {
    // 构造块的变换矩阵：Translate(center) * RotateXYZ(rotation)
    this._tmpEuler.set(
      module.rotation[0] * DEG2RAD,
      module.rotation[1] * DEG2RAD,
      module.rotation[2] * DEG2RAD,
    );
    this._tmpMat4.makeRotationFromEuler(this._tmpEuler);
    this._tmpMat4.setPosition(module.center[0], module.center[1], module.center[2]);

    // 逆变换：世界 → 本地
    this._tmpInvMat4.copy(this._tmpMat4).invert();
    this._tmpLocalPos.copy(pos).applyMatrix4(this._tmpInvMat4);

    // AABB 判定
    const halfW = module.size[0] / 2;
    const halfH = module.size[1] / 2;
    const halfD = module.size[2] / 2;

    return (
      Math.abs(this._tmpLocalPos.x) <= halfW &&
      Math.abs(this._tmpLocalPos.y) <= halfH &&
      Math.abs(this._tmpLocalPos.z) <= halfD
    );
  }

  /**
   * 构建分块空间邻接图
   *
   * 用扩展 OBB 的世界 AABB 相交替代中心距阈值：
   * - 自适应不同尺寸/旋转/布局的分块
   * - 允许少量建模缝隙，降低 neighborDistance 配置敏感性
   * - 运行时可直接查表获得紧邻块
   */
  private buildNeighborGraph(): void {
    this.neighborGraph.clear();

    const modules = Array.from(this.modulesById.values());
    if (modules.length === 0) return;

    const maxModuleSize = modules.reduce((maxSize, module) => {
      return Math.max(maxSize, module.size[0], module.size[2]);
    }, 0);
    const fallbackNeighborDistance = this.chunkedConfig?.loadConfig.neighborDistance ?? 0;
    const adjacencyMargin = Math.max(maxModuleSize * 0.1, Math.min(fallbackNeighborDistance * 0.25, 5), 0.5);

    const expandedBounds = new Map<string, THREE.Box3>();
    for (const module of modules) {
      this.neighborGraph.set(module.id, new Set());
      expandedBounds.set(module.id, this.computeExpandedModuleBounds(module, adjacencyMargin));
    }

    for (let i = 0; i < modules.length; i++) {
      for (let j = i + 1; j < modules.length; j++) {
        const moduleA = modules[i];
        const moduleB = modules[j];
        const boundsA = expandedBounds.get(moduleA.id);
        const boundsB = expandedBounds.get(moduleB.id);
        if (!boundsA || !boundsB || !boundsA.intersectsBox(boundsB)) {
          continue;
        }
        this.neighborGraph.get(moduleA.id)?.add(moduleB.id);
        this.neighborGraph.get(moduleB.id)?.add(moduleA.id);
      }
    }
  }

  /**
   * 计算扩展 OBB 对应的世界 AABB，用于邻接图判定
   */
  private computeExpandedModuleBounds(module: CollisionModule, margin: number): THREE.Box3 {
    this._tmpEuler.set(
      module.rotation[0] * DEG2RAD,
      module.rotation[1] * DEG2RAD,
      module.rotation[2] * DEG2RAD,
    );
    this._tmpMat4.makeRotationFromEuler(this._tmpEuler);
    this._tmpMat4.setPosition(module.center[0], module.center[1], module.center[2]);

    const halfW = module.size[0] / 2 + margin;
    const halfH = module.size[1] / 2 + margin;
    const halfD = module.size[2] / 2 + margin;
    const bounds = new THREE.Box3();

    for (const x of [-halfW, halfW]) {
      for (const y of [-halfH, halfH]) {
        for (const z of [-halfD, halfD]) {
          this._tmpLocalPos.set(x, y, z).applyMatrix4(this._tmpMat4);
          bounds.expandByPoint(this._tmpLocalPos);
        }
      }
    }

    return bounds;
  }

  /**
   * 定位角色当前所在块及紧邻块
   */
  public locateModulesAtPosition(pos: THREE.Vector3): { current: string | null; neighbors: Set<string> } {
    let currentId: string | null = null;
    let bestDistance = Infinity;
    const neighbors = new Set<string>();

    this.modulesById.forEach((module, id) => {
      if (this.isPositionInOBB(pos, module)) {
        // 多块重叠时取中心距最近的
        const dx = pos.x - module.center[0];
        const dy = pos.y - module.center[1];
        const dz = pos.z - module.center[2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < bestDistance) {
          bestDistance = dist;
          currentId = id;
        }
      }
    });

    if (currentId) {
      this.neighborGraph.get(currentId)?.forEach((id) => neighbors.add(id));
    }

    return { current: currentId, neighbors };
  }


  // ═══════════════════════════════════════════════════════════
  // Legacy 模式（向后兼容）
  // ═══════════════════════════════════════════════════════════

  private async loadLegacyCollision(collision: LegacyCollision): Promise<void> {
    try {
      console.log('🏗️ 开始加载场景碰撞模型:', collision.url);

      const loader = new GLTFLoader();
      const sceneGltf = await loader.loadAsync(collision.url);
      const sceneModel = sceneGltf.scene;
      this.collisionModel = sceneModel;
      const rotation = convertRotationToRadians(collision.transform.rotation);

      sceneModel.position.set(
        collision.transform.position[0],
        collision.transform.position[1],
        collision.transform.position[2],
      );
      sceneModel.rotation.set(rotation[0], rotation[1], rotation[2]);
      sceneModel.scale.set(
        collision.transform.scale[0],
        collision.transform.scale[1],
        collision.transform.scale[2],
      );

      // 收集碰撞网格
      let meshCount = 0;
      sceneModel.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.isCollider = true;
          this.collisionMeshes.push(child);
          meshCount++;
        }
      });
      console.log(`🎯 CollisionManager: 收集了 ${meshCount} 个碰撞网格`);

      // 创建物理碰撞体
      this.physicsWorldManager.createMeshColliderFromGLB(
        'scene_collision',
        sceneModel,
        new THREE.Vector3(
          collision.transform.position[0],
          collision.transform.position[1],
          collision.transform.position[2],
        ),
        new THREE.Euler(rotation[0], rotation[1], rotation[2]),
        new THREE.Vector3(
          collision.transform.scale[0],
          collision.transform.scale[1],
          collision.transform.scale[2],
        ),
        true,
      );

      console.log('✅ 场景碰撞模型加载完成');
    } catch (error) {
      console.error('❌ 场景碰撞模型加载失败:', error);
      throw error;
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 工具方法
  // ═══════════════════════════════════════════════════════════

  private emitChunkChanged(): void {
    this.chunkChangedCallbacks.forEach((cb) => cb());
  }

  private setsEqual(a: Set<string>, b: Set<string>): boolean {
    if (a.size !== b.size) return false;
    for (const item of a) {
      if (!b.has(item)) return false;
    }
    return true;
  }

  private disposeModuleMeshes(moduleId: string): void {
    const meshes = this.collisionMeshesByModule.get(moduleId);
    if (meshes) {
      for (const obj of meshes) {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else if (obj.material) {
            obj.material.dispose();
          }
        }
      }
      this.collisionMeshesByModule.delete(moduleId);
    }
  }

  private disposeGltfScene(scene: THREE.Group): void {
    scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else if (child.material) {
          child.material.dispose();
        }
      }
    });
  }
}
