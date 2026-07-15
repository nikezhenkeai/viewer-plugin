function isObject(item: any) {
  return item && typeof item === 'object' && !Array.isArray(item);
}

function toCamelCase(str: string) {
  return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
}

export function convertKeysToCamelCase(obj: any): any {
  if (isObject(obj)) {
    const output: any = {};
    // eslint-disable-next-line no-restricted-syntax
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const newKey = toCamelCase(key);
        output[newKey] = convertKeysToCamelCase(obj[key]); // 递归调用
      }
    }
    return output;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => convertKeysToCamelCase(item)); // 如果是数组，对每个元素进行转换
  }
  return obj; // 如果不是对象或数组，直接返回
}

export function camelToUnderscoreKey(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map((v) => camelToUnderscoreKey(v));
  }
  if (obj !== null && obj !== undefined && obj.constructor === Object) {
    return Object.keys(obj).reduce(
      (result, key) => ({
        ...result,
        [key.replace(/([A-Z])/g, '_$1').toLowerCase()]: camelToUnderscoreKey(obj[key]),
      }),
      {},
    );
  }
  return obj;
}
