# 需求澄清记录 — 20260422-splat-studio-meta加载

## 审阅摘要

- **PRD 总体评估**: 完整度**高**（决策回顾 + 验收标准 + 知识库参考齐全，3/4 开放问题已闭环）
- **待澄清项**: 2 个（P0: 1，P1: 1，P2: 0）
- **已澄清**: 2 个
- **总轮次**: 1
- **CLARIFY 结论**: ✅ 全部澄清，无遗留 P0/P1 问题

---

## 轮次 1（2026-04-22 16:20）

### 问题 1: [P0] 加载失败时的引擎状态回滚

- **PRD 位置**: § 3.3 `loadSceneFromUrl` + § 3.7 Viewport watch
- **问题**: 当 URL 加载失败（CORS / 404 / JSON 解析错 / `sdk.init()` 抛错）时，`sceneStore.sdkSceneUrl` 应该保持什么状态？Viewport 应该显示什么？
- **候选答案**:
  - A. 完整回滚（先置 null → 失败后保持 null，回退栅格 + 对话框红字）
  - B. **保持旧态**（action 内"成功后一次性提交"，失败则 store 不动，Viewport 保持现状，对话框显示错误）
  - C. 半状态（sdkSceneUrl 已设但 meta 为 null，显示占位图）
- **用户回答**: **B**
- **✅ 澄清结论**:
  - `loadSceneFromUrl(url)` 采用"**先获取并校验成功后一次性提交**"模式：
    1. 先 `fetch(url)` + `await r.json()`（失败立即抛出，不触碰 state）
    2. 成功得到 meta 后才执行 `this.meta = meta; this.objects = parseMetaToObjects(meta); this.sdkSceneUrl = url; this.pushRecentUrl(url)` 这组赋值
    3. 对话框层调用时用 `try { await store.loadSceneFromUrl(url); close() } catch (e) { showError(e) }`
  - 失败时 store 内部状态保持原样（未加载过就是栅格态；已加载过就继续显示旧场景），**不做部分状态污染**
  - Viewport watch 只响应 `sdkSceneUrl` 的**有效变化**，不处理"加载中间态"

### 问题 2: [P1] Viewport 容器 DOM 的实际形态

- **PRD 位置**: § 3.7 "清空容器 DOM"
- **问题**: `Viewport.vue` 当前 SceneEngine 是挂在 `<canvas>` 还是 `<div>` 容器上？切换 DOM 操作具体怎么做？
- **候选答案**:
  - A. `<canvas>` 直挂
  - B. `<div>` 容器 + 内部 canvas
  - C. **不确定，交给 DESIGN 阶段读源码定**
- **用户回答**: **C**
- **✅ 澄清结论**:
  - DESIGN 阶段 (Phase 06) 必须 `read_file` 读取以下文件后决策：
    - `packages/scene-operator-template/h5/src/pages/splat-studio/components/viewport/Viewport.vue`
    - `SceneEngine` 类的定义文件（从 Viewport.vue import 语句定位）
  - 读完后在技术设计文档 § 双引擎切换流程中明确**容器 DOM 形态** + **切换时的 DOM 操作方法**
  - 预算消耗：1-2 次 `read_file`（已计入 DESIGN_EXPLORE 的 50 次预算）

---

## 关键决策沉淀（供 DESIGN / IMPLEMENT 参考）

1. **Store action 错误传递模式**: 抛异常 + "成功后一次性提交"，不做部分状态污染
2. **Viewport 切换的 DOM 细节**: 技术实现细节，DESIGN 阶段通过读源码决定，不由 PRD 规定
3. **无 P0 遗留**: CLARIFY 阶段结束，可进入 DESIGN
