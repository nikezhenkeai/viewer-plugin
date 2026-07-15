/**
 * @changelog
 * | 版本   | 变更说明                         | 关联                |
 * | v1.0.0 | 初始实现：编辑器 URL 校验测试     | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
import { describe, expect, it } from 'vitest';

import { validateEditorUrl } from '../utils/url';

describe('validateEditorUrl', () => {
  it('accepts https editor url', () => {
    const result = validateEditorUrl('https://example.com/editor');

    expect(result.valid).toBe(true);
    expect(result.value).toBe('https://example.com/editor');
  });

  it('rejects javascript url', () => {
    const result = validateEditorUrl('javascript:alert(1)');

    expect(result.valid).toBe(false);
  });

  it('rejects relative url', () => {
    const result = validateEditorUrl('/local/editor');

    expect(result.valid).toBe(false);
  });
});
