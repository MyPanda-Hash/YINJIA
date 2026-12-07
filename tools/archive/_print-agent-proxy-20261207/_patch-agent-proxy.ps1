# _patch-agent-proxy.ps1 — 给打印代理加「直连 MES 服务器、绕过系统代理」(2026-12-07)
#
# 为什么需要:
#   本机/现场若开着 IE/系统代理(本例 `HKCU\...\Internet Settings ProxyEnable=1,
#   ProxyServer=127.0.0.1:7890`),PowerShell 5.1 的 `Invoke-WebRequest` **默认走它**。
#   代理只应该用来上网;去 MES 服务器(公网 IP)也绕一趟代理的结果是:
#     agent.log 里每小时多次 `[轮询] 取任务失败: 远程服务器返回错误: (502) 错误的网关`,
#     任务延迟、现场以为"打印机又掉了"。
#   ⇒ 代理进程只跟 MES 服务器通信,默认**直连**;确实要走代理的现场在
#     print-agent.config.json 里加 `"useSystemProxy": true` 即可恢复老行为。
#
# 为什么用脚本改而不是编辑器:print-agent.ps1 是 1694 行 **全 CRLF + 带 BOM**,
#   编辑器整篇重写会把行尾/BOM 改掉 ⇒ diff 里混进上千行噪声。这里只替换行内容,
#   插入的行按文件自身的行尾写。
param(
  [string]$Path = '',
  [string]$ToolsCopy = '',
  [switch]$Restore
)
$ErrorActionPreference = 'Stop'

if (-not $Path) {
  $root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
  $Path = Join-Path $root 'deploy\print-agent\print-agent.ps1'
  if (-not $ToolsCopy) { $ToolsCopy = Join-Path $root 'tools\printing\print-agent.ps1' }
}

function Get-Eol([string]$t) {
  $crlf = ([regex]::Matches($t, "`r`n")).Count
  $lf = ([regex]::Matches($t, "(?<!`r)`n")).Count
  if ($crlf -ge $lf) { return "`r`n" } else { return "`n" }
}

$NEW_BLOCK = @(
  '# ── 网络:直连 MES 服务器(2026-12-07)─────────────────────────────────'
  '# 🔴 现场/本机常开着 IE 系统代理(如 127.0.0.1:7890);PS 5.1 的 Invoke-WebRequest 默认走它 ⇒'
  '#   轮询 /px/print/pending 间歇性 502「错误的网关」(agent.log 实测每小时多次),任务延迟。'
  '#   代理只该用来上网,去 MES 服务器一律直连;确要经代理的现场在 print-agent.config.json 里加'
  '#   "useSystemProxy": true。'
  'if (-not $script:UseSystemProxy) {'
  '    try {'
  '        [System.Net.WebRequest]::DefaultWebProxy = New-Object System.Net.WebProxy'
  '        Say ''[网络] 已绕过系统代理:直连 MES 服务器(要改回,配置里加 useSystemProxy=true)'' ''DarkGray'''
  '    } catch { Say (''[WARN] 关闭系统代理失败(继续):'' + $_.Exception.Message) ''Yellow'' }'
  '}'
)

function Patch-One([string]$file) {
  if (-not (Test-Path $file)) { Write-Host "  跳过(不存在): $file"; return }
  $enc = New-Object System.Text.UTF8Encoding($true)
  $txt = [System.IO.File]::ReadAllText($file, [System.Text.Encoding]::UTF8)
  $nl = Get-Eol $txt

  if ($Restore) {
    # 反向:把补丁块与版本号退回去(只用于本地回滚验证)
    $block = ($NEW_BLOCK -join $nl) + $nl
    if ($txt.Contains($block)) { $txt = $txt.Replace($block, '') }
    $txt = $txt.Replace('$AgentVersion = ''1.2.4''', '$AgentVersion = ''1.2.3''')
    [System.IO.File]::WriteAllText($file, $txt, $enc)
    Write-Host "  已回滚: $file"
    return
  }

  if ($txt.Contains('[网络] 已绕过系统代理')) { Write-Host "  已打过补丁,跳过: $file"; return }

  # ① 版本 1.2.3 → 1.2.4
  $verOld = '$AgentVersion = ''1.2.3'''
  if (([regex]::Matches($txt, [regex]::Escape($verOld))).Count -ne 1) { throw "版本锚点不唯一: $file" }
  $txt = $txt.Replace($verOld, '$AgentVersion = ''1.2.4''')

  # ② 在「PDF 输出目录」注释前插入补丁块(此时 $script:UseSystemProxy 已在配置段赋值)
  $anchor = '# PDF 输出目录:默认放在脚本同级的 print-out\(不污染仓库根)'
  if (([regex]::Matches($txt, [regex]::Escape($anchor))).Count -ne 1) { throw "插入锚点不唯一: $file" }
  $txt = $txt.Replace($anchor, (($NEW_BLOCK -join $nl) + $nl + $anchor))

  # ③ 配置段:读 useSystemProxy(默认 false)
  $cfgAnchor = '        if (-not $PSBoundParameters.ContainsKey(''Station'') -and $cfgObj.station) { $Station = [string]$cfgObj.station }'
  if (([regex]::Matches($txt, [regex]::Escape($cfgAnchor))).Count -ne 1) { throw "配置锚点不唯一: $file" }
  $cfgAdd = @(
    '        if ($cfgObj.PSObject.Properties.Name -contains ''useSystemProxy'') { $script:UseSystemProxy = [bool]$cfgObj.useSystemProxy }'
  ) -join $nl
  $txt = $txt.Replace($cfgAnchor, ($cfgAnchor + $nl + $cfgAdd))

  # ④ $script:UseSystemProxy 初始化(放在版本行后,保证未配置时也是 false)
  $initAnchor = '$AgentVersion = ''1.2.4'''
  $txt = $txt.Replace($initAnchor, ($initAnchor + $nl + '$script:UseSystemProxy = $false   # 默认直连;配置 true 才走系统代理(2026-12-07)'))

  [System.IO.File]::WriteAllText($file, $txt, $enc)
  Write-Host "  已打补丁: $file"
}

Patch-One $Path
if ($ToolsCopy) { Patch-One $ToolsCopy }
