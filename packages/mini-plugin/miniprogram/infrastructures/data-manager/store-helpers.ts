import type { Store, StoreHelpers } from './store';

/**
 * key 为 storeName
 * value 为 store 实例
 */
export const storeNameInstanceMap = new Map<string, Store<unknown>>();

/**
 * key 为 store 实例
 * value 为对应 store 的每个属性对应的辅助对象
 */
export const storeInstanceHelpersMap = new Map<Store<unknown>, StoreHelpers<any>>();

/**
 * key 为外部传入的 handler 函数引用
 * value 为 `bind(this)` 后的函数引用（实际添加到监听的函数）
 */
export const storeNtfHandlerBindMap = new Map<Function, Function>();
