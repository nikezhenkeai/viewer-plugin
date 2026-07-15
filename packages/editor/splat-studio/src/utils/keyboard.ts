/**
 * keyboard.ts — splat-studio 键盘事件公共工具
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.0</td>
 *     <td>提取 isEditableTarget：从 useTransformShortcuts / useViewShortcuts / SplatStudio.vue 三处收敛到单一判定函数</td>
 *     <td>REQ: DRY 重构 — 可编辑元素守卫统一</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */

/**
 * 判断事件目标是否为可编辑元素（表单 / contentEditable），需透传原生键入。
 *
 * 单点收敛：未来扩展（如 CodeMirror / Monaco 的 data-codemirror-editor 属性）
 * 可在此一处添加，避免散落在多个 handler。
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return false
}
