/**
 * @changelog
 * | 版本   | 变更说明                                                      | 关联                                                          |
 * | v1.0.0 | 新增 Phase4 阴影配置测试：resolveShadowConfig 三层优先级与默认回退 | REQ: 20260520-light-shadow-phase4 TECH: phase-4 plan §5/§9 |
 * /@changelog
 *
 * @author DannyCheung
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  resolveShadowConfig,
  DEFAULT_SHADOW_MAP_SIZE,
  DEFAULT_SHADOW_BIAS,
  DEFAULT_SHADOW_NORMAL_BIAS,
} = require('../dist/cjs/infranstructure/viewers/scene-viewer/light/shadow/resolve-shadow-config.js');

test('resolveShadowConfig: per-light 字段优先于全局 default*', () => {
  const globalShadow = {
    defaultMapSize: 1024,
    defaultBias: -0.001,
    defaultNormalBias: 0.02,
  };
  const perLight = {
    enabled: true,
    mapSize: 4096,
    camera: {
      left: -8,
      right: 9,
      top: 7,
      bottom: -6,
      near: 0.3,
      far: 80,
    },
    bias: -0.0003,
    normalBias: 0.1,
  };

  const resolved = resolveShadowConfig(globalShadow, perLight, {
    defaultEnabled: false,
    defaultCamera: {
      left: -30,
      right: 30,
      top: 30,
      bottom: -30,
      near: 0.5,
      far: 100,
    },
  });

  assert.equal(resolved.enabled, true);
  assert.equal(resolved.mapSize, 4096);
  assert.equal(resolved.bias, -0.0003);
  assert.equal(resolved.normalBias, 0.1);
  assert.deepEqual(resolved.camera, {
    left: -8,
    right: 9,
    top: 7,
    bottom: -6,
    near: 0.3,
    far: 80,
  });
});

test('resolveShadowConfig: per-light 缺省时回填 global.default*', () => {
  const globalShadow = {
    defaultMapSize: 1536,
    defaultBias: -0.0008,
    defaultNormalBias: 0.04,
  };

  const resolved = resolveShadowConfig(globalShadow, { enabled: true }, {
    defaultEnabled: false,
    defaultCamera: {
      left: -12,
      right: 12,
      top: 12,
      bottom: -12,
      near: 0.5,
      far: 60,
    },
  });

  assert.equal(resolved.enabled, true);
  assert.equal(resolved.mapSize, 1536);
  assert.equal(resolved.bias, -0.0008);
  assert.equal(resolved.normalBias, 0.04);
  assert.equal(resolved.camera.left, -12);
  assert.equal(resolved.camera.far, 60);
});

test('resolveShadowConfig: 无 per-light/global 时回退内置默认', () => {
  const resolved = resolveShadowConfig(undefined, undefined, {
    defaultEnabled: true,
    defaultCamera: {
      left: -30,
      right: 30,
      top: 30,
      bottom: -30,
      near: 0.5,
      far: 100,
    },
  });

  assert.equal(resolved.enabled, true);
  assert.equal(resolved.mapSize, DEFAULT_SHADOW_MAP_SIZE);
  assert.equal(resolved.bias, DEFAULT_SHADOW_BIAS);
  assert.equal(resolved.normalBias, DEFAULT_SHADOW_NORMAL_BIAS);
  assert.equal(resolved.camera.near, 0.5);
  assert.equal(resolved.camera.far, 100);
});
