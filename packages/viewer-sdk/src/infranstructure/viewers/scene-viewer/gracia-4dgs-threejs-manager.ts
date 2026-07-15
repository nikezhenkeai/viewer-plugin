/**
 * Gracia 4DGS Three.js 管理器
 * 基于 Three.js 的 4DGS 人物播放管理，参考 web-sdk/three.html 实现
 *
 * 特点：
 * - 直接在 Three.js 场景中渲染 4DGS（使用 SplatsMesh）
 * - 不需要额外的 PlayCanvas 引擎覆盖层
 * - 支持环境光照（LightProbe）
 * - 支持音频同步
 * - 支持播放控制
 */

import * as THREE from 'three';
import type { NPC4DGSConfig, NPC4DGSSourceConfig, Vector3D } from '../../../types';

/**
 * 4DGS NPC 实例接口（Three.js 版）
 */
export interface Gracia4DGSThreeJSNPCInstance {
  /** NPC 唯一标识 */
  id: string;
  /** NPC 名称 */
  name: string;
  /** 4DGS 配置 */
  config: NPC4DGSConfig;
  /** 位置 */
  position: Vector3D;
  /** 旋转（角度） */
  rotation?: Vector3D;
  /** 缩放 */
  scale?: number;
  /** 播放状态 */
  isPlaying: boolean;
  /** 当前播放时间 */
  currentTime: number;
  /** 总时长 */
  duration: number;
  /** 是否已加载 */
  isLoaded: boolean;
  /** 是否已销毁 */
  isDisposed: boolean;
}

/**
 * 4DGS NPC 创建配置（Three.js 版）
 */
export interface Gracia4DGSThreeJSNPCCreateConfig {
  /** NPC 唯一标识 */
  id?: string;
  /** NPC 名称 */
  name: string;
  /** 4DGS 配置 */
  config: NPC4DGSConfig;
  /** 位置 */
  position: Vector3D;
  /** 旋转（角度） */
  rotation?: Vector3D;
  /** 缩放 */
  scale?: number;
}

/**
 * Gracia 4DGS Three.js 管理器
 *
 * 基于 @tencent/web-sdk 的 SplatsMesh，直接在 Three.js 场景中渲染 4DGS。
 * 参考：C:\code\work2\web-sdk\three.html
 */
export class Gracia4DGSThreeJSManager {
  /** Three.js 场景 */
  private scene: THREE.Scene;

  /** Three.js 相机 */
  private camera: THREE.PerspectiveCamera;

  /** Three.js 渲染器 */
  private renderer: THREE.WebGLRenderer;

  /** Three.js AudioListener */
  private audioListener: THREE.AudioListener | null = null;

  /** AudioListener 的锚点对象（挂在场景中，位置同步到玩家角色而非相机） */
  private audioAnchor: THREE.Object3D | null = null;

  /** 所有 4DGS NPC 实例（元数据） */
  private npcs: Map<string, Gracia4DGSThreeJSNPCInstance> = new Map();

  /** NPC 计数器 */
  private npcCounter = 0;

  /** SplatsMesh 实例 */
  private splatsMesh: any = null;

  /** EnvLighting 模块 */
  private EnvLighting: any = null;

  /** 是否已初始化 */
  private initialized = false;

  /** 用户是否已交互（用于自动播放策略） */
  private userInteracted = false;

  /** 待播放队列（等待用户交互后播放） */
  private pendingAutoPlay: { source: NPC4DGSSourceConfig; audioUrl?: string } | null = null;

  /**
   * Player Ready 监听器列表
   *
   * 触发时机：每次 player.open 后 SDK 完成数据流加载、bbox 准备好时
   * 用途：让外部（如 SceneManager）能在 4DGS 渲染就绪后再做后续动作（创建紧贴 bbox 的碰撞体等）
   *
   * 参数 npcId 标识当前激活的 NPC（4DGS 单 mesh 架构下，同一时刻只有一个 NPC 在播放）
   */
  private onPlayerReadyListeners: Array<(npcId: string) => void> = [];

