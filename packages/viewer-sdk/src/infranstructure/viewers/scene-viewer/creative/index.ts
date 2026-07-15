/**
 * 创造模式（Creative Mode）模块导出
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.0</td>
 *     <td>初始化创造模式模块导出</td>
 *     <td>REQ: 20260422-创造模式<br/>TECH: 04_design_tech-design.md §3.1</td>
 *   </tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>简化：仅导出 FlyCamera 相关</td>
 *     <td>REQ: 20260422-创造模式</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.0</td>
 *     <td>新增导出：SelectionManager / BoundsHighlightRenderer / SelectionOverlay 及相关类型</td>
 *     <td>REQ: 20260423-splat-studio-region-selection<br/>TECH: 04_design_tech-design.md §3.2</td>
 *   </tr>
 *   <tr>
 *     <td>v2.0.0</td>
 *     <td>移除框选相关导出，创造模式导出重新收敛为 CreativeModeManager 与 FlyCameraController</td>
 *     <td>REQ: 20260427-框选迁移H5<br/>TECH: 04_design_tech-design.md §3.4.2</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
export { CreativeModeManager } from './creative-mode-manager'
export type { CameraMode, CreativeModeManagerOptions } from './creative-mode-manager'
export { FlyCameraController } from './fly-camera-controller'
export type { FlyCameraConfig } from './fly-camera-controller'
