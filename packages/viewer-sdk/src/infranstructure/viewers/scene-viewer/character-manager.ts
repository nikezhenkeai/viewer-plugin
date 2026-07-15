/**
 * @changelog
 * | 版本   | 变更说明 | 关联 |
 * | v1.0.0 | 初始实现：角色加载、动画与染色能力 | REQ: viewer-character-core TECH: scene-viewer character pipeline |
 * | v1.1.0 | 移除 optimizeMaterial 材质 hack；染色新增 _origMaterialFlags 快照恢复，避免破坏 glTF BLEND/MASK | REQ: 20260603-fix-character-material-hacks TECH: plan.md character section |
 * /@changelog
 *
 * @author DannyCheung
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import dracoDecoderJsUrl from 'three/examples/jsm/libs/draco/draco_decoder.js?url';
import dracoWasmWrapperJsUrl from 'three/examples/jsm/libs/draco/draco_wasm_wrapper.js?url';
import dracoDecoderWasmUrl from 'three/examples/jsm/libs/draco/draco_decoder.wasm?url';
import RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorldManager } from './physics-world-manager';
import { AnimationManager } from './animation-manager';
import { Character } from './character';
import { LocalModelConfig, TARGET_CHARACTER_HEIGHT } from './constant';
import { CharacterModelInfo } from '../../../types';
import { ColorUtils } from '../../../utils/color';
import { convertRotationToRadians } from '../../../utils';
import { CapsuleManager, CameraParamsOverride } from './capsule-manager';

const DRACO_DECODER_ASSET_URLS = [dracoDecoderJsUrl, dracoWasmWrapperJsUrl, dracoDecoderWasmUrl] as const;

/**
 * 从资源 URL 中提取目录路径（兼容 hash 文件名与 query/hash 后缀）
 */
