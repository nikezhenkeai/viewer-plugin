import { describe, it, expect, vi } from 'vitest';
import { LogPanel } from './LogPanel';
import type { LogEntry } from '../core/types';

describe('LogPanel', () => {
  function createEntry(overrides: Partial<LogEntry> = {}): LogEntry {
    return {
      id: 'test-id',
      level: 'info',
      text: '测试日志',
      time: '12:00:00',
      ...overrides
    };
  }

  it('创建后包含 log-panel 类名', () => {
    const panel = new LogPanel();
    expect(panel.element.className).toContain('log-panel');
  });

  it('初始状态为折叠', () => {
    const panel = new LogPanel();
    expect(panel.element.classList.contains('collapsed')).toBe(true);
  });

  it('add() 添加日志行并展开面板', () => {
    const panel = new LogPanel();
    panel.add(createEntry({ text: '第一条日志' }));

    expect(panel.element.classList.contains('collapsed')).toBe(false);
    const rows = panel.element.querySelectorAll('.log-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('p')?.textContent).toBe('第一条日志');
  });

  it('add() 根据 level 添加对应 CSS 类', () => {
    const panel = new LogPanel();
    panel.add(createEntry({ level: 'error' }));
    panel.add(createEntry({ level: 'warn' }));
    panel.add(createEntry({ level: 'info' }));

    const rows = panel.element.querySelectorAll('.log-row');
    expect(rows[0].classList.contains('error')).toBe(true);
    expect(rows[1].classList.contains('warn')).toBe(true);
    expect(rows[2].classList.contains('info')).toBe(true);
  });

  it('clear() 清空所有日志', () => {
    const panel = new LogPanel();
    panel.add(createEntry());
    panel.add(createEntry());
    panel.clear();

    const rows = panel.element.querySelectorAll('.log-row');
    expect(rows).toHaveLength(0);
  });

  it('点击 log-head 切换折叠状态', () => {
    const panel = new LogPanel();
    panel.add(createEntry()); // 展开

    const head = panel.element.querySelector('.log-head') as HTMLElement;
    head.click();
    expect(panel.element.classList.contains('collapsed')).toBe(true);
    head.click();
    expect(panel.element.classList.contains('collapsed')).toBe(false);
  });

  it('复制按钮调用 clipboard API', () => {
    const panel = new LogPanel();
    panel.add(createEntry({ time: '10:00:00', level: 'info', text: 'hello' }));

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const copyBtn = panel.element.querySelector('[data-action="copy"]') as HTMLElement;
    copyBtn.click();

    expect(writeText).toHaveBeenCalledWith('[10:00:00] info: hello');
  });
});
