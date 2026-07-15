# TOD Phase 1 — 端到端冒烟 Demo

> 目的：提供一份**可直接复制接入**的最简配置 + 调用代码，用于目视验证 TOD 系统在真实 viewer 实例中跑通。
> 关联：`tod-phase-1-mvp.md`（设计/验收）

---

## 1. 链路速览（先理解再接入）

```
metaJson.lighting.timeOfDay  ──┐
                               │  （字段存在即启用）
ViewerSDK.init({ extraModules:[lightModule, ...] })
                               │
WebEngine.launch()  → LightModule.init → register(todModule)
                               │  （priority=70，init 末尾主动 setTime 首帧）
                               ▼
viewerSDK.getWebEngine().gameContext  ←── 业务方拿 ctx 调 todModule API
```

- **启用开关**：`lighting.timeOfDay` 字段存在即注册 `todModule`（缺省零侵入）
- **唯一真相源**：TOD 模式下 sky **强制注册**、ambient 永远注册，二者由 TOD 接管初始化 —— 用户**无需再写** `lighting.sky` / `lighting.ambient`
- **HDRI**：TOD 模式下完全由 `timeOfDay.hdriUrls` 驱动（`lighting.hdri` 被忽略）；配了 `hdriUrls` 即自动注册 hdriModule 并按需懒加载

---

## 2. 最简 metaJson 片段（零 HDRI，纯 sky+sun+ambient 冒烟）

把以下 `lighting` 块合并进你的场景 metaJson（如 `acg_v2-shadow-phase3-test.json` 同级）：

```jsonc
{
  // ... 你的 gaussianSplatting / collision / initial 等既有字段保持不变 ...

  "lighting": {
    // ⭐ 配了 timeOfDay 后，sky/ambient 由 TOD 自动接管初始化，无需再写 lighting.sky / lighting.ambient
    "timeOfDay": {
      "initialTime": "08:00",   // 也可写 8 / { "hour": 8, "minute": 0 } / "system"
      "autoPlay": true,         // 启动即自动跑
      "speed": 3600             // speed=1 为真实时间(一天24真实小时)；3600× → 24 真实秒走完一天，肉眼可见
    }
  }
}
```

> **唯一真相源**：`timeOfDay` 存在时，TOD 强制注册并接管 sky/ambient（写不写 `lighting.sky` / `lighting.ambient` 都会被 TOD 覆盖）。想自定义某时段的天空/太阳/环境光，请改 `timeOfDay.keyframes` 而非 `lighting.sky`。
> **speed 语义**：`speed=1` 严格对应真实时间流逝（真实 86400 秒 = 游戏 24 小时）。想 N 秒走完一天 → `speed = 86400 / N`。例：24 秒一天用 `3600`，12 秒一天用 `7200`，60 秒一天用 `1440`。

**预期现象**：场景加载后，天空 / 太阳颜色 / 环境光会在约 24 秒内循环走完 midnight→dawn→day→dusk→night 一圈；控制台会打印 `[TodModule] init done...` 与每次 `phase changed: x → y`。

---

## 3. 带 HDRI 的进阶片段（Poly Haven 公开素材，开箱即用）

