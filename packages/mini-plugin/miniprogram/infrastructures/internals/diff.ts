const ARRAYTYPE = '[object Array]';
const OBJECTTYPE = '[object Object]';
const FUNCTIONTYPE = '[object Function]';

interface DiffParams<T, P> {
  pre: T;
  current: P;
}

type Prop = Record<string, any>;

const diff = function ({ current, pre }: DiffParams<Prop, Prop>): Prop {
  const result = {};
  syncKeys(current, pre);
  diffData(current, pre, '', result);
  return result;
};
// 对齐所有key值
const syncKeys = function (current: any, pre: any) {
  if (current === pre) return;
  // 获取更新前后数据类型是否一致
  const rootCurrentType = type(current);
  const rootPreType = type(pre);
  // 如果是对象
  if (rootCurrentType === OBJECTTYPE && rootPreType === OBJECTTYPE) {
    // eslint-disable-next-line no-restricted-syntax
    for (const key in pre) {
      const currentValue = current[key];
      if (currentValue === undefined) {
        current[key] = null;
      } else {
        syncKeys(currentValue, pre[key]);
      }
    }
  } else if (rootCurrentType === ARRAYTYPE && rootPreType === ARRAYTYPE) {
    // 如果是数组
    if (current.length >= pre.length) {
      pre.forEach((item: any, index: number) => {
        syncKeys(current[index], item);
      });
    }
  }
};
const diffData = function (current: Prop, pre: Prop, path: string, result: Prop): void {
  if (current === pre) return;
  const rootCurrentType = type(current);
  const rootPreType = type(pre);
  if (rootCurrentType === OBJECTTYPE) {
    if (rootPreType !== OBJECTTYPE || (Object.keys(current).length < Object.keys(pre).length && path !== '')) {
      setResult(result, path, current);
    } else {
      for (const key in current) {
        const currentValue = current[key];
        const preValue = pre[key];
        const currentType = type(currentValue);
        const preType = type(preValue);
        if (currentType !== ARRAYTYPE && currentType !== OBJECTTYPE) {
          if (currentValue !== pre[key]) {
            setResult(result, concatPathAndKey(path, key), currentValue);
          }
        } else if (currentType === ARRAYTYPE) {
          if (preType !== ARRAYTYPE) {
            setResult(result, concatPathAndKey(path, key), currentValue);
          } else {
            if (currentValue.length < preValue.length) {
              setResult(result, concatPathAndKey(path, key), currentValue);
            } else {
              currentValue.forEach((item: any, index: number) => {
                diffData(item, preValue[index], `${concatPathAndKey(path, key)}[${index}]`, result);
              });
            }
          }
        } else if (currentType === OBJECTTYPE) {
          if (preType !== OBJECTTYPE || Object.keys(currentValue).length < Object.keys(preValue).length) {
            setResult(result, concatPathAndKey(path, key), currentValue);
          } else {
            for (const subKey in currentValue) {
              const realPath = concatPathAndKey(path, key) + (subKey.includes('.') ? `["${subKey}"]` : `.${subKey}`);
              diffData(currentValue[subKey], preValue[subKey], realPath, result);
            }
          }
        }
      }
    }
  } else if (rootCurrentType === ARRAYTYPE) {
    if (rootPreType !== ARRAYTYPE) {
      setResult(result, path, current);
    } else {
      if (current.length < pre.length) {
        setResult(result, path, current);
      } else {
        current.forEach((item: any, index: number) => {
          diffData(item, pre[index], `${path}[${index}]`, result);
        });
      }
    }
  } else {
    setResult(result, path, current);
  }
};

const concatPathAndKey = function (path: string, key: string): string {
  return key.includes('.') ? `${path}["${key}"]` : (path === '' ? '' : `${path}.`) + key;
};

const setResult = function (result: any, path: string, value: any): void {
  const t = type(value);
  if (t !== FUNCTIONTYPE) {
    result[path] = value;
  }
};

function type(obj: any) {
  return Object.prototype.toString.call(obj);
}

export { diff };
