/**
 * @changelog
 * - v1.1.0 新增：ClipEntry 增加 morphValidation 形变验证状态
 * - v1.0.0 初始实现：角色编辑器项目态契约
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
import type { AnimMeta, MorphValidationState } from './anim-meta';

export interface ImportedFile {
  id: string;
  name: string;
  size: number;
  isTarget: boolean;
  dracoCompressed: boolean;
  meshVertexCount: number;
  jointCount: number;
  animationCount: number;
  arrayBuffer?: ArrayBuffer;
}

export interface ClipEntry {
  id: string;
  fileId: string;
  originalName: string;
  currentName: string;
  duration: number;
  frameCount: number;
  meta: AnimMeta;
  computedMeta: AnimMeta;
  morphValidation: MorphValidationState;
}

export interface ProjectState {
  files: ImportedFile[];
  activeFileId: string | null;
  targetFileId: string | null;
  selectedClipId: string | null;
  dracoPreset: 'none' | 'high' | 'medium' | 'low' | 'custom';
}
