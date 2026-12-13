# 部署到 GitHub Pages

本地 git 仓库已初始化并提交完成（首次提交 `a7c2cf6`，分支 `main`）。剩下 3 步，约 5 分钟。

## 前提

- 已有 GitHub 账号（没有就到 https://github.com 免费注册）
- 本机 git 已装好，系统已启用 Git Credential Manager（推送时会弹浏览器登录，无需手动填 token）

## 第 1 步：在 GitHub 创建空仓库

1. 登录 GitHub → 右上角 **+** 号 → **New repository**
2. Repository name 填 `jump-runner`（或任意名字）
3. 选 **Public**（公开，免费；Private 也能开 Pages，但免费版 Pages 对私有仓库有部分限制，建议先 Public）
4. **不要勾选**任何初始化选项（README / .gitignore / license 都不要，因为本地已经有了）
5. 点 **Create repository**

## 第 2 步：关联远程仓库并推送

在本项目目录 `jump-runner` 打开终端（PowerShell 或 Git Bash），执行：

```bash
git remote add origin https://github.com/<你的用户名>/jump-runner.git
git push -u origin main
```

> 第一次 push 会弹出浏览器窗口让你登录 GitHub 授权，点允许即可。
> 你的 git 用户名是 `xbowen-tech`，如果你 GitHub 用户名也是它，地址就是 `https://github.com/xbowen-tech/jump-runner.git`。

## 第 3 步：开启 GitHub Pages

1. 打开该仓库页面 → 顶部 **Settings**
2. 左侧菜单 → **Pages**
3. **Build and deployment** → Source 选 **Deploy from a branch**
4. Branch 选 **main**，文件夹选 **/ (root)**，点 **Save**
5. 等 1~2 分钟，页面顶部会显示网址：
   `https://<你的用户名>.github.io/jump-runner/`

把这个网址发到手机微信/浏览器，就能在手机上玩了（还能发给朋友）。

## 以后更新游戏

改完 `index.html` 后，在项目目录执行：

```bash
git add .
git commit -m "更新说明"
git push
```

Pages 会自动重新部署，刷新网址即可看到新版。

## 常见问题

- **push 报 403 / 认证失败**：GitHub 现在要求用 Personal Access Token 代替密码。GitHub → Settings → Developer settings → Personal access tokens → 生成一个；push 时用户名填 GitHub 用户名、密码填 token。
- **网址 404**：确认 Pages 的 Branch 选的是 `main`、文件夹是 `/ (root)`，再等 1~2 分钟。
- **想换成其它仓库名**：网址会变成 `https://<用户名>.github.io/<仓库名>/`，其余步骤不变。
