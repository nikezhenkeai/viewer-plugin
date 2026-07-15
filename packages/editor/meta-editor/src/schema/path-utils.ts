/**
 * @changelog
 * | 版本   | 变更说明                                                                    |
 * | v1.0.0 | 路径工具：joinPath / setByPath / removeAtPath，用于双向绑定写回 reactive 数据 |
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * # 路径系统约定
 *
 * 路径形如：`'initial.player.position'` 或 `'interactionZones[0].transform.position.x'`
 *
 * 支持的语法：
 * - 点分割：`a.b.c` → 等价于 `obj.a.b.c`
 * - 数组索引：`arr[0]` → 等价于 `obj.arr[0]`
 * - 混合：`zones[0].name` → 等价于 `obj.zones[0].name`
 *
 * 不支持（保持简单）：
 * - 含特殊字符的 key（如带连字符的 `third-party`）—— 必须用 bracket 语法或拆分（见 setByPath 实现注释）
 * - 字符串索引 `obj['key']`
 */

/**
 * 解析路径字符串为段数组。
 *
 * 例：
 * - `'a.b.c'`        → `['a', 'b', 'c']`
 * - `'arr[0].name'`  → `['arr', 0, 'name']`
 * - `'a[0][1]'`      → `['a', 0, 1]`
 * - `''`             → `[]`
 */
export function parsePath(path: string): (string | number)[] {
  if (!path) return [];
  const segments: (string | number)[] = [];
  // 用正则切分：要么是 ident（不含 . [ ]），要么是 [数字]
  const re = /([^.[\]]+)|\[(\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path)) !== null) {
    if (m[1] !== undefined) segments.push(m[1]);
    else if (m[2] !== undefined) segments.push(Number(m[2]));
  }
  return segments;
}

/**
 * 拼接两段路径。空段直接被忽略，自动处理点和方括号。
 *
 * 例：
 * - joinPath('a', 'b')           → 'a.b'
 * - joinPath('', 'b')            → 'b'
 * - joinPath('a', '')            → 'a'
 * - joinPath('a.b', 'c.d')       → 'a.b.c.d'
 * - joinPath('arr[0]', 'name')   → 'arr[0].name'
 */
export function joinPath(base: string, sub: string): string {
  if (!base) return sub;
  if (!sub) return base;
  // sub 以 [ 开头时不需要点
  if (sub.startsWith('[')) return base + sub;
  return base + '.' + sub;
}

/**
 * 按路径写入值（就地 mutate）。中间不存在的对象/数组会按需创建：
 * - 下一段是数字 → 创建数组
 * - 下一段是字符串 → 创建对象
 *
 * @returns 是否写入成功
 */
export function setByPath(target: any, path: string, value: unknown): boolean {
  if (target == null || typeof target !== 'object') return false;
  const segments = parsePath(path);
  if (segments.length === 0) return false;

  let cur: any = target;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    const next = segments[i + 1];
    const needArray = typeof next === 'number';
    const existing = cur[seg];
    if (existing == null || typeof existing !== 'object') {
      cur[seg] = needArray ? [] : {};
    }
    cur = cur[seg];
  }
  cur[segments[segments.length - 1]] = value;
  return true;
}

/**
 * 按路径读取值。读取过程中遇到 null/undefined 即返回 undefined。
 */
export function getByPath(target: any, path: string): any {
  if (target == null) return undefined;
  const segments = parsePath(path);
  let cur: any = target;
  for (const seg of segments) {
    if (cur == null) return undefined;
    cur = cur[seg];
  }
  return cur;
}

/**
 * 按路径删除值。父级是数组时使用 splice，是对象时使用 delete。
 *
 * @returns 是否删除成功
 */
export function removeAtPath(target: any, path: string): boolean {
  if (target == null || typeof target !== 'object') return false;
  const segments = parsePath(path);
  if (segments.length === 0) return false;

  let cur: any = target;
  for (let i = 0; i < segments.length - 1; i++) {
    cur = cur?.[segments[i]];
    if (cur == null || typeof cur !== 'object') return false;
  }
  const last = segments[segments.length - 1];
  if (Array.isArray(cur) && typeof last === 'number') {
    cur.splice(last, 1);
  } else {
    delete cur[last];
  }
  return true;
}
