/**
 * @changelog
 * | 版本   | 变更说明                                                              | 关联                                                                |
 * | v1.0.0 | 新增 TOD KeyframeCurve 测试：phase 边界、跨 midnight 环绕、HSL 颜色 lerp、单关键帧退化、方位角最短弧 | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §验收标准 |
 * /@changelog
 *
 * @author DannyCheung
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { KeyframeCurve } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/curves/keyframe-curve.js',
);
const { DEFAULT_KEYFRAMES, cloneDefaultKeyframes } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/curves/default-keyframes.js',
);

// ======================== 基础正确性 ========================

test('KeyframeCurve.evaluate: 命中关键帧整点（midnight=0）应返回 midnight phase + 默认值', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(0);
  assert.equal(snapshot.phase, 'midnight');
  assert.equal(snapshot.hour, 0);
  // sky.elevation 在 midnight 关键帧应为 -10
  assert.ok(Math.abs(snapshot.sky.elevation - (-10)) < 1e-6);
});

test('KeyframeCurve.evaluate: 命中 day 关键帧（hour=9）应返回 day phase', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(9);
  assert.equal(snapshot.phase, 'day');
  assert.ok(Math.abs(snapshot.sky.elevation - 60) < 1e-6);
  assert.ok(Math.abs(snapshot.sun.intensity - 1.2) < 1e-6);
});

test('KeyframeCurve.evaluate: 段内插值（dawn=5.5 与 day=9 之间，hour=7.25 取中点）', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(7.25);
  // t = (7.25 - 5.5) / (9 - 5.5) = 0.5
  // sky.elevation: lerp(5, 60, 0.5) = 32.5
  assert.ok(Math.abs(snapshot.sky.elevation - 32.5) < 1e-6);
  // sun.intensity: lerp(0.6, 1.2, 0.5) = 0.9
  assert.ok(Math.abs(snapshot.sun.intensity - 0.9) < 1e-6);
});

// ======================== Phase 归属规则（中点切换） ========================

test('KeyframeCurve.evaluate: 段内 t<0.5 时归属 left phase', () => {
  // dawn(5.5) → day(9)，t=0.25 时 hour = 5.5 + 3.5*0.25 = 6.375
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(6.375);
  assert.equal(snapshot.phase, 'dawn');
});

test('KeyframeCurve.evaluate: 段内 t>=0.5 时归属 right phase', () => {
  // dawn(5.5) → day(9)，t=0.75 时 hour = 5.5 + 3.5*0.75 = 8.125
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(8.125);
  assert.equal(snapshot.phase, 'day');
});

// ======================== 跨 midnight 环绕 ========================

test('KeyframeCurve.evaluate: hour=23 (在 night=20.5 之后) 跨 midnight 环绕到 night/midnight 之间', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(23);
  // night(20.5) → midnight(0+24=24)，t = (23 - 20.5) / (24 - 20.5) = 2.5/3.5 ≈ 0.714
  // t > 0.5 → phase = midnight
  assert.equal(snapshot.phase, 'midnight');
  assert.equal(snapshot.hour, 23);
});

test('KeyframeCurve.evaluate: hour=22 (跨 night/midnight 中点之前) 应归属 night', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(22);
  // night(20.5) → midnight(24)，t = (22 - 20.5) / 3.5 ≈ 0.428
  // t < 0.5 → phase = night
  assert.equal(snapshot.phase, 'night');
});

test('KeyframeCurve.evaluate: hour 超出 24 通过取模归一化', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const a = curve.evaluate(25);
  const b = curve.evaluate(1);
  assert.equal(a.phase, b.phase);
  assert.ok(Math.abs(a.sky.elevation - b.sky.elevation) < 1e-6);
});

test('KeyframeCurve.evaluate: 负 hour 通过取模归一化到 [0,24)', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const a = curve.evaluate(-1);
  const b = curve.evaluate(23);
  assert.ok(Math.abs(a.sky.elevation - b.sky.elevation) < 1e-6);
});

// ======================== 单关键帧退化 ========================

test('KeyframeCurve: 单关键帧时 evaluate 任意 hour 都返回该帧', () => {
  const single = [
    {
      hour: 12,
      phase: 'day',
      sky: { elevation: 45, azimuth: 180, turbidity: 5, rayleigh: 2 },
      sun: { color: '#ffffff', intensity: 1.0 },
      ambient: { color: '#dddddd', intensity: 0.7 },
    },
  ];
  const curve = new KeyframeCurve(single);
  const a = curve.evaluate(0);
  const b = curve.evaluate(18);
  assert.equal(a.phase, 'day');
  assert.equal(b.phase, 'day');
  assert.equal(a.sky.elevation, 45);
  assert.equal(b.sky.elevation, 45);
});

test('KeyframeCurve: 空关键帧应抛错', () => {
  assert.throws(() => new KeyframeCurve([]), /keyframes 不能为空/);
});

// ======================== HSL 颜色插值 ========================

test('KeyframeCurve.evaluate: 颜色字段返回十六进制字符串', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  const snapshot = curve.evaluate(7.25);
  assert.match(snapshot.sun.color, /^#[0-9a-f]{6}$/i);
  assert.match(snapshot.ambient.color, /^#[0-9a-f]{6}$/i);
});

test('KeyframeCurve.evaluate: 端点 t=0 时颜色与 left 关键帧一致', () => {
  const curve = new KeyframeCurve(cloneDefaultKeyframes());
  // hour=5.5 命中 dawn 整点
  const snapshot = curve.evaluate(5.5);
  // dawn.sun.color = '#ffb070'
  assert.equal(snapshot.sun.color.toLowerCase(), '#ffb070');
});

// ======================== 方位角最短弧 ========================

test('KeyframeCurve.evaluate: 方位角跨 ±180° 边界取最短弧（顺时针 20°）', () => {
  // 构造两个关键帧，azimuth 从 170 → -170：
  // 顺时针弧 +20°（170 → 180 → -170），逆时针弧 -340°；最短弧应取顺时针 +20°
  // hour=6 时 t=0.5 → azimuth = 170 + 10 = 180°
  const keyframes = [
    {
      hour: 0,
      phase: 'midnight',
      sky: { elevation: 0, azimuth: 170, turbidity: 1, rayleigh: 1 },
      sun: { color: '#ffffff', intensity: 1 },
      ambient: { color: '#ffffff', intensity: 1 },
    },
    {
      hour: 12,
      phase: 'day',
      sky: { elevation: 0, azimuth: -170, turbidity: 1, rayleigh: 1 },
      sun: { color: '#ffffff', intensity: 1 },
      ambient: { color: '#ffffff', intensity: 1 },
    },
  ];
  const curve = new KeyframeCurve(keyframes);
  const snapshot = curve.evaluate(6);
  assert.ok(
    Math.abs(snapshot.sky.azimuth - 180) < 1e-6,
    `expected 180 (shortest arc midpoint), got ${snapshot.sky.azimuth}`,
  );
});

test('KeyframeCurve.evaluate: 方位角同向短弧（30 → 60，无跨界）', () => {
  // 验证常规情况：azimuth 从 30 → 60，t=0.5 时 = 45
  const keyframes = [
    {
      hour: 0,
      phase: 'midnight',
      sky: { elevation: 0, azimuth: 30, turbidity: 1, rayleigh: 1 },
      sun: { color: '#ffffff', intensity: 1 },
      ambient: { color: '#ffffff', intensity: 1 },
    },
    {
      hour: 12,
      phase: 'day',
      sky: { elevation: 0, azimuth: 60, turbidity: 1, rayleigh: 1 },
      sun: { color: '#ffffff', intensity: 1 },
      ambient: { color: '#ffffff', intensity: 1 },
    },
  ];
  const curve = new KeyframeCurve(keyframes);
  const snapshot = curve.evaluate(6);
  assert.ok(Math.abs(snapshot.sky.azimuth - 45) < 1e-6);
});

// ======================== DEFAULT_KEYFRAMES 完整性 ========================

test('DEFAULT_KEYFRAMES: 包含 5 个 phase 且按 hour 升序', () => {
  assert.equal(DEFAULT_KEYFRAMES.length, 5);
  const phases = DEFAULT_KEYFRAMES.map((kf) => kf.phase);
  assert.deepEqual(phases, ['midnight', 'dawn', 'day', 'dusk', 'night']);
  for (let i = 1; i < DEFAULT_KEYFRAMES.length; i++) {
    assert.ok(DEFAULT_KEYFRAMES[i].hour > DEFAULT_KEYFRAMES[i - 1].hour);
  }
});

test('cloneDefaultKeyframes: 返回新数组，修改不影响常量', () => {
  const a = cloneDefaultKeyframes();
  const b = cloneDefaultKeyframes();
  a[0].sky.elevation = 999;
  assert.notEqual(a[0].sky.elevation, b[0].sky.elevation);
  assert.equal(b[0].sky.elevation, DEFAULT_KEYFRAMES[0].sky.elevation);
});
