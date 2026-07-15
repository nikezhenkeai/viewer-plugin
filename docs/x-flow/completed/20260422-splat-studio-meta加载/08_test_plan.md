# 测试计划 — 20260422-splat-studio-meta加载（SKIPPED）

> **状态**: ⏭️ 用户主动跳过 TEST 阶段（2026-04-22 17:10）
>
> 用户决策：预览验证已在 Phase 11 和 HierarchyPanel UI 重做后通过 Vite HMR + preview_url
> 多次确认，真实 URL 的 E2E 联调将由用户在实际使用中完成。跳过 TEST 阶段直接归档。
>
> **此文件仅为占位**，完整测试计划草稿保留在 git 历史或可按需重建。
>
> 跳过风险由用户承担，详见 `state.json.evolution.learnings` 条目。

## 未执行的测试用例概览

- TC 总数: 18 个（已设计，未执行）
- E2E 总数: 4 个（已设计，未执行）
- 涉及 PRD 验收标准: 26 条（§ 3.1-3.8）

## 建议由用户完成的手动 E2E 清单

用户实际使用时建议逐条验证：

1. **E2E-001 主流程**: 打开 `http://localhost:8081/#/splat-studio` → 菜单"文件 → 打开场景 URL..." → 粘贴测试 URL → 确定 → 看到真实场景渲染
   - 测试 URL：`https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/nobody/gs-viewer/models/showcase/acg_street/700k/acg_v2.json`
2. **E2E-002 双引擎切换**（EV-002 验证）: 连续打开/关闭场景 3 次，观察：
   - 画面无残影、无多 canvas 叠加
   - 浏览器 DevTools Console 无 "listener on disposed element" 报错
   - Performance 面板不应看到并行的 rAF tick
3. **E2E-003 错误分类**（CLARIFY P0 验证）: 输入无效 URL → Dialog 红字错误；失败后 Viewport 仍为栅格
4. **E2E-004 UI 重做验证**: HierarchyPanel "场景管理"区单 CTA 主役；层级树 meta 节点 Link2 图标 + summary 小字

## 已完成的静态验证（Phase 11 留下的证据）

- ✅ TypeScript lint 无新增错误（仅 3 个存量 @tailwind 警告）
- ✅ Vite HMR 多次热更新全部成功，无编译错误
- ✅ `preview_url` 打开 `/#/splat-studio` 页面渲染正常
- ✅ 10 个变更文件 `@changelog` + `@author` 全部合规

@author v_djlzhou
