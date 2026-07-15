/**
 * @changelog
 * | 版本   | 变更说明                          | 关联                                                                 |
 * | v1.0.0 | 初始实现：commands 模块统一导出 | REQ: 20260512-splat-studio-undo-redo |
 * | v1.1.0 | 补充 dispatch vs pushExecuted 决策树注释 | REQ: 20260512-splat-studio-undo-redo |
 * /@changelog
 *
 * 入栈方式选择（dispatch vs pushExecuted）：
 *   - dispatch(cmd)：命令是动作发起者。适用于 UI 按钮 / 快捷键触发的操作
 *     （Inspector 改字段、Delete 删除、HierarchyPanel 新增等），store 在此之前无变更。
 *   - pushExecuted(cmd)：动作已经发生，命令仅作为"记录员"。适用于外部已直接修改 store
 *     的场景（Gizmo 拖拽结束、SDK 框选回调写入 store），再 execute 会双写。
 *
 * @author v_djlzhou
 */

export { BatchCommand } from './BatchCommand'
export { ReplaceEntityCommand } from './ReplaceEntityCommand'
export { InsertEntityCommand } from './InsertEntityCommand'
export { RemoveEntityCommand } from './RemoveEntityCommand'
