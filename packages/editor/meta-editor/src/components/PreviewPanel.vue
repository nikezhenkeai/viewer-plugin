<!--
  @changelog
  | 版本   | 变更说明                                                                          |
  | v0.1.0 | 预览占位：黑底网格 + 视角按钮 + 占位字样                                          |
  | v0.2.0 | 美化：浮动卡片视角按钮、精致 gizmo、status hud、放射网格背景、loading 占位卡片    |
  | v1.0.0 | 接通 ViewerSDK 创造模式：实时渲染高斯泼溅场景，meta 变更自动重建                  |
  | v1.0.1 | 路径解析强化：FileBundle 命中走 blob URL；未命中按 document.baseURI 解析为 absolute URL，避免 SDK 用 blob 作 baseUrl 产生非法拼接 |
  | v1.0.2 | absolute URL fallback 前做 HEAD 探测：响应是 HTML（SPA fallback）则视为不可用，避免 SDK 把 HTML 当 splat 解析导致崩溃 |
  | v1.0.3 | blob URL 附加 #originalFileName.ext 作为后缀提示：解决 SDK 用 url.endsWith 识别 splat 格式时 blob URL 无后缀导致的 "Unknown splat file type" 报错 |
  | v1.0.4 | watch 改为"渲染相关子树快照对比"：避免 materializeDefaults 写入无关默认字段时触发 SDK 重建（典型表现：点击 gaussianSplatting widget 偶发重新加载场景） |
  | v1.0.5 | watch 纳入 FileBundle.fingerprint：用户授权目录加载素材后即使 meta 字段值未变也能触发重建（修复"导入 .json 授权后场景不自动渲染，需点 widget 才出"） |
  | v1.0.6 | 渲染前 applyRenderDefaults：在 SDK config 副本上补必选字段默认值，确保 meta 不被污染（属性面板"显示即数据"契约下场景仍可渲染） |
  | v1.0.7 | 移除占位的视角切换卡片（TOP/FRONT/SIDE/PERSP）：SDK 没有相机切换 API，按了等于没按，避免误导用户 |
  | v1.0.8 | rad/radc 格式特殊处理：spark 的 PagedSplats 流式 LOD 需要真实 URL（按约定请求分块文件），不接受 blob URL；改为优先用 FileBundle.getAssetsBaseUrl()（远程导入设置）拼 absolute URL，兜底 document.baseURI |
  | v1.0.9 | 本地导入 + rad/radc 场景的明确错误提示：FileBundle 有字节但没有 HTTP base URL 时（webkitdir/FS Access API 来源），抛带详细原因的错误，让用户知道为什么没渲染并给出可行解决方案；overlayDesc 支持 \\n 转 <br/> |
  /@changelog

  @author v_weiqinlin

  # 设计

  接收 props.value（整个 meta 对象），自动按以下流程渲染：

  1. **判定可渲染**：meta.gaussianSplatting 存在，且至少有一个非空的
     `singleSceneConfigPath` 或 `regionReplaceConfigPath`（这是渲染高斯泼溅场景的入口）
  2. **本地文件 → blob URL**：扫描 meta 中所有支持本地的字段（singleScene / regionReplace /
     collision.url），如果 FileBundle 里有对应文件，用 URL.createObjectURL 转成 blob URL
     替换原路径。SDK 的 ConfigManager.resolveUrl 看到 blob: 前缀会直接返回，不再走 baseUrl 拼接
  3. **ProjectConfig → meta.json blob URL**：把处理后的 config 整体序列化成 blob URL，
     作为 sceneUrl 传给 SDK init。SDK fetch 这个 blob URL 拿到 config，里面所有路径都是绝对的
  4. **创造模式启动**：mode='creative'，跳过角色/NPC/弹簧臂；只关心 GS / collision / 光照
  5. **防抖重建**：meta 变更后 debounce 400ms，dispose 旧 SDK 实例 + 用新 config 重新 init

  # 不做什么

  - 不做"局部热更新"——SDK 没有暴露热更新 API，只能整体销毁重建
  - 不做"修改高频字段"特殊优化——所有字段一视同仁，由 debounce 兜底
