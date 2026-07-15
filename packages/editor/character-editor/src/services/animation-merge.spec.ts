/// <reference types="vitest/globals" />

/**
 * @changelog
 * - v1.0.0 新增：阶段3 合并工具的 joint diff 与命名策略测试
 * - 关联：REQ feat-character-editor，TECH stage-3-edit
 * /@changelog
 *
 * @author DannyCheung
 */
import { buildMergedName, diffJoints } from './animation-merge';

describe('animation-merge utils', () => {
  it('diffJoints 能给出 only/common 集合', () => {
    const result = diffJoints(['Hips', 'Spine', 'Head'], ['Hips', 'Spine', 'Arm_L']);

    expect(result.common).toEqual(['Hips', 'Spine']);
    expect(result.onlyInTarget).toEqual(['Head']);
    expect(result.onlyInSource).toEqual(['Arm_L']);
  });

  it('buildMergedName 冲突时追加 merged 序号', () => {
    const existing = new Set(['walk', 'walk_merged_1']);
    expect(buildMergedName('walk', existing)).toBe('walk_merged_2');
  });
});
