/**
 * @changelog
 * | 版本   | 变更说明                                                   | 关联                |
 * | v1.1.0 | 首页与编辑器路由复用 EditorPage，避免回首页销毁 iframe 缓存 | REQ: feat-navigator |
 * | v1.0.0 | 初始实现：编辑器导航页 Hash 路由                           | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
import { createRouter, createWebHashHistory } from 'vue-router';

import EditorPage from '../pages/EditorPage.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: EditorPage,
    },
    {
      path: '/e/:id',
      name: 'editor',
      component: EditorPage,
      props: true,
    },
  ],
});
