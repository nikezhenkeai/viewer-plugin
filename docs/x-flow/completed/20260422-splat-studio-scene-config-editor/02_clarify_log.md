# 需求澄清记录 — 20260422-splat-studio-scene-config-editor

## 审阅摘要

- **PRD 总体评估**: **高**（PRD 作者已沉淀前序需求经验，结构完整、约束清晰、盲区清单已预置）
- **待澄清项**: 10 个（P0: 3, P1: 6, P2: 1）
- **实际提问**: 5 个（合并同类议题后）
- **已澄清**: 10/10（P0/P1 全部闭环；P2 由 AI 推断默认值）
- **总轮次**: 1

---

## 轮次 1（2026-04-23 09:01）

### 问题 1: [P0] 选中态关系 — `selectedConfigKey` vs `selectedId`

- **PRD 位置**: § 4.3 "selectedConfigKey 与现有 selectedId 互斥或并存（设计阶段决定）"
- **问题**: 推给 DESIGN 决策会影响 UI 选中态体验和存储契约，应 CLARIFY 阶段定死
- **用户回答**: A（互斥）
- **✅ 澄清结论**:
  - `selectedConfigKey` 和 `selectedId` **互斥**：任一时刻仅一个非空
  - 选中可编辑节点（meta/floor/prop config）→ 设置 `selectedConfigKey`，同时 `selectedId = null`
  - 选中只读 meta 节点（MetaNodeObject）→ 设置 `selectedId`，同时 `selectedConfigKey = null`
  - 属性面板按非空项决定渲染分支（可编辑表单 or 只读 JSON）
  - **推论**: Tab 切换时保持当前选中态不变（盲区 4 升级为 P0 验收标准）

### 问题 2: [P0] 导出菜单可用条件

- **PRD 位置**: § 3.5 "菜单栏新增「导出配置」入口" — 未定义禁用条件
- **问题**: 空 sceneConfig 导出出无意义的文件会污染下游
- **用户回答**: C（仅在 sceneConfig 有实质内容时可用）
- **✅ 澄清结论**:
  - 「导出配置」菜单项的启用条件：`sceneConfig.sceneId !== ''` 或 `floor.length > 0` 或 `prop.length > 0`
  - 不满足时菜单项灰色禁用 + tooltip「请先录入场景信息或新增至少一个对象/地面」
  - 该条件与 `sdkSceneUrl`（真实 meta.json 加载）**解耦** — 即使未加载 meta 也可编辑并导出

### 问题 3: [P0] id 字符集约束

- **PRD 位置**: § 3.6 "sceneId 正则 /^[a-zA-Z][a-zA-Z0-9_]*$/"，floor.id/prop.id 仅说「英文/数字/下划线」未给正则
- **问题**: 需统一字符集约束防止下游消费异常
- **用户回答**: A（严格 ASCII）
- **✅ 澄清结论**:
  - `sceneId` / `floor[i].id` / `prop[i].id` **统一校验**：正则 `/^[a-zA-Z][a-zA-Z0-9_]*$/`（首字符字母，仅英文/数字/下划线）
  - `name` / `description` 字段不受此约束，允许中文
  - 校验失败的错误消息模板：`"id 仅支持英文、数字、下划线，且必须以字母开头"`

### 问题 4: [P1] 数值精度 + Rotation.y 归一化

- **PRD 位置**: § 3.4 "number input"，§ 3.6 "prop[i].rotation.y 无硬约束（UI 层循环到 [0, 360)）"
- **问题**: 「循环」语义不明、精度无规范影响导出数据质量
- **用户回答**: B
- **✅ 澄清结论**:
  - `position.x/y/z`、`dimensions.width/depth/x/y/z`、`bounds.minX/maxX/minZ/maxZ`：**导出前 round 到 2 位小数**（使用 `Math.round(n * 100) / 100`）
  - `rotation.y`：**归一化到 [0, 360)**
    - 录入时允许任意值（含负数、> 360）
    - store 的 `updateProp` 内部调用 `normalizeRotationY(y) = ((y % 360) + 360) % 360`
    - 保留整数或小数（跟 round 2 位规则一致）
  - 校验器的 `dimensions-invalid` 规则：`> 0` 的判断应用于 round 后的值（即 `< 0.01` 视为无效）

### 问题 5: [P1] 业务默认值 + 错误提示形式

- **PRD 位置**: § 7 开放问题第 2 / 4 / 5 条
- **问题**: 属于业务决策而非技术决策，应由用户在 CLARIFY 阶段拍板
- **用户回答**: A（Floor.position.y=0.01 + category=decoration + Dialog）
- **✅ 澄清结论**:
  - `createDefaultFloor()` 的 `position.y = 0.01`（避免 z-fighting）
  - `createDefaultProp()` 的 `category = 'decoration'`（非 undefined；用户可改）
  - 导出校验错误展示形式：**Dialog**
    - 标题："导出校验未通过"
    - 内容：错误列表（按 floor[0].id / prop[3].dimensions 这类 path 分组）
    - 按钮：「关闭」（本期不做自动跳转到对应字段的交互，留给下期）

### 问题 6: [P2] description 空值导出处理（AI 推断，未提问）

- **PRD 位置**: § 8.4 盲区 7（类似的 category 问题）
- **AI 推断结论**:
  - `description` 字段在 store 中始终保持为字符串（默认 `""`）
  - 导出时若为空串 → **保留 key + 空串**（不省略），保持 JSON schema 稳定便于下游消费
  - 若用户手动删空输入框，store 存 `""`，导出 `"description": ""`

---

## 未解决的开放问题

无（所有 P0/P1 已闭环，P2 由 AI 推断）。

---

## 升级的隐性验收标准（澄清引入）

以下 3 条来自澄清结论，将在 § 3 各功能点的「验收标准」中补充：

1. **[from Q1]** Tab 切换（编辑/元数据）时，`selectedConfigKey` 和 `selectedId` 的当前值保持不变；属性面板自动按非空项选择渲染分支
2. **[from Q2]** MenuBar 的「导出配置」菜单项在 `sceneConfig.sceneId === ''` 且 `floor.length === 0` 且 `prop.length === 0` 时**必须禁用**（灰色样式 + tooltip）
3. **[from Q4]** Store 的 update action 内部负责数值 round + rotation 归一化，不依赖 UI 层保证数据规范