-->
<template>
  <div class="preview-panel">
    <!-- 渲染状态指示卡片（左上） -->
    <div class="hud-card hud-top-left">
      <div class="hud-row">
        <div class="hud-dot" :class="statusDotClass"></div>
        <span class="hud-label">{{ statusLabel }}</span>
      </div>
      <div class="hud-row">
        <span class="hud-key">引擎:</span>
        <span class="hud-val me-mono">ViewerSDK</span>
      </div>
      <div class="hud-row">
        <span class="hud-key">后端:</span>
        <span class="hud-val me-mono">{{ backendLabel }}</span>
      </div>
    </div>

    <!-- 真实渲染容器：SDK 在此挂载 canvas -->
    <div ref="containerRef" class="sdk-container"></div>

    <!-- 空态/错误态遮罩（与 SDK 容器叠层，仅在未渲染或出错时显示） -->
    <div v-if="overlayState !== null" class="overlay">
      <div class="grid-bg"></div>
      <div class="grid-floor"></div>
      <div class="placeholder-content">
        <div class="placeholder-icon-wrap" :class="{ error: overlayState === 'error' }">
          <component :is="overlayIcon" :size="32" :stroke-width="1.5" />
        </div>
        <div class="placeholder-title">{{ overlayTitle }}</div>
        <div class="placeholder-desc" v-html="overlayDesc"></div>
        <div v-if="overlayState === 'loading'" class="placeholder-tag">
          <Loader :size="11" class="rotate" />
          <span>{{ statusLabel }}</span>
        </div>
      </div>
    </div>

    <!-- 底部状态栏 -->
    <div class="bottom-bar">
      <div class="bottom-left">
        <span class="hint-item">
          <kbd>WASD</kbd>移动
        </span>
        <span class="hint-item">
          <kbd>QE</kbd>升降
        </span>
        <span class="hint-item">
          <kbd>左键</kbd>旋转
        </span>
        <span class="hint-item">
          <kbd>滚轮</kbd>缩放
        </span>
      </div>
      <div class="bottom-right me-mono">
        <span class="coord">
          <span class="coord-label">渲染:</span>
          <span class="coord-val">{{ renderModeLabel }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, shallowRef } from 'vue';
import { Sparkles, Loader, AlertTriangle, MousePointer2 } from 'lucide-vue-next';
import { ViewerSDK, lightModule } from '@tencent/viewer-sdk';
import * as FileBundle from '../schema/file-bundle';

const props = defineProps<{
  /** 整个 meta 对象（reactive） */
  value: any;
}>();

const containerRef = ref<HTMLDivElement | null>(null);

// ==================== 渲染状态 ====================

type RenderStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unconfigured';
const status = ref<RenderStatus>('unconfigured');
const errorMessage = ref<string>('');

const statusLabel = computed(() => {
  switch (status.value) {
    case 'unconfigured':
      return '尚未配置高斯泼溅场景';
    case 'loading':
      return '加载场景中...';
    case 'ready':
      return '实时预览';
    case 'error':
      return '渲染异常';
    default:
      return '空闲';
  }
});

const statusDotClass = computed(() => {
  switch (status.value) {
    case 'ready':
      return 'ok pulse';
    case 'loading':
      return 'loading pulse';
    case 'error':
      return 'err';
    default:
      return 'idle';
  }
});

const backendLabel = computed(
  () => props.value?.gaussianSplatting?.gaussianComponentType || '-',
);

const renderModeLabel = computed(() => {
  const gs = props.value?.gaussianSplatting;
  if (!gs) return '未配置';
  if (gs.singleSceneConfigPath) return '单场景 (singleScene)';
  if (gs.regionReplaceConfigPath) return '区域替换 (regionReplace)';
  return '未配置 GS 路径';
});

/** 遮罩状态：null 表示不显示遮罩；其它值显示对应内容 */
type OverlayState = null | 'unconfigured' | 'loading' | 'error';
const overlayState = computed<OverlayState>(() => {
  if (status.value === 'unconfigured') return 'unconfigured';
  if (status.value === 'error') return 'error';
  if (status.value === 'loading') return 'loading';
  return null;
});

const overlayIcon = computed(() => {
  if (overlayState.value === 'error') return AlertTriangle;
  if (overlayState.value === 'unconfigured') return MousePointer2;
  return Sparkles;
});

const overlayTitle = computed(() => {
  switch (overlayState.value) {
    case 'unconfigured':
      return '高斯泼溅 3D 预览';
    case 'loading':
      return '正在加载场景';
    case 'error':
      return '渲染失败';
    default:
      return '';
  }
});

const overlayDesc = computed(() => {
  switch (overlayState.value) {
    case 'unconfigured':
      return [
        '请在 gaussianSplatting 中配置:',
        '<b>singleSceneConfigPath</b> 单场景路径，或',
        '<b>regionReplaceConfigPath</b> 区域替换 JSON',
      ].join('<br/>');
    case 'loading':
      return '首次加载需要解析高斯泼溅配置和拉取场景资源...';
    case 'error': {
      // 错误消息可能含 \n（如本地 .rad 不支持的提示），需要转 <br/> 让 v-html 正确换行；
      // 同时简单转义 < > 防止用户的错误消息含 HTML 注入风险（Error.message 通常不含 HTML，
      // 但保险起见——这里只为 PreviewPanel 自己的 throw 消息服务）
      const raw = errorMessage.value || '请查看控制台日志获取详情';
      return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>');
    }
    default:
      return '';
  }
});

// ==================== SDK 生命周期 ====================

/**
 * SDK 实例与持有的资源。
 *
 * 用 shallowRef 而非 ref：SDK 实例自身有大量内部状态/Three.js 引用，深响应化既无意义
 * 又有性能风险（Vue 会递归代理所有属性）。我们只关心引用替换，不关心内部字段变更。
 */
