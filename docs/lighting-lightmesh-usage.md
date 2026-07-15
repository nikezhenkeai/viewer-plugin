# LightMesh 使用文档（Phase 1–3）

> 适用路径：`lighting.points`、`lighting.lightMeshes`、`lighting.lightCulling`、`lighting.lightSchedules`

> 依赖：three.js `GLTFLoader`（内置 `KHR_lights_punctual` 解析）

---

## 一、Phase 1：含光源信息的 GLB（lightMesh）

### 1.1 概述

通过 `lighting.lightMeshes[]` 配置一个或多个 GLB 文件，这些 GLB 内嵌了 `KHR_lights_punctual` 点/聚/方向光。加载后自动还原为 THREE 灯光并挂入场景 `lightGroup`，同时保留 GLB 的几何网格。

### 1.2 配置字段

| 字段        | 类型                       | 必填 | 默认                | 说明                                                |
| ----------- | -------------------------- | ---- | ------------------- | --------------------------------------------------- |
| `name`      | `string`                   | 否   | `__lightmesh_<idx>` | 组名（用于按组索引/显隐/移除）。重名后者覆盖并 warn |
| `url`       | `string`                   | 是   | -                   | GLB 资源 URL                                        |
| `transform` | `LightMeshTransformConfig` | 否   | `{}`                | 基础变换                                            |
| `enabled`   | `boolean`                  | 否   | `true`              | 是否加载该组。`false` 则跳过                        |

**`transform` 子字段：**

| 字段       | 类型                       | 默认      | 说明                 |
| ---------- | -------------------------- | --------- | -------------------- |
| `position` | `[number, number, number]` | `[0,0,0]` | 位置                 |
| `rotation` | `[number, number, number]` | `[0,0,0]` | 旋转（**单位：度**） |
| `scale`    | `[number, number, number]` | `[1,1,1]` | 缩放                 |

### 1.3 配置示例

```jsonc
"lighting": {
  "lightMeshes": [
    {
      "name": "streetLamps",
      "url": "https://example.com/models/street-lamps.glb",
      "transform": {
        "position": [10, 0, 5],
        "rotation": [0, 90, 0],
        "scale": [1, 1, 1]
      }
    },
    {
      "name": "indoorLights",
      "url": "https://example.com/models/room-lights.glb",
      "enabled": true
    }
  ]
}
```

### 1.4 运行时 API

场景加载后可通过 `lightMeshModule` 运行时管理：

```ts
import { lightMeshModule, getModule } from '@tencent/viewer-sdk';

// 仅在全配置初始化后、engineContext 就绪时调用，下同
const ctx = getEngineContext();

// 列出所有组
const names = lightMeshModule.getAllGroupNames(ctx);
console.log(names); // ['streetLamps', 'indoorLights']

// 获取某组灯光
const lights = lightMeshModule.getLightsOfGroup(ctx, 'streetLamps');

// 整组显隐
lightMeshModule.setGroupVisible(ctx, 'streetLamps', false);

// 移除组（从场景拆除 + 释放几何材质）
lightMeshModule.removeGroup(ctx, 'indoorLights');
```

---

## 二、Phase 2：以角色为中心的光源槽位裁剪

### 2.1 概述

three.js 同屏可启用的点/聚光源数量受限。开启裁剪后，系统以**角色为中心**收集场景内所有 PointLight / SpotLight（含 PointLightModule 创建的原生灯光 + lightMesh 提取的内嵌灯光），按距离平方排序，仅启用最近的 N 盏，其余 `visible=false`。

- 裁剪仅切 `visible`，不增删灯光、不动 `intensity`
- 方向光/环境光/HDRI 不参与裁剪（保持不变）

### 2.2 配置字段

| 字段              | 类型                      | 必填 | 默认          | 说明                                               |
| ----------------- | ------------------------- | ---- | ------------- | -------------------------------------------------- |
| `enabled`         | `boolean`                 | 否   | `false`       | 是否启用裁剪。**仅显式设为 `true` 时注册模块**     |
| `maxActiveLights` | `number`                  | 否   | `8`           | 最大同时启用的可裁剪光源数（槽位）                 |
| `maxDistance`     | `number`                  | 否   | `0`           | 超过该距离（米）的光源一律关闭。`0` = 不做距离上限 |
| `updateInterval`  | `number`                  | 否   | `200`         | 裁剪刷新节流（毫秒）。越小越跟手，越大越省性能     |
| `distanceSource`  | `'character' \| 'camera'` | 否   | `'character'` | 距离来源（本期仅 `'character'`）                   |

### 2.3 配置示例

```jsonc
"lighting": {
  "lightMeshes": [/* ... */],
  "lightCulling": {
    "enabled": true,
    "maxActiveLights": 8,
    "maxDistance": 30,
    "updateInterval": 200
  }
}
```

