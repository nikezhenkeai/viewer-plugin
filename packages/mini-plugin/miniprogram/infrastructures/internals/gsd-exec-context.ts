/**
 * {@link groupSetDataAsync} 执行上下文
 */
export interface GSDExecContext {
  /**
   * 当前执行上下文中 调用的 {@link setDataAsync} 的返回值的集合
   */
  tasks: Set<Promise<unknown>>;
}

export function createGSDExecCtx(this: void): GSDExecContext {
  return {
    tasks: new Set(),
  };
}
