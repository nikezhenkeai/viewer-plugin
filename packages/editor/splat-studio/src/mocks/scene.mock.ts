/**
 * @changelog
 * | 版本   | 变更说明                | 关联                                                             |
 * | v0.1.0 | 初始实现：场景 Mock 数据 | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design §3.4 |
 * /@changelog
 *
 * @author v_djlzhou
 */

import type { SceneObject } from '../types/scene'

export const mockSceneObjects: SceneObject[] = [
  {
    id: 'obj-001',
    name: 'Zone_A_Ground',
    type: 'floor',
    position: { x: -37.5, y: 0.01, z: -37.5 },
    dimensions: { width: 73, depth: 73 },
    comment: '中心广场',
    visible: true,
    locked: false,
  },
  {
    id: 'obj-002',
    name: 'Zone_B_Path',
    type: 'floor',
    position: { x: 10, y: 0.01, z: 0 },
    dimensions: { width: 20, depth: 5 },
    comment: '走廊通道',
    visible: true,
    locked: false,
  },
  {
    id: 'obj-003',
    name: 'Zone_A_Sunflower_1',
    type: 'prop',
    propId: 'sunflower',
    position: { x: -30, y: 0, z: -18 },
    rotation: { y: 0 },
    comment: '向日葵 1',
    visible: true,
    locked: false,
  },
  {
    id: 'obj-004',
    name: 'Zone_A_Bench',
    type: 'prop',
    propId: 'bench',
    position: { x: -15, y: 0, z: -25 },
    rotation: { y: 45 },
    comment: '长椅',
    visible: true,
    locked: false,
  },
  {
    id: 'obj-005',
    name: 'Zone_A_Lantern',
    type: 'prop',
    propId: 'lantern',
    position: { x: -20, y: 0, z: -10 },
    rotation: { y: 0 },
    comment: '灯笼',
    visible: true,
    locked: true,
  },
]
