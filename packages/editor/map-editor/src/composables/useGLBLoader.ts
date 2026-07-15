import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { TerrainItem } from '../types'

const loader = new GLTFLoader()

/**
 * 加载单个 GLB 文件并返回 TerrainItem
 */
export async function loadGLBFile(file: File): Promise<TerrainItem | null> {
  if (!file.name.toLowerCase().endsWith('.glb') && !file.name.toLowerCase().endsWith('.gltf')) {
    console.error(`[GLBLoader] 文件类型不支持: ${file.name}`)
    return null
  }

  const url = URL.createObjectURL(file)
  try {
    const gltf = await loader.loadAsync(url)
    const root = gltf.scene
    root.name = file.name

    // 更新世界矩阵后再计算 AABB
    root.updateMatrixWorld(true)
    const box = new Box3().setFromObject(root)
    const size = new Vector3()
    if (!box.isEmpty()) box.getSize(size)

    const item: TerrainItem = {
      id: createId(),
      name: file.name,
      fileSize: file.size,
      object3D: root,
      box,
      size,
      rotationDeg: [0, 0, 0],
      flip: [false, false, false],
      loadedAt: Date.now()
    }
    return item
  } catch (err) {
    console.error(`[GLBLoader] 加载失败: ${file.name}`, err)
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * 批量加载 GLB
 */
export async function loadGLBFiles(
  files: FileList | File[],
  onProgress?: (loaded: number, total: number) => void
): Promise<TerrainItem[]> {
  const list = Array.from(files)
  const result: TerrainItem[] = []
  for (let i = 0; i < list.length; i++) {
    const item = await loadGLBFile(list[i])
    if (item) result.push(item)
    onProgress?.(i + 1, list.length)
  }
  return result
}

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}
