function* idGeneratorFn(this: void): Generator<number, never, number> {
  let index = 0;
  while (true) {
    yield index;
    index += 1;
  }
}

const idGenerator = idGeneratorFn();

/**
 * 生成一个本地唯一的 id
 */
export function generateLocalUniqueId(this: void): string {
  return `LocalUniqueId_${Date.now()}_${idGenerator.next().value}`;
}
