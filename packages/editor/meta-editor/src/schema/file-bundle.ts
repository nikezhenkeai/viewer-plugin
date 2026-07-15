/**
 * @changelog
 * | 版本   | 变更说明                                                                |
 * | v1.0.0 | 本地文件管理器：path -> File/Uint8Array 映射，导出/导入时打包/解包       |
 * | v1.1.0 | 引入 normalizePath：去前导 './'，统一不同来源的 key                     |
 * | v1.2.0 | 暴露 fingerprint：所有 key 排序拼成的字符串，供 PreviewPanel watch 监听 |
 * | v1.3.0 | 引入 assetsBaseUrl：远程导入场景下记录 .json 所在目录，PreviewPanel 用它把相对路径解析为可被 SDK 流式加载的 absolute URL（修复 .rad/.radc 因 blob URL 缺失扩展名导致 PagedSplats throw "Unable to determine file type"）|
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * # 设计要点
 *
 * 编辑器会话中"用户上传的本地文件"维护在一个 reactive Map 里，key 是 zip 内的相对路径
 * （形如 `'collision/chinese.glb'`、`'single-scene/abc.splat'`），值是文件本体。
 *
 * meta.json 里对应字段的值就是这个 key（路径字符串），导出时把这些文件按相同相对路径
 * 写入 zip，导入 zip 时反向回填到 Map 即可。
 *
 * # 关键：路径规范化
 *
 * meta.json 中可能出现 `'./xxx/y.splat'` / `'xxx/y.splat'` / `'/xxx/y.splat'` 等不同写法。
 * 为避免"明明指同一个文件却查不到"，所有 register/get/has 的 path 都先经 `normalizePath`：
 * - 去前导 `./`
 * - 去前导 `/`
 * - 反斜杠转正斜杠
 *
 * 这样不论用户在 JSON 里怎么写，FileBundle 都用统一的 key 索引。
 *
 * # 核心 API
 *
 * - `register(path, file)` 把文件登记到指定路径（覆盖式）
 * - `unregister(path)` 移除某条记录
 * - `get(path)` 取出某路径对应的文件
 * - `has(path)` 是否存在
 * - `entries()` 全部条目（用于导出时遍历）
 * - `clear()` 清空（新建/导入新数据时调用）
 * - `isLocalPath(value)` 判断字符串值是否为"本地文件路径形态"（非 http/https 开头且非空）
 * - `normalizePath(path)` 规范化路径（外部也可调用，便于对齐查找）
 *
 * # 命名约束
 *
 * - 路径以正斜杠分隔（`'a/b/c.ext'`），不带前导斜杠
 * - 路径中允许中文 / 空格 / 下划线，但建议规范化（uniqueFileName 可处理）
 * - `meta.json` 这个名字保留给主配置，请勿用作 register key
 */

import { reactive } from 'vue';

/** Bundle 中存放的内容：浏览器选的 File 或 zip 解压后的字节数组 */
export type BundleEntry = File | Uint8Array;

/** 全局单例（reactive，UI 可直接读取大小/列表） */
const store = reactive<Record<string, BundleEntry>>({});

/**
 * 规范化路径：统一不同写法（'./x'、'/x'、'x\\y' → 'x'、'x'、'x/y'）。
 * 任何外部传入的 path 都应该先经过此函数再访问 store。
 */
export function normalizePath(path: string): string {
  if (!path) return '';
  let p = path.replace(/\\/g, '/');
  // 去前导 './' / '/'（多次循环以处理 './../' 之类的退化情况，但本场景不允许越界）
  while (p.startsWith('./')) p = p.slice(2);
  while (p.startsWith('/')) p = p.slice(1);
  return p;
}

/** 注册一份文件到指定相对路径（覆盖式） */
export function register(path: string, file: BundleEntry): void {
  const k = normalizePath(path);
  if (!k) return;
  store[k] = file;
}

/** 取消某条记录 */
export function unregister(path: string): boolean {
  const k = normalizePath(path);
  if (!k || !(k in store)) return false;
  delete store[k];
  return true;
}

/** 是否登记了该路径 */
export function has(path: string): boolean {
  const k = normalizePath(path);
  return !!k && k in store;
}

/** 取出文件 */
export function get(path: string): BundleEntry | undefined {
  const k = normalizePath(path);
  return k ? store[k] : undefined;
}

/** 全部条目，便于导出时遍历 */
export function entries(): [string, BundleEntry][] {
  return Object.entries(store);
}

