import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { downloadOutput, normalizeOutputFiles } from './download';
import type { OutputFile } from './types';

/* ============================================================
 * normalizeOutputFiles — 纯函数测试
 * ============================================================ */
describe('normalizeOutputFiles', () => {
  it('Uint8Array 保持不变', () => {
    const data = new Uint8Array([1, 2, 3]);
    const result = normalizeOutputFiles([{ name: 'a.bin', data }]);
    expect(result[0].data).toBe(data);
  });

  it('非 Uint8Array 转为 Uint8Array', () => {
    // 模拟从 Worker postMessage 后 data 变成普通 object 的场景
    const data = { 0: 1, 1: 2, length: 2 } as unknown as Uint8Array;
    const result = normalizeOutputFiles([{ name: 'b.bin', data }]);
    expect(result[0].data).toBeInstanceOf(Uint8Array);
  });

  it('保留文件名和 mimeType', () => {
    const files: OutputFile[] = [
      { name: 'test.spz', data: new Uint8Array([0]), mimeType: 'application/octet-stream' }
    ];
    const result = normalizeOutputFiles(files);
    expect(result[0].name).toBe('test.spz');
    expect(result[0].mimeType).toBe('application/octet-stream');
  });
});

/* ============================================================
 * downloadOutput — 浏览器下载行为测试
 * ============================================================ */
describe('downloadOutput', () => {
  let appendedAnchors: HTMLAnchorElement[];
  let revokedUrls: string[];

  beforeEach(() => {
    appendedAnchors = [];
    revokedUrls = [];

    // Mock URL.createObjectURL / revokeObjectURL
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn((url: string) => revokedUrls.push(url))
    });

    // Mock document.body.appendChild
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      appendedAnchors.push(node as HTMLAnchorElement);
      return node;
    });

    // Mock anchor click and remove
    HTMLAnchorElement.prototype.click = vi.fn();
    HTMLAnchorElement.prototype.remove = vi.fn();

    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('空文件列表不触发下载', () => {
    downloadOutput([]);
    expect(appendedAnchors).toHaveLength(0);
  });

  it('单文件直接下载（不打 ZIP）', () => {
    const file: OutputFile = {
      name: 'model.spz',
      data: new Uint8Array([1, 2, 3])
    };
    downloadOutput([file]);
    expect(appendedAnchors).toHaveLength(1);
    expect(appendedAnchors[0].download).toBe('model.spz');
  });

  it('多文件打 ZIP 下载', () => {
    const files: OutputFile[] = [
      { name: 'a/a.spz', data: new Uint8Array([1]) },
      { name: 'b/b.spz', data: new Uint8Array([2]) }
    ];
    downloadOutput(files, 'splat-output');
    expect(appendedAnchors).toHaveLength(1);
    expect(appendedAnchors[0].download).toBe('splat-output.zip');
  });

  it('下载后延迟释放 Object URL', () => {
    const file: OutputFile = {
      name: 'test.bin',
      data: new Uint8Array([0])
    };
    downloadOutput([file]);
    expect(revokedUrls).toHaveLength(0);
    vi.advanceTimersByTime(1100);
    expect(revokedUrls).toContain('blob:mock-url');
  });
});