const sdkRef = shallowRef<ViewerSDK | null>(null);
/** 当前活动的 blob URL 列表（meta.json + 各资源 blob），重建时统一 revoke */
let activeBlobUrls: string[] = [];

/**
 * 判定 meta 是否"足够渲染高斯泼溅场景"。
 *
 * 条件：gaussianSplatting 存在，且至少有 singleSceneConfigPath 或 regionReplaceConfigPath
 * 任一非空字符串。
 */
function canRender(meta: any): boolean {
  const gs = meta?.gaussianSplatting;
  if (!gs || typeof gs !== 'object') return false;
  const single = typeof gs.singleSceneConfigPath === 'string' && gs.singleSceneConfigPath.trim();
  const region =
    typeof gs.regionReplaceConfigPath === 'string' && gs.regionReplaceConfigPath.trim();
  return Boolean(single || region);
}

/**
 * 把 meta 中支持本地的字段从相对路径替换成 blob URL（FileBundle 里有对应文件时）。
 *
 * **关键**：SDK 的 ConfigManager.resolveUrl 看到 blob:/http(s):/data: 前缀会直接返回，
 * 不会再做 baseUrl 拼接。所以只要我们提前把所有本地路径转成 blob URL，SDK 就能直接 fetch。
 *
 * 远程 URL（http(s)://）保持原样不动。
 *
 * @returns 处理后的 config 副本 + 新创建的 blob URL 列表（用于 revoke）
 */
/**
 * 在 SDK config 副本上补"渲染必选"字段的默认值。
 *
 * 仅作用于传给 SDK 的 deep-clone 副本，**不修改 meta**，因此不会污染用户的原始配置；
 * 用户在属性面板里看到的还是原汁原味的 meta，导出也是 meta。
 *
 * 必选清单来源：scripts 目录下的"必选字段分析报告"；以下字段在 SDK creative 模式下必须存在：
 * - `name` / `rendererScale` / `debugger` / `meterScale`：ConfigManager 直接读
 * - `gaussianSplatting.gaussianComponentType`：策略选择
 * - `gaussianSplatting.transform.{position,rotation,scale}`：Three.js 矩阵直接 join
 * - `initial.player.position.{x,y,z}` / `initial.player.rotation.{x,y,z}`：SceneManager 直接读
 *
 * 互斥字段（singleSceneConfigPath / regionReplaceConfigPath）不补——这是用户必须显式配置的；
 * 缺失时 canRender 会先短路返回，根本不会进到这里。
 */
function applyRenderDefaults(config: any): void {
  if (!config || typeof config !== 'object') return;

  if (typeof config.name !== 'string') config.name = '未命名';
  if (typeof config.rendererScale !== 'number') config.rendererScale = 1;
  if (typeof config.debugger !== 'boolean') config.debugger = false;
  if (typeof config.meterScale !== 'number') config.meterScale = 1;

  // gaussianSplatting 子树
  const gs = config.gaussianSplatting;
  if (gs && typeof gs === 'object') {
    if (typeof gs.gaussianComponentType !== 'string' || !gs.gaussianComponentType) {
      gs.gaussianComponentType = 'spark';
    }
    if (!gs.transform || typeof gs.transform !== 'object') gs.transform = {};
    if (!Array.isArray(gs.transform.position)) gs.transform.position = [0, 0, 0];
    if (!Array.isArray(gs.transform.rotation)) gs.transform.rotation = [0, 0, 0];
    if (!Array.isArray(gs.transform.scale)) gs.transform.scale = [1, 1, 1];
    // SDK 还会读 renderOrder/sphericalHarmonicsDegree/showLoadingUI（虽然类型必选但有兜底）
    if (typeof gs.renderOrder !== 'number') gs.renderOrder = 0;
    if (typeof gs.sphericalHarmonicsDegree !== 'number') gs.sphericalHarmonicsDegree = 2;
    if (typeof gs.showLoadingUI !== 'boolean') gs.showLoadingUI = true;
  }

  // initial.player.position/rotation：SDK 在 creative 模式下也会直接读 .x .y .z，缺失会 throw
  if (!config.initial || typeof config.initial !== 'object') config.initial = {};
  const initial = config.initial;
  if (!initial.player || typeof initial.player !== 'object') initial.player = {};
  const player = initial.player;
  if (!player.position || typeof player.position !== 'object' || Array.isArray(player.position)) {
    player.position = { x: 0, y: 0, z: 0 };
  } else {
    if (typeof player.position.x !== 'number') player.position.x = 0;
    if (typeof player.position.y !== 'number') player.position.y = 0;
    if (typeof player.position.z !== 'number') player.position.z = 0;
  }
  if (!player.rotation || typeof player.rotation !== 'object' || Array.isArray(player.rotation)) {
    player.rotation = { x: 0, y: 0, z: 0 };
  } else {
    if (typeof player.rotation.x !== 'number') player.rotation.x = 0;
    if (typeof player.rotation.y !== 'number') player.rotation.y = 0;
    if (typeof player.rotation.z !== 'number') player.rotation.z = 0;
  }
}

