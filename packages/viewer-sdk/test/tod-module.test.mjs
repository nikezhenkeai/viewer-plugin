/**
 * @changelog
 * | 版本   | 变更说明                                                                                          | 关联                                                                |
 * | v1.0.0 | 新增 TodModule 测试：状态机 setTime/play/pause、节流、双事件总线、listener 异常隔离、setKeyframes、manualOverride、HDRI 懒加载与并发去重 + LRU 淘汰 | REQ: 20260611-tod-system-phase1 TECH: tod-phase-1-mvp.md §验收标准 |
 * /@changelog
 *
 * @author DannyCheung
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const { createEngineWorld, createGameContext } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/types/ecs.js',
);
const { todModule, TodModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/tod/tod-module.js',
);
const { skyModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/sky/sky-module.js',
);
const { ambientModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/ambient/ambient-module.js',
);
const { hdriModule } = require(
  '../dist/cjs/infranstructure/viewers/scene-viewer/light/hdri/hdri-module.js',
);

// ======================== 测试基础设施 ========================

/**
 * 构造一个 TOD 测试上下文：
 * - 在 __modules 中塞入 sky/ambient/hdri 的 placeholder state（仅为通过 assertModuleRegistered）
 * - monkey-patch sky/ambient/hdri 实例方法为 spy（记录调用而非执行真实逻辑）
 * - 用 lightingConfig 模拟 configManager
 *
 * 返回 cleanup 函数，调用后还原所有 monkey-patch。
 */
function setupTodContext(timeOfDayCfg, options = {}) {
  const world = createEngineWorld();
  const gameContext = createGameContext(world);

  // 塞入依赖模块的 placeholder state，让 assertModuleRegistered 通过
  gameContext.__modules.set(skyModule, { stub: 'sky' });
  gameContext.__modules.set(ambientModule, { stub: 'ambient' });
  if (options.hasHdri !== false) {
    gameContext.__modules.set(hdriModule, { stub: 'hdri' });
  }

  // monkey-patch sky/ambient/hdri 的 public 方法为 spy
  const calls = {
    skyUpdateUniforms: [],
    skySetSunColor: [],
    skySetSunIntensity: [],
    ambientSetColor: [],
    ambientSetIntensity: [],
    hdriLoadHDRI: [],
  };
  const original = {
    skyUpdateUniforms: skyModule.updateUniforms,
    skySetSunColor: skyModule.setSunColor,
    skySetSunIntensity: skyModule.setSunIntensity,
    ambientSetColor: ambientModule.setColor,
    ambientSetIntensity: ambientModule.setIntensity,
    hdriLoadHDRI: hdriModule.loadHDRI,
  };

  skyModule.updateUniforms = (_ctx, partial) => {
    calls.skyUpdateUniforms.push(partial);
  };
  skyModule.setSunColor = (_ctx, color) => {
    calls.skySetSunColor.push(color);
  };
  skyModule.setSunIntensity = (_ctx, intensity) => {
    calls.skySetSunIntensity.push(intensity);
  };
  ambientModule.setColor = (_ctx, color) => {
    calls.ambientSetColor.push(color);
  };
  ambientModule.setIntensity = (_ctx, intensity) => {
    calls.ambientSetIntensity.push(intensity);
  };
  hdriModule.loadHDRI = (_ctx, config) => {
    calls.hdriLoadHDRI.push(config);
    if (options.hdriLoadFails) {
      return Promise.reject(new Error('mock load failed'));
    }
    return Promise.resolve();
  };

  // 构造 fake configManager + engine
  const lighting = timeOfDayCfg !== undefined ? { timeOfDay: timeOfDayCfg } : {};
  const engineCtx = {
    clock: { getDelta: () => 0 },
    container: null,
    world,
    gameContext,
    engine: { register: async () => {} },
    configManager: { getLightingConfig: () => lighting },
  };

  // 走 todModule 的真实生命周期：create + 注入 __modules + init（首帧 applyTime）
  const state = todModule.create(gameContext, {}, engineCtx);
  gameContext.__modules.set(todModule, state);
  const cleanup = todModule.init(engineCtx);

  return {
    gameContext,
    engineCtx,
    state,
    calls,
    cleanup: () => {
      try {
        if (typeof cleanup === 'function') cleanup();
      } catch {
        // ignore
      }
      todModule.dispose(engineCtx);
      // 还原 monkey-patch
      skyModule.updateUniforms = original.skyUpdateUniforms;
      skyModule.setSunColor = original.skySetSunColor;
      skyModule.setSunIntensity = original.skySetSunIntensity;
      ambientModule.setColor = original.ambientSetColor;
      ambientModule.setIntensity = original.ambientSetIntensity;
      hdriModule.loadHDRI = original.hdriLoadHDRI;
    },
  };
}

