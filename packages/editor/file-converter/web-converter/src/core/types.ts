/**
 * @module types
 * @description 全局类型定义。所有模块共享的接口和类型别名。
 */

/** 文件来源类型 */
export type InputSource = 'local' | 'url';

/** 任务执行状态 */
export type JobStatus = 'idle' | 'running' | 'done' | 'error' | 'cancelled';

/** 日志级别 */
export type LogLevel = 'info' | 'warn' | 'error' | 'debug' | 'progress';

/** 输入文件数据结构 */
export interface InputFile {
  /** 文件名（含路径前缀） */
  name: string;
  /** 文件二进制数据 */
  data: ArrayBuffer;
  /** 来源类型：本地选择 or URL 下载 */
  source: InputSource;
  /** 若来源为 URL，保存原始地址 */
  sourceUrl?: string;
  /** 文件大小（字节） */
  size: number;
}

/** 输出文件数据结构 */
export interface OutputFile {
  /** 输出文件名（可含路径前缀如 `folder/file.ext`） */
  name: string;
  /** 文件二进制数据 */
  data: Uint8Array;
  /** 可选 MIME 类型 */
  mimeType?: string;
}

/** 日志条目 */
export interface LogEntry {
  id: string;
  level: LogLevel;
  text: string;
  time: string;
}

/** 进度状态 */
export interface ProgressState {
  /** 0-100 进度百分比 */
  value: number;
  /** 进度描述文本 */
  label: string;
}

export interface TransformActionValues {
  translate?: string;
  rotate?: string;
  scale?: number;
  filterHarmonics?: 0 | 1 | 2 | 3;
  filterNaN?: boolean;
  decimate?: string;
  mortonOrder?: boolean;
  summary?: boolean;
}

export interface TransformParams {
  outputExt: string;
  iterations: number;
  spzVersion: 3 | 4;
  unbundledHtml: boolean;
  actions: TransformActionValues;
}

export interface LodParams {
  algorithm: 'quick' | 'quality' | 'tiny' | 'bhatt';
  base: number;
  outputFormat: 'rad' | 'rad-chunked' | 'spz' | 'spz-chunked';
  maxSh: number;
  skipValidate: boolean;
  inflate: boolean;
}

export interface JobDoneMessage {
  type: 'done';
  payload: { files: OutputFile[]; summary?: string };
}

export interface JobLogMessage {
  type: 'log';
  payload: { level: LogLevel; text: string };
}

export interface JobProgressMessage {
  type: 'progress';
  payload: ProgressState;
}

export interface JobErrorMessage {
  type: 'error';
  payload: { message: string; stack?: string };
}

export type WorkerToMainMessage = JobDoneMessage | JobLogMessage | JobProgressMessage | JobErrorMessage;

export interface TransformJobPayload {
  files: InputFile[];
  params: TransformParams;
}

export interface LodJobPayload {
  files: InputFile[];
  params: LodParams;
}
