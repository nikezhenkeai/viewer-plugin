import * as THREE from 'three';
import { NPCManager } from '../../npc-manager';
import { RaycastHitResult } from '../../types';

/**
 * 射线检测管理器
 * 负责处理用户点击事件，检测是否命中NPC
 */
export class RaycastManager {
  private raycaster: THREE.Raycaster;
  private mouse: THREE.Vector2;
  private camera: THREE.PerspectiveCamera;
  private npcManager: NPCManager;
  private domElement: HTMLElement;

  // 缓存NPC模型列表，避免每次检测都重新获取
  private npcModelsCache: THREE.Object3D[] = [];
  private npcIdMap: Map<THREE.Object3D, string> = new Map();
  private cacheValid = false;

  constructor(camera: THREE.PerspectiveCamera, npcManager: NPCManager, domElement: HTMLElement) {
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.camera = camera;
    this.npcManager = npcManager;
    this.domElement = domElement;

    // 设置射线检测的精度
    this.raycaster.params.Line = { threshold: 0.1 };
    this.raycaster.params.Points = { threshold: 0.1 };
  }

  /**
   * 更新NPC模型缓存
   */
  public updateNPCCache(): void {
    this.npcModelsCache = [];
    this.npcIdMap.clear();

    const allNPCs = this.npcManager.getAllNPCs();
    for (const npcInstance of allNPCs) {
      if (npcInstance.model && npcInstance.isActive) {
        this.npcModelsCache.push(npcInstance.model);
        this.npcIdMap.set(npcInstance.model, npcInstance.id);
      }
    }

    this.cacheValid = true;
  }

  /**
   * 使缓存失效
   */
  public invalidateCache(): void {
    this.cacheValid = false;
  }

  /**
   * 将屏幕坐标转换为标准化设备坐标
   */
  private screenToNDC(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.domElement.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return new THREE.Vector2(x, y);
  }

  /**
   * 检测点击是否命中NPC
   * @param event 鼠标事件
   * @returns 射线检测结果
   */
  public detectNPCClick(event: MouseEvent): RaycastHitResult {
    // 更新缓存（如果需要）
    if (!this.cacheValid) {
      this.updateNPCCache();
    }

    // 如果没有NPC，直接返回
    if (this.npcModelsCache.length === 0) {
      return {
        hit: false,
        npcId: null,
        npcName: null,
        hitPoint: null,
        distance: Infinity,
      };
    }

    // 转换鼠标坐标
    this.mouse.copy(this.screenToNDC(event.clientX, event.clientY));

    // 设置射线
    this.raycaster.setFromCamera(this.mouse, this.camera);

    // 递归检测所有NPC模型及其子对象
    const intersects = this.raycaster.intersectObjects(this.npcModelsCache, true);

    if (intersects.length > 0) {
      const firstHit = intersects[0];

      // 向上遍历找到NPC根模型
      const npcModel = this.findNPCRoot(firstHit.object);

      if (npcModel) {
        const npcId = this.npcIdMap.get(npcModel);
        if (npcId) {
          const npcInstance = this.npcManager.getNPC(npcId);
          return {
            hit: true,
            npcId,
            npcName: npcInstance?.modelConfig?.name || npcId,
            hitPoint: firstHit.point.clone(),
            distance: firstHit.distance,
          };
        }
      }
    }

    return {
      hit: false,
      npcId: null,
      npcName: null,
      hitPoint: null,
      distance: Infinity,
    };
  }

  /**
   * 检测触摸是否命中NPC
   * @param touch 触摸点
   * @returns 射线检测结果
   */
  public detectNPCTouch(touch: Touch): RaycastHitResult {
    // 创建模拟的鼠标事件
    const mockEvent = {
      clientX: touch.clientX,
      clientY: touch.clientY,
    } as MouseEvent;

    return this.detectNPCClick(mockEvent);
  }

  /**
   * 从命中对象向上查找NPC根模型
   */
  private findNPCRoot(object: THREE.Object3D): THREE.Object3D | null {
    let current: THREE.Object3D | null = object;

    while (current) {
      if (this.npcIdMap.has(current)) {
        return current;
      }
      current = current.parent;
    }

    return null;
  }

  /**
   * 检测指定位置是否有NPC（用于悬停检测等）
   * @param screenX 屏幕X坐标
   * @param screenY 屏幕Y坐标
   * @returns 射线检测结果
   */
  public detectNPCAtPosition(screenX: number, screenY: number): RaycastHitResult {
    const mockEvent = {
      clientX: screenX,
      clientY: screenY,
    } as MouseEvent;

    return this.detectNPCClick(mockEvent);
  }

  /**
   * 获取射线与地面的交点
   * @param event 鼠标事件
   * @param groundY 地面Y坐标
   * @returns 地面交点，如果没有交点返回null
   */
  public getGroundIntersection(event: MouseEvent, groundY = 0): THREE.Vector3 | null {
    this.mouse.copy(this.screenToNDC(event.clientX, event.clientY));
    this.raycaster.setFromCamera(this.mouse, this.camera);

    // 创建地面平面
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -groundY);
    const intersection = new THREE.Vector3();

    if (this.raycaster.ray.intersectPlane(groundPlane, intersection)) {
      return intersection;
    }

    return null;
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    this.npcModelsCache = [];
    this.npcIdMap.clear();
    this.cacheValid = false;
  }
}
