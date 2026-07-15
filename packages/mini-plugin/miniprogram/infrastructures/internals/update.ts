import { diff } from './diff';

const update = function (context: any, params: any): Promise<void> {
  const currentData = Object.assign({}, context.data);
  return new Promise(() => {
    if (params) {
      for (const key in params) {
        updateByPath(currentData, key, params[key]);
      }
    }
    let diffResult = diff({ current: currentData, pre: context.data });
    if (Object.keys(diffResult)[0] === '') {
      diffResult = diffResult[''];
    }
    context.setData(diffResult);
  });
};

const updateByPath = function (origin: any, path: string, value: any): void {
  const arr = path.replace(/]/g, '').replace(/\[/g, '.').split('.');
  let current = origin;
  for (let i = 0, len = arr.length; i < len; i++) {
    if (i === len - 1) {
      current[arr[i]] = value;
    } else {
      current = current[arr[i]];
    }
  }
};

export { update };
