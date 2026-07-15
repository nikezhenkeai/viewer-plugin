import * as ViewerSDK from '../index';
import { LIB_NAME } from '../config';
import { ThirdPartyApiRsp } from '../types';

/**
 * 在沙箱中执行 JS 代码
 * @param input - JS 代码文本或 URL（http/https 开头）
 * @returns 执行的返回值
 */
export const runJsInSandbox = async (input: string): Promise<ThirdPartyApiRsp | void> => {
  try {
    // 1. 获取js内容（支持直接传入代码或 URL）
    let jsCode: string;

    // 判断输入是否是有效的 URL
    let isUrl = false;
    try {
      new URL(input);
      isUrl = true;
    } catch {
      console.log('input is not a valid URL');
      // 如果不是有效 URL，则作为 JS 代码处理
    }

    if (isUrl) {
      // 如果是 URL，则 fetch 获取代码
      jsCode = await fetch(input).then((r) => r.text());
    } else {
      // 否则直接作为 JS 代码使用
      jsCode = input;
    }

    const fakeWindow = {
      ViewerSDK,
      // document: null,
      // location: null,
    };
    // 需要绑定到真实 window 的浏览器原生方法白名单
    // 这些 API 调用时必须 this === window，否则会抛 Illegal invocation
    const NEED_BIND_TO_WINDOW = new Set([
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'setImmediate',
      'clearImmediate',
      'queueMicrotask',
      'fetch',
      'getComputedStyle',
      'matchMedia',
      'scrollTo',
      'scrollBy',
      'scroll',
      'open',
      'close',
      'focus',
      'blur',
      'print',
      'alert',
      'confirm',
      'prompt',
      'addEventListener',
      'removeEventListener',
      'dispatchEvent',
      'postMessage',
      'atob',
      'btoa',
      'createImageBitmap',
      'reportError',
      'structuredClone',
    ]);
    const proxyWindow = new Proxy(fakeWindow, {
      // has trap：让 with(proxyWindow) 能识别 window 上的全局变量（如 ViewerSDK、THREE），
      // 使第三方脚本的 webpack externals 可通过 proxy.get 从 window 获取。
      // 对 fakeWindow 上没有、window 上也没有的属性返回 false，
      // 不拦截 webpack runtime 的局部变量（module、exports 等），保持默认行为。
      // has(target, prop) {
      //   if (prop in target) return true;
      //   const inWindow = prop in window;
      //   // 诊断：跟踪关键 external 全局变量的查找
      //   if (prop === 'ViewerSDK' || prop === 'THREE') {
      //     console.log('[sandbox has]', prop, 'in window:', inWindow, 'value:', (window as any)[prop as any]);
      //   }
      //   return inWindow;
      // },
      get(target, prop) {
        // 关键：访问 window/self/globalThis 等自引用，必须返回真实 window，
        // 让 someNativeFn.bind(window) 拿到真实的 this 上下文。
        if (prop === 'window' || prop === 'self' || prop === 'globalThis') {
          return window;
        }
        // @ts-ignore
        if (prop in target) return target[prop];
        // @ts-ignore
        const value = window[prop];
        // 诊断：跟踪关键 external 全局变量的取值
        // if (prop === 'ViewerSDK' || prop === 'THREE') {
        //   console.log('[sandbox get]', prop, 'value:', value);
        // }
        // 仅对白名单中的浏览器原生 API 自动 bind 到真实 window，
        // 避免对 Object/Array/Promise 等内建构造器做 bind 破坏其静态方法。
        if (typeof value === 'function' && typeof prop === 'string' && NEED_BIND_TO_WINDOW.has(prop)) {
          return value.bind(window);
        }
        return value;
      },
      set(target, prop, value) {
        if (prop === 'ViewerSDK') {
          console.warn('[sandbox] Attempt to overwrite ViewerSDK in sandbox, operation ignored');
          return false;
        }
        // @ts-ignore
        // eslint-disable-next-line no-param-reassign
        target[prop] = value;
        return true;
      },
    });
    const exports = {
      default: null,
    };
    // 注意：
    // 1) 不能让外层 IIFE 形参名为 `window`，否则 with(proxyWindow) 内的 `window` 标识符
    //    会因 proxy 默认 has trap 返回 false 而回退到外层形参（=proxyWindow），
    //    导致 requestAnimationFrame.bind(window) 绑定到代理对象，触发 Illegal invocation。
    //    将形参改名为 `__sandboxWindow__`，with 内的 `window` 通过 proxy.get 返回真实 window。
    // 2) has trap 同时检查 fakeWindow 和真实 window：
    //    - fakeWindow 上的属性（如 alert）优先返回，保持覆盖能力
    //    - window 上的属性（如 ViewerSDK、THREE 等外部全局变量）也返回 true，
    //      使第三方脚本的 webpack externals 能通过 proxy.get 从 window 获取
    //    - 两处都没有的属性返回 false，不拦截 webpack runtime 的局部变量（module、exports 等）
    // 关键：with 块外不能有任何叫 `window` 的标识符（包括 IIFE 形参），
    // 否则 with 块内的 `window` 标识符（如 requestAnimationFrame.bind(window)）
    // 会先命中外层形参 = proxyWindow，bind 到代理对象后浏览器原生 API 调用时
    // 抛 Illegal invocation。
    // 这里直接用一层 Function（形参名 __sandboxWindow__），让 with 内的 `window`
    // 标识符通过 proxy.get('window') 返回真实 window。
    // eslint-disable-next-line no-new-func
    const execInSandbox = new Function(
      '__sandboxWindow__',
      'exports',
      `with(__sandboxWindow__){
        ${jsCode};
        exports.default = ${LIB_NAME}.default;
      }`,
    );
    execInSandbox(proxyWindow, exports);
    console.log('proxyWindow==', proxyWindow, exports);
    return exports.default!;
  } catch (error) {
    console.log('runJsInSandbox error==', error);
  }
};
