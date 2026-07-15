export type ComponentWithCustomInstanceProperties<TCustomInstanceProperty extends WechatMiniprogram.IAnyObject> = <
  TData extends WechatMiniprogram.Component.DataOption,
  TProperty extends WechatMiniprogram.Component.PropertyOption,
  TMethod extends WechatMiniprogram.Component.MethodOption,
  // TCustomInstanceProperty extends WechatMiniprogram.IAnyObject = {},
  TIsPage extends boolean = false,
>(
  this: void,
  options: WechatMiniprogram.Component.Options<TData, TProperty, TMethod, TCustomInstanceProperty, TIsPage>,
) => string;

/**
 * 包装全局 {@link Component} 函数，并指定 `TCustomInstanceProperty` 的类型。
 *
 * @description 注意：指定的自定义实例属性，需要在 `created()` 函数中自行挂载上去。
 * @description 这个方案目前看来不是很好，先临时内部使用一下。
 *
 * @deprecated 该功能已整合到 {@link Component} 中的 {@link customProperties} 属性上。
 */
export function getComponentWithCustomInstancePropertiesFactory<
  TCustomInstanceProperty extends WechatMiniprogram.IAnyObject,
>(this: void): ComponentWithCustomInstanceProperties<TCustomInstanceProperty> {
  return (options) => Component(options);
}