/**
 * 提取路径的扩展名（含 .），如 'single-scene/scene.splat' → '.splat'。
 * 取不到（如纯目录名）返回空字符串。
 */
function extractExtension(path: string): string {
  const last = path.split(/[\\/]/).pop() || '';
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.slice(dot) : '';
}

/**
 * 该格式是否需要"真实 URL"（不能用 blob URL）。
 *
 * spark 的 PagedSplats（处理 .rad/.radc 流式 LOD）通过 `rootUrl` 按约定请求分块文件
 * （如 `rootUrl/page0.rad`、`rootUrl/page1.rad`），blob URL 没有"目录语义"也没有可拼接的
 * 路径段，导致：
 * - rootUrl 末尾没扩展名 → 内部 getFileExtension 返回空 → throw "Unable to determine file type"
 * - 即使绕过格式识别，分块请求也会构造出非法 URL（blob:http://.../uuid/page0.rad）
 *
 * 所以这类格式必须用真实的 absolute URL（http(s)://...），由 dev server / CDN 提供分块。
 *
 * 当前判定列表：rad / radc。其它格式（splat/ply/ksplat/spz）单文件加载，blob URL 仍可用。
 */
function isStreamingLodFormat(path: string): boolean {
  const ext = extractExtension(path).toLowerCase();
  return ext === '.rad' || ext === '.radc';
}

/**
 * 去掉路径中的目录前缀，只保留文件名（如 'single-scene/x.splat' → 'x.splat'）。
 * 用于构造 blob URL 的 hash 提示，让 SDK 的 endsWith 识别能通过。
 */
