/**
 * @changelog
 * | 版本   | 变更说明                  | 关联                                                             |
 * | v0.1.0 | 初始实现：素材库 Mock 数据 | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design §3.4 |
 * /@changelog
 *
 * @author v_djlzhou
 */

import type { AssetItem } from '../types/scene'

export const mockAssets: AssetItem[] = [
  // Floor assets
  { id: 'asset-f1', name: '草地', type: 'floor' },
  // { id: 'asset-f2', name: '石板路', type: 'floor' },
  // { id: 'asset-f3', name: '木地板', type: 'floor' },
  // { id: 'asset-f4', name: '水面', type: 'floor' },
  // Prop assets
  { id: 'asset-p1', name: '向日葵', type: 'prop', propId: 'sunflower' },
  // { id: 'asset-p2', name: '长椅', type: 'prop', propId: 'bench' },
  // { id: 'asset-p3', name: '灯笼', type: 'prop', propId: 'lantern' },
  // { id: 'asset-p4', name: '石灯', type: 'prop', propId: 'stone_lamp' },
  // { id: 'asset-p5', name: '盆栽', type: 'prop', propId: 'potted_plant' },
  // { id: 'asset-p6', name: '喷泉', type: 'prop', propId: 'fountain' },
  // { id: 'asset-p7', name: '樱花树', type: 'prop', propId: 'sakura_tree' },
  // { id: 'asset-p8', name: '栅栏', type: 'prop', propId: 'fence' },
  // { id: 'asset-p9', name: '砖块', type: 'prop', propId: 'bricks' },
]
