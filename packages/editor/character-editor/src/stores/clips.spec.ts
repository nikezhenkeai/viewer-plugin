/**
 * @changelog
 * - v1.4.0 新增：覆盖删除 clip 后的选中态与预览同步行为
 * - v1.3.0 新增：覆盖阶段3 改名校验与导入自动计算 meta

 * - v1.2.0 重构：测试改为验证 glTF 原始 morph target 状态，不再依赖预设字段

 * - v1.1.0 调整：移除阶段1 mock 初始数据依赖，改为导入后真实状态测试
 * - v1.0.0 新增：阶段一 clips store 关键行为测试
 * - 关联：REQ feat-character-editor TECH: stage-2-load-preview
 * /@changelog
 *
 * @author DannyCheung
 */
/// <reference types="vitest/globals" />

import { createPinia, setActivePinia } from 'pinia';

import { threePreview } from '../services/three-preview';
import { useProjectStore } from './project';
import { useClipsStore } from './clips';


function seedImportedState() {
  const projectStore = useProjectStore();
  const clipsStore = useClipsStore();

  projectStore.addFile({
    id: 'f1',
    name: 'hero.glb',
    size: 1024,
    isTarget: true,
    dracoCompressed: false,
    meshVertexCount: 0,
    jointCount: 0,
    animationCount: 0,
  });

  projectStore.addFile({
    id: 'f2',
    name: 'extra.glb',
    size: 2048,
    isTarget: false,
    dracoCompressed: false,
    meshVertexCount: 0,
    jointCount: 0,
    animationCount: 0,
  });

  clipsStore.replaceClipsForFile('f1', [{ name: 'idle_breathing', duration: 3.2 }], [
    'Blink_L',
    'Happy',
    'viseme_aa',
  ]);
  clipsStore.replaceClipsForFile('f2', [{ name: 'slash_combo_1', duration: 1.4 }], ['JawOpen', 'mouthSmile']);

  return { projectStore, clipsStore };
}

