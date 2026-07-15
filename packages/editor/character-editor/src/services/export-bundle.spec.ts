import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildAnimMetaFile,
  buildDracoTransformOptions,
  estimateCompressionRatio,
  exportTargetGlb,
  exportTargetModel,
  normalizeDracoCustomOptions,
} from './export-bundle';
import { serializeModelWithDraco } from './gltf-transform-io';
import { threePreview } from './three-preview';
import type { ClipEntry, ImportedFile } from '../types/project';

vi.mock('./gltf-transform-io', () => ({
  serializeModelWithDraco: vi.fn(),
}));

vi.mock('./three-preview', () => ({
  threePreview: {
    exportMergedModelBuffer: vi.fn(),
  },
}));


function createClipEntry(overrides: Partial<ClipEntry> = {}): ClipEntry {
  return {
    id: 'file-1::idle::0',
    fileId: 'file-1',
    originalName: 'idle',
    currentName: 'idle_loop',
    duration: 1.2,
    frameCount: 36,
    meta: {
      name: 'idle_loop',
      authoredSpeedMps: 0,
      minScale: 0.8,
      maxScale: 1.2,
      defaultScale: 1,
      gait: 'idle',
      loop: true,
    },
    computedMeta: {
      name: 'idle_loop',
      authoredSpeedMps: 0,
      minScale: 0.8,
      maxScale: 1.2,
      defaultScale: 1,
      gait: 'idle',
      loop: true,
    },
    morphValidation: { channels: [] },
    ...overrides,
  };
}

function createTargetFile(overrides: Partial<ImportedFile> = {}): ImportedFile {
  return {
    id: 'file-1',
    name: 'hero.glb',
    size: 4,
    isTarget: true,
    dracoCompressed: false,
    meshVertexCount: 0,
    jointCount: 0,
    animationCount: 1,
    arrayBuffer: new Uint8Array([1, 2, 3, 4]).buffer,
    ...overrides,
  };
}

