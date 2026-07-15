import { describe, it, expect, vi } from 'vitest';
import { ResultCard } from './ResultCard';
import type { OutputFile } from '../core/types';

// Mock download module
vi.mock('../core/download', () => ({
  downloadOutput: vi.fn()
}));

import { downloadOutput } from '../core/download';

describe('ResultCard', () => {
  it('创建后默认隐藏', () => {
    const card = new ResultCard();
    expect(card.element.classList.contains('hidden')).toBe(true);
  });

  it('setFiles() 设置文件后显示', () => {
    const card = new ResultCard();
    const files: OutputFile[] = [
      { name: 'output.spz', data: new Uint8Array([1, 2, 3]) }
    ];
    card.setFiles(files);
    expect(card.element.classList.contains('hidden')).toBe(false);
  });

  it('setFiles() 渲染文件列表', () => {
    const card = new ResultCard();
    const files: OutputFile[] = [
      { name: 'a.spz', data: new Uint8Array(1024) },
      { name: 'b/b.rad', data: new Uint8Array(2048) }
    ];
    card.setFiles(files);

    const items = card.element.querySelectorAll('.result-file');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('span')?.textContent).toBe('a.spz');
    expect(items[1].querySelector('span')?.textContent).toBe('b/b.rad');
  });

  it('setFiles([]) 隐藏结果卡片', () => {
    const card = new ResultCard();
    card.setFiles([{ name: 'x.bin', data: new Uint8Array(1) }]);
    card.setFiles([]);
    expect(card.element.classList.contains('hidden')).toBe(true);
  });

  it('clear() 等效于 setFiles([])', () => {
    const card = new ResultCard();
    card.setFiles([{ name: 'x.bin', data: new Uint8Array(1) }]);
    card.clear();
    expect(card.element.classList.contains('hidden')).toBe(true);
    expect(card.element.querySelectorAll('.result-file')).toHaveLength(0);
  });

  it('点击下载按钮调用 downloadOutput', () => {
    const card = new ResultCard();
    const files: OutputFile[] = [
      { name: 'model.spz', data: new Uint8Array([1]) }
    ];
    card.setFiles(files);

    const downloadBtn = card.element.querySelector('[data-action="download"]') as HTMLElement;
    downloadBtn.click();

    expect(downloadOutput).toHaveBeenCalledWith(files, 'model.spz');
  });

  it('多文件时下载用 splat-output 作为文件名', () => {
    const card = new ResultCard();
    const files: OutputFile[] = [
      { name: 'a/a.spz', data: new Uint8Array([1]) },
      { name: 'b/b.spz', data: new Uint8Array([2]) }
    ];
    card.setFiles(files);

    const downloadBtn = card.element.querySelector('[data-action="download"]') as HTMLElement;
    downloadBtn.click();

    expect(downloadOutput).toHaveBeenCalledWith(files, 'splat-output');
  });
});
