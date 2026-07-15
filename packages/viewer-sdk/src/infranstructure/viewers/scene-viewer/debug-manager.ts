import * as THREE from 'three';
import { PhysicsWorldManager } from './physics-world-manager';
import { GaussianSplattingManager } from './gaussian-splatting-manager';

export interface DebugConfig {
  showColliders: boolean;
  showColliderSolid: boolean; // 显示碰撞体面（半透明实体）模式；与 showColliders 共同决定碰撞体可视化
  showCharacterController: boolean;
  showPerformanceStats: boolean;
  showPhysicsInfo: boolean;
  wireframeMode: boolean;
  showTerrain: boolean;
  showCliffDetection: boolean; // 新增：显示悬崖检测射线
  showGaussianBounds: boolean; // 显示高斯泼溅地块边界
}

export interface PerformanceStats {
  fps: number;
  frameTime: number;
  physicsTime: number;
  renderTime: number;
  memoryUsage: number;
}

export class DebugManager {
  // Debug配置
  public config: DebugConfig = {
    showColliders: false,
    showColliderSolid: false,
    showCharacterController: false,
    showPerformanceStats: false,
    showPhysicsInfo: false,
    wireframeMode: false,
    showTerrain: false,
    showCliffDetection: false, // 新增：显示悬崖检测射线
    showGaussianBounds: false, // 显示高斯泼溅地块边界
  };
  private scene: THREE.Scene;
  private physicsWorldManager: PhysicsWorldManager | null = null;
  private characterManager: any = null; // 用于获取角色朝向
  private gaussianSplattingManager: GaussianSplattingManager | null = null;
  private debugGroup: THREE.Group;
  private colliderMeshes: Map<string, THREE.Mesh> = new Map();
  private characterControllerMesh: THREE.Mesh | null = null;

  private terrainMeshes: Map<string, THREE.Mesh> = new Map();

  // 悬崖检测可视化
  private cliffDetectionGroup: THREE.Group | null = null;
  private cliffRayHelpers: THREE.ArrowHelper[] = [];
  private cliffDetectionLines: THREE.Line[] = [];

  // 性能统计
  private performanceStats: PerformanceStats = {
    fps: 0,
    frameTime: 0,
    physicsTime: 0,
    renderTime: 0,
    memoryUsage: 0,
  };

  private frameCount = 0;
  private lastTime = performance.now();
  private fpsUpdateInterval = 1000; // 1秒更新一次FPS

  // 材质
  private colliderMaterials = {
    static: new THREE.MeshBasicMaterial({
      color: 0x00ff00,
      wireframe: true,
      transparent: true,
      opacity: 0.5,
    }),
    // 实体（面）模式：PBR 水泥质感 —— 几乎无金属度 + 高粗糙度 + 暖灰偏米色，
    // 在场景环境光 + 方向光下六面明暗自然，像一块块未抛光的水泥/混凝土立方体
    staticSolid: new THREE.MeshStandardMaterial({
      color: 0x9e9a92,
      metalness: 0.02,
      roughness: 0.95,
      side: THREE.DoubleSide,
    }),
    dynamic: new THREE.MeshBasicMaterial({
      color: 0xff0000,
      wireframe: true,
      transparent: true,
      opacity: 0.5,
    }),
    character: new THREE.MeshBasicMaterial({
      color: 0x0000ff,
      wireframe: true,
      transparent: true,
      opacity: 0.7,
    }),
    terrain: new THREE.MeshBasicMaterial({
      color: 0xffaa00,
      wireframe: true,
      transparent: true,
      opacity: 0.3,
    }),
    // 悬崖检测材质
    cliffRaySafe: new THREE.MeshBasicMaterial({
      color: 0x00ff00, // 绿色：安全
    }),
    cliffRayDanger: new THREE.MeshBasicMaterial({
      color: 0xff0000, // 红色：危险
    }),
    cliffRayWarning: new THREE.MeshBasicMaterial({
      color: 0xffaa00, // 橙色：警告
    }),
    // 空气墙材质：红色线框
    airwall: new THREE.MeshBasicMaterial({
      color: 0xff0000,
      wireframe: true,
      transparent: true,
      opacity: 0.6,
    }),
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.debugGroup = new THREE.Group();
    this.debugGroup.name = 'DebugGroup';
    this.scene.add(this.debugGroup);
  }