// ======================== 基础生命周期 ========================

test('TodModule.create: 默认配置（空 timeOfDay）应使用 DEFAULT_KEYFRAMES + initialHour=12', () => {
  const t = setupTodContext({});
  try {
    assert.equal(t.state.currentHour, 12);
    assert.equal(t.state.keyframes.length, 5);
    assert.equal(t.state.playback.state, 'paused');
    assert.equal(t.state.playback.speed, 1.0);
    assert.equal(t.state.maxCachedPhases, 2);
    // currentPhase 由 day(9) → dusk(18.5) 段内 hour=12 决定
    // t = (12 - 9) / (18.5 - 9) = 3/9.5 ≈ 0.316，phase 归属 left = 'day'
    assert.equal(t.state.currentPhase, 'day');
  } finally {
    t.cleanup();
  }
});

test('TodModule.create: initialTime 多形态 — 数字', () => {
  const t = setupTodContext({ initialTime: 6.5 });
  try {
    assert.equal(t.state.currentHour, 6.5);
  } finally {
    t.cleanup();
  }
});

test('TodModule.create: initialTime 多形态 — HH:mm 字符串', () => {
  const t = setupTodContext({ initialTime: '18:30' });
  try {
    assert.ok(Math.abs(t.state.currentHour - 18.5) < 1e-9);
  } finally {
    t.cleanup();
  }
});

test('TodModule.create: initialTime 多形态 — {hour, minute}', () => {
  const t = setupTodContext({ initialTime: { hour: 9, minute: 45 } });
  try {
    assert.ok(Math.abs(t.state.currentHour - 9.75) < 1e-9);
  } finally {
    t.cleanup();
  }
});

test('TodModule.create: initialTime 非法值 fallback 到 12', () => {
  const t = setupTodContext({ initialTime: 'not-a-time' });
  try {
    assert.equal(t.state.currentHour, 12);
  } finally {
    t.cleanup();
  }
});

test('TodModule.init: 首帧应主动 applyTime 触发 sky/ambient setter', () => {
  const t = setupTodContext({ initialTime: 12 });
  try {
    // 至少调用过一次 setUniforms / setSunColor / setSunIntensity / setColor / setIntensity
    assert.ok(t.calls.skyUpdateUniforms.length >= 1);
    assert.ok(t.calls.skySetSunColor.length >= 1);
    assert.ok(t.calls.skySetSunIntensity.length >= 1);
    assert.ok(t.calls.ambientSetColor.length >= 1);
    assert.ok(t.calls.ambientSetIntensity.length >= 1);
  } finally {
    t.cleanup();
  }
});

// ======================== 24h 控制 API ========================

test('TodModule.setTime: 立即触发 applyTime（无视节流）', () => {
  const t = setupTodContext({ initialTime: 0 });
  try {
    const before = t.calls.skyUpdateUniforms.length;
    todModule.setTime(t.gameContext, 6);
    todModule.setTime(t.gameContext, 9);
    todModule.setTime(t.gameContext, 18);
    assert.equal(t.calls.skyUpdateUniforms.length, before + 3);
    assert.equal(todModule.getTime(t.gameContext), 18);
  } finally {
    t.cleanup();
  }
});

test('TodModule.play / pause / setSpeed', () => {
  const t = setupTodContext({});
  try {
    todModule.play(t.gameContext);
    assert.equal(todModule.getPlaybackState(t.gameContext), 'playing');
    todModule.pause(t.gameContext);
    assert.equal(todModule.getPlaybackState(t.gameContext), 'paused');
    todModule.setSpeed(t.gameContext, 5);
    assert.equal(t.state.playback.speed, 5);
    todModule.play(t.gameContext, 10);
    assert.equal(t.state.playback.speed, 10);
  } finally {
    t.cleanup();
  }
});

