import { AbortablePromise } from '../../utils/abortable-promise';
import { fetchWithProgress } from '../../utils/fetch-with-progress';

/**
 * 文件下载状态
 */
export enum FileLoadStatus {
  IDLE = 'idle', // 空闲
  DOWNLOADING = 'downloading', // 下载中
  COMPLETED = 'completed', // 已完成
  ABORTED = 'aborted', // 已中断
  ERROR = 'error', // 错误
}

/**
 * 渐进式加载的 chunk 监听器
 * 当有新的 chunk 到来时会被调用
 */
type ChunkListener = (chunk: Uint8Array, receivedBytes: number, totalBytes: number | undefined) => void | Promise<void>;

/**
 * 累积的 chunk 数据（预加载时无 onChunk 消费者，数据在此暂存）
 */
interface AccumulatedChunk {
  chunk: Uint8Array;
  receivedBytes: number;
  totalBytes: number | undefined;
}

/**
 * 文件下载任务
 */
interface FileLoadTask {
  taskKey: string; // 任务唯一标识（url + Range 组合）
  url: string; // 文件 URL
  status: FileLoadStatus; // 下载状态
  progress: number; // 下载进度 (0-100)
  data: ArrayBuffer | null; // 下载的数据
  error: Error | null; // 错误信息
  downloadPromise: AbortablePromise | null; // 中断控制器
  startTime: number; // 开始时间
  endTime: number | null; // 结束时间
  waitingCallbacks: Array<{
    // 等待的回调函数
    resolve: (data: ArrayBuffer) => void;
    reject: (error: Error) => void;
  }>;
  // // 渐进式加载的 chunk 监听器（后来者注册，接收新的 chunk 数据）
  // chunkListeners: ChunkListener[];
  // 累积的 chunk 数据：预加载阶段（无 onChunk）时暂存已下载但未被消费的 chunk
  // 当后来者通过 attachChunkListener 注册 onChunk 时，先将这些累积数据一次性回传
  accumulatedChunks: AccumulatedChunk[];
  onChunk?: ChunkListener;
  receivedBytes: number; // 累计已接收字节数（用于 onChunk 回调传参）
  slowTimerId: ReturnType<typeof setTimeout> | null; // 慢速检测定时器
  priority: number; // 任务优先级（用于自适应降速时判断优先级）
  options: FileLoadOptions; // 下载选项（用于降速时将任务重新放回队列）
  demoted: boolean; // 是否被降级（慢速降级时标记，catch 块中据此放回队列而非 reject）
  timedOut: boolean; // 是否已超时（timeout 中标记，catch 块据此报超时错误）
}

/**
 * 下载进度回调
 */
export type ProgressCallback = (progress: number, loaded: number, total: number) => void;

/**
 * 下载选项
 */
export interface FileLoadOptions {
  priority?: number; // 优先级（数字越大优先级越高）
  onProgress?: ProgressCallback; // 进度回调
  onChunk?: (chunk: Uint8Array, receivedBytes: number, totalBytes: number | undefined) => void | Promise<void>; // 逐块数据回调（用于渐进式加载）
  timeout?: number; // 超时时间（毫秒）
  retryCount?: number; // 重试次数
  cacheEnabled?: boolean; // 是否启用缓存
  headers?: Record<string, string>; // 自定义请求头（如 Range 请求）
  saveChunks?: boolean; // 是否保存 chunks 组装为完整 ArrayBuffer（默认 true）
}

/**
 * 文件加载管理器
 * 支持预下载、中断下载、请求队列管理和缓存
 */
export class FileLoaderManager {
  private tasks: Record<string, FileLoadTask> = {}; // 下载任务映射
  private cache: Map<string, ArrayBuffer> = new Map(); // 文件缓存
  private maxConcurrent: number; // 当前生效的最大并发下载数（自适应调整）
  private userMaxConcurrent: number; // 用户指定的最大并发下载数（恢复上限）
  private currentDownloading = 0; // 当前下载数
  private queue: Array<{ taskKey: string; url: string; options: FileLoadOptions }> = []; // 下载队列
  private static readonly LOG_PREFIX = '[FileLoaderManager]';

  // ===== 自适应并发控制相关 =====
  private static readonly SLOW_THRESHOLD_MS = 5000; // 慢速阈值（毫秒）
  private static readonly COMPLETED_DURATION_WINDOW = 10; // 用于计算平均耗时的滑动窗口大小
  private completedDurations: number[] = []; // 最近完成任务的耗时记录
  private adaptiveCheckTimerId: ReturnType<typeof setInterval> | null = null; // 定期恢复检测定时器
  private static readonly ADAPTIVE_CHECK_INTERVAL_MS = 2000; // 恢复检测间隔（毫秒）

  /**
   * 打印队列状态摘要
   */
  private logQueueStatus(action: string): void {
    // console.log(
    //   `${FileLoaderManager.LOG_PREFIX} 📊 [${action}] 队列状态 — ` +
    //   `下载中: ${this.currentDownloading}/${this.maxConcurrent}, ` +
    //   `排队中: ${this.queue.length}, ` +
    //   `任务总数: ${Object.keys(this.tasks).length}`,
    // );
  }

