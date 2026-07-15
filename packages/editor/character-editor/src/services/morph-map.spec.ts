/**
 * @changelog
 * - v2.0.0 重构：测试改为验证 glTF 原始 morph target 绑定，不再覆盖硬编码别名映射
 * - v1.1.0 新增：预设表情别名增强与多索引绑定测试
 * - v1.0.0 新增：morph-map 别名映射与绑定构建测试
 * - 关联：REQ feat-character-editor，TECH stage-2-load-preview §3.4.1
 * /@changelog
 *
 * @author DannyCheung
 */
/// <reference types="vitest/globals" />

import { buildMorphTargetBindings, listMorphTargetNames } from '../services/morph-map';

describe('listMorphTargetNames', () => {
  it('返回 glTF 实际 morph target 名，并按索引排序', () => {
    const dict: Record<string, number> = {
      Surprise: 2,
      Blink_L: 0,
      viseme_aa: 1,
    };

    expect(listMorphTargetNames(dict)).toEqual(['Blink_L', 'viseme_aa', 'Surprise']);
  });

  it('undefined dictionary 返回空数组', () => {
    expect(listMorphTargetNames(undefined)).toEqual([]);
  });
});

describe('buildMorphTargetBindings', () => {
  it('按 glTF 原始 morph target 名建立精确绑定', () => {
    const dict: Record<string, number> = {
      Happy: 0,
      Aa: 1,
      mouthSmile: 2,
    };

    const bindings = buildMorphTargetBindings(dict);

    expect(bindings.Happy).toEqual([{ rawName: 'Happy', index: 0 }]);
    expect(bindings.Aa).toEqual([{ rawName: 'Aa', index: 1 }]);
    expect(bindings.mouthSmile).toEqual([{ rawName: 'mouthSmile', index: 2 }]);
  });

  it('不会把不同原始名字合并到同一语义通道', () => {
    const dict: Record<string, number> = {
      happy: 0,
      smile: 1,
      mouthSmile: 2,
    };

    const bindings = buildMorphTargetBindings(dict);

    expect(Object.keys(bindings)).toEqual(['happy', 'smile', 'mouthSmile']);
    expect(bindings.happy?.[0]?.index).toBe(0);
    expect(bindings.smile?.[0]?.index).toBe(1);
    expect(bindings.mouthSmile?.[0]?.index).toBe(2);
  });

  it('undefined dictionary 返回空对象', () => {
    expect(buildMorphTargetBindings(undefined)).toEqual({});
  });
});
