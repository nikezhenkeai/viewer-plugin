/**
 * 动画状态机
 * 用于管理角色动画状态的转换逻辑
 */

// 动画状态枚举
export enum AnimationState {
  IDLE = 'Idle',
  WALKING = 'Walking', // 行走状态（速度较慢）
  RUNNING = 'Running',
  FALLING = 'Falling',
  JUMPING = 'Jumping', // 启用跳跃状态
  // 可以扩展更多状态
  // ATTACKING = 'Attacking',
}

// 转移条件接口
export interface TransitionCondition {
  name: string;
  check: (context: AnimationContext) => boolean;
  priority?: number; // 优先级，数字越大优先级越高
}

// 动画上下文 - 包含所有用于判断状态转移的信息
export interface AnimationContext {
  // 物理状态
  isGrounded: boolean;
  isJumping: boolean;

  // 输入状态
  hasMovementInput: boolean;
  forwardInput: number;
  strafeInput: number;
  jumpPressed: boolean;

  // 当前状态信息
  currentState: AnimationState;
  stateTime: number; // 当前状态持续时间

  // 速度信息
  currentVelocity?: number; // 当前移动速度

  // 其他可扩展的状态
  [key: string]: any;
}

// 状态转移定义
export interface StateTransition {
  from: AnimationState;
  to: AnimationState;
  condition: TransitionCondition;
}

// 状态定义
export interface StateDefinition {
  name: AnimationState;
  onEnter?: (context: AnimationContext) => void;
  onExit?: (context: AnimationContext) => void;
  onUpdate?: (context: AnimationContext, deltaTime: number) => void;
}

/**
 * 默认状态定义配置
 * 定义了角色动画的基本状态及其生命周期回调
 */
const DEFAULT_STATES: StateDefinition[] = [
  // Idle 状态 - 角色静止待机状态
  {
    name: AnimationState.IDLE,
    onEnter: (_context) => {
      // console.log('🧍 进入 Idle 状态');
    },
    onExit: (_context) => {
      // console.log('🚶 离开 Idle 状态');
    },
  },

  // Walking 状态 - 角色行走状态（速度较慢时）
  {
    name: AnimationState.WALKING,
    onEnter: (_context) => {
      // console.log('🚶 进入 Walking 状态');
    },
    onExit: (_context) => {
      // console.log('🏃 离开 Walking 状态');
    },
  },

  // Running 状态 - 角色奔跑移动状态（速度达到5时）
  {
    name: AnimationState.RUNNING,
    onEnter: (_context) => {
      // console.log('🏃 进入 Running 状态');
    },
    onExit: (_context) => {
      // console.log('🛑 离开 Running 状态');
    },
  },

  // Falling 状态 - 角色下落状态
  {
    name: AnimationState.FALLING,
    onEnter: (_context) => {
      // console.log('🪂 进入 Falling 状态');
    },
    onExit: (_context) => {
      // console.log('🛬 离开 Falling 状态');
    },
  },

  // Jumping 状态 - 角色跳跃状态
  {
    name: AnimationState.JUMPING,
    onEnter: (_context) => {
      // console.log('🦘 进入 Jumping 状态');
    },
    onExit: (_context) => {
      // console.log('🏃 离开 Jumping 状态');
    },
  },
];

/**
 * 默认状态转换规则配置
 * 定义了状态之间的转换条件和优先级
 * 根据速度控制Walking和Running的切换
 */