  /**
   * 构造函数
   * @param maxConcurrent 最大并发下载数，默认为 6
   */
  constructor(maxConcurrent = 6) {
    this.maxConcurrent = maxConcurrent;
    this.userMaxConcurrent = maxConcurrent;
    // console.log(`${FileLoaderManager.LOG_PREFIX} 🚀 初始化，最大并发数: ${maxConcurrent}`);
  }

  /**
   * 设置最大并发下载数
   * @param maxConcurrent 最大并发数
   */
  setMaxConcurrent(maxConcurrent: number): void {
    if (maxConcurrent < 1) {
      maxConcurrent = 1;
    }

    const oldValue = this.maxConcurrent;
    this.maxConcurrent = maxConcurrent;
    this.userMaxConcurrent = maxConcurrent;
    // console.log(`${FileLoaderManager.LOG_PREFIX} ⚙️ 最大并发数变更: ${oldValue} → ${maxConcurrent}`);

    // 如果增加了并发数，尝试处理队列中的任务
    if (maxConcurrent > oldValue) {
      this.processQueue();
    }
  }

  /**
   * 获取最大并发下载数
   */
  getMaxConcurrent(): number {
    return this.maxConcurrent;
  }

  /**
   * 获取当前正在下载的文件数
   */
  getCurrentDownloading(): number {
    return this.currentDownloading;
  }

  /**
   * 根据 URL 和 options 生成任务唯一标识
   * 同一 URL 不同 Range 属于不同的下载通道
   */
  private getTaskKey(url: string, options?: FileLoadOptions): string {
    const range = options?.headers?.Range || options?.headers?.range;
    return range ? `${url}#${range}` : url;
  }

  /**
   * 批量取消下载
   * @param taskKeys 要取消的任务标识数组（url 或 url#range）
   */
  abortBatch(taskKeys: string[]): void {
    // console.log(`${FileLoaderManager.LOG_PREFIX} 🛑 [abortBatch] 批量中断 ${taskKeys.length} 个任务:`, taskKeys);
    const keySet = new Set(taskKeys);

    // 1. 从队列中移除匹配的排队任务，并 reject 其 deferred callbacks
    const removedFromQueue: string[] = [];
    this.queue = this.queue.filter((item) => {
      if (keySet.has(item.taskKey)) {
        // reject 排队任务的 deferred callbacks
        const deferredCallbacks = (item.options as any)?._deferredCallbacks as
          | Array<{ resolve: Function; reject: Function }>
          | undefined;
        if (deferredCallbacks) {
          const error = new Error(`下载已中断: ${item.taskKey}`);
          deferredCallbacks.forEach((cb) => cb.reject(error));
        }
        removedFromQueue.push(item.taskKey);
        return false; // 从队列中移除
      }
      return true; // 保留
    });

    if (removedFromQueue.length > 0) {
      console.log(
        `${FileLoaderManager.LOG_PREFIX} 🗑️ [abortBatch] 从队列中移除 ${removedFromQueue.length} 个排队任务: [${removedFromQueue.join(', ')}]`,
      );
    }

    // 2. 中断正在下载中的任务
    taskKeys.forEach((key) => this.abort(key));
  }

  /**
   * 预加载文件
   * @param url 文件 URL
   * @param options 下载选项
   * @returns Promise<ArrayBuffer>
   */
  async load(url: string, options: FileLoadOptions = {}): Promise<ArrayBuffer | void> {
    const taskKey = this.getTaskKey(url, options);

    // 检查缓存
    if (options.cacheEnabled === true && this.cache.has(taskKey)) {
      // console.log(`${FileLoaderManager.LOG_PREFIX} 📦 [load] 缓存命中: ${taskKey}`);
      return this.cache.get(taskKey)!;
    }

    // 检查是否已有任务
    const existingTask = this.tasks[taskKey];

    if (existingTask) {
      // 如果任务已完成，直接返回数据
      if (existingTask.status === FileLoadStatus.COMPLETED && existingTask.data) {
        // console.log(`${FileLoaderManager.LOG_PREFIX} ✅ [load] 任务已完成，直接返回数据: ${taskKey}`);
        return existingTask.data;
      }

      // 如果任务正在下载
      if (existingTask.status === FileLoadStatus.DOWNLOADING) {
        // 渐进式加载：注册 chunkListener 接收后续的 chunk 数据
        if (options.onChunk) {
          // console.log(`${FileLoaderManager.LOG_PREFIX} 🔄 [load] 复用正在下载的任务（渐进式）: ${taskKey}`);
          const task = this.attachChunkListener(existingTask, options);
          existingTask.onChunk = options.onChunk;
          return task;
        }

        // 一次性加载：等待下载完成返回完整数据
        // console.log(`${FileLoaderManager.LOG_PREFIX} ⏳ [load] 等待正在下载的任务完成: ${taskKey}`);
        return new Promise<ArrayBuffer>((resolve, reject) => {
          existingTask.waitingCallbacks.push({ resolve, reject });
        });
      }

      // 如果任务已中断或出错
      if (existingTask.status === FileLoadStatus.ABORTED || existingTask.status === FileLoadStatus.ERROR) {
        // console.log(`${FileLoaderManager.LOG_PREFIX} 🗑️ [load] 清除旧任务（状态: ${existingTask.status}）: ${taskKey}`);
        delete this.tasks[taskKey];
      }
    }

    // 创建新任务
    // console.log(`${FileLoaderManager.LOG_PREFIX} 🆕 [load] 创建新下载任务: ${taskKey}`);
    this.logQueueStatus('load');
    return this.startDownload(taskKey, url, options);
  }