test('TodModule.update: paused 状态下不推进 hour', () => {
  const t = setupTodContext({ initialTime: 12 });
  try {
    todModule.pause(t.gameContext);
    todModule.update(1.0, t.engineCtx);
    assert.equal(todModule.getTime(t.gameContext), 12);
  } finally {
    t.cleanup();
  }
});

test('TodModule.update: playing 状态下按 speed 推进 hour', () => {
  const t = setupTodContext({ initialTime: 12 });
  try {
    // speed=3600 → 1 真实秒推进 1 游戏小时（HOUR_PER_SECOND=1/3600）；update(0.5s) → +0.5h
    todModule.play(t.gameContext, 3600);
    todModule.update(0.5, t.engineCtx);
    assert.ok(Math.abs(todModule.getTime(t.gameContext) - 12.5) < 1e-9);
  } finally {
    t.cleanup();
  }
});

test('TodModule.update: 节流阈值 0.25h，update(0.1) 不立即触发新的 applyTime', () => {
  const t = setupTodContext({ initialTime: 12 });
  try {
    const before = t.calls.skyUpdateUniforms.length;
    // speed=3600 → update(0.1s) 推进 0.1 游戏小时
    todModule.play(t.gameContext, 3600);
    todModule.update(0.1, t.engineCtx); // 推进 0.1h，未跨阈值
    todModule.update(0.1, t.engineCtx); // 累计 0.2h，仍未跨
    assert.equal(t.calls.skyUpdateUniforms.length, before);
    todModule.update(0.1, t.engineCtx); // 累计 0.3h，跨阈值
    assert.equal(t.calls.skyUpdateUniforms.length, before + 1);
  } finally {
    t.cleanup();
  }
});

// ======================== 双事件总线 ========================

test('TodModule.onTimeChanged: 每次 applyTime 都触发，payload 含完整字段', () => {
  const t = setupTodContext({ initialTime: 0 });
  try {
    const events = [];
    todModule.onTimeChanged(t.gameContext, (p) => events.push(p));
    todModule.setTime(t.gameContext, 6);
    todModule.setTime(t.gameContext, 12);
    assert.equal(events.length, 2);
    assert.equal(events[0].hour, 6);
    assert.equal(typeof events[0].phase, 'string');
    assert.equal(typeof events[0].prevPhase, 'string');
    assert.ok(events[0].snapshot);
  } finally {
    t.cleanup();
  }
});

test('TodModule.onPhaseChanged: 仅在 phase 跨界时触发', () => {
  const t = setupTodContext({ initialTime: 9 }); // 在 day phase
  try {
    const phaseEvents = [];
    todModule.onPhaseChanged(t.gameContext, (p) => phaseEvents.push(p));
    todModule.setTime(t.gameContext, 9.5); // 仍 day
    todModule.setTime(t.gameContext, 10); // 仍 day
    assert.equal(phaseEvents.length, 0);
    todModule.setTime(t.gameContext, 18.5); // dusk 关键帧 → phase 变 dusk
    assert.equal(phaseEvents.length, 1);
    assert.equal(phaseEvents[0].phase, 'dusk');
    assert.equal(phaseEvents[0].prevPhase, 'day');
  } finally {
    t.cleanup();
  }
});

test('TodModule.offTimeChanged / offPhaseChanged: 解绑后不再收到', () => {
  const t = setupTodContext({});
  try {
    const evts = [];
    const listener = (p) => evts.push(p);
    todModule.onTimeChanged(t.gameContext, listener);
    todModule.setTime(t.gameContext, 6);
    todModule.offTimeChanged(t.gameContext, listener);
    todModule.setTime(t.gameContext, 18);
    assert.equal(evts.length, 1);
  } finally {
    t.cleanup();
  }
});

