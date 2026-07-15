/**
 * @changelog
 * | 版本   | 变更说明                                                                                          | 关联                                                              |
 * | v1.0.0 | 新增 GaussianTintModule 测试：颜色混合、初始快照应用、onTimeChanged 驱动、关闭回归、cleanup 退订 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 测试要点 |
 * | v1.1.0 | 补「夜晚变暗」亮度轴用例 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 |
 * | v1.2.0 | 适配解耦公式：色相按峰值归一 + colorStrength/darknessStrength 两个 0-1 旋钮；补 gaussianTint 默认开启用例 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.1 |
 * /@changelog
 *
 * @author DannyCheung
 *
 * 说明：本测试针对「当前」ECS API（EngineContext.__modules 为 Map）手工构造上下文，
 * 并对 todModule（事件源）与 GaussianComponent（染色下发）做打桩，隔离验证桥接模块自身逻辑。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const { gaussianTintModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/gaussian-tint-module.js',
);
const { todModule } = require('../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/tod-module.js');
const { rendererModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/renderer/renderer-module.js',
);
const { GaussianComponent } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/components/gaussian-component.js',
);

// 代表性关键帧：maxL = max(sun.intensity + ambient.intensity) = day 段 2.0
const STUB_KEYFRAMES = [
  { sun: { intensity: 0.0 }, ambient: { intensity: 0.05 } },
  { sun: { intensity: 1.2 }, ambient: { intensity: 0.8 } }, // L=2.0 ← maxL
  { sun: { intensity: 0.05 }, ambient: { intensity: 0.12 } },
];

function setup(timeOfDayCfg, snapshot) {
  const fakeScene = { uuid: 'test-scene-uuid' };
  const ctx = {
    __modules: new Map(),
    configManager: { getLightingConfig: () => ({ timeOfDay: timeOfDayCfg }) },
  };
  ctx.__modules.set(rendererModule, { scene: fakeScene });
  ctx.__modules.set(todModule, { stub: 'tod' });

  const calls = { setEnabled: [], setTint: [], unsub: 0 };
  let capturedListener = null;

  const original = {
    getSnapshot: todModule.getSnapshot,
    getKeyframes: todModule.getKeyframes,
    onTimeChanged: todModule.onTimeChanged,
    setGaussianTint: GaussianComponent.setGaussianTint,
    setGaussianTintEnabled: GaussianComponent.setGaussianTintEnabled,
  };

  todModule.getSnapshot = () => snapshot;
  todModule.getKeyframes = () => STUB_KEYFRAMES;
  todModule.onTimeChanged = (_ctx, listener) => {
    capturedListener = listener;
    return () => {
      calls.unsub += 1;
    };
  };
  GaussianComponent.setGaussianTint = (scene, color) => {
    calls.setTint.push({ scene, color: { r: color.r, g: color.g, b: color.b } });
  };
  GaussianComponent.setGaussianTintEnabled = (scene, enabled) => {
    calls.setEnabled.push({ scene, enabled });
  };

  const state = gaussianTintModule.create(ctx, {});
  ctx.__modules.set(gaussianTintModule, state);

  return {
    ctx,
    state,
    calls,
    fakeScene,
    runInit: () => gaussianTintModule.init(ctx),
    fireTimeChanged: (payload) => capturedListener && capturedListener(payload),
    hasListener: () => capturedListener !== null,
    lastTint: () => calls.setTint[calls.setTint.length - 1].color,
    restore: () => {
      todModule.getSnapshot = original.getSnapshot;
      todModule.getKeyframes = original.getKeyframes;
      todModule.onTimeChanged = original.onTimeChanged;
      GaussianComponent.setGaussianTint = original.setGaussianTint;
      GaussianComponent.setGaussianTintEnabled = original.setGaussianTintEnabled;
    },
  };
}

const close = (a, b) => Math.abs(a - b) < 1e-6;
const snap = (sunColor, sunInt, ambColor, ambInt) => ({
  hour: 12,
  phase: 'day',
  sun: { color: sunColor, intensity: sunInt },
  ambient: { color: ambColor, intensity: ambInt },
});

// ======================== 色相轴（关压暗 darknessStrength=0 隔离） ========================

test('色相：归一红色 + colorStrength=0.6 → (1,0.4,0.4)', () => {
  const t = setup(
    { gaussianTint: true, gaussianTintAmbientWeight: 0, gaussianTintColorStrength: 0.6, gaussianTintDarknessStrength: 0 },
    snap('#ff0000', 1, '#000000', 0),
  );
  try {
    t.runInit();
    const c = t.lastTint();
    assert.ok(close(c.r, 1) && close(c.g, 0.4) && close(c.b, 0.4), JSON.stringify(c));
  } finally {
    t.restore();
  }
});

test('色相：colorStrength=0 → 纯灰（无色偏）', () => {
  const t = setup(
    { gaussianTint: true, gaussianTintAmbientWeight: 0, gaussianTintColorStrength: 0, gaussianTintDarknessStrength: 0 },
    snap('#ff0000', 1, '#000000', 0),
  );
  try {
    t.runInit();
    const c = t.lastTint();
    assert.ok(close(c.r, 1) && close(c.g, 1) && close(c.b, 1), JSON.stringify(c));
  } finally {
    t.restore();
  }
});

test('色相：峰值归一 —— 暗蓝夜色不二次压暗（colorStrength=1 → 蓝相 max 通道=1）', () => {
  const t = setup(
    { gaussianTint: true, gaussianTintAmbientWeight: 0, gaussianTintColorStrength: 1, gaussianTintDarknessStrength: 0 },
    // 暗蓝 #0a0a20 = (0.039,0.039,0.125)，归一后 (0.314,0.314,1.0)
    snap('#0a0a20', 0, '#0a0a20', 0),
  );
  try {
    t.runInit();
    const c = t.lastTint();
    assert.ok(close(c.b, 1), `b=${c.b}（峰值通道应被归一到 1，不被原始暗值压低）`);
    assert.ok(c.r < 0.5 && c.g < 0.5, JSON.stringify(c));
  } finally {
    t.restore();
  }
});

// ======================== 亮度轴（夜晚变暗，关色相 colorStrength=0 隔离） ========================

test('亮度：L=0（最暗）+ darknessStrength=1 → brightness=nightDarkness=0.25', () => {
  const t = setup(
    { gaussianTint: true, gaussianTintColorStrength: 0, gaussianTintDarknessStrength: 1, gaussianTintNightDarkness: 0.25 },
    snap('#ffffff', 0, '#ffffff', 0),
  );
  try {
    t.runInit();
    const c = t.lastTint();
    assert.ok(close(c.r, 0.25) && close(c.g, 0.25) && close(c.b, 0.25), JSON.stringify(c));
  } finally {
    t.restore();
  }
});

test('亮度：darknessStrength=0 → 不压暗（夜晚仍满亮 1）', () => {
  const t = setup(
    { gaussianTint: true, gaussianTintColorStrength: 0, gaussianTintDarknessStrength: 0, gaussianTintNightDarkness: 0.25 },
    snap('#ffffff', 0, '#ffffff', 0),
  );
  try {
    t.runInit();
    const c = t.lastTint();
    assert.ok(close(c.r, 1) && close(c.g, 1) && close(c.b, 1), JSON.stringify(c));
  } finally {
    t.restore();
  }
});

test('亮度：半亮 L=1.0 + darknessStrength=1 → nightMul=0.625', () => {
  const t = setup(
    { gaussianTint: true, gaussianTintColorStrength: 0, gaussianTintDarknessStrength: 1, gaussianTintNightDarkness: 0.25 },
    snap('#ffffff', 0.5, '#ffffff', 0.5),
  );
  try {
    t.runInit();
    const c = t.lastTint();
    // nightMul = 0.25 + 0.75 * (1.0/2.0) = 0.625
    assert.ok(close(c.r, 0.625) && close(c.g, 0.625) && close(c.b, 0.625), JSON.stringify(c));
  } finally {
    t.restore();
  }
});

test('亮度：L=maxL（白天）→ brightness=1（不压暗）', () => {
  const t = setup(
    { gaussianTint: true, gaussianTintColorStrength: 0, gaussianTintDarknessStrength: 1 },
    snap('#ffffff', 1.2, '#ffffff', 0.8),
  );
  try {
    t.runInit();
    const c = t.lastTint();
    assert.ok(close(c.r, 1) && close(c.g, 1) && close(c.b, 1), JSON.stringify(c));
  } finally {
    t.restore();
  }
});

// ======================== 开关 / 生命周期 ========================

test('gaussianTint 默认开启（未配置 → enabled=true，订阅 + 染色）', () => {
  const t = setup({}, snap('#ffffff', 1, '#ffffff', 0.5));
  try {
    t.runInit();
    assert.equal(t.state.enabled, true);
    assert.equal(t.calls.setEnabled.length, 1);
    assert.equal(t.calls.setEnabled[0].enabled, true);
    assert.ok(t.hasListener());
  } finally {
    t.restore();
  }
});

test('gaussianTint=false：零订阅、零染色（显式关闭）', () => {
  const t = setup({ gaussianTint: false }, snap('#ffffff', 1, '#ffffff', 0.5));
  try {
    const cleanup = t.runInit();
    assert.equal(t.state.enabled, false);
    assert.equal(t.calls.setEnabled.length, 0);
    assert.equal(t.calls.setTint.length, 0);
    assert.equal(t.hasListener(), false);
    cleanup();
  } finally {
    t.restore();
  }
});

test('onTimeChanged 驱动 + cleanup 退订/关闭', () => {
  const t = setup({ gaussianTint: true }, snap('#ffffff', 1, '#ffffff', 0.5));
  try {
    const cleanup = t.runInit();
    const before = t.calls.setTint.length;
    t.fireTimeChanged({ hour: 9, phase: 'day', prevPhase: 'day', snapshot: snap('#ffffff', 1.2, '#ffffff', 0.8) });
    assert.equal(t.calls.setTint.length, before + 1);
    cleanup();
    assert.equal(t.calls.unsub, 1);
    const last = t.calls.setEnabled[t.calls.setEnabled.length - 1];
    assert.equal(last.enabled, false);
  } finally {
    t.restore();
  }
});
