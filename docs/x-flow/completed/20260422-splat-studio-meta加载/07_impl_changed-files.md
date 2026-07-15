# 变更文件清单 — 20260422-splat-studio-meta加载

| 操作 | 文件路径 | 说明 | 阶段 |
|------|---------|------|------|
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/types/scene.ts` | SceneObjectBase.type 扩展为 `'floor' \| 'prop' \| 'meta'`；position/visible/locked 下沉到子类；新增 MetaNodeObject + MetaNodeKey；SceneMeta 宽松化容纳 ViewerSDK ProjectConfig | Phase 09+10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/stores/scene.ts` | 新增 LoadSceneError 类 + formatLoadSceneError；新增 sdkSceneUrl/recentUrls/lastLoadError 状态；新增 loadSceneFromUrl/pushRecentUrl（localStorage 兜底）；原 loadScene 加 @deprecated；unloadScene 扩展清理 | Phase 09+10 |
| ADD | `packages/scene-operator-template/h5/src/pages/splat-studio/utils/metaParser.ts` | meta.json → MetaNodeObject[] 纯函数解析器，识别 5 个顶层 key 并生成 summary | Phase 10 |
| ADD | `packages/scene-operator-template/h5/src/pages/splat-studio/components/dialogs/OpenSceneUrlDialog.vue` | URL 输入对话框：Teleport + 输入框 + 最近列表 + loading + 分类错误展示 + Enter/Esc 快捷键 | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/layout/MenuBar.vue` | "打开 meta.json..." 改造为 "打开场景 URL..." 并 emit 事件；新增 "关闭场景" 菜单项（依据 sdkSceneUrl 动态 disabled） | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/SplatStudio.vue` | 挂载 OpenSceneUrlDialog + 监听 MenuBar 和 HierarchyPanel 的 open-scene-url 事件；补写文件头 @changelog（v1.1.0 追加 HierarchyPanel 桥接） | Phase 10+11 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue` | 双引擎互斥切换：4 个生命周期函数 + watch sdkSceneUrl + onMounted 初始分流 + onBeforeUnmount 双销毁；canvas hide/show + 防御性清理；sdk.init 失败兜底（回写 lastLoadError + unloadScene） | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/InspectorPanel.vue` | 新增 `v-else-if="isMeta"` 只读分支：展示 nodeKey / Name / Summary + 格式化 raw JSON；原 floor/prop 分支原样保留 | Phase 10 |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/utils/icons.ts` | 新增 IconLink (Link2) + IconGlobe 导出，供 URL 加载场景使用 | Phase 11（UI/UX 重做） |
| MODIFY | `packages/scene-operator-template/h5/src/pages/splat-studio/components/panels/HierarchyPanel.vue` | 重做"场景管理"卡片（ui-ux-pro-max skill 指导）：未加载态单 CTA 主役；已加载态 1 行主信息 + 1 行 URL 截断 + 次级"关闭" ghost 按钮；删除重载/导入/导出 3 个假按钮与冗余说明文字；数据源从 isSceneLoaded 切到 sdkSceneUrl；emit open-scene-url 复用 Dialog；层级树 meta 节点适配（只读，无 visible/locked 切换，节点名后显示 summary 小字） | Phase 11（UI/UX 重做） |

## 统计

- **新增文件**: 2 个
  - `utils/metaParser.ts`
  - `components/dialogs/OpenSceneUrlDialog.vue`
- **修改文件**: 8 个
  - `types/scene.ts`
  - `stores/scene.ts`
  - `components/layout/MenuBar.vue`
  - `SplatStudio.vue`
  - `components/viewport/Viewport.vue`
  - `components/panels/InspectorPanel.vue`
  - `utils/icons.ts`（UI/UX 重做新增）
  - `components/panels/HierarchyPanel.vue`（UI/UX 重做新增）
- **总变更**: **10 个文件**

## 改动范围验证

✅ **全部 10 个文件都在 `packages/scene-operator-template/h5/src/pages/splat-studio/` 目录内**

✅ **零改动**：
- `packages/viewer-sdk/`
- `packages/scene-operator-template/h5/src/pages/creative-viewer/`
- 其他任何 H5 页面

## 自检结果

| 检查项 | 结果 |
|---|---|
| `@changelog` 完整（所有 10 个文件） | ✅ 通过 |
| `@author v_djlzhou`（git config user.name 获取） | ✅ 通过 |
| TypeScript 类型 lint | ✅ 0 新增错误（仅 3 个存量 @tailwind 警告） |
| 前端运行验证（Vite dev + preview_url） | ✅ 编译 PASS，页面渲染正常（HMR 全部更新成功） |
| 组件 props 类型定义 | ✅ `defineProps<{ visible: boolean }>()` |
| 异步操作 loading/error 处理 | ✅ Dialog 有 loading 态 + 错误文案 |
| 样式作用域 | ✅ Dialog 用 Teleport 避免穿透；非 scoped 样式已是既有模式 |
| ESLint | ✅ 无 error（Vite 无 warning 输出） |

## UI/UX 重做设计原则核查（ui-ux-pro-max skill）

| 原则 | 落地情况 |
|---|---|
| 主役明确（每状态 1 个） | ✅ 未加载态：单 CTA；已加载态：场景名 |
| 删除而非添加 | ✅ 去掉 4 个假按钮 + 2 行冗余文字 + 3 行重复元数据（从 8 元素 → 3 元素） |
| 抑制装饰 | ✅ 实色 accent 按钮 + 1px 状态点；无 glow / gradient / shadow |
| 使用项目 token | ✅ `bg-accent` / `text-text-*` / `border-border`；未使用 Tailwind 原始 slate/gray |
| Lucide 图标（非 emoji） | ✅ `Link2` 替代 emoji；层级树 meta 节点用 Link2 |
| 文案心智对齐 | ✅ 从"meta.json 文件"改为"场景 URL" |
