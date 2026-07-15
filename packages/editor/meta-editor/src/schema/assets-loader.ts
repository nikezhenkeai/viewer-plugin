/**
 * @changelog
 * | 版本   | 变更说明                                                                  |
 * | v1.0.0 | 资产加载器：从浏览器 fetch / 用户选目录两种来源回填 FileBundle             |
 * | v1.1.0 | fetchByPath 支持 onProgress 回调（已完成数 / 总数 / 当前路径）            |
 * | v1.2.0 | fetchByPath 防 SPA fallback：Content-Type=text/html 视为未找到            |
 * | v1.3.0 | 新增 loadFromDirectoryHandle：File System Access API 按需读取 meta 引用   |
 * | v1.3.1 | 导出 isFileSystemAccessSupported / pickDirectoryHandle 工具               |
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * # 设计动机
 *
 * meta.json 中的本地路径（如 `'./chinese_garden_rad/x.splat'`）代表"项目原始素材引用"。
 * 编辑器（以及未来的 SDK）打开项目时应当按这些路径将素材加载进 FileBundle，
 * 与"用户在 UrlField 里手工上传"等价。这样：
 *
 * - 导出 zip 时素材自动随 meta.json 一起打包
 * - 编辑/预览端拿到完整资源
 *
 * # 三种加载来源
 *
 * 1. **fetchByPath**（远程 / dev server）：
 *    把相对路径拼到 `document.baseURI`（或显式 baseUrl）后 `fetch()`，
 *    成功就 register 到 FileBundle。失败原因记录在返回的 report 中。
 *
 *    > 接入 SDK 后，这个函数会被替换为 SDK 的资源加载 API
 *    > （比如 `sdk.loadAsset(path)` 或带鉴权的 CDN 拉取），其它调用方零感知。
 *
 * 2. **loadFromDirectoryHandle**（File System Access API，最优选项）：
 *    用户授权一个目录后，按 meta 中引用的相对路径**精确读取**所需文件。
 *    优势：无需把整目录文件全部塞进浏览器内存；可直接读取用户硬盘文件。
 *    限制：仅 Chromium 系（Chrome / Edge / Opera）支持，且要求 secure context（HTTPS / localhost）。
 *
 * 3. **loadFromFiles**（兼容回退：`<input webkitdirectory>`）：
 *    当 File System Access API 不可用时，让用户挑一个根目录，
 *    把目录里所有文件按"相对根的路径"批量 register。
 *    缺点：会一次性把目录所有文件加载到浏览器。
 *
 * # 报告对象
 *
 * 三种加载都返回 `LoadReport`，调用方据此弹 toast / 写日志。
 */

import * as FileBundle from './file-bundle';

/** 加载结果汇总 */
export interface LoadReport {
  /** 尝试加载的总路径数 */
  total: number;
  /** 成功登记到 FileBundle 的路径 */
  succeeded: string[];
  /** 加载失败的路径及原因 */
  failed: Array<{ path: string; reason: string }>;
}

/** 加载进度回调：每完成一个路径触发一次（无论成功/失败） */
export interface FetchProgress {
  /** 已完成数量（含失败） */
  done: number;
  /** 总数 */
  total: number;
  /** 刚刚完成的路径 */
  path: string;
  /** 是否成功 */
  ok: boolean;
}

/**
 * 按相对路径从 baseUrl（默认 document.baseURI）fetch 素材并登记到 FileBundle。
 *
 * 已经在 FileBundle 里有同名 key 的路径会被跳过（视为"已加载"），避免覆盖用户手工选的文件。
 *
 * @param paths 待加载的相对路径列表（一般来源于 collectLocalPathsInMeta）
 * @param baseUrl 解析相对路径的基准（默认 document.baseURI）
 * @param onProgress 进度回调（每完成一个文件调用一次，可用于驱动 UI 进度条）
 */
