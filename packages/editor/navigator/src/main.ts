/**
 * @changelog
 * | 版本   | 变更说明                         | 关联                |
 * | v1.0.0 | 初始实现：编辑器导航页应用入口   | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
import { createPinia } from 'pinia';
import { createApp } from 'vue';

import App from './App.vue';
import { router } from './router';
import './styles/base.css';

createApp(App).use(createPinia()).use(router).mount('#app');