  /**
   * 待触发 Ready 通知的 NPC ID
   *
   * 在 openSource 时设置；update() 里每帧检查 player.isReady && bbox 是否就绪，
   * 一旦满足即广播给所有 onPlayerReady 监听器，然后清空（一次性）。
   *
   * 这是"事件机制"的轮询实现 —— 因为 GraciaPlayer 类没有原生 onReady 事件回调
   * （d.ts 显示 onReady 只在 GraciaApp 上，且仅 app 初始化时触发一次）。
   */
  private pendingReadyNpcId: string | null = null;

  /** Splat 默认位置偏移 */
  private readonly SPLAT_DEFAULTS = { pos: [0, 0, 0] as [number, number, number], scl: 1.0 };

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    console.log('🎭 Gracia4DGSThreeJSManager 初始化');
  }

  /**
   * 初始化管理器
   * 加载 Gracia SDK 并创建 SplatsMesh
   */
  public async init(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      console.log('📦 加载 Gracia Three.js 模块...');

      // 动态导入 Gracia SDK（包含 SplatsMesh for Three.js）
      const { SplatsMesh, EnvLighting } = await import('@tencent/web-sdk');
      console.log('✅ Gracia SplatsMesh 模块加载成功');

      this.EnvLighting = EnvLighting;

      // 动态导入 WASM 模块
      const { default: ModuleFactory } = await import('@tencent/web-sdk/wasm');
      console.log('✅ Gracia WASM 模块加载成功');

      // 创建 SplatsMesh 实例（参考 three.html initGracia）
      this.splatsMesh = await SplatsMesh.create(
        (opts: any) => ModuleFactory({ ...opts, print: console.log, printErr: console.error }),
        this.renderer,
      );

      // 启用 mesh 模式
      this.splatsMesh.enableMesh = true;
      // 添加到场景
      this.scene.add(this.splatsMesh);

      // 创建 AudioListener 并挂载到独立锚点（而非相机）
      // 这样空间音频的音量衰减基于玩家角色位置，而非摄像头位置
      this.audioAnchor = new THREE.Object3D();
      this.audioAnchor.name = 'AudioListenerAnchor';
      this.scene.add(this.audioAnchor);
      this.audioListener = new THREE.AudioListener();
      this.audioAnchor.add(this.audioListener);

      // 设置用户交互事件监听（用于自动播放策略）
      this.setupUserInteractionListener();

      this.initialized = true;
      console.log('✅ Gracia4DGSThreeJSManager 初始化完成');
    } catch (error) {
      console.error('❌ 加载 Gracia 模块失败:', error);
      throw new Error('Failed to load Gracia SDK for Three.js');
    }
  }

  /**
   * 设置用户交互事件监听
   * 用于处理浏览器自动播放策略，在用户首次交互后允许播放音频
   */
  private setupUserInteractionListener(): void {
    const handleUserInteraction = () => {
      if (this.userInteracted) return;

      this.userInteracted = true;
      console.log('🎯 检测到用户交互，自动播放策略已解锁');

      // 如果有待播放的内容，现在开始播放
      if (this.pendingAutoPlay) {
        console.log('▶️ 执行延迟的自动播放...');
        this.executePendingPlay();
      }

      // 移除事件监听器
      document.removeEventListener('click', handleUserInteraction);
      document.removeEventListener('touchstart', handleUserInteraction);
      document.removeEventListener('keydown', handleUserInteraction);
    };

    // 监听用户交互事件
    document.addEventListener('click', handleUserInteraction, { once: false });
    document.addEventListener('touchstart', handleUserInteraction, { once: false });
    document.addEventListener('keydown', handleUserInteraction, { once: false });
  }

  /**
   * 执行待播放的内容（用户交互后调用）
   */
  private executePendingPlay(): void {
    if (!this.pendingAutoPlay || !this.splatsMesh) return;

    const { audioUrl } = this.pendingAutoPlay;

    try {
      this.splatsMesh.player.play();

      if (audioUrl && this.audioListener) {
        this.splatsMesh.setAudio(audioUrl, this.audioListener);
      }

      console.log('▶️ 延迟自动播放已执行');
    } catch (error) {
      console.warn('⚠️ 延迟自动播放失败:', error);
    }

    this.pendingAutoPlay = null;
  }

  /**
   * 创建 4DGS NPC
   */
  public async createNPC(createConfig: Gracia4DGSThreeJSNPCCreateConfig): Promise<string> {
    // 确保已初始化
    if (!this.initialized) {
      await this.init();
    }

    const npcId = createConfig.id || `gracia4dgs_three_${++this.npcCounter}`;

    // 检查 ID 是否已存在
    if (this.npcs.has(npcId)) {
      console.warn(`⚠️ 4DGS NPC ID 已存在: ${npcId}，将使用自动生成的 ID`);
      const autoId = `gracia4dgs_three_${++this.npcCounter}`;
      return this.createNPC({ ...createConfig, id: autoId });
    }

    console.log(`🎭 开始创建 4DGS NPC (Three.js): ${npcId} (${createConfig.name})`);

    try {
      // 创建 NPC 实例（元数据）
      const npcInstance: Gracia4DGSThreeJSNPCInstance = {
        id: npcId,
        name: createConfig.name,
        config: createConfig.config,
        position: createConfig.position,
        rotation: createConfig.rotation,
        scale: createConfig.scale,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        isLoaded: false,
        isDisposed: false,
      };

      this.npcs.set(npcId, npcInstance);

      // 获取数据源
      let source: NPC4DGSSourceConfig;

      if (createConfig.config.source) {
        source = createConfig.config.source;
      } else {
        throw new Error('NPC4DGSConfig must have either "source" or "useDemoApi: true"');
      }

      // 打开数据源并播放
      await this.openSource(source, createConfig);

      // 应用环境光照
      if (createConfig.config.envLighting) {
        this.applyEnvLighting(createConfig.config.envLighting);
      }

      npcInstance.isLoaded = true;
      npcInstance.isPlaying = createConfig.config.autoPlay !== false;

      console.log(`✅ 4DGS NPC (Three.js) 创建成功: ${npcId}`);
      return npcId;
    } catch (error) {
      console.error(`❌ 创建 4DGS NPC 失败: ${npcId}`, error);
      this.npcs.delete(npcId);
      throw error;
    }
  }

  /**
   * 打开数据源并播放（参考 three.html openSource）
   */
  private async openSource(source: NPC4DGSSourceConfig, config: Gracia4DGSThreeJSNPCCreateConfig): Promise<void> {
    if (!this.splatsMesh) {
      throw new Error('SplatsMesh not initialized');
    }

    const { player } = this.splatsMesh;

    // 关闭当前播放
    player.close();

    console.log(`📥 加载 4DGS 数据源 (Three.js): ${source.id} (${source.url})`);

    // 应用变换（参考 playcanvas.html openSource：先设置旋转/位置/缩放，再 player.open）
    const tf = source.initialTransform;
    const configPos = config.position;
    const configRot = config.rotation; // NPC 配置中的额外旋转（欧拉角，度）
    const configScale = config.scale ?? 1.0;

    // --- 1. 设置旋转 ---
    if (tf?.rotation) {
      // 有 initialTransform 时使用它作为基础
      const baseRot = new THREE.Quaternion(tf.rotation.x, tf.rotation.y, tf.rotation.z, tf.rotation.w);
      this.splatsMesh.quaternion.copy(baseRot);
    } else {
      // 没有 initialTransform 时，写死 Y 轴旋转 90°，调整朝向
      const yaw90 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
      this.splatsMesh.quaternion.copy(yaw90);
    }

    // 应用配置中的额外旋转（欧拉角转四元数，乘到当前旋转上）
    if (configRot && (configRot.x !== 0 || configRot.y !== 0 || configRot.z !== 0)) {
      const extraRot = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          THREE.MathUtils.degToRad(configRot.x || 0),
          THREE.MathUtils.degToRad(configRot.y || 0),
          THREE.MathUtils.degToRad(configRot.z || 0),
        ),
      );
      this.splatsMesh.quaternion.premultiply(extraRot);
    }

    // --- 2. 设置位置 ---
    if (tf?.translation) {
      this.splatsMesh.position.set(
        tf.translation.x + configPos.x + this.SPLAT_DEFAULTS.pos[0],
        tf.translation.y + configPos.y + this.SPLAT_DEFAULTS.pos[1],
        tf.translation.z + configPos.z + this.SPLAT_DEFAULTS.pos[2],
      );
    } else {
      this.splatsMesh.position.set(
        configPos.x + this.SPLAT_DEFAULTS.pos[0],
        configPos.y + this.SPLAT_DEFAULTS.pos[1],
        configPos.z + this.SPLAT_DEFAULTS.pos[2],
      );
    }

    // --- 3. 设置缩放 ---
    if (tf?.scale) {
      const finalScale = configScale * this.SPLAT_DEFAULTS.scl;
      this.splatsMesh.scale.set(tf.scale.x * finalScale, tf.scale.y * finalScale, tf.scale.z * finalScale);
    } else {
      const finalScale = configScale * this.SPLAT_DEFAULTS.scl;
      this.splatsMesh.scale.setScalar(finalScale);
    }

    // 构建源配置
    const sourceConfig = {
      id: source.id,
      label: source.label || source.id,
      url: source.url,
      token: source.token,
      audio: source.audio,
      displayName: source.label,
      initialTransform: source.initialTransform ?? null,
      locked: false,
      resetPositionOnStart: true,
      autoSwitchToNext: false,
    };

    // 标记"待 ready 通知"，由 update() 每帧轮询触发
    // 实测说明：
    //   - GraciaPlayer 类**没有** onReady/onLoad 事件回调（只有 GraciaApp 才有，且只在 app 初始化时触发一次）
    //   - 因此采用每帧轮询 player.isReady + geometry.boundingBox 的方式实现"open 完成"事件
    //   - 等价于事件，但成本低（仅 N 帧的 getter 读取，触发后立即停止）
    this.pendingReadyNpcId = config.id ?? null;

    // 打开数据源
    player.open(sourceConfig);

    // 自动播放（考虑浏览器自动播放策略）
    if (config.config.autoPlay !== false) {
      const audioUrl = source.audio;

      if (this.userInteracted) {
        // 用户已交互，可以直接播放
        player.play();
        if (audioUrl && this.audioListener) {
          this.splatsMesh.setAudio(audioUrl, this.audioListener);
        }
        console.log('▶️ 用户已交互，直接自动播放');
      } else {
        // 用户未交互，尝试播放（可能会失败）
        // 先尝试静音播放视频，音频等用户交互后再播放
        try {
          player.play();
          console.log('▶️ 尝试自动播放（音频可能被浏览器策略阻止）');

          // 保存待播放的音频配置，等用户交互后再设置
          if (audioUrl) {
            this.pendingAutoPlay = { source, audioUrl };
            console.log('⏳ 音频将在用户交互后播放');
          }
        } catch (error) {
          // 如果播放失败，保存完整的待播放配置
          console.warn('⚠️ 自动播放被浏览器阻止，等待用户交互...');
          this.pendingAutoPlay = { source, audioUrl };
        }
      }
    }

    const q = this.splatsMesh.quaternion;
    console.log(
      `📍 4DGS 变换: pos=(${this.splatsMesh.position.x.toFixed(2)}, ${this.splatsMesh.position.y.toFixed(2)}, ${this.splatsMesh.position.z.toFixed(2)}), rot=(${q.x.toFixed(3)}, ${q.y.toFixed(3)}, ${q.z.toFixed(3)}, ${q.w.toFixed(3)}), scale=${this.splatsMesh.scale.x.toFixed(2)}`,
    );
  }

  /**
   * 应用环境光照（使用 LightProbe SH）
   */
  public applyEnvLighting(lighting: {
    sh: number[];
    lightDir: { x: number; y: number; z: number };
    scale?: number;
    ambientBoost?: number;
  }): void {
    if (!this.splatsMesh || !this.EnvLighting) {
      console.warn('⚠️ SplatsMesh 或 EnvLighting 未初始化');
      return;
    }

    const { sh, lightDir, scale = 1.0, ambientBoost = 0 } = lighting;

    const env = new this.EnvLighting(sh).prepare(lightDir);

    if (ambientBoost > 0) {
      env.coefficients[0] += ambientBoost;
      env.coefficients[1] += ambientBoost;
      env.coefficients[2] += ambientBoost;
    }

    this.splatsMesh.player.setEnvLighting(env, scale);
    console.log('💡 环境光照已应用 (Three.js)');
  }

  /**
   * 清除环境光照
   */
  public clearEnvLighting(): void {
    if (!this.splatsMesh) return;
    this.splatsMesh.player.clearEnvLighting();
  }

  /**
   * 播放
   */
  public play(npcId?: string): boolean {
    if (!this.splatsMesh) return false;

    this.splatsMesh.player.play();

    this.npcs.forEach((npc) => {
      if (!npcId || npc.id === npcId) {
        npc.isPlaying = true;
      }
    });

    console.log('▶️ 4DGS 播放 (Three.js)');
    return true;
  }

  /**
   * 暂停
   */
  public pause(npcId?: string): boolean {
    if (!this.splatsMesh) return false;

    this.splatsMesh.player.pause();

    this.npcs.forEach((npc) => {
      if (!npcId || npc.id === npcId) {
        npc.isPlaying = false;
      }
    });

    console.log('⏸️ 4DGS 暂停 (Three.js)');
    return true;
  }

  /**
   * 跳转到指定时间
   */
  public seek(time: number): boolean {
    if (!this.splatsMesh) return false;
    this.splatsMesh.player.seek(time);
    return true;
  }

  /**
   * 关闭当前播放
   */
  public close(): void {
    if (!this.splatsMesh) return;
    this.splatsMesh.player.close();
    this.npcs.forEach((npc) => {
      npc.isPlaying = false;
      npc.isLoaded = false;
    });
  }

  /**
   * 获取播放器状态
   */
  public getPlayerState(): {
    isPlaying: boolean;
    isBuffering: boolean;
    isSeeking: boolean;
    currentTime: number;
    duration: number;
  } | null {
    const player = this.splatsMesh?.player;
    if (!player) return null;

    return {
      isPlaying: player.isPlaying,
      isBuffering: player.isBuffering,
      isSeeking: player.isSeeking,
      currentTime: player.currentTime,
      duration: player.duration,
    };
  }

  /**
   * 注册 Player Ready 监听器
   *
   * 触发时机：4DGS 数据流加载完成、splatsMesh.geometry.boundingBox 准备就绪后
   * 用途：在 4DGS 真正可见之前一次性创建紧贴渲染的碰撞体等附属物（避免轮询）
   *
   * @param listener 回调函数，参数 npcId 是当前激活播放的 NPC ID
   * @returns 解绑函数，调用即可移除该监听器（防止重复注册或泄漏）
   */
  public onPlayerReady(listener: (npcId: string) => void): () => void {
    this.onPlayerReadyListeners.push(listener);
    return () => {
      const idx = this.onPlayerReadyListeners.indexOf(listener);
      if (idx >= 0) this.onPlayerReadyListeners.splice(idx, 1);
    };
  }

  /**
   * 获取当前 4DGS NPC 的世界坐标包围盒（已应用 splatsMesh.matrixWorld）
   *
   * 用途：让外部（如 SceneManager）能根据真实渲染包围盒自动校准碰撞体的位置/尺寸，
   * 替代原本硬编码的 -0.3 magic number 偏移。
   *
   * 时序：
   *   - 4DGS 数据流加载完毕、player ready 后才会有 bbox（geometry.boundingBox 由 SDK 自动写入）
   *   - 加载过程中返回 null，调用方需要轮询或等待
   *
   * @returns 世界坐标系下的 { center, size, box }；若 bbox 还没准备好则返回 null
   */
  public getSplatsBoundingBox(): {
    center: THREE.Vector3;
    size: THREE.Vector3;
    box: THREE.Box3;
  } | null {
    if (!this.splatsMesh?.geometry?.boundingBox) return null;

    // 把 splatsMesh 局部坐标的 bbox 转换到世界坐标
    this.splatsMesh.updateMatrixWorld(true);
    const worldBox = this.splatsMesh.geometry.boundingBox.clone().applyMatrix4(this.splatsMesh.matrixWorld);

    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    worldBox.getCenter(center);
    worldBox.getSize(size);

    return { center, size, box: worldBox };
  }

  /**
   * 更新 AudioListener 的位置到玩家角色位置
   * 这样空间音频的音量衰减基于玩家角色而非摄像头
   */
  public updateListenerPosition(position: THREE.Vector3): void {
    if (this.audioAnchor) {
      this.audioAnchor.position.copy(position);
    }
  }

  /**
   * 更新（在渲染循环中调用）
   */
  public update(): void {
    if (!this.initialized) return;

    // 更新 NPC 播放状态
    const state = this.getPlayerState();
    if (state) {
      this.npcs.forEach((npc) => {
        if (npc.isPlaying) {
          npc.currentTime = state.currentTime;
          npc.duration = state.duration;
        }
      });
    }

    // 轮询检查 player ready 状态（GraciaPlayer 没有原生 onReady 事件，只能轮询）
    // 一旦 player.isReady && geometry.boundingBox 已就绪 → 广播给所有监听器，然后清空 pending
    if (this.pendingReadyNpcId && this.splatsMesh) {
      const { player } = this.splatsMesh;
      const bboxReady = !!this.splatsMesh.geometry?.boundingBox;
      if (player?.isReady && bboxReady) {
        const id = this.pendingReadyNpcId;
        this.pendingReadyNpcId = null; // 先清空，防止重入
        console.log(`✅ 4DGS Player Ready: npcId=${id}`);
        this.onPlayerReadyListeners.forEach((listener) => {
          try {
            listener(id);
          } catch (err) {
            console.error('❌ onPlayerReady 监听器抛出异常:', err);
          }
        });
      }
    }
  }

  /**
   * 清理所有资源
   */
  public dispose(): void {
    console.log('🗑️ 开始清理 Gracia4DGSThreeJSManager...');

    // 关闭播放
    this.close();

    // 清除环境光照
    this.clearEnvLighting();

    // 清除所有 NPC
    this.npcs.clear();
    this.npcCounter = 0;

    // 从场景移除 SplatsMesh
    if (this.splatsMesh && this.scene) {
      this.scene.remove(this.splatsMesh);
    }

    // 移除 AudioListener 和锚点
    if (this.audioListener && this.audioAnchor) {
      this.audioAnchor.remove(this.audioListener);
    }
    if (this.audioAnchor && this.scene) {
      this.scene.remove(this.audioAnchor);
    }

    // 重置状态
    this.splatsMesh = null;
    this.audioListener = null;
    this.audioAnchor = null;
    this.EnvLighting = null;
    this.initialized = false;

    console.log('✅ Gracia4DGSThreeJSManager 清理完成');
  }
}
