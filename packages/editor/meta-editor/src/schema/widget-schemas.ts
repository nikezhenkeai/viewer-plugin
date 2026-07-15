/**
 * @changelog
 * | 版本   | 变更说明                                                                   |
 * | v0.8.0 | 11 个 widget 的字段 schema 集中定义                                       |
 * | v0.9.0 | 通用化：icon 字符串化、新增 required/desc/visibleInTree、变成 EditorRules |
 * | v0.9.3 | 纯数据驱动：移除 player/camera 虚拟节点；id 必须是 JSON 顶层 key           |
 * | v0.9.4 | 复活虚拟控件机制：player/camera 树上独立显示，rootPath=initial.player 双向映射 |
 * | v0.9.6 | 严格按 ProjectConfig 类型派生：默认 7 个 + 可添加 7 个，字段镜像类型注释    |
 * | v0.9.7 | camera 改为可添加控件；属性按 ProjectConfig.camera[] (CameraConfig) + initial.camera (string id) 重写 |
 * | v0.9.8 | camera 节点本质对应 initial.camera：visibleInTree 改为按 initial.camera 是否存在判定 |
 * | v1.0.0 | 全字段对齐 gs.ts：SplatConfig 后端选项联动；terrain.resolution；lighting.sky.sun；hdri.background\* 等 |
 * | v1.1.0 | 字段级 required + defaultValue：SchemaRenderer 据此呈现"占位行 / + 添加 / − 移除"；只标渲染必选字段为 true |
 * | v1.1.1 | 解除 gaussianComponentType 与四套后端选项的 visible 联动：四个 group 同时展示，hint 标注各自生效的后端 |
 * | v1.1.2 | 默认规则关闭 autoInferUnknownTopKeys：编辑器以 ProjectConfig 为唯一真相源，未声明顶层 key 不展示但 meta 数据透传保留导出 |
 * | v1.1.3 | camera widget visibleInTree 收紧：仅当 `initial.camera` 是字符串或顶层 `camera[]` 是数组时才显示；旧版对象形态的 `initial.camera` 视为待迁移配置，编辑器不展示，避免被 text 控件误编辑 |
 * /@changelog
 *
 * @author v_weiqinlin
 *
 * 这是「默认规则提供器」—— 严格按 viewer-sdk 的 ProjectConfig (gs.ts) 类型派生的规则集。
 *
 * ## 核心约定
 *
 * - **默认控件 6 个（required: true）**：
 *   `name / rendererScale / debugger / meterScale / gaussianSplatting / player`
 *   - player 是虚拟节点，rootPath 指向 initial.player
 *   - initial 顶层会因 player 完全消费而自动隐藏
 *   - 即使数据缺失，required 控件仍出现在树中，属性面板显示"添加默认数据"提示
 *
 * - **可添加控件（required: false）**：
 *   `camera / collision / interactive / terrain / interactionZones / npcs / lighting / renderer / third-party`
 *   - 注意：ProjectConfig 类型上 collision / interactive 实际是必需字段（无 `?`），
 *     但出于编辑体验考虑（避免新建项目时强制塞两个空 URL 字段）保留为可添加。
 *     用户首次添加 collision / interactive widget 后才在 JSON 中写入对应骨架。
 *   - 与 ProjectConfig 中其它可选字段（带 `?`）一一对应
 *   - camera 节点本质 = initial.camera 的可视化入口（visibleInTree 按 initial.camera 是否存在判定）
 *     - 第一行渲染 initial.camera (string id)
 *     - 第二行渲染顶层 camera[] (CameraConfig[])，即 id 引用所指向的相机配置候选集
 *
 * - **字段定义**：每个 widget 的 fields 直接镜像对应 TS interface 的字段；
 *   labels 取自类型注释 `/** ... *\/`；规则未声明的字段由 PropertyPanel 自动 infer 兜底
 *
 * ## 升级 ProjectConfig
 *
 * 1. 新增可选字段：不需要改本文件，infer.ts 自动处理
 * 2. 新增必需字段：在此文件中加 widget 即可
 * 3. 控件层（SchemaRenderer + 12 种基础控件）永远不需要改
 */

import type { EditorRules, FieldDef } from './types';

// ============== 复用片段 ==============

/** Collision/SplatConfig 等共用的 transform 子段（三轴位移/旋转/缩放都是渲染必选） */
const transformFields: FieldDef[] = [
  { type: 'vec3', path: 'transform.position', label: '位置', hint: 'transform.position [X, Y, Z]', required: true, defaultValue: [0, 0, 0] },
  { type: 'vec3', path: 'transform.rotation', label: '旋转', hint: 'transform.rotation [X, Y, Z]', required: true, defaultValue: [0, 0, 0] },
  { type: 'vec3', path: 'transform.scale', label: '缩放', hint: 'transform.scale [X, Y, Z]', required: true, defaultValue: [1, 1, 1] },
];

/** terrain 专用的 transform 子段（locationCM 替代 position） */
const terrainTransformFields: FieldDef[] = [
  { type: 'vec3', path: 'transform.locationCM', label: '位置 (cm)', hint: 'transform.locationCM [X, Y, Z]' },
  { type: 'vec3', path: 'transform.rotation', label: '旋转', hint: 'transform.rotation [X, Y, Z]' },
  { type: 'vec3', path: 'transform.scale', label: '缩放', hint: 'transform.scale [X, Y, Z]' },
];

/**
 * 构造一份完整可用的默认相机配置（CameraConfig）
 *
 * 用于：
 * - 添加 camera widget 时（首次写入 camera[]）
 * - "新增"按钮 push 时（追加一项）
 * - 测试空状态恢复
 *
 * 默认值与 viewer-sdk 中 CapsuleManager / OrbitControls 默认值对齐。
 */