[Poly Haven](https://polyhaven.com/) 的 HDRI 全部为 **CC0 许可（可商用、免署名）**，且提供稳定 CDN 直链，非常适合冒烟与原型阶段直接引用。

### 3.1 各时段推荐 HDRI（已逐个核验存在）

| phase | 资源名 | 风格 | 预览页 |
|-------|--------|------|--------|
| `midnight` | `satara_night_no_lamps` | 纯净深夜星空、无人造灯，最暗 | https://polyhaven.com/a/satara_night_no_lamps |
| `dawn` | `spruit_sunrise` | 清晨日出、暖调地平线 | https://polyhaven.com/a/spruit_sunrise |
| `day` | `kloofendal_48d_partly_cloudy_puresky` | 正午部分多云蓝天、纯净天空 | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky |
| `dusk` | `venice_sunset` | 黄昏日落、橙红暖色 | https://polyhaven.com/a/venice_sunset |
| `night` | `dikhololo_night` | 夜空带微弱地景余光 | https://polyhaven.com/a/dikhololo_night |

> **直链规律**：`https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/{分辨率}/{资源名}_{分辨率}.hdr`
> 冒烟用 **2k** 即可（单张 4~7 MB）；上生产可换 `4k`。把路径里的 `2k` 同时替换 2 处。

### 3.2 可直接 reload 的 metaJson 片段

> TOD 模式下 **HDRI 完全由 `timeOfDay.hdriUrls` 驱动**（`lighting.hdri` 被忽略），所以无需再写 `lighting.hdri` / `lighting.sky`。配了 `hdriUrls` 即自动注册 hdriModule 并按需懒加载。

```jsonc
{
  "lighting": {
    "timeOfDay": {
      "initialTime": "system",
      "autoPlay": true,
      "speed": 3600,
      "maxCachedPhases": 2,
      "hdriUrls": {
        "midnight": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/satara_night_no_lamps_2k.hdr",
        "dawn":     "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/spruit_sunrise_2k.hdr",
        "day":      "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/kloofendal_48d_partly_cloudy_puresky_2k.hdr",
        "dusk":     "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/venice_sunset_2k.hdr",
        "night":    "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/dikhololo_night_2k.hdr"
      }
    }
  }
}
```

> **注意**：Poly Haven CDN 在国内访问可能较慢，懒加载首次跨入某 phase 时会有数百毫秒~数秒延迟（sky/sun/ambient 先变、HDRI 滞后切换，属预期行为）。生产环境建议把这 5 张图转存到自有 CDN/COS 后替换 URL。

---

## 4. 业务侧调用代码（TS / 浏览器环境）

```typescript
import { todModule } from '@/infranstructure/viewers/scene-viewer/light';
// 或从 viewer-sdk 桶导出： import { todModule } from 'viewer-sdk';

// 1. 拿到 gameContext（launch 完成后）
const engine = viewerSDK.getWebEngine();
if (!engine) throw new Error('WebEngine 未就绪');
const ctx = engine.gameContext;

// 2. 时间控制
todModule.setTime(ctx, 18.5);       // 直接跳到黄昏
todModule.play(ctx, 3600);          // 3600× → 24 秒一天
todModule.pause(ctx);               // 暂停
todModule.setSpeed(ctx, 7200);      // 改速：7200× → 12 秒一天
console.log(todModule.getTime(ctx), todModule.getCurrentPhase(ctx));

// 3. 订阅事件（DebugPanel / BGM / 路灯联动）
const offTime = todModule.onTimeChanged(ctx, ({ hour, phase, snapshot }) => {
  console.log(`[demo] hour=${hour.toFixed(2)} phase=${phase}`, snapshot.sun.color);
});
const offPhase = todModule.onPhaseChanged(ctx, ({ phase, prevPhase }) => {
  console.log(`[demo] phase 跨界: ${prevPhase} → ${phase}`);
  // 例：进入 night 时打开路灯；进入 day 时关闭
});

// 4. 运行时换关键帧（仅覆盖 dusk 的太阳色）
todModule.setKeyframes(ctx, [{ phase: 'dusk', sun: { color: '#ff3300' } }]);

// 5. DebugPanel 手动调 sky 前互锁，松手后恢复
todModule.lockManualOverride(ctx);
// ... 用户在面板拖 elevation ...
todModule.unlockManualOverride(ctx);
todModule.play(ctx);

// 6. 卸载时解绑
offTime();
offPhase();
```

---

## 5. 浏览器控制台快速冒烟（无需写代码）

场景加载完成后，在 DevTools Console 直接敲（假设 `window.viewerSDK` 已暴露）：

```js
const ctx = window.viewerSDK.getWebEngine().gameContext;
const { todModule } = await import('/src/infranstructure/viewers/scene-viewer/light/index.ts'); // dev 环境

todModule.setTime(ctx, 6);    // 跳黎明
todModule.setTime(ctx, 12);   // 跳正午
todModule.setTime(ctx, 19);   // 跳黄昏 → 应观察到太阳变红、环境光变暖
todModule.play(ctx, 3600);    // 开跑（3600× → 24 秒一天）
```

> 若 `window.viewerSDK` 未暴露，可在初始化代码里临时 `window.viewerSDK = viewerSDK;`。

---

## 6. 冒烟验收 checklist（目视）

| # | 操作 | 预期 |
|---|------|------|
| 1 | 配 `timeOfDay` + reload | 控制台出现 `[TodModule] init done: phase=..., hour=...` |
| 2 | `autoPlay:true, speed:3600` | 天空/太阳/环境光在 ~24s 内循环变化一圈 |
| 3 | `setTime(ctx, 6)` vs `setTime(ctx, 19)` | 6 点偏冷亮、19 点太阳变红橙、环境光变暖 |
| 4 | `onPhaseChanged` 订阅 | 跨 dawn/day/dusk/night 边界时打印跨界日志 |
| 5 | 删除 `timeOfDay` 字段 reload | 无任何 TOD 日志，光照回到静态（零回归） |
| 6 | 配 `hdriUrls` 后跨 phase | Network 面板可见对应 phase 的 .hdr 按需加载（懒加载） |

---

## 7. 常见问题

- **HDRI 不切换**：检查 `timeOfDay.hdriUrls` 是否配了对应 phase 的 url（TOD 模式不再看 `lighting.hdri`）。
- **想自定义某时段天空/太阳/环境光**：改 `timeOfDay.keyframes`（按 phase 主键深合并），不要改 `lighting.sky`（TOD 模式下被忽略）。
- **变化太快/太慢**：调 `speed`。`speed=1` 是真实时间（一天 24 真实小时，几乎看不出变化）；冒烟建议 `1440`~`7200`（即 60~12 秒一天）。
- **DebugPanel 与 TOD 打架**：调 sky setter 前先 `lockManualOverride(ctx)`。
