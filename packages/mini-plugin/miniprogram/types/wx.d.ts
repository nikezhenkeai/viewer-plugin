declare namespace WechatMiniprogram.Component {
    type CustomPropertyOption = Record<string, () => unknown | unknown>;
    interface CustomProperty<CP extends CustomPropertyOption> {
      // @todo 考虑支持一下 () => CP 这种形式？
      /**
       * 组件自定义属性
       *
       * @description 属性名为将要添加到实例上的属性名，属性值为该属性的构造函数，其返回值为每个实例初始化时该属性的值，例如：
       * @example
       * Component({
       *   customProperties: {
       *     p1: () => new Date(),
       *     p2() {
       *       return 42;
       *     },
       *   },
       *   lifetimes: {
       *     created() {
       *       console.log(this.p1.getDate(), this.p2.toFixed(2));
       *     },
       *   }
       * })
       *
       * @description 注：页面的自定义属性可以直接写在 {@link Page} 参数对象中，例如：
       * @example
       * Page({
       *   customProp: 42,
       *   onLoad() {
       *     console.log(this.customProp.toFixed(2));
       *   },
       * });
       *
       * @description 注意：这个改动需要搭配 {@link extendComponent} 中的改动。
       */
      customProperties: CP;
    }
  
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface InstanceProperties {
      /**
       * 当前组件 `detached` 时会被触发，然后完成。
       *
       * @description 仅适合用于 `takeUntil()` 的场景；其他情况下使用，需要注意主动取消订阅。
       */
      detached$: rxjs.Observable<void>;
      /**
       * 当前组件所属页面 `onHide` 时会被触发，然后完成。
       *
       * @description 仅适合用于 `takeUntil()` 的场景；其他情况下使用，需要注意主动取消订阅。
       */
      pageHide$: rxjs.Observable<void>;
    }
  
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface InstanceMethods<D extends DataOption> {
      /**
       * 与 `setData` 函数的参数、返回值保持一致，但内部使用了自定义的 diff 流程。
       */
      setDataPlus(data: Partial<D> & IAnyObject, callback?: () => void): void;
  
      /**
       * {@link setData} 的异步版本
       *
       * @description 返回一个 `Promise`，当此次 {@link setData} 完成渲染后 `resolve`。
       */
      setDataAsync(data: Partial<D> & IAnyObject): Promise<void>;
  
      /**
       * {@link groupSetData} 的异步版本
       *
       * @description 与 {@link groupSetData} 用法基本一致，但在内部需要调用 {@link setDataAsync}。
       * @description 注意：需要在传入的 callback 函数中同步调用所有 {@link setDataAsync} 相关操作，否则无法追踪到所有 {@link setData} 完成的时机。
       *
       * @example
       * this.groupSetDataAsync((signals) => {
       *   this.setDataAsync({ data1: 1 }).then(() => console.log('第一个 setData 已完成渲染');
       *   this.setDataAsync({ data2: 2 }).then(() => console.log('第二个 setData 已完成渲染');
       * }).then(() => console.log('所有内部 setData 操作都已完成渲染'));
       */
      groupSetDataAsync(callback?: () => void): Promise<void>;
    }
  }
  
  declare namespace WechatMiniprogram.Page {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface InstanceProperties {
      /**
       * 当前页面 `onHide` 时会被触发，然后完成。
       *
       * @description 仅适合用于 `takeUntil()` 的场景；其他情况下使用，需要注意主动取消订阅。
       */
      hide$: rxjs.Observable<void>;
      /**
       * 当前页面 `onUnload` 时会被触发，然后完成。
       *
       * @description 仅适合用于 `takeUntil()` 的场景；其他情况下使用，需要注意主动取消订阅。
       */
      unload$: rxjs.Observable<void>;
      /**
       * 当前页面 `onUnload` 时会被触发，然后完成。
       *
       * @description 仅适合用于 `takeUntil()` 的场景；其他情况下使用，需要注意主动取消订阅。
       *
       * @deprecated use {@link unload$} instead.
       */
      unloaded$: rxjs.Observable<void>;
    }
  }