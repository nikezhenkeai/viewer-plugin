/**
 * @changelog
 * | 版本   | 变更说明                                           | 关联                                                          |
 * | v1.0.0 | 新增 ShadowModule 单元测试：create/init/apply API | REQ: 20260519-light-shadow-phase1 TECH: phase-1 plan §交付物 |
 * | v1.1.0 | Phase2 扩展：覆盖双 Pass 结构、renderOrder 与 GS 跳过守卫 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §6.1 |
 * | v1.2.0 | applyShadow 用例增强：校验 color/depth 双 pass 顺序、depth 代理创建及 cleanup 清理行为 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §6.1 |
 * | v1.3.0 | ShadowCatcher 结构断言更新为双 Mesh 双 pass；保持 applyShadow depth clone 策略校验 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §6.1 |
 * | v1.4.0 | Phase3 补测：新增 FollowDirectionalShadowModule 的配置映射与跟随同步行为测试 | REQ: 20260520-light-shadow-phase3 TECH: phase-3 plan §6 |
 * | v2.0.0 | 单 ctx 合并适配（GameContext → EngineContext）：删除 createGameContext 依赖（已废弃），改为本地工厂 createTestEngineContext 直接构造 EngineContext mock；修复 init/update 调用从历史的 `{gameContext, ...}` wrapper 形态改为直接传 EngineContext；create 第三参 engineCtx 已删除（configManager 已平铺到 ctx 上）。 | REQ: 20260601-engine-context-unify TECH: ADR-CTX-001 |
 * | v2.1.0 | 语义清零：测试内部变量名 `gameContext` 全量改名为 `engineContext`，与 EngineContext 单 ctx 命名对齐（仅变量名重命名，断言/行为不变）。 | REQ: 20260601-engine-context-unify TECH: ADR-CTX-001 |
 * /@changelog
 *
 * @author fancylin
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const THREE = require('three');

const { createEngineWorld } = require('../dist/cjs/infranstructure/viewers/scene-viewer/types/ecs.js');
const { rendererModule } = require('../dist/cjs/infranstructure/viewers/scene-viewer/renderer/renderer-module.js');
const { shadowModule } = require('../dist/cjs/infranstructure/viewers/scene-viewer/light/shadow/shadow-module.js');
const {
  followDirectionalShadowModule,
} = require('../dist/cjs/infranstructure/viewers/scene-viewer/light/directional/follow-directional-shadow-module.js');
const { lightModule } = require('../dist/cjs/infranstructure/viewers/scene-viewer/light/light-module.js');

/**
 * 测试专用：构造最小 EngineContext mock。
 *
 * v2.0.0：原 createGameContext 已随 GameContext 合并到 EngineContext 一并删除。
 * 测试需要的最小字段：world / __modules / configManager（部分模块 create 内会读 ctx.configManager）。
 * 其它字段（dt/elapsed/tick/clock/container/engine）按需提供哑实现，不参与本测试断言。
 */
function createTestEngineContext({ configManager } = {}) {
  return {
    world: createEngineWorld(),
    __modules: new Map(),
    tick: 0,
    dt: 0,
    elapsed: 0,
    clock: null,
    container: null,
    engine: null,
    configManager: configManager ?? { getLightingConfig: () => undefined },
  };
}

function createShadowContext() {
  const engineContext = createTestEngineContext();
  const shadowState = shadowModule.create(engineContext, {});
  engineContext.__modules.set(shadowModule, shadowState);
  return { engineContext, shadowState };
}

test('ShadowModule.create: 应创建双 Mesh 双 Pass ShadowCatcher', () => {
  const { shadowState } = createShadowContext();
  const { shadowCatcher, shadowDepthMesh, shadowColorMesh } = shadowState;

  assert.equal(shadowCatcher.name, 'ShadowCatcher');
  assert.equal(shadowCatcher.type, 'Group');
  assert.equal(shadowCatcher.children.includes(shadowDepthMesh), true);
  assert.equal(shadowCatcher.children.includes(shadowColorMesh), true);

  assert.equal(shadowDepthMesh.renderOrder, 1);
  assert.equal(shadowDepthMesh.material.depthWrite, true);
  assert.equal(shadowDepthMesh.material.depthTest, true);
  assert.equal(shadowDepthMesh.material.colorWrite, false);
  assert.equal(shadowDepthMesh.material.transparent, true);

  assert.equal(shadowColorMesh.renderOrder, 2);
  assert.equal(shadowColorMesh.material.depthWrite, false);
  assert.equal(shadowColorMesh.material.depthTest, true);
  assert.equal(shadowColorMesh.material.colorWrite, true);
  assert.equal(shadowColorMesh.material.transparent, true);
  assert.equal(shadowColorMesh.material.depthFunc, THREE.LessEqualDepth);
  assert.equal(shadowColorMesh.material.opacity, 1);
  assert.equal(shadowCatcher.position.y, 0);
  assert.equal(shadowCatcher.visible, false);
});

