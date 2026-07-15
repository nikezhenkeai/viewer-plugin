/**
 * @changelog
 * - v1.1.0 新增：覆盖合并失败弹窗与强制合并交互
 * - v1.0.0 新增：验证动画列表 Loop 列 checkbox 开关行为

 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
/// <reference types="vitest/globals" />

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

import AnimationList from './AnimationList.vue';
import { useClipsStore } from '../stores/clips';
import { useProjectStore } from '../stores/project';

describe('AnimationList', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('合并失败时弹窗展示原因，并可触发强制合并', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);

    const projectStore = useProjectStore();
    const clipsStore = useClipsStore();

    projectStore.addFile({
      id: 'f1',
      name: 'hero.glb',
      size: 1024,
      arrayBuffer: new ArrayBuffer(8),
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
      arrayBuffer: new ArrayBuffer(8),
      isTarget: false,
      dracoCompressed: false,
      meshVertexCount: 0,
      jointCount: 0,
      animationCount: 0,
    });

    projectStore.setTarget('f1');
    projectStore.setActive('f2');

    clipsStore.replaceClipsForFile('f2', [{ name: 'slash_combo', duration: 1.2 }], []);

    const loadSpy = vi.spyOn((await import('../services/three-preview')).threePreview, 'load').mockResolvedValue({
      clips: [],
      availableMorphTargets: [],
      stats: { meshVertexCount: 0, jointCount: 0, animationCount: 0 },
    });

    const mergeSpy = vi.spyOn(clipsStore, 'mergeClips')
      .mockReturnValueOnce({
        mergedCount: 0,
        mergedClipNames: [],
        force: false,
        issues: [{
          sourceClipId: clipsStore.clips[0].id,
          sourceFileId: 'f2',
          sourceClipName: 'slash_combo',
          mergedName: 'slash_combo',
          code: 'strict_node_mapping_failed',
          missingNodeMappings: ['Spine'],
          droppedTrackCount: 1,
          droppedBoneScaleTrackCount: 0,
        }],
      })
      .mockReturnValueOnce({
        mergedCount: 1,
        mergedClipNames: ['slash_combo'],
        force: true,
        issues: [],
      });

    const wrapper = mount(AnimationList, {
      global: {
        plugins: [pinia],
      },
    });

    const mergeCheckbox = wrapper.find('tbody input[type="checkbox"]');
    await mergeCheckbox.setValue(true);
    await wrapper.get('[data-testid="merge-to-target-btn"]').trigger('click');
    await Promise.resolve();
    await Promise.resolve();


    expect(wrapper.find('[data-testid="merge-error-dialog"]').exists()).toBe(true);

    expect(wrapper.text()).toContain('存在无法映射的骨骼节点');

    await wrapper.get('[data-testid="force-merge-btn"]').trigger('click');
    expect(mergeSpy).toHaveBeenLastCalledWith('f1', [clipsStore.clips[0].id], { force: true });
    expect(loadSpy).toHaveBeenCalledTimes(2);
  });

  it('Loop 列 checkbox 可切换并回写 meta.loop', async () => {

    const pinia = createPinia();
    setActivePinia(pinia);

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
    projectStore.setTarget('f1');
    projectStore.setActive('f1');

    clipsStore.replaceClipsForFile('f1', [{ name: 'attack_once_jump_up', duration: 1.2 }], []);

    const clip = clipsStore.clips[0];
    expect(clip.meta.loop).toBe(true);

    const wrapper = mount(AnimationList, {
      global: {
        plugins: [pinia],
      },
    });

    const loopCheckbox = wrapper.get(`[data-testid="loop-checkbox-${clip.id}"]`);
    await loopCheckbox.setValue(false);
    expect(clipsStore.clips[0].meta.loop).toBe(false);

    await loopCheckbox.setValue(true);
    expect(clipsStore.clips[0].meta.loop).toBe(true);
  });
});
