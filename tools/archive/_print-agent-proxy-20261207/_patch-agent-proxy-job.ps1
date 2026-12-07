# _patch-agent-proxy-job.ps1 — 第二轮:把「直连」也带进**轮询子进程作业**(2026-12-07)
#
# 第一轮只在主进程里设了 [System.Net.WebRequest]::DefaultWebProxy = 空代理,但轮询是
# `Start-Job`(**独立进程**),子进程仍按 IE 系统代理走 ⇒ 18:03:25 又出现一次 502(实证)。
# 本轮:把「是否走系统代理」作为参数传进作业,在作业脚本块最前面同样设一次。
param([string]$Path = '')
$ErrorActionPreference = 'Stop'
if (-not $Path) {
  $root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
  $Path = Join-Path $root 'deploy\print-agent\print-agent.ps1'
}

$enc = New-Object System.Text.UTF8Encoding($true)
$txt = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
$nl = if (([regex]::Matches($txt, "`r`n")).Count -ge ([regex]::Matches($txt, "(?<!`r)`n")).Count) { "`r`n" } else { "`n" }

function Assert-Unique([string]$s, [string]$name) {
  if (([regex]::Matches($txt, [regex]::Escape($s))).Count -ne 1) { throw "锚点不唯一($name)" }
}
if ($txt.Contains('[网络] 轮询作业已绕过系统代理')) { Write-Host '已打过作业补丁,跳过'; return }

# ① 作业参数表加一位 $UseSysProxy
$p0 = 'param($Cmp, $Srv, $Usr, $Pwd, $Fac, $Sta, $AgentPort, $ModeX, $PdfDirX, $PrinterX, $LogX, $HbX)'
Assert-Unique $p0 'param'
$txt = $txt.Replace($p0, 'param($Cmp, $Srv, $Usr, $Pwd, $Fac, $Sta, $AgentPort, $ModeX, $PdfDirX, $PrinterX, $LogX, $HbX, $UseSysProxy)')

# ② 作业开头(JobLog 之前)按同口径直连
$anchor = @(
  '# 作业里的日志:直接追加到代理的 agent.log(带时间戳),不再丢进没人读的作业流'
) -join $nl
Assert-Unique $anchor 'joblog-comment'
$block = @(
  '# 🔴 2026-12-07:轮询跑在 Start-Job 的**独立进程**里,主进程设的 DefaultWebProxy 带不过来 ⇒'
  '#   子进程仍按 IE 系统代理走,实测重启后 18:03:25 又报 (502) 错误的网关。这里再设一次(同口径)。'
  'if (-not $UseSysProxy) {'
  '    try {'
  '        [System.Net.WebRequest]::DefaultWebProxy = New-Object System.Net.WebProxy'
  '        Add-Content -LiteralPath $LogX -Value ((Get-Date -Format ''yyyy-MM-dd HH:mm:ss'') + '' [网络] 轮询作业已绕过系统代理:直连 MES 服务器'') -Encoding UTF8 -ErrorAction SilentlyContinue'
  '    } catch { }'
  '}'
) -join $nl
$txt = $txt.Replace($anchor, $block + $nl + $anchor)

# ③ pollArgs 末尾补一位
$p3 = '$pollArgs = @($compatForJob, $srvBase, $User, $Pass, $Factory, $Station, $Port, $Mode, $PdfDir, $Printer, $script:SayLog, $script:HbFile)'
Assert-Unique $p3 'pollArgs'
$txt = $txt.Replace($p3, '$pollArgs = @($compatForJob, $srvBase, $User, $Pass, $Factory, $Station, $Port, $Mode, $PdfDir, $Printer, $script:SayLog, $script:HbFile, [bool]$script:UseSystemProxy)')

# ④ 版本 1.2.4 → 1.2.5
$vOld = '$AgentVersion = ''1.2.4'''
Assert-Unique $vOld 'version'
$txt = $txt.Replace($vOld, '$AgentVersion = ''1.2.5''')

[System.IO.File]::WriteAllText($Path, $txt, $enc)
Write-Host "已打作业补丁: $Path"