describe('useClipsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });


  it('兼容旧状态：缺失 morphValidation 时仍能读取 selectedClip', () => {
    const { clipsStore } = seedImportedState();
    const { morphValidation: _removed, ...legacyClip } = clipsStore.clips[0] as typeof clipsStore.clips[number] & {
      morphValidation?: unknown;
    };

    clipsStore.clips[0] = legacyClip as typeof clipsStore.clips[number];
    clipsStore.selectClip(legacyClip.id);

    expect(clipsStore.selectedClip).not.toBeNull();
    expect(clipsStore.selectedClip?.morphValidation.channels).toEqual([]);
  });

  it('updateMorphWeight 会更新指定 glTF morph target 权重', () => {
    const { clipsStore } = seedImportedState();
    const selectedId = clipsStore.clips.find((clip) => clip.fileId === 'f1')?.id as string;
    clipsStore.selectClip(selectedId);

    clipsStore.updateMorphWeight(selectedId, 'Happy', 0.66);
    const selected = clipsStore.selectedClip;
    const happy = selected?.morphValidation.channels.find((item) => item.channel === 'Happy');

    expect(happy?.weight).toBe(0.66);
  });

  it('mergeClips 会复制来源动画并保留原始 morph target 字段', () => {
    const { clipsStore } = seedImportedState();
    const sourceClipId = clipsStore.clips.find((item) => item.fileId === 'f2')?.id as string;
    const injectSpy = vi.spyOn(threePreview, 'mergeClipToFile').mockReturnValue({
      ok: true,
      missingNodeMappings: [],
      droppedTrackCount: 0,
      droppedBoneScaleTrackCount: 0,
      mergedTrackCount: 1,
    });


    clipsStore.renameClip(sourceClipId, 'slash_combo_renamed');
    clipsStore.updateMorphWeight(sourceClipId, 'JawOpen', 0.4);
    clipsStore.mergeClips('f1', [sourceClipId]);

    const merged = clipsStore.clips.find((item) => item.fileId === 'f1' && item.originalName.includes('slash_combo_renamed'));
    expect(injectSpy).toHaveBeenCalledWith('f2', 'slash_combo_renamed', 'f1', 'slash_combo_renamed', { force: false });


    expect(merged).toBeTruthy();
    expect(merged?.meta.name).toBe('slash_combo_renamed');
    expect(merged?.computedMeta.name).toBe('slash_combo_renamed');
    expect(merged?.morphValidation.channels.map((item) => item.channel)).toEqual(['JawOpen', 'mouthSmile']);
    expect(merged?.morphValidation.channels.find((item) => item.channel === 'JawOpen')?.weight).toBe(0.4);
  });


  it('mergeClips 失败时返回可读问题明细并支持 force 参数透传', () => {
    const { clipsStore } = seedImportedState();
    const sourceClipId = clipsStore.clips.find((item) => item.fileId === 'f2')?.id as string;
    const injectSpy = vi.spyOn(threePreview, 'mergeClipToFile').mockReturnValue({
      ok: false,
      code: 'strict_node_mapping_failed',
      missingNodeMappings: ['Spine'],
      droppedTrackCount: 1,
      droppedBoneScaleTrackCount: 0,
      mergedTrackCount: 0,
    });

    const strictResult = clipsStore.mergeClips('f1', [sourceClipId], { force: false });
    expect(strictResult.mergedCount).toBe(0);
    expect(strictResult.issues[0]?.code).toBe('strict_node_mapping_failed');
    expect(strictResult.issues[0]?.missingNodeMappings).toEqual(['Spine']);
    expect(injectSpy).toHaveBeenLastCalledWith('f2', 'slash_combo_1', 'f1', 'slash_combo_1', { force: false });

    clipsStore.mergeClips('f1', [sourceClipId], { force: true });
    expect(injectSpy).toHaveBeenLastCalledWith('f2', 'slash_combo_1', 'f1', 'slash_combo_1', { force: true });
  });

  it('renameClip 对同文件重名返回冲突且不修改原值', () => {

    const { clipsStore } = seedImportedState();
    const targetClip = clipsStore.clips.find((item) => item.fileId === 'f1') as (typeof clipsStore.clips)[number];

    clipsStore.clips = [
      ...clipsStore.clips,
      {
        ...targetClip,
        id: 'f1::idle_copy::99',
        currentName: 'idle_copy',
        originalName: 'idle_copy',
      },
    ];

    const result = clipsStore.renameClip(targetClip.id, 'idle_copy');

    expect(result.ok).toBe(false);
    expect(result.conflict).toBe('f1::idle_copy::99');
    expect(clipsStore.clips.find((clip) => clip.id === targetClip.id)?.currentName).toBe('idle_breathing');
  });

  it('replaceClipsForFile 会按阶段3规则生成 computedMeta', () => {
    const { clipsStore } = seedImportedState();

    clipsStore.replaceClipsForFile('f3', [{ name: 'run_forward', duration: 2 }], []);

    const clip = clipsStore.clips.find((item) => item.fileId === 'f3');
    expect(clip?.computedMeta.gait).toBe('run');
    expect(clip?.computedMeta.loop).toBe(true);
    expect(clip?.computedMeta.authoredSpeedMps).toBe(4.2);
    expect(clip?.meta.minScale).toBe(0.7);
    expect(clip?.meta.maxScale).toBe(1.5);
  });

  it('deleteClip 会移除条目并同步 preview 与选中项', () => {
    const { clipsStore, projectStore } = seedImportedState();
    const removeSpy = vi.spyOn(threePreview, 'removeClip').mockReturnValue(true);

    const deletingId = clipsStore.clips.find((clip) => clip.fileId === 'f1')?.id as string;
    const deletingClip = clipsStore.clips.find((clip) => clip.id === deletingId);

    const ok = clipsStore.deleteClip(deletingId);

    expect(ok).toBe(true);
    expect(removeSpy).toHaveBeenCalledWith('f1', deletingClip?.currentName);
    expect(clipsStore.clips.some((clip) => clip.id === deletingId)).toBe(false);
    expect(clipsStore.selectedClipId).toBe(clipsStore.clips[0]?.id ?? null);
    expect(projectStore.files.find((file) => file.id === 'f1')?.animationCount).toBe(0);
  });
});


