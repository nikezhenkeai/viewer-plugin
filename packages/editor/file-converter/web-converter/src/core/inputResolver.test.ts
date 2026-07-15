import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resolveLocalFiles, resolveUrl, getLargeFileWarnings } from './inputResolver';
import type { InputFile } from './types';

/* ============================================================
 * resolveLocalFiles
 * ============================================================ */
describe('resolveLocalFiles', () => {
  it('将 File 对象转为 InputFile 数组', async () => {
    const mockFile = new File([new Uint8Array([1, 2, 3])], 'test.ply', { type: 'application/octet-stream' });
    const result = await resolveLocalFiles([mockFile]);

    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('test.ply');
    expect(result[0].source).toBe('local');
    expect(result[0].size).toBe(3);
    expect(result[0].data.byteLength).toBe(3);
  });

  it('多个文件都能正确解析', async () => {
    const files = [
      new File([new Uint8Array(10)], 'a.splat'),
      new File([new Uint8Array(20)], 'b.spz')
    ];
    const result = await resolveLocalFiles(files);

    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('a.splat');
    expect(result[0].size).toBe(10);
    expect(result[1].name).toBe('b.spz');
    expect(result[1].size).toBe(20);
  });

  it('使用 webkitRelativePath（如果存在）', async () => {
    const file = new File([new Uint8Array(5)], 'model.ply');
    Object.defineProperty(file, 'webkitRelativePath', { value: 'folder/model.ply' });
    const result = await resolveLocalFiles([file]);
    expect(result[0].name).toBe('folder/model.ply');
  });
});

/* ============================================================
 * resolveUrl
 * ============================================================ */
describe('resolveUrl', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('成功下载 URL 文件', async () => {
    const mockData = new ArrayBuffer(100);
    (fetch as any).mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(mockData)
    });

    const result = await resolveUrl('https://example.com/model.spz');

    expect(result.name).toBe('model.spz');
    expect(result.source).toBe('url');
    expect(result.sourceUrl).toBe('https://example.com/model.spz');
    expect(result.size).toBe(100);
    expect(result.data).toBe(mockData);
  });

  it('带路径的 URL 正确提取文件名', async () => {
    (fetch as any).mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(10))
    });

    const result = await resolveUrl('https://cdn.example.com/assets/scenes/garden.ply');
    expect(result.name).toBe('garden.ply');
  });

  it('URL 编码的文件名能正确解码', async () => {
    (fetch as any).mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(5))
    });

    const result = await resolveUrl('https://example.com/%E6%A8%A1%E5%9E%8B.spz');
    expect(result.name).toBe('模型.spz');
  });

  it('下载失败抛出错误', async () => {
    (fetch as any).mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found'
    });

    await expect(resolveUrl('https://example.com/missing.ply'))
      .rejects.toThrow('URL 下载失败：404 Not Found');
  });

  it('无效 URL 抛出错误', async () => {
    await expect(resolveUrl('not-a-url')).rejects.toThrow();
  });
});

/* ============================================================
 * getLargeFileWarnings
 * ============================================================ */
describe('getLargeFileWarnings', () => {
  const MB = 1024 * 1024;

  it('小文件不产生警告', () => {
    const files: InputFile[] = [
      { name: 'small.ply', data: new ArrayBuffer(10 * MB), source: 'local', size: 10 * MB }
    ];
    expect(getLargeFileWarnings(files)).toHaveLength(0);
  });

  it('大于 500 MB 产生警告', () => {
    const files: InputFile[] = [
      { name: 'huge.ply', data: new ArrayBuffer(0), source: 'local', size: 501 * MB }
    ];
    const warnings = getLargeFileWarnings(files);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('huge.ply');
    expect(warnings[0]).toContain('500 MB');
  });

  it('恰好 500 MB 不警告', () => {
    const files: InputFile[] = [
      { name: 'exact.ply', data: new ArrayBuffer(0), source: 'local', size: 500 * MB }
    ];
    expect(getLargeFileWarnings(files)).toHaveLength(0);
  });

  it('多个大文件返回多条警告', () => {
    const files: InputFile[] = [
      { name: 'a.ply', data: new ArrayBuffer(0), source: 'local', size: 600 * MB },
      { name: 'b.ply', data: new ArrayBuffer(0), source: 'local', size: 10 * MB },
      { name: 'c.splat', data: new ArrayBuffer(0), source: 'local', size: 800 * MB }
    ];
    const warnings = getLargeFileWarnings(files);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('a.ply');
    expect(warnings[1]).toContain('c.splat');
  });
});
