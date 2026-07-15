<!--
@changelog
| 版本   | 变更说明                                                  | 关联                                          |
| v0.2.0 | 增补：阶段1 形变验证 UI 计划（面部表情 + 口型）          | REQ: feat-character-editor TECH: plan §阶段1 |
| v0.1.0 | 初始蓝图：阶段1 UI Shell 开发文档                         | REQ: feat-character-editor TECH: plan §阶段1 |
/@changelog

@author DannyCheung
-->

# 阶段 1：界面布局设计（UI Shell）

> 本阶段产出**纯前端骨架**，不接真实 GLTF/Three.js 逻辑，使用 mock 数据演示完整视觉与交互流。  
> 目标：让任何人 `npm run dev:character` 就能看到完整三栏工作台，并体验所有交互骨架（点击/选中/打开弹窗）。

---

## 1. 目标

- 搭建独立的 npm workspace 子包 `@viewer-plugin/editor-character`，工具链 100% 对齐 `packages/editor/navigator`
- 完整还原设计稿的「专业工具风深色工作台」三栏布局 + 顶栏 + 底栏
- 用 `mock-fixtures` 注入假数据，使所有组件能在零依赖（无真实文件）情况下渲染并可交互
- 定义贯穿后续 3 个阶段的 **数据契约**（`types/anim-meta.ts`、`types/project.ts`）与 **Pinia store** 接口
- 新增“形变验证 UI 壳层”：在参数面板支持 **表情预设**、**口型（viseme）预设**、**blendshape 通道滑杆** 的可视化调试
- 通过 ESLint `--max-warnings=0` 与 `vue-tsc --noEmit` 自检

## 2. 交付清单

### 2.1 工程骨架（复刻 navigator）

| 文件 | 说明 |
| --- | --- |
| `package.json` | 包名 `@viewer-plugin/editor-character`，scripts: `dev/build/preview/lint/lint:fix/test`，依赖：vue ^3.4 / pinia ^2.3 / vue-router ^4.4 / tailwindcss 3.4.17 / tailwind-merge ^2.5.5 / tailwindcss-animate ^1.0.7 / lucide-vue-next ^0.468 / postcss 8.5 / autoprefixer ^10.4.20 / vite ^5.4 / typescript ^5 / vue-tsc / vitest ^1.6 / jsdom |
| `vite.config.ts` | base `./` / target `es2022` / sourcemap / host `0.0.0.0` / allowedHosts `true`；带 `@changelog` 头部 |
| `tsconfig.json` & `tsconfig.node.json` | 严格模式；`verbatimModuleSyntax: false`、`noUnusedLocals: false`、`noUnusedParameters: false` |
| `tailwind.config.cjs` | 启用 `tailwindcss-animate`，content 覆盖 `src/**/*.{vue,ts}` |
| `postcss.config.cjs` | tailwindcss + autoprefixer |
| `vitest.config.ts` | jsdom 环境，覆盖 `src/**`、`tests/**` |
| `index.html` | 挂载 `#app`，预置 Inter 字体 link |
| 根 `package.json` | 增补 `dev:character` / `build:character` 脚本（不动 workspaces 配置） |

### 2.2 数据契约（types/）

```ts
// types/anim-meta.ts
export type Gait = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'other';

export interface AnimMeta {
  name: string;
  authoredSpeedMps: number;
  minScale: number;
  maxScale: number;
  defaultScale: number;
  gait: Gait;
  loop: boolean;
}

export type ExpressionPreset = 'neutral' | 'smile' | 'angry' | 'surprised';
export type VisemePreset = 'sil' | 'aa' | 'ee' | 'oo' | 'fv' | 'mbp';

export interface MorphChannelWeight {
  channel: string;
  weight: number; // 0~1
}

export interface MorphValidationState {
  expressionPreset: ExpressionPreset;
  visemePreset: VisemePreset;
  channels: MorphChannelWeight[];
}
```

