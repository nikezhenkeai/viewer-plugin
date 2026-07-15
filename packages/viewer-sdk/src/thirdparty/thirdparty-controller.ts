import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { runJsInSandbox } from '../sandbox';
import { ProjectConfig, ThirdPartyApiRsp } from '../types';
import { InteractionZone, type ZoneLabelConfig } from '../types/gs';
import { ZoneInteractionDialog, type ZoneDialogConfig } from './zone-interaction-dialog';
import { getPlatformAdapter } from '../platform-adapter';

/**
 * 将角度转换为弧度
 */
function degreesToRadians(degrees: number[]): number[] {
  if (!Array.isArray(degrees) || degrees.length !== 3) {
    console.warn('degreesToRadians: 参数必须是包含3个元素的数组');
    return [0, 0, 0];
  }
  return degrees.map((degree) => THREE.MathUtils.degToRad(degree));
}

export class ThirdPartyController {
  // 存储所有第三方 API，键为第三方名称
  private thirdPartyApis: Map<string, any> = new Map();

  // 存储交互区域配置（新格式：对象）
  private zones: Record<string, InteractionZone> = {};

  // 交互区域 Mesh 数组（用于碰撞检测）
  private interactionZone: THREE.Mesh[] = [];

  // 交互区域 Box3 数组（用于精确碰撞检测）
  private interactionBox: THREE.Box3[] = [];

  // 区域交互对话框（纯 JS 实现，效果与 ZoneInteractionDialog.vue 一致）
  private zoneDialog: ZoneInteractionDialog = null as any;

  // 当前玩家是否在交互区域内（用于状态机判断）
  private playerInZone = false;

  // 记录已触发过 triggerCallback 的 zone（只触发一次）
  private triggeredZones: Set<string> = new Set();

  // 记录当前活跃 zone 的 triggerCallback 及 zone 信息（用于离开时回调同一函数）
  private activeTriggerCallback: string | null = null;
  private activeZoneName: string | null = null;
  private activeZone: InteractionZone | null = null;

  // 模型标签 CSS2DObject 集合（DOM 标签，天然透明+恒定大小）
  private labelSprites: Map<CSS2DObject, string> = new Map();

  // 标签点击回调（外部可设置）
  private onLabelClick: ((zoneName: string) => void) | null = null;

  // 模型根节点集合（用于 Raycaster 点击检测）
  private modelObjects: Map<THREE.Object3D, string> = new Map();

  // 调试开关：是否可视化展示交互区域（URL 参数 showInteractionZone=true 开启）
  private debugShowZones = false;

  /**
   * 初始化第三方控制器
   */
  async init(config: ProjectConfig, scene: THREE.Scene): Promise<void> {
    try {
      console.log('ThirdPartyController init:', config);
      this.zoneDialog = new ZoneInteractionDialog();
      // 解析调试开关（URL 参数 showInteractionZone=true）
      this.parseDebugFlags();

      // 1. 加载第三方 API
      const thirdPartyConfig = config['third-party'];
      if (thirdPartyConfig) {
        if (Array.isArray(thirdPartyConfig)) {
          // 旧格式：数组
          for (let i = 0; i < thirdPartyConfig.length; i++) {
            const url = thirdPartyConfig[i];
            const api = await this.loadThirdParty(url);
            if (api) {
              this.thirdPartyApis.set(`thirdparty_${i}`, api);
              if (api.init) api.init(scene);
            }
          }
        } else if (typeof thirdPartyConfig === 'object') {
          // 新格式：对象，键为第三方名称
          for (const [name, url] of Object.entries(thirdPartyConfig)) {
            const api = await this.loadThirdParty(url);
            if (api) {
              this.thirdPartyApis.set(name, api);
              if (api.init) api.init(scene);
            }
          }
        }
      }

      // 2. 处理 interactionZones
      if (config.interactionZones) {
        if (Array.isArray(config.interactionZones)) {
          // 旧格式：数组
          this.zones = {};
          config.interactionZones.forEach((zone, index) => {
            this.zones[`zone_${index}`] = zone;
          });
        } else {
          // 新格式：对象
          this.zones = config.interactionZones;
        }
        console.log('Interaction zones loaded:', this.zones);

        // 添加交互区域（模型和碰撞框）
        this.addInteractionZone(scene);
      }

      // 3. 自动桥接：对话框按钮点击 → wx 跳转（业务模板无需手动订阅）
      if (config.zoneNavigateUrl !== undefined || Object.keys(this.zones).length > 0) {
        const navigateUrl = config.zoneNavigateUrl ?? ((modelType: string) => `/pages/authorize/index?modelType=${modelType}`);
        this.onDialogAction((payload) => {
          const url = typeof navigateUrl === 'function' ? navigateUrl(payload.modelType) : navigateUrl;
          try {
            getPlatformAdapter().wechat.navigateTo({ url });
          } catch (e) {
            console.warn('[ThirdPartyController] navigateTo failed (non-wechat env?):', e);
          }
        });
      }
    } catch (error) {
      console.log('ThirdPartyController init error', error);
    }
  }

