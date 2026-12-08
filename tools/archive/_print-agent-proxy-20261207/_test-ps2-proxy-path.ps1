# _test-ps2-proxy-path.ps1 — 证明「PS2 兼容层走的也是 DefaultWebProxy,直连能生效」(2026-12-07)
#
# 用户要求:「要保证在客户的 ps2.0 上能用」。
# PS2 上代理进程的 HTTP 全部走 compat-ps2.ps1 的 `Invoke-WebRequestCompat`
# (它用 `[System.Net.HttpWebRequest]::Create()`,**没有**显式设 .Proxy ⇒ 走 WebRequest.DefaultWebProxy)。
# 本脚本用这个兼容函数做 A/B,确定性地证明两件事:
#   A) 把 DefaultWebProxy 指到一个死地址 ⇒ 请求必失败(说明它真被用上了);
#   B) 把 DefaultWebProxy 换成空 WebProxy(补丁做法)⇒ 同一请求成功(说明直连生效)。
# ⚠ 本机是 Windows 11 + PS 5.1 / .NET 4.x,无法真跑 PS 2.0;这里验的是
#   「compat 函数 + WebProxy/DefaultWebProxy 语义」这一层(该语义 .NET 2.0 起一致)。
$ErrorActionPreference = 'Continue'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$compat = Join-Path $root 'deploy\print-agent\compat-ps2.ps1'
$url = 'http://36.140.66.163:8090/'

if (-not (Test-Path $compat)) { Write-Host "[FAIL] 缺 compat-ps2.ps1"; exit 1 }
. $compat -Force   # -Force:本机是 PS5,不 -Force 会直接 return(它只给 PS2 用);-Force 不覆盖系统 cmdlet

function Try-Get([string]$tag) {
  try {
    $r = Invoke-WebRequestCompat -Uri $url -TimeoutSec 8 -UseBasicParsing
    return @{ ok = $true; status = [int]$r.StatusCode; err = '' }
  } catch {
    return @{ ok = $false; status = 0; err = $_.Exception.Message }
  }
}

Write-Host '==== A) DefaultWebProxy = 死地址(127.0.0.1:9)→ 应当失败 ===='
[System.Net.WebRequest]::DefaultWebProxy = New-Object System.Net.WebProxy('http://127.0.0.1:9')
$a = Try-Get 'dead'
Write-Host ("  ok={0} status={1} err={2}" -f $a.ok, $a.status, $a.err)

Write-Host ''
Write-Host '==== B) DefaultWebProxy = 空 WebProxy(补丁做法)→ 应当成功 ===='
[System.Net.WebRequest]::DefaultWebProxy = New-Object System.Net.WebProxy
$u = [Uri]$url
Write-Host ("  IsBypassed = {0}(true = 直连)" -f [System.Net.WebRequest]::DefaultWebProxy.IsBypassed($u))
$b = Try-Get 'direct'
Write-Host ("  ok={0} status={1} err={2}" -f $b.ok, $b.status, $b.err)

Write-Host ''
if ((-not $a.ok) -and $b.ok -and $b.status -eq 200) {
  Write-Host '[PASS] A 失败、B 成功 ⇒ compat(PS2 路径)确实听 DefaultWebProxy,补丁在 PS2 上同样有效'
  exit 0
}
Write-Host '[FAIL] A/B 结果与预期不符,请排查'
exit 1
