import { describe, it, expect } from 'vitest';
import {
  supportedInputExts,
  transformOutputExts,
  lodInputExts,
  lodOutputFormats,
  formatBytes,
  basename,
  extensionOf,
  outputFilename,
  mimeForName
} from './format';

/* ============================================================
 * 常量完整性校验
 * ============================================================ */
describe('Format constants', () => {
  it('supportedInputExts 应包含所有已知输入格式', () => {
    expect(supportedInputExts).toContain('ply');
    expect(supportedInputExts).toContain('splat');
    expect(supportedInputExts).toContain('spz');
    expect(supportedInputExts).toContain('compressed.ply');
    expect(supportedInputExts).toContain('meta.json');
    expect(supportedInputExts).toContain('sog');
    expect(supportedInputExts).toContain('ksplat');
    expect(supportedInputExts).toContain('lcc');
  });

  it('transformOutputExts 应包含所有输出格式', () => {
    expect(transformOutputExts).toContain('ply');
    expect(transformOutputExts).toContain('glb');
    expect(transformOutputExts).toContain('html');
    expect(transformOutputExts).toContain('csv');
  });

  it('lodInputExts 应为 ply 和 spz', () => {
    expect(lodInputExts).toEqual(['ply', 'spz']);
  });

  it('lodOutputFormats 应包含 rad 系列和 spz 系列', () => {
    expect(lodOutputFormats).toContain('rad');
    expect(lodOutputFormats).toContain('rad-chunked');
    expect(lodOutputFormats).toContain('spz');
    expect(lodOutputFormats).toContain('spz-chunked');
  });
});

/* ============================================================
 * formatBytes
 * ============================================================ */
describe('formatBytes', () => {
  it('0 bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
  });

  it('小于 1 KB', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1)).toBe('1 B');
  });

  it('KB 范围', () => {
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10240)).toBe('10 KB');
  });

  it('MB 范围', () => {
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
    expect(formatBytes(5.5 * 1024 * 1024)).toBe('5.5 MB');
    expect(formatBytes(100 * 1024 * 1024)).toBe('100 MB');
  });

  it('GB 范围', () => {
    expect(formatBytes(1024 * 1024 * 1024)).toBe('1.0 GB');
    expect(formatBytes(2.5 * 1024 * 1024 * 1024)).toBe('2.5 GB');
  });

  it('非有限值返回 -', () => {
    expect(formatBytes(NaN)).toBe('-');
    expect(formatBytes(Infinity)).toBe('-');
    expect(formatBytes(-Infinity)).toBe('-');
  });
});

/* ============================================================
 * basename
 * ============================================================ */
describe('basename', () => {
  it('普通文件名', () => {
    expect(basename('model.ply')).toBe('model');
    expect(basename('scene.splat')).toBe('scene');
  });

  it('带路径的文件名', () => {
    expect(basename('path/to/model.spz')).toBe('model');
    expect(basename('C:\\Users\\demo\\file.ply')).toBe('file');
  });

  it('compressed.ply 特殊处理', () => {
    expect(basename('model.compressed.ply')).toBe('model');
    expect(basename('path/to/scene.compressed.ply')).toBe('scene');
  });

  it('meta.json 特殊处理', () => {
    expect(basename('scene/meta.json')).toBe('scene');
    expect(basename('meta.json')).toBe('scene');
  });

  it('无扩展名', () => {
    expect(basename('filename')).toBe('filename');
  });

  it('多个点的文件名', () => {
    expect(basename('my.model.v2.ply')).toBe('my.model.v2');
  });
});

/* ============================================================
 * extensionOf
 * ============================================================ */
describe('extensionOf', () => {
  it('普通扩展名', () => {
    expect(extensionOf('model.ply')).toBe('ply');
    expect(extensionOf('file.spz')).toBe('spz');
    expect(extensionOf('file.glb')).toBe('glb');
  });

  it('compressed.ply 特殊识别', () => {
    expect(extensionOf('model.compressed.ply')).toBe('compressed.ply');
  });

  it('meta.json 特殊识别', () => {
    expect(extensionOf('scene/meta.json')).toBe('meta.json');
  });

  it('大小写不敏感', () => {
    expect(extensionOf('MODEL.PLY')).toBe('ply');
    expect(extensionOf('scene.COMPRESSED.PLY')).toBe('compressed.ply');
  });

  it('带 query/hash 参数的 URL', () => {
    expect(extensionOf('https://example.com/model.spz?v=1')).toBe('spz');
    expect(extensionOf('file.ply#section')).toBe('ply');
  });

  it('无扩展名返回空字符串', () => {
    expect(extensionOf('filename')).toBe('');
    expect(extensionOf('/path/noext')).toBe('');
  });
});

/* ============================================================
 * outputFilename
 * ============================================================ */
describe('outputFilename', () => {
  it('普通格式转换', () => {
    expect(outputFilename('model.ply', 'spz')).toBe('model.spz');
    expect(outputFilename('scene.splat', 'glb')).toBe('scene.glb');
  });

  it('meta.json 输出格式', () => {
    expect(outputFilename('model.ply', 'meta.json')).toBe('model/meta.json');
  });

  it('空 basename 降级为 output', () => {
    expect(outputFilename('', 'spz')).toBe('output.spz');
  });
});

/* ============================================================
 * mimeForName
 * ============================================================ */
describe('mimeForName', () => {
  it('HTML', () => {
    expect(mimeForName('viewer.html')).toBe('text/html;charset=utf-8');
  });

  it('CSV', () => {
    expect(mimeForName('stats.csv')).toBe('text/csv;charset=utf-8');
  });

  it('JSON / meta.json', () => {
    expect(mimeForName('data.json')).toBe('application/json');
    expect(mimeForName('scene/meta.json')).toBe('application/json');
  });

  it('ZIP', () => {
    expect(mimeForName('output.zip')).toBe('application/zip');
  });

  it('二进制文件默认 octet-stream', () => {
    expect(mimeForName('model.ply')).toBe('application/octet-stream');
    expect(mimeForName('scene.spz')).toBe('application/octet-stream');
    expect(mimeForName('output.rad')).toBe('application/octet-stream');
  });
});
