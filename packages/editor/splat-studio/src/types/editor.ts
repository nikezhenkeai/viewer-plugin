/**
 * @changelog
 * | 版本   | 变更说明              | 关联                                                             |
 * | v0.1.0 | 初始实现：编辑器类型定义 | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design §3.3 |
 * | v0.2.0 | ToolType 新增 'region-select' | REQ: 20260423-splat-studio-region-selection TECH: 04_design_tech-design.md §3.3.2 |
 * | v0.3.0 | PanelId 移除 'toolbar'（工具栏整体下线，创建驱动交互由 HierarchyPanel 承接） | REQ: 20260427-创建驱动标注 TECH: 04_design_tech-design.md §3.8 ADR-005 |
 * | v0.4.0 | 新增 AxisLock / TransformSpace：支持三模式变换的轴锁与世界/本地坐标系切换 | REQ: 20260506-三模式变换 TECH: 05_design_tech.md §3.3.1 |
 * | v0.5.0 | ToolType 新增 'face-pick'：prop 正面朝向指定中间态（OBB 4 面点选） | REQ: 20260508-prop正面朝向指定 TECH: 04_design_tech-design.md §3.2.1 |
 * /@changelog
 *
 * @author v_djlzhou
 */

/**
 * 编辑器工具类型。
 *
 * - `'move' | 'rotate' | 'scale'`：三模式变换工具，驱动 TransformControls 手柄与轴锁快捷键。
 * - `'region-select'`：框选创建流程专用（floor / prop 创建入口）。
 * - `'face-pick'`：prop 正面朝向指定中间态（OBB 4 面点选，REQ 20260508）。
 *   生命周期：region-select 拖框 commit 后自动进入 → 用户 Enter/双击/右键确认转 'move' /
 *   ESC 取消转 'region-select'（保留 pendingCreateKind） / 切其它工具完全放弃（CL-4）。
 *   不在 `TRANSFORM_TOOLS` 集合内，X/Y/Z 轴锁快捷键自动静默。
 * - `'select'`：**默认态 + 暂离态**。启动默认值，此态下选中对象仅显示线框高亮，
 *   Gizmo 手柄不出现。用户需显式按 G/R/T 或点击工具栏按钮才进入变换模式。
 *   也用于以下暂离场景：
 *     · 打开创建 Dialog 前清场（用户正在与 Dialog 交互）
 *   注意：`'select'` 不在 `TRANSFORM_TOOLS` 集合内，X/Y/Z 轴锁快捷键在此态下静默。
 */
export type ToolType = 'select' | 'move' | 'rotate' | 'scale' | 'region-select' | 'face-pick'

export type CameraMode = 'Perspective' | 'Top' | 'Bottom' | 'Front' | 'Back' | 'Left' | 'Right'

export type PanelId = 'hierarchy' | 'assets' | 'inspector'

/**
 * 三模式变换中的轴锁状态。
 * - null：无锁（三轴均可操作，受类型约束收窄）
 * - 'X' | 'Y' | 'Z'：仅允许对应轴操作
 *
 * 语义：全局唯一事实源位于 editorStore.axisLock；
 * 由 useTransformProxy 在 UI 层（tc.showX/Y/Z）和 delta 过滤层双链路消费。
 */
export type AxisLock = 'X' | 'Y' | 'Z' | null

/**
 * 变换操作的参考坐标系。
 * - 'world'：世界坐标系（默认）
 * - 'local'：对象自身局部坐标系
 *
 * 持久化在 localStorage 键 `splat-studio.transform-space`；
 * 通过 tc.setSpace(v) 同步到 three.js TransformControls。
 */
export type TransformSpace = 'world' | 'local'
