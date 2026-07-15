# GLB Terrain Minimap · Reachability

基于 **Vue 3 + Vite + TypeScript + Three.js** 的纯前端工具。上传一个或多个 GLB 地形模型，左侧实时 3D 预览，右侧自动生成对应的俯视小地图，支持缩放、平移与 PNG 导出；额外支持上传 **modules JSON 清单**，根据 collision GLB 栅格化生成 walkable 地图，**点击小地图任意位置 → 一键计算从该点出发的可达地块集合 + 拓扑图**。

## ✨ 功能特性

### 基础小地图

- 🗂️ **多 GLB 上传**：点击或拖拽 `.glb` / `.gltf` 文件，支持批量上传
- 🌍 **3D 实时预览**：透视相机 + OrbitControls，左键旋转 / 滚轮缩放 / 右键平移
- 🗺️ **自动小地图**：正交俯视渲染，多模型按各自世界坐标自然拼接
- 🔍 **小地图交互**：滚轮缩放 / 拖拽平移 / 双击重置
- 💾 **一键导出**：将当前小地图导出为 PNG 图片
- ⚙️ **可调分辨率**：256 / 512 / 1024 三档切换

### 可达性分析（新）

- 📜 **Modules JSON 清单**：上传/粘贴 JSON 自动按 baseUrl 拉取所有 collision GLB
- 🧱 **碰撞栅格化**：顶视 Raycast 把 collision mesh 栅格化为 1024×1024 walkable 位图，支持坡度阈值过滤
- 🎯 **起点点选**：在小地图上单击任意位置作为起点，起点不可走时自动吸附到最近可走点
- 🌊 **Flood Fill 可达性**：4 邻域 BFS（typed array 队列）→ 输出可达地块集合 + 邻接拓扑边
- 🟢 **可视化叠加**：可切换「可达覆盖（绿/红）」「拓扑图」「关闭」三种模式
- 📋 **侧边栏列表**：显示起点坐标、可达数 / 总数、按格数排序的模块名，hover 高亮 overlay 矩形
- 🎚️ **参数面板**：网格分辨率（512/1024/2048）+ 坡度阈值滑块（0~60°），松手即重新栅格化

## 🛠️ 技术栈

| 类别 | 选型 |
| --- | --- |
| 前端框架 | Vue 3.5 (Composition API + `<script setup>`) |
| 语言 | TypeScript 5.x |
| 构建 | Vite 5.x |
| 3D 渲染 | three.js 0.169 (`GLTFLoader` + `OrbitControls` + `Raycaster`) |
| 状态管理 | Pinia 2.x |
| 样式 | Tailwind CSS 3.4 |
| 图标 | lucide-vue-next |

## 📦 安装与启动

```bash
npm install
npm run dev          # http://localhost:5173
npm run build
npm run preview
```

## 📖 使用说明

### 基础流程

1. 拖拽或点击上传 `.glb` / `.gltf` 地形文件
2. 左侧 3D 视图自动取景；右下小地图同步生成
3. 在小地图上：滚轮缩放 / 左键拖拽平移 / 双击重置 / 「导出 PNG」下载

### 可达性分析流程

1. 在右栏「Modules JSON」卡片上传或粘贴清单 JSON
2. 自动按 `baseUrl + collision_name[i]` 拉取所有 collision GLB（并发 6）
3. 拉取完成后自动栅格化 walkable 位图（默认 1024×1024，坡度 ≤ 45°）
4. **在小地图上点击任意位置** → BFS 计算可达性
5. 在「显示模式」中切换「可达覆盖 / 拓扑图 / 关闭」
6. 在右栏「Reachability」中查看可达地块列表，hover 联动高亮

## 📜 modules JSON 格式

```jsonc
{
  "baseUrl": "https://your-cdn.com/models/scene/",
  "morton": false,
  "fileType": "splat",
  "modules": [
    {
      "name": "-1_0_0_morton",
      "transform": {
        "position": [0.0, 10.0, 9.0],
        "rotation": [1, 0, 0, 0],          // [w, x, y, z] Hamilton 顺序
        "scale":    [1, 1, 1]
      },
      "bounds": { "x": 24.0, "y": 20.0, "z": 22.0 },
      "collision_name": ["chunk_0_0_0.glb"],  // 拼到 baseUrl 后下载
      "ply_name": ["-1_0_0_morton"]           // 暂未使用
    }
  ]
}
```

> ⚠️ **四元数顺序**：JSON 中 `rotation` 视作 Hamilton `[w, x, y, z]`，代码里通过 `quat.set(arr[1], arr[2], arr[3], arr[0])` 转入 Three.js（其内部为 `[x, y, z, w]`）。
>
> ⚠️ **坐标系**：栅格 origin 取合并 AABB 的 `min.{x, z}`，方向约定 +X 朝右、+Z 朝下，与小地图相机 `up = (0, 0, -1)` 一致。

## 🧠 算法说明

### 可达性算法选型

