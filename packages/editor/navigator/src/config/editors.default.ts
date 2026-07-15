/**
 * @changelog
 * | 版本   | 变更说明                                                                                                          | 关联                                |
 * | v2.0.0 | 重构：URL 解析改为运行时 base 推导，移除 VITE_* 依赖，单一产物通吃所有部署环境                                    | REQ: navigator-single-build         |
 * | v1.7.0 | Splat Studio URL 升级为 3 态：本地 dev（.env.development）+ 线上 dev（.env.dev）+ 线上 prod（.env.production）   | REQ: splat-studio-extract-to-editor |
 * | v1.6.0 | Splat Studio URL 接入 VITE_SPLAT_STUDIO_URL，dev / prod 通过 .env 切换                                            | REQ: splat-studio-extract-to-editor |
 * | v1.5.0 | 新增内置 Splat Studio 入口（iframe 模式，3DGS 场景编辑器，从 h5 项目剥离独立部署）                                | REQ: splat-studio-extract-to-editor |
 * | v1.4.0 | 调整内置默认顺序为 WWW → 高斯格式转换和LOD生成 → SuperSplat                                                       | REQ: feat-navigator                 |
 * | v1.3.0 | 移除 Splat Web Converter，重命名 Mogs 入口为高斯格式转换和LOD生成                                                 | REQ: feat-navigator                 |
 * | v1.2.0 | 新增 Web Wide World 与 Mogs Web Converter 内置默认入口                                                            | REQ: feat-navigator                 |
 * | v1.1.0 | 内置配置支持 openMode，SuperSplat 默认 external                                                                   | REQ: feat-navigator                 |
 * | v1.0.0 | 初始实现：编辑器导航页内置配置列表                                                                                | REQ: feat-navigator                 |
 * /@changelog
 *
 * @author DannyCheung
 */
import type { EditorEntry } from '../types/editor-entry';
import { resolveSiblingEditorUrl } from '../utils/env-url';

const now = 1760000000000;

export const DEFAULT_IFRAME_ALLOW = 'clipboard-read; clipboard-write; fullscreen';

export const defaultEditors: EditorEntry[] = [
  // www主页
  {
    id: 'builtin-web-wide-world',
    name: 'Web Wide World',
    url: 'https://web-wide-world.space/',
    openMode: 'iframe',
    icon: '🌐',
    description: 'Web Wide World 在线工具入口。',
    sandbox: true,
    allow: DEFAULT_IFRAME_ALLOW,
    builtin: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'builtin-mogs-web-converter',
    name: '高斯格式转换和LOD生成',
    url: resolveSiblingEditorUrl('/editor/file-converter/index.html'),
    openMode: 'iframe',
    icon: '🛠️',
    description: '高斯格式转换与 LOD 生成工具入口。',
    sandbox: true,
    allow: DEFAULT_IFRAME_ALLOW,
    builtin: true,
    createdAt: now,
    updatedAt: now,
  },

  {
    id: 'builtin-supersplat-editor',
    name: 'SuperSplat Editor',
    url: 'https://playcanvas.com/supersplat/editor',
    openMode: 'external',
    icon: '✨',
    description: '面向 3DGS 场景编辑与检查的 Web 编辑器（外链模式）。',
    sandbox: true,
    allow: DEFAULT_IFRAME_ALLOW,
    builtin: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'builtin-meta-editor',
    name: '场景配置编辑器',
    url: resolveSiblingEditorUrl('/editor/meta-editor/index.html'),
    openMode: 'iframe',
    icon: '📋',
    description: 'model.meta.json 可视化编辑器：Schema 驱动表单、实时 3D 预览、ZIP 打包导出。',
    sandbox: true,
    allow: DEFAULT_IFRAME_ALLOW,
    builtin: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'editor-ad3ef6d8-e781-4b56-bd0f-5e2132c642c7',
    name: 'regoin-replace编辑器',
    url: 'https://www.qq.com/',
    openMode: 'iframe',
    icon: '🛠️',
    description: '',
    sandbox: true,
    allow: 'clipboard-read; clipboard-write; fullscreen',
    builtin: false,
    createdAt: 1779363551571,
    updatedAt: 1779363551571,
  },
  {
    id: 'builtin-splat-studio',
    name: '场景标注编辑器',
    url: resolveSiblingEditorUrl('/editor/splat-studio/index.html'),
    openMode: 'iframe',
    icon: '🎬',
    description: '3DGS 场景编辑器：场景加载、标注、配置导入导出。',
    sandbox: true,
    allow: DEFAULT_IFRAME_ALLOW,
    builtin: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'builtin-map-editor',
    name: '地图可达性分析',
    url: resolveSiblingEditorUrl('/editor/map-editor/index.html'),
    openMode: 'iframe',
    icon: '🗺️',
    description: 'GLB 地形小地图生成与碰撞栅格可达性分析工具。',
    sandbox: true,
    allow: DEFAULT_IFRAME_ALLOW,
    builtin: true,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'editor-576efa95-9689-43bb-aa94-6e5887aa787f',
    name: '场景数据编辑器',
    url: 'https://www.qq.com/',
    openMode: 'iframe',
    icon: '🛠️',
    description: '',
    sandbox: true,
    allow: 'clipboard-read; clipboard-write; fullscreen',
    builtin: false,
    createdAt: 1779363621999,
    updatedAt: 1779363705536,
  },
  {
    id: 'builtin-character-editor',
    name: '角色编辑器',
    url: resolveSiblingEditorUrl('/editor/character-editor/index.html'),
    openMode: 'iframe',
    icon: '🧑',
    description: '角色模型预览、动画合并与参数编辑工具。',
    sandbox: true,
    allow: DEFAULT_IFRAME_ALLOW,
    builtin: true,
    createdAt: now,
    updatedAt: now,
  },
];
