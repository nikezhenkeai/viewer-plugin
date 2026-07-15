// @ts-ignore
import type { DeepReadonly } from 'ts-essentials';
// import * as Rx from 'rxjs-mp';
import { rxjs } from '../../libs/index';
import { storeInstanceHelpersMap } from './store-helpers';

type Props<P> = Readonly<{
  // @todo should refactor with $ suffix?
  // [K in keyof P as `${K}$`]: Observable<DeepReadonly<P[K]>>;
  [K in keyof P]: rxjs.Observable<DeepReadonly<P[K]>>;
}>;
type ReadyStates<P> = Readonly<{
  // @todo should refactor with $ suffix?
  // [K in keyof P as `${K}$`]: Observable<boolean>;
  [K in keyof P]: rxjs.Observable<boolean>;
}>;
type Controllers<P> = Readonly<{
  [K in keyof P]: rxjs.BehaviorSubject<P[K]>;
}>;

type PropMeta = {
  cacheEmitted: boolean;
};

// 用于辅助内部数据更新
export type StoreHelpers<P> = Readonly<{
  [K in keyof P]: Readonly<{
    propMeta: PropMeta;
    controller: rxjs.BehaviorSubject<P[K]>;
    readyStateController: rxjs.BehaviorSubject<boolean>;
  }>;
}>;

/**
 * Store 抽象类
 *
 * @description 每个自定义的 Store 均需 `extends` 该抽象类，并在 constructor 中调用 `super()` 设置默认值。
 */
export class Store<P> {
  /**
   * 可观察的所有属性
   *
   * @description 属性种类通过遍历传入的默认值对象来实现。
   */
  public readonly props: Props<P>;
  /**
   * 可观察属性的状态
   *
   * @description 当某个属性首次发出除"默认值"、"缓存值"以外的值时，对应的 `readyState` 变为 true。
   * @description 注意：该属性只是一个符号性质的 {@link Observable}，由 {@link asyncScheduler} 调度；该属性发出 `true` 时，对应的 {@link props} 属性已经更新为最新值。
   *
   * @example
   * combineLatest([someStore.props.someProp, someStore.readyStates.someProp])
   *   .pipe(
   *     tap(v => console.log(v)),
   *     // 会依次发出以下值：
   *     // [defaultValue, false]
   *     // [cachedValue, false] // 可能发出缓存值
   *     // [realValue, false]
   *     // [realValue, true]
   *   )
   *   .subscribe();
   */
  public readonly readyStates: ReadyStates<P>;
  /**
   * 控制可观察属性的更新
   */
  public readonly controllers: Controllers<P>;

  // private readonly readyStateControllers: ReadyStateControllers<P>;
  // private readonly propMetas: PropMetas<P>;

  protected constructor(defaultProps: P) {
    // const propMetas: Partial<PropMetas<P>> = {};
    const helpers: Partial<StoreHelpers<P>> = {};

    // const readyStateControllers: Partial<ReadyStateControllers<P>> = {};
    const readyStates: Partial<ReadyStates<P>> = {};

    const controllers: Partial<Controllers<P>> = {};
    const props: Partial<Props<P>> = {};

    // Object.keys 等方法会丢失类型信息 这里搭配 hasOwnProperty 确保属性的确存在
    // eslint-disable-next-line no-restricted-syntax
    for (const k in defaultProps) {
      if (Object.prototype.hasOwnProperty.call(defaultProps, k)) {
        const propMeta: PropMeta = { cacheEmitted: false };
        // propMetas[k] = propMeta;

        const rsCtr = new rxjs.BehaviorSubject(false);
        // 由于 prop 已经使用了一层 {@link asyncScheduler}
        // 为了确保 readyState 发出值时 对应的 prop 已经是最新的值
        // 这里需要使用该调度器多延迟一个 macrotask
        readyStates[k] = rsCtr
          .asObservable()
          .pipe(
            rxjs.operators.distinctUntilChanged(),
            rxjs.operators.observeOn(rxjs.asyncScheduler),
            rxjs.operators.observeOn(rxjs.asyncScheduler),
          );

        const ctr = new rxjs.BehaviorSubject(defaultProps[k]);
        controllers[k] = ctr;
        // 对外需要暴露为 DeepReadonly 的类型
        // 为了尽量避免阻塞 提高性能 这里使用 {@link asyncScheduler} 调度器
        props[k] = ctr.asObservable() as rxjs.Observable<DeepReadonly<P[Extract<keyof P, string>]>>;

        // 将需要用到的内部属性挂载到 Helpers 字典上
        helpers[k] = { propMeta, controller: ctr, readyStateController: rsCtr };

        // 在发出符合要求的数目的值(缓存已发出为 2，否则为 1)后 更新对应属性 readyState 的值
        // 注意：这里需要同步地去改变 readyState，否则 enableCacheControl 中对属性状态的判断有可能不准。
        ctr
          .asObservable()
          .pipe(
            rxjs.operators.map((_, index) => index + 1),
            rxjs.operators.filter((count) => count > (propMeta.cacheEmitted ? 2 : 1)),
            rxjs.operators.take(1),
            rxjs.operators.tap(() => rsCtr.next(true)),
          )
          .subscribe();
      }
    }

    // 这里将 Partial 的类型转换为最终对外暴露的类型
    // this.propMetas = propMetas as PropMetas<P>;

    // this.readyStateControllers = readyStateControllers as ReadyStateControllers<P>;
    this.readyStates = readyStates as ReadyStates<P>;

    this.controllers = controllers as Controllers<P>;
    this.props = props as Props<P>;

    // 存储引用到 helper map 中 以便后续的内部更新
    storeInstanceHelpersMap.set(this, helpers as StoreHelpers<P>);
  }
}
