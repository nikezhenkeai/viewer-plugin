/// <reference types="vitest/globals" />

/**
 * @changelog
 * - v1.0.0 新增：阶段3 参数自动计算与预览时速换算测试
 * - 关联：REQ feat-character-editor，TECH stage-3-edit
 * /@changelog
 *
 * @author DannyCheung
 */
import { computeMeta, computePreviewTimeScale } from './param-compute';

describe('param-compute', () => {
  it('能识别 gait / loop 并给出 walk 默认退化速度', () => {
    const meta = computeMeta({
      name: 'walk_cycle',
      duration: 2,
    });

    expect(meta.gait).toBe('walk');
    expect(meta.loop).toBe(true);
    expect(meta.authoredSpeedMps).toBe(1.4);
    expect(meta.minScale).toBe(0.6);
    expect(meta.maxScale).toBe(1.6);
  });

  it('run 动画在给定位移时按公式计算 authoredSpeedMps', () => {
    const meta = computeMeta({
      name: 'run_forward',
      duration: 2,
      rootDisplacementXZ: 8,
    });

    expect(meta.gait).toBe('run');
    expect(meta.authoredSpeedMps).toBe(4);
  });

  it('loop 默认恒为 true，不再根据命名推断', () => {
    const meta = computeMeta({
      name: 'attack_once_jump_up',
      duration: 1.2,
    });

    expect(meta.loop).toBe(true);
  });


  it('previewSpeed 与 meta 可计算 timeScale', () => {
    const ts = computePreviewTimeScale(
      {
        name: 'run',
        gait: 'run',
        loop: true,
        authoredSpeedMps: 4,
        minScale: 0.7,
        maxScale: 1.5,
        defaultScale: 1,
      },
      5,
    );

    expect(ts).toBe(1.25);
  });
});