  /**
   * 将渐进式加载监听器挂载到正在下载的任务上
   *
   * 核心场景：预加载先创建了下载（无 onChunk），数据累积在 accumulatedChunks 中。
   * 当真正需要使用数据的调用方传入 onChunk 时：
   * 1. 先将已累积的 accumulatedChunks 一次性回传给新消费者
   * 2. 清空 accumulatedChunks（数据已被消费）
   * 3. 注册 chunkListener 接收后续新的 chunk 数据
   *
   * 返回 Promise，在下载完成或出错时 resolve/reject
   */
  private attachChunkListener(task: FileLoadTask, options: FileLoadOptions): Promise<void> {
    const { onChunk } = options;
    if (!onChunk) return Promise.resolve();

    const accumulatedCount = task.accumulatedChunks.length;

    return new Promise<void>(async (resolve, reject) => {
      // 第一步：回传已累积的 chunk 数据（预加载阶段积攒的）
      if (accumulatedCount > 0) {
        // 取出并清空累积数据（数据一旦被消费就不再保留）
        const chunksToFlush = task.accumulatedChunks.splice(0);
        // 将多个 chunk 合并成一个 Uint8Array，一次性回传给 onChunk
        const totalLength = chunksToFlush.reduce((sum, item) => sum + item.chunk.length, 0);
        const mergedChunk = new Uint8Array(totalLength);
        let offset = 0;
        for (const { chunk } of chunksToFlush) {
          mergedChunk.set(chunk, offset);
          offset += chunk.length;
        }
        // 使用最后一条记录的 receivedBytes 和 totalBytes（代表最新的下载进度）
        const lastEntry = chunksToFlush[chunksToFlush.length - 1];
        onChunk(mergedChunk, lastEntry.receivedBytes, lastEntry.totalBytes);
      }

      // 第三步：注册完成/错误回调
      task.waitingCallbacks.push({
        resolve: () => resolve(),
        reject: (error) => reject(error),
      });
    });
  }

  /**
   * 中断文件下载
   * @param taskKey 任务标识（url 或 url#range）
   * @returns 是否成功中断
   */
  abort(taskKey: string): boolean {
    const task = this.tasks[taskKey];
    if (!task) {
      return false;
    }

    if (task.status !== FileLoadStatus.DOWNLOADING) {
      return false;
    }

    // 清理慢速检测定时器
    if (task.slowTimerId) {
      clearTimeout(task.slowTimerId);
      task.slowTimerId = null;
    }

    // 中断下载
    task.downloadPromise?.abort(`abort ${taskKey}`);
    task.status = FileLoadStatus.ABORTED;
    task.endTime = Date.now();

    // 清理 chunkListeners 和累积数据
    // task.chunkListeners = [];
    task.accumulatedChunks = [];

    // 通知所有等待的回调
    const error = new Error(`下载已中断: ${taskKey}`);
    task.waitingCallbacks.forEach((cb) => cb.reject(error));
    task.waitingCallbacks = [];

    delete this.tasks[taskKey];
    // console.log(`${FileLoaderManager.LOG_PREFIX} 🗑️ [abort] 任务已从队列移除: ${taskKey}`);
    this.logQueueStatus('abort');

    // 处理队列中的下一个任务
    this.processQueue();

    return true;
  }

  /**
   * 中断所有下载
   */
  abortAll(): void {
    const downloadingCount = Object.values(this.tasks).filter((t) => t.status === FileLoadStatus.DOWNLOADING).length;
    // console.log(`${FileLoaderManager.LOG_PREFIX} 🛑 [abortAll] 中断所有下载，当前下载中: ${downloadingCount}，队列中: ${this.queue.length}`);
    Object.keys(this.tasks).forEach((taskKey) => {
      const task = this.tasks[taskKey];
      if (task.status === FileLoadStatus.DOWNLOADING) {
        this.abort(taskKey);
      }
    });

    // 清空队列
    const queueLength = this.queue.length;
    this.queue = [];
    if (queueLength > 0) {
      // console.log(`${FileLoaderManager.LOG_PREFIX} 🗑️ [abortAll] 清空等待队列，移除 ${queueLength} 个排队任务`);
    }
  }

  /**
   * 获取文件下载状态
   * @param taskKey 任务标识（url 或 url#range）
   * @returns 下载状态
   */
  getStatus(taskKey: string): FileLoadStatus | null {
    return this.tasks[taskKey]?.status || null;
  }

