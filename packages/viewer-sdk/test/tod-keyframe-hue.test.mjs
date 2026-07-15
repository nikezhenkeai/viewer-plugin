/**
 * @changelog
 * | 版本   | 变更说明                                                                 | 关联                                                              |
 * | v1.0.0 | 新增 KeyframeCurve 颜色 hue 最短弧回归：验证 midnight→dawn 过渡（如 2.9h）不再落入绿/青色带，且 day→dusk 等 s≈0 端点不向红扫色 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.color |
 * | v1.1.0 | 新增中段降饱和回归：验证蓝↔橙最短弧中点（2.9h）饱和度被压低、且关键帧整点端点饱和度不变 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.color |
 * /@changelog
 *
 * @author DannyCheung
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const THREE = require('three');
const { KeyframeCurve } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/curves/keyframe-curve.js',
);
const { cloneDefaultKeyframes } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/curves/default-keyframes.js',
);

/** 取颜色 hue（0~1）；返回 -1 表示近无色相（灰/白/黑） */
function hueOf(hex) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return hsl.s < 1e-3 ? -1 : hsl.h;
}

/** 取颜色 saturation（0~1） */
function satOf(hex) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return hsl.s;
}

/** 绿/青色带（约 90°~190°），晨昏过渡不应落入此区间 */
function inGreenCyanBand(h) {
  return h >= 0.25 && h <= 0.53;
}

const curve = new KeyframeCurve(cloneDefaultKeyframes());

test('midnight→dawn 过渡（2.9h）sun/ambient 不再落入绿/青色带', () => {
  const s = curve.evaluate(2.9);
  const hSun = hueOf(s.sun.color);
  const hAmb = hueOf(s.ambient.color);
  assert.ok(!inGreenCyanBand(hSun), `sun.color=${s.sun.color} hue=${hSun.toFixed(3)} 不应在绿/青带`);
  assert.ok(!inGreenCyanBand(hAmb), `ambient.color=${s.ambient.color} hue=${hAmb.toFixed(3)} 不应在绿/青带`);
});

test('整段 midnight↔dawn 扫描均不过绿（0~5.5h 每 0.25h）', () => {
  for (let h = 0; h <= 5.5; h += 0.25) {
    const hue = hueOf(curve.evaluate(h).sun.color);
    assert.ok(!inGreenCyanBand(hue), `hour=${h} sun hue=${hue.toFixed(3)} 落入绿/青带`);
  }
});

test('dusk↔night 扫描均不过绿（18.5~20.5h）', () => {
  for (let h = 18.5; h <= 20.5; h += 0.25) {
    const hue = hueOf(curve.evaluate(h).sun.color);
    assert.ok(!inGreenCyanBand(hue), `hour=${h} sun hue=${hue.toFixed(3)} 落入绿/青带`);
  }
});

test('端点与中点基本合理：day(9h) 接近白、midnight(0h) 偏蓝', () => {
  const day = curve.evaluate(9);
  const dayColor = new THREE.Color(day.sun.color);
  assert.ok(dayColor.r > 0.9 && dayColor.g > 0.9 && dayColor.b > 0.9, `day sun 应接近白：${day.sun.color}`);

  const midnight = curve.evaluate(0);
  assert.ok(midnight.sun.color.toLowerCase() === '#0a0a20', `midnight sun 应为关键帧原值：${midnight.sun.color}`);
});

test('中段降饱和：蓝↔橙最短弧中点（2.9h）饱和度被压低', () => {
  // 修复前（仅最短弧、无降饱和）中点 #c740b3 饱和度约 0.55；降饱和后应明显更低
  const sat = satOf(curve.evaluate(2.9).sun.color);
  assert.ok(sat < 0.5, `2.9h sun 饱和度应被压低（<0.5），实际=${sat.toFixed(3)}`);
});

test('降饱和不影响端点：关键帧整点（0h midnight）饱和度保持原值', () => {
  // midnight sun #0a0a20 的原始饱和度（端点 t=0/1 时 bell=0，satScale=1，不降饱和）
  const expected = satOf('#0a0a20');
  const actual = satOf(curve.evaluate(0).sun.color);
  assert.ok(
    Math.abs(actual - expected) < 1e-3,
    `midnight 端点饱和度应不变：expected=${expected.toFixed(3)} actual=${actual.toFixed(3)}`,
  );
});
