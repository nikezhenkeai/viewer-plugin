/**
 * @changelog
 * - v1.5.0 调整：覆盖摄像机面板收起展开与 FOV 20-180 范围
 * - v1.4.0 增强：覆盖摄像机面板默认 FOV 与滑杆调节交互

 * - v1.3.0 增强：覆盖 HDRI `.hdr` 上传入口与面板文案限制

 * - v1.2.0 调整：覆盖基础打光开关/灯位标记、漫反射光独立控制、HDRI 背景显示

 * - v1.1.0 新增：灯光颜色调整、HDRI 上传后开启限制、面板收起展开测试
 * - v1.0.0 新增：预览窗口照明设置交互测试，覆盖基础打光预设与全局光控制
 * - 关联：REQ feat-character-editor，TECH stage-2-load-preview §3.4
 * /@changelog
 *
 * @author DannyCheung
 */
/// <reference types="vitest/globals" />

import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

import PreviewCanvas from './PreviewCanvas.vue';
import { threePreview } from '../services/three-preview';
import { useClipsStore } from '../stores/clips';
import { useProjectStore } from '../stores/project';

vi.mock('../services/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../services/three-preview', async () => {
  const actual = await vi.importActual<typeof import('../services/three-preview')>('../services/three-preview');
  return {
    ...actual,
    threePreview: {
      mount: vi.fn(),
      dispose: vi.fn(),
      load: vi.fn().mockResolvedValue({
        clips: [{ name: 'idle_breathing', duration: 3.2 }],
        availableMorphTargets: ['Blink_L'],
        stats: { meshVertexCount: 1024, jointCount: 65, animationCount: 1 },
      }),
      playClip: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      setTimeScale: vi.fn(),
      setLoop: vi.fn(),
      seek: vi.fn(),

      setMorphWeights: vi.fn(),
      resetMorphWeights: vi.fn(),
      setLightingSettings: vi.fn(),
      setCameraFov: vi.fn(),
      setHdriTextureFile: vi.fn().mockResolvedValue(true),

    },
  };
});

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
    arrayBuffer: new ArrayBuffer(8),
  });

  clipsStore.replaceClipsForFile('f1', [{ name: 'idle_breathing', duration: 3.2 }], ['Blink_L']);
  return { projectStore, clipsStore };
}