```ts
// types/project.ts
export interface ImportedFile {
  id: string;
  name: string;
  size: number;
  isTarget: boolean;
  dracoCompressed: boolean;
  meshVertexCount: number;
  jointCount: number;
  animationCount: number;
  arrayBuffer?: ArrayBuffer;
}

export interface ClipEntry {
  id: string;
  fileId: string;
  originalName: string;
  currentName: string;
  duration: number;
  frameCount: number;
  meta: AnimMeta;
  computedMeta: AnimMeta;
  morphValidation: MorphValidationState;
}
```

### 2.3 Pinia Stores

| Store | State | 关键 Actions |
| --- | --- | --- |
| `stores/project.ts` | `files` `activeFileId` `targetFileId` `dracoPreset` | `addFile(file)` `removeFile(id)` `setTarget(id)` `setActive(id)` `setDracoPreset(p)` |
| `stores/clips.ts` | `clips` `selectedClipId` | `selectClip(id)` `renameClip(id, name)` `mergeClips(targetFileId, clipIds)` `updateMeta(id, patch)` `resetMeta(id)` |
| `stores/clips.ts`（形变） | `clip.morphValidation` | `setExpressionPreset(id,preset)` `setVisemePreset(id,preset)` `updateMorphWeight(id,channel,weight)` `resetMorphValidation(id)` |

> 阶段 1 所有 mutation 都接通 mock 数据，但保留真实签名，阶段 2 起切换数据源时**零改动调用方**。

### 2.4 组件清单（views + components）

| 文件 | 路径 | 阶段 1 状态 |
| --- | --- | --- |
| `App.vue` | 根布局：顶栏 + RouterView + 底栏 | 完整 |
| `router/index.ts` | `/`（WorkbenchView） `/export`（ExportPreviewView） | 完整 |
| `views/WorkbenchView.vue` | 组装三栏 | 完整 |
| `views/ExportPreviewView.vue` | 导出预览占位 | 占位文案 + 返回按钮 |
| `components/TopBar.vue` | Logo + 项目名 + 导入/目标选择/Draco档位/导出按钮 | 完整 |
| `components/StatusBar.vue` | FPS / 顶点 / 动画数 / 最近日志 | mock 数据 |
| `components/ImportDropZone.vue` | 拖拽虚线框 + 文件选择按钮 | 仅 UI，点击不真实导入 |
| `components/FileTabs.vue` | 文件 tab + 「设为目标模型」星标 | mock files |
| `components/AnimationList.vue` | 表格：原名/时长/帧数/loop + 选中态 + 合并勾选 | mock clips |
| `components/PreviewCanvas.vue` | three Canvas 占位 + 悬浮播放控制条 | 占位（深灰渐变 + grid 背景图） |
| `components/ParamPanel.vue` | 动画参数 + 形变验证区（表情预设/口型预设/通道滑杆） | mock 数据，可编辑不持久 |
| `services/logger.ts` | dev/prod 分级 console 包装 | 完整 |
| `services/mock-fixtures.ts` | 2 个 mock 文件 + 6 个 mock clips + morph mock | 完整 |
| `styles/globals.css` | Tailwind base/components/utilities + CSS 变量（颜色/字号） | 完整 |

## 3. 关键设计 / 设计 Token

### 3.1 设计 Token（CSS 变量）

```css
:root {
  --bg-deep: #0F172A;
  --bg-panel: #1E293B;
  --bg-elevated: #334155;
  --primary: #2563EB;
  --primary-hover: #3B82F6;
  --primary-soft: #60A5FA;
  --text-primary: #F8FAFC;
  --text-secondary: #CBD5E1;
  --text-muted: #94A3B8;
  --success: #22C55E;
  --danger: #EF4444;
  --warning: #F59E0B;
  --info: #06B6D4;
  --glass-bg: rgba(15, 23, 42, 0.6);
  --glass-border: rgba(51, 65, 85, 0.5);
}
```

### 3.2 排版

- 字体：`Inter, system-ui, sans-serif`
- 字号：标题 20px/600、副标 14px/500、正文 13px/400、表格行高 32px
- 等宽：状态栏用 `ui-monospace, SFMono-Regular, Menlo, monospace`

### 3.3 布局尺寸

