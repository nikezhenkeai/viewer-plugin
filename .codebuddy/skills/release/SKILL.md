---
name: release
description: >
  发布正式环境 Skill。通过自然语言触发，自动完成正式环境发布流程：
  获取 master 分支最新状态、智能生成语义化 tag（基于 commit 差异分析）、
  推送 tag 到远端触发 CI/CD 流水线。
  内置防重复保护：相同 HEAD commit 不会重复打 tag。
  触发词: release, 发布, 发布正式环境, 发布生产, 上线, publish, deploy
---

# release — 发布正式环境 Skill

> **版本**: v1.0 | **状态**: 完整实现

---

## 🎯 职责

通过自然语言触发发布正式环境流程，自动完成以下工作：

1. 检查工作区是否有未提交更改
2. 拉取 master 分支最新代码和 tag
3. 防重复检查：检测当前 HEAD 是否已有 tag
4. 分析本次新增 commit，生成语义化 tag 描述
5. 计算新版本号（自动 patch 递增，或使用用户手动指定的版本号）
6. 创建带有详细描述的 annotated tag
7. 推送 tag 到远端，触发 CI/CD 发布流水线（失败时自动回滚本地 tag）

---

## 🔌 触发方式

用户通过以下任意指令触发：

```
发布正式环境
发布
上线
release
deploy
/release
```

---

## 📋 执行流程

```
Procedure RELEASE:

    // ═══ Step 1: 确认触发意图 ═══
    向用户确认是否要发布正式环境（如用户已明确表达，可跳过二次确认）

    // ═══ Step 1.5: 检查工作区状态 ═══
    执行: git status --porcelain
    
    IF 有未提交更改（命令输出非空）:
        列出更改文件列表，向用户输出:
          "❌ 工作区有未提交的更改，请先提交或暂存（git stash）后再发布。"
        STOP

    // ═══ Step 2: 拉取最新状态 ═══
    执行:
        git fetch origin --tags --prune
        git checkout master
        git pull origin master
    
    // 验证 pull 结果
    IF pull 执行失败（非 0 退出码）:
        git checkout -  （切回原分支）
        向用户输出:
          "❌ 拉取 origin/master 失败，可能存在冲突或网络问题，请手动检查后重试。"
        STOP

    // ═══ Step 3: 防重复 tag 检查 ═══
    CURRENT_COMMIT = $(git rev-parse HEAD)
    获取指向当前 commit 的 tag（取第一个）:
    - Linux/macOS:  git tag --points-at "$CURRENT_COMMIT" | head -1
    - Windows (PowerShell):  git tag --points-at "$CURRENT_COMMIT" | Select-Object -First 1
    EXISTING_TAG = 上述结果
    
    IF EXISTING_TAG 不为空:
        向用户输出:
          "⚠️ 当前 HEAD commit (${CURRENT_COMMIT:0:7}) 已存在 tag: ${EXISTING_TAG}
           相同提交内容不重复打 tag，本次发布已跳过。
           如需发布新版本，请先合并新的提交到 master。"
        STOP（退出，不创建新 tag）

    // ═══ Step 4: 获取最新 tag ═══
    获取所有 tag 并按语义化版本排序，取最大版本号:
    - Linux/macOS:  git tag -l 'v[0-9]*' | sort -V | tail -1
    - Windows (PowerShell):
        git tag -l 'v[0-9]*' | ForEach-Object {
            [version]($_ -replace '^v','')
        } | Sort-Object | Select-Object -Last 1 | ForEach-Object { "v$_" }
    
    验证获取到的 tag 格式是否符合 v{MAJOR}.{MINOR}.{PATCH}（正则: ^v\d+\.\d+\.\d+$）:
        IF 格式不匹配: 过滤掉该 tag，取下一个
    
    LATEST_TAG = 上述结果
    
    IF LATEST_TAG 为空:
        LATEST_TAG = "v0.0.0"
        输出提示: "未找到历史 tag，将从 v0.0.1 开始"

    // ═══ Step 5: 计算新版本号 ═══
    IF 用户在触发指令中指定了版本号（如"发布 v2.0.0"）:
        NEW_TAG = 用户指定的版本号
        验证 NEW_TAG 格式符合 ^v\d+\.\d+\.\d+$
        验证 NEW_TAG > LATEST_TAG（按语义化版本比较）
        IF 格式不匹配:
            向用户输出: "❌ 指定的版本号格式不正确，应为 vX.Y.Z 格式（如 v2.0.0）。"
            STOP
        IF NEW_TAG <= LATEST_TAG:
            向用户输出: "❌ 指定的版本号 ${NEW_TAG} 不大于现有最新 tag ${LATEST_TAG}，请指定更高的版本号。"
            STOP
    ELSE:
        解析 LATEST_TAG 的 MAJOR.MINOR.PATCH 三段版本号，PATCH += 1
        NEW_TAG = "v{MAJOR}.{MINOR}.{PATCH+1}"
    
    示例: v1.0.65 → v1.0.66

    // ═══ Step 6: 分析 commit 差异 ═══
    IF LATEST_TAG 存在:
        COMMITS = $(git log ${LATEST_TAG}..HEAD --pretty=format:"%h %s" --no-merges)
    ELSE:
        COMMITS = $(git log --pretty=format:"%h %s" --no-merges | tail -20)
        // Windows (PowerShell): git log --pretty=format:"%h %s" --no-merges | Select-Object -Last 20

    IF COMMITS 为空:
        向用户输出: "⚠️ 自上次 tag 以来没有新的提交，无需发布。"
        STOP

    // ═══ Step 7: 生成 tag 描述 ═══
    分析 COMMITS 内容，按以下规则归纳：
    
    过滤规则（以下类型提交忽略，不写入 tag 描述）:
    - "Merge branch" / "Merge pull request" 类合并提交
    - "fix typo" / "update README" / "格式调整" 等低价值提交
    - 纯粹的 lint/format 提交
    
    分类规则（按 conventional commits 语义分类）:
    - feat/新功能/新增 → 🚀 新功能
    - fix/修复/bugfix  → 🐛 问题修复
    - perf/优化/性能   → ⚡ 性能优化
    - refactor/重构    → 🔨 代码重构
    - chore/其他       → 🔧 其他改动
    
    生成格式:
    ```
    Release {NEW_TAG}
    
    {一句话总结本次发布的核心变更，20字以内}
    
    ## 变更内容
    
    ### 🚀 新功能
    - {commit 简要描述}
    
    ### 🐛 问题修复
    - {commit 简要描述}
    
    ### ⚡ 性能优化 / 🔨 代码重构 / 🔧 其他改动
    - {commit 简要描述}
    
    ## 关联提交
    {LATEST_TAG}..HEAD ({提交数量} commits)
    ```
    
    TAG_MESSAGE = 上述生成内容

    // ═══ Step 8: 预览并确认 ═══
    向用户展示:
    ```
    📦 即将创建 tag: {NEW_TAG}
    📝 tag 描述预览:
    ─────────────────────
    {TAG_MESSAGE}
    ─────────────────────
    确认发布？(直接回复"确认"或"yes"继续，回复"取消"中止)
    ```
    
    等待用户确认。用户回复"取消"/"no"/"不"时中止。

    // ═══ Step 9: 创建并推送 tag ═══
    执行（使用 annotated tag，携带完整描述）:
        git tag -a "{NEW_TAG}" -m "{TAG_MESSAGE}"
    
    IF tag 创建失败:
        向用户输出: "❌ 创建本地 tag 失败，请检查 git 配置后重试。"
        STOP
    
    执行推送: git push origin "{NEW_TAG}"
    
    IF push 失败（非 0 退出码）:
        // 回滚：删除已创建的本地 tag，保持仓库干净
        git tag -d "{NEW_TAG}"
        向用户输出:
          "❌ 推送 tag 到远端失败，已回滚本地 tag。
           可能原因：网络问题 / 权限不足 / 远端已存在同名 tag。
           请排查后重试。"
        STOP

    // ═══ Step 10: 输出结果 ═══
    向用户输出:
    ```
    ✅ 发布成功！
    
    🏷️  Tag: {NEW_TAG}
    📌 Commit: {CURRENT_COMMIT:0:7}
    🚀 已推送到远端，CI/CD 流水线已触发
    
    可在工蜂仓库的 Tags 页面查看本次发布详情。
    ```
```