  /**
   * 获取文件下载进度
   * @param taskKey 任务标识（url 或 url#range）
   * @returns 下载进度 (0-100)
   */
  getProgress(taskKey: string): number {
    return this.tasks[taskKey]?.progress || 0;
  }

  /**
   * 检查文件是否已缓存
   * @param taskKey 任务标识（url 或 url#range）
   * @returns 是否已缓存
   */
  isCached(taskKey: string): boolean {
    return this.cache.has(taskKey);
  }

  /**
   * 从缓存中获取文件
   * @param taskKey 任务标识（url 或 url#range）
   * @returns 文件数据，如果不存在则返回 null
   */
  getFromCache(taskKey: string): ArrayBuffer | null {
    return this.cache.get(taskKey) || null;
  }

  /**
   * 清除指定文件的缓存
   * @param taskKey 任务标识（url 或 url#range）
   */
  clearCache(taskKey: string): void {
    // console.log(`${FileLoaderManager.LOG_PREFIX} 🧹 [clearCache] 清除缓存: ${taskKey}`);
    this.cache.delete(taskKey);
  }

  /**
   * 清除所有缓存
   */
  clearAllCache(): void {
    const { size } = this.cache;
    this.cache.clear();
    // console.log(`${FileLoaderManager.LOG_PREFIX} 🧹 [clearAllCache] 已清除全部缓存，共 ${size} 条`);
  }

  /**
   * 获取缓存大小（字节）
   */
  getCacheSize(): number {
    let size = 0;
    this.cache.forEach((data) => {
      size += data.byteLength;
    });
    return size;
  }

  /**
   * 获取缓存统计信息
   */
  getCacheStats(): {
    count: number;
    size: number;
    sizeInMB: number;
  } {
    const size = this.getCacheSize();
    return {
      count: this.cache.size,
      size,
      sizeInMB: size / 1024 / 1024,
    };
  }

  /**
   * 获取所有任务的状态
   */
  getAllTasksStatus(): Array<{
    taskKey: string;
    url: string;
    status: FileLoadStatus;
    progress: number;
  }> {
    const result: Array<{ taskKey: string; url: string; status: FileLoadStatus; progress: number }> = [];

    Object.keys(this.tasks).forEach((taskKey) => {
      const task = this.tasks[taskKey];
      result.push({
        taskKey,
        url: task.url,
        status: task.status,
        progress: task.progress,
      });
    });

    return result;
  }

  /**
   * 获取调试信息
   */
  getDebugInfo(): {
    currentDownloading: number;
    maxConcurrent: number;
    userMaxConcurrent: number;
    queueLength: number;
    tasksCount: number;
    avgCompletedDuration: number;
    isAdaptiveRecoveryActive: boolean;
    cacheStats: ReturnType<FileLoaderManager['getCacheStats']>;
  } {
    return {
      currentDownloading: this.currentDownloading,
      maxConcurrent: this.maxConcurrent,
      userMaxConcurrent: this.userMaxConcurrent,
      queueLength: this.queue.length,
      tasksCount: Object.keys(this.tasks).length,
      avgCompletedDuration: this.getAverageCompletedDuration(),
      isAdaptiveRecoveryActive: this.adaptiveCheckTimerId !== null,
      cacheStats: this.getCacheStats(),
    };
  }

  /**
   * 清理已完成或已中断的任务
   */
  cleanup(): void {
    const toDelete: string[] = [];

    Object.keys(this.tasks).forEach((url) => {
      const task = this.tasks[url];
      if (
        task.status === FileLoadStatus.COMPLETED ||
        task.status === FileLoadStatus.ABORTED ||
        task.status === FileLoadStatus.ERROR
      ) {
        toDelete.push(url);
      }
    });

    toDelete.forEach((url) => delete this.tasks[url]);
    if (toDelete.length > 0) {
      // console.log(`${FileLoaderManager.LOG_PREFIX} 🧹 [cleanup] 清理了 ${toDelete.length} 个已完成/中断/错误的任务:`, toDelete);
    }
  }

  /**
   * 销毁管理器
   */
  dispose(): void {
    // console.log(`${FileLoaderManager.LOG_PREFIX} 💀 [dispose] 销毁管理器，当前状态:`, this.getDebugInfo());
    // 停止自适应恢复检测
    this.stopAdaptiveRecoveryCheck();
    // 清理所有任务的慢速检测定时器
    Object.values(this.tasks).forEach((task) => {
      if (task.slowTimerId) {
        clearTimeout(task.slowTimerId);
        task.slowTimerId = null;
      }
    });
    this.abortAll();
    this.clearAllCache();
    this.tasks = {};
    this.queue = [];
    this.completedDurations = [];
  }