function getAssetDirectory(url: string): string {
  const withoutQueryOrHash = url.split(/[?#]/)[0] || url;
  const lastSlashIndex = withoutQueryOrHash.lastIndexOf('/');
  if (lastSlashIndex < 0) {
    return './';
  }
  return `${withoutQueryOrHash.slice(0, lastSlashIndex + 1)}`;
}

const DRACO_DECODER_PATH = getAssetDirectory(dracoDecoderJsUrl);

interface ResolvedTransparentMaterialPolicy {
  enabled: boolean;
  defaults: {
    transparent: boolean;
    alphaTest: number;
    depthWrite: boolean;
  };
  materialMap: Map<string, { transparent?: boolean; alphaTest?: number; depthWrite?: boolean }>;
}

/**
 * CharacterManager 类 - 管理角色的创建、销毁和生命周期
 */
export class CharacterManager {
  private scene: THREE.Scene;
  private physicsWorldManager: PhysicsWorldManager;
  private orbitControl: OrbitControls;
  private camera: THREE.Camera;

  // 角色管理
  private characters: Map<string, Character> = new Map();
  private activeCharacterId: string | null = null;
  private characterIdCounter = 0;

  // 默认参数
  private defaultSpawnPoint: THREE.Vector3;
  private defaultCapsuleManager: CapsuleManager;
  private defaultCapsuleRadius: number;
  private defaultCapsuleHeight: number;
  private defaultCapsuleBottomOffset: number;
  private cameraParamsOverride?: CameraParamsOverride;

  // 动态模型配置
  private dynamicModelConfigs: Map<string, CharacterModelInfo> = new Map();

  // GLTF / Draco 加载器（支持 draco 压缩模型）
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;

  constructor(
    scene: THREE.Scene,
    physicsWorldManager: PhysicsWorldManager,
    spawnPoint: THREE.Vector3,
    orbitControls: OrbitControls,
    camera: THREE.Camera,
    targetHeight: number = TARGET_CHARACTER_HEIGHT,
    cameraParamsOverride?: CameraParamsOverride,
  ) {
    this.scene = scene;
    this.physicsWorldManager = physicsWorldManager;
    this.defaultSpawnPoint = spawnPoint;
    this.orbitControl = orbitControls;
    this.camera = camera;
    this.cameraParamsOverride = cameraParamsOverride;

    this.gltfLoader = new GLTFLoader();
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderConfig({ type: 'wasm' });
    this.dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    if (DRACO_DECODER_ASSET_URLS.some((url) => !url.startsWith(DRACO_DECODER_PATH))) {
      console.warn('⚠️ Draco 资源路径不一致，可能导致解码器加载失败', {
        decoderPath: DRACO_DECODER_PATH,
        assets: DRACO_DECODER_ASSET_URLS,
      });
    }

    // 创建默认的胶囊体管理器（传入摄像机覆盖参数）
    this.defaultCapsuleManager = new CapsuleManager(targetHeight, false, cameraParamsOverride);
    const capsuleParams = this.defaultCapsuleManager.getParams();
    this.defaultCapsuleRadius = capsuleParams.radius;
    this.defaultCapsuleHeight = capsuleParams.height;
    this.defaultCapsuleBottomOffset = capsuleParams.bottomOffset;

    console.log(
      `🎮 CharacterManager 初始化 - 目标高度: ${targetHeight}m, 胶囊体参数:`,
      capsuleParams,
      '\n摄像头参数:',
      this.defaultCapsuleManager.getCameraParams(),
    );
  }

  /**
   * 创建新角色
   */
  public async createCharacter(config?: {
    modelId?: string;
    spawnPoint?: THREE.Vector3;
    targetHeight?: number; // 新增：目标角色高度
    capsuleRadius?: number; // 保留用于自定义
    capsuleHeight?: number; // 保留用于自定义
    setAsActive?: boolean;
  }): Promise<string> {
    this.characterIdCounter += 1;
    const characterId = `character_${this.characterIdCounter}`;

    // 使用配置或默认值
    const modelId = config?.modelId || this.getDefaultModelId();
    const spawnPoint = config?.spawnPoint || this.defaultSpawnPoint.clone();

    // 计算胶囊体参数
    let capsuleRadius: number;
    let capsuleHeight: number;
    let capsuleBottomOffset: number;
    let targetHeight: number;

    if (config?.targetHeight !== undefined) {
      // 如果指定了目标高度，根据高度计算胶囊体参数
      targetHeight = config.targetHeight;
      const capsuleManager = new CapsuleManager(targetHeight);
      const capsuleParams = capsuleManager.getParams();
      capsuleRadius = capsuleParams.radius;
      capsuleHeight = capsuleParams.height;
      capsuleBottomOffset = capsuleParams.bottomOffset;
      console.log(`📏 使用自定义高度 ${targetHeight}m, 计算胶囊体参数:`, capsuleParams);
    } else if (config?.capsuleRadius !== undefined || config?.capsuleHeight !== undefined) {
      // 如果直接指定了胶囊体参数，使用指定的值
      capsuleRadius = config?.capsuleRadius || this.defaultCapsuleRadius;
      capsuleHeight = config?.capsuleHeight || this.defaultCapsuleHeight;
      // 手动计算 bottomOffset
      capsuleBottomOffset = capsuleHeight / 2 + capsuleRadius;
      // 根据胶囊体参数反推目标高度
      targetHeight = capsuleHeight + 2 * capsuleRadius;
      console.log(`📏 使用自定义胶囊体参数: radius=${capsuleRadius}, height=${capsuleHeight}`);
    } else {
      // 使用默认值
      capsuleRadius = this.defaultCapsuleRadius;
      capsuleHeight = this.defaultCapsuleHeight;
      capsuleBottomOffset = this.defaultCapsuleBottomOffset;
      targetHeight = TARGET_CHARACTER_HEIGHT;
    }

    // 获取模型配置
    const modelConfig = this.getModelConfigById(modelId);
    if (!modelConfig) {
      throw new Error(`找不到模型配置: ${modelId}`);
    }

    console.log(`🎮 开始创建角色: ${characterId} (模型: ${modelId})`);

    // 创建角色实例
    const character = new Character(
      characterId,
      modelConfig,
      this.scene,
      this.physicsWorldManager,
      spawnPoint,
      this.orbitControl,
      this.camera,
      capsuleRadius,
      capsuleHeight,
      capsuleBottomOffset,
      targetHeight, // 传递目标高度参数
      this.cameraParamsOverride, // 传递摄像机参数覆盖
    );

    // 加载角色模型和动画
    await this.loadCharacterModel(character);

    // 设置物理控制器
    await this.setupCharacterPhysics(character);

    // 添加到管理列表
    this.characters.set(characterId, character);

    // 设置为活跃角色（如果指定或者是第一个角色）
    if (config?.setAsActive !== false && (config?.setAsActive || this.activeCharacterId === null)) {
      this.setActiveCharacter(characterId);
    }
    console.log(`✅ 角色创建成功: ${characterId}`, this.orbitControl.enabled);
    return characterId;
  }

  /**
   * 初始化默认角色（兼容性方法）
   */
  public async init(): Promise<void> {
    try {
      console.log('🎮 开始初始化默认角色...');
      const characterId = await this.createCharacter({ setAsActive: true });
      console.log(`✅ 默认角色初始化完成: ${characterId}`);
    } catch (error) {
      console.error('❌ 默认角色初始化失败:', error);
      throw error;
    }
  }

  /**
   * 销毁角色
   */
  public destroyCharacter(characterId: string): boolean {
    const character = this.characters.get(characterId);
    if (!character) {
      console.warn(`⚠️ 角色不存在: ${characterId}`);
      return false;
    }

    // 如果是活跃角色，需要先切换到其他角色或清空
    if (this.activeCharacterId === characterId) {
      const otherCharacterIds = Array.from(this.characters.keys()).filter((id) => id !== characterId);
      if (otherCharacterIds.length > 0) {
        this.setActiveCharacter(otherCharacterIds[0]);
      } else {
        this.activeCharacterId = null;
      }
    }

    // 移除物理控制器
    this.physicsWorldManager.removeCharacterController();

    // 销毁角色
    character.dispose();
    this.characters.delete(characterId);

    console.log(`🗑️ 角色已销毁: ${characterId}`);
    return true;
  }

  /**
   * 销毁所有角色
   */
  public destroyAllCharacters(): void {
    const characterIds = Array.from(this.characters.keys());
    characterIds.forEach((id) => this.destroyCharacter(id));
    this.activeCharacterId = null;
    console.log('🗑️ 所有角色已销毁');
  }

  /**
   * 设置活跃角色
   */
  public setActiveCharacter(characterId: string): boolean {
    const character = this.characters.get(characterId);
    if (!character) {
      console.warn(`⚠️ 角色不存在: ${characterId}`);
      return false;
    }

    this.activeCharacterId = characterId;

    // 初始化摄像机角度和高度
    const model = character.getModel();
    if (model) {
      const direction = new THREE.Vector3();
      this.camera.getWorldDirection(direction);

      const offset = new THREE.Vector3();
      offset.subVectors(this.camera.position, model.position);

      // 更新摄像机目标
      this.updateCameraForActiveCharacter();
    }

    console.log(`🎯 活跃角色设置为: ${characterId}`);
    return true;
  }

  /**
   * 获取活跃角色
   */
  public getActiveCharacter(): Character | null {
    if (!this.activeCharacterId) {
      return null;
    }
    return this.characters.get(this.activeCharacterId) || null;
  }

  /**
   * 获取活跃角色ID
   */
  public getActiveCharacterId(): string | null {
    return this.activeCharacterId;
  }

  /**
   * 获取角色
   */
  public getCharacter(characterId: string): Character | null {
    return this.characters.get(characterId) || null;
  }

  /**
   * 获取所有角色
   */
  public getAllCharacters(): Character[] {
    return Array.from(this.characters.values());
  }

  /**
   * 获取所有角色ID
   */
  public getAllCharacterIds(): string[] {
    return Array.from(this.characters.keys());
  }

  /**
   * 获取角色数量
   */
  public getCharacterCount(): number {
    return this.characters.size;
  }

  /**
   * 切换角色模型
   */
  public async switchCharacterModel(characterId: string, modelId: string): Promise<void> {
    const character = this.characters.get(characterId);
    if (!character) {
      throw new Error(`角色不存在: ${characterId}`);
    }

    const modelConfig = this.getModelConfigById(modelId);
    if (!modelConfig) {
      throw new Error(`找不到模型配置: ${modelId}`);
    }

    console.log(`🔄 切换角色 ${characterId} 的模型: ${modelId}`);

    // 保存当前位置和状态
    const currentPosition = character.getPosition();
    const currentRotation = character.getRotation();
    const currentScale = character.getScale();

    // 销毁当前模型
    character.dispose();

    // 重新创建角色（使用新的模型配置）
    const newCharacter = new Character(
      characterId,
      modelConfig,
      this.scene,
      this.physicsWorldManager,
      currentPosition,
      this.orbitControl,
      this.camera,
      this.defaultCapsuleRadius,
      this.defaultCapsuleHeight,
      this.defaultCapsuleBottomOffset,
      this.defaultCapsuleManager.getTargetHeight(),
      this.cameraParamsOverride,
    );

    // 加载新模型
    await this.loadCharacterModel(newCharacter);

    // 恢复位置和状态
    newCharacter.setPosition(currentPosition);
    newCharacter.setRotation(currentRotation);
    newCharacter.setScale(currentScale);

    // 更新角色引用
    this.characters.set(characterId, newCharacter);

    console.log(`✅ 角色 ${characterId} 模型切换完成: ${modelId}`);
  }

  /**
   * 更新所有角色（主循环调用）
   */
  public update(delta: number, keysPressed: Record<string, boolean>, isOrbitControlActive = false): void {
    // 只更新活跃角色
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.update(delta, keysPressed, isOrbitControlActive);
    }
  }

  /**
   * 更新摇杆输入（传递给活跃角色）
   */
  public updateJoystick(data: { x: number; y: number; distance: number; edgeRatio: number }): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.updateJoystick(data);
    }
  }

  /**
   * 更新触摸增量（传递给活跃角色）
   */
  public updateTouchDelta(delta: { x: number; y: number }): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.updateTouchDelta(delta);
    }
  }

  /**
   * 更新摄像机旋转速度（传递给活跃角色）
   */
  public updateCameraRotationSpeed(speed: number): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.updateCameraRotationSpeed(speed);
    }
  }

  /**
   * 切换跑步模式（传递给活跃角色）
   */
  public switchRunToggle(): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.switchRunToggle();
    }
  }

  /**
   * 设置弹簧臂碰撞检测对象（传递给活跃角色）
   */
  public setSpringArmCollisionObjects(objects: THREE.Object3D[]): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.setSpringArmCollisionObjects(objects);
    }
  }

  /**
   * 添加弹簧臂碰撞检测对象（传递给活跃角色）
   */
  public addSpringArmCollisionObject(object: THREE.Object3D): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.addSpringArmCollisionObject(object);
    }
  }

  /**
   * 移除弹簧臂碰撞检测对象（传递给活跃角色）
   */
  public removeSpringArmCollisionObject(object: THREE.Object3D): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.removeSpringArmCollisionObject(object);
    }
  }

  /**
   * 启用/禁用弹簧臂（传递给活跃角色）
   */
  public setSpringArmEnabled(enabled: boolean): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.setSpringArmEnabled(enabled);
    }
  }

  /**
   * 获取弹簧臂是否启用
   */
  public isSpringArmEnabled(): boolean {
    const activeCharacter = this.getActiveCharacter();
    return activeCharacter?.isSpringArmEnabled() ?? false;
  }

  /**
   * 启用/禁用弹簧臂碰撞检测（传递给活跃角色）
   */
  public setSpringArmCollisionEnabled(enabled: boolean): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.setSpringArmCollisionEnabled(enabled);
    }
  }

  /**
   * 设置弹簧臂使用 Rapier 物理世界（传递给活跃角色）
   */
  public setSpringArmRapierWorld(world: RAPIER.World | null): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.setSpringArmRapierWorld(world);
    }
  }

  /**
   * 设置弹簧臂排除的角色碰撞体（传递给活跃角色）
   */
  public setSpringArmCharacterCollider(collider: RAPIER.Collider | null): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.setSpringArmCharacterCollider(collider);
    }
  }

  /**
   * 更新弹簧臂配置（传递给活跃角色）
   */
  public updateSpringArmConfig(config: {
    targetArmLength?: number;
    minArmLength?: number;
    probeRadius?: number;
    enableCollision?: boolean;
    collisionRecoverySpeed?: number;
    collisionShrinkSpeed?: number;
  }): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.updateSpringArmConfig(config);
    }
  }

  /**
   * 设置世界八叉树碰撞检测（应用到所有角色）
   */
  public setWorldOctree(octree: Octree, collider: Capsule): void {
    this.characters.forEach((character) => {
      character.setWorldOctree(octree, collider);
    });
    console.log('🌍 所有角色的 Octree 碰撞检测已设置');
  }

  /**
   * 设置悬崖检测配置（传递给活跃角色）
   */
  public setCliffDetection(enabled: boolean, behaviorMode: 'block' | 'slide' | 'slow' = 'slide'): void {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      activeCharacter.setCliffDetection(enabled, behaviorMode);
    }
  }

  /**
   * 获取悬崖检测状态（从活跃角色获取）
   */
  public getCliffDetectionStatus(): { enabled: boolean; mode: string } {
    const activeCharacter = this.getActiveCharacter();
    if (activeCharacter) {
      return activeCharacter.getCliffDetectionStatus();
    }
    return { enabled: false, mode: 'slide' };
  }

  /**
   * 设置物理世界管理器（已在构造函数中设置）
   */
  public setPhysicsWorldManager(physicsWorldManager: PhysicsWorldManager): void {
    this.physicsWorldManager = physicsWorldManager;
    console.log('🌍 物理世界管理器已更新');
  }

  /**
   * 添加动态模型配置
   */
  public addDynamicModelConfig(config: CharacterModelInfo): void {
    const key = config.id;
    this.dynamicModelConfigs.set(key, config);
    console.log(`🔧 添加动态模型配置: ${config.name} (${key})`);
  }

  /**
   * 获取所有动态模型配置
   */
  public getDynamicModelConfigs(): Map<string, CharacterModelInfo> {
    return new Map(this.dynamicModelConfigs);
  }

  /**
   * 获取默认模型ID
   */
  public getDefaultModelId(): string {
    return LocalModelConfig.default;
  }

  /**
   * 根据模型ID获取模型配置
   */
  public getModelConfigById(id: string): CharacterModelInfo | undefined {
    // 优先使用动态配置
    const dynamicConfig = this.dynamicModelConfigs.get(id);
    if (dynamicConfig) {
      return dynamicConfig;
    }

    // 回退到本地配置
    return LocalModelConfig.models.find((model) => model.id === id);
  }

  /**
   * 根据模型名称获取模型配置
   */
  public getModelConfigByName(name: string): CharacterModelInfo | undefined {
    // 检查动态配置
    for (const config of this.dynamicModelConfigs.values()) {
      if (config.name === name) {
        return config;
      }
    }

    // 回退到本地配置
    return LocalModelConfig.models.find((model) => model.name === name);
  }

  /**
   * 根据模型文件路径获取模型配置
   */
  public getModelConfigByFilePath(filePath: string): CharacterModelInfo | undefined {
    // 检查动态配置
    for (const config of this.dynamicModelConfigs.values()) {
      if (config.modelFilePath === filePath) {
        return config;
      }
    }

    // 回退到本地配置
    return LocalModelConfig.models.find((model) => model.modelFilePath === filePath);
  }

  /**
   * 计算模型的自动缩放值以达到目标高度
   */
  public calculateAutoScale(model: THREE.Group, targetHeight: number = TARGET_CHARACTER_HEIGHT): number {
    // 保存当前的变换状态
    const originalScale = model.scale.clone();
    const originalPosition = model.position.clone();
    const originalRotation = model.rotation.clone();

    // 重置模型变换以获取原始尺寸
    model.scale.set(1, 1, 1);
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);

    // 更新模型的世界矩阵
    model.updateMatrixWorld(true);

    // 计算原始边界框
    const box = new THREE.Box3().setFromObject(model);
    const modelHeight = box.max.y - box.min.y;

    // 恢复原始变换状态
    model.scale.copy(originalScale);
    model.position.copy(originalPosition);
    model.rotation.copy(originalRotation);
    model.updateMatrixWorld(true);

    if (modelHeight <= 0) {
      console.warn('⚠️ 模型高度计算异常，使用默认缩放值 1.0');
      return 1.0;
    }

    const scale = targetHeight / modelHeight;
    console.log(`📏 自动缩放计算:`);
    console.log(`   模型原始高度: ${modelHeight.toFixed(3)}`);
    console.log(`   边界框范围: Y轴 ${box.min.y.toFixed(3)} 到 ${box.max.y.toFixed(3)}`);
    console.log(`   目标高度: ${targetHeight.toFixed(3)}m`);
    console.log(`   计算缩放值: ${scale.toFixed(6)}`);

    return scale;
  }

  /**
   * 获取活跃角色的动画管理器（兼容性方法）
   */
  public get animationManager(): AnimationManager | undefined {
    const activeCharacter = this.getActiveCharacter();
    return activeCharacter?.getAnimationManager();
  }

  /**
   * 获取活跃角色的当前模型ID（兼容性方法）
   */
  public get currentModelId(): string {
    const activeCharacter = this.getActiveCharacter();
    return activeCharacter?.getModelConfig().id || '';
  }

  /**
   * 销毁管理器
   */
  public dispose(): void {
    // 销毁所有角色
    this.destroyAllCharacters();

    // 清理动态配置
    this.dynamicModelConfigs.clear();

    // 释放 Draco 解码器资源
    this.dracoLoader.dispose();

    console.log('🗑️ 角色管理器已销毁');
  }

  /**
   * 加载角色模型
   */
  private async loadCharacterModel(character: Character): Promise<void> {
    const modelConfig = character.getModelConfig();

    // 获取文件扩展名，支持 Blob URL
    let fileExtension: string | undefined;
    const modelPath = modelConfig.modelFilePath;

    if (modelPath.startsWith('blob:')) {
      // 对于 Blob URL，使用配置中的 fileType 或从模型名称推断
      fileExtension = modelConfig.fileType;
      if (!fileExtension) {
        // 尝试从 id 中获取（本地模型 id 可能包含原始文件名）
        const idParts = modelConfig.id.split('_');
        const lastPart = idParts[idParts.length - 1];
        if (lastPart) {
          const extMatch = lastPart.match(/\.(glb|fbx)$/i);
          if (extMatch) {
            fileExtension = extMatch[1].toLowerCase();
          }
        }
      }
      // 默认使用 glb 格式
      if (!fileExtension) {
        fileExtension = 'glb';
      }
    } else {
      fileExtension = modelPath.toLowerCase().split('.').pop();
    }

    console.log(
      `📁 开始加载角色 ${character.getId()} 的模型: ${modelConfig.id} (${modelConfig.modelFilePath}, 格式: ${fileExtension})`,
    );

    let characterModel: THREE.Group;
    let gltfData: any = undefined;

    if (fileExtension === 'fbx') {
      // 加载FBX模型
      console.log('📁 使用FBXLoader加载FBX模型...');
      const fbxLoader = new FBXLoader();
      characterModel = await fbxLoader.loadAsync(modelPath);
      console.log('✅ FBX角色模型文件加载成功');
    } else if (fileExtension === 'glb') {
      // 加载GLB模型
      console.log('📁 使用GLTFLoader加载GLB模型...');
      const gltf = await this.gltfLoader.loadAsync(modelPath);
      characterModel = gltf.scene;
      gltfData = gltf; // 保存gltf数据（包含动画）

      if (modelConfig.modelTexture) {
        this.updateTexture(gltf, modelConfig.modelTexture);
      }
      console.log(`✅ GLB角色模型文件加载成功，包含 ${gltf.animations?.length || 0} 个内置动画`);
    } else {
      throw new Error(`不支持的模型格式: ${fileExtension}`);
    }

    // 设置模型到角色
    character.setModel(characterModel);

    // 设置模型属性
    const transparentMaterialPolicy = this.buildTransparentMaterialPolicy(modelConfig.transparentMaterialPolicy);
    characterModel.traverse((object: any) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;

        // 透明材质策略独立处理
        if (object.material) {
          if (Array.isArray(object.material)) {
            object.material.forEach((material: any) => {
              this.applyTransparentMaterialPolicy(material, transparentMaterialPolicy);
            });
          } else {
            this.applyTransparentMaterialPolicy(object.material, transparentMaterialPolicy);
          }
        }
      }
    });

    // 调整模型缩放
    let scale: number;
    if (modelConfig.transform?.scale !== undefined) {
      scale = modelConfig.transform.scale;
      console.log(`📏 使用配置中的缩放值: ${scale.toFixed(6)}`);
    } else {
      scale = this.calculateAutoScale(characterModel, modelConfig?.targetHeight);
      console.log(`📏 使用自动计算的缩放值: ${scale.toFixed(6)}`);
    }

    // 应用缩放
    characterModel.scale.setScalar(scale);

    // 设置位置
    const spawnPoint = character.getSpawnPoint();
    if (modelConfig.transform?.position) {
      const adjustedPosition = new THREE.Vector3(
        spawnPoint.x + modelConfig.transform.position.x,
        spawnPoint.y + modelConfig.transform.position.y,
        spawnPoint.z + modelConfig.transform.position.z,
      );
      characterModel.position.copy(adjustedPosition);
      console.log(
        `📍 角色 ${character.getId()} 模型位置设置为: (${adjustedPosition.x}, ${adjustedPosition.y}, ${adjustedPosition.z})`,
      );
    } else {
      characterModel.position.copy(spawnPoint);
      console.log(`📍 角色 ${character.getId()} 模型位置设置为: (${spawnPoint.x}, ${spawnPoint.y}, ${spawnPoint.z})`);
    }

    // 设置旋转（将角度转换为弧度）
    if (modelConfig.transform?.rotation) {
      const rotationRadians = convertRotationToRadians([
        modelConfig.transform.rotation.x,
        modelConfig.transform.rotation.y,
        modelConfig.transform.rotation.z,
      ]);
      const euler = new THREE.Euler(rotationRadians[0], rotationRadians[1], rotationRadians[2]);
      // 使用setBaseRotation方法设置基础旋转
      character.setBaseRotation(euler);
      console.log(
        `🔄 角色 ${character.getId()} 模型旋转设置为: (${modelConfig.transform.rotation.x}°, ${modelConfig.transform.rotation.y}°, ${modelConfig.transform.rotation.z}°) -> (${rotationRadians[0].toFixed(4)}, ${rotationRadians[1].toFixed(4)}, ${rotationRadians[2].toFixed(4)}) 弧度`,
      );
    }

    // 创建动画管理器
    const animConfig = modelConfig.anim;
    const dimensions = this.calculateModelDimensions(characterModel);

    const animationManager = new AnimationManager(
      characterModel,
      0.2, // fadeDuration
      dimensions.height,
      5, // runVelocity
      2, // walkVelocity
      animConfig,
    );

    // 如果是GLB模型且有内置动画，先加载内置动画
    if (gltfData?.animations && gltfData.animations.length > 0) {
      console.log(`🎭 检测到GLB内置动画，加载 ${gltfData.animations.length} 个动画`);

      // 如果配置中有动画映射（isBuiltIn为true），使用配置映射
      let animationMapping: Record<string, string> | undefined;
      if (animConfig?.animations) {
        // 转换animations为简单的字符串映射
        animationMapping = {};
        for (const [key, value] of Object.entries(animConfig.animations)) {
          console.log(`🎭 检测到GLB内置动画，加载 ${key}:${value}`);
          animationMapping[key] = typeof value === 'string' ? value : value.url;
        }
      }
      animationManager.loadGLBAnimations(gltfData, animationMapping);
    }

    // 初始化动画
    await animationManager.init();

    // 设置动画管理器到角色
    character.setAnimationManager(animationManager);

    // 添加到场景
    this.scene.add(characterModel);

    console.log(`✅ 角色 ${character.getId()} 模型和动画加载完成`);
  }

  /**
   * 设置角色物理
   */
  private async setupCharacterPhysics(character: Character): Promise<void> {
    const spawnPoint = character.getSpawnPoint();
    const capsuleRadius = character.getCapsuleRadius();
    const capsuleHeight = character.getCapsuleHeight();

    // 设置角色物理控制器
    const physicsSpawnPoint = new THREE.Vector3(
      spawnPoint.x,
      spawnPoint.y + (capsuleHeight / 2 + capsuleRadius),
      spawnPoint.z,
    );

    console.log(`🎯 角色 ${character.getId()} 物理设置:`);
    console.log(`   模型位置: (${spawnPoint.x}, ${spawnPoint.y}, ${spawnPoint.z})`);
    console.log(`   物理位置: (${physicsSpawnPoint.x}, ${physicsSpawnPoint.y}, ${physicsSpawnPoint.z})`);
    console.log(`   胶囊体参数: 半径=${capsuleRadius}m, 高度=${capsuleHeight}m`);

    this.physicsWorldManager.createCharacterController(physicsSpawnPoint, capsuleRadius, capsuleHeight);
  }

  /**
   * 更新活跃角色的摄像机
   */
  private updateCameraForActiveCharacter(): void {
    const activeCharacter = this.getActiveCharacter();
    const model = activeCharacter?.getModel();
    if (!model) {
      return;
    }

    // 计算摄像机目标位置
    this.orbitControl.target = new THREE.Vector3(
      model.position.x,
      model.position.y + 2, // cameraLookAtOffset
      model.position.z,
    );
    this.orbitControl.update();
  }

  /**
   * 计算模型尺寸信息
   */
  private calculateModelDimensions(model: THREE.Group): {
    height: number;
    legLength: number;
    walkingStride: number;
    runningStride: number;
  } {
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);

    const height = size.y;
    const legLength = height * 0.53; // 根据人体工程学，腿长约为身高的53%
    const walkingStride = legLength * 0.8;
    const runningStride = legLength * 1.2;

    return {
      height,
      legLength,
      walkingStride,
      runningStride,
    };
  }

  private buildTransparentMaterialPolicy(modelPolicy: CharacterModelInfo['transparentMaterialPolicy']): ResolvedTransparentMaterialPolicy {
    const defaults = {
      transparent: modelPolicy?.defaults?.transparent ?? false,
      alphaTest: modelPolicy?.defaults?.alphaTest ?? 0.5,
      depthWrite: modelPolicy?.defaults?.depthWrite ?? true,
    };

    const materialMap = new Map<string, { transparent?: boolean; alphaTest?: number; depthWrite?: boolean }>();
    modelPolicy?.materials?.forEach((materialRule) => {
      const name = materialRule.name?.trim();
      if (!name) return;
      materialMap.set(name, {
        transparent: materialRule.transparent,
        alphaTest: materialRule.alphaTest,
        depthWrite: materialRule.depthWrite,
      });
    });

    return {
      enabled: modelPolicy?.enabled ?? true,
      defaults,
      materialMap,
    };
  }

  private applyTransparentMaterialPolicy(
    material: any,
    policy: ResolvedTransparentMaterialPolicy,
  ): void {
    if (!policy.enabled || !material) return;

    const targetMaterial = material as {
      transparent?: boolean;
      alphaTest?: number;
      depthWrite?: boolean;
      name?: string;
      needsUpdate?: boolean;
    };

    if (targetMaterial.transparent !== true) {
      return;
    }

    const byName = targetMaterial.name ? policy.materialMap.get(targetMaterial.name) : undefined;
    const nextTransparent = byName?.transparent ?? policy.defaults.transparent;
    const nextAlphaTest = byName?.alphaTest ?? policy.defaults.alphaTest;
    const nextDepthWrite = byName?.depthWrite ?? policy.defaults.depthWrite;

    targetMaterial.transparent = nextTransparent;
    targetMaterial.alphaTest = nextAlphaTest;
    targetMaterial.depthWrite = nextDepthWrite;
    targetMaterial.needsUpdate = true;
  }

  /**
   * 优化材质以更好地接收光照
   */
  private optimizeMaterial(material: any): void {
    if (material.isMeshStandardMaterial || material.isMeshPhongMaterial) {
      material.needsUpdate = true;

      if (material.color) {
        const hsl = { h: 0, s: 0, l: 0 };
        material.color.getHSL(hsl);

        if (hsl.l < 0.3) {
          hsl.l = Math.max(0.3, hsl.l * 1.5);
          material.color.setHSL(hsl.h, hsl.s, hsl.l);
          console.log('🎨 提高材质亮度:', material.name || 'unnamed material');
        }
      }

      if (material.isMeshStandardMaterial) {
        if (material.metalness > 0.8) {
          material.metalness = 0.3;
        }
        if (material.roughness < 0.3) {
          material.roughness = 0.5;
        }
      }
    }
  }

  /**
   * 更新模型纹理
   */
  private updateTexture(gltf: GLTF, textures: { meshes: string; color: number }[]): void {
    if (!textures) return;

    // 收集所有材质
    const meshListNested: Array<THREE.Mesh[]> = [];
    const gltfMeshes = gltf.parser.json.meshes;
    let currentMeshIdx = 0;
    let currentPrimIdx = 0;
    const currentModel = gltf.scene;

    currentModel.traverse((child: THREE.Object3D) => {
      const object = child as THREE.Mesh;
      if (object.isMesh && object.material) {
        meshListNested[currentMeshIdx] ||= [];
        meshListNested[currentMeshIdx].push(object);

        currentPrimIdx++;
        if (currentPrimIdx >= gltfMeshes[currentMeshIdx].primitives.length) {
          currentMeshIdx++;
          currentPrimIdx = 0;
        }
      }
    });

    textures.forEach(({ meshes, color }: { meshes?: string; color: number }) => {
      const hexColor = ColorUtils.toHex(color);
      const hasAlpha = hexColor.length === 8;
      const colorHex = hasAlpha ? hexColor.substring(0, 6) : hexColor;
      const alphaHex = hasAlpha ? hexColor.substring(6, 8) : null;
      let opacity: number | null = alphaHex ? parseInt(alphaHex, 16) / 255 : null;

      if (meshes) {
        meshes.split(';').forEach((item: string) => {
          const [meshIndex, primitiveStr] = item.split(':');
          const primitives = primitiveStr.split(',');
          primitives.forEach((prim) => {
            const object = meshListNested[Number(meshIndex)][Number(prim)];
            const materials = Array.isArray(object.material) ? object.material : [object.material];

            // 克隆材质数组，避免材质复用导致的颜色联动
            const clonedMaterials = materials.map((material: THREE.Material) => {
              if ('color' in material) {
                const threeMaterial = material as
                  | THREE.MeshStandardMaterial
                  | THREE.MeshBasicMaterial
                  | THREE.MeshPhongMaterial;

                // 如果材质还没有被克隆过，则克隆它
                if (!threeMaterial.userData._isCloned) {
                  const clonedMaterial = threeMaterial.clone();

                  // 保存原始贴图（只在第一次）
                  if (!clonedMaterial.userData._originalMap) {
                    clonedMaterial.userData._originalMap = threeMaterial.map;
                  }

                  // 快照原始透明/深度状态，避免后续无 alpha 染色破坏 glTF BLEND/MASK 语义
                  if (!clonedMaterial.userData._origMaterialFlags) {
                    clonedMaterial.userData._origMaterialFlags = {
                      transparent: threeMaterial.transparent,
                      opacity: threeMaterial.opacity,
                      depthWrite: threeMaterial.depthWrite,
                      alphaTest: threeMaterial.alphaTest,
                      side: threeMaterial.side,
                    };
                  }

                  // 标记为已克隆
                  clonedMaterial.userData._isCloned = true;

                  return clonedMaterial;
                }

                // 兼容历史已克隆但未记录快照的材质
                if (!threeMaterial.userData._origMaterialFlags) {
                  threeMaterial.userData._origMaterialFlags = {
                    transparent: threeMaterial.transparent,
                    opacity: threeMaterial.opacity,
                    depthWrite: threeMaterial.depthWrite,
                    alphaTest: threeMaterial.alphaTest,
                    side: threeMaterial.side,
                  };
                }

                return threeMaterial;
              }

              return material;
            });

            // 更新对象的材质为克隆后的材质
            if (Array.isArray(object.material)) {
              object.material = clonedMaterials as THREE.Material[];
            } else {
              object.material = clonedMaterials[0];
            }
            clonedMaterials.forEach((material: THREE.Material) => {
              if ('color' in material) {
                const threeMaterial = material as
                  | THREE.MeshStandardMaterial
                  | THREE.MeshBasicMaterial
                  | THREE.MeshPhongMaterial;

                // 保存原始贴图（如果需要恢复）
                if (!threeMaterial.userData._originalMap) {
                  threeMaterial.userData._originalMap = threeMaterial.map;
                }

                // 如果有贴图，将其转换为灰度
                if (threeMaterial.map) {
                  const grayscaleMap = this.convertToGrayscaleTexture(threeMaterial.map);
                  threeMaterial.map = grayscaleMap;
                }

                // 设置新颜色（会与灰度贴图相乘，实现颜色叠加效果）
                threeMaterial.color.setHex(parseInt(colorHex, 16));

                // 如果有透明度值，则设置透明度
                if (opacity !== null && threeMaterial.opacity !== undefined) {
                  opacity = Number(opacity.toFixed(2));
                  threeMaterial.transparent = true;
                  threeMaterial.opacity = opacity;
                  threeMaterial.depthWrite = opacity === 1;
                } else {
                  const origFlags = threeMaterial.userData._origMaterialFlags as
                    | {
                        transparent: boolean;
                        opacity: number;
                        depthWrite: boolean;
                        alphaTest: number;
                        side: THREE.Side;
                      }
                    | undefined;

                  // 用户未传 alpha：回放原始材质状态，保留 glTF 的 BLEND/MASK 设定
                  if (origFlags) {
                    threeMaterial.transparent = origFlags.transparent;
                    threeMaterial.opacity = origFlags.opacity;
                    threeMaterial.depthWrite = origFlags.depthWrite;
                    threeMaterial.alphaTest = origFlags.alphaTest;
                    threeMaterial.side = origFlags.side;
                  }
                }

                threeMaterial.needsUpdate = true;
              }
            });
          });
        });
      }
    });
  }

  /**
   * 将纹理转换为灰度纹理
   */
  private convertToGrayscaleTexture(texture: THREE.Texture): THREE.Texture {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    if (!context) {
      console.warn('无法获取Canvas 2D上下文，返回原始纹理');
      return texture;
    }

    canvas.width = texture.image.width;
    canvas.height = texture.image.height;

    // 绘制原始图像到Canvas
    context.drawImage(texture.image, 0, 0);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = imageData;

    // 转换为灰度
    for (let i = 0; i < data.length; i += 4) {
      const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      data[i] = gray; // R
      data[i + 1] = gray; // G
      data[i + 2] = gray; // B
      // Alpha 保持不变
    }

    context.putImageData(imageData, 0, 0);

    // 创建新的灰度纹理
    const grayscaleTexture = new THREE.CanvasTexture(canvas);

    // 复制所有重要的纹理属性
    grayscaleTexture.wrapS = texture.wrapS;
    grayscaleTexture.wrapT = texture.wrapT;
    grayscaleTexture.minFilter = texture.minFilter;
    grayscaleTexture.magFilter = texture.magFilter;
    grayscaleTexture.repeat.copy(texture.repeat);
    grayscaleTexture.offset.copy(texture.offset);
    grayscaleTexture.center.copy(texture.center);
    grayscaleTexture.rotation = texture.rotation;
    grayscaleTexture.flipY = texture.flipY;
    grayscaleTexture.colorSpace = texture.colorSpace;

    if (texture.matrix) {
      grayscaleTexture.matrix.copy(texture.matrix);
    }
    grayscaleTexture.matrixAutoUpdate = texture.matrixAutoUpdate;
    grayscaleTexture.anisotropy = texture.anisotropy;
    grayscaleTexture.needsUpdate = true;

    return grayscaleTexture;
  }
}
