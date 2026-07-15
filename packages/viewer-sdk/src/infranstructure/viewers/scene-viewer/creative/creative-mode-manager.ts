/**
 * CreativeModeManager — 创造模式编排管理器
 *
 * 当前职责收敛为：初始化并维护创造模式下的 FlyCameraController。
 * 框选状态机、2D Overlay 与 AABB 高亮已迁移到 H5 宿主，通过 ViewerSDK
 * 暴露的低层访问器和 FlyCameraController 自行组装。
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.0</td>
 *     <td>初始化：接口骨架定义</td>
 *     <td>REQ: 20260422-创造模式<br/>TECH: 04_design_tech-design.md §3.2.2</td>
 *   </tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>实现编排逻辑：子系统初始化、相机切换（含平滑过渡）、Gizmo 与选中联动、快捷键绑定、transform 同步</td>
 *     <td>REQ: 20260422-创造模式<br/>TECH: 04_design_tech-design.md §3.3.1/3.3.4</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.0</td>
 *     <td>用户反馈简化：只保留 FlyCamera（WASD/QE/Shift/左键旋转/滚轮调速），移除 Orbit/Gizmo/ModuleSelection；相机初始朝向校准到场景原点</td>
 *     <td>REQ: 20260422-创造模式<br/>BUGFIX: 初始化朝向 + 多控制器冲突简化</td>
 *   </tr>
 *   <tr>
 *     <td>v2.0.0</td>
 *     <td>新增 SelectionManager + CreativeTool 多工具编排：setTool() 切换 fly/region-select；onSelectionChange 回调；运行时循环分流矩阵（§3.4）</td>
 *     <td>REQ: 20260423-splat-studio-region-selection<br/>TECH: 04_design_tech-design.md §3.2.5/3.4</td>
 *   </tr>
 *   <tr>
 *     <td>v2.1.0</td>
 *     <td>移除 onSelectionCancelled 私有方法与 SelectionManager 构造时的对应回调传入（ESC 语义下放宿主后成为死链）；selectionChangeCallback 仅在 committed 时携带 AABB 触发</td>
 *     <td>REQ: 分层治理 / 键盘监听分层<br/>EVOLVE: 全局快捷键归宿主</td>
 *   </tr>
 *   <tr>
 *     <td>v2.2.0</td>
 *     <td>新增 onSelectionStateChange 命令式 setter（与 onSelectionChange 对齐的事后订阅模式）；透传到 SelectionManager.onStateChange，让宿主感知 idle/dragging/committed 状态机</td>
 *     <td>REQ: 分层治理 / ESC 双档语义<br/>EVOLVE: 宿主需要感知时 SDK 显式暴露</td>
 *   </tr>
 *   <tr>
 *     <td>v2.3.0</td>
 *     <td>收窄 onSelectionChange 契约为仅透出 committed 有效 AABB，并移除调试日志，降低宿主误判与生产噪音</td>
 *     <td>REQ: 分层治理 / ESC 双档语义<br/>BUGFIX: 契约误导与日志残留</td>
 *   </tr>
 *   <tr>
 *     <td>v3.0.0</td>
 *     <td>移除 SDK 内置框选编排与高亮渲染职责，创造模式仅保留 FlyCameraController，供 H5 宿主接管框选交互</td>
 *     <td>REQ: 20260427-框选迁移H5<br/>TECH: 04_design_tech-design.md §3.4.2</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */
import * as THREE from 'three'
import type { GaussianSplattingManager } from '../gaussian-splatting-manager'
import { FlyCameraController } from './fly-camera-controller'

export type CameraMode = 'fly'

export interface CreativeModeManagerOptions {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  domElement: HTMLElement
  gaussianSplattingManager: GaussianSplattingManager
}

export class CreativeModeManager {
  private camera: THREE.PerspectiveCamera
  private domElement: HTMLElement
  private flyCameraController: FlyCameraController | null = null
  private readonly activeCameraMode: CameraMode = 'fly'
  private isInitialized = false

  constructor(options: CreativeModeManagerOptions) {
    this.camera = options.camera
    this.domElement = options.domElement
  }

  /** 初始化创造模式 */
  public init(): void {
    if (this.isInitialized) return

    this.setupInitialCameraLook()

    this.flyCameraController = new FlyCameraController(this.camera, this.domElement)
    this.flyCameraController.setEnabled(true)
    this.flyCameraController.setLookButton('left')

    this.isInitialized = true
  }

  /** 每帧更新 */
  public update(delta: number): void {
    if (!this.isInitialized) return
    this.flyCameraController?.update(delta)
  }

  /** 获取当前相机模式（目前固定为 fly） */
  public getCameraMode(): CameraMode {
    return this.activeCameraMode
  }

  /** 获取 FlyCameraController 实例（供宿主层协同切换旋转按钮） */
  public getFlyCameraController(): FlyCameraController | null {
    return this.flyCameraController
  }

  /** 销毁创造模式资源 */
  public dispose(): void {
    this.flyCameraController?.dispose()
    this.flyCameraController = null
    this.isInitialized = false
  }

  private setupInitialCameraLook(): void {
    const target = new THREE.Vector3(0, 0, 0)
    if (this.camera.position.distanceToSquared(target) < 1e-6) {
      target.z -= 1
    }
    this.camera.lookAt(target)
  }
}
