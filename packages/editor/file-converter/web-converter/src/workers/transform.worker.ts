import { GraphicsDevice, Vec3, WebgpuGraphicsDevice } from 'playcanvas';
import {
  getInputFormat,
  getOutputFormat,
  logger,
  MemoryFileSystem,
  MemoryReadFileSystem,
  processDataTable,
  readFile,
  writeFile,
  type DeviceCreator,
  type LogEvent,
  type Options,
  type ProcessAction
} from '@playcanvas/splat-transform';
import { basename, outputFilename } from '../core/format';
import type { TransformJobPayload, OutputFile } from '../core/types';

// PlayCanvas WebgpuGraphicsDevice uses `window.navigator.gpu` internally.
// In a Worker context there is no `window`, so we shim it with `self`.
if (typeof window === 'undefined') {
  (globalThis as any).window = self;
}

// PlayCanvas may reference document.createElement for canvas operations;
// provide a minimal stub that returns an OffscreenCanvas.
if (typeof document === 'undefined') {
  (globalThis as any).document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') return new OffscreenCanvas(1024, 512);
      return {};
    }
  };
}

// PlayCanvas uses window.matchMedia for HDR detection — stub to always return no-match.
if (typeof (globalThis as any).matchMedia === 'undefined') {
  (globalThis as any).matchMedia = () => ({ matches: false, addEventListener: () => {} });
}

/**
 * Lazily creates a WebGPU GraphicsDevice inside the Worker using OffscreenCanvas.
 * This is needed for GPU-accelerated k-means clustering during SOG SH compression.
 * Falls back to undefined (CPU path) if WebGPU is not available.
 */
let cachedDevice: GraphicsDevice | undefined;
const createDeviceForWorker: DeviceCreator = async () => {
  if (cachedDevice) return cachedDevice;

  const webGpuNavigator = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { gpu?: unknown });
  if (!webGpuNavigator?.gpu) {
    throw new Error('WebGPU is not available in this Worker environment');
  }

  const canvas = new OffscreenCanvas(1024, 512);
  const device = new WebgpuGraphicsDevice(canvas as unknown as HTMLCanvasElement, {
    antialias: false,
    depth: false,
    stencil: false
  });
  await device.createDevice();
  cachedDevice = device;
  return device;
};

const postLog = (level: 'info' | 'warn' | 'error' | 'debug' | 'progress', text: string) => self.postMessage({ type: 'log', payload: { level, text } });
const postProgress = (value: number, label: string) => self.postMessage({ type: 'progress', payload: { value, label } });

logger.setVerbosity('normal');
logger.setRenderer({
  handle(event: LogEvent) {
    if (event.kind === 'message') postLog(event.level, event.text);
    else if (event.kind === 'output') postLog('info', event.text);
    else if (event.kind === 'barTick') {
      const pct = event.total > 0 ? Math.round((event.current / event.total) * 100) : 0;
      postProgress(Math.min(95, Math.max(8, pct)), `${event.name} ${pct}%`);
    } else if (event.kind === 'scopeStart') postLog('info', `开始：${event.name}`);
    else if (event.kind === 'scopeEnd') postLog(event.failed ? 'error' : 'info', `完成：${event.name} (${Math.round(event.durationMs)}ms)`);
  }
});

function parseVec3(text?: string): Vec3 | undefined {
  if (!text) return undefined;
  const parts = text.split(',').map((item) => Number(item.trim()));
  if (parts.length !== 3 || parts.some((value) => !Number.isFinite(value))) {
    throw new Error(`Vec3 参数格式错误：${text}，应为 x,y,z`);
  }
  return new Vec3(parts[0], parts[1], parts[2]);
}

function createOptions(payload: TransformJobPayload): Options {
  return {
    iterations: payload.params.iterations,
    lodSelect: [],
    unbundled: payload.params.unbundledHtml,
    lodChunkCount: 512,
    lodChunkExtent: 16,
    spzVersion: payload.params.spzVersion
  };
}

function buildActions(payload: TransformJobPayload): ProcessAction[] {
  const { actions } = payload.params;
  const result: ProcessAction[] = [];
  const translate = parseVec3(actions.translate);
  const rotate = parseVec3(actions.rotate);
  if (translate) result.push({ kind: 'translate', value: translate });
  if (rotate) result.push({ kind: 'rotate', value: rotate });
  if (actions.scale && actions.scale !== 1) result.push({ kind: 'scale', value: actions.scale });
  if (actions.filterNaN) result.push({ kind: 'filterNaN' });
  if (actions.filterHarmonics != null) result.push({ kind: 'filterBands', value: actions.filterHarmonics });
  if (actions.decimate) {
    const text = actions.decimate.trim();
    if (text.endsWith('%')) result.push({ kind: 'decimate', count: null, percent: Number(text.slice(0, -1)) });
    else result.push({ kind: 'decimate', count: Number(text), percent: null });
  }
  if (actions.mortonOrder) result.push({ kind: 'mortonOrder' });
  if (actions.summary) result.push({ kind: 'summary' });
  return result;
}

self.onmessage = async (event: MessageEvent<TransformJobPayload>) => {
  try {
    const payload = event.data;
    if (payload.files.length === 0) throw new Error('请先选择至少一个输入文件。');
    postProgress(5, '准备读取输入');
    const actions = buildActions(payload);
    const outputs: OutputFile[] = [];

    for (let fileIndex = 0; fileIndex < payload.files.length; fileIndex += 1) {
      const file = payload.files[fileIndex];
      postLog('info', `[${fileIndex + 1}/${payload.files.length}] 读取 ${file.name}`);
      const readFs = new MemoryReadFileSystem();
      readFs.set(file.name, new Uint8Array(file.data));
      const options = createOptions(payload);
      const inputFormat = getInputFormat(file.name);
      const tables = await readFile({ filename: file.name, inputFormat, options, params: [], fileSystem: readFs });
      postProgress(30, `已读取 ${file.name}`);

      for (let tableIndex = 0; tableIndex < tables.length; tableIndex += 1) {
        const sourceTable = tables[tableIndex];
        const dataTable = actions.length > 0 ? await processDataTable(sourceTable, actions) : sourceTable;
        const outName = outputFilename(tableIndex > 0 ? `${file.name}-${tableIndex}` : file.name, payload.params.outputExt);
        const writeOptions = createOptions(payload);
        const outputFormat = getOutputFormat(outName, writeOptions);
        const writeFs = new MemoryFileSystem();
        postProgress(62, `写出 ${outName}`);
        await writeFile({ filename: outName, outputFormat, dataTable, options: writeOptions, createDevice: createDeviceForWorker }, writeFs);
        // 多文件时按输入文件名创建子文件夹，避免产物冲突
        const folder = payload.files.length > 1 ? `${basename(file.name)}/` : '';
        for (const [name, data] of writeFs.results.entries()) outputs.push({ name: `${folder}${name}`, data });
      }
    }

    postProgress(100, '转换完成');
    self.postMessage({ type: 'done', payload: { files: outputs, summary: `生成 ${outputs.length} 个文件` } });
  } catch (error) {
    logger.unwindAll?.(true);
    self.postMessage({ type: 'error', payload: { message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined } });
  }
};