  public setPhysicsWorldManager(physicsManager: PhysicsWorldManager) {
    this.physicsWorldManager = physicsManager;
  }

  public setCharacterManager(characterManager: any) {
    this.characterManager = characterManager;
  }

  public setGaussianSplattingManager(gaussianSplattingManager: GaussianSplattingManager) {
    this.gaussianSplattingManager = gaussianSplattingManager;
  }

  /**
   * 更新debug信息
   */
  public update(deltaTime: number): void {
    this.updatePerformanceStats(deltaTime);

    if (this.config.showColliders || this.config.showColliderSolid) {
      this.updateColliderVisualization();
    }

    if (this.config.showCharacterController) {
      this.updateCharacterControllerVisualization();
    }

    if (this.config.showTerrain) {
      this.updateTerrainVisualization();
    }

    if (this.config.showCliffDetection) {
      this.updateCliffDetectionVisualization();
    }
  }

  /**
   * 设置碰撞体线框可视化状态
   * showColliders（线框）与 showColliderSolid（面）独立：
   *   - 仅勾线框 → 只显示绿色线框
   *   - 仅勾面   → 显示半透明实体 + 叠加边缘线（同时显示线和面）
   *   - 都不勾   → 不显示
   */
  public setColliderVisualization(enabled: boolean): void {
    this.config.showColliders = enabled;

    if (this.config.showColliders || this.config.showColliderSolid) {
      this.createColliderVisualization();
    } else {
      this.clearColliderVisualization();
    }

    console.log(`碰撞体线框: ${enabled ? '开启' : '关闭'}`);
  }

  /**
   * 切换碰撞体线框可视化
   */
  public toggleColliderVisualization(): void {
    this.setColliderVisualization(!this.config.showColliders);
  }

  /**
   * 设置碰撞体面（实体）显示模式状态
   * 开启时同时叠加边缘线，所以面模式实际是"线 + 面"。
   */
  public setColliderSolidVisualization(enabled: boolean): void {
    this.config.showColliderSolid = enabled;

    if (this.config.showColliders || this.config.showColliderSolid) {
      this.createColliderVisualization();
    } else {
      this.clearColliderVisualization();
    }

    console.log(`碰撞体面（实体）: ${enabled ? '开启' : '关闭'}`);
  }

  /**
   * 切换碰撞体面（实体）显示模式
   */
  public toggleColliderSolidVisualization(): void {
    this.setColliderSolidVisualization(!this.config.showColliderSolid);
  }

  /**
   * 设置角色控制器可视化状态
   */
  public setCharacterControllerVisualization(enabled: boolean): void {
    this.config.showCharacterController = enabled;

    if (enabled) {
      this.createCharacterControllerVisualization();
    } else {
      this.clearCharacterControllerVisualization();
    }

    console.log(`角色控制器可视化: ${enabled ? '开启' : '关闭'}`);
  }

  /**
   * 刷新角色控制器可视化（当胶囊体参数改变时调用）
   */
  public refreshCharacterControllerVisualization(): void {
    if (this.config.showCharacterController) {
      this.createCharacterControllerVisualization();
      console.log('🔄 角色控制器可视化已刷新');
    }
  }

  /**
   * 切换角色控制器可视化
   */
  public toggleCharacterControllerVisualization(): void {
    this.setCharacterControllerVisualization(!this.config.showCharacterController);
  }

  /**
   * 设置线框模式状态
   */
  public setWireframeMode(enabled: boolean): void {
    this.config.wireframeMode = enabled;

    // 只对非调试组中的对象应用线框模式
    this.scene.traverse((object) => {
      if (
        object instanceof THREE.Mesh &&
        object.material &&
        !this.debugGroup.children.includes(object) && // 排除调试可视化对象
        object.parent !== this.debugGroup
      ) {
        if (Array.isArray(object.material)) {
          object.material.forEach((material) => {
            if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) {
              material.wireframe = enabled;
            }
          });
        } else if (
          object.material instanceof THREE.MeshStandardMaterial ||
          object.material instanceof THREE.MeshBasicMaterial
        ) {
          object.material.wireframe = enabled;
        }
      }
    });