function stripDirPrefix(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

/**
 * 把 meta 中支持本地的字段从相对路径替换成 SDK 能直接 fetch 的绝对 URL。
 *
 * **关键**：SDK 拿到的 sceneUrl 是个 blob URL（meta.json blob），它的 baseUrl 提取结果是
 * `blob:<origin>/`——若字段值是相对路径如 `./xxx/y.splat`，
 * `new URL('./xxx', 'blob:http://localhost/abc')` 会产出非法拼接（如 `blob:http://localhost/xxx/y.splat`），
 * fetch 必败。所以**任何相对路径**都必须在传给 SDK 之前转成 absolute URL。
 *
 * 策略（按优先级）：
 * 1) FileBundle 中有文件 → `URL.createObjectURL(file)` 转 blob URL（无网请求，最可靠）
 * 2) FileBundle 没文件但路径是"本地路径形态"（不是 http/blob）：
 *    a) 用 `document.baseURI` 解析为 absolute URL
 *    b) HEAD 探测：若响应是 HTML（被 SPA 路由兜底），视为不可用 → 清空字段
 *       （否则 SDK 会拿到 HTML 当 splat 数据解析，触发 THREE.DataUtils 崩溃）
 *    c) 探测通过 → 用 absolute URL 替换字段值
 * 3) 已经是 absolute URL（http(s)/blob/data） → 不动
 *
 * **异步**：因为 HEAD 探测涉及网络请求，整个函数返回 Promise。
 *
 * @returns 处理后的 config 副本 + 新创建的 blob URL 列表（用于 revoke）
 */
async function transformLocalPathsToBlobUrls(meta: any): Promise<{
  config: any;
  blobUrls: string[];
}> {
  const config = JSON.parse(JSON.stringify(meta));
  // 关键：渲染前补必选字段（仅作用于本次 SDK 用的 config 副本，不回写 meta）
  // 这一步与编辑器属性面板"显示即数据"契约**解耦**——属性面板里用户看到什么就只编辑什么；
  // SDK 渲染需要某些字段（即使用户没填）必须有兜底值，否则 init 会抛错
  // （如 SceneManager 直接读 initial.player.position.x/y/z）。
  applyRenderDefaults(config);
  const blobUrls: string[] = [];

  /** 探测一个 absolute URL 是否真实可用：HEAD 判 200 + Content-Type 不是 HTML */
  const probeUrl = async (url: string): Promise<boolean> => {
    try {
      // 优先 HEAD（轻量），dev server 不支持 HEAD 时回落到 Range GET（拉 1 字节）
      let resp = await fetch(url, { method: 'HEAD' });
      // 某些 dev server（比如 vite）对 HEAD 仍走 SPA fallback 返回 200 + HTML，
      // 所以即使 200 也要看 Content-Type
      if (!resp.ok) return false;
      let ct = resp.headers.get('content-type') || '';
      if (/^text\/html\b/i.test(ct)) return false;
      // HEAD 拿不到正确 ct（部分服务器返回空）→ 用 Range GET 试探一下
      if (!ct) {
        resp = await fetch(url, { headers: { Range: 'bytes=0-1' } });
        if (!resp.ok && resp.status !== 206) return false;
        ct = resp.headers.get('content-type') || '';
        if (/^text\/html\b/i.test(ct)) return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  const tryReplace = async (pathRef: { obj: any; key: string }) => {
    const value = pathRef.obj[pathRef.key];
    if (typeof value !== 'string' || !value) return;
    if (!FileBundle.isLocalPath(value)) return; // 已是 http(s)/blob/data → 不动

    // 优先确定 baseUrl：远程导入时 FileBundle.getAssetsBaseUrl() 会有值（.json 所在目录），
    // 否则回落到 document.baseURI（dev server 根 / 本地导入场景）
    const assetsBase = FileBundle.getAssetsBaseUrl();
    const baseUrl = assetsBase || document.baseURI;

    // ============= 流式 LOD 格式（rad/radc）：必须走真实 URL =============
    // spark 的 PagedSplats 拒绝接受 blob URL（参见 isStreamingLodFormat 注释）。
    // 即使 FileBundle 里有这个文件，我们也不能给 SDK blob URL——只能拼 absolute URL，
    // 让 SDK 自己去 dev server / CDN 请求（分块加载）。
    // FileBundle 里的副本仍然保留，作为"导出 zip 的来源"，不影响导出。
    //
    // **本地导入场景的特殊处理**：本地磁盘上的 .rad 没有 HTTP 服务托管，spark 的分块
    // range 请求无处可发——这种情况无法预览。提前抛错给外层 catch，转入"渲染失败"
    // 状态并显示明确提示，避免让用户对着空白场景一头雾水。
    if (isStreamingLodFormat(value)) {
      // 判定"是否能给出可访问的 absolute URL"：
      // - 远程导入：assetsBaseUrl 是 http(s)://...，可以拼出真实 URL
      // - 本地（webkitdir / FS Access API）：FileBundle 有字节，但没有 HTTP 路径
      // - dev server 静态托管：document.baseURI 是 http(s)://localhost/...，能尝试拼，HEAD 探测决定
      const hasRemoteBase =
        !!assetsBase && /^https?:\/\//i.test(assetsBase);
      const hasFileBundleEntry = FileBundle.has(value);

      // 本地导入场景：FileBundle 有，但没有可用的 HTTP base URL
      // → 直接进入失败态，用户友好提示
      if (hasFileBundleEntry && !hasRemoteBase) {
        const fileName = stripDirPrefix(value);
        throw new Error(
          `本地导入暂不支持流式 LOD 格式（${fileName}）。\n` +
            `${extractExtension(value).toUpperCase().slice(1) || 'RAD'} 文件采用按需分块加载，需要文件托管在 HTTP 服务器上才能播放。\n\n` +
            `解决方法（任选其一）：\n` +
            `· 把项目托管到本地 dev server / CDN，再用"远程 URL 导入"\n` +
            `· 用 "${fileName.replace(/\.radc?$/i, '')}.splat" 等单文件格式替代 .rad`,
        );
      }

      let absoluteUrl: string;
      try {
        absoluteUrl = new URL(value, baseUrl).href;
      } catch {
        pathRef.obj[pathRef.key] = '';
        // eslint-disable-next-line no-console
        console.warn(
          `[PreviewPanel] 字段 ${pathRef.key} 路径无法解析为 URL："${value}"，已清空`,
        );
        return;
      }

      const ok = await probeUrl(absoluteUrl);
      if (!ok) {
        pathRef.obj[pathRef.key] = '';
        // eslint-disable-next-line no-console
        console.warn(
          `[PreviewPanel] 字段 ${pathRef.key} = "${value}" 在 ${baseUrl} 上不可用` +
            `（HEAD 探测失败 / 返回 HTML），已清空。\n` +
            `rad/radc 格式必须真实托管在可访问的 URL 上（spark PagedSplats 不接受 blob URL）。`,
        );
        return;
      }
      pathRef.obj[pathRef.key] = absoluteUrl;
      return;
    }

    // ============= 其它格式（splat/ply/ksplat/spz/glb 等）：FileBundle blob 优先 =============

    // Path 1：FileBundle 中有 → blob URL
    const file = FileBundle.get(value);
    if (file) {
      const blob =
        file instanceof Blob
          ? file
          : new Blob([file as BlobPart], { type: 'application/octet-stream' });
      let url = URL.createObjectURL(blob);

      // **关键 hack**：SDK 的 SparkComponent.detectResourceHint 用 url.endsWith('.splat'/.ply/...)
      // 判断格式。blob URL 是 `blob:http://.../uuid` 不带扩展名 → 识别为 'unknown' →
      // 后续 PackedSplats 拿到 fileType=undefined 抛 "Unknown splat file type: undefined"。
      //
      // 解决：把 FileBundle 路径的扩展名（如 'single-scene/scene.splat' 的 '.splat'）作为
      // hash 附加到 blob URL 末尾。SDK 内部 split('?')[0] 不会去掉 hash，endsWith 仍能命中。
      // 浏览器 fetch blob URL 时 hash 会被忽略，正常拿到内容。
      //
      // 注：流式 LOD 格式（rad/radc）已经在上面走 absolute URL 分支返回了，不会到这里。
      const ext = extractExtension(value);
      if (ext) url = `${url}#${encodeURIComponent(stripDirPrefix(value))}`;

      blobUrls.push(url);
      pathRef.obj[pathRef.key] = url;
      return;
    }

    // Path 2：FileBundle 没有 → 解析为 absolute URL 并探测
    let absoluteUrl: string;
    try {
      absoluteUrl = new URL(value, baseUrl).href;
    } catch {
      pathRef.obj[pathRef.key] = '';
      // eslint-disable-next-line no-console
      console.warn(
        `[PreviewPanel] 字段 ${pathRef.key} 路径无法解析为 URL："${value}"，已清空`,
      );
      return;
    }

    const ok = await probeUrl(absoluteUrl);
    if (!ok) {
      pathRef.obj[pathRef.key] = '';
      // eslint-disable-next-line no-console
      console.warn(
        `[PreviewPanel] 字段 ${pathRef.key} = "${value}" 在 ${baseUrl} 上不可用` +
          `（HEAD 探测失败 / 返回 HTML），已清空。\n` +
          `请在编辑器里手工上传该文件，或确保 dev server 静态托管了对应资源。`,
      );
      return;
    }

    pathRef.obj[pathRef.key] = absoluteUrl;
    // eslint-disable-next-line no-console
    console.info(
      `[PreviewPanel] 字段 ${pathRef.key} 在 FileBundle 中未找到，回落到 absolute URL：${absoluteUrl}`,
    );
  };

  const tasks: Promise<void>[] = [];
  if (config.gaussianSplatting) {
    tasks.push(tryReplace({ obj: config.gaussianSplatting, key: 'singleSceneConfigPath' }));
    tasks.push(tryReplace({ obj: config.gaussianSplatting, key: 'regionReplaceConfigPath' }));
  }
  if (config.collision) {
    tasks.push(tryReplace({ obj: config.collision, key: 'url' }));
  }
  await Promise.all(tasks);

  return { config, blobUrls };
}

/**
 * 把 ProjectConfig 序列化成 application/json 的 blob URL。
 *
 * 这样 SDK 就能用它当 sceneUrl，调用方等同于"meta.json 托管在某个 blob 协议下"。
 * 注意：blob URL 没有"目录"语义，所以 SDK 内部的 baseUrl 提取会得到 'blob:'，
 * 配置里其它相对路径在这种基准下解析会出错——这就是为什么我们要在 transformLocalPathsToBlobUrls
 * 里把所有本地路径**全部**转成 absolute（blob:）形式。
 */
function configToBlobUrl(config: any): string {
  const blob = new Blob([JSON.stringify(config)], { type: 'application/json' });
  return URL.createObjectURL(blob);
}

/**
 * 销毁当前 SDK 实例并 revoke 所有持有的 blob URL。
 *
 * 注意：SDK 的 dispose / destroy 方法名待确认；我们尽量调用常见命名，捕获异常容错。
 * 若 SDK 没有完善的 dispose，至少 revoke blob URL 释放浏览器内存。
 */
async function teardownSdk(): Promise<void> {
  const sdk = sdkRef.value;
  if (sdk) {
    try {
      // SDK 的销毁 API：尝试常见命名
      const anySdk = sdk as any;
      if (typeof anySdk.dispose === 'function') anySdk.dispose();
      else if (typeof anySdk.destroy === 'function') anySdk.destroy();
      else if (typeof anySdk.stop === 'function') anySdk.stop();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[PreviewPanel] SDK dispose 抛错（忽略）:', err);
    }
  }
  sdkRef.value = null;

  // revoke blob URL，避免内存泄漏
  for (const url of activeBlobUrls) {
    try {
      // 我们生成的 blob URL 可能附加了 #fileName.ext 作为格式提示（避免 SDK
      // 把 blob URL 识别为 'Unknown splat file type'）。revokeObjectURL 在 Chromium 上
      // 会忽略 hash 正常释放，但其它浏览器实现可能严格匹配——保险起见 strip hash 后再 revoke。
      URL.revokeObjectURL(url.split('#')[0]);
    } catch {
      /* noop */
    }
  }
  activeBlobUrls = [];

  // 清空容器内残留的 canvas（保险起见，避免 SDK 重建时叠加）
  const c = containerRef.value;
  if (c) {
    while (c.firstChild) c.removeChild(c.firstChild);
  }
}

/**
 * 用当前 meta 重建 SDK 实例。
 *
 * 流程：teardown 旧的 → 处理本地路径 → 序列化 config → init('creative') → animate()
 *
 * 失败时把状态置为 'error'，错误信息写入 errorMessage 供遮罩展示。
 *
 * **竞态保护**：用单调递增的 buildToken 做"过期检查"。如果 init 还在 await 中
 * 又来了新的 rebuildSdk 调用，token 会被自增；旧 init 完成后发现 token 不匹配，
 * 立即 dispose 自己（避免出现 sdkRef 指向新实例但旧实例还在跑动画的双开局面）。
 */
let buildToken = 0;
async function rebuildSdk(meta: any): Promise<void> {
  if (!containerRef.value) return;
  if (!canRender(meta)) {
    await teardownSdk();
    status.value = 'unconfigured';
    return;
  }

  const myToken = ++buildToken;
  await teardownSdk();
  status.value = 'loading';
  errorMessage.value = '';

  try {
    const { config, blobUrls } = await transformLocalPathsToBlobUrls(meta);
    const sceneUrl = configToBlobUrl(config);
    const allBlobs = [...blobUrls, sceneUrl];

    // 期间被打断 → 立即清理并退出
    if (myToken !== buildToken) {
      for (const u of allBlobs) URL.revokeObjectURL(u);
      return;
    }

    activeBlobUrls = allBlobs;

    const sdk = new ViewerSDK();

    await sdk.init({
      container: containerRef.value,
      sceneUrl,
      // 创造模式不需要 dialog 引用
      // @ts-ignore SDK 类型上 interactionRef 为必填，创造模式下传 null 即可
      interactionRef: null,
      defaultOperationMode: 'dual',
      enableCliffDetection: false,
      mode: 'creative',
      extraModules: [lightModule],
    });

    // init 完成后再次检查 token：期间若被打断，这个 sdk 是孤儿，立即 dispose
    if (myToken !== buildToken) {
      try {
        sdk.dispose();
      } catch {
        /* noop */
      }
      return;
    }

    sdkRef.value = sdk;
    // SDK init 不会自动启动渲染循环，必须显式调用
    sdk.animate();

    status.value = 'ready';
  } catch (err) {
    if (myToken !== buildToken) return; // 已被新一轮覆盖，旧错误忽略
    // eslint-disable-next-line no-console
    console.error('[PreviewPanel] SDK 初始化失败:', err);
    errorMessage.value = (err as Error).message || String(err);
    status.value = 'error';
    // 失败也要清理已分配的 blob（避免泄漏）
    await teardownSdk();
  }
}

// ==================== 防抖 watch ====================

/**
 * meta 变更 → 重建 SDK。
 *
 * 用 debounce 避免用户连续编辑（拖滑块、改 vec3）时频繁重建 SDK；
 * SDK 重建涉及 fetch、解析、Three.js 资源销毁/创建，开销大。
 */
let rebuildTimer: number | null = null;
const REBUILD_DEBOUNCE_MS = 400;

function scheduleRebuild(): void {
  if (rebuildTimer != null) window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(() => {
    rebuildTimer = null;
    void rebuildSdk(props.value);
  }, REBUILD_DEBOUNCE_MS);
}

/**
 * 提取 meta 中"真正影响渲染"的子树快照，用于 watch 对比。
 *
 * 为什么不能 deep watch 整个 meta：
 * - MetaEditor 在切换选中 widget 时会调用 `materializeDefaults`，把 schema 声明但
 *   meta 缺失的默认字段写回（"显示即数据"契约）。这会让 meta 引用变化但**渲染相关
 *   字段并未真正变更**，若直接 deep watch 整个 meta 就会触发无谓的 SDK 重建
 *   （表现：点击 gaussianSplatting 等 widget 时场景偶发重新加载）。
 * - SDK 创造模式只关心：高斯泼溅入口路径 / GS 后端选项 / collision / lighting。
 *   其它字段（如 player、camera、debugger、interactive 等）不会反映到 SDK 渲染上。
 *
 * 实现：把上述子树**结构化**序列化（JSON.stringify 是稳定的，因为 Vue 响应代理
 * 在序列化时会拿到原值；属性顺序由 JSON 引擎决定，对同一对象多次取值顺序一致）。
 *
 * **同时纳入 FileBundle 指纹**：用户授权目录加载素材后，meta 里的字段值（仍是相对路径
 * 字符串）并不会变；但 FileBundle 从空 → 有内容，这种"渲染所需资源可用性"变化必须
 * 触发重建，否则会卡在"导入后看到空场景，必须点 widget 才出图"的诡异状态。
 * 把 fingerprint 拼到快照尾部即可让 watch 自动建立对 FileBundle 的依赖。
 */
function getRenderRelevantSnapshot(meta: any): string {
  const subset =
    meta && typeof meta === 'object'
      ? {
          gaussianSplatting: meta.gaussianSplatting ?? null,
          collision: meta.collision ?? null,
          lighting: meta.lighting ?? null,
          rendererScale: meta.rendererScale ?? null,
          meterScale: meta.meterScale ?? null,
        }
      : {};
  let metaJson = '';
  try {
    metaJson = JSON.stringify(subset);
  } catch {
    metaJson = '';
  }
  // 注意：必须在响应式上下文中调用 fingerprint()，让 Vue 的依赖追踪记录"watch
  // 依赖于 FileBundle 内部 store 的 keys"
  const bundleFingerprint = FileBundle.fingerprint();
  return `${metaJson}#${bundleFingerprint}`;
}

watch(
  () => getRenderRelevantSnapshot(props.value),
  (next, prev) => {
    if (next === prev) return;
    scheduleRebuild();
  },
);

// ==================== 生命周期 ====================

onMounted(() => {
  // 首次挂载也走 schedule（保证 containerRef 已挂载）
  scheduleRebuild();
});

onBeforeUnmount(() => {
  if (rebuildTimer != null) window.clearTimeout(rebuildTimer);
  void teardownSdk();
});
</script>

<style scoped>
.preview-panel {
  flex: 1;
  position: relative;
  background: var(--me-bg-canvas);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* HUD 卡片 */
.hud-card {
  position: absolute;
  padding: 10px 14px;
  background: rgba(20, 20, 24, 0.7);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--me-border);
  border-radius: var(--me-radius-md);
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--me-fs-xs);
  box-shadow: var(--me-shadow-md);
}

.hud-top-left {
  top: 16px;
  left: 16px;
}

.hud-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.hud-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--me-text-5);
}

.hud-dot.ok {
  background: var(--me-success);
  box-shadow: 0 0 8px var(--me-success);
}

.hud-dot.loading {
  background: var(--me-warning);
  box-shadow: 0 0 8px var(--me-warning);
}

.hud-dot.err {
  background: var(--me-danger);
  box-shadow: 0 0 8px var(--me-danger);
}

.hud-dot.idle {
  background: var(--me-text-5);
}

.hud-dot.pulse {
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.hud-label {
  color: var(--me-text-1);
  font-weight: var(--me-fw-medium);
  font-size: var(--me-fs-sm);
}

.hud-key {
  color: var(--me-text-4);
}

.hud-val {
  color: var(--me-text-2);
  font-size: var(--me-fs-xs);
}

/* SDK 渲染容器 */
.sdk-container {
  position: absolute;
  inset: 0;
  /* SDK 会在此挂载 canvas，背景由 SDK 控制 */
}

/* 占位/状态遮罩（与 sdk-container 叠层，仅在未渲染或出错时显示） */
.overlay {
  position: absolute;
  inset: 0;
  /* 留出底部 bottom-bar 高度，避免覆盖 */
  bottom: 32px;
  pointer-events: none;
  background: var(--me-bg-canvas);
  overflow: hidden;
}

.grid-bg {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at center, rgba(99, 102, 241, 0.05) 0%, transparent 50%),
    radial-gradient(circle at 30% 30%, rgba(168, 85, 247, 0.04) 0%, transparent 40%),
    var(--me-bg-canvas);
}

.grid-floor {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.04) 1px, transparent 1px);
  background-size: 60px 60px;
  mask-image: radial-gradient(circle at center, #000 0%, transparent 70%);
  -webkit-mask-image: radial-gradient(circle at center, #000 0%, transparent 70%);
}

.placeholder-content {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--me-text-4);
  text-align: center;
  padding: 0 40px;
}

