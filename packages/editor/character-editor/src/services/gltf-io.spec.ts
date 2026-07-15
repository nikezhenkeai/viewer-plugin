/**
 * @changelog
 * - v1.0.0 新增：gltf-io 文件读取与元信息嗅探测试
 * - 关联：REQ feat-character-editor，TECH stage-2-load-preview §3.1
 * /@changelog
 *
 * @author DannyCheung
 */
/// <reference types="vitest/globals" />

import { readGltfFile, readGltfFiles } from '../services/gltf-io';

function makeFile(name: string, content: ArrayBuffer | string, type = ''): File {
  const buffer = typeof content === 'string' ? new TextEncoder().encode(content).buffer : content;
  return new File([buffer], name, { type });
}

function makeGlbBuffer(extraJson = '{}'): ArrayBuffer {
  // 构造最小 GLB 头：magic="glTF" + version=2 + total length，再附加 chunk 0 (JSON)。
  const json = new TextEncoder().encode(extraJson);
  const headerLen = 12;
  const chunkHeaderLen = 8;
  const totalLen = headerLen + chunkHeaderLen + json.length;
  const buffer = new ArrayBuffer(totalLen);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, json.length, true);
  view.setUint32(16, 0x4e4f534a, true); // 'JSON'
  new Uint8Array(buffer, 20).set(json);
  return buffer;
}

describe('readGltfFile', () => {
  it('能识别 GLB 头并产出 ArrayBuffer', async () => {
    const buf = makeGlbBuffer('{"asset":{"version":"2.0"}}');
    const file = makeFile('hero.glb', buf, 'model/gltf-binary');

    const result = await readGltfFile(file);

    expect(result.fileName).toBe('hero.glb');
    expect(result.size).toBe(file.size);
    expect(result.isBinaryGlb).toBe(true);
    expect(result.dracoCompressed).toBe(false);
    expect(result.arrayBuffer.byteLength).toBe(file.size);
  });

  it('扫描到 KHR_draco_mesh_compression 时标记为 dracoCompressed', async () => {
    const json = '{"extensionsUsed":["KHR_draco_mesh_compression"]}';
    const file = makeFile('compressed.gltf', json, 'model/gltf+json');

    const result = await readGltfFile(file);

    expect(result.isBinaryGlb).toBe(false);
    expect(result.dracoCompressed).toBe(true);
  });
});

describe('readGltfFiles', () => {
  it('过滤非 gltf/glb 扩展名', async () => {
    const valid = makeFile('a.glb', makeGlbBuffer(), 'model/gltf-binary');
    const invalid = makeFile('readme.txt', 'hello');

    const out = await readGltfFiles([valid, invalid]);

    expect(out).toHaveLength(1);
    expect(out[0].fileName).toBe('a.glb');
  });
});
