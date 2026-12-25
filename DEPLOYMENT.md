# 部署、版本与回滚

## 自动部署

仓库使用 GitHub Actions。推送到 `main` 后，工作流依次执行依赖安装、格式检查、ESLint、单元测试、生产构建、Playwright 生产产物测试，再部署 `dist` 到 GitHub Pages。主分支发布前会运行 `configure-pages` 并自动确认 Pages 已启用，避免首次部署因 Pages 尚未开启而失败。

仓库 Settings → Pages → Build and deployment 的 Source 选择 **GitHub Actions**。不要同时启用“从分支根目录发布”，避免两条部署链相互覆盖。

预期地址：<https://130-wei.github.io/christmas-tree-interactive/>

## 版本核验

每次 Vite 构建都会生成唯一 `buildId`、当前 `commit`、`builtAt`，并写入 `version.json`。相同值也编译进页面。

```text
线上页面 window.__christmas.getBuildId()
线上页面 window.__christmas.getCommit()
/christmas-tree-interactive/version.json
```

三者必须与本次 Actions 提交一致。静态 JS/CSS 使用内容哈希，更新 HTML 后不能用旧构建号冒充新版。

## 本地生产验证

```powershell
pnpm check
pnpm preview --host 127.0.0.1 --port 4173
```

另开终端执行：

```powershell
$env:CI='1'
pnpm test:e2e
Remove-Item Env:CI
```

## 安全回滚

1. 先在 GitHub Actions 的 Pages 部署记录中确认上一稳定版本。
2. 优先使用 Pages 的上一成功部署进行恢复；不要用强制推送删除历史。
3. 如需源码回滚，针对问题提交执行 `git revert <commit>`，正常运行 CI 后发布一个新修复部署。
4. 回滚后再次核对线上 `version.json`、提交号、资源和核心操作。

本地未提交改动属于用户工作，回滚时不得使用 `git reset --hard` 或覆盖这些文件。

## 异常处理

- 部署超时：先查看远端提交、Actions 和 Pages 当前部署，再决定是否重试。
- 线上白屏或旧版：停止继续发布，保留稳定部署，核对构建清单与资源路径。
- 摄像头或模型失败：礼物页面仍应允许关闭面板，并通过按钮和 Pointer Events 完成观赏。