.placeholder-icon-wrap {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(168, 85, 247, 0.1) 100%);
  border: 1px solid var(--me-border);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--me-primary-hover);
  margin-bottom: 8px;
  box-shadow: 0 0 40px rgba(99, 102, 241, 0.15);
}

.placeholder-icon-wrap.error {
  background: linear-gradient(135deg, rgba(239, 68, 68, 0.12) 0%, rgba(249, 115, 22, 0.12) 100%);
  border-color: rgba(239, 68, 68, 0.4);
  color: var(--me-danger);
  box-shadow: 0 0 40px rgba(239, 68, 68, 0.2);
}

.placeholder-title {
  font-size: var(--me-fs-xl);
  color: var(--me-text-2);
  font-weight: var(--me-fw-semibold);
  letter-spacing: 0.5px;
}

.placeholder-desc {
  font-size: var(--me-fs-md);
  color: var(--me-text-4);
  line-height: var(--me-lh-relaxed);
  max-width: 480px;
}

.placeholder-desc :deep(b) {
  font-family: var(--me-font-mono);
  color: var(--me-text-3);
}

.placeholder-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 5px 12px;
  background: var(--me-bg-elevated);
  border: 1px solid var(--me-border);
  border-radius: 999px;
  font-size: var(--me-fs-xs);
  color: var(--me-text-3);
}

.placeholder-tag :deep(svg) {
  color: var(--me-warning);
}

.rotate {
  animation: spin 2s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 底部状态栏 */
.bottom-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 32px;
  background: rgba(20, 20, 24, 0.8);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border-top: 1px solid var(--me-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  flex-shrink: 0;
  z-index: 5;
}

.bottom-left {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: var(--me-fs-xs);
  color: var(--me-text-4);
}

.hint-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--me-bg-elevated);
  color: var(--me-text-3);
  border: 1px solid var(--me-border-strong);
  border-bottom-width: 2px;
  border-radius: 3px;
  padding: 1px 5px;
  font-family: var(--me-font-mono);
  font-size: var(--me-fs-xs);
  font-weight: var(--me-fw-medium);
}

.bottom-right {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--me-fs-xs);
}

.coord {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
}

.coord-label {
  color: var(--me-text-5);
  text-transform: uppercase;
}

.coord-val {
  color: var(--me-text-3);
}
</style>