  /**
   * 开始下载文件
   */
  private async startDownload(taskKey: string, url: string, options: FileLoadOptions): Promise<ArrayBuffer> {
    // 检查并发限制
    if (this.currentDownloading >= this.maxConcurrent) {
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} 📋 [startDownload] 并发已满（${this.currentDownloading}/${this.maxConcurrent}），任务排入队列: ${taskKey}，` +
      //   `优先级: ${options.priority || 0}`,
      // );
      return new Promise<ArrayBuffer>((resolve, reject) => {
        // 将回调保存到队列项的 options 中，等 processQueue 取出后会由 startDownload 恢复
        const queueOptions = {
          ...options,
          _deferredCallbacks: [
            // 合并已有的 _deferredCallbacks（降级任务可能已携带）
            ...((options as any)._deferredCallbacks || []),
            { resolve, reject },
          ],
        } as FileLoadOptions & { _deferredCallbacks?: FileLoadTask['waitingCallbacks'] };

        this.queue.push({ taskKey, url, options: queueOptions });
        // 按优先级排序队列
        this.queue.sort((a, b) => (b.options.priority || 0) - (a.options.priority || 0));
        // console.log(
        //   `${FileLoaderManager.LOG_PREFIX} 📋 [startDownload] 队列排序后长度: ${this.queue.length}，` +
        //   `队列任务: [${this.queue.map(q => `${q.taskKey}(p:${q.options.priority || 0})`).join(', ')}]`,
        // );
      });
    }

    // 创建下载任务
    const task = this.createTask(taskKey, url, options);
    task.onChunk = options.onChunk || undefined;
    this.tasks[taskKey] = task;
    this.currentDownloading += 1;

    // 恢复被降级/排队任务的 waitingCallbacks（如果有）
    const deferredOptions = options as FileLoadOptions & { _deferredCallbacks?: FileLoadTask['waitingCallbacks'] };
    const hasDeferredCallbacks = deferredOptions._deferredCallbacks && deferredOptions._deferredCallbacks.length > 0;
    if (hasDeferredCallbacks) {
      task.waitingCallbacks.push(...deferredOptions._deferredCallbacks!);
      delete deferredOptions._deferredCallbacks;
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} 🔄 [startDownload] 恢复任务的回调: ${taskKey}，回调数: ${task.waitingCallbacks.length}`,
      // );
    }

    // console.log(`${FileLoaderManager.LOG_PREFIX} ⬇️ [startDownload] 开始下载: ${taskKey}，当前下载中: ${this.currentDownloading}/${this.maxConcurrent}`);

    // 启动慢速检测定时器：下载超过阈值时触发自适应降速
    task.slowTimerId = setTimeout(() => {
      task.slowTimerId = null;
      if (task.status === FileLoadStatus.DOWNLOADING) {
        // console.log(
        //   `${FileLoaderManager.LOG_PREFIX} 🐢 [slowDetect] 任务下载超过 ${FileLoaderManager.SLOW_THRESHOLD_MS}ms: ${taskKey}`,
        // );
        this.handleSlowDownload(taskKey);
      }
    }, FileLoaderManager.SLOW_THRESHOLD_MS);

    // 只有首次调用（非从队列恢复）才创建 resultPromise 并注册回调
    // 从队列恢复的任务已通过 _deferredCallbacks 恢复了回调，不需要额外 push
    let resultPromise: Promise<ArrayBuffer>;
    if (hasDeferredCallbacks) {
      // 从队列恢复的任务：创建一个 dummy promise，真正的回调已经在 waitingCallbacks 中
      // 这个 resultPromise 返回值不会被使用（processQueue / tryRecoverConcurrency 用 void 调用）
      resultPromise = new Promise<ArrayBuffer>(() => {});
    } else {
      resultPromise = new Promise<ArrayBuffer>((resolve, reject) => {
        // console.log(`${FileLoaderManager.LOG_PREFIX} ⬇️ [startDownload] 添加回调: ${taskKey}`);
        task.waitingCallbacks.push({ resolve, reject });
      });
    }

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      // 设置超时
      const timeout = options.timeout || 60000;
      timeoutId = setTimeout(() => {
        // 只标记超时并中断下载，让 catch 块统一处理错误
        // 不在这里调用 handleDownloadError，避免与 catch 块重复执行
        task.timedOut = true;
        task.downloadPromise?.abort(`timeout ${taskKey}`);
      }, timeout);

      // 发起请求
      const shouldSaveChunks = options.saveChunks !== false; // 默认 true
      const downloadPromise = fetchWithProgress(
        url,
        (
          percent: number | undefined,
          percentLabel: string | undefined,
          chunk: Uint8Array | undefined,
          fileSize: number | undefined,
        ) => {
          // 更新任务进度
          task.progress = percent || 0;

          // 调用用户提供的进度回调
          if (options.onProgress) {
            const loaded = fileSize ? (fileSize * (percent || 0)) / 100 : 0;
            options.onProgress(percent || 0, loaded, fileSize || 0);
          }

          const hasOriginalConsumer = !!task.onChunk;
          // const hasListeners = task.chunkListeners.length > 0;

          if (!hasOriginalConsumer && chunk) {
            // 无消费者：预加载阶段，累积 chunk 数据等待后续消费者
            // receivedBytes 记录到本 chunk 为止的累计已接收字节数
            task.receivedBytes += chunk.length;
            task.accumulatedChunks.push({ chunk: chunk.slice(), receivedBytes: task.receivedBytes, totalBytes: fileSize });
          } else if (chunk) {
            // 有消费者：正常分发

            // 调用原始发起者的 onChunk 回调，传入累计已接收字节数
            task.receivedBytes += chunk.length;
            if (task.onChunk) {
              task.onChunk(chunk, task.receivedBytes, fileSize);
            }

            // 通知所有后来注册的 chunkListeners
            // for (const listener of task.chunkListeners) {
            //   await listener(chunk, chunk.length, fileSize);
            // }
          }
        },
        shouldSaveChunks,
        options.headers || {},
      );
      task.downloadPromise = downloadPromise;

