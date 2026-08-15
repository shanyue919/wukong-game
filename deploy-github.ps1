# deploy-github.ps1 - Deploy Wukong Game to GitHub Pages (pure ASCII, no encoding issues)
# Usage: powershell -ExecutionPolicy Bypass -File deploy-github.ps1 -Token ghp_xxxx
# Requires: GitHub Personal Access Token (classic) with 'repo' scope
param(
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$RepoName = "wukong-game",
  [string]$Description = "Wukong: Pilgrim of Blackwind Mountain - a Three.js fan action game (all assets procedurally generated)",
  [switch]$PrivateRepo
)
$ErrorActionPreference = 'Continue'
$Headers = @{
  Authorization = "Bearer $Token"
  Accept        = "application/vnd.github+json"
  "User-Agent"  = "wukong-deploy"
}

Write-Host "[1/4] Getting GitHub user..."
$user = (Invoke-RestMethod -Uri "https://api.github.com/user" -Headers $Headers).login
Write-Host "      User: $user"

Write-Host "[2/4] Creating repository '$RepoName'..."
$visibility = if ($PrivateRepo) { "private" } else { "public" }
$body = @{ name = $RepoName; description = $Description; visibility = $visibility; homepage = "https://$user.github.io/$RepoName/" } | ConvertTo-Json
try {
  $repo = Invoke-RestMethod -Method Post -Uri "https://api.github.com/user/repos" -Headers $Headers -Body $body -ContentType "application/json"
  Write-Host "      Created: $($repo.html_url)"
} catch {
  Write-Host "      Repo may already exist, reusing it. ($($_.Exception.Message))"
}

Write-Host "[3/4] Pushing code..."
git remote remove origin 2>$null
git remote add origin "https://x-access-token:$Token@github.com/$user/$RepoName.git"
$env:GIT_TERMINAL_PROMPT = "0"
try {
  git push -u origin main 2>&1 | ForEach-Object { Write-Host "      $_" }
  if ($LASTEXITCODE -ne 0) {
    Write-Host "      Normal push failed, trying force push (target repo should only contain this game)..."
    git push --force -u origin main 2>&1 | ForEach-Object { Write-Host "      $_" }
  }
} finally {
  git remote set-url origin "https://github.com/$user/$RepoName.git"
  Write-Host "      (Token removed from git remote URL)"
}

Write-Host "[4/4] Enabling GitHub Pages..."
$pageBody = @{ source = @{ branch = "main"; path = "/" } } | ConvertTo-Json -Depth 5
try {
  Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/$user/$RepoName/pages" -Headers $Headers -Body $pageBody -ContentType "application/json" | Out-Null
  Write-Host "      Pages enabled."
} catch {
  Write-Host "      Pages status: $($_.Exception.Message)"
}

Write-Host ""
Write-Host "=============================="
Write-Host " Deployed! Public URL:"
Write-Host " https://$user.github.io/$RepoName/"
Write-Host "=============================="
Write-Host "Note: the first Pages build takes about 1 minute."
Write-Host "Security: please revoke this token at github.com/settings/tokens now."
