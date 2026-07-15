import type { LodParams } from './types';

export const defaultLodParams: LodParams = {
  algorithm: 'quality',
  base: 1.75,
  outputFormat: 'rad-chunked',
  maxSh: 3,
  skipValidate: false,
  inflate: false
};

export const algorithmOptions = [
  { value: 'quality', label: 'Quality / Bhatt LOD（默认 1.75）' },
  { value: 'quick', label: 'Quick / Tiny LOD（默认 1.5）' },
  { value: 'bhatt', label: 'Bhatt LOD（自定义 base）' },
  { value: 'tiny', label: 'Tiny LOD（自定义 base）' }
] as const;