| 区块 | 尺寸 |
| --- | --- |
| 顶栏 TopBar | 高 48px，底部 1px `var(--bg-elevated)` 分隔 |
| 左栏 | 宽 280px，上下各占 50%（文件 tab / 动画列表） |
| 中央预览 | flex-1（最小 480px） |
| 右栏 ParamPanel | 宽 320px |
| 底栏 StatusBar | 高 28px，等宽字体 |

### 3.4 关键微动效

- **拖入文件**：`ImportDropZone` 虚线框 2s 脉冲（`animate-pulse` + 主色发光）
- **切换 clip**：`PreviewCanvas` 200ms `fade` 过渡
- **导出/压缩进度**：流光条（`bg-gradient-to-r` + `animate-shimmer`）
- **hover/active**：所有 button → hover 提亮 + active `shadow-inner`

### 3.5 玻璃质感规范

`bg-slate-900/60 backdrop-blur-md border border-slate-700/50 rounded-lg` —— 应用于悬浮播放控制条、Dialog、Toast。

## 4. Mock 数据契约

`services/mock-fixtures.ts` 暴露 `getMockProject(): { files, clips }`。

除动画基础字段外，`clips[*].morphValidation` 在阶段 1 提供默认值：

```ts
morphValidation: {
  expressionPreset: 'neutral',
  visemePreset: 'sil',
  channels: [
    { channel: 'browInnerUp', weight: 0 },
    { channel: 'eyeBlinkLeft', weight: 0 },
    { channel: 'eyeBlinkRight', weight: 0 },
    { channel: 'mouthSmile', weight: 0 },
    { channel: 'jawOpen', weight: 0 },
    { channel: 'mouthFunnel', weight: 0 },
  ],
}
```

## 5. 使用方式

```bash
# 从仓库根目录
npm install
npm run dev:character
npm run lint -w packages/editor/character-editor
```

## 6. 验收清单

- [ ] `npm run dev:character` 启动 0 错误，浏览器看到完整三栏 + 顶栏 + 底栏
- [ ] 切换文件 Tab → 动画列表内容变化
- [ ] 点击动画行 → 右侧 ParamPanel 显示该 clip 的 mock 参数
- [ ] 修改 ParamPanel 输入 → `clipsStore.updateMeta` 被调用
- [ ] 在 ParamPanel 选择“表情预设”后，通道滑杆值联动变化
- [ ] 在 ParamPanel 选择“口型预设（viseme）”后，口型相关通道权重变化
- [ ] 手动拖动 blendshape 滑杆（0~1）后，数值即时更新
- [ ] 点击“重置形变验证”后，表情与口型恢复默认态
- [ ] 点击 TopBar「导出」→ 路由跳转到 `/export` 占位页
- [ ] `npm run lint -w packages/editor/character-editor` 零警告
- [ ] `npx vue-tsc --noEmit -p packages/editor/character-editor` 零错误

## 7. 已知限制

- 所有交互无副作用（仅内存中 mock 变更），刷新即丢失
- `PreviewCanvas` 是静态占位，无 three.js Canvas
- 形变验证区仅验证 UI / 状态流，不驱动真实网格 morph target
- `ImportDropZone` 不真实解析 GLTF；点击「导入」按钮仅吐 logger
- `ExportPreviewView` 仅占位

## 8. 下阶段衔接点

阶段 2 将基于以下接口扩展，**不应修改阶段 1 已定义的类型与 store 签名**：

- `services/mock-fixtures.ts` 退化为「仅测试用」，运行时数据由 `services/gltf-io.ts` 注入
- `ImportDropZone` 的 `onFiles(files: File[])` 回调改为调用 `gltfIO.readMany(files)` → `projectStore.addFile()`
- `PreviewCanvas` 内部接管 `services/three-preview.ts` 实例，并响应 `clipsStore.selectedClipId` 变化
- `ImportedFile.arrayBuffer` 在阶段 2 起填充（保留同源 ArrayBuffer 给 three + gltf-transform 复用）
- `morphValidation.channels[*].channel` 与实际 glTF `mesh.primitives[].targets` 名称映射（阶段 2 建立）

---

**完成日期占位**：________ **Owner**：DannyCheung