describe('export-bundle', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const createObjectURLMock = vi.fn(() => 'blob:mock-url');
  const revokeObjectURLMock = vi.fn();
  const serializeModelWithDracoMock = vi.mocked(serializeModelWithDraco);
  const exportMergedModelBufferMock = vi.mocked(threePreview.exportMergedModelBuffer);


  beforeEach(() => {
    createObjectURLMock.mockClear();
    revokeObjectURLMock.mockClear();
    serializeModelWithDracoMock.mockReset();
    exportMergedModelBufferMock.mockReset();
    exportMergedModelBufferMock.mockResolvedValue(null);


    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectURLMock,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectURLMock,
    });
  });

  afterEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: originalCreateObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: originalRevokeObjectURL,
    });
    vi.restoreAllMocks();
  });

  it('buildAnimMetaFile 使用 currentName 生成 clips', () => {
    const meta = buildAnimMetaFile('hero.glb', [createClipEntry()]);

    expect(meta.source).toBe('hero.glb');
    expect(meta.version).toBe('1.0.0');
    expect(meta.clips[0].name).toBe('idle_loop');
  });

  it('normalizeDracoCustomOptions 会规范化边界值', () => {
    const normalized = normalizeDracoCustomOptions({
      method: 'sequential',
      quantizePosition: 99,
      quantizeNormal: -1,
      quantizeTexcoord: 11.7,
      quantizeColor: Number.NaN,
      quantizeGeneric: 16,
      encodeSpeed: 25,
    });

    expect(normalized.method).toBe('sequential');
    expect(normalized.quantizePosition).toBe(16);
    expect(normalized.quantizeNormal).toBe(1);
    expect(normalized.quantizeTexcoord).toBe(12);
    expect(normalized.quantizeColor).toBe(1);
    expect(normalized.quantizeGeneric).toBe(16);
    expect(normalized.encodeSpeed).toBe(10);
  });

  it('estimateCompressionRatio 在 custom 下返回有效比例', () => {
    const ratio = estimateCompressionRatio('custom', {
      method: 'edgebreaker',
      quantizePosition: 12,
      quantizeNormal: 10,
      quantizeTexcoord: 10,
      quantizeColor: 8,
      quantizeGeneric: 10,
      encodeSpeed: 4,
    });

    expect(ratio).toBeGreaterThanOrEqual(0.35);
    expect(ratio).toBeLessThanOrEqual(0.92);
  });

  it('buildDracoTransformOptions 为 custom 生成真实 draco 参数', () => {
    expect(
      buildDracoTransformOptions('custom', {
        method: 'sequential',
        quantizePosition: 15,
        quantizeNormal: 8,
        quantizeTexcoord: 9,
        quantizeColor: 7,
        quantizeGeneric: 11,
        encodeSpeed: 3,
      }),
    ).toMatchObject({
      method: 'sequential',
      quantizePosition: 15,
      quantizeNormal: 8,
      quantizeTexcoord: 9,
      quantizeColor: 7,
      quantizeGeneric: 11,
      encodeSpeed: 3,
      decodeSpeed: 5,
      quantizationVolume: 'mesh',
    });
  });

  it('exportTargetGlb 透传 draco 参数并导出 glb 与 anim-meta', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    serializeModelWithDracoMock.mockResolvedValue([
      {
        fileName: 'hero.glb',
        bytes: new Uint8Array([1, 2, 3]),
        mimeType: 'model/gltf-binary',
      },
    ]);

    const result = await exportTargetGlb({
      targetFile: createTargetFile(),
      clips: [createClipEntry()],
      dracoPreset: 'custom',
      dracoCustomOptions: {
        method: 'sequential',
        quantizePosition: 15,
        quantizeNormal: 8,
        quantizeTexcoord: 9,
        quantizeColor: 7,
        quantizeGeneric: 11,
        encodeSpeed: 3,
      },
      includeAnimMeta: true,
    });


    expect(exportMergedModelBufferMock).toHaveBeenCalledWith('file-1', ['idle_loop']);
    expect(serializeModelWithDracoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: 'hero.glb',
        format: 'glb',
        dracoPreset: 'custom',
        dracoCustomOptions: expect.objectContaining({
          method: 'sequential',
          quantizePosition: 15,
          quantizeNormal: 8,
          quantizeTexcoord: 9,
          quantizeColor: 7,
          quantizeGeneric: 11,
          encodeSpeed: 3,
        }),
      }),
    );

    expect(result.artifactBytes).toBe(3);
    expect(result.animMetaBytes).toBeGreaterThan(0);
    expect(result.downloadBytes).toBeGreaterThan(result.artifactBytes);
    expect(result.artifactCount).toBe(2);
    expect(createObjectURLMock).toHaveBeenCalledTimes(2);
    expect(revokeObjectURLMock).toHaveBeenCalledTimes(2);
    expect(clickSpy).toHaveBeenCalledTimes(2);
  });


  it('exportTargetModel 支持导出 gltf 及资源文件', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    serializeModelWithDracoMock.mockResolvedValue([
      {
        fileName: 'hero.gltf',
        bytes: new TextEncoder().encode('{"asset":{"version":"2.0"}}'),
        mimeType: 'model/gltf+json',
      },
      {
        fileName: 'hero.bin',
        bytes: new Uint8Array([1, 2, 3]),
        mimeType: 'application/octet-stream',
      },
    ]);

    const result = await exportTargetModel({
      targetFile: createTargetFile({ name: 'hero.glb' }),
      clips: [createClipEntry()],
      dracoPreset: 'medium',
      includeAnimMeta: true,
      format: 'gltf',
    });


    expect(exportMergedModelBufferMock).toHaveBeenCalledWith('file-1', ['idle_loop']);
    expect(serializeModelWithDracoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: 'hero.glb',
        format: 'gltf',
        dracoPreset: 'medium',
      }),
    );

    expect(result.artifactBytes).toBe(new TextEncoder().encode('{"asset":{"version":"2.0"}}').byteLength + 3);
    expect(result.animMetaBytes).toBeGreaterThan(0);
    expect(result.downloadBytes).toBeGreaterThan(result.artifactBytes);
    expect(result.artifactCount).toBe(3);
    expect(createObjectURLMock).toHaveBeenCalledTimes(3);
    expect(revokeObjectURLMock).toHaveBeenCalledTimes(3);
    expect(clickSpy).toHaveBeenCalledTimes(3);
  });

});