const DEFAULT_TRANSITIONS: StateTransition[] = [
  // Idle -> Walking: 有移动输入且在地面（开始移动）
  {
    from: AnimationState.IDLE,
    to: AnimationState.WALKING,
    condition: {
      name: 'startWalking',
      check: (context) => context.hasMovementInput && context.isGrounded && !context.isJumping && !context.jumpPressed,
      priority: 1,
    },
  },

  // Walking -> Idle: 没有移动输入且在地面
  {
    from: AnimationState.WALKING,
    to: AnimationState.IDLE,
    condition: {
      name: 'stopWalking',
      check: (context) => !context.hasMovementInput && context.isGrounded && !context.isJumping && !context.jumpPressed,
      priority: 1,
    },
  },

  // Walking -> Running: 速度达到5时切换到跑步
  {
    from: AnimationState.WALKING,
    to: AnimationState.RUNNING,
    condition: {
      name: 'walkToRun',
      check: (context) => {
        const velocity = context.currentVelocity || 0;
        const shouldTransition = context.hasMovementInput && context.isGrounded && velocity >= 4.2;
        if (shouldTransition) {
          // console.log(`🏃 Walking -> Running 转换触发，速度: ${velocity.toFixed(2)}`);
        }
        return shouldTransition;
      },
      priority: 2,
    },
  },

  // Running -> Walking: 速度降低到5以下时切换回行走（用于未来可能的减速逻辑）
  {
    from: AnimationState.RUNNING,
    to: AnimationState.WALKING,
    condition: {
      name: 'runToWalk',
      check: (context) => {
        const velocity = context.currentVelocity || 0;
        return context.hasMovementInput && context.isGrounded && velocity < 3.2 && !context.jumpPressed; // 低于4.5切回
      },
      priority: 2,
    },
  },

  // Running -> Idle: 没有移动输入且在地面
  {
    from: AnimationState.RUNNING,
    to: AnimationState.IDLE,
    condition: {
      name: 'stopRunning',
      check: (context) => !context.hasMovementInput && context.isGrounded && !context.isJumping && !context.jumpPressed,
      priority: 1,
    },
  },

  // Idle -> Jumping: 按下跳跃键且在地面
  {
    from: AnimationState.IDLE,
    to: AnimationState.JUMPING,
    condition: {
      name: 'startJumping',
      check: (context) => context.jumpPressed && context.isGrounded,
      priority: 8, // 高优先级，确保跳跃能够及时响应
    },
  },

  // Walking -> Jumping: 按下跳跃键且在地面
  {
    from: AnimationState.WALKING,
    to: AnimationState.JUMPING,
    condition: {
      name: 'startJumping',
      check: (context) => context.jumpPressed && context.isGrounded,
      priority: 8, // 高优先级，确保跳跃能够及时响应
    },
  },

  // Running -> Jumping: 按下跳跃键且在地面
  {
    from: AnimationState.RUNNING,
    to: AnimationState.JUMPING,
    condition: {
      name: 'startJumping',
      check: (context) => context.jumpPressed && context.isGrounded,
      priority: 8, // 高优先级，确保跳跃能够及时响应
    },
  },

  // Jumping -> Idle: 落地且没有移动输入且没有按跳跃键
  {
    from: AnimationState.JUMPING,
    to: AnimationState.IDLE,
    condition: {
      name: 'landIdle',
      check: (context) => context.isGrounded && !context.hasMovementInput && !context.jumpPressed,
      priority: 5,
    },
  },

  // Jumping -> Walking: 落地且有移动输入（重新开始加速）
  {
    from: AnimationState.JUMPING,
    to: AnimationState.WALKING,
    condition: {
      name: 'landWalking',
      check: (context) => context.isGrounded && context.hasMovementInput && !context.jumpPressed,
      priority: 5,
    },
  },

  // 暂时注释掉 FALLING 相关的转换
  // TODO: 重新设计 FALLING 状态的转换逻辑

  // // Idle -> Falling: 不在地面上（高优先级）
  // {
  //   from: AnimationState.IDLE,
  //   to: AnimationState.FALLING,
  //   condition: {
  //     name: 'startFalling',
  //     check: (context) => !context.isGrounded,
  //     priority: 10,
  //   },
  // },

  // // Running -> Falling: 不在地面上（高优先级）
  // {
  //   from: AnimationState.RUNNING,
  //   to: AnimationState.FALLING,
  //   condition: {
  //     name: 'startFalling',
  //     check: (context) => !context.isGrounded,
  //     priority: 10,
  //   },
  // },

  // // Falling -> Idle: 落地且没有移动输入
  // {
  //   from: AnimationState.FALLING,
  //   to: AnimationState.IDLE,
  //   condition: {
  //     name: 'landIdle',
  //     check: (context) => context.isGrounded && !context.hasMovementInput,
  //     priority: 5,
  //   },
  // },

  // // Falling -> Running: 落地且有移动输入
  // {
  //   from: AnimationState.FALLING,
  //   to: AnimationState.RUNNING,
  //   condition: {
  //     name: 'landRunning',
  //     check: (context) => context.isGrounded && context.hasMovementInput,
  //     priority: 5,
  //   },
  // },
];