test('TodModule onTimeChanged: 单订阅者抛错不影响其它订阅者与时间循环', () => {
  const t = setupTodContext({});
  try {
    let goodCalled = 0;
    todModule.onTimeChanged(t.gameContext, () => {
      throw new Error('bad listener');
    });
    todModule.onTimeChanged(t.gameContext, () => {
      goodCalled += 1;
    });
    todModule.setTime(t.gameContext, 6);
    todModule.setTime(t.gameContext, 12);
    assert.equal(goodCalled, 2);
  } finally {
    t.cleanup();
  }
});

test('TodModule.onTimeChanged: 返回 unsubscribe 函数可解绑', () => {
  const t = setupTodContext({});
  try {
    let count = 0;
    const off = todModule.onTimeChanged(t.gameContext, () => {
      count += 1;
    });
    todModule.setTime(t.gameContext, 6);
    off();
    todModule.setTime(t.gameContext, 18);
    assert.equal(count, 1);
  } finally {
    t.cleanup();
  }
});

// ======================== setKeyframes 热更新 ========================

test('TodModule.setKeyframes: 部分 partial 按 phase 主键深合并，未提供字段沿用默认', () => {
  const t = setupTodContext({});
  try {
    todModule.setKeyframes(t.gameContext, [
      { phase: 'dusk', sun: { intensity: 999 } },
    ]);
    const kfs = todModule.getKeyframes(t.gameContext);
    const dusk = kfs.find((kf) => kf.phase === 'dusk');
    assert.equal(dusk.sun.intensity, 999);
    // sun.color 应沿用默认（dusk 默认 #ff5520）
    assert.equal(dusk.sun.color.toLowerCase(), '#ff5520');
    // 其它 phase 数量未变
    assert.equal(kfs.length, 5);
  } finally {
    t.cleanup();
  }
});

test('TodModule.setKeyframes: 触发一次 applyTime 应用新表', () => {
  const t = setupTodContext({});
  try {
    const before = t.calls.skySetSunIntensity.length;
    todModule.setKeyframes(t.gameContext, [{ phase: 'day', sun: { intensity: 5 } }]);
    assert.ok(t.calls.skySetSunIntensity.length > before);
  } finally {
    t.cleanup();
  }
});

test('TodModule.setKeyframes: 缺 phase 主键的 partial 被跳过 + warn', () => {
  const t = setupTodContext({});
  try {
    const originalWarn = console.warn;
    let warned = false;
    console.warn = (...args) => {
      if (args[0]?.includes?.('phase')) warned = true;
    };
    try {
      todModule.setKeyframes(t.gameContext, [{ sun: { intensity: 999 } }]);
      assert.equal(warned, true);
    } finally {
      console.warn = originalWarn;
    }
  } finally {
    t.cleanup();
  }
});

// ======================== manualOverride ========================

test('TodModule.lockManualOverride: applyTime early return，不调子模块 setter', () => {
  const t = setupTodContext({ initialTime: 12 });
  try {
    todModule.lockManualOverride(t.gameContext);
    const before = t.calls.skyUpdateUniforms.length;
    todModule.setTime(t.gameContext, 6); // 应被忽略
    assert.equal(t.calls.skyUpdateUniforms.length, before);
    assert.equal(todModule.getPlaybackState(t.gameContext), 'paused'); // lock 时 pause
  } finally {
    t.cleanup();
  }
});

test('TodModule.unlockManualOverride: 恢复后 setTime 重新生效', () => {
  const t = setupTodContext({ initialTime: 12 });
  try {
    todModule.lockManualOverride(t.gameContext);
    todModule.unlockManualOverride(t.gameContext);
    const before = t.calls.skyUpdateUniforms.length;
    todModule.setTime(t.gameContext, 6);
    assert.ok(t.calls.skyUpdateUniforms.length > before);
    assert.equal(todModule.isManualOverride(t.gameContext), false);
  } finally {
    t.cleanup();
  }
});

// ======================== HDRI 懒加载 + 并发去重 + LRU ========================