| 方案 | 适用场景 | 是否选用 |
| --- | --- | --- |
| **2D 栅格 + Flood Fill (BFS)** | 大地形 / 固定地块 / 连通性问题（RTS 经典） | ✅ |
| Navmesh（Recast/Detour） | 角色精确寻路、复杂坡道 | ❌ 太重 |
| A\* 最短路 | 需要"路径"而非"集合" | ❌ 用户只要可达集 |
| Voxel 3D 体素 | 多层结构（楼房） | ❌ 单层地形过度设计 |

最终采用业界成熟的 **「2D 栅格 + Flood Fill」** 方案。

### 完整算法链路

```
modules JSON
  → 解析 + 校验
  → 拉取 collision GLB（并发 6）
  → 应用 module.transform（含四元数顺序转换）
  → 加入独立 collisionScene（不污染主视觉）
  → 计算 worldBox + mergedCollisionBox
  → 顶视 Raycast 栅格化（分帧调度，1024×1024 ≈ 100w 次）
    · 命中 → 检查命中三角形世界法线 .y ≥ cos(slopeThreshold) 视为 walkable
    · 同步根据命中点 (x,z) 落入哪个 module worldBox 写 moduleIdMap
  → 输出 walkableMap (Uint8Array) + moduleIdMap (Uint16Array)

用户点击小地图
  → 屏幕 (clientX,clientY)
  → useMinimap.screenToWorld → 世界 (x, z)
  → 转 cell；blocked → 螺旋邻域吸附最近 walkable
  → 4 邻域 BFS（Int32Array 环形队列）→ reachableCells
  → 扫描 reachableCells × moduleIdMap → 模块统计 + 邻接边
  → 阈值过滤极小连通分量
  → 渲染叠加层（绿/红 + 拓扑边 + 起点脉冲）
```

### 性能要点

- **typed array** 全程：`walkable / moduleIdMap / reachableCells` 都是 `Uint8/16Array`，BFS 队列是 `Int32Array`，无 JS 数组 push/shift
- **分帧调度**：栅格化用 `requestIdleCallback` + `BATCH = max(2000, total/60)`，每帧让出主线程，UI 不卡死
- **取消令牌**：`store.bumpCancelToken()`，用户切换分辨率/阈值时旧任务自动作废
- **shallowRef 包装**：所有大对象用 `shallowRef` 避免 Vue 深度响应
- **脏标记重渲**：小地图仅在 `minimapDirty=true` 时渲染一帧

## 📁 项目结构

```
src/
├── main.ts
├── App.vue                                  # 双栏布局：左 3D 预览，右浮层卡片栈
├── style.css                                # 深色玻璃拟态 + 青蓝辉光
├── env.d.ts
├── types/
│   ├── index.ts                             # TerrainItem / MinimapResolution
│   └── modules.ts                           # ModuleSpec / ModuleRuntime / WalkableMap / ReachabilityResult
├── stores/
│   ├── terrain.ts                           # GLB 列表 + 合并 AABB
│   └── modules.ts                           # manifest / modules / walkableMap / reachability + 取消令牌
├── composables/
│   ├── useThreeScene.ts                     # 主 Scene + collisionScene + 灯光 + dispose
│   ├── useGLBLoader.ts                      # 上传 GLB 加载器
│   ├── usePreview.ts                        # 左侧透视视图
│   ├── useMinimap.ts                        # 正交小地图 + screenToWorld + click vs drag + viewState
│   ├── useManifestLoader.ts                 # JSON 解析 + 校验
│   ├── useCollisionLoader.ts                # 批量拉取 collision GLB + 应用 transform
│   ├── useRasterizer.ts                     # 顶视 Raycast 分帧栅格化（坡度阈值 + 进度 + 取消）
│   └── useReachability.ts                   # 起点吸附 + BFS Flood Fill + 模块反推 + 邻接边
└── components/
    ├── PreviewView.vue                      # 左侧 3D 视图
    ├── UploadPanel.vue                      # GLB 上传卡片
    ├── ManifestPanel.vue                    # Modules JSON 上传卡片
    ├── MinimapView.vue                      # 小地图卡片（嵌入 Overlay + Controls）
    ├── MinimapOverlay.vue                   # 2D 叠加层（绿红矩形 / 拓扑边 / 起点脉冲）
    ├── ReachabilityControls.vue             # 模式 Tab + 网格分辨率 + 坡度滑块
    └── ReachableList.vue                    # 侧边栏可达地块列表
```

## 🔬 调试与扩展

- **更精确**：可在 `useRasterizer.ts` 中开启 `three-mesh-bvh`，把 raycast 时间降到原来 1/10
- **更高分辨率**：在 ReachabilityControls 中切到 2048（约 4× 时间）
- **多起点 / 颜色分组**：扩展 `useReachability` 支持多 BFS 任务并行染色
- **导出 walkable 调试图**：`walkableMap.walkable` 直接 `ImageData` 贴上即可看到栅格化结果

## 📝 License

MIT
