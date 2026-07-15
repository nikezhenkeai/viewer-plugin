/**
 * @changelog
 * | 版本   | 变更说明                          | 关联                                                                 |
 * | v1.0.0 | 初始实现：InsertEntityCommand 插入命令 | REQ: 20260512-splat-studio-undo-redo TECH: 编辑器撤销重做方案 §5.2 |
 * /@changelog
 *
 * @author v_djlzhou
 */

import type { Command, EditableEntitySnapshot } from '../types/command'
import type { useSceneStore } from '../stores/scene'

/**
 * 插入实体命令。
 *
 * execute：将实体插入场景并选中
 * undo：将实体从场景中移除
 *
 * 用于：HierarchyPanel 新建默认 floor/prop、框选创建、粘贴对象。
 */
export class InsertEntityCommand implements Command {
  readonly label: string

  constructor(
    private readonly sceneStore: ReturnType<typeof useSceneStore>,
    private readonly entity: EditableEntitySnapshot,
    label?: string,
  ) {
    this.label = label ?? `新增 ${entity.data.id}`
  }

  execute(): boolean {
    if (this.entity.kind === 'floor') {
      return this.sceneStore.insertFloorSnapshot(this.entity.data, { select: true })
    }
    return this.sceneStore.insertPropSnapshot(this.entity.data, { select: true })
  }

  undo(): boolean {
    if (this.entity.kind === 'floor') {
      return this.sceneStore.removeFloorById(this.entity.data.id) !== null
    }
    return this.sceneStore.removePropById(this.entity.data.id) !== null
  }
}
