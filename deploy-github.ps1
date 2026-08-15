# deploy-github.ps1 — 一键部署《悟空·行者》到 GitHub Pages
# 用法：powershell -ExecutionPolicy Bypass -File deploy-github.ps1 -Token ghp_xxxx
# 需要：GitHub Personal Access Token（classic，勾选 repo 权限）
param(
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$RepoName = "wukong-game",
  [string]$Description = "悟空·行者 —— 黑风山试炼（Three.js 同人 3D 动作游戏，全部素材程序化生成）",
  [switch]$PrivateRepo
)
$ErrorActionPreference = 'Continue'
$H = @{ Authorization = "Bearer $Token"; Accept = "application/vnd.github+json"; "User-Agent" = "wukong-deploy" }

# 1) 获取用户名
$user = (Invoke-RestMethod -Uri "https://api.github.com/user" -Headers $H).login
Write-Host "[1/4] GitHub 用户: $user"

# 2) 创建仓库（已存在则复用）
$body = @{ name = $RepoName; description = $Description; visibility = $(if ($PrivateRepo) { 'private' } else { 'public' }); homepage = "https://$user.github.io/$RepoName/" } | ConvertTo-Json
try {
  $repo = Invoke-RestMethod -Method Post -Uri "https://api.github.com/user/repos" -Headers $H -Body $body
  Write-Host "[2/4] 仓库已创建: $($repo.html_url)"
} catch {
  $repo = Invoke-RestMethod -Uri "https://api.github.com/repos/$user/$RepoName" -Headers $H
  Write-Host "[2/4] 仓库已存在，直接复用: $($repo.html_url)"
}

# 3) 推送代码（推送完成后移除 URL 中的 token，避免凭据残留）
git remote remove origin 2>$null
git remote add origin "https://x-access-token:$Token@github.com/$user/$RepoName.git"
git push -u origin main
git remote set-url origin "https://github.com/$user/$RepoName.git"
Write-Host "[3/4] 代码已推送"

# 4) 开启 Pages（分支部署：main / 根目录）
try {
  Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/$user/$RepoName/pages" -Headers $H -Body (@{ source = @{ branch = "main"; path = "/" } } | ConvertTo-Json) | Out-Null
  Write-Host "[4/4] GitHub Pages 已开启"
} catch {
  if (($_.ErrorDetails.Message -match 'already|exists') -or ($_.Exception.Response.StatusCode -eq 409)) {
    Write-Host "[4/4] GitHub Pages 此前已开启"
  } else {
    Write-Host "[4/4] Pages 开启失败（可稍后到网页端 Settings→Pages→Deploy from a branch→main/(root) 手动开启）：$($_.Exception.Message)"
  }
}

Write-Host ""
Write-Host "==============================="
Write-Host " 部署完成！公开地址："
Write-Host " https://$user.github.io/$RepoName/"
Write-Host "==============================="
Write-Host "提示：Pages 首次构建约需 1 分钟；手机浏览器直接打开该地址即可玩（自动进入触屏横屏模式）。"
Write-Host "安全提示：建议现在到 github.com/settings/tokens 撤销本次使用的 token。"
