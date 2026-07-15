import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FileInput } from './FileInput';

// Mock inputResolver module
vi.mock('../core/inputResolver', () => ({
  resolveLocalFiles: vi.fn().mockResolvedValue([]),
  resolveUrl: vi.fn().mockResolvedValue({
    name: 'remote.spz',
    data: new ArrayBuffer(100),
    source: 'url',
    sourceUrl: 'https://example.com/remote.spz',
    size: 100
  }),
  getLargeFileWarnings: vi.fn().mockReturnValue([])
}));

import { resolveLocalFiles, resolveUrl } from '../core/inputResolver';

describe('FileInput', () => {
  let onChange: ReturnType<typeof vi.fn>;
  let onNotice: ReturnType<typeof vi.fn>;
  let fileInput: FileInput;

  beforeEach(() => {
    vi.clearAllMocks();
    onChange = vi.fn();
    onNotice = vi.fn();
    fileInput = new FileInput(onChange, onNotice);
  });

  it('创建后 value 为空数组', () => {
    expect(fileInput.value).toEqual([]);
  });

  it('element 含有 input-card 类名', () => {
    expect(fileInput.element.className).toContain('input-card');
  });

  it('包含文件选择 input 和 drop-zone', () => {
    expect(fileInput.element.querySelector('input[type="file"]')).not.toBeNull();
    expect(fileInput.element.querySelector('.drop-zone')).not.toBeNull();
  });

  it('input 有 multiple 属性（支持多文件选择）', () => {
    const input = fileInput.element.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.multiple).toBe(true);
  });

  it('包含 URL 输入区域', () => {
    expect(fileInput.element.querySelector('.url-input')).not.toBeNull();
    expect(fileInput.element.querySelector('[data-action="add-url"]')).not.toBeNull();
  });

  it('初始文件列表为空 div', () => {
    const list = fileInput.element.querySelector('.file-list') as HTMLElement;
    // 初始时 file-list 存在但无内容（renderList 仅在文件变更时调用）
    expect(list).not.toBeNull();
    expect(fileInput.value).toHaveLength(0);
  });

  it('clear() 清空文件并通知', () => {
    // 先手动设置一些文件
    (fileInput as any).files = [{ name: 'test.ply', data: new ArrayBuffer(10), source: 'local', size: 10 }];
    fileInput.clear();
    expect(fileInput.value).toEqual([]);
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('点击 add-url 按钮空值时不触发', async () => {
    const urlInput = fileInput.element.querySelector('.url-input') as HTMLInputElement;
    urlInput.value = '';
    const addBtn = fileInput.element.querySelector('[data-action="add-url"]') as HTMLElement;
    addBtn.click();
    // resolveUrl 不应被调用
    await vi.dynamicImportSettled();
    expect(resolveUrl).not.toHaveBeenCalled();
  });

  it('drop-zone 拖拽进入添加 dragging 类名', () => {
    const zone = fileInput.element.querySelector('.drop-zone') as HTMLElement;
    const dragOverEvent = new Event('dragover', { bubbles: true });
    Object.defineProperty(dragOverEvent, 'preventDefault', { value: vi.fn() });
    zone.dispatchEvent(dragOverEvent);
    expect(zone.classList.contains('dragging')).toBe(true);
  });

  it('drop-zone 拖拽离开移除 dragging 类名', () => {
    const zone = fileInput.element.querySelector('.drop-zone') as HTMLElement;
    zone.classList.add('dragging');
    zone.dispatchEvent(new Event('dragleave'));
    expect(zone.classList.contains('dragging')).toBe(false);
  });
});
