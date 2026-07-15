export type UniqueID = number | string;

export interface Tracker {
  /**
   * 开始时间
   */
  readonly start: number;
  /**
   * 超时清理策略计时器
   *
   * @description 为空代表该追踪器没有默认的超时功能。
   */
  readonly timer?: number;
}

export abstract class TAMSpeedReporter {
  private readonly uniqueIDTrackers: Map<UniqueID, Tracker>;

  protected constructor() {
    this.uniqueIDTrackers = new Map();
  }

  /**
   * 获取指定追踪器
   */
  protected getTracker(uniqueID: UniqueID): Tracker | null {
    return this.uniqueIDTrackers.get(uniqueID) ?? null;
  }

  /**
   * 设置追踪器
   *
   * @description 需要指定该追踪器的开始时间，可选提供一个"执行超时清理策略"的计时器。
   *
   * @param uniqueID
   * @param start - 开始时间戳，单位为毫秒。
   * @param timer - 用于执行超时处理的计时器，当清除追踪器时会自动移除，可为空。
   */
  protected setTracker(uniqueID: UniqueID, start: number, timer?: number): void {
    // set 前 主动清理现有的 tracker
    this.clearTracker(uniqueID);
    this.uniqueIDTrackers.set(uniqueID, { start, timer });
  }

  /**
   * 清除指定追踪器
   *
   * @description 若该追踪器有对应的计时器，也会被一并清除。
   */
  protected clearTracker(uniqueID: UniqueID): void {
    const tracker = this.uniqueIDTrackers.get(uniqueID);
    if (tracker !== undefined) {
      if (typeof tracker.timer === 'number') {
        clearTimeout(tracker.timer);
      }
      this.uniqueIDTrackers.delete(uniqueID);
    }
  }

  /**
   * 标记当前测速项目开始
   */
  public abstract start(...args: unknown[]): void;

  /**
   * 标记当前测速项目成功结束
   */
  public abstract end(...args: unknown[]): void;
}