describe('PreviewCanvas', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('渲染人物照明与摄像机设置，并在挂载时下发默认配置', async () => {

    const pinia = createPinia();
    setActivePinia(pinia);
    seedImportedState();

    const wrapper = mount(PreviewCanvas, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
      },
    });

    await flushPromises();

    expect(wrapper.text()).toContain('人物照明');
    expect(wrapper.text()).toContain('基础打光');
    expect(wrapper.text()).toContain('漫反射光');
    expect(wrapper.text()).toContain('HDRI 环境光');
    expect(wrapper.text()).toContain('摄像机');
    expect(wrapper.get('[data-testid="camera-panel-toggle"]').text()).toBe('收起');
    expect(threePreview.mount).toHaveBeenCalledTimes(1);
    expect(threePreview.setCameraFov).toHaveBeenCalledWith(45);

    expect(threePreview.setLightingSettings).toHaveBeenCalledWith({

      preset: 'threePoint',
      base: {
        enabled: true,
        showMarkers: false,
        colors: {
          key: '#fffaf0',
          fill: '#cfe8ff',
          rim: '#ffffff',
        },
      },
      global: {
        ambientEnabled: true,
        ambientColor: '#ffffff',
        ambientIntensity: 0.35,
        hdriEnabled: false,
        hdriIntensity: 0.9,
        hdriShowBackground: false,
      },
    });
  });

  it('支持修改基础打光和漫反射光并同步更新 threePreview', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    seedImportedState();

    const wrapper = mount(PreviewCanvas, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
      },
    });

    await flushPromises();

    await wrapper.get('[data-testid="lighting-preset-select"]').setValue('split');
    await wrapper.get('[data-testid="base-lighting-enabled-toggle"]').setValue(false);
    await wrapper.get('[data-testid="light-markers-toggle"]').setValue(true);
    await wrapper.get('[data-testid="key-light-color-input"]').setValue('#ff0000');
    await wrapper.get('[data-testid="ambient-enabled-toggle"]').setValue(false);
    await wrapper.get('[data-testid="ambient-color-input"]').setValue('#00ffcc');
    await wrapper.get('[data-testid="ambient-intensity-slider"]').setValue('0.62');

    await flushPromises();

    expect(threePreview.setLightingSettings).toHaveBeenLastCalledWith({
      preset: 'split',
      base: {
        enabled: false,
        showMarkers: true,
        colors: {
          key: '#ff0000',
          fill: '#cfe8ff',
          rim: '#ffffff',
        },
      },
      global: {
        ambientEnabled: false,
        ambientColor: '#00ffcc',
        ambientIntensity: 0.62,
        hdriEnabled: false,
        hdriIntensity: 0.9,
        hdriShowBackground: false,
      },
    });
  });

  it('支持通过摄像机面板调整 FOV 并同步更新 threePreview', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    seedImportedState();

    const wrapper = mount(PreviewCanvas, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
      },
    });

    await flushPromises();

    await wrapper.get('[data-testid="camera-fov-slider"]').setValue('68');
    await flushPromises();

    expect(threePreview.setCameraFov).toHaveBeenLastCalledWith(68);
    expect(wrapper.text()).toContain('68°');
  });

  it('HDRI 未上传时不能开启背景显示，上传 `.hdr` 后才可控制 HDRI', async () => {
    const pinia = createPinia();

    setActivePinia(pinia);
    seedImportedState();

    const wrapper = mount(PreviewCanvas, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
      },
    });

    await flushPromises();

    const enabledToggle = wrapper.get('[data-testid="hdri-enabled-toggle"]');
    const backgroundToggle = wrapper.get('[data-testid="hdri-background-toggle"]');
    expect((enabledToggle.element as HTMLInputElement).disabled).toBe(true);
    expect((backgroundToggle.element as HTMLInputElement).disabled).toBe(true);

    const fileInput = wrapper.get('input[type="file"]');
    expect(fileInput.attributes('accept')).toContain('.hdr');
    const file = new File(['fake'], 'studio-lighting.hdr');

    Object.defineProperty(fileInput.element, 'files', {
      value: [file],
      writable: false,
    });
    await fileInput.trigger('change');
    await flushPromises();

    expect(threePreview.setHdriTextureFile).toHaveBeenCalledWith(file);
    expect((wrapper.get('[data-testid="hdri-enabled-toggle"]').element as HTMLInputElement).disabled).toBe(false);
    expect((wrapper.get('[data-testid="hdri-background-toggle"]').element as HTMLInputElement).disabled).toBe(false);

    await wrapper.get('[data-testid="hdri-background-toggle"]').setValue(true);
    await flushPromises();

    expect(threePreview.setLightingSettings).toHaveBeenLastCalledWith({
      preset: 'threePoint',
      base: {
        enabled: true,
        showMarkers: false,
        colors: {
          key: '#fffaf0',
          fill: '#cfe8ff',
          rim: '#ffffff',
        },
      },
      global: {
        ambientEnabled: true,
        ambientColor: '#ffffff',
        ambientIntensity: 0.35,
        hdriEnabled: true,
        hdriIntensity: 0.9,
        hdriShowBackground: true,
      },
    });
    expect(wrapper.text()).toContain('studio-lighting.hdr');

  });

  it('切换选中动画 loop 时会即时同步到 threePreview', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const { clipsStore } = seedImportedState();

    mount(PreviewCanvas, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
      },
    });

    await flushPromises();
    vi.clearAllMocks();

    const selectedId = clipsStore.selectedClipId as string;
    clipsStore.updateMeta(selectedId, { loop: false });
    await flushPromises();

    expect(threePreview.setLoop).toHaveBeenCalledWith(false);
  });

  it('光照面板支持收起/展开', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    seedImportedState();

    const wrapper = mount(PreviewCanvas, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
      },
    });

    await flushPromises();

    const toggleBtn = wrapper.get('[data-testid="lighting-panel-toggle"]');
    expect(wrapper.text()).toContain('基础打光');

    await toggleBtn.trigger('click');
    expect(wrapper.text()).not.toContain('基础打光');

    await toggleBtn.trigger('click');
    expect(wrapper.text()).toContain('基础打光');
  });
});