      // 等待下载完成
      const result = await downloadPromise.promise;

      if (timeoutId) clearTimeout(timeoutId);

      // 清理慢速检测定时器
      if (task.slowTimerId) {
        clearTimeout(task.slowTimerId);
        task.slowTimerId = null;
      }

      // 下载成功
      task.status = FileLoadStatus.COMPLETED;
      task.data = result;
      task.endTime = Date.now();
      const duration = task.endTime - task.startTime;
      const sizeKB = result ? (result.byteLength / 1024).toFixed(1) : '0';
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} ✅ [startDownload] 下载完成: ${taskKey}，` +
      //   `耗时: ${duration}ms，大小: ${sizeKB}KB`,
      // );

      // 记录完成耗时到滑动窗口（用于自适应恢复判断）
      this.recordCompletedDuration(duration);

      // 清理 chunkListeners 和累积数据
      // task.chunkListeners = [];
      task.accumulatedChunks = [];

      // 通知所有等待的回调
      task.waitingCallbacks.forEach((cb) => cb.resolve(task.data!));
      task.waitingCallbacks = [];

      delete this.tasks[taskKey];

      // 处理队列中的下一个任务
      this.processQueue();
    } catch (error) {
      timeoutId && clearTimeout(timeoutId);

      // 清理慢速检测定时器
      if (task.slowTimerId) {
        clearTimeout(task.slowTimerId);
        task.slowTimerId = null;
      }

      // 防护：如果 task 已经被其他路径（如 abort() 方法）清理，跳过重复处理
      if (!this.tasks[taskKey]) {
        console.warn(`❌ 下载失败/中断（已处理过）: ${taskKey}`, error);
        return resultPromise;
      }

      if (error instanceof Error) {
        // 超时导致的 abort：统一在这里处理，不在 setTimeout 中调用 handleDownloadError
        if (task.timedOut) {
          const timeoutError = new Error(`下载超时: ${taskKey}`);
          this.handleDownloadError(task, timeoutError);
        }
        // 检查是否是中断错误
        else if (error.name === 'AbortError' || error.constructor.name === 'AbortedPromiseError') {
          task.endTime = Date.now();

          // 清理累积数据
          task.accumulatedChunks = [];

          // 判断是否是"降级"中断（慢速降级导致的暂缓，不是真正的取消）
          if (task.demoted) {
            task.status = FileLoadStatus.ABORTED;
            // console.log(
            //   `${FileLoaderManager.LOG_PREFIX} ⏸️ [startDownload] 任务被降级暂缓: ${taskKey}，放回队列等待恢复`,
            // );

            // 保留 waitingCallbacks，放回队列重新排队
            const queueItem = {
              taskKey: task.taskKey,
              url: task.url,
              options: {
                ...task.options,
                // 保存 waitingCallbacks，在重新下载时恢复
                _deferredCallbacks: task.waitingCallbacks,
              } as FileLoadOptions & { _deferredCallbacks?: FileLoadTask['waitingCallbacks'] },
            };

            delete this.tasks[taskKey];
            this.currentDownloading -= 1;

            this.queue.push(queueItem);
            // 按优先级排序队列
            this.queue.sort((a, b) => (b.options.priority || 0) - (a.options.priority || 0));

            // console.log(
            //   `${FileLoaderManager.LOG_PREFIX} 📋 [startDownload] 降级任务已放回队列: ${taskKey}，` +
            //   `当前下载中: ${this.currentDownloading}/${this.maxConcurrent}，排队中: ${this.queue.length}`,
            // );

            // 注意：降级场景下不调用 processQueue()，不从队列取新任务
            // 等待 tryRecoverConcurrency 恢复并发数后再从队列取任务
          } else {
            // 正常中断（用户主动 abort）
            task.status = FileLoadStatus.ABORTED;

            // 通知所有等待的回调（中断错误）
            const abortError = new Error(`下载已中断: ${taskKey}`);
            abortError.name = 'AbortError';
            task.waitingCallbacks.forEach((cb) => cb.reject(abortError));
            task.waitingCallbacks = [];

            delete this.tasks[taskKey];

            // 正常中断后处理队列
            this.processQueue();
          }
        } else {
          this.handleDownloadError(task, error);
        }
      } else {
        this.handleDownloadError(task, new Error(String(error)));
      }

      console.warn(`❌ 下载失败/中断: ${taskKey}`, error);
    }

    return resultPromise;
  }

  /**
   * 创建下载任务
   */
  private createTask(taskKey: string, url: string, options: FileLoadOptions = {}): FileLoadTask {
    return {
      taskKey,
      url,
      status: FileLoadStatus.DOWNLOADING,
      progress: 0,
      data: null,
      error: null,
      downloadPromise: null,
      startTime: Date.now(),
      endTime: null,
      waitingCallbacks: [],
      // chunkListeners: [],
      accumulatedChunks: [],
      receivedBytes: 0,
      slowTimerId: null,
      priority: options.priority || 0,
      options,
      demoted: false,
      timedOut: false,
    };
  }

  /**
   * 处理下载错误
   */
  private handleDownloadError(task: FileLoadTask, error: Error): void {
    task.status = FileLoadStatus.ERROR;
    task.error = error;
    task.endTime = Date.now();
    const duration = task.endTime - task.startTime;
    // console.error(
    //   `${FileLoaderManager.LOG_PREFIX} ❌ [handleDownloadError] 下载出错: ${task.taskKey}，` +
    //   `耗时: ${duration}ms，错误: ${error.message}`,
    // );

    // 清理 chunkListeners 和累积数据
    // task.chunkListeners = [];
    task.accumulatedChunks = [];

    // 通知所有等待的回调
    task.waitingCallbacks.forEach((cb) => cb.reject(error));
    task.waitingCallbacks = [];
    delete this.tasks[task.taskKey];

    // 处理队列中的下一个任务
    this.processQueue();
  }

  /**
   * 处理队列中的下一个任务
   */
  private processQueue(): void {
    this.currentDownloading -= 1;
    // console.log(
    //   `${FileLoaderManager.LOG_PREFIX} 🔄 [processQueue] 处理队列，当前下载中: ${this.currentDownloading}/${this.maxConcurrent}，排队中: ${this.queue.length}`,
    // );

    // 尝试启动队列中的任务，直到达到并发限制
    while (this.queue.length > 0 && this.currentDownloading < this.maxConcurrent) {
      const next = this.queue.shift();
      if (next) {
        console.log(
          `${FileLoaderManager.LOG_PREFIX} ▶️ [processQueue] 从队列取出任务开始下载: ${next.taskKey}，` +
            `剩余排队: ${this.queue.length}`,
        );
        void this.startDownload(next.taskKey, next.url, next.options);
      }
    }
  }

  // ===== 自适应并发控制方法 =====

  /**
   * 处理慢速下载：降低并发数，并将优先级最低的正在下载任务降级到队列中
   *
   * 当某个下载任务超过慢速阈值（3s）时触发：
   * 1. 将 maxConcurrent 减少 1（最低为 1）
   * 2. 找到正在下载的任务中优先级最低的，中断它并放回队列
   * 3. 启动自适应恢复检测定时器
   */
  private handleSlowDownload(slowTaskKey: string): void {
    // 已经降到最低并发数，不再继续降级
    if (this.maxConcurrent <= 1) {
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} 🐢 [handleSlowDownload] 并发数已为 1，无法继续降级`,
      // );
      // 确保恢复检测定时器已启动
      this.startAdaptiveRecoveryCheck();
      return;
    }

    const oldMaxConcurrent = this.maxConcurrent;
    this.maxConcurrent = Math.max(1, this.maxConcurrent - 1);
    // console.log(
    //   `${FileLoaderManager.LOG_PREFIX} 📉 [handleSlowDownload] 检测到慢速下载，降低并发数: ${oldMaxConcurrent} → ${this.maxConcurrent}`,
    // );

    // 找到正在下载的任务中优先级最低的一个（排除触发慢速检测的任务自身）
    this.demoteLowestPriorityTask(slowTaskKey);

    // 启动自适应恢复检测定时器
    this.startAdaptiveRecoveryCheck();
  }

  /**
   * 将正在下载的优先级最低的任务中断并标记为"降级"
   *
   * 只做两件事：1) 标记 task.demoted = true  2) abort 下载
   * 后续由 startDownload 的 catch 块检测 demoted 标记，将任务放回队列
   *
   * @param excludeTaskKey 排除的任务（触发慢速检测的任务自身不应被降级）
   */
  private demoteLowestPriorityTask(excludeTaskKey: string): void {
    // 获取所有正在下载的任务
    const downloadingTasks = Object.values(this.tasks).filter(
      (t) => t.status === FileLoadStatus.DOWNLOADING && t.taskKey !== excludeTaskKey,
    );

    if (downloadingTasks.length === 0) {
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} ℹ️ [demoteLowestPriorityTask] 没有可降级的下载任务`,
      // );
      return;
    }

    // 按优先级升序排序，取优先级最低的
    downloadingTasks.sort((a, b) => a.priority - b.priority);
    const lowestTask = downloadingTasks[0];

    // console.log(
    //   `${FileLoaderManager.LOG_PREFIX} ⏸️ [demoteLowestPriorityTask] 降级任务: ${lowestTask.taskKey}（优先级: ${lowestTask.priority}），` +
    //   `中断下载并等待放回队列`,
    // );

    // 标记为降级，catch 块会据此将任务放回队列而非 reject
    lowestTask.demoted = true;

    // 中断下载（触发 catch 块）
    lowestTask.downloadPromise?.abort(`demoted ${lowestTask.taskKey}`);
  }

  /**
   * 记录已完成任务的耗时到滑动窗口
   */
  private recordCompletedDuration(duration: number): void {
    this.completedDurations.push(duration);
    // 保持滑动窗口大小
    if (this.completedDurations.length > FileLoaderManager.COMPLETED_DURATION_WINDOW) {
      this.completedDurations.shift();
    }
  }

  /**
   * 获取最近完成任务的平均耗时
   */
  private getAverageCompletedDuration(): number {
    if (this.completedDurations.length === 0) return 0;
    const sum = this.completedDurations.reduce((acc, d) => acc + d, 0);
    return sum / this.completedDurations.length;
  }

  /**
   * 尝试恢复并发数
   *
   * 条件：最近完成任务的平均耗时 < 慢速阈值
   * 动作：将 maxConcurrent 增加 1（不超过 userMaxConcurrent），并从队列中取任务执行
   */
  private tryRecoverConcurrency(): void {
    // 如果已恢复到用户指定的最大并发数，停止恢复检测
    if (this.maxConcurrent >= this.userMaxConcurrent) {
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} ✅ [tryRecoverConcurrency] 并发数已恢复到用户指定上限: ${this.userMaxConcurrent}`,
      // );
      this.stopAdaptiveRecoveryCheck();
      return;
    }

    // 至少需要有一定数量的样本才进行判断
    if (this.completedDurations.length < 2) {
      return;
    }

    const avgDuration = this.getAverageCompletedDuration();
    // console.log(
    //   `${FileLoaderManager.LOG_PREFIX} 📊 [tryRecoverConcurrency] 最近 ${this.completedDurations.length} 个任务平均耗时: ${avgDuration.toFixed(0)}ms，` +
    //   `阈值: ${FileLoaderManager.SLOW_THRESHOLD_MS}ms，当前并发数: ${this.maxConcurrent}/${this.userMaxConcurrent}`,
    // );

    if (avgDuration < FileLoaderManager.SLOW_THRESHOLD_MS) {
      const oldMaxConcurrent = this.maxConcurrent;
      this.maxConcurrent = Math.min(this.maxConcurrent + 1, this.userMaxConcurrent);
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} 📈 [tryRecoverConcurrency] 平均耗时低于阈值，恢复并发数: ${oldMaxConcurrent} → ${this.maxConcurrent}`,
      // );

      // 从队列中取出优先级最高的任务执行
      if (this.queue.length > 0 && this.currentDownloading < this.maxConcurrent) {
        const next = this.queue.shift();
        if (next) {
          // console.log(
          //   `${FileLoaderManager.LOG_PREFIX} ▶️ [tryRecoverConcurrency] 从队列恢复任务: ${next.taskKey}，` +
          //   `剩余排队: ${this.queue.length}`,
          // );
          void this.startDownload(next.taskKey, next.url, next.options);
        }
      }

      // 如果已恢复到上限，停止检测
      if (this.maxConcurrent >= this.userMaxConcurrent) {
        this.stopAdaptiveRecoveryCheck();
      }
    }
  }

  /**
   * 启动自适应恢复检测定时器
   * 定期检查最近完成任务的平均耗时，当条件满足时逐步恢复并发数
   */
  private startAdaptiveRecoveryCheck(): void {
    if (this.adaptiveCheckTimerId !== null) {
      return; // 已经在运行
    }
    // console.log(
    //   `${FileLoaderManager.LOG_PREFIX} 🔄 [startAdaptiveRecoveryCheck] 启动自适应恢复检测，间隔: ${FileLoaderManager.ADAPTIVE_CHECK_INTERVAL_MS}ms`,
    // );
    this.adaptiveCheckTimerId = setInterval(() => {
      this.tryRecoverConcurrency();
    }, FileLoaderManager.ADAPTIVE_CHECK_INTERVAL_MS);
  }

  /**
   * 停止自适应恢复检测定时器
   */
  private stopAdaptiveRecoveryCheck(): void {
    if (this.adaptiveCheckTimerId !== null) {
      clearInterval(this.adaptiveCheckTimerId);
      this.adaptiveCheckTimerId = null;
      // console.log(
      //   `${FileLoaderManager.LOG_PREFIX} ⏹️ [stopAdaptiveRecoveryCheck] 停止自适应恢复检测`,
      // );
    }
  }
}

// 导出单例实例（默认并发数为 6）
export const fileLoaderManager = new FileLoaderManager(4);

/**
 * 创建自定义配置的文件加载管理器
 * @param maxConcurrent 最大并发下载数
 * @returns FileLoaderManager 实例
 */
export function createFileLoaderManager(maxConcurrent: number): FileLoaderManager {
  return new FileLoaderManager(maxConcurrent);
}
