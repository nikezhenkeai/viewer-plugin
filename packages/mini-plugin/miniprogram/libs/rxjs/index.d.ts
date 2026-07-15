// 由于小程序不支持，整个项目禁用了对 rxjs 的依赖；
export * from './types';
export * as operators from './types/operators';
export * as testing from './types/testing';

// 这里主要把 UMD bundle 当作普通模块来使用
// 但在一些全局声明中 仍需要 rxjs 的类型 因此声明为 namespace
// 注意：通过 namespace 的方法仅适用于类型 不能在实际逻辑中调用
export as namespace rxjs;
