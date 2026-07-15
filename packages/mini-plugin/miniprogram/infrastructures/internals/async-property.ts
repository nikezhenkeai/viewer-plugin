export class AsyncProperty<T> {
  public readonly ready: Promise<T>;
  private val: T | null;
  private resolve: ((value: T) => void) | null;

  constructor() {
    this.val = null;
    this.resolve = null;
    this.ready = new Promise<T>((resolve) => (this.resolve = resolve));
  }

  public get value(): T | null {
    return this.val;
  }

  /**
   * 注意：仅第一次调用会生效！
   */
  public init(value: T): void {
    this.val = value;
    this.resolve?.(value);
  }
}
