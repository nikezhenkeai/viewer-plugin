/**
 * @changelog
 * - v1.0.0 初始实现：character-editor 路由
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
import { createRouter, createWebHashHistory } from 'vue-router';

import ExportPreviewView from '../views/ExportPreviewView.vue';
import WorkbenchView from '../views/WorkbenchView.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'workbench',
      component: WorkbenchView,
    },
    {
      path: '/export',
      name: 'export-preview',
      component: ExportPreviewView,
    },
  ],
});
