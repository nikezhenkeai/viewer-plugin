/**
 * @changelog
 * | 版本   | 变更说明                                                                    | 关联                                                              |
 * | v1.0.0 | Phase5：新增 AudioZoneModule（玩家位置检测 + enter/leave 差集联动）        | REQ: 20260527-audio-ecs-module TECH: audio/plan/phase-5-audio-zone |
 * | v1.1.0 | 移除 EngineContext.character 依赖，改用 getSceneManagerInstance() 直读 characterManager（过渡方案，待 character ECS 化后切 getModule(ctx, characterModule)） | EVOL-20260529-001-remove-character-provider TECH: audio/plan/phase-5-audio-zone.md §4 方案 B 回滚 |
 * | v2.0.0 | Breaking 重构：合并 GameContext 进 EngineContext —— 删 `import { GameContext }`、`create` 改用 ctx:EngineContext 直接读 configManager（不再依赖 engineCtx 第三参）、`init/update/dispose` 中 `context.gameContext` 二级访问改为直接使用 ctx；isModuleRegistered 参数类型改为 EngineContext | REQ: merge-game-context-into-engine-context TECH: thirdroom 对齐 |
 * /@changelog
 *
 * @author fancylin
 */

import * as THREE from 'three';
import type { AudioConfig } from '../../../../../types/gs';
import type { IEngineModule, EngineContext, ModuleLoader, ConfigManagerLike } from '../../types/engine';
import { getModule, removeModuleState } from '../../types/ecs';
import type { AudioZoneState } from '../types';
import { buildZoneRuntime, isPointInZone } from './zone-utils';
import { bgmModule } from '../bgm/bgm-module';
import { sfxModule } from '../sfx/sfx-module';
import { getSceneManagerInstance } from '../../scene-manager';

function isModuleRegistered(ctx: EngineContext, moduleDef: { name: string }): boolean {
  return ctx.__modules.has(moduleDef as never);
}

export class AudioZoneModule implements IEngineModule<AudioZoneState> {
  readonly name = 'audioZone';

  readonly priority = 74;

  create(ctx: EngineContext, _loader: ModuleLoader): AudioZoneState {
    const audio = (ctx.configManager as ConfigManagerLike | undefined)?.getAudioConfig?.() as AudioConfig | undefined;

    return {
      zones: (audio?.audioZones ?? []).map((zone) => buildZoneRuntime(zone)),
      prevInside: new Set<string>(),
      tmpPos: new THREE.Vector3(),
      detectInterval: 1,
      frameCounter: 0,
    };
  }

  init(context: EngineContext): () => void {
    const state = getModule<AudioZoneState>(context, audioZoneModule);
    console.log(`[AudioZoneModule] init done: zones=${state.zones.length}, detectInterval=${state.detectInterval}`);
    return () => {
      state.prevInside.clear();
    };
  }

  update(_deltaTime: number, context: EngineContext): void {
    const state = getModule<AudioZoneState>(context, audioZoneModule);

    state.frameCounter += 1;
    if (state.frameCounter % state.detectInterval !== 0) {
      return;
    }

    // EVOL-20260529-001：通过 sceneManager 单例直读角色位置（过渡方案）
    // 链路兜底：单例为 null（dispose 后） / characterManager 为 null（角色未就绪）
    //          / activeCharacter 为 null → 整链路 optional chaining 返回 null，跳过本帧
    const playerPos = getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition() ?? null;
    if (!playerPos) {
      return;
    }
    state.tmpPos.copy(playerPos);

    const currInside = new Set<string>();
    for (const zone of state.zones) {
      if (isPointInZone(state.tmpPos, zone)) {
        currInside.add(zone.id);
      }
    }

    for (const id of currInside) {
      if (!state.prevInside.has(id)) {
        if (isModuleRegistered(context, bgmModule)) {
          bgmModule.handleZoneEnter(context, id);
        }
        if (isModuleRegistered(context, sfxModule)) {
          sfxModule.handleZoneEnter(context, id);
        }
      }
    }

    for (const id of state.prevInside) {
      if (!currInside.has(id)) {
        if (isModuleRegistered(context, bgmModule)) {
          bgmModule.handleZoneLeave(context, id);
        }
        if (isModuleRegistered(context, sfxModule)) {
          sfxModule.handleZoneLeave(context, id);
        }
      }
    }

    state.prevInside = currInside;
  }

  dispose(context: EngineContext): void {
    const state = getModule<AudioZoneState>(context, audioZoneModule);
    state.zones = [];
    state.prevInside.clear();
    removeModuleState(context, audioZoneModule);
  }
}

export const audioZoneModule = new AudioZoneModule();
