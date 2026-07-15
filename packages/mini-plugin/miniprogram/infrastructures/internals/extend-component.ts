import { rxjs } from '../../libs/index';
// import * as Rx from 'rxjs-mp';
import { update } from './update';
import { createGSDExecCtx, GSDExecContext } from './gsd-exec-context';

let extendedComponentCtorRef: WechatMiniprogram.Component.Constructor | null = null;

/**
 * Component 扩展函数
 *
 * @param componentCtor - 原生 Component
 * @returns extendComponentCtor - 已扩展的 Component 构造函数
 */
export function extendComponent(
  this: void,
  componentCtor: WechatMiniprogram.Component.Constructor,
): WechatMiniprogram.Component.Constructor {
  function setDataPlus(
    this: WechatMiniprogram.Component.TrivialInstance,
    data: Record<string, any>,
    callback?: () => void,
  ): void {
    // 实测 callback 中的 this 也需要绑定
    update(this, data).then(() => callback?.call(this));
  }

  /**
   * {@link groupSetDataAsync} 执行上下文集合
   *
   * @description 每次调用 {@link groupSetDataAsync}，均会生成一个新的上下文，在函数调用完成后清除；
   * 该上下文用于保存"调用 {@link setDataAsync} 完成的信号"。
   */
  const gsdExecContexts = new Set<GSDExecContext>();

  async function setDataAsync(
    this: WechatMiniprogram.Component.TrivialInstance,
    data: Record<string, any>,
  ): Promise<void> {
    const task = new Promise<void>((resolve) => this.setData(data, () => resolve()));
    // 如果存在最新的 execContext 则将自己添加到对应 tasks 中
    [...gsdExecContexts.values()].pop()?.tasks.add(task);
    await task;
  }

  async function groupSetDataAsync(
    this: WechatMiniprogram.Component.TrivialInstance,
    callback?: () => void,
  ): Promise<void> {
    const ctx = createGSDExecCtx();
    gsdExecContexts.add(ctx);
    try {
      // 这里可以选择绑定 this，也可以不处理，直接把外部传入的 callback 留给 groupSetData 自己处理。
      this.groupSetData(callback);
    } finally {
      gsdExecContexts.delete(ctx);
    }
    await Promise.all([...ctx.tasks.values()]);
  }

  function extendedComponentCtor(this: void, options: Parameters<WechatMiniprogram.Component.Constructor>[0]): string {
    const pageHideSubMap = new WeakMap<WechatMiniprogram.Component.TrivialInstance, rxjs.Subject<void>>();
    const detachedSubMap = new WeakMap<WechatMiniprogram.Component.TrivialInstance, rxjs.Subject<void>>();
    // 注册组件时 就从 options 中取出 与其他地方的实现保持一致
    // @ts-ignore
    const { customProperties = {} } = options;

    const [originalCreated, originalReady, originalDetached, originalHide] = [
      options.lifetimes?.created ?? options.created,
      options.lifetimes?.ready ?? options.ready,
      options.lifetimes?.detached ?? options.detached,
      options.pageLifetimes?.hide,
    ];

    function created(this: WechatMiniprogram.Component.TrivialInstance): void {
      const pageHideSub = new rxjs.Subject<void>();
      pageHideSubMap.set(this, pageHideSub);

      const detachedSub = new rxjs.Subject<void>();
      detachedSubMap.set(this, detachedSub);
      // @ts-ignore
      this.pageHide$ = pageHideSub.asObservable();
      // @ts-ignore
      this.detached$ = detachedSub.asObservable();

      // 生成并挂载自定义属性
      // @ts-ignore
      Object.entries(customProperties).forEach(([propName, propInitFn]) => {
        if (typeof propInitFn === 'function') {
          this[propName] = propInitFn.call(this);
        } else {
          this[propName] = propInitFn;
        }
      });
      return originalCreated?.call(this);
    }

    function ready(this: WechatMiniprogram.Component.TrivialInstance): void {
      return originalReady?.call(this);
    }

    function detached(this: WechatMiniprogram.Component.TrivialInstance): void {
      detachedSubMap.get(this)?.next();
      // 目前的测试结果显示，Component 实例在 detached 后就会被销毁，不会被复用。
      // 根据资料，Subject 无需主动进行 complete 操作即可被回收（对 Subject 实例的引用需要单独讨论，不过就目前的用途(takeUntil)来看，是无需主动 complete 的）。
      // 因此 这里暂定不主动去结束该 Subject 实例
      // 参考：https://stackoverflow.com/questions/44289859/do-i-need-to-complete-a-subject-for-it-to-be-garbage-collected
      // sub.complete();
      return originalDetached?.call(this);
    }

    function hide(this: WechatMiniprogram.Component.TrivialInstance): void {
      pageHideSubMap.get(this)?.next();
      return originalHide?.call(this);
    }

    const extendedOptions: Parameters<WechatMiniprogram.Component.Constructor>[0] = {
      ...options,
      lifetimes: {
        ...options.lifetimes,
        created,
        ready,
        detached,
      },
      pageLifetimes: {
        ...options.pageLifetimes,
        hide,
      },
      methods: {
        ...options.methods,
        setDataPlus,
        setDataAsync,
        groupSetDataAsync,
      },
    };
    return componentCtor(extendedOptions);
  }

  if (componentCtor === extendedComponentCtorRef) {
    // 已经打过补丁 直接返回
    return componentCtor;
  }

  extendedComponentCtorRef = extendedComponentCtor;
  return extendedComponentCtor;
}
