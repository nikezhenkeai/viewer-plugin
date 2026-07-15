/**
 * @changelog
 * | 版本   | 变更说明                       | 关联                |
 * | v1.0.0 | 初始实现：编辑器条目 ID 工具   | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
export function createEditorId(prefix = 'editor'): string {
  const cryptoApi = globalThis.crypto;

  if (cryptoApi?.randomUUID) {
    return `${prefix}-${cryptoApi.randomUUID()}`;
  }

  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}
