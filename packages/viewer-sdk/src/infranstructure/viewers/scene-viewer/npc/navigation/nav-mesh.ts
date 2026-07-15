import * as THREE from 'three';
import { NavMeshNode, NavMeshPath, NavMeshConfig, DEFAULT_NAVMESH_CONFIG } from '../../types';

/**
 * NavMesh导航网格
 * 提供基于多边形的可行走区域定义和路径查询
 */
export class NavMesh {
  private nodes: Map<number, NavMeshNode> = new Map();
  private config: NavMeshConfig;
  private bounds: THREE.Box3;
  private nodeIdCounter = 0;

  // 空间索引（简单网格划分）
  private spatialGrid: Map<string, number[]> = new Map();
  private gridCellSize = 5; // 空间网格单元大小

  constructor(bounds: THREE.Box3, config: Partial<NavMeshConfig> = {}) {
    this.bounds = bounds;
    this.config = { ...DEFAULT_NAVMESH_CONFIG, ...config };
  }

  /**
   * 添加可行走多边形
   * @param vertices 多边形顶点（按顺序）
   * @param walkable 是否可行走
   * @returns 节点ID
   */
  public addPolygon(vertices: THREE.Vector3[], walkable = true): number {
    const id = this.nodeIdCounter++;

    // 计算多边形中心
    const center = new THREE.Vector3();
    for (const v of vertices) {
      center.add(v);
    }
    center.divideScalar(vertices.length);

    const node: NavMeshNode = {
      id,
      polygon: vertices.map((v) => v.clone()),
      neighbors: [],
      center,
      walkable,
    };

    this.nodes.set(id, node);

    // 更新空间索引
    this.updateSpatialIndex(node);

    return id;
  }

  /**
   * 从矩形区域创建NavMesh节点
   */
  public addRectangle(minX: number, minZ: number, maxX: number, maxZ: number, y = 0, walkable = true): number {
    const vertices = [
      new THREE.Vector3(minX, y, minZ),
      new THREE.Vector3(maxX, y, minZ),
      new THREE.Vector3(maxX, y, maxZ),
      new THREE.Vector3(minX, y, maxZ),
    ];

    return this.addPolygon(vertices, walkable);
  }

