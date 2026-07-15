import type { Box3, Object3D, Vector3 } from 'three'

export type MinimapResolution = 256 | 512 | 1024

export interface TerrainItem {
  /** 唯一 id（uuid 或递增） */
  id: string
  /** 原始文件名 */
  name: string
  /** 文件大小（字节） */
  fileSize: number
  /** 加载后的 Object3D（GLTF.scene），保留原始 transform */
  object3D: Object3D
  /** 计算得到的世界空间 AABB */
  box: Box3
  /** 包围盒尺寸（width=X, height=Y, depth=Z） */
  size: Vector3
  /** 用户可调旋转（欧拉角，单位：度，顺序 XYZ）；用于让 GLB 与 modules 的世界坐标对齐 */
  rotationDeg: [number, number, number]
  /**
   * 用户可调翻转（沿 X / Y / Z 镜像）。true 表示该轴 scale = -1。
   * 用于修正"碰撞体内外翻转"导致的法线朝向错误（例如 navmesh 简化体）。
   */
  flip: [boolean, boolean, boolean]
  /** 加载时间戳（用于排序/动画） */
  loadedAt: number
}

export interface MinimapConfig {
  /** 渲染分辨率（导出与显示同步） */
  resolution: MinimapResolution
}