  /**
   * 加载第三方 JS 并提取 API
   */
  private async loadThirdParty(url: string): Promise<any> {
    try {
      const rsp = await fetch(url);
      const text = await rsp.text();

      try {
        // 尝试解析为 JSON（旧格式：meta.json）
        const json = JSON.parse(text);
        if (json.mainJS) {
          const mainJSUrl = new URL(json.mainJS, url).href;
          const mainJSText = await fetch(mainJSUrl).then((r) => r.text());
          const apiRsp = (await runJsInSandbox(mainJSText)) as ThirdPartyApiRsp;
          return apiRsp?.thirdPartyApi;
        }
      } catch {
        // 新格式：直接是 JS 代码
        const apiRsp = (await runJsInSandbox(text)) as ThirdPartyApiRsp;
        return apiRsp?.thirdPartyApi;
      }
    } catch (error) {
      console.log('loadThirdParty error:', error);
    }
    return null;
  }

  /**
   * 解析 URL 调试开关
   * 支持 hash 参数（#/viewer2?showInteractionZone=true）和 search 参数
   */
  private parseDebugFlags(): void {
    try {
      // 来源1：hash 中的查询参数
      const { hash } = window.location;
      const hashQueryIndex = hash.indexOf('?');
      if (hashQueryIndex >= 0) {
        const hashParams = new URLSearchParams(hash.substring(hashQueryIndex));
        if (hashParams.get('showInteractionZone') === 'true') {
          this.debugShowZones = true;
          return;
        }
      }
      // 来源2：顶层 search 参数
      const searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get('showInteractionZone') === 'true') {
        this.debugShowZones = true;
      }
    } catch {
      // 忽略解析异常
    }
  }

  /**
   * 添加交互区域（创建碰撞框 + 加载模型 + 添加聚光灯）
   */
  private addInteractionZone(scene: THREE.Scene): void {
    console.log('addInteractionZone', this.zones);

    Object.entries(this.zones).forEach(([zoneName, zone]) => {
      // 1. 创建碰撞区域（不可见，调试模式下展示线框）
      const geometry = new THREE.BoxGeometry(...zone.geometry);
      const material = new THREE.MeshBasicMaterial({
        color: 0x00ffff,
        transparent: true,
        opacity: this.debugShowZones ? 0.15 : 0.0,
        wireframe: this.debugShowZones,
      });
      const zoneMesh = new THREE.Mesh(geometry, material);
      // 支持完整 transform：优先 geometryTransform，回退旧字段 geometryPos/Rotation/Scale
      const gt = zone.geometryTransform;
      const geoPos = (gt?.position ?? zone.geometryPos ?? [0, 0, 0]) as [number, number, number];
      const geoRot = degreesToRadians((gt?.rotation ?? zone.geometryRotation ?? [0, 0, 0]) as number[]);
      const geoScale = (gt?.scale ?? zone.geometryScale ?? [1, 1, 1]) as [number, number, number];
      zoneMesh.position.set(...geoPos);
      zoneMesh.rotation.set(geoRot[0], geoRot[1], geoRot[2]);
      zoneMesh.scale.set(...geoScale);
      zoneMesh.visible = this.debugShowZones;
      this.interactionZone.push(zoneMesh);

      // 创建 Box3 用于精确碰撞检测
      const box = new THREE.Box3().setFromObject(zoneMesh);
      this.interactionBox.push(box);

      scene.add(zoneMesh);

      // 调试模式下添加 Box3Helper 展示区域边界
      if (this.debugShowZones) {
        const helper = new THREE.Box3Helper(box, 0x00ff00);
        scene.add(helper);

        // 添加区域名称标签
        const labelDiv = document.createElement('div');
        labelDiv.style.cssText =
          'padding: 4px 10px;' +
          'background: rgba(0, 0, 0, 0.7);' +
          'color: #00ff00;' +
          'font-size: 13px;' +
          'font-weight: bold;' +
          'border-radius: 4px;' +
          'border: 1px solid #00ff00;' +
          'white-space: nowrap;' +
          'user-select: none;' +
          '-webkit-user-select: none;' +
          'pointer-events: none;';
        labelDiv.textContent = zoneName;

        const cssLabel = new CSS2DObject(labelDiv);
        cssLabel.position.set(geoPos[0], geoPos[1] + (zone.geometry[1] || 0) / 2 + 0.5, geoPos[2]);
        scene.add(cssLabel);
      }

      // 2. 添加模型
      // model transform：优先 modelTransform，回退旧字段 modelPos/scale/rotation/transform
      const mt = zone.modelTransform;
      const modelOffset = (mt?.position ?? zone.modelPos ?? [0, 0, 0]) as [number, number, number];
      const modelPosition = new THREE.Vector3(
        Number(geoPos[0]) + (modelOffset[0] || 0),
        Number(geoPos[1]) + (modelOffset[1] || 0),
        Number(geoPos[2]) + (modelOffset[2] || 0),
      );

      const scale = (mt?.scale ?? zone.scale ?? zone.transform?.scale ?? [1, 1, 1]) as [number, number, number];
      const rotation = degreesToRadians(
        (mt?.rotation ?? zone.rotation ?? zone.transform?.rotation ?? [0, 0, 0]) as number[],
      );
      if (zone.model) {
        this.addModel(modelPosition, zoneName, zone.model, scale, rotation, scene, zone);
      }

      // 头顶标签独立于模型创建：无 model 或模型加载失败时也会显示
      this.addLabel(zone, zoneName, modelPosition, scene);
    });
  }

  /**
   * 添加模型到场景（带聚光灯 + 可选 CSS2D 标签）
   */
  private addModel(
    position: THREE.Vector3,
    zoneName: string,
    modelUrl: string,
    scale: number[],
    rotationArr: number[],
    scene: THREE.Scene,
    zone: InteractionZone,
  ): void {
    const loader = new GLTFLoader();

    // 优先使用 setPath 字段，否则从 modelUrl 提取路径
    let basePath: string;
    let fileName: string;

    if (zone.setPath) {
      basePath = zone.setPath;
      fileName = modelUrl;
    } else {
      const lastSlashIndex = modelUrl.lastIndexOf('/');
      basePath = modelUrl.substring(0, lastSlashIndex + 1);
      fileName = modelUrl.substring(lastSlashIndex + 1);
    }

    loader.setPath(basePath);

    loader.load(
      fileName,
      (gltf) => {
        const gltfScene = gltf.scene || gltf.scenes[0];
        gltfScene.position.copy(position);
        gltfScene.rotation.set(rotationArr[0], rotationArr[1], rotationArr[2]);
        gltfScene.scale.set(...(scale as [number, number, number]));

        scene.add(gltfScene);

        // 标记模型为可点击，并存入集合
        gltfScene.userData.isClickable = true;
        gltfScene.userData.zoneName = zoneName;
        this.modelObjects.set(gltfScene, zoneName);

        // 创建聚光灯，只照射指定的 glb 模型
        const spotLight = new THREE.SpotLight(0xffffcc, 3);
        const lightPositionFront = new THREE.Vector3(
          position.x,
          position.y + 0.5,
          position.z + (Math.abs(rotationArr[1]) < 0.01 ? 1 : -1),
        );
        spotLight.position.copy(lightPositionFront);

        spotLight.target.position.copy(position);

        spotLight.angle = Math.PI / 3;
        spotLight.penumbra = 1;
        spotLight.decay = 1;
        spotLight.distance = 3;

        scene.add(spotLight);
        scene.add(spotLight.target);
      },
      undefined,
      (error: any) => {
        console.error('Error loading model:', error);
      },
    );
  }

  /**
   * 添加头顶标签（独立于模型加载：无 model 或模型加载失败时也会显示）
   */
  private addLabel(zone: InteractionZone, zoneName: string, position: THREE.Vector3, scene: THREE.Scene): void {
    // 默认标签文本（从 zone key 转换）
    const defaultLabelText = zoneName
      .replace(/[-_]/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    // 解析标签配置：不设置/false → 不显示；字符串 → 显示自定义文本；对象 → 完整配置
    const labelConfig = zone.label;
    let labelText: string | null = null;
    let labelVisible = false;
    let labelYOffset = 1.2;
    let labelFontSize: number | undefined;
    let labelColor: string | undefined;

    if (typeof labelConfig === 'string') {
      labelText = labelConfig || defaultLabelText;
      labelVisible = true;
    } else if (typeof labelConfig === 'object' && labelConfig !== null) {
      labelText = (labelConfig as ZoneLabelConfig).text || defaultLabelText;
      labelVisible = (labelConfig as ZoneLabelConfig).visible !== false;
      labelYOffset = (labelConfig as ZoneLabelConfig).yOffset ?? 1.2;
      labelFontSize = (labelConfig as ZoneLabelConfig).fontSize;
      labelColor = (labelConfig as ZoneLabelConfig).color;
    }
    // label === false / undefined → 不创建标签
    if (!labelVisible || !labelText) return;

    const labelSprite = this.createLabelSprite(labelText, zoneName, {
      fontSize: labelFontSize,
      color: labelColor,
    });
    labelSprite.position.set(position.x, position.y + labelYOffset, position.z);
    labelSprite.userData.zoneName = zoneName;
    scene.add(labelSprite);
    this.labelSprites.set(labelSprite, zoneName);
  }

  /**
   * 创建 CSS2D 标签（DOM 元素，天然透明、恒定屏幕大小、支持点击）
   */
  private createLabelSprite(
    text: string,
    zoneName: string,
    style?: { fontSize?: number; color?: string },
  ): CSS2DObject {
    const div = document.createElement('div');
    div.className = 'third-party-label';
    const fontSize = style?.fontSize ?? 18;
    const color = style?.color ?? '#ffffff';
    div.style.cssText =
      'display: inline-flex;' +
      'align-items: center;' +
      'justify-content: center;' +
      'padding: 8px 20px;' +
      'background: linear-gradient(180deg, rgba(20, 20, 20, 0.75) 0%, rgba(10, 10, 10, 0.82) 100%);' +
      'border-radius: 14px;' +
      'border: 1px solid rgba(255, 255, 255, 0.2);' +
      `color: ${color};` +
      `font-size: ${fontSize}px;` +
      'font-weight: bold;' +
      'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Helvetica Neue", sans-serif;' +
      'letter-spacing: 0.5px;' +
      'white-space: nowrap;' +
      'user-select: none;' +
      '-webkit-user-select: none;' +
      'pointer-events: none;' +
      'box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);';
    div.textContent = text;

    const label = new CSS2DObject(div);
    label.layers.set(0);

    return label;
  }

  /**
   * 处理标签点击：直接调用 ThirdPartyApi 的 confirm 方法
   */
  private handleLabelClick(zoneName: string): void {
    const zone = this.zones[zoneName];
    if (!zone) return;

    if (this.onLabelClick) {
      this.onLabelClick(zoneName);
    }

    const dialogConfig = typeof zone.dialog === 'object' && zone.dialog !== null ? zone.dialog : null;
    const callbackStr = dialogConfig?.confirmCallback || zone.triggerCallback;
    console.log('[ThirdPartyController] handleLabelClick', callbackStr);
    if (callbackStr) {
      const thirdPartyName = callbackStr.split('.')[0];
      const api = this.thirdPartyApis.get(thirdPartyName);
      if (api && typeof api.confirm === 'function') {
        api.confirm(zoneName, zone);
      } else {
        console.warn(`[ThirdPartyController] ThirdPartyApi.confirm not found: ${callbackStr}`);
      }
    }
  }

  /**
   * 设置指定 zone 的标签是否可点击（进入区域=可点击，离开=禁用）
   */
  private setLabelClickable(zoneName: string, clickable: boolean): void {
    for (const [sprite] of this.labelSprites.entries()) {
      if (sprite.userData.zoneName === zoneName) {
        const div = sprite.element as HTMLElement;
        if (!div) return;
        div.style.pointerEvents = clickable ? 'auto' : 'none';
        break;
      }
    }
  }

  /**
   * 设置标签点击回调（外部可监听点击事件）
   */
  setOnLabelClick(callback: (zoneName: string) => void): void {
    this.onLabelClick = callback;
  }

  /**
   * 监听对话框按钮的 action 事件（兼容旧版 Vue @action）
   * 按钮点击时会触发此回调，携带 { modelType } (来自 zone.query)
   *
   * 用法示例：
   * ```ts
   * thirdPartyController.onDialogAction((payload) => {
   *   // 小程序跳转
   *   wx.miniProgram.navigateTo({ url: `/pages/detail?id=${payload.modelType}` });
   * });
   * ```
   *
   * @param handler 回调函数，接收 { modelType: string }
   * @returns 取消订阅函数
   */
  onDialogAction(handler: (payload: { modelType: string }) => void): () => void {
    return this.zoneDialog.onAction(handler);
  }

  /**
   * 调用第三方函数
   */
  private callThirdPartyFunction(callbackStr: string, ...args: any[]): any {
    const [thirdPartyName, functionName] = callbackStr.split('.');
    const api = this.thirdPartyApis.get(thirdPartyName);
    if (api && typeof api[functionName] === 'function') {
      return api[functionName](...args);
    }
    console.warn(`ThirdParty function not found: ${callbackStr}`);
  }

  /**
   * 显示对话框（委托给 ZoneInteractionDialog）
   */
  private showDialog(dialogConfig: string | Record<string, any>, zoneName: string, zone: InteractionZone): void {
    let content = '';
    let confirmText = '去看看';
    let confirmCallback: string | undefined;

    if (typeof dialogConfig === 'string') {
      content = dialogConfig;
    } else {
      content = dialogConfig.content || '';
      confirmText = dialogConfig.confirmText ?? '去看看';
      confirmCallback = dialogConfig.confirmCallback;
    }

    // 优先使用顶层 buttonText 配置（兼容字符串 dialog 格式）
    if (zone.buttonText) {
      confirmText = zone.buttonText;
    }

    const dialogConfigObj: ZoneDialogConfig = {
      content,
      buttonText: confirmText,
      query: zone.query || '',           // 业务标识，兼容旧版 Vue 的 modelType
      onButtonClick: confirmCallback ? () => this.callThirdPartyFunction(confirmCallback, zoneName, zone) : undefined,
    };

    this.zoneDialog.updateZoneState(true, dialogConfigObj);
  }

  /**
   * 检查交互区域（由外部调用，例如角色移动时）
   */
  checkInteractionZone(position: THREE.Vector3): boolean {
    if (!this.interactionZone.length || !this.interactionBox.length) return false;

    const playerPoint = new THREE.Vector3(position.x, position.y, position.z);

    let inZone = false;

    for (let i = 0; i < this.interactionBox.length; i++) {
      const box = this.interactionBox[i];

      if (box.containsPoint(playerPoint)) {
        const zoneEntry = Object.entries(this.zones)[i];
        if (zoneEntry) {
          const [zoneName, zone] = zoneEntry;
          inZone = true;

          this.setLabelClickable(zoneName, true);

          if (zone.triggerCallback) {
            if (!this.triggeredZones.has(zoneName)) {
              this.triggeredZones.add(zoneName);
              this.activeTriggerCallback = zone.triggerCallback;
              this.activeZoneName = zoneName;
              this.activeZone = zone;
              this.callThirdPartyFunction(zone.triggerCallback, zoneName, zone, 'enter');
            }
          } else if (zone.dialog) {
            this.showDialog(zone.dialog, zoneName, zone);
          }
        }
        break;
      }
    }

    if (!inZone && this.playerInZone) {
      for (const [sprite] of this.labelSprites.entries()) {
        const div = sprite.element as HTMLElement;
        if (div) {
          div.style.pointerEvents = 'none';
          div.style.cursor = 'default';
        }
      }
      this.zoneDialog.updateZoneState(false);
      this.triggeredZones.clear();
      if (this.activeTriggerCallback) {
        this.callThirdPartyFunction(
          this.activeTriggerCallback,
          this.activeZoneName,
          this.activeZone,
          'leave',
        );
        this.activeTriggerCallback = null;
        this.activeZoneName = null;
        this.activeZone = null;
      }
    }

    this.playerInZone = inZone;
    return inZone;
  }

  getZones(): Record<string, InteractionZone> {
    return this.zones;
  }

  getThirdPartyApi(name: string): any {
    return this.thirdPartyApis.get(name);
  }

  getLabelSprites(): CSS2DObject[] {
    return Array.from(this.labelSprites.keys());
  }

  checkLabelClick(camera: THREE.Camera, mouse: THREE.Vector2): string | null {
    if (!this.playerInZone) return null;

    const models = Array.from(this.modelObjects.keys());

    if (models.length === 0) {
      return null;
    }

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, camera);

    const modelHits = models.length > 0 ? raycaster.intersectObjects(models, true) : [];

    if (modelHits.length > 0) {
      let obj: THREE.Object3D | null = modelHits[0].object;
      while (obj) {
        const zoneName = this.modelObjects.get(obj);
        if (zoneName) {
          console.log('[ThirdPartyController] 📦 模型被点击:', zoneName);
          this.handleLabelClick(zoneName);
          return zoneName;
        }
        obj = obj.parent;
      }
    }

    return null;
  }

  dispose(): void {
    this.thirdPartyApis.clear();
    this.zones = {};
    this.interactionZone = [];
    this.interactionBox = [];
    this.labelSprites.clear();
    this.modelObjects.clear();
    this.zoneDialog.destroy();
    this.playerInZone = false;
    this.activeTriggerCallback = null;
    this.activeZoneName = null;
    this.activeZone = null;
  }
}

export const thirdPartyController = new ThirdPartyController();
