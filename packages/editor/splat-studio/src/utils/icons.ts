/**
 * @changelog
 * | 版本   | 变更说明           | 关联                                                             |
 * | v0.1.0 | 初始实现：图标统一导出 | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design §ADR-005 |
 * | v0.2.0 | 新增场景管理图标（FileJson/Import/Export/Reload） | REQ: 20260420-高斯泼溅场景编辑器 TECH: 04_design_tech-design §ADR-005 |
 * | v1.0.0 | 新增 IconLink（URL 加载图标） | REQ: 20260422-splat-studio-meta加载 TECH: 04_design_tech-design.md §3.3 |
 * | v1.1.0 | 新增 IconRegionSelect（框选工具图标） | REQ: 20260423-splat-studio-region-selection TECH: 04_design_tech-design.md §3.3.3 |
 * /@changelog
 *
 * @author v_djlzhou
 */

export {
  // Tools
  MousePointer2 as IconSelect,
  Move as IconMove,
  RotateCw as IconRotate,
  Maximize as IconScale,
  Scan as IconRegionSelect,

  // Object operations
  Square as IconAddFloor,
  Package as IconAddProp,

  // Viewport controls
  Grid3x3 as IconGrid,
  Magnet as IconSnap,

  // Panel controls
  Eye as IconVisible,
  EyeOff as IconHidden,
  Lock as IconLocked,
  Unlock as IconUnlocked,
  Search as IconSearch,
  ChevronRight as IconExpand,
  ChevronDown as IconCollapse,
  X as IconClose,
  Minus as IconMinimize,
  Maximize2 as IconMaximize,

  // Object types
  LayoutGrid as IconFloor,
  Box as IconProp,

  // Menu
  File as IconFile,
  Settings as IconSettings,
  Undo2 as IconUndo,
  Redo2 as IconRedo,
  Trash2 as IconDelete,
  Copy as IconCopy,
  Clipboard as IconPaste,
  CheckSquare as IconSelectAll,
  Fullscreen as IconFullscreen,
  Keyboard as IconKeyboard,
  Info as IconInfo,
  FolderOpen as IconFolder,
  Plus as IconPlus,

  // Scene management
  FileJson2 as IconFileJson,
  Upload as IconImport,
  Download as IconExport,
  RefreshCw as IconReload,
  Link2 as IconLink,
  Globe as IconGlobe,
} from 'lucide-vue-next'
