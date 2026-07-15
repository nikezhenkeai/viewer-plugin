/**
 * @changelog
 * - v1.5.0 调整：删除动画改为自定义确认弹窗交互测试
 * - v1.4.0 新增：覆盖删除动画按钮二次确认与删除执行

 * - v1.3.0 新增：覆盖阶段3 改名校验提示与新滑杆定位

 * - v1.2.0 重构：测试改为验证真实 morph target 渲染与滑杆交互

 * - v1.1.0 调整：测试改为导入后真实状态，不依赖阶段1 mock 初始数据
 * - v1.0.0 新增：参数面板阶段一渲染与形变交互测试
 * - 关联：REQ feat-character-editor TECH: stage-2-load-preview
 * /@changelog
 *
 * @author DannyCheung
 */
/// <reference types="vitest/globals" />

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

import ParamPanel from './ParamPanel.vue';
import { useClipsStore } from '../stores/clips';

function seedClip(store: ReturnType<typeof useClipsStore>) {
  store.replaceClipsForFile(
    'f1',
    [{ name: 'idle_breathing', duration: 3.2 }],
    ['Blink_L', 'Happy', 'viseme_aa'],
  );
}

describe('ParamPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('旧状态缺失 morphValidation 时可以正常渲染真实 morph target 面板', () => {
    const pinia = createPinia();
    setActivePinia(pinia);

    const store = useClipsStore();
    seedClip(store);
    const { morphValidation: _removed, ...legacyClip } = store.clips[0] as typeof store.clips[number] & {
      morphValidation?: unknown;
    };
    store.clips[0] = legacyClip as typeof store.clips[number];
    store.selectClip(legacyClip.id);

    const wrapper = mount(ParamPanel, {
      global: {
        plugins: [pinia],
      },
    });

    expect(wrapper.text()).toContain('形变验证（Morph Targets）');
    expect(wrapper.text()).toContain('当前模型未检测到 morph targets');
  });

  it('修改 morph target 滑杆会更新 store', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useClipsStore();
    seedClip(store);

    const wrapper = mount(ParamPanel, {
      global: {
        plugins: [pinia],
      },
    });

    const morphSlider = wrapper.get('[data-testid="morph-slider-Blink_L"]');
    await morphSlider.setValue('0.75');

    expect(store.selectedClip?.morphValidation.channels.find((item) => item.channel === 'Blink_L')?.weight).toBe(0.75);
  });

  it('改名输入非法字符时展示错误提示', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useClipsStore();
    seedClip(store);

    const wrapper = mount(ParamPanel, {
      global: {
        plugins: [pinia],
      },
    });

    await wrapper.get('[data-testid="clip-name-input"]').setValue('idle walk');


    expect(wrapper.text()).toContain('仅允许字母、数字、下划线和中划线');
  });

  it('点击删除当前动画会弹出自定义确认框，确认后才删除', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useClipsStore();
    seedClip(store);

    const wrapper = mount(ParamPanel, {
      global: {
        plugins: [pinia],
      },
    });

    await wrapper.get('[data-testid="delete-clip-btn"]').trigger('click');
    expect(wrapper.find('[data-testid="delete-clip-dialog"]').exists()).toBe(true);

    await wrapper.get('[data-testid="confirm-delete-clip-btn"]').trigger('click');

    expect(store.clips).toHaveLength(0);
    expect(store.selectedClipId).toBeNull();
  });

});


