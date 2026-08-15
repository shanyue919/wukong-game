# 部署到 GitHub Pages

## 方式一：一键脚本（推荐）

```powershell
cd <项目目录>
powershell -ExecutionPolicy Bypass -File deploy-github.ps1 -Token ghp_你的Token
```

脚本会自动：创建公开仓库 `wukong-game` → 推送代码 → 开启 Pages（main 分支根目录）→ 输出访问地址 `https://<用户名>.github.io/wukong-game/`。

## 方式二：手动部署（4 步）

1. **创建仓库**：github.com → New repository → 名称 `wukong-game` → Public → 不勾选 README/gitignore
2. **推送代码**：
   ```bash
   git remote add origin https://github.com/<用户名>/wukong-game.git
   git push -u origin main
   ```
3. **开启 Pages**：仓库 → Settings → Pages → Source 选 **Deploy from a branch** → Branch 选 **main / (root)** → Save
4. **访问**（约 1 分钟后生效）：`https://<用户名>.github.io/wukong-game/`

## 手机游玩确认

- 用手机浏览器直接打开上面的 HTTPS 地址，游戏会自动进入**触屏模式**（竖屏时提示旋转横屏）
- 建议横屏游玩；安卓点击"开始"后会自动尝试全屏并锁定横屏
- GitHub Pages 强制 HTTPS，指针锁定/音效/WebGL 均可用

## Token 安全

- 只需要 classic token 的 **repo** 权限
- 脚本推送完成后会自动把 token 从 git remote URL 中移除
- 部署完成后建议到 github.com/settings/tokens 撤销该 token
