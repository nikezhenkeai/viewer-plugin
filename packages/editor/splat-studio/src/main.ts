/**
 * @changelog
 * | 版本   | 变更说明                                            | 关联                                |
 * | v1.0.0 | 初始实现：splat-studio 独立应用入口                | REQ: splat-studio-extract-to-editor |
 * /@changelog
 *
 * @author v_djlzhou
 */
import { createApp } from 'vue';
import { createPinia } from 'pinia';

import './style.css';
import App from './App.vue';

createApp(App).use(createPinia()).mount('#app');
