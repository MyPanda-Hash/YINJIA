# 2026-12-15 WinRM 窗口探测 + 换 jar(台账 #132)
# 背景:5985 长期 502(#128/#129/#130 实测「窗口很窄,先探测再立刻跑」)
# 用法:pwsh -File _scratch\deploy-retry-20261215.ps1
$ErrorActionPreference = 'Continue'
$py  = 'C:\Users\Lenovo\AppData\Local\Programs\Python\Python310\python.exe'
$ref = '035cac908'
$log = Join-Path $PSScriptRoot 'deploy-20261215.log'
function Log([string]$m) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $m
    $line | Out-Host
    $line | Out-File -FilePath $log -Append -Encoding utf8
}

Log "开始探测 WinRM 窗口(目标 $ref)"
$ok = $false
for ($i = 1; $i -le 25; $i++) {
    $out  = & $py "deploy\winrm\deploy_src.py" --check --ref $ref 2>&1
    $text = ($out | Out-String)
    Log ("probe#{0} exit={1} {2}" -f $i, $LASTEXITCODE, $(if ($text -match '只读检查完成') { 'OK' } else { '502/失败' }))
    if ($text -match '只读检查完成') { $ok = $true; break }
    Start-Sleep -Seconds 12
}

if (-not $ok) { Log '25 次探测全部失败(WinRM 502),本轮放弃部署'; exit 2 }

Log '窗口可用 ⇒ 立刻执行换 jar(--app-only)'
$dep  = & $py "deploy\winrm\deploy_src.py" --app-only --ref $ref 2>&1
$code = $LASTEXITCODE
$dep | ForEach-Object { Log "  $_" }
Log "deploy exit=$code"
exit $code