test('ShadowModule.applyShadow: 应递归设置 cast/receive 并跳过 GaussianSplatting 网格', () => {
  const { engineContext } = createShadowContext();

  const root = new THREE.Group();
  const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const meshB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const gsMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  gsMesh.userData.isGaussianSplattingMesh = true;
  root.add(meshA);
  root.add(meshB);
  root.add(gsMesh);

  shadowModule.applyShadow(engineContext, root, { cast: false, receive: true });
  assert.equal(meshA.castShadow, false);
  assert.equal(meshA.receiveShadow, true);
  assert.equal(meshB.castShadow, false);
  assert.equal(meshB.receiveShadow, true);
  assert.equal(gsMesh.castShadow, false);
  assert.equal(gsMesh.receiveShadow, false);
});


test('ShadowModule.setDebugReceiverModel: 应登记并按"仅接收阴影"策略应用', () => {
  const { engineContext, shadowState } = createShadowContext();

  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  root.add(mesh);

  shadowModule.setDebugReceiverModel(engineContext, root);

  assert.equal(shadowState.debugReceiverModel, root);
  assert.equal(mesh.castShadow, false);
  assert.equal(mesh.receiveShadow, true);
});

test('ShadowModule ShadowCatcher API: 应作用到 Group 与 ColorPass', () => {
  const { engineContext, shadowState } = createShadowContext();

  shadowModule.setShadowCatcherVisible(engineContext, false);
  assert.equal(shadowState.shadowCatcher.visible, false);

  shadowModule.setShadowCatcherY(engineContext, 3);
  assert.equal(shadowState.shadowCatcher.position.y, 3);

  shadowModule.setShadowCatcherOpacity(engineContext, 0.7);
  assert.equal(shadowState.shadowColorMesh.material.opacity, 0.7);


});

test('ShadowModule.init/cleanup: 应向 scene 挂载并移除 ShadowCatcher', () => {
  const { engineContext, shadowState } = createShadowContext();
  const scene = new THREE.Scene();

  engineContext.__modules.set(rendererModule, { scene });

  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  root.add(mesh);
  shadowModule.applyShadow(engineContext, root, { cast: false, receive: true });
  const depthProxy = shadowState.depthProxyMap.get(mesh);
  assert.equal(Boolean(depthProxy), true);

  // v2.0.0：init 直接收 EngineContext（不再是 {gameContext, configManager} wrapper）
  // configManager 已挂在 EngineContext 上（createTestEngineContext 默认提供）
  const cleanup = shadowModule.init(engineContext);
  assert.equal(scene.children.includes(shadowState.shadowCatcher), true);

  cleanup();
  assert.equal(scene.children.includes(shadowState.shadowCatcher), false);
  assert.equal(depthProxy.parent, null);
  assert.equal(shadowState.debugReceiverModel, null);
});

test('ShadowModule.setShadowAppearance: 应更新已有 color pass 材质', () => {
  const { engineContext, shadowState } = createShadowContext();
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  root.add(mesh);

  shadowModule.applyShadow(engineContext, root, { cast: false, receive: true });
  shadowModule.setShadowAppearance(engineContext, { color: '#123456', opacity: 0.8 });

  assert.equal(mesh.material.color.getHex(), 0x123456);
  assert.equal(mesh.material.opacity, 0.8);
  assert.equal(shadowState.shadowColorMesh.material.color.getHex(), 0x123456);
  assert.equal(shadowState.shadowColorMesh.material.opacity, 0.8);
});