export async function fetchByPath(
  paths: string[],
  baseUrl: string = document.baseURI,
  onProgress?: (p: FetchProgress) => void,
): Promise<LoadReport> {
  const succeeded: string[] = [];
  const failed: Array<{ path: string; reason: string }> = [];
  const total = paths.length;
  let done = 0;

  const tickDone = (path: string, ok: boolean) => {
    done += 1;
    onProgress?.({ done, total, path, ok });
  };

  await Promise.all(
    paths.map(async (path) => {
      // 已登记 → 跳过（用户手工上传 优先）
      if (FileBundle.has(path)) {
        succeeded.push(path);
        tickDone(path, true);
        return;
      }
      try {
        const url = new URL(path, baseUrl).toString();
        const resp = await fetch(url);
        if (!resp.ok) {
          failed.push({ path, reason: `HTTP ${resp.status}` });
          tickDone(path, false);
          return;
        }
        // 防 SPA fallback：dev server / SPA 路由通常会把"未找到的路径"返回 index.html（200 OK，
        // text/html）。如果我们直接把这份字节当 splat/glb 塞进 FileBundle，导出 zip 后是损坏文件。
        // 通过 Content-Type 头判断：text/html 一律视为"未找到"。
        const ct = resp.headers.get('content-type') || '';
        if (/^text\/html\b/i.test(ct)) {
          failed.push({
            path,
            reason: '响应被 SPA 路由兜底为 HTML（实际文件未托管）',
          });
          tickDone(path, false);
          return;
        }
        const buf = await resp.arrayBuffer();
        FileBundle.register(path, new Uint8Array(buf));
        succeeded.push(path);
        tickDone(path, true);
      } catch (err) {
        failed.push({ path, reason: (err as Error).message || 'fetch failed' });
        tickDone(path, false);
      }
    }),
  );

  return { total, succeeded, failed };
}

/**
 * 从一组 File 对象（来自 `<input webkitdirectory>` 或 drop 目录）批量登记到 FileBundle。
 *
 * **路径策略**：
 * 浏览器在 `webkitdirectory` 模式下会把每个 File 的 `webkitRelativePath` 设置为
 * `'选中目录名/子目录/文件.ext'`。我们去掉首段（用户选的根目录名），
 * 让 FileBundle 中的 key 与 meta.json 中的相对路径对齐。
 *
 * 示例：用户选了 `chinese_garden/`，里面有 `collision/x.glb`，
 * 浏览器给的 webkitRelativePath = `'chinese_garden/collision/x.glb'` → key = `'collision/x.glb'`
 *
 * 与已有登记重名时**会覆盖**（用户主动选的目录视为权威来源）。
 *
 * @param files FileList / File[]，元素 webkitRelativePath 必须存在
 * @param expected meta.json 中扫描出的预期路径列表（仅用于报告"哪些 expected 路径在目录里没找到"）
 */
