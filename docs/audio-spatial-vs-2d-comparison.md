# Audio Spatial vs 2D Comparison

## 1. 概念区分

- **2D 音频（THREE.Audio）**：不随听者与声源距离衰减，适合 BGM、UI 点击音、全场环境底噪。
- **3D 音频（THREE.PositionalAudio）**：基于听者与声源空间关系做距离衰减与声像定位，适合瀑布、篝火、NPC 声音。

## 2. API 对比

| 维度 | 2D (`THREE.Audio`) | 3D (`THREE.PositionalAudio`) |
|---|---|---|
| 距离衰减 | 无 | 有（`refDistance` / `rolloffFactor` / `maxDistance` / `distanceModel`） |
| 声像定位 | 无 | 有（左右声道随相机/听者变化） |
| 典型场景 | BGM、系统提示音 | 场景物体、区域环境音 |
| 挂载方式 | 直接绑定 listener | 绑定到场景 Object3D（holder） |

## 3. 衰减模型建议

- `inverse`：最自然，默认推荐。
- `linear`：线性衰减，便于可预期调参。
- `exponential`：衰减更快，适合强调“近处才可听见”。

建议基线：

- `refDistance=3`
- `rolloffFactor=1`
- `maxDistance=25`
- `distanceModel='inverse'`

## 4. 性能对比

- 2D 音频开销较低，适合较多并发。
- 3D 音频每条需要 panner 计算，移动端并发建议保守控制。
- Debug 面板状态同步建议低频轮询（如 200ms），避免每帧响应式刷新。

## 5. 移动端兼容性

- iOS Safari/部分 WebView 需要**首次用户手势**后才能将 `AudioContext` 置为 `running`。
- 建议在 UI 中给出“点击页面启用音频”提示。
- 文件格式建议优先：`mp3`、`wav`、`aac`、`m4a`。

## 6. 本项目选型

本项目采用 **2D + 3D 双轨并存**：

- BGM 走 2D（稳定、低开销）
- 场景音效走 3D（沉浸感更强）
- 触发策略统一使用 `always` + `audioZone`

不引入第三方音频库，保持与现有 Three.js 栈一致。

## 7. 配置最佳实践

| 场景类型 | 推荐 kind | 推荐参数 |
|---|---|---|
| BGM | `2d` | `loop=true`, `volume=0.4~0.8` |
| 近场环境音（水池、火焰） | `3d` | `refDistance=2~4`, `maxDistance=15~30` |
| 广域环境音（风、虫鸣） | `3d` | `refDistance=4~8`, `maxDistance=30~60` |
| UI 音效 | `2d` | `loop=false`, `volume=0.3~0.8` |

## 8. 当前不实现项

- 淡入淡出（fade in/out）
- 混响与 occlusion
- Polyphony（同一音效多重叠加池化）
- 流式加载（streaming）

这些能力可在后续版本按需引入。
