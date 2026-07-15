import type { TransformParams } from './types';

export const defaultTransformParams: TransformParams = {
  outputExt: 'sog',
  iterations: 10,
  spzVersion: 4,
  unbundledHtml: false,
  actions: {
    scale: 1,
    filterNaN: true,
    mortonOrder: false,
    summary: false
  }
};

export const transformActions = [
  { key: 'translate', label: 'Translate', placeholder: '0,0,0', help: '按 x,y,z 平移' },
  { key: 'rotate', label: 'Rotate', placeholder: '0,0,0', help: '欧拉角，单位度' },
  { key: 'scale', label: 'Scale', placeholder: '1', help: '统一缩放倍数' },
  { key: 'filterHarmonics', label: 'Filter SH', placeholder: '0-3', help: '去掉高于 n 的球谐阶数' },
  { key: 'decimate', label: 'Decimate', placeholder: '50% 或 50000', help: '按数量或百分比简化' }
] as const;