export function loadFromFiles(files: File[] | FileList, expected: string[] = []): LoadReport {
  const fileArr = Array.from(files);
  const succeeded: string[] = [];

  // 1) 找出公共前缀目录（即用户选的根目录名），用于剥离
  // 直接取第一个文件 webkitRelativePath 的首段；webkitdirectory 选目录时所有文件首段相同
  let stripPrefix = '';
  if (fileArr.length > 0) {
    const first = (fileArr[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const slash = first.indexOf('/');
    if (slash > 0) stripPrefix = first.slice(0, slash + 1);
  }

  // 2) 批量登记
  // FileBundle.register 内部会调用 normalizePath，去掉前导 './'，所以这里不必再处理
  for (const f of fileArr) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const key = rel.startsWith(stripPrefix) ? rel.slice(stripPrefix.length) : rel;
    if (!key) continue;
    FileBundle.register(key, f);
    succeeded.push(FileBundle.normalizePath(key));
  }

  // 3) expected 中没在 succeeded 里出现的视为缺失
  const succeededSet = new Set(succeeded);
  const failed: Array<{ path: string; reason: string }> = [];
  for (const exp of expected) {
    const norm = FileBundle.normalizePath(exp);
    if (!succeededSet.has(norm) && !FileBundle.has(exp)) {
      failed.push({ path: exp, reason: '所选目录中未找到对应文件' });
    }
  }

  return { total: succeeded.length, succeeded, failed };
}

// ==================== File System Access API ====================

/**
 * 浏览器是否支持 File System Access API（`showDirectoryPicker` + `FileSystemDirectoryHandle`）。
 *
 * 兼容性（截至 2025）：
 * - Chrome / Edge / Opera：支持（需 secure context：HTTPS 或 localhost）
 * - Firefox / Safari：不支持
 * - 移动端：Chrome Android 部分支持，iOS Safari 不支持
 *
 * 不支持时调用方应回落到 `<input webkitdirectory>` 方案（loadFromFiles）。
 */
export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

/** FileSystemDirectoryHandle 的最小子集（避免依赖 lib.dom 中可能未声明的类型） */
interface DirectoryHandleLike {
  kind: 'directory';
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<DirectoryHandleLike>;
}
interface FileHandleLike {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
}

/**
 * 弹出目录选择器，要求用户授权一个目录。
 *
 * 返回 null 表示用户取消（AbortError）。
 * 抛出异常表示其它错误（如不支持、SecurityError 等），调用方应捕获并降级。
 *
 * @param mode 'read' 表示只读授权；'readwrite' 表示读写（本场景只读即可）
 * @param startIn 弹窗初始位置：可传 well-known 字符串（'documents'、'desktop'、'downloads'）
 *                或一个已有的 FileSystemHandle 让浏览器尽量定位到它附近
 *                （注意：浏览器**无法**从单 `<input type=file>` 选中的文件反查目录，
 *                所以"默认到导入 .json 同目录"在通用网页里是做不到的）
 */
export async function pickDirectoryHandle(
  mode: 'read' | 'readwrite' = 'read',
  startIn?: string,
): Promise<DirectoryHandleLike | null> {
  if (!isFileSystemAccessSupported()) {
    throw new Error('当前浏览器不支持 File System Access API');
  }
  try {
    const picker = (window as unknown as {
      showDirectoryPicker: (opts?: {
        mode?: 'read' | 'readwrite';
        startIn?: string;
        id?: string;
      }) => Promise<DirectoryHandleLike>;
    }).showDirectoryPicker;
    // id：让浏览器记住"上次为同一用途选过的目录"，下次自动定位
    const handle = await picker({ mode, startIn, id: 'meta-editor-assets' });
    return handle ?? null;
  } catch (err) {
    // 用户取消选择 → AbortError，按 null 处理（不算失败）
    if ((err as DOMException)?.name === 'AbortError') return null;
    throw err;
  }
}

/**
 * 按一组相对路径从用户授权的目录句柄中**按需**读取文件并登记到 FileBundle。
 *
 * 路径解析：以 `dirHandle` 为根，逐级 `getDirectoryHandle` 进入子目录，最后 `getFileHandle`
 * 取叶子。允许的路径分隔符：`/` 或 `\`（统一转 `/` 后切分）。前导 `./` `/` 会被去除。
 *
 * 已经在 FileBundle 里有同名 key 的路径会被**跳过**（避免覆盖用户已上传的文件）。
 *
 * @param dirHandle 用户授权的根目录句柄（来自 `pickDirectoryHandle`）
 * @param paths 待加载的相对路径列表
 * @param onProgress 进度回调（每完成一个文件调用一次）
 */
export async function loadFromDirectoryHandle(
  dirHandle: DirectoryHandleLike,
  paths: string[],
  onProgress?: (p: FetchProgress) => void,
): Promise<LoadReport> {
  const succeeded: string[] = [];
  const failed: Array<{ path: string; reason: string }> = [];
  const total = paths.length;
  let done = 0;

  const tickDone = (path: string, ok: boolean) => {
    done += 1;
    onProgress?.({ done, total, path, ok });
  };

  /**
   * 解析单个路径：从根句柄开始逐级 getDirectoryHandle，最后 getFileHandle。
   * 任何一级失败（不存在 / 无权限）都视为该路径加载失败。
   */
  const resolveOne = async (rawPath: string): Promise<File | null> => {
    const norm = FileBundle.normalizePath(rawPath);
    if (!norm) return null;
    const segments = norm.split('/').filter(Boolean);
    if (segments.length === 0) return null;

    let cursor: DirectoryHandleLike = dirHandle;
    for (let i = 0; i < segments.length - 1; i++) {
      cursor = await cursor.getDirectoryHandle(segments[i]);
    }
    const fileHandle = await cursor.getFileHandle(segments[segments.length - 1]);
    return await fileHandle.getFile();
  };

  // 串行处理（File System Access API 的句柄不一定支持并发；保守串行确保稳定）
  for (const path of paths) {
    if (FileBundle.has(path)) {
      succeeded.push(path);
      tickDone(path, true);
      continue;
    }
    try {
      const file = await resolveOne(path);
      if (!file) {
        failed.push({ path, reason: '路径解析失败（空路径）' });
        tickDone(path, false);
        continue;
      }
      FileBundle.register(path, file);
      succeeded.push(FileBundle.normalizePath(path));
      tickDone(path, true);
    } catch (err) {
      const name = (err as DOMException)?.name || '';
      let reason = (err as Error).message || 'open failed';
      if (name === 'NotFoundError') reason = '所选目录中未找到该文件';
      else if (name === 'NotAllowedError') reason = '权限被拒绝';
      failed.push({ path, reason });
      tickDone(path, false);
    }
  }

  return { total, succeeded, failed };
}

