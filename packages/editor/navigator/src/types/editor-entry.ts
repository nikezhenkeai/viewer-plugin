/**
 * @changelog
 * | 版本   | 变更说明                                                 | 关联                |
 * | v1.1.0 | 新增 openMode，支持 iframe 与 external 两种打开模式      | REQ: feat-navigator |
 * | v1.0.0 | 初始实现：编辑器导航页核心数据类型                       | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
export type EditorOpenMode = 'iframe' | 'external';

export interface EditorEntry {
  id: string;
  name: string;
  url: string;
  openMode: EditorOpenMode;
  icon?: string;
  description?: string;
  sandbox?: boolean;
  allow?: string;
  builtin?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface EditableEditorPayload {
  name: string;
  url: string;
  openMode?: EditorOpenMode;
  icon?: string;
  description?: string;
  sandbox?: boolean;
  allow?: string;
}

export interface EditorStorageLayer {
  version: 1;
  entries: EditorEntry[];
  hiddenBuiltinIds: string[];
  orderedIds: string[];
}

export interface EditorExportFile {
  version: 1;
  entries: EditorEntry[];
  hiddenBuiltinIds?: string[];
  orderedIds?: string[];
}

export type ImportConflictMode = 'overwrite' | 'skip';

export interface ImportSummary {
  added: number;
  updated: number;
  skipped: number;
}
