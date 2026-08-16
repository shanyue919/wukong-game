# bench-run.ps1 — 无头基准运行（等待 bench.log 信标，自动重试）
# 用法：powershell -File bench-run.ps1 -Name desktop -Width 1280 -Height 720 -Extra "&mobile=1"
param(
  [Parameter(Mandatory = $true)][string]$Name,
  [int]$Width = 1280,
  [int]$Height = 720,
  [string]$Extra = "",
  [int]$Attempts = 5
)
$ErrorActionPreference = 'Continue'
$root = "D:\shanyue\Documents\deepseek harness\wukong-game"
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$logFile = Join-Path $root "bench.log"
$url = "http://127.0.0.1:8080/index.html?autostart=1&bench=1$Extra"

for ($a = 1; $a -le $Attempts; $a++) {
  $before = if (Test-Path $logFile) { (Get-Content $logFile).Count } else { 0 }
  $prof = Join-Path $root ".edge-bench-$Name-$a"
  $shot = Join-Path $root "test\shot-bench-$Name.png"
  # 数组形式传参：避免 PowerShell 对 URL 中 & 的拼接破坏（$args 是自动变量，不可用）
  $edgeArgs = @('--headless=new', '--disable-gpu', "--window-size=$Width,$Height",
    '--virtual-time-budget=15000', "--user-data-dir=$prof", "--screenshot=$shot", $url)
  & $edge @edgeArgs 2>&1 | Out-Null
  # 轮询 bench.log 等待信标（最长 40 秒）
  $got = $false
  for ($w = 0; $w -lt 40; $w++) {
    Start-Sleep -Milliseconds 1000
    if (Test-Path $logFile) {
      $after = (Get-Content $logFile).Count
      if ($after -gt $before) { $got = $true; break }
    }
  }
  Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue
  if ($got) {
    $lines = Get-Content $logFile
    Write-Output ("BENCH-OK " + $Name + " attempt=" + $a + " " + $lines[-1])
    exit 0
  }
  Write-Output ("BENCH-RETRY " + $Name + " attempt=" + $a + " no beacon")
}
Write-Output ("BENCH-FAIL " + $Name + " after " + $Attempts + " attempts")
exit 1