  /**
   * 设置节点邻居关系
   */
  public setNeighbors(nodeId: number, neighborIds: number[]): void {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.neighbors = neighborIds;
    }
  }

  /**
   * 自动计算邻居关系（基于共享边）
   */
  public autoConnectNeighbors(tolerance = 0.1): void {
    const nodeArray = Array.from(this.nodes.values());

    for (let i = 0; i < nodeArray.length; i++) {
      for (let j = i + 1; j < nodeArray.length; j++) {
        const nodeA = nodeArray[i];
        const nodeB = nodeArray[j];

        if (this.sharesEdge(nodeA, nodeB, tolerance)) {
          if (!nodeA.neighbors.includes(nodeB.id)) {
            nodeA.neighbors.push(nodeB.id);
          }
          if (!nodeB.neighbors.includes(nodeA.id)) {
            nodeB.neighbors.push(nodeA.id);
          }
        }
      }
    }
  }

  /**
   * 检查两个多边形是否共享边
   */
  private sharesEdge(nodeA: NavMeshNode, nodeB: NavMeshNode, tolerance: number): boolean {
    let sharedVertices = 0;

    for (const vA of nodeA.polygon) {
      for (const vB of nodeB.polygon) {
        if (vA.distanceTo(vB) <= tolerance) {
          sharedVertices++;
          if (sharedVertices >= 2) {
            return true;
          }
        }
      }
    }

    return false;
  }

  /**
   * 更新空间索引
   */
  private updateSpatialIndex(node: NavMeshNode): void {
    const cellKey = this.getCellKey(node.center);
    if (!this.spatialGrid.has(cellKey)) {
      this.spatialGrid.set(cellKey, []);
    }
    this.spatialGrid.get(cellKey)!.push(node.id);
  }

  /**
   * 获取空间网格单元键
   */
  private getCellKey(position: THREE.Vector3): string {
    const x = Math.floor(position.x / this.gridCellSize);
    const z = Math.floor(position.z / this.gridCellSize);
    return `${x},${z}`;
  }

  /**
   * 检查点是否在可行走区域内
   */
  public isWalkable(position: THREE.Vector3): boolean {
    const node = this.getNodeAtPosition(position);
    return node !== null && node.walkable;
  }

  /**
   * 获取指定位置所在的节点
   */
  public getNodeAtPosition(position: THREE.Vector3): NavMeshNode | null {
    // 先通过空间索引缩小搜索范围
    const cellKey = this.getCellKey(position);
    const nearbyNodeIds = this.getNearbyNodeIds(cellKey);

    for (const nodeId of nearbyNodeIds) {
      const node = this.nodes.get(nodeId);
      if (node && this.isPointInPolygon(position, node.polygon)) {
        return node;
      }
    }

    // 如果空间索引没找到，遍历所有节点
    for (const node of this.nodes.values()) {
      if (this.isPointInPolygon(position, node.polygon)) {
        return node;
      }
    }

    return null;
  }

  /**
   * 获取附近单元格的节点ID
   */
  private getNearbyNodeIds(cellKey: string): number[] {
    const [cx, cz] = cellKey.split(',').map(Number);
    const result: number[] = [];

    // 检查周围9个单元格
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = `${cx + dx},${cz + dz}`;
        const ids = this.spatialGrid.get(key);
        if (ids) {
          result.push(...ids);
        }
      }
    }

    return result;
  }

  /**
   * 检查点是否在多边形内（2D，忽略Y轴）
   */
  private isPointInPolygon(point: THREE.Vector3, polygon: THREE.Vector3[]): boolean {
    const { x } = point;
    const { z } = point;
    let inside = false;

    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x;
      const zi = polygon[i].z;
      const xj = polygon[j].x;
      const zj = polygon[j].z;

      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
        inside = !inside;
      }
    }

    return inside;
  }

  /**
   * 使用A*算法在NavMesh上寻路
   */
  public findPath(start: THREE.Vector3, goal: THREE.Vector3): NavMeshPath {
    const startNode = this.getNodeAtPosition(start);
    const goalNode = this.getNodeAtPosition(goal);

    // 如果起点或终点不在NavMesh上
    if (!startNode || !goalNode) {
      return {
        nodes: [],
        waypoints: [],
        totalDistance: 0,
        valid: false,
      };
    }

    // 如果在同一个节点
    if (startNode.id === goalNode.id) {
      return {
        nodes: [startNode],
        waypoints: [start.clone(), goal.clone()],
        totalDistance: start.distanceTo(goal),
        valid: true,
      };
    }

    // A*寻路
    const openSet: { node: NavMeshNode; g: number; f: number; parent: NavMeshNode | null }[] = [];
    const closedSet = new Set<number>();

    openSet.push({
      node: startNode,
      g: 0,
      f: this.heuristic(startNode.center, goalNode.center),
      parent: null,
    });

    const cameFrom = new Map<number, { node: NavMeshNode; parent: NavMeshNode | null }>();

    while (openSet.length > 0) {
      // 获取f值最小的节点
      openSet.sort((a, b) => a.f - b.f);
      const current = openSet.shift()!;

      if (current.node.id === goalNode.id) {
        // 重建路径
        return this.reconstructPath(current.node, cameFrom, start, goal);
      }

      closedSet.add(current.node.id);
      // @ts-ignore
      cameFrom.set(current.node.id, { node: current.node, parent: current.parent?.node || null });

      // 遍历邻居
      for (const neighborId of current.node.neighbors) {
        if (closedSet.has(neighborId)) continue;

        const neighbor = this.nodes.get(neighborId);
        if (!neighbor?.walkable) continue;

        const tentativeG = current.g + current.node.center.distanceTo(neighbor.center);

        const existingIndex = openSet.findIndex((n) => n.node.id === neighborId);
        if (existingIndex === -1) {
          openSet.push({
            node: neighbor,
            g: tentativeG,
            f: tentativeG + this.heuristic(neighbor.center, goalNode.center),
            parent: current.node,
          });
        } else if (tentativeG < openSet[existingIndex].g) {
          openSet[existingIndex].g = tentativeG;
          openSet[existingIndex].f = tentativeG + this.heuristic(neighbor.center, goalNode.center);
          openSet[existingIndex].parent = current.node;
        }
      }
    }

    // 没找到路径
    return {
      nodes: [],
      waypoints: [],
      totalDistance: 0,
      valid: false,
    };
  }

  /**
   * 启发式函数
   */
  private heuristic(a: THREE.Vector3, b: THREE.Vector3): number {
    return a.distanceTo(b);
  }

  /**
   * 重建路径
   */
  private reconstructPath(
    endNode: NavMeshNode,
    cameFrom: Map<number, { node: NavMeshNode; parent: NavMeshNode | null }>,
    start: THREE.Vector3,
    goal: THREE.Vector3,
  ): NavMeshPath {
    const nodes: NavMeshNode[] = [];
    const waypoints: THREE.Vector3[] = [];

    // 从终点回溯到起点
    let currentId = endNode.id;
    while (cameFrom.has(currentId)) {
      const entry = cameFrom.get(currentId)!;
      nodes.unshift(entry.node);
      if (entry.parent) {
        currentId = entry.parent.id;
      } else {
        break;
      }
    }

    // 生成路径点
    waypoints.push(start.clone());
    for (const node of nodes) {
      waypoints.push(node.center.clone());
    }
    waypoints.push(goal.clone());

    // 简化路径（移除共线点）
    const simplifiedWaypoints = this.simplifyPath(waypoints);

    // 计算总距离
    let totalDistance = 0;
    for (let i = 1; i < simplifiedWaypoints.length; i++) {
      totalDistance += simplifiedWaypoints[i - 1].distanceTo(simplifiedWaypoints[i]);
    }

    return {
      nodes,
      waypoints: simplifiedWaypoints,
      totalDistance,
      valid: true,
    };
  }

  /**
   * 简化路径
   */
  private simplifyPath(waypoints: THREE.Vector3[]): THREE.Vector3[] {
    if (waypoints.length <= 2) return waypoints;

    const simplified: THREE.Vector3[] = [waypoints[0]];

    for (let i = 1; i < waypoints.length - 1; i++) {
      const prev = waypoints[i - 1];
      const curr = waypoints[i];
      const next = waypoints[i + 1];

      const dir1 = curr.clone().sub(prev).normalize();
      const dir2 = next.clone().sub(curr).normalize();

      // 如果方向变化较大，保留这个点
      if (dir1.dot(dir2) < 0.99) {
        simplified.push(curr);
      }
    }

    simplified.push(waypoints[waypoints.length - 1]);
    return simplified;
  }

  /**
   * 从JSON加载NavMesh数据
   */
  public loadFromJSON(data: {
    nodes: Array<{
      id: number;
      polygon: Array<{ x: number; y: number; z: number }>;
      neighbors: number[];
      walkable: boolean;
    }>;
  }): void {
    this.clear();

    for (const nodeData of data.nodes) {
      const vertices = nodeData.polygon.map((v) => new THREE.Vector3(v.x, v.y, v.z));

      const center = new THREE.Vector3();
      for (const v of vertices) {
        center.add(v);
      }
      center.divideScalar(vertices.length);

      const node: NavMeshNode = {
        id: nodeData.id,
        polygon: vertices,
        neighbors: nodeData.neighbors,
        center,
        walkable: nodeData.walkable,
      };

      this.nodes.set(node.id, node);
      this.updateSpatialIndex(node);

      if (node.id >= this.nodeIdCounter) {
        this.nodeIdCounter = node.id + 1;
      }
    }
  }

  /**
   * 导出为JSON
   */
  public toJSON(): object {
    const nodes = Array.from(this.nodes.values()).map((node) => ({
      id: node.id,
      polygon: node.polygon.map((v) => ({ x: v.x, y: v.y, z: v.z })),
      neighbors: node.neighbors,
      walkable: node.walkable,
    }));

    return { nodes };
  }

  /**
   * 获取所有节点
   */
  public getAllNodes(): NavMeshNode[] {
    return Array.from(this.nodes.values());
  }

  /**
   * 获取节点数量
   */
  public getNodeCount(): number {
    return this.nodes.size;
  }

  /**
   * 清空NavMesh
   */
  public clear(): void {
    this.nodes.clear();
    this.spatialGrid.clear();
    this.nodeIdCounter = 0;
  }

  /**
   * 清理资源
   */
  public dispose(): void {
    this.clear();
  }
}
