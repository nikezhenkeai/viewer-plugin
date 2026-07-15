/**
 * @changelog
 * | 版本   | 变更说明                                           | 关联                |
 * | v1.1.0 | 调整为按输入顺序渲染并新增上移下移事件测试         | REQ: feat-navigator |
 * | v1.0.0 | 新增编辑器列表顺序与统计文案渲染测试               | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import EditorList from '../components/EditorList.vue';
import type { EditorEntry } from '../types/editor-entry';

function createBuiltinEntry(id: string, name: string): EditorEntry {
  return {
    id,
    name,
    url: `https://example.com/${id}`,
    openMode: id === 'builtin-supersplat-editor' ? 'external' : 'iframe',
    icon: '🧪',
    description: `${name} description`,
    sandbox: true,
    allow: 'fullscreen',
    builtin: true,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('EditorList', () => {
  it('renders entries in the incoming order', () => {
    const wrapper = mount(EditorList, {
      props: {
        entries: [
          createBuiltinEntry('builtin-supersplat-editor', 'SuperSplat Editor'),
          createBuiltinEntry('builtin-mogs-web-converter', '高斯格式转换和LOD生成'),
          createBuiltinEntry('builtin-web-wide-world', 'Web Wide World'),
        ],
        activeId: 'builtin-web-wide-world',
        activatedIds: ['builtin-web-wide-world'],
      },
    });

    const titles = wrapper.findAll('h3').map((node) => node.text());
    expect(titles).toEqual(['SuperSplat Editor', '高斯格式转换和LOD生成', 'Web Wide World']);
  });

  it('emits move-down from first card and move-up from second card', async () => {
    const wrapper = mount(EditorList, {
      props: {
        entries: [
          createBuiltinEntry('builtin-web-wide-world', 'Web Wide World'),
          createBuiltinEntry('builtin-mogs-web-converter', '高斯格式转换和LOD生成'),
        ],
        activeId: '',
        activatedIds: [],
      },
    });

    const buttons = wrapper.findAll('button');
    await buttons[1].trigger('click');
    await buttons[4].trigger('click');

    expect(wrapper.emitted('move-down')?.[0]?.[0]?.id).toBe('builtin-web-wide-world');
    expect(wrapper.emitted('move-up')?.[0]?.[0]?.id).toBe('builtin-mogs-web-converter');
  });

  it('shows available and activated counts in subtitle', () => {
    const wrapper = mount(EditorList, {
      props: {
        entries: [
          createBuiltinEntry('builtin-web-wide-world', 'Web Wide World'),
          createBuiltinEntry('builtin-mogs-web-converter', '高斯格式转换和LOD生成'),
          createBuiltinEntry('builtin-supersplat-editor', 'SuperSplat Editor'),
        ],
        activeId: '',
        activatedIds: ['builtin-web-wide-world', 'builtin-mogs-web-converter'],
      },
    });

    expect(wrapper.text()).toContain('3个可用：已打开2个');
  });
});
