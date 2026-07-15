import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { JobManager, type JobCallbacks } from './jobManager';

/* ============================================================
 * Mock Worker
 * ============================================================ */
class MockWorker {
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  terminated = false;

  postMessage(data: unknown) {
    // 模拟 Worker 收到消息
    (this as any)._lastPayload = data;
  }

  terminate() {
    this.terminated = true;
  }

  // 测试辅助：模拟 Worker 发送消息回主线程
  simulateMessage(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }

  simulateError(message: string) {
    this.onerror?.({ message } as ErrorEvent);
  }
}

/* ============================================================
 * Mock BroadcastChannel
 * ============================================================ */
class MockBroadcastChannel {
  static instances: MockBroadcastChannel[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  closed = false;
  name: string;

  constructor(name: string) {
    this.name = name;
    MockBroadcastChannel.instances.push(this);
  }

  close() {
    this.closed = true;
  }

  postMessage(data: unknown) {
    // 模拟广播到同名其他实例
    for (const inst of MockBroadcastChannel.instances) {
      if (inst !== this && inst.name === this.name && !inst.closed) {
        inst.onmessage?.({ data } as MessageEvent);
      }
    }
  }
}

describe('JobManager', () => {
  let worker: MockWorker;
  let callbacks: JobCallbacks;
  let manager: JobManager<{ test: boolean }>;

  beforeEach(() => {
    MockBroadcastChannel.instances = [];
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
    vi.stubGlobal('crypto', { randomUUID: () => 'test-uuid-' + Math.random() });

    worker = new MockWorker();
    callbacks = {
      onStatus: vi.fn(),
      onProgress: vi.fn(),
      onLog: vi.fn(),
      onDone: vi.fn(),
      onError: vi.fn()
    };
    manager = new JobManager(() => worker as unknown as Worker, callbacks);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('start() 应设置 running 状态并发送 payload', () => {
    manager.start({ test: true });
    expect(callbacks.onStatus).toHaveBeenCalledWith('running');
    expect(callbacks.onProgress).toHaveBeenCalledWith({ value: 3, label: 'Worker 已启动' });
    expect((worker as any)._lastPayload).toEqual({ test: true });
  });

  it('收到 progress 消息应更新进度', () => {
    manager.start({ test: true });
    worker.simulateMessage({ type: 'progress', payload: { value: 50, label: '处理中' } });
    expect(callbacks.onProgress).toHaveBeenCalledWith({ value: 50, label: '处理中' });
  });

  it('收到 log 消息应转发日志', () => {
    manager.start({ test: true });
    worker.simulateMessage({ type: 'log', payload: { level: 'info', text: '日志内容' } });
    expect(callbacks.onLog).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'info', text: '日志内容' })
    );
  });

  it('收到 done 消息应完成任务', () => {
    manager.start({ test: true });
    const mockFiles = [{ name: 'out.spz', data: new Uint8Array([1]) }];
    worker.simulateMessage({ type: 'done', payload: { files: mockFiles } });
    expect(callbacks.onStatus).toHaveBeenCalledWith('done');
    expect(callbacks.onDone).toHaveBeenCalledWith(mockFiles, undefined);
  });

  it('收到 error 消息应报错', () => {
    manager.start({ test: true });
    worker.simulateMessage({ type: 'error', payload: { message: '转换失败', stack: 'Error: ...' } });
    expect(callbacks.onStatus).toHaveBeenCalledWith('error');
    expect(callbacks.onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: '转换失败' })
    );
  });

  it('Worker onerror 应报告错误', () => {
    manager.start({ test: true });
    worker.simulateError('Worker 崩溃');
    expect(callbacks.onStatus).toHaveBeenCalledWith('error');
    expect(callbacks.onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Worker 崩溃' })
    );
  });

  it('cancel() 应终止 Worker 并报告取消', () => {
    manager.start({ test: true });
    manager.cancel();
    expect(worker.terminated).toBe(true);
    expect(callbacks.onStatus).toHaveBeenCalledWith('cancelled');
  });

  it('cancel(false) 静默取消', () => {
    manager.start({ test: true });
    manager.cancel(false);
    expect(worker.terminated).toBe(true);
    // onStatus 被调用过 'running' 但不应有 'cancelled'
    expect(callbacks.onStatus).not.toHaveBeenCalledWith('cancelled');
  });

  it('BroadcastChannel 应接收 WASM 日志', () => {
    manager.start({ test: true });
    // 模拟 WASM 端 BroadcastChannel 发送日志
    const wasmChannel = new MockBroadcastChannel('wasm-log');
    wasmChannel.postMessage('Building LOD level 0...');
    expect(callbacks.onLog).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'info', text: 'Building LOD level 0...' })
    );
  });

  it('任务完成后 BroadcastChannel 被关闭', () => {
    manager.start({ test: true });
    worker.simulateMessage({ type: 'done', payload: { files: [] } });
    // 找到 manager 创建的 channel
    const managerChannel = MockBroadcastChannel.instances.find(ch => ch.name === 'wasm-log');
    expect(managerChannel?.closed).toBe(true);
  });

  it('重复 start 会取消上一个任务', () => {
    const worker1 = new MockWorker();
    const worker2 = new MockWorker();
    let callCount = 0;
    const mgr = new JobManager(
      () => {
        callCount++;
        return (callCount === 1 ? worker1 : worker2) as unknown as Worker;
      },
      callbacks
    );
    mgr.start({ test: true });
    mgr.start({ test: true });
    expect(worker1.terminated).toBe(true);
  });
});
