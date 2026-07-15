import { rxjs } from '../../libs/index';
// import * as Rx from 'rxjs-mp';
import { update } from './update';
import { createGSDExecCtx, GSDExecContext } from './gsd-exec-context';

let extendedPageCtorRef: WechatMiniprogram.Page.Constructor | null = null;

/**
 * Page 扩展函数
 *
 * @param pageCtor - 原生 Page
 * @returns extendPageCtor - 已扩展的 Page 构造函数
 */
export function extendPage(
  this: void,
  pageCtor: WechatMiniprogram.Page.Constructor,
): WechatMiniprogram.Page.Constructor {
  function setDataPlus(
    this: WechatMiniprogram.Page.TrivialInstance,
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

  async function setDataAsync(this: WechatMiniprogram.Page.TrivialInstance, data: Record<string, any>): Promise<void> {
    const task = new Promise<void>((resolve) => this.setData(data, () => resolve()));
    // 如果存在最新的 execContext 则将自己添加到对应 tasks 中
    [...gsdExecContexts.values()].pop()?.tasks.add(task);
    await task;
  }

  async function groupSetDataAsync(this: WechatMiniprogram.Page.TrivialInstance, callback?: () => void): Promise<void> {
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

  function extendedPageCtor(this: void, options: Parameters<WechatMiniprogram.Page.Constructor>[0]): void {
    const hideSubMap = new WeakMap<WechatMiniprogram.Page.TrivialInstance, rxjs.Subject<void>>();
    const unloadSubMap = new WeakMap<WechatMiniprogram.Page.TrivialInstance, rxjs.Subject<void>>();

    const [originalOnLoad, originalOnReady, originalOnHide, originalOnUnload] = [
      options.onLoad,
      options.onReady,
      options.onHide,
      options.onUnload,
    ];

    function onLoad(
      this: WechatMiniprogram.Page.TrivialInstance,
      query: Record<string, string | undefined>,
    ): void | Promise<void> {
      const hideSub = new rxjs.Subject<void>();
      hideSubMap.set(this, hideSub);

      const unloadSub = new rxjs.Subject<void>();
      unloadSubMap.set(this, unloadSub);

      const unload$ = unloadSub.asObservable();
      // @ts-ignore
      this.hide$ = hideSub.asObservable();
      // @ts-ignore
      this.unload$ = unload$;
      // @ts-ignore
      this.unloaded$ = unload$;
      return originalOnLoad?.call(this, query);
    }

    function onReady(this: WechatMiniprogram.Page.TrivialInstance): void | Promise<void> {
      return originalOnReady?.call(this);
    }

    function onHide(this: WechatMiniprogram.Page.TrivialInstance): void | Promise<void> {
      return originalOnHide?.call(this);
    }

    function onUnload(this: WechatMiniprogram.Page.TrivialInstance): void | Promise<void> {
      unloadSubMap.get(this)?.next();
      // 已经确认，Page 实例有可能在 onUnload 后又重新触发 onLoad，因此这里不能主动去调用 sub.complete()。
      // 根据资料，Subject 无需主动进行 complete 操作即可被回收（对 Subject 实例的引用需要单独讨论，不过就目前的用途(takeUntil)来看，是无需主动 complete 的）。
      // 因此 这里暂定不主动去结束该 Subject 实例
      // 参考：https://stackoverflow.com/questions/44289859/do-i-need-to-complete-a-subject-for-it-to-be-garbage-collected
      // sub.complete();
      return originalOnUnload?.call(this);
    }

    const extendedOptions: Parameters<WechatMiniprogram.Page.Constructor>[0] = {
      ...options,
      setDataPlus,
      setDataAsync,
      groupSetDataAsync,
      onLoad,
      onReady,
      onHide,
      onUnload,
    };
    // 文档说明没有返回值 保险起见还是 return 一下
    return pageCtor(extendedOptions);
  }

  if (pageCtor === extendedPageCtorRef) {
    // 已经打过补丁 直接返回
    return pageCtor;
  }

  extendedPageCtorRef = extendedPageCtor;
  return extendedPageCtor;
}