---

## ⚠️ 注意事项

- **只在 master 分支发布**：本 Skill 会自动切换到 master 分支，禁止在其他分支打正式 tag。切换前会检查工作区是否有未提交更改。
- **防重复保护**：相同 HEAD commit 检测到已有 tag 时，直接跳过，不重复打 tag
- **annotated tag**：使用 `git tag -a` 创建带描述的标注 tag，而非轻量 tag
- **版本号规则**：当前采用 patch 递增（v1.0.65 → v1.0.66），如需 minor/major 升级请手动指定
- **CI/CD 触发**：推送 tag 后，工蜂/GitLab CI 会根据 tag 触发发布流水线（需确保 CI 配置了 tag 触发规则）
- **`--prune` 说明**：`git fetch --prune` 清理的是已删除的远端分支引用，不会清理远端已删除的 tag。如需同步删除远端 tag，需额外使用 `--prune-tags`。
- **平台兼容**：本 Skill 中的 shell 命令在 Linux/macOS 和 Windows PowerShell 下均可执行，但部分命令（如 `sort -V`、`tail`）需要根据平台使用对应的 PowerShell 等价写法（见 Step 4）。
- **版本号格式**：Step 4 会对 tag 做正则校验（`^v\d+\.\d+\.\d+$`），过滤不符合语义化版本格式的非版本 tag。

---

## 🔧 版本号手动指定

如需指定特定版本号（如 minor/major 升级），用户可以这样触发：

```
发布 v2.0.0
发布 v1.1.0
release v1.2.0
```

Skill 会优先使用用户指定的版本号，覆盖自动计算结果。
指定版本号时，需验证该版本号大于现有最新 tag，否则报错。

---

## 📌 与其他 Skill 的关系

本 Skill 是项目发布流程的基础，后续可延伸：

| Skill | 职责 |
|-------|------|
| `release`（本 Skill） | 打 tag 触发正式环境发布 |
| `release:hotfix`（规划中） | 紧急修复发布，从最新 tag 拉 hotfix 分支 |
| `release:rollback`（规划中） | 快速回滚到上一个 tag 版本 |
| `release:changelog`（规划中） | 生成完整 CHANGELOG 文档 |