> 此配置含义：角色为中心、30m 范围内最多启用 8 盏点/聚光，每 200ms 刷新一次。

### 2.4 运行时 API

```ts
import { lightCullingModule } from '@tencent/viewer-sdk';

// 运行时开关
lightCullingModule.setEnabled(ctx, false);

// 运行时调整槽位（例：性能感知降级到 4 盏）
lightCullingModule.setMaxActiveLights(ctx, 4);
```

### 2.5 协作说明

- lightMesh 提取的内嵌灯光（`userData.isLightMeshLight === true`）同属候选，自动参与裁剪
- PointLightModule 手动添加的原生灯光也在候选集中
- 角色位置链路：`getSceneManagerInstance()?.getCharacterManager()?.getActiveCharacter()?.getPosition()`

---

## 三、Phase 3：与 TOD 联动定时开关灯

### 3.1 概述

与时间系统（TOD）联动，为手动配置的光源（point / directional / lightMesh 灯光）添加**定时开关灯 + intensity 淡入淡出**。

- 开关瞬间不做硬切，通过 `transitionDuration` 控制 intensity 淡入淡出时长
- 支持**跨午夜**调度（如 18:00 开、次日 6:00 关）
- 仅驱动 `intensity`，与 Phase2 裁剪（切 `visible`）**正交、互不覆盖**
- 仅在 `lighting.timeOfDay` 存在（TOD 已启用）且 `lightSchedules` 非空时注册

### 3.2 配置字段

| 字段                 | 类型       | 必填 | 默认  | 说明                                                   |
| -------------------- | ---------- | ---- | ----- | ------------------------------------------------------ |
| `name`               | `string`   | 否   | -     | 调度名称（调试用）                                     |
| `targets`            | `string[]` | 是   | -     | 目标标识数组。匹配规则见下                             |
| `onHour`             | `number`   | 是   | -     | 开灯时刻（0–24 含小数）                                |
| `offHour`            | `number`   | 是   | -     | 关灯时刻（0–24 含小数）。`offHour < onHour` 视为跨午夜 |
| `transitionDuration` | `number`   | 否   | `1.0` | 淡入淡出时长（秒）。`0` = 硬切                         |

**`targets` 匹配规则：**

遍历 `lightGroup` 下所有灯光，匹配以下任一条件：

- `light.name === target`（匹配光源的 name 属性）
- `light.userData.lightMeshGroup === target`（匹配 lightMesh 组名，整组灯光一起调度）

### 3.3 配置示例

```jsonc
"lighting": {
  "lightMeshes": [
    { "name": "streetLamps", "url": ".../lamps.glb" },
    { "name": "shopSigns", "url": ".../signs.glb" }
  ],
  "points": [
    { "name": "porchLight", "position": [2, 3, 0], "color": "#ffeedd", "intensity": 1.5 }
  ],
  "lightSchedules": [
    {
      "name": "路灯",
      "targets": ["streetLamps"],               // 按 lightMesh 组名匹配整组
      "onHour": 18,
      "offHour": 6,
      "transitionDuration": 2.0
    },
    {
      "name": "门廊灯",
      "targets": ["porchLight"],                 // 按光源 name 匹配单盏
      "onHour": 19,
      "offHour": 23,
      "transitionDuration": 0.5
    },
    {
      "name": "商铺招牌",
      "targets": ["shopSigns"],
      "onHour": 17,
      "offHour": 1,                               // 跨午夜：17:00 开→次日 1:00 关
      "transitionDuration": 1.0
    }
  ],
  "timeOfDay": {
    "autoPlay": true,
    "speed": 3600
  }
}
```

---

## 四、Phase 4：点光源影响 Spark 高斯椭球

### 4.1 概述

通过在 `lighting.points[]` 或 `lighting.lightMeshes[]` 上开启 `affectGaussian`，系统会为命中的点光源创建并持续同步球形高斯 SDF（`SplatEdit(ADD_RGBA)` + `SplatEditSdf(SPHERE)`），让高斯区域获得类似局部灯光叠加效果。

- 动态跟随：`visible`、`intensity`、`color`、`worldPosition`
- 自动兼容：`lightCulling`（控制 visible）与 `lightSchedules`（控制 intensity）；若命中 `lightSchedules` 且处于关灯态，`affectGaussian` 也会同步关闭
- 光照半径：默认取点光 `distance`；可用 `gaussianRadius` 覆盖
- 叠加强度：`gaussianStrength` 会同时影响高斯 `opacity` 与颜色权重（值越小，叠加颜色越淡）；命中 `lightSchedules` 时与 `factor` 同步缓动

### 4.2 新增配置字段

#### A. `PointLightConfig` 新增字段

