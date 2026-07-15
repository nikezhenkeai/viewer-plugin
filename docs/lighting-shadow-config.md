# Lighting Shadow 配置说明（Phase 4）

> 适用路径：`lighting.shadow`

## 1. 设计目标

- 消除光照阴影相关硬编码。
- 提供「全局默认 + 单光源覆盖」模型。
- 支持运行时热更新入口（`lightModule.applyLightingConfig`）。

## 2. 全局层字段

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | 全局阴影总开关 |
| `type` | `'PCFSoft' \| 'PCF' \| 'VSM' \| 'Basic'` | `'PCFSoft'` | 映射 `renderer.shadowMap.type` |
| `autoUpdate` | `boolean` | `true` | 映射 `renderer.shadowMap.autoUpdate` |
| `defaultMapSize` | `number` | `2048` | per-light 阴影贴图默认值 |
| `defaultBias` | `number` | `-0.0005` | per-light `bias` 默认值 |
| `defaultNormalBias` | `number` | `0` | per-light `normalBias` 默认值 |
| `color` | `ColorValue` | `0x000000` | 阴影颜色 |
| `opacity` | `number` | `0.3` | 阴影透明度 |
| `catcher` | `ShadowCatcherConfig` | 见下表 | ShadowCatcher 调试配置 |
| `objects` | `ShadowObjectsConfig` | 见下表 | 批量投射/接收策略 |
| `lightMesh` | `ShadowLightMeshConfig` | - | 阴影接收 lightMesh 配置 |
| `followDirectional` | `FollowDirectionalShadowConfig` | - | 跟随人物方向光配置 |

### 2.1 `catcher`

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `visible` | `boolean` | `false` | 初始显示 |
| `y` | `number` | `0` | 高度 |
| `size` | `number` | `200` | 平面边长 |
| `opacity` | `number` | `0.3` | ShadowCatcher 透明度 |

### 2.2 `objects`

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `defaultCast` | `boolean` | `true` | 批量应用时 `castShadow` 默认值 |
| `defaultReceive` | `boolean` | `true` | 批量应用时 `receiveShadow` 默认值 |
| `includes` | `string[]` | `undefined` | 仅白名单对象生效 |
| `excludes` | `string[]` | `undefined` | 黑名单对象跳过（后处理） |

## 3. 光源层字段

- `lighting.directional[].shadow?: ShadowConfig`
- `lighting.points[].shadow?: ShadowConfig`
- `lighting.sky.sun.shadow?: ShadowConfig`

兼容字段：
- `lighting.points[].castShadow` 仍可用（旧字段），等价于 `shadow.enabled`。

## 4. 解析优先级

```text
per-light 显式值 > lighting.shadow.default* > 内置默认
```

## 5. 配置示例

### 5.1 最小配置（仅开启全局阴影）

```json
{
  "lighting": {
    "shadow": {
      "enabled": true
    }
  }
}
```

### 5.2 高质量软阴影

```json
{
  "lighting": {
    "shadow": {
      "enabled": true,
      "type": "PCFSoft",
      "autoUpdate": false,
      "defaultMapSize": 4096,
      "defaultBias": -0.0002,
      "defaultNormalBias": 0.02,
      "opacity": 0.35,
      "catcher": {
        "visible": true,
        "y": 0,
        "size": 260,
        "opacity": 0.35
      },
      "objects": {
        "defaultCast": false,
        "defaultReceive": true,
        "includes": ["CollisionShadowLightMesh", "GroundProxy"],
        "excludes": ["VFX_NoShadow"]
      }
    },
    "directional": [
      {
        "name": "Key",
        "direction": { "x": -1, "y": 1.75, "z": 1 },
        "shadow": {
          "enabled": true,
          "camera": {
            "left": -35,
            "right": 35,
            "top": 35,
            "bottom": -35,
            "near": 0.5,
            "far": 120
          }
        }
      }
    ],
    "sky": {
      "sun": {
        "intensity": 1.2,
        "shadow": {
          "enabled": true,
          "mapSize": 2048
        }
      }
    }
  }
}
```
