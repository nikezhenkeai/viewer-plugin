/**
 * @changelog
 * - v1.0.0 初始实现：character-editor 应用入口
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
import { createPinia } from 'pinia';
import { createApp } from 'vue';

import App from './App.vue';
import { router } from './router';
import './styles/globals.css';

createApp(App).use(createPinia()).use(router).mount('#app');
