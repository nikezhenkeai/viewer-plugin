/**
 * @changelog
 * | 版本   | 变更说明                                          | 关联                |
 * | v1.1.0 | 新增按添加时间排序与自定义位置顺序能力测试         | REQ: feat-navigator |
 * | v1.0.0 | 初始实现：编辑器配置 Store 测试                    | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import { defaultEditors } from '../config/editors.default';
import { useEditorsStore } from '../store/editors';

function createMemoryStorage(): Storage {
  const cache = new Map<string, string>();

  return {
    get length() {
      return cache.size;
    },
    clear: () => cache.clear(),
    getItem: (key: string) => cache.get(key) ?? null,
    key: (index: number) => Array.from(cache.keys())[index] ?? null,
    removeItem: (key: string) => cache.delete(key),
    setItem: (key: string, value: string) => cache.set(key, value),
  };
}

describe('useEditorsStore', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: createMemoryStorage(),
    });
    setActivePinia(createPinia());
  });

  it('merges builtin editors into visible entries', () => {
    const store = useEditorsStore();

    expect(store.entries.length).toBe(defaultEditors.length);
    expect(store.entries[0].builtin).toBe(true);
  });

  it('adds and persists custom editor', () => {
    const store = useEditorsStore();
    const entry = store.addEntry({
      name: 'Scene Material Studio',
      url: 'https://example.com/material-studio',
      icon: '🎨',
      description: '用于调整场景材质参数的 Web 编辑器。',
    });

    setActivePinia(createPinia());
    const nextStore = useEditorsStore();

    expect(entry.id).toContain('editor-');
    expect(nextStore.findEntry(entry.id)?.name).toBe('Scene Material Studio');
  });

  it('hides builtin editor when removed', () => {
    const store = useEditorsStore();
    const target = defaultEditors[0];

    store.removeEntry(target.id);

    expect(store.findEntry(target.id)).toBeUndefined();
  });

  it('imports file with overwrite conflict mode', () => {
    const store = useEditorsStore();
    const summary = store.importFile(
      {
        version: 1,
        entries: [
          {
            id: 'shared-editor',
            name: 'Shared Layout Builder',
            url: 'https://example.com/layout-builder',
            openMode: 'iframe',
            icon: '🏗️',
            description: '用于搭建活动页布局的共享编辑器。',
            sandbox: true,
            allow: 'fullscreen',
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
      'overwrite',
    );

    expect(summary.added).toBe(1);
    expect(store.findEntry('shared-editor')?.name).toBe('Shared Layout Builder');
  });

  it('sorts by createdAt and supports manual reordering', () => {
    const store = useEditorsStore();
    store.importFile(
      {
        version: 1,
        entries: [
          {
            id: 'custom-newer',
            name: 'Custom Newer',
            url: 'https://example.com/newer',
            openMode: 'iframe',
            createdAt: 200,
            updatedAt: 200,
          },
          {
            id: 'custom-older',
            name: 'Custom Older',
            url: 'https://example.com/older',
            openMode: 'iframe',
            createdAt: 100,
            updatedAt: 100,
          },
        ],
      },
      'overwrite',
    );

    const customEntries = store.entries.filter((entry) => entry.id.startsWith('custom-'));
    expect(customEntries.map((entry) => entry.id)).toEqual(['custom-older', 'custom-newer']);

    store.moveEntry('custom-newer', -1);
    const movedCustomEntries = store.entries.filter((entry) => entry.id.startsWith('custom-'));
    expect(movedCustomEntries.map((entry) => entry.id)).toEqual(['custom-newer', 'custom-older']);

    setActivePinia(createPinia());
    const nextStore = useEditorsStore();
    const persistedCustomEntries = nextStore.entries.filter((entry) => entry.id.startsWith('custom-'));
    expect(persistedCustomEntries.map((entry) => entry.id)).toEqual(['custom-newer', 'custom-older']);
  });
});
