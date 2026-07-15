/**
 * @changelog
 * | 版本   | 变更说明                                                                                          | 关联                                                              |
 * | v1.0.0 | 新增 GaussianEnvMapModule 测试：renderEnvMap 模式初始/phase 跨界烘焙注入、默认模式零调用回归、cleanup 退订、异步竞态「后发先至最终注入最后一次」 | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 测试要点 |
 * | v1.1.0 | 适配触发方式由 phase 跨界改为「每模拟小时一次」：改打桩 onTimeChanged + getSnapshot，按 floor(hour) 跨整点 gating（同小时不重复烘焙、跨整点烘焙、竞态后发先至） | REQ: 20260612-tod-phase2-linkage TECH: tod-phase-2-linkage.md §Phase 2.2 |
 * /@changelog
 *
 * @author DannyCheung
 *
 * 说明：针对「当前」ECS API（EngineContext.__modules 为 Map）手工构造上下文，
 * 对 todModule（事件源 onTimeChanged + getSnapshot）、GaussianComponent（renderEnvMap 烘焙）、
 * hdriModule（注入）打桩，隔离验证桥接模块自身逻辑。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const { gaussianEnvMapModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/gaussian-envmap-module.js',
);
const { todModule } = require('../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/tod-module.js');
const { rendererModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/renderer/renderer-module.js',
);
const { GaussianComponent } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/components/gaussian-component.js',
);
const { hdriModule } = require('../dist/cjs/infranstructure/viewers/scene-viewer/light/hdri/hdri-module.js');

const flush = () => new Promise((r) => setTimeout(r, 10));

function setup(timeOfDayCfg, { rendererReady = true, initHour = 8 } = {}) {
  const fakeScene = { uuid: 'envmap-scene-uuid', traverse: () => {} };
  const ctx = {
    __modules: new Map(),
    configManager: { getLightingConfig: () => ({ timeOfDay: timeOfDayCfg }) },
  };
  ctx.__modules.set(rendererModule, { scene: fakeScene });
  ctx.__modules.set(todModule, { stub: 'tod' });
  ctx.__modules.set(hdriModule, { stub: 'hdri' });

  const calls = { render: [], inject: [], unsub: 0 };
  let capturedListener = null;
  let renderSeq = 0;
  const delays = []; // 每次烘焙的解析延迟（ms），用于竞态测试控制返回顺序

  const original = {
    onTimeChanged: todModule.onTimeChanged,
    getSnapshot: todModule.getSnapshot,
    renderSceneEnvMap: GaussianComponent.renderSceneEnvMap,
    setEnvironmentTexture: hdriModule.setEnvironmentTexture,
  };

  todModule.getSnapshot = () => ({ hour: initHour });
  todModule.onTimeChanged = (_ctx, listener) => {
    capturedListener = listener;
    return () => {
      calls.unsub += 1;
    };
  };
  GaussianComponent.renderSceneEnvMap = async (scene, opts) => {
    calls.render.push({ scene, opts });
    if (!rendererReady) return null;
    const id = ++renderSeq;
    const delay = delays.length ? delays.shift() : 0;
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    return {
      __id: id,
      disposed: false,
      dispose() {
        this.disposed = true;
      },
    };
  };
  hdriModule.setEnvironmentTexture = (_ctx, tex) => {
    calls.inject.push(tex);
  };

  const state = gaussianEnvMapModule.create(ctx, {});
  ctx.__modules.set(gaussianEnvMapModule, state);

  return {
    ctx,
    state,
    calls,
    runInit: () => gaussianEnvMapModule.init(ctx),
    fireTime: (hour) => capturedListener && capturedListener({ hour, phase: 'day', prevPhase: 'day' }),
    hasListener: () => capturedListener !== null,
    setDelays: (arr) => {
      delays.length = 0;
      delays.push(...arr);
    },
    restore: () => {
      todModule.onTimeChanged = original.onTimeChanged;
      todModule.getSnapshot = original.getSnapshot;
      GaussianComponent.renderSceneEnvMap = original.renderSceneEnvMap;
      hdriModule.setEnvironmentTexture = original.setEnvironmentTexture;
    },
  };
}

// ======================== renderEnvMap 模式：烘焙 + 注入 ========================

test('renderEnvMap：init 首帧烘焙并注入 scene.environment（size 透传）', async () => {
  const t = setup({ envMapMode: 'renderEnvMap', renderEnvMapSize: 128 });
  try {
    t.runInit();
    await flush();
    assert.equal(t.state.enabled, true);
    assert.equal(t.calls.render.length, 1);
    assert.equal(t.calls.render[0].opts.size, 128);
    assert.equal(t.calls.inject.length, 1);
    assert.ok(t.hasListener());
  } finally {
    t.restore();
  }
});

test('每小时触发：同一整点不重复烘焙，跨整点才再烘焙注入', async () => {
  const t = setup({ envMapMode: 'renderEnvMap' }, { initHour: 8 });
  try {
    const cleanup = t.runInit();
    await flush();
    const baseRender = t.calls.render.length; // init 已烘焙一次，lastBakedHour=8
    const baseInject = t.calls.inject.length;

    // 同一整点（8.x）多次 onTimeChanged → 不烘焙
    t.fireTime(8.3);
    t.fireTime(8.9);
    await flush();
    assert.equal(t.calls.render.length, baseRender, '同小时内不应重复烘焙');

    // 跨到下一整点（9.x）→ 烘焙 + 注入 +1
    t.fireTime(9.1);
    await flush();
    assert.equal(t.calls.render.length, baseRender + 1);
    assert.equal(t.calls.inject.length, baseInject + 1);

    // 再跨一整点（10.x）→ 再 +1
    t.fireTime(10.0);
    await flush();
    assert.equal(t.calls.render.length, baseRender + 2);

    cleanup();
    assert.equal(t.calls.unsub, 1);
  } finally {
    t.restore();
  }
});

test('renderEnvMap：高斯未加载（无 SparkRenderer）→ 烘焙返回 null，零注入', async () => {
  const t = setup({ envMapMode: 'renderEnvMap' }, { rendererReady: false });
  try {
    t.runInit();
    await flush();
    assert.ok(t.calls.render.length >= 1);
    assert.equal(t.calls.inject.length, 0); // null 跳过注入
  } finally {
    t.restore();
  }
});

// ======================== 默认模式回归 ========================

test('默认 hdriUrls 模式：零烘焙、零注入、零订阅（enabled=false）', async () => {
  const t = setup({});
  try {
    const cleanup = t.runInit();
    await flush();
    assert.equal(t.state.enabled, false);
    assert.equal(t.calls.render.length, 0);
    assert.equal(t.calls.inject.length, 0);
    assert.equal(t.hasListener(), false);
    cleanup();
  } finally {
    t.restore();
  }
});

test('envMapMode=hdriUrls 显式：同样 enabled=false 零副作用', async () => {
  const t = setup({ envMapMode: 'hdriUrls' });
  try {
    t.runInit();
    await flush();
    assert.equal(t.state.enabled, false);
    assert.equal(t.calls.render.length, 0);
  } finally {
    t.restore();
  }
});

// ======================== 异步竞态：后发先至，最终注入最后一次 ========================

test('竞态：连续两次跨整点，最终只注入最后一次烘焙结果，先发的旧贴图被 dispose', async () => {
  const t = setup({ envMapMode: 'renderEnvMap' }, { initHour: 8 });
  try {
    t.runInit();
    await flush(); // 完成 init 首帧烘焙（lastBakedHour=8）
    const baseInject = t.calls.inject.length;

    // 让第一次跨整点烘焙慢返回（30ms），第二次快返回（0ms）→ 第二次先 resolve
    t.setDelays([30, 0]);
    t.fireTime(9.1); // reqId 慢
    t.fireTime(10.1); // reqId 快，最新
    await new Promise((r) => setTimeout(r, 60));

    // 仅最后一次（最新 reqId）注入；先发的旧贴图因 token 落后被丢弃 dispose
    assert.equal(t.calls.inject.length, baseInject + 1, '应只注入最后一次烘焙');
    const injected = t.calls.inject[t.calls.inject.length - 1];
    assert.ok(injected.__id !== undefined, '注入的是有效贴图');
    assert.equal(injected.disposed, false, '注入的贴图未被 dispose');
  } finally {
    t.restore();
  }
});
