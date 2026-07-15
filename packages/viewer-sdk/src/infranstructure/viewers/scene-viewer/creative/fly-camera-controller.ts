/**
 * FlyCameraController — 自由飞行相机控制器
 *
 * 提供类 Unity/Unreal 编辑器的场景漫游功能：
 * WASD 前后左右移动、QE 上下移动、鼠标右键拖拽旋转视角、Shift 加速、滚轮调速。
 *
 * <!-- @changelog -->
 * <table>
 *   <tr><th>版本</th><th>变更说明</th><th>关联</th></tr>
 *   <tr>
 *     <td>v1.0.0</td>
 *     <td>初始化：接口骨架定义</td>
 *     <td>REQ: 20260422-创造模式<br/>TECH: 04_design_tech-design.md §3.2.3</td>
 *   </tr>
 *   <tr>
 *     <td>v1.1.0</td>
 *     <td>实现 WASD/QE 移动、鼠标右键旋转、Shift 加速、滚轮调速</td>
 *     <td>REQ: 20260422-创造模式<br/>TECH: 04_design_tech-design.md §3.3.2</td>
 *   </tr>
 *   <tr>
 *     <td>v1.2.0</td>
 *     <td>新增 setLookButton 方法（旋转按钮可配置化）；变量重命名 isLeftMouseDown→isLookMouseDown；新增 buttons 位掩码安全检查</td>
 *     <td>REQ: 20260423-splat-studio-region-selection<br/>TECH: 04_design_tech-design.md §3.2.4</td>
 *   </tr>
 *   <tr>
 *     <td>v1.3.0</td>
 *     <td>键盘监听收窄：引入 TRACKED_KEYS 白名单（WASD/QE/Shift）+ 组合键过滤（Ctrl/Meta/Alt）+ contenteditable 过滤，消除对宿主全局快捷键的污染</td>
 *     <td>REQ: 分层治理 / 键盘监听分层<br/>EVOLVE: SDK 只监听自己消费的键位</td>
 *   </tr>
 *   <tr>
 *     <td>v1.4.0</td>
 *     <td>WASD 水平锁定：前后/左右移动仅使用 yaw 计算水平方向，不再叠加 pitch，避免俯仰角下意外改变相机高度。高度完全由 QE 控制，符合编辑器漫游直觉</td>
 *     <td>EVOLVE: 用户反馈 — WASD 不应影响相机高度</td>
 *   </tr>
 * </table>
 * <!-- /@changelog -->
 *
 * @author v_djlzhou
 */

import * as THREE from 'three';

export interface FlyCameraConfig {
  /** 基础移动速度（米/秒），默认 10 */
  moveSpeed?: number;
  /** Shift 加速时的移动速度（米/秒），默认 30 */
  fastMoveSpeed?: number;
  /** 鼠标旋转灵敏度，默认 0.002 */
  lookSpeed?: number;
  /** 移动阻尼系数（0~1，越小越平滑），默认 0.15 */
  dampingFactor?: number;
  /** 滚轮 zoom 每个 step 的位移（米），默认 1 */
  zoomStep?: number;
}

const MIN_PITCH = -Math.PI / 2 + 0.01; // -89°
const MAX_PITCH = Math.PI / 2 - 0.01; //  89°

/**
 * SDK 真正消费的物理键位白名单。
 *
 * 为什么需要白名单：若不加过滤，onKeyDown 会把「所有按键」都写入 keysPressed，
 * 虽然 update() 里仅读取 WASD/QE/Shift，但记录其他键是无意义的副作用，
 * 会污染 SDK 对宿主快捷键的"吃键面积"。限制为真正消费的键可使 SDK 对宿主几乎零感知。
 */
const TRACKED_KEYS = new Set<string>([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
  'ShiftLeft', 'ShiftRight',
]);

/**
 * 判定事件目标是否为「可编辑元素」—— SDK 不应在此类元素上劫持按键。
 *
 * 覆盖范围：
 *   - INPUT / TEXTAREA / SELECT 传统表单控件
 *   - contenteditable="true" 的富文本元素（Notion 风格属性面板、Markdown 编辑器等）
 */
function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

export class FlyCameraController {
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private enabled = false;

  private moveSpeed: number;
  private fastMoveSpeed: number;
  private lookSpeed: number;
  private dampingFactor: number;
  private zoomStep: number;

  // 欧拉角（弧度），使用 YXZ 顺序避免万向锁
  private yaw = 0;
  private pitch = 0;

  // 输入状态
  private keysPressed: Record<string, boolean> = {};
  private isLookMouseDown = false;
  /** 当前旋转按钮（0=左键, 2=右键），默认左键 */
  private lookButton: number = 0;
  // 目标速度（指令速度），实际速度会向其平滑逼近
  private targetVelocity = new THREE.Vector3();
  private currentVelocity = new THREE.Vector3();