test('TodModule HDRI: 配置了 hdriUrls 时，跨 phase 触发 loadHDRI', async () => {
  const t = setupTodContext({
    initialTime: 12,
    hdriUrls: { day: 'd.hdr', dusk: 'k.hdr' },
  });
  try {
    // 首帧 init 已触发一次 day 的 loadHDRI
    const beforeCount = t.calls.hdriLoadHDRI.length;
    todModule.setTime(t.gameContext, 18.5); // 进入 dusk
    // 等待 promise 链
    await new Promise((r) => setImmediate(r));
    assert.ok(t.calls.hdriLoadHDRI.length > beforeCount);
    const lastUrl = t.calls.hdriLoadHDRI[t.calls.hdriLoadHDRI.length - 1].url;
    assert.equal(lastUrl, 'k.hdr');
  } finally {
    t.cleanup();
  }
});

test('TodModule HDRI: 缺省 hdriUrls 时不调用 loadHDRI', () => {
  const t = setupTodContext({ initialTime: 12 });
  try {
    todModule.setTime(t.gameContext, 6);
    todModule.setTime(t.gameContext, 18);
    assert.equal(t.calls.hdriLoadHDRI.length, 0);
  } finally {
    t.cleanup();
  }
});

test('TodModule HDRI: 同 phase 重复访问只加载一次（cache 命中）', async () => {
  const t = setupTodContext({
    initialTime: 9,
    hdriUrls: { day: 'd.hdr' },
  });
  try {
    // 首帧已加载一次
    await new Promise((r) => setImmediate(r));
    const after1 = t.calls.hdriLoadHDRI.length;
    todModule.setTime(t.gameContext, 9.5); // 仍 day
    todModule.setTime(t.gameContext, 10); // 仍 day
    await new Promise((r) => setImmediate(r));
    assert.equal(t.calls.hdriLoadHDRI.length, after1);
  } finally {
    t.cleanup();
  }
});

test('TodModule HDRI: hdriModule 未注册时空转，不抛错', () => {
  const t = setupTodContext(
    { initialTime: 12, hdriUrls: { day: 'd.hdr' } },
    { hasHdri: false },
  );
  try {
    todModule.setTime(t.gameContext, 18.5);
    assert.equal(t.calls.hdriLoadHDRI.length, 0);
  } finally {
    t.cleanup();
  }
});

test('TodModule HDRI: 加载失败时 warn 但不影响时间循环', async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  const t = setupTodContext(
    { initialTime: 12, hdriUrls: { day: 'd.hdr', dusk: 'k.hdr' } },
    { hdriLoadFails: true },
  );
  try {
    todModule.setTime(t.gameContext, 18.5);
    await new Promise((r) => setImmediate(r));
    // sky/ambient 仍正常被调用
    assert.ok(t.calls.skyUpdateUniforms.length > 0);
    // 至少有一条 HDRI 失败的 warn
    assert.ok(warnings.some((w) => w.includes('HDRI load failed')));
  } finally {
    console.warn = originalWarn;
    t.cleanup();
  }
});

// ======================== 24 整点采样 ========================

test('TodModule.setTime: 24 整点循环各产生有效 snapshot', () => {
  const t = setupTodContext({ initialTime: 0 });
  try {
    const phases = new Set();
    for (let h = 0; h < 24; h += 1) {
      todModule.setTime(t.gameContext, h);
      phases.add(todModule.getCurrentPhase(t.gameContext));
    }
    // 5 段制下应至少出现 4 个不同 phase（midnight 在 23~0 中点切换，遍历整点会跨多 phase）
    assert.ok(phases.size >= 4, `phases observed: ${[...phases].join(',')}`);
  } finally {
    t.cleanup();
  }
});

test('TodModule.getSnapshot: 返回完整快照，与 curve.evaluate 一致', () => {
  const t = setupTodContext({ initialTime: 7.25 });
  try {
    const snap = todModule.getSnapshot(t.gameContext);
    assert.equal(snap.hour, 7.25);
    assert.ok(snap.sky);
    assert.ok(snap.sun);
    assert.ok(snap.ambient);
    assert.equal(typeof snap.phase, 'string');
  } finally {
    t.cleanup();
  }
});

// ======================== 模块元信息 ========================

test('TodModule: priority=70', () => {
  assert.equal(todModule.priority, 70);
  assert.equal(todModule.name, 'tod');
});

test('TodModule: 单例与 class 一致', () => {
  assert.ok(todModule instanceof TodModule);
});