export class AnimationStateMachine {
  private currentState: AnimationState = AnimationState.IDLE;
  private states: Map<AnimationState, StateDefinition> = new Map();
  private transitions: StateTransition[] = [];
  private stateStartTime = 0;
  private context: AnimationContext;

  // 状态变化回调
  private onStateChangeCallback?: (from: AnimationState, to: AnimationState) => void;

  constructor() {
    this.context = this.createDefaultContext();
    this.initializeStatesFromConfig();
    this.initializeTransitionsFromConfig();
  }

  /**
   * 添加状态定义
   */
  addState(state: StateDefinition): void {
    this.states.set(state.name, state);
  }

  /**
   * 添加状态转移
   */
  addTransition(transition: StateTransition): void {
    this.transitions.push(transition);
    // 按优先级排序
    this.transitions.sort((a, b) => (b.condition.priority || 0) - (a.condition.priority || 0));
  }

  /**
   * 更新上下文
   */
  updateContext(newContext: Partial<AnimationContext>): void {
    this.context = { ...this.context, ...newContext };
    this.context.currentState = this.currentState;
    this.context.stateTime = performance.now() - this.stateStartTime;
  }

  /**
   * 更新状态机
   */
  update(deltaTime: number): AnimationState {
    // 更新当前状态
    const currentStateDefinition = this.states.get(this.currentState);
    if (currentStateDefinition?.onUpdate) {
      currentStateDefinition.onUpdate(this.context, deltaTime);
    }

    // 检查状态转移
    for (const transition of this.transitions) {
      if (transition.from === this.currentState) {
        if (transition.condition.check(this.context)) {
          this.transitionTo(transition.to);
          break; // 找到第一个满足条件的转移就执行
        }
      }
    }

    return this.currentState;
  }

  /**
   * 强制转移到指定状态
   */
  transitionTo(newState: AnimationState): void {
    if (newState === this.currentState) {
      return; // 相同状态不需要转移
    }

    const oldState = this.currentState;

    // 执行当前状态的退出逻辑
    const currentStateDefinition = this.states.get(this.currentState);
    if (currentStateDefinition?.onExit) {
      currentStateDefinition.onExit(this.context);
    }

    // 切换状态
    this.currentState = newState;
    this.stateStartTime = performance.now();

    // 执行新状态的进入逻辑
    const newStateDefinition = this.states.get(newState);
    if (newStateDefinition?.onEnter) {
      newStateDefinition.onEnter(this.context);
    }

    // 触发状态变化回调
    if (this.onStateChangeCallback) {
      this.onStateChangeCallback(oldState, newState);
    }

    // console.log(`🔄 状态转移: ${oldState} -> ${newState}`);
  }

  /**
   * 获取当前状态
   */
  getCurrentState(): AnimationState {
    return this.currentState;
  }

  /**
   * 获取当前状态持续时间
   */
  getStateTime(): number {
    return performance.now() - this.stateStartTime;
  }

  /**
   * 设置状态变化回调
   */
  onStateChange(callback: (from: AnimationState, to: AnimationState) => void): void {
    this.onStateChangeCallback = callback;
  }

  /**
   * 获取所有可能的转移
   */
  getAvailableTransitions(): StateTransition[] {
    return this.transitions.filter((t) => t.from === this.currentState);
  }

  /**
   * 调试信息
   */
  getDebugInfo(): any {
    return {
      currentState: this.currentState,
      stateTime: this.getStateTime(),
      context: this.context,
      availableTransitions: this.getAvailableTransitions().map((t) => ({
        to: t.to,
        condition: t.condition.name,
        canTransition: t.condition.check(this.context),
      })),
    };
  }

  /**
   * 创建默认上下文
   */
  private createDefaultContext(): AnimationContext {
    return {
      isGrounded: true,
      isJumping: false,
      hasMovementInput: false,
      forwardInput: 0,
      strafeInput: 0,
      jumpPressed: false,
      currentState: AnimationState.IDLE,
      stateTime: 0,
    };
  }
  /**
   * 从配置初始化状态转换规则
   */
  private initializeTransitionsFromConfig(): void {
    DEFAULT_TRANSITIONS.forEach((transition) => {
      this.addTransition(transition);
    });
  }

  /**
   * 从配置初始化状态定义
   */
  private initializeStatesFromConfig(): void {
    DEFAULT_STATES.forEach((state) => {
      this.addState(state);
    });
  }
}
