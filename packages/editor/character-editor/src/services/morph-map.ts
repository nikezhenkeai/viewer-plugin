/**
 * @changelog
 * - v2.0.0 重构：移除标准通道/预设映射，改为仅按 glTF 原始 morph target 名绑定
 * - v1.2.0 新增：支持直接表情/viseme 预设绑定，兼容 happy/Aa/ou 等模型命名
 * - v1.1.0 修复：增强预设表情通道识别并支持同一通道多索引绑定
 * - v1.0.0 新增：Morph Target 通道名归一化与别名映射
 * - 关联：REQ feat-character-editor，TECH stage-2-load-preview §3.4.1
 * /@changelog
 *
 * @author DannyCheung
 */
export interface MorphTargetBinding {
  /** GLTF 内原始 morph target 名 */
  rawName: string;
  /** morphTargetInfluences 数组下标 */
  index: number;
}

function sortMorphEntries(morphTargetDictionary: Record<string, number> | undefined): [string, number][] {
  if (!morphTargetDictionary) {
    return [];
  }

  return Object.entries(morphTargetDictionary).sort(([, leftIndex], [, rightIndex]) => leftIndex - rightIndex);
}

/**
 * 返回 glTF 中实际存在的 morph target 名，顺序与 morphTargetInfluences 下标对齐。
 */
export function listMorphTargetNames(morphTargetDictionary: Record<string, number> | undefined): string[] {
  return sortMorphEntries(morphTargetDictionary).map(([rawName]) => rawName);
}

/**
 * 按 glTF 原始 morph target 名建立绑定；不做任何语义映射或别名猜测。
 */
export function buildMorphTargetBindings(
  morphTargetDictionary: Record<string, number> | undefined,
): Record<string, MorphTargetBinding[]> {
  const bindings: Record<string, MorphTargetBinding[]> = {};

  for (const [rawName, index] of sortMorphEntries(morphTargetDictionary)) {
    const list = bindings[rawName] ?? [];
    list.push({ rawName, index });
    bindings[rawName] = list;
  }

  return bindings;
}