export function buildDefaultCamera(): Record<string, unknown> {
  return {
    id: 'default',
    name: '默认相机',
    landscape: {
      fov: 60,
      near: 0.1,
      far: 1000,
      maxPolarAngle: 135,
      minPolarAngle: 0,
      springArmMaxDistance: 4,
      springArmMinDistance: 0.5,
      lookAtOffsetY: 1.7,
      springArmCollisionEnabled: true,
    },
    portrait: {
      fov: 75,
      near: 0.1,
      far: 1000,
      maxPolarAngle: 135,
      minPolarAngle: 0,
      springArmMaxDistance: 5.5,
      lookAtOffsetY: 1.7,
      springArmCollisionEnabled: true,
    },
  };
}

/**
 * 相机参数子段（CameraParamsConfig）
 *
 * 严格镜像 viewer-sdk/src/types/gs.ts 中 `interface CameraParamsConfig` 的字段，
 * 同时被 camera widget 的 `landscape` / `portrait` 两个分组复用。
 */
const cameraParamsFields: FieldDef[] = [
  // -- 摄像机本体参数 --
  { type: 'number', path: 'fov', label: 'FOV (度)', hint: 'fov（默认 60）', step: 1, min: 1, max: 179 },
  { type: 'number', path: 'near', label: '近裁剪面', hint: 'near（默认 0.1）', step: 0.01, min: 0 },
  { type: 'number', path: 'far', label: '远裁剪面', hint: 'far（默认 1000）', step: 1, min: 0 },
  // -- OrbitControls 极角范围 --
  {
    type: 'slider',
    path: 'maxPolarAngle',
    label: '最大极角',
    hint: 'maxPolarAngle（度，默认 135）',
    min: 0,
    max: 180,
    step: 1,
    suffix: '°',
  },
  {
    type: 'slider',
    path: 'minPolarAngle',
    label: '最小极角',
    hint: 'minPolarAngle（度，默认 0）',
    min: 0,
    max: 180,
    step: 1,
    suffix: '°',
  },
  // -- 相机距离 --
  {
    type: 'number',
    path: 'cameraDistance',
    label: '相机距离 (米)',
    hint: 'cameraDistance（覆盖基于角色高度自动计算的默认距离）',
    step: 0.1,
    min: 0,
  },
  // -- 弹簧臂参数 --
  {
    type: 'number',
    path: 'springArmMaxDistance',
    label: '弹簧臂最大距离 (米)',
    hint: 'springArmMaxDistance（默认 5.0）',
    step: 0.1,
    min: 0,
  },
  {
    type: 'number',
    path: 'springArmMinDistance',
    label: '弹簧臂最小距离 (米)',
    hint: 'springArmMinDistance（默认 0.5）',
    step: 0.1,
    min: 0,
  },
  {
    type: 'number',
    path: 'springArmProbeRadius',
    label: '弹簧臂探测半径 (米)',
    hint: 'springArmProbeRadius（默认 0.3）',
    step: 0.05,
    min: 0,
  },
  {
    type: 'number',
    path: 'springArmRecoverySpeed',
    label: '弹簧臂恢复速度',
    hint: 'springArmRecoverySpeed（默认 3.0）',
    step: 0.1,
    min: 0,
  },
  {
    type: 'number',
    path: 'springArmShrinkSpeed',
    label: '弹簧臂收缩速度',
    hint: 'springArmShrinkSpeed（默认 15.0）',
    step: 0.1,
    min: 0,
  },
  {
    type: 'switch',
    path: 'springArmCollisionEnabled',
    label: '启用弹簧臂碰撞',
    hint: 'springArmCollisionEnabled（默认 true）',
    inline: true,
  },
  // -- 注视点偏移 --
  {
    type: 'number',
    path: 'lookAtOffsetX',
    label: '注视点 X 偏移 (米)',
    hint: 'lookAtOffsetX（正右负左，默认 0）',
    step: 0.1,
  },
  {
    type: 'number',
    path: 'lookAtOffsetY',
    label: '注视点 Y 偏移 (米)',
    hint: 'lookAtOffsetY（覆盖默认 1.5）',
    step: 0.1,
  },
  {
    type: 'number',
    path: 'lookAtOffsetZ',
    label: '注视点 Z 偏移 (米)',
    hint: 'lookAtOffsetZ（正前负后，默认 0）',
    step: 0.1,
  },
];