test('ShadowModule.setupLightMesh: 应按 cloneAsLightMesh 创建并跟随 worldOffset', async () => {
  const { engineContext, shadowState } = createShadowContext();
  const scene = new THREE.Scene();
  engineContext.__modules.set(rendererModule, { scene });

  const collisionRoot = new THREE.Group();
  const sourceMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  collisionRoot.add(sourceMesh);

  const lightMesh = await shadowModule.setupLightMesh(engineContext, {
    collisionRoot,
    collision: {
      url: './collision.glb',
      transform: {
        position: [10, 2, 3],
        rotation: [0, 90, 0],
        scale: [2, 2, 2],
      },
      cloneAsLightMesh: true,
    },
    shadow: {
      opacity: 0.5,
      lightMesh: { visible: false, followWorldOffset: true },
    },
  });

  assert.equal(Boolean(lightMesh), true);
  assert.equal(scene.children.includes(lightMesh), true);
  assert.equal(lightMesh.visible, false);
  assert.deepEqual(lightMesh.position.toArray(), [10, 2, 3]);
  assert.equal(Math.round(lightMesh.rotation.y * 1000) / 1000, Math.round((Math.PI / 2) * 1000) / 1000);
  assert.deepEqual(lightMesh.scale.toArray(), [2, 2, 2]);
  assert.equal(shadowState.lightMesh, lightMesh);

  shadowModule.onWorldOffsetChanged(engineContext, new THREE.Vector3(4, 0, 6), new THREE.Vector3(4, 0, 6));
  assert.deepEqual(lightMesh.position.toArray(), [6, 2, -3]);
});

test('FollowDirectionalShadowModule.create/init: 应按配置创建并挂载到 LightGroup', () => {
  // v2.0.0：configManager 现在是 EngineContext 的平铺字段，create 仅 2 参（不再有第三参 engineCtx）
  const engineContext = createTestEngineContext({
    configManager: {
      getLightingConfig: () => ({
        shadow: {
          followDirectional: {
            enabled: true,
            name: '__hero_follow_shadow',
            color: '#ffaa00',
            intensity: 1.5,
            offset: [1, 2, 3],
            targetOffset: [0, 1, 0],
            shadow: {
              enabled: true,
              mapSize: 1024,
              camera: {
                left: -8,
                right: 9,
                top: 7,
                bottom: -6,
                near: 0.2,
                far: 45,
              },
              bias: -0.001,
              normalBias: 0.05,
            },
          },
        },
      }),
    },
  });
  const lightGroup = new THREE.Group();
  engineContext.__modules.set(lightModule, { lightGroup });

  const moduleState = followDirectionalShadowModule.create(engineContext, {});

  engineContext.__modules.set(followDirectionalShadowModule, moduleState);
  assert.equal(moduleState.light.name, '__hero_follow_shadow');
  assert.equal(moduleState.light.color.getHex(), 0xffaa00);
  assert.equal(moduleState.light.intensity, 1.5);
  assert.deepEqual(moduleState.offset.toArray(), [1, 2, 3]);
  assert.deepEqual(moduleState.targetOffset.toArray(), [0, 1, 0]);
  assert.equal(moduleState.light.shadow.mapSize.x, 1024);
  assert.equal(moduleState.light.shadow.camera.left, -8);
  assert.equal(moduleState.light.shadow.camera.right, 9);
  assert.equal(moduleState.light.shadow.camera.top, 7);
  assert.equal(moduleState.light.shadow.camera.bottom, -6);
  assert.equal(moduleState.light.shadow.camera.near, 0.2);
  assert.equal(moduleState.light.shadow.camera.far, 45);
  assert.equal(moduleState.light.shadow.bias, -0.001);
  assert.equal(moduleState.light.shadow.normalBias, 0.05);

  // v2.0.0：init 直接收 EngineContext
  const cleanup = followDirectionalShadowModule.init(engineContext);
  assert.equal(lightGroup.children.includes(moduleState.light), true);
  assert.equal(lightGroup.children.includes(moduleState.target), true);

  cleanup();
  assert.equal(lightGroup.children.includes(moduleState.light), false);
  assert.equal(lightGroup.children.includes(moduleState.target), false);
});

test('FollowDirectionalShadowModule.update/sync: 应按 targetGetter 同步位置', () => {
  const engineContext = createTestEngineContext({
    configManager: {
      getLightingConfig: () => ({
        shadow: {
          followDirectional: {
            enabled: true,
            offset: [2, 3, 4],
            targetOffset: [0, 1, 0],
          },
        },
      }),
    },
  });

  const moduleState = followDirectionalShadowModule.create(engineContext, {});
  engineContext.__modules.set(followDirectionalShadowModule, moduleState);

  followDirectionalShadowModule.setTargetGetter(engineContext, () => new THREE.Vector3(10, 5, -1));
  // v2.0.0：update(dt, ctx) 第二参直接收 EngineContext
  followDirectionalShadowModule.update(0.016, engineContext);

  assert.deepEqual(moduleState.light.position.toArray(), [12, 8, 3]);
  assert.deepEqual(moduleState.target.position.toArray(), [10, 6, -1]);

  followDirectionalShadowModule.setTargetGetter(engineContext, () => null);
  followDirectionalShadowModule.update(0.016, engineContext);
  assert.deepEqual(moduleState.light.position.toArray(), [12, 8, 3]);
});