/** 清空所有登记（新建/导入纯 .json 时使用） */
export function clear(): void {
  for (const k of Object.keys(store)) delete store[k];
}

/** 当前登记数量 */
export function size(): number {
  return Object.keys(store).length;
}

/**
 * 当前 FileBundle 的"指纹"——所有 key 排序后拼成字符串。
 *
 * 用于 watch 依赖：调用方把这个值放进 watch 表达式里，FileBundle 增删改时
 * 该字符串会变（且字符串相等比较稳定，不会因引用变化误判）。
 *
 * 因为读取了 reactive `store` 的 keys，Vue 响应系统会建立依赖：
 * register/unregister/clear 都会触发依赖于本函数的 watch / computed 重算。
 */
export function fingerprint(): string {
  return Object.keys(store).sort().join('|');
}

// ==================== 资产 baseUrl（远程导入场景） ====================

/**
 * 远程导入时记录的"素材根目录 URL"。
 *
 * 应用场景：
 * - 用户从远程 URL `https://cdn.example.com/proj/rad.json` 导入了一份配置
 * - meta 里某些字段写着相对路径（如 `./scene.rad`）
 * - 编辑器已通过 fetchByPath 把这些素材**注册到 FileBundle**（key=相对路径，value=Uint8Array）
 *
 * 但**有些 SDK 加载器（如 spark 的 PagedSplats，处理 .rad 流式 LOD）拒绝接受 blob URL**——
 * 它需要从 `rootUrl` 按约定路径请求分块文件（`rootUrl/page0.rad` 等）。给它 blob URL
 * 会丢扩展名，触发 "Unable to determine file type" throw。
 *
 * 所以 PreviewPanel 在转换字段值时，对**特定格式（rad/radc）**会优先用 `assetsBaseUrl + 相对路径`
 * 拼成的 absolute URL（比 blob URL 更"流式友好"）；FileBundle 只用作"已加载素材的备份"
 * 与"导出 zip 的来源"，不强行喂给 SDK。
 *
 * 缺省 null：本地导入 / 新建场景下不需要这个值，回落到 `document.baseURI`。
 */
let _assetsBaseUrl: string | null = null;

/** 设置素材根目录 URL（应用场景：远程导入完成后由 importFromRemoteUrl 调用） */
export function setAssetsBaseUrl(url: string | null): void {
  if (!url) {
    _assetsBaseUrl = null;
    return;
  }
  // 规范化：确保以 / 结尾，便于 `new URL(rel, base)` 正确拼接
  _assetsBaseUrl = url.endsWith('/') ? url : url + '/';
}

/** 获取当前素材 base URL；返回 null 表示未设置（应用方应回落到 document.baseURI） */
export function getAssetsBaseUrl(): string | null {
  return _assetsBaseUrl;
}

/**
 * 判断字符串值是否为"本地文件路径形态"。
 *
 * 规则：
 * - 空字符串 / null / undefined → false
 * - 以 `http://` / `https://` / `data:` / `blob:` 开头 → false（远程或内嵌资源）
 * - 其它 → true（视为相对路径，需要打包入 zip）
 */
export function isLocalPath(value: unknown): boolean {
  if (typeof value !== 'string' || !value) return false;
  return !/^(https?:|data:|blob:)/i.test(value);
}

/**
 * 计算文件大小友好显示（KB / MB / GB）
 */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/**
 * 规范化文件名：去除路径前缀、特殊字符替换为下划线。
 *
 * 例：`"my photos/a b.png"` → `"a_b.png"`
 */
export function safeFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || rawName;
  return base.replace(/[^\w.\-\u4e00-\u9fa5]+/g, '_');
}

/**
 * 在指定目录下生成一个不冲突的文件名。
 *
 * 若 `dir/name` 已被登记，则尝试 `dir/name(1)`、`dir/name(2)` ... 直到找到空闲位置。
 */
export function uniquePath(dir: string, name: string): string {
  const safe = safeFileName(name);
  const cleanDir = dir.replace(/\/+$/, '');
  const tryPath = (n: string) => (cleanDir ? `${cleanDir}/${n}` : n);

  if (!has(tryPath(safe))) return tryPath(safe);

  // 拆 ext 加序号
  const dot = safe.lastIndexOf('.');
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  const ext = dot > 0 ? safe.slice(dot) : '';
  for (let i = 1; i < 1000; i++) {
    const candidate = tryPath(`${stem}(${i})${ext}`);
    if (!has(candidate)) return candidate;
  }
  // 极端情况兜底：附时间戳
  return tryPath(`${stem}_${Date.now()}${ext}`);
}