| 字段               | 类型      | 默认                     | 说明                     |
| ------------------ | --------- | ------------------------ | ------------------------ |
| `affectGaussian`   | `boolean` | `false`                  | 是否让该点光影响高斯椭球 |
| `gaussianRadius`   | `number`  | `distance`（或兜底半径） | 高斯发光球半径（米）     |
| `gaussianStrength` | `number`  | `1`                      | 高斯叠加强度系数（0-1，影响 `opacity` 与颜色权重） |

#### B. `LightMeshConfig` 新增字段（组级）

| 字段               | 类型      | 默认                                | 说明                             |
| ------------------ | --------- | ----------------------------------- | -------------------------------- |
| `affectGaussian`   | `boolean` | `false`                             | 组内内嵌点光是否统一影响高斯椭球 |
| `gaussianRadius`   | `number`  | 每盏灯自身 `distance`（或兜底半径） | 组级半径覆盖                     |
| `gaussianStrength` | `number`  | `1`                                 | 组级强度系数（0-1，影响 `opacity` 与颜色权重）     |

### 4.3 配置示例

```jsonc
"lighting": {
  "points": [
    {
      "name": "porchLight",
      "position": [2, 3, 0],
      "color": "#ffeedd",
      "intensity": 1.5,
      "distance": 6,
      "affectGaussian": true,
      "gaussianStrength": 0.8
    }
  ],
  "lightMeshes": [
    {
      "name": "streetLamps",
      "url": "https://example.com/models/street-lamps.glb",
      "affectGaussian": true,
      "gaussianRadius": 4,
      "gaussianStrength": 0.7
    }
  ]
}
```

---

## 五、完整集成示例

```jsonc
"lighting": {
  // Phase 1：加载两个含灯光信息的 GLB
  "lightMeshes": [
    {
      "name": "streetLamps",
      "url": "https://cdn.example.com/lamps.glb",
      "transform": { "position": [0, 0, 0] },
      "affectGaussian": true,
      "gaussianStrength": 0.7
    },

    {
      "name": "interiorLights",
      "url": "https://cdn.example.com/interior.glb"
    }
  ],
  // 原有的手动点/方向光
  "points": [
    {
      "name": "deskLamp",
      "position": [1, 2, 0],
      "color": "#ffffff",
      "intensity": 2,
      "distance": 5,
      "affectGaussian": true,
      "gaussianStrength": 0.85
    }
  ],

  "directional": [
    { "name": "spotlight", "position": [0, 5, 3], "target": [0, 0, 0] }
  ],
  // Phase 2：性能裁剪，角色为中心最多 8 盏
  "lightCulling": {
    "enabled": true,
    "maxActiveLights": 8,
    "maxDistance": 25,
    "updateInterval": 200
  },
  // Phase 3：与 TOD 联动定时开关灯
  "lightSchedules": [
    {
      "name": "路灯光",
      "targets": ["streetLamps"],
      "onHour": 18,
      "offHour": 6,
      "transitionDuration": 2.0
    },
    {
      "name": "室内灯",
      "targets": ["interiorLights", "deskLamp"],
      "onHour": 19,
      "offHour": 8,
      "transitionDuration": 1.0
    }
  ],
  // TOD（时间系统）
  "timeOfDay": {
    "autoPlay": true,
    "speed": 1800
  },
  // 其他光照配置…
  "ambient": { "color": "#444c55", "intensity": 0.3 },
  "hdri": { "url": "https://cdn.example.com/env.hdr", "intensity": 0.5 }
}
```

---

## 六、DebugPanel 可视化调试

场景加载后按 `F1` 打开 DebugPanel，可在面板中看到三个新增分区：

| 分区                    | 内容                                                   |
| ----------------------- | ------------------------------------------------------ |
| **💡 lightMesh 组管理** | 已加载组列表、每组的灯光数和显隐开关、移除按钮         |
| **🔦 光源槽位裁剪**     | 裁剪启用开关、候选/已启用灯数统计、槽位数滑块          |
| **🕐 TOD 定时开关灯**   | 调度条数、调度灯光数、当前亮灭状态、每条调度的时段详情 |

---

## 七、注意事项

1. **命名冲突**：`lighting.shadow.lightMesh`（`ShadowLightMeshConfig`）是**阴影接收网格**，和本功能的 `lighting.lightMeshes`（含光源信息的 GLB）是完全不同的概念，请勿混淆
2. **GLB 要求**：GLB 必须包含 `KHR_lights_punctual` 扩展才能被自动解析为 THREE 灯光；不包含该扩展的 GLB 仅作为普通网格加载（无灯光还原）
3. **TOD 依赖**：`lightSchedules` 依赖 `timeOfDay` 运行时间流。若配了 `lightSchedules` 但未启用 `timeOfDay`，控制台会打印 warn 并忽略调度
4. **裁剪与调度正交**：裁剪只控制 `visible`，调度只控制 `intensity`，两者互不覆盖
5. **性能权衡**：`updateInterval` 越小裁剪越跟手但开销越大；`maxActiveLights` 建议 4–16，过高会抵消裁剪的收益
