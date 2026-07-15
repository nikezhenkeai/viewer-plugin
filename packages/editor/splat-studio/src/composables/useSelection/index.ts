/**
 * useSelection 模块统一导出
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.0</td>
 *     <td>新增 useSelection 模块统一导出</td>
 *     <td>REQ: 20260427-框选迁移H5<br/>TECH: 04_design_tech-design.md §3.4.7</td>
 *   </tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>导出 FacePicker / useFacePicker / FrontFaceEdgeRenderer（prop 正面朝向指定）</td>
 *     <td>REQ: 20260508-prop正面朝向指定<br/>TECH: 04_design_tech-design.md §3.5</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.0</td>
 *     <td>移除 FrontFaceEdgeRenderer 导出：正面边框改由 BoundsHighlightRenderer v1.4.0 的 vertexColors 方案承担（单 renderer，零 z-fighting / 零缝隙）</td>
 *     <td>REQ: 20260508-prop正面朝向指定 用户反馈<br/>EVOLVE: EV-017</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
export { useSelection } from './useSelection'
export type { UseSelectionHandle, UseSelectionOptions } from './useSelection'
export type { HighlightLabel, BoundsHighlightRendererOptions } from './bounds-highlight-renderer'
export type { SelectionState, SelectionManagerOptions } from './selection-manager'

// REQ 20260508 — Prop 正面朝向指定
export { FacePicker } from './face-picker'
export type { FacePickerOptions } from './face-picker'
export { useFacePicker } from './useFacePicker'
export type { UseFacePickerOptions, UseFacePickerHandle } from './useFacePicker'