  // 事件处理器引用（用于 dispose 时移除）
  private boundOnKeyDown: (e: KeyboardEvent) => void;
  private boundOnKeyUp: (e: KeyboardEvent) => void;
  private boundOnMouseDown: (e: MouseEvent) => void;
  private boundOnMouseUp: (e: MouseEvent) => void;
  private boundOnMouseMove: (e: MouseEvent) => void;
  private boundOnWheel: (e: WheelEvent) => void;
  private boundOnBlur: () => void;
  private boundOnContextMenu: (e: Event) => void;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement, config?: FlyCameraConfig) {
    this.camera = camera;
    this.domElement = domElement;
    this.moveSpeed = config?.moveSpeed ?? 10;
    this.fastMoveSpeed = config?.fastMoveSpeed ?? 30;
    this.lookSpeed = config?.lookSpeed ?? 0.002;
    this.dampingFactor = config?.dampingFactor ?? 0.15;
    this.zoomStep = config?.zoomStep ?? 1;

    // 绑定事件处理器
    this.boundOnKeyDown = this.onKeyDown.bind(this);
    this.boundOnKeyUp = this.onKeyUp.bind(this);
    this.boundOnMouseDown = this.onMouseDown.bind(this);
    this.boundOnMouseUp = this.onMouseUp.bind(this);
    this.boundOnMouseMove = this.onMouseMove.bind(this);
    this.boundOnWheel = this.onWheel.bind(this);
    this.boundOnBlur = this.onBlur.bind(this);
    this.boundOnContextMenu = (e: Event) => e.preventDefault();

    // 从当前相机朝向初始化 yaw/pitch
    const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.yaw = euler.y;
    this.pitch = euler.x;
  }

  /** 设置旋转按钮（'left'=左键, 'right'=右键） */
  public setLookButton(button: 'left' | 'right'): void {
    this.lookButton = button === 'left' ? 0 : 2;
    // EV-007: 切换按钮时清空状态，防止状态泄漏（RISK-DA001）
    this.isLookMouseDown = false;
    this.keysPressed = {};
    this.targetVelocity.set(0, 0, 0);
    this.currentVelocity.set(0, 0, 0);
  }

  /** 启用/禁用控制器 */
  public setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;

    if (enabled) {
      window.addEventListener('keydown', this.boundOnKeyDown);
      window.addEventListener('keyup', this.boundOnKeyUp);
      this.domElement.addEventListener('mousedown', this.boundOnMouseDown);
      window.addEventListener('mouseup', this.boundOnMouseUp);
      window.addEventListener('mousemove', this.boundOnMouseMove);
      this.domElement.addEventListener('wheel', this.boundOnWheel, { passive: false });
      window.addEventListener('blur', this.boundOnBlur);
      this.domElement.addEventListener('contextmenu', this.boundOnContextMenu);
    } else {
      window.removeEventListener('keydown', this.boundOnKeyDown);
      window.removeEventListener('keyup', this.boundOnKeyUp);
      this.domElement.removeEventListener('mousedown', this.boundOnMouseDown);
      window.removeEventListener('mouseup', this.boundOnMouseUp);
      window.removeEventListener('mousemove', this.boundOnMouseMove);
      this.domElement.removeEventListener('wheel', this.boundOnWheel);
      window.removeEventListener('blur', this.boundOnBlur);
      this.domElement.removeEventListener('contextmenu', this.boundOnContextMenu);
      // 清理输入状态（EV-007/RISK-DA001: setEnabled(false) 必须清空所有状态）
      this.keysPressed = {};
      this.isLookMouseDown = false;
      this.targetVelocity.set(0, 0, 0);
      this.currentVelocity.set(0, 0, 0);
    }
  }

  /** 是否启用 */
  public isEnabled(): boolean {
    return this.enabled;
  }

  /** 每帧更新 */
  public update(delta: number): void {
    if (!this.enabled) return;

    // 1. 根据按键计算目标速度方向（本地坐标）
    //    使用 e.code（KeyW/KeyS/...）而非 e.key，避免 Shift 组合键大小写不一致导致状态残留
    const forward = this.keysPressed['KeyW'] ? -1 : this.keysPressed['KeyS'] ? 1 : 0;
    const right = this.keysPressed['KeyD'] ? 1 : this.keysPressed['KeyA'] ? -1 : 0;
    const up = this.keysPressed['KeyE'] ? 1 : this.keysPressed['KeyQ'] ? -1 : 0;

    const isShift = this.keysPressed['ShiftLeft'] === true || this.keysPressed['ShiftRight'] === true;
    const speed = isShift ? this.fastMoveSpeed : this.moveSpeed;

    // 2. 将本地方向转换为世界方向
    //    相机姿态（含 pitch）用于"看向哪里"（renderer）和滚轮沿视线 zoom，
    //    但 WASD 的水平移动只使用 yaw（水平朝向），确保俯仰时 W/S 不会意外爬升/俯冲。
    //    这样高度完全由 QE 掌控，符合"地面漫游式"编辑器直觉（Unity/Unreal 的 Game/Editor 视图默认行为）。
    const camQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const yawQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.yaw, 0, 'YXZ'));
    const localDir = new THREE.Vector3(right, 0, forward);
    if (localDir.lengthSq() > 0) {
      localDir.normalize().applyQuaternion(yawQuat);
    }
    // Y 轴始终使用世界 Y 方向（QE 独占高度控制，与 WASD 水平移动正交）
    localDir.y += up;

    this.targetVelocity.copy(localDir).multiplyScalar(speed);

    // 3. 阻尼过渡（lerp 到 targetVelocity）
    this.currentVelocity.lerp(this.targetVelocity, this.dampingFactor);

    // 当速度接近零时直接归零，防止无限衰减导致持续微移
    if (this.currentVelocity.lengthSq() < 0.0001) {
      this.currentVelocity.set(0, 0, 0);
    }

    // 4. 应用位移
    this.camera.position.addScaledVector(this.currentVelocity, delta);

    // 5. 应用旋转
    this.camera.quaternion.copy(camQuat);
  }

  /** 设置移动速度 */
  public setMoveSpeed(speed: number): void {
    this.moveSpeed = Math.max(0.01, speed);
  }

  /** 获取当前移动速度 */
  public getMoveSpeed(): number {
    return this.moveSpeed;
  }

  /** 获取当前相机位置和朝向 */
  public getCameraState(): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
    return {
      position: this.camera.position.clone(),
      quaternion: this.camera.quaternion.clone(),
    };
  }

  /** 从给定状态恢复相机（用于模式切换） */
  public setCameraState(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    this.camera.position.copy(position);
    this.camera.quaternion.copy(quaternion);
    const euler = new THREE.Euler().setFromQuaternion(quaternion, 'YXZ');
    this.yaw = euler.y;
    this.pitch = THREE.MathUtils.clamp(euler.x, MIN_PITCH, MAX_PITCH);
    this.currentVelocity.set(0, 0, 0);
    this.targetVelocity.set(0, 0, 0);
  }

  public dispose(): void {
    this.setEnabled(false);
  }

  // --- 私有事件处理器 ---

  private onKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    // 可编辑元素内不劫持按键（INPUT/TEXTAREA/SELECT/contenteditable）
    if (isEditableTarget(e.target)) return;
    // Ctrl/Meta/Alt 组合键交给宿主，SDK 不参与（如 Ctrl+S 保存、Ctrl+W 关 Tab、Alt+F4 等）
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // 仅跟踪 SDK 真正消费的键位，避免污染宿主键盘事件
    if (!TRACKED_KEYS.has(e.code)) return;
    // 使用 e.code（物理键位）而非 e.key（字符），避免 Shift 组合键大小写不一致
    this.keysPressed[e.code] = true;
  }

  private onKeyUp(e: KeyboardEvent): void {
    if (!this.enabled) return;
    // 可编辑元素内保持忽略，与 keydown 对称
    if (isEditableTarget(e.target)) return;
    // 注意：keyup 不过滤 Ctrl/Meta/Alt —— 用户可能"按 W → 再按 Ctrl → 松 W"，
    //      此时 keyup 事件会带 ctrlKey，如果过滤就会漏掉松键导致 W "粘住"。
    //      只要 code 在白名单里就无条件清状态。
    if (!TRACKED_KEYS.has(e.code)) return;
    this.keysPressed[e.code] = false;
  }

  private onMouseDown(e: MouseEvent): void {
    if (!this.enabled) return;
    if (e.button === this.lookButton) {
      this.isLookMouseDown = true;
      // 防止浏览器默认拖拽/文本选择行为，避免 keyup 事件丢失
      e.preventDefault();
    }
    // 右键时阻止上下文菜单弹出
    if (e.button === 2) {
      e.preventDefault();
    }
  }

  private onMouseUp(e: MouseEvent): void {
    if (e.button === this.lookButton) {
      this.isLookMouseDown = false;
    }
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.enabled || !this.isLookMouseDown) return;
    // 安全检查: 如果鼠标按钮实际已释放但 mouseup 事件丢失，通过 e.buttons 位掩码检测修正
    const buttonMask = this.lookButton === 0 ? 1 : 4; // 左键 mask=1, 右键 mask=4
    if ((e.buttons & buttonMask) === 0) {
      this.isLookMouseDown = false;
      return;
    }
    this.yaw -= e.movementX * this.lookSpeed;
    this.pitch -= e.movementY * this.lookSpeed;
    this.pitch = THREE.MathUtils.clamp(this.pitch, MIN_PITCH, MAX_PITCH);
  }

  private onWheel(e: WheelEvent): void {
    if (!this.enabled) return;
    e.preventDefault();
    // 滚轮 = 相机沿当前朝向前进/后退（放大/缩小视觉效果）
    // deltaY < 0（向上滚）= zoom in（前进）；deltaY > 0（向下滚）= zoom out（后退）
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const direction = e.deltaY < 0 ? 1 : -1;
    this.camera.position.addScaledVector(forward, direction * this.zoomStep);
  }

  /**
   * 窗口失去焦点时清空所有输入状态，防止按键残留导致相机失控
   */
  private onBlur(): void {
    this.keysPressed = {};
    this.isLookMouseDown = false;
    this.targetVelocity.set(0, 0, 0);
  }
}
