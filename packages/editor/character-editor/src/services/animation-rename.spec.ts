/// <reference types="vitest/globals" />

/**
 * @changelog
 * - v1.0.0 新增：阶段3 clip 改名规则测试
 * - 关联：REQ feat-character-editor，TECH stage-3-edit
 * /@changelog
 *
 * @author DannyCheung
 */
import type { ClipEntry } from '../types/project';
import { renameClip } from './animation-rename';

function makeClip(id: string, fileId: string, name: string): ClipEntry {
  return {
    id,
    fileId,
    originalName: name,
    currentName: name,
    duration: 1,
    frameCount: 30,
    meta: {
      name,
      authoredSpeedMps: 0,
      minScale: 0.5,
      maxScale: 2,
      defaultScale: 1,
      gait: 'other',
      loop: false,
    },
    computedMeta: {
      name,
      authoredSpeedMps: 0,
      minScale: 0.5,
      maxScale: 2,
      defaultScale: 1,
      gait: 'other',
      loop: false,
    },
    morphValidation: {
      channels: [],
    },
  };
}

describe('animation-rename', () => {
  it('同文件重名时返回冲突', () => {
    const clips = [makeClip('c1', 'f1', 'idle'), makeClip('c2', 'f1', 'walk')];
    const result = renameClip(clips, 'c2', 'idle');

    expect(result.ok).toBe(false);
    expect(result.conflict).toBe('c1');
  });

  it('跨文件允许同名', () => {
    const clips = [makeClip('c1', 'f1', 'idle'), makeClip('c2', 'f2', 'walk')];
    const result = renameClip(clips, 'c2', 'idle');

    expect(result.ok).toBe(true);
    expect(result.nextClips?.find((clip) => clip.id === 'c2')?.currentName).toBe('idle');
  });

  it('非法字符返回 invalid_chars', () => {
    const clips = [makeClip('c1', 'f1', 'idle')];
    const result = renameClip(clips, 'c1', 'idle walk');

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalid_chars');
  });
});
