// import './internals/patch-console'; // 首先对 console 上的方法打补丁 集成 TAM 上报

import { extendComponent } from './internals/extend-component';
import { extendPage } from './internals/extend-page';

// 为 Component、Page 构造器打补丁
Component = extendComponent(Component);
Page = extendPage(Page);

export * as dataCenter from './data-manager/index';