    console.log(`线框模式: ${enabled ? '开启' : '关闭'}`);
  }

  /**
   * 切换线框模式
   */
  public toggleWireframeMode(): void {
    this.setWireframeMode(!this.config.wireframeMode);
  }

  /**
   * 设置地形可视化状态
   */
  public setTerrainVisualization(enabled: boolean): void {
    this.config.showTerrain = enabled;

    if (enabled) {
      this.createTerrainVisualization();
    } else {
      this.clearTerrainVisualization();
    }

    console.log(`地形可视化: ${enabled ? '开启' : '关闭'}`);
  }

  /**
   * 切换地形可视化
   */
  public toggleTerrainVisualization(): void {
    this.setTerrainVisualization(!this.config.showTerrain);
  }

  /**
   * 获取性能统计信息
   */
  public getPerformanceStats(): PerformanceStats {
    return { ...this.performanceStats };
  }

  /**
   * 获取物理世界信息
   */
  public getPhysicsInfo(): any {
    if (!this.physicsWorldManager) return null;

    const world = this.physicsWorldManager.getWorld();
    if (!world) return null;

    // 获取角色朝向
    let characterRotation = null;
    if (this.characterManager) {
      const activeCharacter = this.characterManager.getActiveCharacter?.();
      if (activeCharacter) {
        const model = activeCharacter.getModel?.();
        if (model?.quaternion) {
          // 从 quaternion 转换为 Euler 角度
          const euler = new THREE.Euler().setFromQuaternion(model.quaternion, 'YXZ');
          characterRotation = {
            x: Math.round((euler.x * 180) / Math.PI),
            y: Math.round((euler.y * 180) / Math.PI),
            z: Math.round((euler.z * 180) / Math.PI),
          };
        }
      }
    }

    return {
      rigidBodyCount: this.physicsWorldManager.getAllRigidBodyIds().length,
      characterPosition: this.physicsWorldManager.getCharacterPosition(),
      characterRotation,
      isCharacterGrounded: this.physicsWorldManager.isCharacterGrounded(),
      characterVerticalVelocity: this.physicsWorldManager.getCharacterVerticalVelocity(),
      worldGravity: world.gravity,
    };
  }

  /**
   * 打印debug信息到控制台
   *
   * 末尾顺带打印 World Origin Rebase 三段坐标信息（原始世界 / 渲染 / worldOffset），
   * 这样面板上「打印调试信息」按钮一次就能给出完整诊断，不再需要单独的 logRebaseInfo 按钮。
   */
  public logDebugInfo(): void {
    console.group('🔧 Debug Information');

    console.log('📊 Performance Stats:', this.getPerformanceStats());
    console.log('🌍 Physics Info:', this.getPhysicsInfo());
    console.log('⚙️ Debug Config:', this.config);

    if (this.physicsWorldManager) {
      console.log('📦 Rigid Bodies:', this.physicsWorldManager.getAllRigidBodyIds());
    }

    console.groupEnd();

    // 顺带把 rebase 三段坐标打出来，便于排查"渲染坐标 vs 配置坐标"差异
    this.logRebaseInfo();
  }

  /**
   * 获取角色相对世界原点的累计偏移量（worldOffset）
   *
   * 真实世界坐标 = 渲染坐标 + worldOffset，UI 层（如 DebugPanel 复制 Transform 按钮）
   * 需要拼出"原始世界坐标"以便直接贴回 module.transform.position 时使用本方法。
   * gaussianSplattingManager 缺失时返回零向量（等价于 rebase 未触发）。
   */
  public getWorldOffset(): THREE.Vector3 {
    return this.gaussianSplattingManager?.getWorldOffset() ?? new THREE.Vector3();
  }

  /**
   * 打印 World Origin Rebase 相关位置信息
   *
   * 同时输出三个坐标维度，方便排查 "角色看似在地块 A，但配置中 module.transform.position 离它很远" 之类的坐标系疑惑：
   * - 原始世界位置（real world）：renderPosition + worldOffset，对应配置文件 module.transform.position 的坐标系
   * - 渲染坐标位置（rebase 后）：物理世界中角色实际所处坐标（被 offsetAllBodies 反向平移过）
   * - 累计世界偏移量：worldOffset 自身，用于直观判断 rebase 是否已经触发以及偏了多少
   */
  public logRebaseInfo(): void {
    if (!this.physicsWorldManager) {
      console.warn('🌍 logRebaseInfo: physicsWorldManager 未就绪');
      return;
    }

    const renderPos = this.physicsWorldManager.getCharacterPosition();
    if (!renderPos) {
      console.warn('🌍 logRebaseInfo: 当前没有角色位置（characterPosition 为空）');
      return;
    }

    const worldOffset = this.gaussianSplattingManager?.getWorldOffset() ?? new THREE.Vector3();
    const realWorldPos = renderPos.clone().add(worldOffset);
    const rebaseTriggered = worldOffset.lengthSq() > 0;

    console.group('🌍 World Origin Rebase Info');
    console.log(
      '📍 原始世界位置 (real world, 对照 module.transform.position):',
      `(${realWorldPos.x.toFixed(2)}, ${realWorldPos.y.toFixed(2)}, ${realWorldPos.z.toFixed(2)})`,
    );
    console.log(
      '🎬 渲染坐标位置 (rebase 后, 物理世界中实际坐标):',
      `(${renderPos.x.toFixed(2)}, ${renderPos.y.toFixed(2)}, ${renderPos.z.toFixed(2)})`,
    );
    console.log(
      '↔️ 累计世界偏移量 (worldOffset):',
      `(${worldOffset.x.toFixed(2)}, ${worldOffset.y.toFixed(2)}, ${worldOffset.z.toFixed(2)})`,
    );
    console.log(`🔁 Rebase 是否已触发: ${rebaseTriggered ? '✅ 已触发' : '❌ 尚未触发'}`);
    console.groupEnd();
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    this.clearColliderVisualization();
    this.clearCharacterControllerVisualization();
    this.clearTerrainVisualization();
    this.clearCliffDetectionVisualization();

    this.scene.remove(this.debugGroup);

    // 清理材质
    Object.values(this.colliderMaterials).forEach((material) => {
      material.dispose();
    });

    console.log('DebugManager已清理');
  }

  /**
   * 设置高斯泼溅地块边界可视化状态
   */
  public setGaussianBoundsVisualization(enabled: boolean): void {
    this.config.showGaussianBounds = enabled;

    if (this.gaussianSplattingManager) {
      this.gaussianSplattingManager.setGaussianBoundsVisible(enabled);
    }

    console.log(`高斯泼溅地块边界可视化: ${enabled ? '开启' : '关闭'}`);
  }

  /**
   * 设置高斯泼溅边界方块的 y 轴偏移量
   */
  public setGaussianBoundsYOffset(yOffset: number): void {
    if (this.gaussianSplattingManager) {
      this.gaussianSplattingManager.setGaussianBoundsYOffset(yOffset);
    }

    console.log(`高斯泼溅边界 y 轴偏移: ${yOffset}`);
  }

  /**
   * 切换高斯泼溅地块边界可视化
   */
  public toggleGaussianBoundsVisualization(): void {
    this.setGaussianBoundsVisualization(!this.config.showGaussianBounds);
  }

  /**
   * 设置悬崖检测可视化状态
   */
  public setCliffDetectionVisualization(enabled: boolean): void {
    this.config.showCliffDetection = enabled;

    if (enabled) {
      this.createCliffDetectionVisualization();
    } else {
      this.clearCliffDetectionVisualization();
    }

    // 打印悬崖检测参数
    const cliffConfig = this.physicsWorldManager?.getCliffDetectionConfig();
    if (cliffConfig) {
      console.log(`悬崖检测可视化: ${enabled ? '开启' : '关闭'}`, {
        checkDistance: cliffConfig.checkDistance,
        maxFallDistance: cliffConfig.maxFallDistance,
        safetyMargin: cliffConfig.safetyMargin,
      });
    } else {
      console.log(`悬崖检测可视化: ${enabled ? '开启' : '关闭'}`);
    }
  }

  /**
   * 切换悬崖检测可视化
   */
  public toggleCliffDetectionVisualization(): void {
    this.setCliffDetectionVisualization(!this.config.showCliffDetection);
  }

  /**
   * Phase1 阴影调试策略：碰撞体调试网格仅作为接收体，不作为投射体。
   * - receiveShadow=true：让角色/场景阴影可投到碰撞体实体面
   * - castShadow=false：避免碰撞体自身投射阴影导致画面干扰
   */
  private applyColliderShadowDebugPolicy(mesh: THREE.Mesh): void {
    mesh.receiveShadow = true;
    mesh.castShadow = false;
  }

  /**
   * 创建碰撞体可视化（只显示场景碰撞体，不包括角色控制器）
   */
  private createColliderVisualization(): void {
    if (!this.physicsWorldManager) return;

    this.clearColliderVisualization();

    const rigidBodyIds = this.physicsWorldManager.getAllRigidBodyIds();

    rigidBodyIds.forEach((id) => {
      // 跳过角色控制器的碰撞体
      if (id === 'character' || id.includes('character')) return;

      this.createSingleColliderMesh(id);
    });
  }

  /**
   * 为单个碰撞体创建可视化mesh
   */
  private createSingleColliderMesh(id: string): void {
    if (!this.physicsWorldManager) return;

    const info = this.physicsWorldManager.getRigidBodyInfo(id);
    if (!info) return;

    const position = info.rigidBody.translation();
    const rotation = info.rigidBody.rotation();
    const isStatic = info.rigidBody.isFixed();

    // 根据碰撞器类型创建可视化网格
    let geometry: THREE.BufferGeometry;
    const colliderShape = info.collider.shape;

    if (colliderShape.type === 0) {
      // Ball
      const { radius } = colliderShape as any;
      geometry = new THREE.SphereGeometry(radius, 16, 12);
    } else if (colliderShape.type === 1) {
      // Cuboid
      const { halfExtents } = colliderShape as any;
      geometry = new THREE.BoxGeometry(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2);
    } else if (colliderShape.type === 2) {
      // Capsule
      if (!isStatic) return;
      const { radius } = colliderShape as any;
      const { halfHeight } = colliderShape as any;
      geometry = new THREE.CapsuleGeometry(radius, halfHeight * 2, 8, 16);
    } else if (colliderShape.type === 5) {
      // Cylinder
      const { radius, halfHeight } = colliderShape as any;
      geometry = new THREE.CylinderGeometry(radius, radius, halfHeight * 2, 16);
    } else {
      // 对于三角网格类型，使用存储的原始几何体
      if (info.originalGeometry) {
        geometry = info.originalGeometry.clone();
      } else {
        console.warn(`碰撞体 ${id} 没有原始几何体数据，使用默认边界框`);
        geometry = new THREE.BoxGeometry(2, 2, 2);
      }
    }

    // 选择材质：
    //   - 空气墙：始终使用红色线框（不受 showColliderSolid 影响，保持高辨识度）
    //   - static 碰撞体：
    //       - showColliderSolid=true：水泥质感实体面
    //       - 否则：绿色线框
    const isAirwall = id.includes('region_replace-airwall');
    const useSolid = this.config.showColliderSolid;

    let material: THREE.Material;
    if (isAirwall) {
      material = this.colliderMaterials.airwall;
    } else if (useSolid) {
      material = this.colliderMaterials.staticSolid;
    } else {
      // 非 solid 模式下保持原行为：每个碰撞体单独 new 一个材质（避免与共享材质混用 / 便于以后差异化）
      material = new THREE.MeshBasicMaterial({
        color: 0x00ff00,
        wireframe: true,
        transparent: true,
        opacity: 0.6,
      });
    }

    const mesh = new THREE.Mesh(geometry, material);
    this.applyColliderShadowDebugPolicy(mesh);
    mesh.position.set(position.x, position.y, position.z);
    mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    mesh.name = `Collider_${id}`;

    this.colliderMeshes.set(id, mesh);
    this.debugGroup.add(mesh);
  }

  /**
   * 更新碰撞体可视化（同时检测动态新增/移除的碰撞体）
   */
  private updateColliderVisualization(): void {
    if (!this.physicsWorldManager) return;

    const currentRigidBodyIds = this.physicsWorldManager.getAllRigidBodyIds();

    // 检测新增的碰撞体并创建可视化
    for (const id of currentRigidBodyIds) {
      // 跳过角色控制器的碰撞体
      if (id === 'character' || id.includes('character')) continue;

      if (!this.colliderMeshes.has(id)) {
        // 新增的碰撞体，创建可视化
        this.createSingleColliderMesh(id);
      }
    }

    // 检测已移除的碰撞体并清理可视化
    const currentIdSet = new Set(currentRigidBodyIds);
    for (const [id, mesh] of this.colliderMeshes) {
      if (!currentIdSet.has(id)) {
        // 碰撞体已被移除，清理可视化
        this.debugGroup.remove(mesh);
        if (mesh.geometry) mesh.geometry.dispose();
        this.colliderMeshes.delete(id);
        continue;
      }

      // 更新已有碰撞体的位置和旋转
      const info = this.physicsWorldManager!.getRigidBodyInfo(id);
      if (info) {
        const position = info.rigidBody.translation();
        const rotation = info.rigidBody.rotation();

        mesh.position.set(position.x, position.y, position.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      }
    }
  }

  /**
   * 清除碰撞体可视化
   */
  private clearColliderVisualization(): void {
    this.colliderMeshes.forEach((mesh) => {
      this.debugGroup.remove(mesh);
      // 释放每个 mesh 独占的材质（非共享在 colliderMaterials 中的）；
      // 共享材质（airwall / staticSolid）不在这里释放，统一由 dispose() 负责。
      const sharedMaterials = new Set<THREE.Material>([
        this.colliderMaterials.airwall,
        this.colliderMaterials.staticSolid,
      ]);
      const mat = mesh.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          if (m && !sharedMaterials.has(m)) m.dispose();
        });
      } else if (mat && !sharedMaterials.has(mat)) {
        mat.dispose();
      }
    });
    this.colliderMeshes.clear();
  }

  /**
   * 创建角色控制器可视化
   */
  private createCharacterControllerVisualization(): void {
    if (!this.physicsWorldManager) return;

    this.clearCharacterControllerVisualization();

    // 从物理世界管理器获取实际的胶囊体参数
    const capsuleRadius = this.physicsWorldManager.getCharacterCapsuleRadius();
    const capsuleHeight = this.physicsWorldManager.getCharacterCapsuleHeight();

    // 创建胶囊形状表示角色控制器（使用实际参数）
    const geometry = new THREE.CapsuleGeometry(capsuleRadius, capsuleHeight, 8, 16);
    this.characterControllerMesh = new THREE.Mesh(geometry, this.colliderMaterials.character);
    this.characterControllerMesh.name = 'CharacterController';

    this.debugGroup.add(this.characterControllerMesh);

    console.log(`🎨 角色控制器可视化已创建 - 半径: ${capsuleRadius}m, 高度: ${capsuleHeight}m`);
  }

  /**
   * 更新角色控制器可视化
   */
  private updateCharacterControllerVisualization(): void {
    if (!this.characterControllerMesh || !this.physicsWorldManager) return;

    const position = this.physicsWorldManager.getCharacterPosition();
    this.characterControllerMesh.position.copy(position);
  }

  /**
   * 清除角色控制器可视化
   */
  private clearCharacterControllerVisualization(): void {
    if (this.characterControllerMesh) {
      this.debugGroup.remove(this.characterControllerMesh);
      this.characterControllerMesh = null;
    }
  }

  /**
   * 创建地形可视化（只显示地形碰撞体）
   */
  private createTerrainVisualization(): void {
    if (!this.physicsWorldManager) return;

    this.clearTerrainVisualization();

    const rigidBodyIds = this.physicsWorldManager.getAllRigidBodyIds();

    rigidBodyIds.forEach((id) => {
      // 只显示地形相关的碰撞体
      if (!id.includes('terrain')) return;

      const info = this.physicsWorldManager!.getRigidBodyInfo(id);
      if (!info) return;

      const position = info.rigidBody.translation();
      const rotation = info.rigidBody.rotation();

      console.log(
        `地形碰撞体 ${id}: 位置=(${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)})`,
      );

      // 使用存储的原始几何体创建地形可视化
      let geometry: THREE.BufferGeometry;

      if (info.originalGeometry) {
        geometry = info.originalGeometry.clone();
        console.log(`使用地形原始几何体，顶点数: ${geometry.attributes.position.count}`);
      } else {
        // 如果没有原始几何体，创建一个平面表示地形
        console.warn(`地形 ${id} 没有原始几何体数据，使用默认平面`);
        geometry = new THREE.PlaneGeometry(100, 100, 50, 50);
        geometry.rotateX(-Math.PI / 2); // 水平放置
      }

      // 使用橙色线框材质表示地形
      const mesh = new THREE.Mesh(geometry, this.colliderMaterials.terrain);

      // 🔧 修复：地形可视化需要与物理碰撞体完全对齐
      // 物理碰撞体有位置和旋转变换，可视化也必须应用相同的变换
      if (info.originalGeometry) {
        // 地形几何体是在局部坐标系中创建的，需要应用刚体的变换
        mesh.position.set(position.x, position.y, position.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
        console.log(
          `🔧 地形可视化应用刚体变换: 位置=(${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}), 旋转=(${rotation.x.toFixed(3)}, ${rotation.y.toFixed(3)}, ${rotation.z.toFixed(3)}, ${rotation.w.toFixed(3)})`,
        );
      } else {
        // 默认平面需要应用刚体变换
        mesh.position.set(position.x, position.y, position.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
        console.log(
          `使用默认平面，应用刚体变换: 位置=(${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)})`,
        );
      }

      mesh.name = `TerrainDebug_${id}`;

      this.terrainMeshes.set(id, mesh);
      this.debugGroup.add(mesh);
    });

    if (this.terrainMeshes.size === 0) {
      console.warn('未找到地形碰撞体进行可视化');
    } else {
      console.log(`创建了 ${this.terrainMeshes.size} 个地形可视化网格`);
    }
  }

  /**
   * 更新地形可视化
   */
  private updateTerrainVisualization(): void {
    if (!this.physicsWorldManager) return;

    this.terrainMeshes.forEach((mesh, id) => {
      const info = this.physicsWorldManager!.getRigidBodyInfo(id);
      if (info) {
        const position = info.rigidBody.translation();
        const rotation = info.rigidBody.rotation();

        mesh.position.set(position.x, position.y, position.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      }
    });
  }

  /**
   * 清除地形可视化
   */
  private clearTerrainVisualization(): void {
    this.terrainMeshes.forEach((mesh) => {
      this.debugGroup.remove(mesh);
    });
    this.terrainMeshes.clear();
  }

  /**
   * 更新性能统计
   */
  private updatePerformanceStats(deltaTime: number): void {
    this.frameCount += 1;
    const currentTime = performance.now();

    // 更新帧时间
    this.performanceStats.frameTime = deltaTime * 1000; // 转换为毫秒

    // 每秒更新一次FPS
    if (currentTime - this.lastTime >= this.fpsUpdateInterval) {
      this.performanceStats.fps = Math.round((this.frameCount * 1000) / (currentTime - this.lastTime));
      this.frameCount = 0;
      this.lastTime = currentTime;

      // 更新内存使用情况（如果可用）
      if ((performance as any).memory) {
        this.performanceStats.memoryUsage = (performance as any).memory.usedJSHeapSize / 1024 / 1024; // MB
      }
    }
  }

  /**
   * 创建悬崖检测可视化
   */
  private createCliffDetectionVisualization(): void {
    if (!this.cliffDetectionGroup) {
      this.cliffDetectionGroup = new THREE.Group();
      this.cliffDetectionGroup.name = 'CliffDetectionGroup';
      this.debugGroup.add(this.cliffDetectionGroup);
    }
  }

  /**
   * 更新悬崖检测可视化
   */
  private updateCliffDetectionVisualization(): void {
    if (!this.physicsWorldManager || !this.cliffDetectionGroup) return;

    // 清除之前的可视化
    this.clearCliffDetectionRays();

    // 获取角色胶囊体中心位置
    const capsuleCenterPosition = this.physicsWorldManager.getCharacterPosition();
    if (!capsuleCenterPosition) return;

    // 将胶囊体中心位置转换为模型脚底位置（与 base-character.ts 中的悬崖检测一致）
    // 胶囊体中心高度 = 胶囊体高度/2 + 半径
    const capsuleHeight = this.physicsWorldManager.getCharacterCapsuleHeight();
    const capsuleRadius = this.physicsWorldManager.getCharacterCapsuleRadius();
    const capsuleBottomOffset = capsuleHeight / 2 + capsuleRadius;

    const characterPosition = capsuleCenterPosition.clone();
    characterPosition.y -= capsuleBottomOffset; // 转换为模型脚底位置

    // 获取悬崖检测配置
    const config = this.physicsWorldManager.getCliffDetectionConfig();

    // 定义检测方向（8个方向）
    const directions = [
      { x: 0, z: 1, name: 'Forward' }, // 前
      { x: 1, z: 1, name: 'ForwardRight' }, // 右前
      { x: 1, z: 0, name: 'Right' }, // 右
      { x: 1, z: -1, name: 'BackRight' }, // 右后
      { x: 0, z: -1, name: 'Back' }, // 后
      { x: -1, z: -1, name: 'BackLeft' }, // 左后
      { x: -1, z: 0, name: 'Left' }, // 左
      { x: -1, z: 1, name: 'ForwardLeft' }, // 左前
    ];

    directions.forEach((dir, index) => {
      const direction = new THREE.Vector3(dir.x, 0, dir.z).normalize();

      // 检查这个方向是否有悬崖
      const hasCliff = this.physicsWorldManager!.checkCliffAhead(characterPosition, direction, config.checkDistance);

      // 创建射线可视化
      this.createCliffDetectionRay(
        characterPosition,
        direction,
        config.checkDistance,
        config.maxFallDistance,
        hasCliff,
        index,
      );
    });
  }

  /**
   * 创建单个悬崖检测射线可视化
   */
  private createCliffDetectionRay(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    checkDistance: number,
    maxFallDistance: number,
    hasCliff: boolean,
    index: number,
  ): void {
    if (!this.cliffDetectionGroup) return;

    // 计算检测点位置
    const checkPoint = origin.clone().add(direction.clone().multiplyScalar(checkDistance));
    checkPoint.y += 0.5; // 射线起始高度

    // 创建水平射线（显示检测方向）
    const horizontalGeometry = new THREE.BufferGeometry().setFromPoints([
      origin.clone().add(new THREE.Vector3(0, 0.5, 0)),
      checkPoint,
    ]);

    const horizontalMaterial = new THREE.LineBasicMaterial({
      color: hasCliff ? 0xff0000 : 0x00ff00, // 红色：危险，绿色：安全
      linewidth: 2,
    });

    const horizontalLine = new THREE.Line(horizontalGeometry, horizontalMaterial);
    horizontalLine.name = `CliffRayHorizontal_${index}`;
    this.cliffDetectionGroup.add(horizontalLine);
    this.cliffDetectionLines.push(horizontalLine);

    // 创建垂直射线（显示掉落检测）
    const verticalStart = checkPoint;
    const verticalEnd = checkPoint.clone().add(new THREE.Vector3(0, -maxFallDistance, 0));

    const verticalGeometry = new THREE.BufferGeometry().setFromPoints([verticalStart, verticalEnd]);

    const verticalMaterial = new THREE.LineBasicMaterial({
      color: hasCliff ? 0xff4444 : 0x44ff44, // 浅红色：危险，浅绿色：安全
      linewidth: 1,
      transparent: true,
      opacity: 0.6,
    });

    const verticalLine = new THREE.Line(verticalGeometry, verticalMaterial);
    verticalLine.name = `CliffRayVertical_${index}`;
    this.cliffDetectionGroup.add(verticalLine);
    this.cliffDetectionLines.push(verticalLine);

    // 在检测点添加小球标记
    const sphereGeometry = new THREE.SphereGeometry(0.05, 8, 6);
    const sphereMaterial = new THREE.MeshBasicMaterial({
      color: hasCliff ? 0xff0000 : 0x00ff00,
      transparent: true,
      opacity: 0.8,
    });

    const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
    sphere.position.copy(checkPoint);
    sphere.name = `CliffDetectionPoint_${index}`;
    this.cliffDetectionGroup.add(sphere);
  }

  /**
   * 清除悬崖检测射线
   */
  private clearCliffDetectionRays(): void {
    this.cliffDetectionLines.forEach((line) => {
      if (this.cliffDetectionGroup) {
        this.cliffDetectionGroup.remove(line);
      }
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    });
    this.cliffDetectionLines = [];

    // 清除箭头助手
    this.cliffRayHelpers.forEach((helper) => {
      if (this.cliffDetectionGroup) {
        this.cliffDetectionGroup.remove(helper);
      }
      helper.dispose();
    });
    this.cliffRayHelpers = [];

    // 清除所有检测点球体
    if (this.cliffDetectionGroup) {
      const objectsToRemove = this.cliffDetectionGroup.children.filter((child) =>
        child.name.startsWith('CliffDetectionPoint_'),
      );
      objectsToRemove.forEach((obj) => {
        this.cliffDetectionGroup!.remove(obj);
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
    }
  }

  /**
   * 清除悬崖检测可视化
   */
  private clearCliffDetectionVisualization(): void {
    this.clearCliffDetectionRays();

    if (this.cliffDetectionGroup) {
      this.debugGroup.remove(this.cliffDetectionGroup);
      this.cliffDetectionGroup = null;
    }
  }
}