// ==================== 默认规则 ====================
export const defaultEditorRules: EditorRules = {
  version: '1.0',
  /**
   * 关闭顶层自动推断：以 ProjectConfig 类型为唯一真相源，只渲染 widgets 中
   * 已声明的字段。导入的 meta 中若出现未声明的顶层 key（如 SDK / 后端私有字段
   * `Terrain[N]` 等），编辑器静默忽略不展示，但 meta 数据原样保留，导出时
   * 一字不漏地写回——实现"透传保留 + 编辑器隐藏"语义。
   *
   * 若未来需要让某些未知字段显示（如插件扩展场景），把此项改为 true 即可。
   */
  autoInferUnknownTopKeys: false,
  treeTitle: '操作菜单',
  widgets: [
    // ============================================================
    //   默认控件（required: true，与 ProjectConfig 必需字段对齐）
    // ============================================================

    // ===== name: string =====
    {
      id: 'name',
      rootPath: '',
      required: true,
      desc: '项目名称',
      fields: [
        {
          type: 'text',
          path: 'name',
          label: '项目名称',
          hint: 'name',
          placeholder: '请输入项目名称',
          required: true,
          defaultValue: '新建场景',
        },
      ],
      info: '项目名作为导出 zip 包的文件名',
    },

    // ===== rendererScale: number =====
    {
      id: 'rendererScale',
      rootPath: '',
      required: true,
      desc: '渲染器缩放',
      fields: [
        {
          type: 'number',
          path: 'rendererScale',
          label: '渲染器缩放',
          hint: 'rendererScale',
          step: 0.1,
          required: true,
          defaultValue: 1,
        },
      ],
    },

    // ===== debugger: boolean =====
    {
      id: 'debugger',
      rootPath: '',
      required: true,
      desc: '调试模式开关',
      fields: [
        {
          type: 'switch',
          path: 'debugger',
          label: '调试模式',
          hint: 'debugger',
          inline: true,
          required: true,
          defaultValue: false,
        },
      ],
      info: '开启后场景中显示物理碰撞体边框和坐标轴辅助线',
    },

    // ===== meterScale: number =====
    {
      id: 'meterScale',
      rootPath: '',
      required: true,
      desc: '米制缩放',
      fields: [
        {
          type: 'number',
          path: 'meterScale',
          label: '米制缩放',
          hint: 'meterScale',
          step: 0.1,
          required: true,
          defaultValue: 1,
        },
      ],
    },

    // ===== gaussianSplatting: SplatConfig =====
    // 严格镜像 viewer-sdk/src/types/gs.ts 中 `interface SplatConfig`：
    //   必需：renderOrder / sphericalHarmonicsDegree / showLoadingUI / gaussianComponentType / transform
    //   可选：singleSceneConfigPath / regionReplaceConfigPath / depthWrite / startPoint
    //         + 4 套后端专属选项（gaussianSplats3DOption / sparkOption / playCanvasOption / gracia4dgsOption）
    //
    // 后端选项策略（v1.1.1 起）：
    //   不再用 visible 联动 gaussianComponentType——四套选项 group 全部以"占位行 + 添加"形式
    //   并列展示，让用户随时能看到每个后端有哪些可调项；hint 文案说明各 group 实际生效的后端。
    //   导出时建议用户手动清理与当前后端不匹配的孤儿选项（或在导出校验里提示，未来可加）。
    //   - 全部默认折叠 (defaultExpanded: false 或不写)
    {
      id: 'gaussianSplatting',
      rootPath: 'gaussianSplatting',
      required: true,
      desc: '高斯泼溅渲染',
      fields: [
        // -------- SplatConfig 必需字段 --------
        { type: 'number', path: 'renderOrder', label: '渲染顺序', hint: 'renderOrder', step: 1 },
        {
          type: 'number',
          path: 'sphericalHarmonicsDegree',
          label: '球谐次数',
          hint: 'sphericalHarmonicsDegree',
          step: 1,
          min: 0,
          max: 3,
        },
        {
          type: 'switch',
          path: 'showLoadingUI',
          label: '显示加载 UI',
          hint: 'showLoadingUI',
          inline: true,
        },
        {
          type: 'select',
          path: 'gaussianComponentType',
          label: '渲染后端',
          hint: 'gaussianComponentType',
          options: [
            { value: 'gaussian-splats-3d', label: 'gaussian-splats-3d' },
            { value: 'spark', label: 'spark' },
            { value: 'spark2.0', label: 'spark2.0' },
            { value: 'playcanvas', label: 'playcanvas' },
          ],
          required: true,
          defaultValue: 'spark',
        },
        // -------- SplatConfig 可选字段（路径） --------
        {
          type: 'url',
          path: 'singleSceneConfigPath',
          label: '单场景配置路径',
          hint: 'singleSceneConfigPath',
          urlMode: 'dual',
          bundleDir: 'single-scene',
          accept: '.splat,.ksplat,.ply,.json',
        },
        {
          type: 'url',
          path: 'regionReplaceConfigPath',
          label: '区域替换配置路径',
          hint: 'regionReplaceConfigPath',
          urlMode: 'dual',
          bundleDir: 'single-scene',
          accept: '.json',
        },
        // -------- SplatConfig 可选字段（杂项） --------
        {
          type: 'switch',
          path: 'depthWrite',
          label: '深度写入',
          hint: 'depthWrite (SparkRenderer)',
          inline: true,
        },
        // -------- SplatConfig.transform: { position, rotation, scale }（渲染必选） --------
        {
          type: 'group',
          path: 'transform',
          label: '变换 (transform)',
          icon: 'Box',
          color: '#60a5fa',
          required: true,
          defaultValue: {
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          },
          children: [
            { type: 'vec3', path: 'position', label: '位置', hint: 'transform.position [X, Y, Z]', required: true, defaultValue: [0, 0, 0] },
            { type: 'vec3', path: 'rotation', label: '旋转', hint: 'transform.rotation', required: true, defaultValue: [0, 0, 0] },
            { type: 'vec3', path: 'scale', label: '缩放', hint: 'transform.scale [X, Y, Z]', required: true, defaultValue: [1, 1, 1] },
          ],
        },

        // ============ 后端专属选项（按 gaussianComponentType 联动可见性） ============

        // -- @mkkellogg/gaussian-splats-3d 选项 --
        {
          type: 'group',
          path: 'gaussianSplats3DOption',
          label: 'gaussian-splats-3d 选项',
          hint: '仅在渲染后端为 gaussian-splats-3d 时生效',
          icon: 'Settings2',
          color: '#a78bfa',
          children: [
            { type: 'switch', path: 'sharedMemoryForWorkers', label: 'Shared Memory', hint: 'sharedMemoryForWorkers', inline: true },
            { type: 'number', path: 'sphericalHarmonicsDegree', label: '球谐次数', hint: 'sphericalHarmonicsDegree', step: 1, min: 0, max: 3 },
            { type: 'switch', path: 'ignoreDevicePixelRatio', label: '忽略设备像素比', hint: 'ignoreDevicePixelRatio', inline: true },
            { type: 'switch', path: 'enableSIMDInSort', label: '启用 SIMD 排序', hint: 'enableSIMDInSort', inline: true },
            { type: 'switch', path: 'integerBasedSort', label: '整数排序', hint: 'integerBasedSort', inline: true },
            { type: 'number', path: 'splatSortDistanceMapPrecision', label: '排序距离精度', hint: 'splatSortDistanceMapPrecision', step: 1 },
            { type: 'switch', path: 'halfPrecisionCovariancesOnGPU', label: 'GPU 半精度协方差', hint: 'halfPrecisionCovariancesOnGPU', inline: true },
            { type: 'switch', path: 'dynamicScene', label: '动态场景', hint: 'dynamicScene', inline: true },
            { type: 'number', path: 'renderMode', label: '渲染模式', hint: 'renderMode', step: 1 },
            { type: 'switch', path: 'antialiased', label: '抗锯齿', hint: 'antialiased', inline: true },
            // renderSize 是 [number, number] 元组；用 vec3 控件填两个值有点别扭，让 infer 兜底
          ],
        },

        // -- @sparkdev 选项（用于 spark / spark2.0 后端） --
        {
          type: 'group',
          path: 'sparkOption',
          label: 'spark 选项',
          hint: '仅在渲染后端为 spark / spark2.0 时生效',
          icon: 'Sparkles',
          color: '#fb923c',
          children: [
            // lod: boolean | number —— 取较常用的 number 形态；用户想要 boolean 在 raw 模式改
            { type: 'number', path: 'lod', label: 'LOD 级别', hint: 'lod (boolean | number)', step: 1 },
            { type: 'switch', path: 'paged', label: '分页加载', hint: 'paged', inline: true },
            { type: 'switch', path: 'nonLod', label: '禁用 LOD', hint: 'nonLod', inline: true },
            { type: 'switch', path: 'extSplats', label: '扩展 Splats', hint: 'extSplats', inline: true },
            { type: 'switch', path: 'enableLod', label: '启用 LOD', hint: 'enableLod', inline: true },
            { type: 'number', path: 'lodScale', label: 'LOD 缩放', hint: 'lodScale', step: 0.1 },
            { type: 'number', path: 'lodAbove', label: 'LOD 上界', hint: 'lodAbove', step: 0.1 },
            { type: 'number', path: 'behindFoveate', label: '背面注视点', hint: 'behindFoveate', step: 0.01 },
            { type: 'number', path: 'coneFov0', label: '锥形 FOV 起始', hint: 'coneFov0', step: 0.1 },
            { type: 'number', path: 'coneFov', label: '锥形 FOV', hint: 'coneFov', step: 0.1 },
            { type: 'number', path: 'coneFoveate', label: '锥形注视点', hint: 'coneFoveate', step: 0.01 },
            {
              type: 'select',
              path: 'compatibilityMode',
              label: '兼容模式',
              hint: 'compatibilityMode',
              options: [
                { value: 'auto', label: 'auto' },
                { value: 'native-only', label: 'native-only' },
                { value: 'legacy-fallback', label: 'legacy-fallback' },
              ],
            },
            { type: 'number', path: 'lodSplatCount', label: 'LOD Splat 数', hint: 'lodSplatCount', step: 1 },
            { type: 'number', path: 'maxPagedSplats', label: '最大分页 Splat', hint: 'maxPagedSplats', step: 1 },
          ],
        },

        // -- PlayCanvas 选项 --
        {
          type: 'group',
          path: 'playCanvasOption',
          label: 'PlayCanvas 选项',
          hint: '仅在渲染后端为 playcanvas 时生效',
          icon: 'Gamepad2',
          color: '#34d399',
          children: [
            { type: 'number', path: 'splatScale', label: 'Splat 缩放', hint: 'splatScale', step: 0.01 },
            {
              type: 'url',
              path: 'mortonConfig',
              label: 'Morton 配置 URL',
              hint: 'mortonConfig',
              urlMode: 'remote-only',
            },
            { type: 'switch', path: 'useGraciaSDK', label: '使用 Gracia SDK', hint: 'useGraciaSDK', inline: true },
            // camera 子分组
            {
              type: 'group',
              path: 'camera',
              label: '相机参数 (camera)',
              icon: 'Camera',
              color: '#60a5fa',
              children: [
                { type: 'number', path: 'fov', label: 'FOV', hint: 'fov', step: 1 },
                { type: 'number', path: 'near', label: '近裁剪面', hint: 'near', step: 0.01 },
                { type: 'number', path: 'far', label: '远裁剪面', hint: 'far', step: 1 },
                // clearColor: [r, g, b, a] —— 让 infer 兜底
              ],
            },
          ],
        },

        // -- Gracia 4DGS 选项（PlayCanvas 后端下也使用） --
        {
          type: 'group',
          path: 'gracia4dgsOption',
          label: 'Gracia 4DGS 选项',
          hint: '仅在渲染后端为 playcanvas 时生效（Gracia 4DGS 走 PlayCanvas）',
          icon: 'Video',
          color: '#f472b6',
          children: [
            // source 子分组
            {
              type: 'group',
              path: 'source',
              label: '数据源 (source)',
              icon: 'Database',
              color: '#a78bfa',
              children: [
                { type: 'text', path: 'id', label: '源 ID', hint: 'id' },
                { type: 'text', path: 'label', label: '源标签', hint: 'label' },
                { type: 'url', path: 'url', label: '源 URL', hint: 'url', urlMode: 'remote-only' },
                { type: 'text', path: 'token', label: 'Token', hint: 'token (鉴权令牌)' },
                { type: 'url', path: 'audio', label: '音频 URL', hint: 'audio', urlMode: 'remote-only' },
              ],
            },
            { type: 'switch', path: 'autoPlay', label: '自动播放', hint: 'autoPlay', inline: true },
            { type: 'url', path: 'audioUrl', label: '音频 URL', hint: 'audioUrl', urlMode: 'remote-only' },
            { type: 'number', path: 'splatScale', label: 'Splat 缩放', hint: 'splatScale', step: 0.01 },
            { type: 'vec3', path: 'splatPosition', label: 'Splat 位置', hint: 'splatPosition [X, Y, Z]', step: 0.01 },
            { type: 'switch', path: 'enableMesh', label: '启用 Mesh 模式', hint: 'enableMesh', inline: true },
            { type: 'switch', path: 'useGraciaSDK', label: '使用 Gracia SDK', hint: 'useGraciaSDK', inline: true },
            // envLighting 由 infer 兜底（含 sh: number[] 不规则结构）
          ],
        },
      ],
    },

    // ===== player: 虚拟控件 → ProjectConfig.initial.player =====
    {
      id: 'player',
      rootPath: 'initial.player',
      required: true,
      desc: '玩家初始状态',
      fields: [
        // 必需字段（即使 creative 模式 SDK 也会直接读取 .x .y .z 三分量）
        { type: 'vec3', path: 'position', label: '初始位置', hint: 'position', step: 0.01, required: true, defaultValue: { x: 0, y: 0, z: 0 } },
        { type: 'vec3', path: 'rotation', label: '初始旋转', hint: 'rotation', required: true, defaultValue: { x: 0, y: 0, z: 0 } },
        // 可选字段
        {
          type: 'text',
          path: 'characterId',
          label: '预设角色 ID',
          hint: 'characterId（如 ch03 / soldier / burger / erika / human_ani）',
        },
        {
          type: 'switch',
          path: 'hidden',
          label: '隐藏角色模型',
          hint: 'hidden',
          inline: true,
        },
        // model?: PlayerModelConfig —— 显式分组，让用户即使没填也能看到字段轮廓
        {
          type: 'group',
          path: 'model',
          label: '角色模型 (model)',
          icon: 'User',
          color: '#a78bfa',
          children: [
            { type: 'text', path: 'name', label: '模型名称', hint: 'name' },
            { type: 'url', path: 'url', label: '模型文件 URL', hint: 'url (.glb/.fbx)', urlMode: 'dual' },
            {
              type: 'number',
              path: 'targetHeight',
              label: '目标高度 (米)',
              hint: 'targetHeight',
              step: 0.01,
              min: 0,
            },
            // model.transform 嵌套子分组
            {
              type: 'group',
              path: 'transform',
              label: '模型变换',
              icon: 'Box',
              color: '#60a5fa',
              children: [
                { type: 'vec3', path: 'position', label: '位置偏移', hint: 'transform.position', step: 0.01 },
                { type: 'vec3', path: 'rotation', label: '旋转 (角度)', hint: 'transform.rotation' },
                {
                  type: 'number',
                  path: 'scale',
                  label: '缩放',
                  hint: 'transform.scale (设置 targetHeight 则忽略)',
                  step: 0.01,
                  min: 0,
                },
              ],
            },
            // anim/modelTexture/imagePath 由 infer 兜底（结构复杂或不常用）
            { type: 'url', path: 'imagePath', label: '预览图', hint: 'imagePath', urlMode: 'dual' },
          ],
        },
      ],
      info: '数据存储于 initial.player；导出时自动归位',
    },

    // ===== camera: 可添加控件 → 本质是 initial.camera (string id) 的可视化入口
    // 数据形态严格按 viewer-sdk/src/types/gs.ts:
    //   - initial.camera?: string          引用 camera[i].id，决定运行时使用哪一组（这是节点的"身份"）
    //   - camera?: CameraConfig[]          顶层数组，存放可被引用的相机配置候选集（这是节点的"附属物"）
    // 树上是否显示 = 数据里 initial.camera 是否存在；
    // 属性面板第一行编辑 initial.camera 字符串 id；第二行编辑顶层 camera[] 数组。
    {
      id: 'camera',
      rootPath: '',
      required: false,
      desc: '初始相机引用（initial.camera）+ 相机配置数组（camera[]）',
      /**
       * 仅当 meta 已经符合"新结构"时才展示该 widget：
       * - `initial.camera` 是 string（即 CameraConfig.id 引用），或
       * - 顶层 `camera` 是数组（即 CameraConfig[]）
       *
       * 旧配置可能把 `initial.camera` 直接写成相机参数对象（无顶层 camera[]），
       * 此时若硬展示，下方 `path: 'initial.camera'` 的 text 控件会把对象当字符串
       * 渲染，用户编辑时会把整个对象 mutate 掉，造成数据损坏。
       *
       * 不展示 ≠ 删除：meta 中旧字段仍原样保留，导出时一字不漏；用户主动通过
       * "添加 camera"控件时，由 onAddWidget('camera') 写入新结构（`initial.camera = ''`
       * + 顶层 `camera = [defaultCamera]`），此时旧对象自然被新结构覆盖——符合
       * "迁移到新版本"的语义。
       */
      visibleInTree: (m) => {
        if (!m || typeof m !== 'object') return false;
        const initialCameraIsString =
          m.initial && typeof m.initial === 'object' && typeof m.initial.camera === 'string';
        const topCameraIsArray = Array.isArray(m.camera);
        return initialCameraIsString || topCameraIsArray;
      },
      fields: [
        // -- 第一行：initial.camera 字符串 id --
        {
          type: 'text',
          path: 'initial.camera',
          label: '当前使用的相机 ID',
          hint: 'initial.camera（运行时按此 id 在下方 camera[] 中查找匹配项）',
          placeholder: '如 default',
        },
        // -- 第二行：顶层 camera[] CameraConfig[] --
        // 注意：camera widget 添加时由 MetaEditor.onAddWidget('camera') 同时初始化一份默认 camera[]，
        // 所以面板打开时数组通常已有一项；下方 emptyText 仅作为兜底（用户手动清空 camera[] 时）。
        {
          type: 'array',
          path: 'camera',
          label: '相机配置列表',
          listLabel: '相机配置 (camera[])',
          emptyText: '相机配置已被清空，可点击右上角"新增"添加一项',
          itemTitle: (i, item) => `camera[${i}]${item?.id ? ' — ' + item.id : ''}`,
          itemColor: () => '#a78bfa',
          // "新增"按钮 push 一份完整可用的默认相机配置
          defaultItem: () => buildDefaultCamera(),
          itemSchema: [
            // CameraConfig 必需字段
            {
              type: 'text',
              path: 'id',
              label: '配置 ID',
              hint: 'id（被 initial.camera 引用，需保持一致）',
              placeholder: '如 default',
            },
            // CameraConfig 可选字段
            {
              type: 'text',
              path: 'name',
              label: '配置名称',
              hint: 'name（可选，调试显示）',
            },
            // landscape: CameraParamsConfig
            {
              type: 'group',
              path: 'landscape',
              label: '横屏参数 (landscape)',
              icon: 'Camera',
              color: '#60a5fa',
              defaultExpanded: true,
              children: cameraParamsFields,
            },
            // portrait: CameraParamsConfig
            {
              type: 'group',
              path: 'portrait',
              label: '竖屏参数 (portrait)',
              icon: 'Smartphone',
              color: '#fb923c',
              children: cameraParamsFields,
            },
          ],
        },
      ],
      info: 'initial.camera 用字符串 id 引用 camera[] 中某一项；导出时 initial.camera 与 camera[] 各自归位',
    },

    // ============================================================
    //   可添加控件（required: false，与 ProjectConfig 可选字段对齐）
    // ============================================================

    // ===== collision: Collision（ProjectConfig 类型必需，但归为可添加以减少新建噪声） =====
    // 注：collision widget 整体可选；但添加后 url + transform 是渲染必选（GLTFLoader 直接读 url）
    {
      id: 'collision',
      rootPath: 'collision',
      required: false,
      desc: '碰撞体（网格模型）',
      fields: [
        {
          type: 'url',
          path: 'url',
          label: '模型文件 URL',
          hint: 'url',
          urlMode: 'dual',
          bundleDir: 'collision',
          accept: '.glb,.gltf,.fbx,.obj',
          required: true,
          defaultValue: '',
        },
        ...transformFields,
        {
          type: 'number',
          path: 'opacity',
          label: '透明度',
          hint: 'opacity (0-1)',
          step: 0.1,
          min: 0,
          max: 1,
        },
      ],
    },

    // ===== interactive: { url, transform }（同上：类型必需但归为可添加） =====
    {
      id: 'interactive',
      rootPath: 'interactive',
      required: false,
      desc: '交互场景模型',
      fields: [
        { type: 'url', path: 'url', label: '模型文件 URL', hint: 'url', urlMode: 'dual' },
        ...transformFields,
      ],
    },

    // ===== terrain?: { url, transform, resolution } =====
    {
      id: 'terrain',
      rootPath: 'terrain',
      required: false,
      desc: '地形',
      fields: [
        { type: 'url', path: 'url', label: '高度图 URL', hint: 'url', urlMode: 'dual' },
        ...terrainTransformFields,
        // resolution: { totalVertices, componentVertices, componentSections } 都是 [number, number] 元组
        // 用 vec3 控件填两个值有点别扭，但起码可见可编辑（z 分量留 0 用户可忽略）
        {
          type: 'group',
          path: 'resolution',
          label: '分辨率 (resolution)',
          icon: 'Grid3x3',
          color: '#a78bfa',
          children: [
            {
              type: 'vec3',
              path: 'totalVertices',
              label: '总顶点 [W, H]',
              hint: 'totalVertices [width, height]（z 留 0）',
              step: 1,
            },
            {
              type: 'vec3',
              path: 'componentVertices',
              label: '分量顶点 [W, H]',
              hint: 'componentVertices [width, height]（z 留 0）',
              step: 1,
            },
            {
              type: 'vec3',
              path: 'componentSections',
              label: '分量段 [W, H]',
              hint: 'componentSections [width, height]（z 留 0）',
              step: 1,
            },
          ],
        },
      ],
      info: 'resolution 字段中 totalVertices/componentVertices/componentSections 在类型上是 [number, number]，编辑器用 Vec3 控件呈现，第三个分量留 0',
    },

    // ===== interactionZones?: InteractionZone[] =====
    // 字段严格镜像 viewer-sdk/src/types/gs.ts 中 `interface InteractionZone`
    {
      id: 'interactionZones',
      rootPath: '',
      required: false,
      desc: '互动区域',
      fields: [
        {
          type: 'array',
          path: 'interactionZones',
          label: '互动区域',
          listLabel: '互动区域列表',
          emptyText: '尚未添加互动区域',
          itemTitle: (i, item) => `zone[${i}]${item?.buttonText ? ' — ' + item.buttonText : ''}`,
          itemColor: () => '#34d399',
          // "新增"按钮 push 一份 InteractionZone 必需字段为空骨架
          defaultItem: () => ({
            geometry: [0, 0, 0],
            geometryPos: [0, 0, 0],
            model: '',
            modelPos: [0, 0, 0],
          }),
          itemSchema: [
            // InteractionZone 必需字段
            { type: 'vec3', path: 'geometry', label: '检测区域 (geometry)', hint: 'geometry [X, Y, Z]', step: 0.1 },
            { type: 'vec3', path: 'geometryPos', label: '区域位置 (geometryPos)', hint: 'geometryPos [X, Y, Z]', step: 0.1 },
            { type: 'url', path: 'model', label: '模型 URL', hint: 'model', urlMode: 'dual' },
            { type: 'vec3', path: 'modelPos', label: '模型位置 (modelPos)', hint: 'modelPos [X, Y, Z]', step: 0.01 },
            // InteractionZone 可选字段
            { type: 'vec3', path: 'scale', label: '缩放 (scale)', hint: 'scale [X, Y, Z]', step: 0.01 },
            { type: 'vec3', path: 'rotation', label: '旋转 (rotation)', hint: 'rotation [X, Y, Z]' },
            { type: 'textarea', path: 'dialog', label: '对话内容', hint: 'dialog', rows: 3 },
            { type: 'text', path: 'buttonText', label: '按钮文本', hint: 'buttonText' },
            { type: 'text', path: 'query', label: '查询参数', hint: 'query' },
          ],
        },
      ],
    },

    // ===== npcs?: NPCsConfig =====
    {
      id: 'npcs',
      rootPath: 'npcs',
      required: false,
      desc: 'NPC 剧情',
      fields: [
        // NPCsConfig 必需字段
        { type: 'switch', path: 'enabled', label: '启用 NPC', hint: 'enabled', inline: true },
        // 可选字段
        {
          type: 'url',
          path: 'configFile',
          label: 'NPC 配置文件 URL',
          hint: 'configFile（仅支持远程 URL）',
          urlMode: 'remote-only',
        },
        // models / list 让 infer 兜底
      ],
      info: 'NPC 配置文件描述了场景中所有 NPC 的位置、动画、对话和巡逻路径',
    },

    // ===== lighting?: LightingConfig =====
    {
      id: 'lighting',
      rootPath: 'lighting',
      required: false,
      desc: '光照（天空/云/光源）',
      fields: [
        // -- sky? : SkyConfig --
        {
          type: 'group',
          path: 'sky',
          label: '天空',
          icon: 'Sun',
          color: '#fbbf24',
          enableableBy: 'sky',
          defaultExpanded: true,
          children: [
            { type: 'slider', path: 'turbidity', label: '浑浊度', hint: 'turbidity', min: 0, max: 20, step: 0.1 },
            { type: 'slider', path: 'rayleigh', label: '瑞利散射', hint: 'rayleigh', min: 0, max: 4, step: 0.01 },
            { type: 'slider', path: 'mieCoefficient', label: '米氏系数', hint: 'mieCoefficient', min: 0, max: 0.1, step: 0.0001 },
            { type: 'slider', path: 'mieDirectionalG', label: '米氏方向', hint: 'mieDirectionalG', min: 0, max: 1, step: 0.01 },
            { type: 'slider', path: 'elevation', label: '太阳高度', hint: 'elevation', suffix: '°', min: 0, max: 90 },
            { type: 'slider', path: 'azimuth', label: '太阳方位', hint: 'azimuth', suffix: '°', min: -180, max: 180 },
            // sun?: SkySunConfig（D-5 新增）
            {
              type: 'group',
              path: 'sun',
              label: '太阳光 (sun)',
              icon: 'Lightbulb',
              color: '#f59e0b',
              children: [
                { type: 'color', path: 'color', label: '光颜色', hint: 'color' },
                { type: 'slider', path: 'intensity', label: '光强度', hint: 'intensity', min: 0, max: 5, step: 0.05 },
                // position 已被 SDK 标记 @deprecated，由 elevation/azimuth 计算；故不暴露在编辑器
              ],
            },
          ],
        },
        // -- cloud?: CloudConfig --
        {
          type: 'group',
          path: 'cloud',
          label: '云',
          icon: 'Cloud',
          color: '#60a5fa',
          enableableBy: 'cloud',
          children: [
            { type: 'slider', path: 'count', label: '云数量', hint: 'count', min: 10, max: 500 },
            { type: 'slider', path: 'height', label: '云高度', hint: 'height', min: 0, max: 1000 },
            { type: 'slider', path: 'heightVariation', label: '高度变化', hint: 'heightVariation', min: 0, max: 200 },
            { type: 'slider', path: 'spread', label: '分布范围', hint: 'spread', min: 100, max: 5000 },
            { type: 'slider', path: 'opacity', label: '透明度', hint: 'opacity', min: 0, max: 1, step: 0.01 },
            { type: 'slider', path: 'scale', label: '缩放', hint: 'scale', min: 0.1, max: 5, step: 0.1 },
            { type: 'slider', path: 'speed', label: '速度', hint: 'speed', min: 0, max: 10, step: 0.1 },
            { type: 'color', path: 'color', label: '颜色', hint: 'color' },
            { type: 'switch', path: 'animate', label: '启用动画', hint: 'animate', inline: true },
          ],
        },
        // -- ambient?: AmbientLightConfig --
        {
          type: 'group',
          path: 'ambient',
          label: '环境光',
          icon: 'Lightbulb',
          color: '#a78bfa',
          enableableBy: 'ambient',
          children: [
            { type: 'color', path: 'color', label: '光源颜色', hint: 'color (16 进制)' },
            { type: 'slider', path: 'intensity', label: '光源强度', hint: 'intensity', min: 0, max: 3, step: 0.01 },
          ],
        },
        // -- directional?: DirectionalLightConfig[] --
        {
          type: 'group',
          path: 'directional',
          label: '方向光',
          icon: 'SunMedium',
          color: '#fb923c',
          enableableBy: 'directional',
          children: [
            {
              type: 'array',
              path: '',
              label: '方向光',
              listLabel: '方向光列表',
              emptyText: '尚未添加方向光',
              itemTitle: (i, item) => `directional[${i}]${item?.name ? ' — ' + item.name : ''}`,
              itemColor: (_, item) => item?.color || '#fb923c',
              itemSchema: [
                { type: 'text', path: 'name', label: '光源名称', hint: 'name' },
                { type: 'color', path: 'color', label: '光源颜色', hint: 'color' },
                { type: 'slider', path: 'intensity', label: '光源强度', hint: 'intensity', min: 0, max: 5, step: 0.1 },
                {
                  type: 'vec3',
                  path: 'direction',
                  label: '光源方向',
                  hint: 'direction (会自动归一化)',
                  step: 0.1,
                },
                { type: 'vec3', path: 'position', label: '光源位置', hint: 'position' },
                {
                  type: 'number',
                  path: 'distance',
                  label: '距离原点',
                  hint: 'distance (米)',
                  step: 0.1,
                },
                // shadow?: ShadowConfig
                {
                  type: 'group',
                  path: 'shadow',
                  label: '阴影 (shadow)',
                  icon: 'Moon',
                  color: '#6b7280',
                  children: [
                    { type: 'switch', path: 'enabled', label: '启用阴影', hint: 'enabled', inline: true },
                    { type: 'number', path: 'mapSize', label: '阴影贴图尺寸', hint: 'mapSize（默认 2048）', step: 256, min: 256 },
                    { type: 'number', path: 'bias', label: '阴影偏移', hint: 'bias', step: 0.0001 },
                    { type: 'number', path: 'normalBias', label: '法线偏移', hint: 'normalBias', step: 0.001 },
                    // shadow.camera 由 infer 兜底（嵌套对象 + 6 个可选数值）
                  ],
                },
              ],
            },
          ],
        },
        // -- points?: PointLightConfig[] --
        {
          type: 'group',
          path: 'points',
          label: '点光源',
          icon: 'Lamp',
          color: '#34d399',
          enableableBy: 'points',
          children: [
            {
              type: 'array',
              path: '',
              label: '点光源',
              listLabel: '点光源列表',
              emptyText: '尚未添加点光源',
              itemTitle: (i, item) => `points[${i}]${item?.name ? ' — ' + item.name : ''}`,
              itemColor: (_, item) => item?.color || '#34d399',
              itemSchema: [
                { type: 'text', path: 'name', label: '光源名称', hint: 'name' },
                { type: 'color', path: 'color', label: '光源颜色', hint: 'color' },
                { type: 'slider', path: 'intensity', label: '光源强度', hint: 'intensity', min: 0, max: 5, step: 0.1 },
                { type: 'vec3', path: 'position', label: '光源位置', hint: 'position' },
                { type: 'number', path: 'distance', label: '照射距离', hint: 'distance (0=无限)', step: 0.1 },
                { type: 'number', path: 'decay', label: '衰减系数', hint: 'decay (默认 2)', step: 0.1 },
                { type: 'switch', path: 'castShadow', label: '投射阴影', hint: 'castShadow', inline: true },
              ],
            },
          ],
        },
        // -- hdri?: HDRIConfig --
        {
          type: 'group',
          path: 'hdri',
          label: 'HDRI',
          icon: 'Image',
          color: '#f472b6',
          enableableBy: 'hdri',
          children: [
            { type: 'url', path: 'url', label: 'HDRI 贴图 URL', hint: 'url (.hdr.jpg)', urlMode: 'dual' },
            { type: 'slider', path: 'intensity', label: '环境光强度', hint: 'intensity', min: 0, max: 3, step: 0.05 },
            {
              type: 'switch',
              path: 'background',
              label: '作为场景背景',
              hint: 'background',
              inline: true,
            },
            {
              type: 'slider',
              path: 'backgroundBlurriness',
              label: '背景模糊度',
              hint: 'backgroundBlurriness',
              min: 0,
              max: 1,
              step: 0.01,
            },
            {
              type: 'slider',
              path: 'backgroundIntensity',
              label: '背景强度',
              hint: 'backgroundIntensity（默认 1.0）',
              min: 0,
              max: 5,
              step: 0.05,
            },
            { type: 'slider', path: 'exposure', label: '曝光度', hint: 'exposure', min: 0, max: 3, step: 0.05 },
          ],
        },
      ],
    },

    // ===== renderer?: RendererConfig =====
    {
      id: 'renderer',
      rootPath: 'renderer',
      required: false,
      desc: '渲染器配置',
      fields: [
        {
          type: 'group',
          path: 'toneMapping',
          label: 'ToneMapping',
          icon: 'Palette',
          color: '#a78bfa',
          enableableBy: 'toneMapping',
          children: [
            {
              type: 'select',
              path: 'type',
              label: '类型',
              hint: 'type',
              options: [
                { value: 'None', label: 'None' },
                { value: 'Linear', label: 'Linear' },
                { value: 'Reinhard', label: 'Reinhard' },
                { value: 'Cineon', label: 'Cineon' },
                { value: 'ACESFilmic', label: 'ACESFilmic' },
                { value: 'AgX', label: 'AgX' },
                { value: 'Neutral', label: 'Neutral' },
              ],
            },
            { type: 'slider', path: 'exposure', label: '曝光度', min: 0, max: 5, step: 0.05 },
          ],
        },
      ],
    },

    // ===== 'third-party'?: string[] =====
    // 注意：key 含连字符，id 也用 'third-party'。rootPath='' + 字段 path='third-party' 模式
    // （类似 camera widget 的"跨多路径"，但这里其实只跨一个顶层 key——只是 key 含连字符不能做 widget id）
    {
      id: 'third-party',
      rootPath: '',
      required: false,
      label: 'third-party',
      desc: '第三方插件列表',
      fields: [
        {
          type: 'array',
          path: 'third-party',
          label: '插件 URL 列表',
          listLabel: '第三方插件 (string[])',
          emptyText: '尚无第三方插件 URL',
          itemTitle: (i, item) => {
            const s = typeof item === 'string' ? item : '';
            const short = s.length > 40 ? s.slice(0, 37) + '...' : s;
            return short || `[${i}]`;
          },
          itemColor: () => '#a78bfa',
          // 数组项是字符串而非对象：用一个带 path='' 的 url 字段，让 SchemaRenderer 把整个 item
          // 直接当作字符串值来取/渲染（resolve('') 返回 data，即字符串本身）。
          itemSchema: [
            { type: 'url', path: '', label: '插件 URL', hint: 'https://...', urlMode: 'remote-only' },
          ],
          // "新增"按钮 push 一个空字符串（注意：array 字段的 defaultItem 类型签名要求返回 object，
          // 但 SchemaRenderer 直接 push 而无校验。string[] 场景下 push 空字符串即可。）
          defaultItem: () => '' as unknown as Record<string, unknown>,
        },
      ],
    },
  ],
};

/** 兼容旧导出名（PropertyPanel 当前还在引用） */
export const widgetSchemas: Record<string, import('./types').WidgetSchema> = Object.fromEntries(
  defaultEditorRules.widgets.map((w) => [w.id, w]),
);
