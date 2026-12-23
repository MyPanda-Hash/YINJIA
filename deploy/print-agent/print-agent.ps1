<#
.SYNOPSIS
  YINJIA-MES 本地打印代理(2026-10-30)

.DESCRIPTION
  在「打印电脑」上常驻运行的小程序:本系统网页(「自动打印」页)会把待打印任务发给它,
  它用**系统打印机静默出纸** —— 全程不需要人点任何按钮。

  为什么需要它(不能纯靠浏览器):
    浏览器标准的 window.print() **一定**会弹出打印对话框,没有任何浏览器参数能关掉它。
    要做到「手机点了,那台电脑直接出纸」,只能由本机程序调系统打印。

  它做什么:
    · 监听 http://127.0.0.1:18777(只绑本机回环,局域网内其它机器访问不到);
    · GET  /health  → {ok:true, version, printer}   网页据此判断「代理已连接」;
    · POST /print   → 收 {二维码内容, 标题, 工单号, 工单行号, 产品名称, 规格型号, printer}
                      → 打印一张工单标签 → 返回 {ok:true, mode, printer};
    · POST /test    → 打印一张测试标签(配置时验证打印机通不通)。

  标签形态(**纯文本标签**,2026-10-30 定稿):
    工单号 / 工单行号 / 产品 / 规格 / 扫码内容。
    为什么不出二维码图:出图要么依赖第三方库,要么靠 Edge 无头截图;
    无头截图在本机实测会**卡死**(msedge --headless=new --screenshot 有不小概率不退出也不写文件,
    把 HTTP 响应挂死) —— 现场"点了打印没反应"最难查。
    ⇒ 代理只打文本标签;**真正的二维码由手机端打印通道生成**(网页用 qrcode 库,见 print-formats.js),
      分工清楚、两边都不依赖对方。

.PARAMETER Install
  设为开机自启(写入 HKCU\...\Run)。撤销用 -Uninstall。

.PARAMETER Port
  监听端口,默认 18777。改端口要同步改前端 src/business/printStation.js 的 AGENT_URL。

.PARAMETER Printer
  目标打印机名;空 = 系统默认打印机。网页里配的打印机名会随任务一起发来,优先用它。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\printing\print-agent.ps1
  powershell -ExecutionPolicy Bypass -File tools\printing\print-agent.ps1 -Install
  powershell -ExecutionPolicy Bypass -File tools\printing\print-agent.ps1 -Uninstall
  powershell -ExecutionPolicy Bypass -File tools\printing\print-agent.ps1 -Printer "Kyocera ECOSYS M8124cidn"
#>
[CmdletBinding()]
param(
    [switch]$Install,
    [switch]$Uninstall,
    [int]$Port = 18777,
    [string]$Printer = '',
    # 出纸方式(2026-11-01 加):
    #   Printer = 调系统打印机真出纸(默认,现场有打印机时用这个);
    #   Pdf     = **不碰打印机**,把同样版式的标签输出成一个 PDF 文件(暂时没打印机时用)。
    # 两个模式打印**同一套版式**(同一个 Send-LabelToPrinter),所以有打印机后
    # 只要把 -Mode 换回 Printer 重启代理,版式不用重调。
    [ValidateSet('Auto', 'Printer', 'Pdf')]
    [string]$Mode = 'Auto',
    # PDF 输出目录(仅 -Mode Pdf 用);空 = 脚本同级 print-out\
    [string]$PdfDir = '',
    # 🔴 2026-11-03 「代理自己去服务器取任务」(解决公网页面连不上本机代理)
    #   背景:页面开在公网 HTTP 地址上时,浏览器**禁止**它访问 127.0.0.1(非安全上下文),
    #   连 CORS 预检都不发 ⇒ 页面永远「代理未连接」。与其跟浏览器较劲,不如让代理主动拉:
    #   代理自己登录服务器、轮询 /pending、打印、回 /ack —— 全程不需要浏览器。
    [string]$Server = '',
    [string]$User = 'admin',
    [string]$Pass = '',
    [string]$Factory = 'YJ',
    [string]$Station = '打印电脑'
)

$ErrorActionPreference = 'Stop'

# ── Win7 / 老 PowerShell 兼容(2026-11-10,现场 Win7 报 0x1F 后加)────────────────
# 现场症状(Win7 + PS 5.1,安装窗口里):
#   Write-Host : The Win32 internal error "A device attached to the system is not functioning" 0x1F
#                occurred when writing console output buffer at current cursor position.
# 触发条件 = chcp 65001 + 某些 Win7 控制台/远程会话下控制台输出缓冲区不可写;Write-Host 一抛,
# $ErrorActionPreference='Stop' 就把安装打断。下面统一走 Say:
#   先试带颜色 Write-Host → 失败退 [Console]::Out → 再失败只写日志,**绝不因输出中断安装**。
$script:SayLog = if ($PSScriptRoot) { Join-Path $PSScriptRoot 'agent.log' } else { Join-Path (Get-Location).Path 'agent.log' }
function Say {
    param([string]$Text = '', [string]$Color = '')
    try {
        if ($Color) { Write-Host $Text -ForegroundColor $Color } else { Write-Host $Text }
    } catch {
        try { [Console]::Out.WriteLine($Text) } catch { }
    }
    try { Add-Content -LiteralPath $script:SayLog -Value $Text -Encoding UTF8 -ErrorAction SilentlyContinue } catch { }
}
# Win7 默认没有 TLS1.2(.NET 4.5+ 才认识);HTTPS 服务器必须显式打开,失败不致命(HTTP 现场仍可用)
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch { }
# PS2(Win7 自带):没有 ConvertFrom-Json / ConvertTo-Json / Invoke-WebRequest(都是 3.0+ 才有)。
# 用户口径「要兼容,能够一键完成,不要多余操作」⇒ 加载同目录兼容层,不让客户去装 WMF。
$script:HereDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Definition }
if ($PSVersionTable.PSVersion.Major -lt 3) {
    $compatFile = Join-Path $script:HereDir 'compat-ps2.ps1'
    if (-not (Test-Path $compatFile)) { Say "[FAIL] 同目录缺少 compat-ps2.ps1,请把整个文件夹一起拷贝: $compatFile" 'Red'; exit 1 }
    . $compatFile
}

$AgentVersion = '1.2.9'
$script:UseSystemProxy = $false   # 默认直连;配置 true 才走系统代理(2026-12-07)
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunName = 'YinjiaMesPrintAgent'
$ScriptPath = if ($PSCommandPath) { $PSCommandPath } else { $MyInvocation.MyCommand.Path }

# ── 配置:优先读同目录 print-agent.config.json(2026-11-10)──────────────────
# 现场打印机名是 "EPSON LQ-635KII ESC/P2 (副本 1)"(带空格/括号),站点是 "仓库" ——
# 用 Start-Process -ArgumentList @(...) 传参会按空格拆开(实测只剩 "EPSON"),所以自启与安装
# 都只传 -File,其余参数从这里的 JSON 读;命令行显式给了的仍然优先。
$script:CfgPath = Join-Path (Split-Path -Parent $ScriptPath) 'print-agent.config.json'
if (Test-Path $script:CfgPath) {
    try {
        $rawCfg = [System.IO.File]::ReadAllText($script:CfgPath, [System.Text.Encoding]::UTF8)
        $cfgObj = ConvertFrom-Json $rawCfg
        if (-not $PSBoundParameters.ContainsKey('Port') -and $cfgObj.port) { $Port = [int]$cfgObj.port }
        if (-not $PSBoundParameters.ContainsKey('Printer') -and $cfgObj.printer) { $Printer = [string]$cfgObj.printer }
        if (-not $PSBoundParameters.ContainsKey('Mode') -and $cfgObj.mode) { $Mode = [string]$cfgObj.mode }
        if (-not $PSBoundParameters.ContainsKey('Server') -and $cfgObj.server) { $Server = [string]$cfgObj.server }
        if (-not $PSBoundParameters.ContainsKey('User') -and $cfgObj.user) { $User = [string]$cfgObj.user }
        if (-not $PSBoundParameters.ContainsKey('Pass') -and $cfgObj.pass) { $Pass = [string]$cfgObj.pass }
        if (-not $PSBoundParameters.ContainsKey('Factory') -and $cfgObj.factory) { $Factory = [string]$cfgObj.factory }
        if (-not $PSBoundParameters.ContainsKey('Station') -and $cfgObj.station) { $Station = [string]$cfgObj.station }
        if ($cfgObj.PSObject.Properties.Name -contains 'useSystemProxy') { $script:UseSystemProxy = [bool]$cfgObj.useSystemProxy }
        Say ("[配置] 已读取 " + $script:CfgPath) 'DarkGray'
    } catch {
        Say ("[WARN] 配置文件读取失败(继续用命令行参数):" + $_.Exception.Message) 'Yellow'
    }
}

# ── 网络:直连 MES 服务器(2026-12-07)─────────────────────────────────
# 🔴 现场/本机常开着 IE 系统代理(如 127.0.0.1:7890);PS 5.1 的 Invoke-WebRequest 默认走它 ⇒
#   轮询 /px/print/pending 间歇性 502「错误的网关」(agent.log 实测每小时多次),任务延迟。
#   代理只该用来上网,去 MES 服务器一律直连;确要经代理的现场在 print-agent.config.json 里加
#   "useSystemProxy": true。
if (-not $script:UseSystemProxy) {
    try {
        [System.Net.WebRequest]::DefaultWebProxy = New-Object System.Net.WebProxy
        Say '[网络] 已绕过系统代理:直连 MES 服务器(要改回,配置里加 useSystemProxy=true)' 'DarkGray'
    } catch { Say ('[WARN] 关闭系统代理失败(继续):' + $_.Exception.Message) 'Yellow' }
}
# PDF 输出目录:默认放在脚本同级的 print-out\(不污染仓库根)
if (-not $PdfDir) { $PdfDir = Join-Path (Split-Path -Parent $ScriptPath) 'print-out' }

# ── 自启注册 / 注销 ────────────────────────────────────────────────
if ($Uninstall) {
    if (Test-Path $RunKey) {
        Remove-ItemProperty -Path $RunKey -Name $RunName -ErrorAction SilentlyContinue
        Say "[OK] 已取消开机自启: $RunName"
    }
    Say '代理进程如仍在运行,请在任务管理器里结束对应 powershell 进程(或重启电脑)。'
    return
}

if ($Install) {
    $cmd = "powershell.exe -ExecutionPolicy Bypass -WindowStyle Hidden -File ""$ScriptPath"" -Port $Port -Mode $Mode"
    # ⚠ 只在**不存在**时创建:对已存在的注册表键用 `New-Item -Force` 会抛
    #   「The data area passed to a system call is too small」(2026-11-01 实测踩到,
    #   直接导致 -Install 整个失败、代理也没起来)。Run 键几乎必然存在,所以这里基本不建。
    if (-not (Test-Path $RunKey)) { New-Item -Path $RunKey -Force | Out-Null }
    Set-ItemProperty -Path $RunKey -Name $RunName -Value $cmd
    Say "[OK] 已设为开机自启: $RunName"
    Say "     $cmd"
    Say '     下次开机会自动在后台运行;现在先手动跑一次即可生效。'
    Say ''
}

# ── 打印机 ────────────────────────────────────────────────────────

function Get-InstalledPrinterNames {
    # Win7 用 .NET(PS2/.NET2 就有);不依赖 Get-Printer(Win8+)/CIM 服务
    $names = @()
    try {
        Add-Type -AssemblyName System.Drawing -ErrorAction Stop
        $names = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters)
    } catch { }
    return $names
}
function Get-SystemPrinterName {
    # 系统默认打印机:Win32_Printer 走 WMI(Win7 一定有),失败再看 .NET 第一台
    try {
        $p = Get-WmiObject -Class Win32_Printer -ErrorAction Stop |
             Where-Object { $_.Default -eq $true } | Select-Object -First 1
        if ($p) { return $p.Name }
    } catch { }
    $all = Get-InstalledPrinterNames
    if ($all.Count -gt 0) { return $all[0] }
    return ''
}

<#
 * 虚拟打印机名单:这些"打印机"其实不落纸(存文件/发传真),
 * Auto 模式**绝不能**把它们当成"有打印机"—— 否则用户以为在出纸,实际弹了个保存对话框,
 * 或者干脆静默存成文件、产线上什么都没有。
#>
$VirtualPrinterNames = @(
    'Microsoft Print to PDF',
    'Microsoft XPS Document Writer',
    'OneNote',
    'OneNote (Desktop)',
    'Fax',
    'Send To OneNote'
)

function Test-VirtualPrinter {
    param([string]$Name)
    if (-not $Name) { return $true }
    # 名字里带 PDF/XPS/OneNote/Fax/WPS 的一律视为虚拟(2026-11-10:WPS 的「导出为WPS PDF」被当成真机选过)
    if ($Name -match 'PDF|XPS|OneNote|Fax|WPS') { return $true }
    foreach ($v in $VirtualPrinterNames) {
        if ($Name -eq $v -or $Name -like "$v*") { return $true }
    }
    return $false
}

<#
 * 找一台**能真出纸**的打印机(2026-11-01 Auto 模式用)。
 *
 * 优先系统默认(但必须是真机),否则按名字取第一台在线的真机。
 * 返回值空 = 这台电脑没有可用打印机 ⇒ Auto 直接走 PDF 兜底。
#>
function Get-RealPrinterName {
    param([string]$Prefer)
    if ($Prefer -and -not (Test-VirtualPrinter $Prefer)) { return $Prefer }
    $def = Get-SystemPrinterName
    if ($def -and -not (Test-VirtualPrinter $def)) { return $def }
    foreach ($n in (Get-InstalledPrinterNames)) {
        if (-not (Test-VirtualPrinter $n)) { return $n }
    }
    return ''
}

# ── 打印机名核对(2026-11-10)────────────────────────────────────────────
# 现场配置里是 "EPSON LQ-635KII ESC/P2 (副本 1)",系统里这台"副本"已被删 ⇒ 打印报
# 「已删除指定的打印机。」。这里按「去掉 (副本 N)、空格、大小写」比对系统清单,
# 对不上就返回空,让调用方换一台可用真机(并记日志),而不是死在一个陈旧名字上。
function Get-PrinterNameKey {
    param([string]$Name)
    if (-not $Name) { return '' }
    $k = $Name -replace '\s*\(\s*副本\s*\d+\s*\)\s*', ' '
    $k = $k -replace '\s+', ' '
    return $k.Trim().ToUpper()
}

function Resolve-PrinterName {
    param([string]$Name)
    $all = @(Get-InstalledPrinterNames)
    if ($all.Count -eq 0) { return '' }
    if ($Name -and ($all -contains $Name)) { return $Name }
    if (-not $Name) { return '' }
    $k = Get-PrinterNameKey $Name
    if (-not $k) { return '' }
    foreach ($p in $all) { if ((Get-PrinterNameKey $p) -eq $k) { return $p } }
    foreach ($p in $all) {
        $pk = Get-PrinterNameKey $p
        if ($pk -and ($pk.Contains($k) -or $k.Contains($pk))) { return $p }
    }
    return ''
}

# PDF 兜底用的虚拟打印机:Win7 没有 Microsoft Print to PDF,常见是 WPS/福昕/Adobe
function Get-PdfPrinterName {
    $all = @(Get-InstalledPrinterNames)
    $prefer = @(
        'Microsoft Print to PDF',
        '导出为WPS PDF', 'WPS PDF', 'WPS Office PDF',
        'Foxit Reader PDF Printer', 'Foxit PDF Printer', 'Foxit PhantomPDF Printer',
        'Adobe PDF', 'CutePDF Writer', 'Bullzip PDF Printer'
    )
    foreach ($k in $prefer) {
        foreach ($p in $all) { if ($p -eq $k) { return $p } }
    }
    foreach ($p in $all) { if ($p -match 'PDF') { return $p } }
    return ''
}

<#
  把一张工单标签送到打印机(**不弹任何对话框**)。

  用 System.Drawing.Printing —— .NET 自带能力,不需要装任何东西。
  真实打印机 / XPS / PDF 虚拟打印机都一样对待:PrintController 设成 StandardPrintController,
  这样连"正在打印…"进度框都不会冒出来,才是真正的静默。
#>
<#
  Get-CellLines — 按宽度把文本贪心折成最多 N 行(2026-11-06)

  为什么自己折:GDI+ 的自动换行只在**空格**处断,而"规格"里全是中英混排、
  没有空格的串(如 38.5*38.5*26（超长规格文字测试）),它压根不断 ⇒ 整段被矩形裁掉,
  纸面上就是"字被挡住"。这里按字符测宽、逐字累加,保证每行都放得下。
#>
function Get-CellLines {
    param($Graphics, [string]$Text, $Font, [double]$MaxWidth, [int]$MaxLines = 2)
    if (-not $Text) { return @('') }
    $lines = New-Object System.Collections.ArrayList
    $cur = ''
    $i = 0
    $chars = $Text.ToCharArray()
    while ($i -lt $chars.Length) {
        $probe = $cur + $chars[$i]
        $tooWide = ($cur.Length -gt 0) -and ($Graphics.MeasureString($probe, $Font).Width -gt $MaxWidth)
        if ($tooWide) {
            [void]$lines.Add($cur)
            $cur = ''
            if ($lines.Count -ge ($MaxLines - 1)) {
                # 已经是最后一行:剩下的全塞进去(真放不下时由绘制矩形裁掉,不会挤到隔壁格子)
                $cur = -join $chars[$i..($chars.Length - 1)]
                break
            }
            continue
        }
        $cur = $probe
        $i++
    }
    if ($cur.Length -gt 0) { [void]$lines.Add($cur) }
    # 折成 2 行时尽量"对半分":贪心会把第一行塞满、第二行只剩个"）"这种尾巴,纸面很难看。
    # 这里再按字符数对半试一次,两半都放得下就用它(中文基本对得齐,纯 ASCII 也只会更均衡)。
    if ($lines.Count -eq 2 -and $Text.Length -ge 4) {
        $half = [int][Math]::Ceiling($Text.Length / 2)
        # ① 优先在**空格**处断(别把 "12.7*2.82" 这种数字拆成两半):挑离中间最近、且两半都放得下的空格
        $best = -1
        for ($k = 0; $k -lt $Text.Length; $k++) {
            if ($Text[$k] -ne ' ') { continue }
            $a = $Text.Substring(0, $k)
            $bTxt = $Text.Substring($k + 1)
            if (-not $bTxt) { continue }
            if ($Graphics.MeasureString($a, $Font).Width -le $MaxWidth -and
                $Graphics.MeasureString($bTxt, $Font).Width -le $MaxWidth) {
                if ($best -lt 0 -or [Math]::Abs($k - $half) -lt [Math]::Abs($best - $half)) { $best = $k }
            }
        }
        if ($best -ge 0) {
            return @($Text.Substring(0, $best), $Text.Substring($best + 1))
        }
        # ② 没有空格(纯中文/规格串):按字数对半
        $a = $Text.Substring(0, $half)
        $bTxt = $Text.Substring($half)
        if ($Graphics.MeasureString($a, $Font).Width -le $MaxWidth -and $Graphics.MeasureString($bTxt, $Font).Width -le $MaxWidth) {
            return @($a, $bTxt)
        }
    }
    return $lines
}
function Send-LabelToPrinter {
    param(
        [string]$Title,
        [string]$WoNo,
        [int]$WoLine,
        [string]$ProductName,
        [string]$Spec,
        [string]$QrText,
        [string]$PrinterName,
        # 非空 = 不走打印机,改用 "Microsoft Print to PDF" 静默落成这个 PDF 文件(2026-11-01)
        [string]$PdfPath = '',
        # 二维码图的 dataURL(2026-11-01):前端用 qrcode 库生成好传上来,这里直接贴进标签。
        # 空 = 不贴码(退回纯文字版,不让整张标签因为缺图而失败)。
        [string]$QrImage = '',
        # 纸面「领料单」用的抬头与明细(2026-11-02):明细行 = 物料编码/材料名称/规格/单位/请领数量/实发数量/备注
        [string]$OutNo = '',
        [string]$Dept = '',
        [string]$PrintDate = '',
        [array]$Rows = @(),
        # 纸张(2026-11-05,按每台电脑在「自动打印」页配置):A5=中一刀 210×148.5 横(默认) / A4=297×210 横。
        # ⚠ 只换纸不缩放:绘制坐标永远是 210×148mm,内容大小与版面一个像素都不变。
        [string]$Paper = 'A5'
    )
    Add-Type -AssemblyName System.Drawing -ErrorAction Stop

    # 把 dataURL 解成 Image 对象(只解一次,PrintPage 回调里复用)
    $qrImg = $null
    if ($QrImage) {
        try {
            $b64 = $QrImage
            $comma = $b64.IndexOf(',')
            if ($comma -ge 0) { $b64 = $b64.Substring($comma + 1) }
            $bytes = [Convert]::FromBase64String($b64)
            $ms = New-Object System.IO.MemoryStream(,$bytes)
            $qrImg = [System.Drawing.Image]::FromStream($ms)
        } catch {
            Say "[WARN] 二维码图解码失败,本轮只打文字: $($_.Exception.Message)" 'Yellow'
            $qrImg = $null
        }
    }

    # ⚠ 先算成变量:PowerShell 的 "…$(if (…) {"…"} else {…})…" 嵌套双引号极易被咬掉,
    #   实测报「字符串缺少终止符」。一律先赋值再插值。
    $lineText = ''
    if ($WoLine -gt 0) { $lineText = '#' + $WoLine }

    $doc = New-Object System.Drawing.Printing.PrintDocument

        # ── PDF 模式(2026-11-01):不碰真打印机 ─────────────────────────────
    # 借 Windows 自带的「Microsoft Print to PDF」虚拟打印机 + PrintToFile 把同一版式
    # **静默**落成 PDF —— 不会弹"另存为"对话框(那是普通用户点打印才有的行为)。
    # 关键三件:PrinterName 指向虚拟打印机、PrintToFile=$true、PrintFileName 给死路径。
    if ($PdfPath) {
        $pdfPrinter = Get-PdfPrinterName
        if (-not $pdfPrinter) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("这台电脑没有可用的 PDF 虚拟打印机(Win7 没有系统自带的 Microsoft Print to PDF)。" +
                   "请装 WPS/福昕阅读器后重试,或在「打印机」里启用一个 PDF 打印机。当前已装:" + ($allPd -join ' / '))
        }
        if ($pdfPrinter -ne 'Microsoft Print to PDF') { Say "[PDF ] 用「$pdfPrinter」落 PDF" 'DarkGray' }
        $doc.PrinterSettings.PrinterName = $pdfPrinter
        if (-not $doc.PrinterSettings.IsValid) {
            throw "找不到虚拟打印机「$pdfPrinter」:请在 Windows「打印机和传真」里启用它"
        }
        $doc.PrinterSettings.PrintToFile = $true
        $doc.PrinterSettings.PrintFileName = $PdfPath
    } else {
        # 配置的名字可能已失效(如 "…(副本 1)" 被删)⇒ 先核对,再准备候选列表逐台重试
        $script:PrintCandidates = @()
        if ($PrinterName) { $script:PrintCandidates += $PrinterName }
        $resolved = Resolve-PrinterName $PrinterName
        if ($resolved) { $script:PrintCandidates += $resolved }
        $realFallback = Get-RealPrinterName -Prefer ''
        if ($realFallback) { $script:PrintCandidates += $realFallback }
        # 再兜所有真机:配置那台可能只是驱动残留(名字在、端口/驱动已删)
        foreach ($n in (Get-InstalledPrinterNames)) {
            if (-not (Test-VirtualPrinter $n)) { $script:PrintCandidates += $n }
        }
        $script:PrintCandidates = @($script:PrintCandidates | Where-Object { $_ } | Select-Object -Unique)
        $picked = ''
        foreach ($c in $script:PrintCandidates) {
            $doc.PrinterSettings.PrinterName = $c
            if ($doc.PrinterSettings.IsValid) { $picked = $c; break }
        }
        if (-not $picked) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("打印机不可用:[$PrinterName]。这台电脑上可用的打印机:" + ($allPd -join ' / ') +
                   " (在「自动打印」页把打印机留空即用系统默认)")
        }
        if ($picked -ne $PrinterName) { Say ("[打印机] 配置的「{0}」不在系统里,改用「{1}」" -f $PrinterName, $picked) 'Yellow' }
    }
    $doc.DocumentName = "YINJIA-MES $Title $WoNo"
    # StandardPrintController = 不显示进度对话框 ⇒ 真静默
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
# 🔴 2026-11-02 用户口径:「打印的大小是中一刀,A4纸的一半,横打」。
    #   中一刀 = 210mm × 148.5mm。本来想用自定义 PaperSize(827×585) 直接设,但实测
    #   **Microsoft Print to PDF 会把自定义纸型丢掉、仍输出 A4**(读回 PaperSize 是对的,
    #   PDF 的 /MediaBox 却是 595x842pt)⇒ 换成等价的标准纸:
    #   **A5(148×210) 横放 = 210×148mm**,正好是中一刀。标准纸型所有驱动都认。
    #
    # 🔴 2026-11-05 用户口径:「能不能设定打印的纸张大小(如 A4 或 A5),但是表格实际占用大小不变」。
    #   ⇒ 纸张由「自动打印」页**按每台电脑**配置,服务端随任务下发 `纸张`(A5 / A4):
    #     · A5(默认)= 中一刀 210×148.5mm 横打,与以前一字不差;
    #     · A4      = A4 横 297×210mm —— **只换纸、不缩放**:下面的绘制坐标仍是 210×148mm,
    #                 内容从纸张左上角起画(表格/字号一个都不变),多出来的部分是空白。
    #   注意:这里只能选**标准纸型**;自定义纸型会被 PDF 驱动丢掉(上面那条踩坑)。
    $script:W100 = 827   # 横向 210mm ≈ 8.27in(1/100 英寸)
    $script:H100 = 583   # 纵向 148mm ≈ 5.83in(A5 短边)
    # ── DOT-PAPER-20261110 ─────────────────────────────────────────────
    # 针式打印机(ESC/P2 连续纸)不能按 A5 横版设:驱动会再旋转一次,结果"横竖反了 + 右侧被裁"。
    # 这里:针式机 → 自定义纸 241×140mm(中一刀)、**不旋转**;其它机(激光/PDF)→ 原来的 A5/A4 横版。
    $isDot = $false
    $pn = ''
    try { $pn = [string]$doc.PrinterSettings.PrinterName } catch { }
    if ($pn -match 'LQ-|ESC\s*/\s*P2|FX-|针式|Dot\s*Matrix') { $isDot = $true }
    $paperOpt = ([string]$Paper).Trim().ToUpper()
    if ($paperOpt -eq 'LQ' -or $paperOpt -eq 'DOT') { $isDot = $true }
    $paperKind = if ($paperOpt -eq 'A4') { 'A4' } else { 'A5' }
    try {
        if ($isDot) {
            # 241mm × 140mm = 949 × 551(1/100 英寸);Landscape=false:纸本身就是"宽>高",不再转
            $dotPaper = New-Object System.Drawing.Printing.PaperSize('中一刀 241x140', 949, 551)
            $doc.DefaultPageSettings.PaperSize = $dotPaper
            $doc.DefaultPageSettings.Landscape = $false
            $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
            Say '[版面] 针式打印机 → 自定义纸 241×140mm(中一刀),不旋转' 'DarkGray'
            $script:IsDotPaper = $true
        } else {
            $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.Kind -eq $paperKind } | Select-Object -First 1
            if (-not $ps) { $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.PaperName -match $paperKind } | Select-Object -First 1 }
            if ($ps) {
                $doc.DefaultPageSettings.PaperSize = $ps
                $doc.DefaultPageSettings.Landscape = $true    # 横打:A5→210×148 / A4→297×210
                $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
                Say ("[版面] 纸张 = {0} 横打(内容仍 210×148mm)" -f $paperKind) 'DarkGray'
            } else {
                Say ("[WARN] 打印机没有 {0} 纸型,按默认纸输出" -f $paperKind) 'Yellow'
            }
        }
    } catch {
        Say ("[WARN] 设置纸张失败,按默认纸输出: {0}" -f $_.Exception.Message) 'Yellow'
    }

    # 版式数据交给回调(script 作用域,PrintPage 里能读到)
    $script:pTitle = $Title
    $script:pWoNo  = $WoNo
    $script:pLine  = $lineText
    $script:pProd  = $ProductName
    $script:pSpec  = $Spec
    $script:pQrTxt = $QrText
    $script:labelQr = $qrImg
    $script:pOutNo = $OutNo
    $script:pDept  = $Dept
    $script:pDate  = $PrintDate
    $script:pRows  = @($Rows)

    # 🔴 2026-11-05 分页:用户问「打印行数会有限制吗?如果大于 9 行,还能打印吗」。
    #   改前是 `if ($rowCount -gt 12) { $rowCount = 12 }` —— 一页最多 12 行,**第 13 行起
    #   直接被丢掉**,现场看到的是一张"少料"的领料单,比打不出来更危险。
    #   现在:一页放 PER_PAGE 行,超出自动续页(每页都重复抬头/表格线/签名),没有上限。
    $script:pPage = 0
    $script:pPerPage = 10      # 一页 10 行时行高 ≈ 30px,仍然好读;再多就续页
    $script:pTotalPages = [Math]::Max(1, [int][Math]::Ceiling((@($script:pRows).Count) / $script:pPerPage))

    $doc.add_PrintPage({
        param($sender, $e)
        try {
        $g = $e.Graphics
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
        $pageW = 827   # 210mm(版式坐标,不随纸张变)
        $pageH = 583   # 148mm
        # 纸比版式小时等比缩小并居中:以前固定坐标直接画,针式连续纸(140mm 高)会把下半截裁掉
        try {
            $mb = $e.MarginBounds
            if ($mb -and $mb.Width -gt 50 -and $mb.Height -gt 50) {
                # 针式机:实际可打印宽度约 203mm(8in),版式 210mm ⇒ 目标宽收到 198mm;
                # 高度减 1mm 余量,避免 140mm 纸刚好压线。
                $targetW = 827.0
                $targetH = 583.0
                if ($script:IsDotPaper) { $targetW = 780.0; $targetH = 575.0 }
                $sx = [Math]::Min([double]$mb.Width, $targetW) / 827.0
                $sy = [Math]::Min([double]$mb.Height, $targetH) / 583.0
                $sc = [Math]::Min(1.0, [Math]::Min($sx, $sy))
                $g.TranslateTransform([float]$mb.Left, [float]$mb.Top)
                if ($sc -lt 0.999) {
                    $g.ScaleTransform([float]$sc, [float]$sc)
                    Say ("[版面] 可打印区 {0}×{1} → 缩放 {2:P0}" -f $mb.Width, $mb.Height, $sc) 'DarkGray'
                }
            }
        } catch { }
        $black = [System.Drawing.Brushes]::Black
        $gray  = [System.Drawing.Brushes]::DimGray

        $fontTitle = New-Object System.Drawing.Font('Microsoft YaHei', 24, [System.Drawing.FontStyle]::Bold)
        $fontNo    = New-Object System.Drawing.Font('Microsoft YaHei', 13, [System.Drawing.FontStyle]::Bold)
        $fontHead  = New-Object System.Drawing.Font('Microsoft YaHei', 9.5, [System.Drawing.FontStyle]::Bold)
        # 🔴 2026-11-06 用户口径「打印效果不好,字被挡住、没有显示完整」:
        #   格子字号 10 → 8.5,并把「材料名称 / 规格」两列改成**允许换行**(见 $fmtW)。
        $fontCell  = New-Object System.Drawing.Font('Microsoft YaHei', 8)
        # 自适应字号阶梯:8 → 7.5 → 7 → 6.5 → 6(放不下才折行,见明细绘制处)
        $cellFonts = @(8, 7.5, 7, 6.5, 6) | ForEach-Object { New-Object System.Drawing.Font('Microsoft YaHei', $_) }
        $fontFoot  = New-Object System.Drawing.Font('Microsoft YaHei', 10.5)
        $penLine   = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.6)
        $fmtC = New-Object System.Drawing.StringFormat
        $fmtC.Alignment = [System.Drawing.StringAlignment]::Center
        $fmtL = New-Object System.Drawing.StringFormat
        $fmtL.Alignment = [System.Drawing.StringAlignment]::Near
        # 短列(订单号/单位/数量/备注)不换行:纸表格子高度有限,换行会被切掉半截
        $fmtL.FormatFlags = [System.Drawing.StringFormatFlags]::NoWrap
        # 长文本列(材料名称、规格)**允许折行**:宁可两行显示全,也不要被截成 "滤芯内盖(闭孔"
        $fmtW = New-Object System.Drawing.StringFormat
        $fmtW.Alignment = [System.Drawing.StringAlignment]::Near
        $fmtW.FormatFlags = [System.Drawing.StringFormatFlags]::LineLimit

        # 本页要画哪些明细(2026-11-05 分页):按页号切片,页内至少 8 行格子(纸表是固定格式)
        $pageIdx = [int]$script:pPage
        $script:pPage = $pageIdx + 1
        $allRows = @($script:pRows)
        $startAt = $pageIdx * [int]$script:pPerPage
        $pageRows = @()
        if ($startAt -lt $allRows.Count) {
            $takeN = [Math]::Min([int]$script:pPerPage, $allRows.Count - $startAt)
            $pageRows = @($allRows[$startAt..($startAt + $takeN - 1)])
        }

        # ① 左上角二维码(用户样张的"红框"位置):码 + 细黑框
        # 🔴 2026-11-05 用户口径「二维码过大」:132 → 96。原文按 132 画,占了整张中一刀的
        #   近 1/6 面积,标题被挤到右边、表格也被压窄;96(≈24mm)扫码完全够用。
        $qrSize = 96
        if ($script:labelQr) {
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.DrawImage($script:labelQr, 26, 20, $qrSize, $qrSize)
        }
        # 二维码外框:纸表风格细黑框(样张上的红框是用户标注,纸面本身是黑线表格)
        # 2026-11-18:没有码就**不画框** —— 无码单据(其他领料/其他退料)留个空框,
        #   现场会当成"码没打出来"去问;与浏览器兜底打印层(pickSlipHtml 空码不画框)保持同一口径。
        if ($script:labelQr) { $g.DrawRectangle($penLine, 22, 16, $qrSize + 8, $qrSize + 8) }

        # ② 标题居中 + 右上 No 单号
        $titleRect = New-Object System.Drawing.RectangleF(0, 26, $pageW, 60)
        $g.DrawString($script:pTitle, $fontTitle, $black, $titleRect, $fmtC)
        $noText = 'No ' + $script:pOutNo
        $g.DrawString($noText, $fontNo, $black, 590, 40)

        # ③ 领料部门 / 日期(随二维码缩小上移,让表格多吃两行)
        $g.DrawString('领料部门:', $fontFoot, $gray, 26, 134)
        $g.DrawString($script:pDept, $fontCell, $black, 112, 134)
        $g.DrawString('日期:', $fontFoot, $gray, 590, 134)
        $g.DrawString($script:pDate, $fontCell, $black, 638, 134)
        # 多页时右上角标"第 n/N 页"(单页不画,免得多余)
        if ([int]$script:pTotalPages -gt 1) {
            $pgText = '第 ' + ($pageIdx + 1) + '/' + $script:pTotalPages + ' 页'
            $g.DrawString($pgText, $fontFoot, $gray, 590, 96)
        }

        # ④ 明细表格:八列,行数 = max(8, 本页实际行数)
        $x0 = 22
        $y0 = 166
        # 列宽(总 780)。2026-11-06 重排:订单号从 168 收到 130(足够放 "GD-2026-11-0018#1"),
        #   省下来的宽度给「规格」(118→165)和「材料名称」(172→150),单位 45→45,
        #   避免 "滤芯内盖（闭孔）" 这类被截成 "滤芯内盖（闭孔"。
        # 2026-12-03 用户口径「所有打印的领料单和退料单都要在订单号后面都要带有物料编码」:
        #   订单号后面插一列「物料编码」(116)。宽度从 材料名称/规格/备注 里匀出来,
        #   总量仍 780(x0=22 + 780 = 802 < 页宽 827),格子不会被挤出纸外。
        $colW = @(116, 116, 120, 128, 62, 72, 72, 94)
        $totalW = 0
        foreach ($cw in $colW) { $totalW += $cw }
        $headH = 40
        $rows = @($pageRows)
        $rowCount = [Math]::Max(8, $rows.Count)
        $tableH = $pageH - 70 - $y0
        $rowH = [Math]::Floor(($tableH - $headH) / $rowCount)

        $g.DrawRectangle($penLine, $x0, $y0, $totalW, $headH + $rowH * $rowCount)
        $cx = $x0
        for ($i = 0; $i -lt $colW.Count - 1; $i++) {
            $cx += $colW[$i]
            $g.DrawLine($penLine, $cx, $y0, $cx, $y0 + $headH + $rowH * $rowCount)
        }
        $g.DrawLine($penLine, $x0, $y0 + $headH, $x0 + $totalW, $y0 + $headH)
        for ($ri = 1; $ri -lt $rowCount; $ri++) {
            $yy = $y0 + $headH + $rowH * $ri
            $g.DrawLine($penLine, $x0, $yy, $x0 + $totalW, $yy)
        }

        $heads = @('订单号', '物料编码', '材料名称', '规格', '单位', '请领数量', '实发数量', '备注')
        $cx = $x0
        for ($i = 0; $i -lt $heads.Count; $i++) {
            $rect = New-Object System.Drawing.RectangleF($cx, ($y0 + 9), ($colW[$i]), ($headH - 12))
            $g.DrawString($heads[$i], $fontHead, $black, $rect, $fmtC)
            $cx += $colW[$i]
        }

        for ($ri = 0; $ri -lt $rowCount; $ri++) {
            $yy = $y0 + $headH + $rowH * $ri
            # 🔴 2026-11-05 用户报障「明细只有 3 行,却给了多行的数据」:
            #   以前空行也填「订单号」(GD-…-#1),看上去像 8 行明细全是同一张单。
            #   现在**只有真有数据的行**才写订单号,空行就是空格子(纸表留白)。
            $vals = @('', '', '', '', '', '', '', '')
            if ($ri -lt $rows.Count) {
                $row = $rows[$ri]
                $q1 = ''
                $q2 = ''
                if ([double]$row.'请领数量' -gt 0) { $q1 = [string]$row.'请领数量' }
                if ([double]$row.'实发数量' -gt 0) { $q2 = [string]$row.'实发数量' }
                # 2026-12-03:第二列 = 物料编码(后端 printPayload / OtherSlipController 都给这个键;
                #   老任务/缓存里没有这个键 ⇒ 取到空 ⇒ 那格留白,不会报错、也不影响别的列)。
                $vals = @(($script:pWoNo + $script:pLine), [string]$row.'物料编码', [string]$row.'材料名称', [string]$row.'规格', [string]$row.'单位', $q1, $q2, [string]$row.'备注')
            }
            $cx = $x0
            for ($i = 0; $i -lt 8; $i++) {
                # 🔴 2026-11-06 第二轮(用户报「报表还是会省略,如计量单位这边」):
                #   以前只给「材料名称/规格」折行,**其它列仍单行硬裁** —— 单位 "支（成型前）" 6 个字
                #   在 45(≈11mm) 里只放得下 "支 (",后半截直接没了。
                #   现在**每一列都走同一套自适应**:先按 8→7.5→7→6.5→6 逐级缩字号,还放不下就折成 2 行。
                #   这样任何列都不会再出现"被省略"的情况。
                $avail = [double]($colW[$i] - 10)
                $drawn = $false
                foreach ($f in $cellFonts) {
                    if ($g.MeasureString($vals[$i], $f).Width -le $avail) {
                        $rect = New-Object System.Drawing.RectangleF(($cx + 4), ($yy + 6), ($colW[$i] - 8), ($rowH - 9))
                        $g.DrawString($vals[$i], $f, $black, $rect, $fmtL)
                        $drawn = $true
                        break
                    }
                }
                if (-not $drawn -and $vals[$i]) {
                    $small = $cellFonts[$cellFonts.Count - 1]
                    $lines = Get-CellLines $g $vals[$i] $small $avail 2
                    $ly = $yy + 5
                    foreach ($ln in $lines) {
                        $rect = New-Object System.Drawing.RectangleF(($cx + 4), $ly, ($colW[$i] - 8), 12)
                        $g.DrawString($ln, $small, $black, $rect, $fmtL)
                        $ly += 10
                    }
                }
                $cx += $colW[$i]
            }
        }

        # ⑤ 底部四栏签名
        $fy = $y0 + $headH + $rowH * $rowCount + 20
        $g.DrawString('部门主管:', $fontFoot, $gray, 26, $fy)
        $g.DrawString('仓库主管:', $fontFoot, $gray, 230, $fy)
        $g.DrawString('领料人:', $fontFoot, $gray, 440, $fy)
        $g.DrawString('仓管员:', $fontFoot, $gray, 630, $fy)

        # ⑥ 还有下一行没画完 ⇒ 让打印框架再调一次本回调(续页,抬头/表格线/签名都重画)
        if (($pageIdx + 1) -lt [int]$script:pTotalPages) { $e.HasMorePages = $true }

        $penLine.Dispose(); $fmtC.Dispose(); $fmtL.Dispose(); $fmtW.Dispose(); $cellFonts | ForEach-Object { $_.Dispose() }
        $fontTitle.Dispose(); $fontNo.Dispose(); $fontHead.Dispose(); $fontCell.Dispose(); $fontFoot.Dispose()
        } catch {
            $msg = $_.Exception.Message
            Say "[绘制失败] $msg" 'Red'
            Say "  堆栈: $($_.ScriptStackTrace)" 'DarkYellow'
            throw
        }
    })
    # 打印可能因驱动/打印机被删而失败 ⇒ 换候选列表里的下一台重试(最多 3 台)
    $printed = $false
    $lastErr = $null
    $tryIdx = 0
    while (-not $printed) {
        try {
            $doc.Print()
            $printed = $true
        } catch {
            $lastErr = $_.Exception.Message
            $cands = @($script:PrintCandidates)
            if ($tryIdx + 1 -ge $cands.Count -or $tryIdx -ge 2) { throw }
            $tryIdx++
            $next = $cands[$tryIdx]
            Say ("[打印机] 打印失败({0}),改试「{1}」" -f $lastErr, $next) 'Yellow'
            $doc.PrinterSettings.PrinterName = $next
            if (-not $doc.PrinterSettings.IsValid) { throw }
        }
    }
    if ($qrImg) { $qrImg.Dispose() }
}

function Send-MixSheetToPrinter {
    <#
      《成型配料记录》横板 A4 —— 扫码混料的纸面(2026-11-18 用户给纸样,文件编码 YJ-QR-147)。

      为什么单独一套版面:纸样不是「领料单七列表」,而是一张**固定纸表**:
        · 左四列  序号/车间/产品编号/配方版本号        —— 整张单只有一格;
        · 中六列  物料编号/物料名/添加比例/应投重量/实投重量/物料批次 —— 每个物料一行;
        · 右七列  开始时间/结束时间/转速/配料批次号/物料水分/配料人/确认人 —— 整张单只有一格。
      实现上**不做真合并单元格**:竖线按 17 列贯通整表,横线只在中间六列那一段画 ——
      视觉上就是纸样那种左右两坨合并格,而且不会因为合并坐标算错而错位。

      纸张:**强制 A4 横打(297×210mm)**,不跟「自动打印」页的 A5/A4 配置走 ——
      纸样本来就是 A4 横的一张宽表,压到中一刀上 17 列会看不清。

      ⚠ 本函数 2026-11-18 从 tools/printing/print-agent.ps1 **移植**到这份**已发布**的代理里:
        混料单在手机端「整单保存即自动打印」,而客户电脑上跑的是这一份(deploy/print-agent),
        它当时还不认识 `纸面` ⇒ 任务落到代理就 throw,现场看到的就是「打印失败」。
        移植时只把「选打印机/落 PDF」换成这份代理的既有做法(核对打印机名 + Win7 的 PDF 兜底),
        绘制部分与源版逐行一致(纸样是用户给的,别各写一份)。
    #>
    param(
        $Sheet = $null,
        [array]$Rows = @(),
        [string]$PdfPath = '',
        [string]$PrinterName = ''
    )
    Add-Type -AssemblyName System.Drawing -ErrorAction Stop

    $doc = New-Object System.Drawing.Printing.PrintDocument
    if ($PdfPath) {
        $pdfPrinter = Get-PdfPrinterName
        if (-not $pdfPrinter) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("这台电脑没有可用的 PDF 虚拟打印机(Win7 没有系统自带的 Microsoft Print to PDF)。" +
                   "请装 WPS/福昕阅读器后重试,或在「打印机」里启用一个 PDF 打印机。当前已装:" + ($allPd -join ' / '))
        }
        $doc.PrinterSettings.PrinterName = $pdfPrinter
        if (-not $doc.PrinterSettings.IsValid) {
            throw "找不到虚拟打印机「$pdfPrinter」:请在 Windows「打印机和传真」里启用它"
        }
        $doc.PrinterSettings.PrintToFile = $true
        $doc.PrinterSettings.PrintFileName = $PdfPath
    } else {
        # 与领料单同一套核对:配置名可能已被删/带「(副本 N)」,对不上就用系统里的真机
        $picked = Resolve-PrinterName $PrinterName
        if (-not $picked) { $picked = Get-RealPrinterName -Prefer '' }
        if ($picked) { $doc.PrinterSettings.PrinterName = $picked }
        if (-not $doc.PrinterSettings.IsValid) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("打印机不可用:[$PrinterName]。这台电脑上可用的打印机:" + ($allPd -join ' / ') +
                   " (在「自动打印」页把打印机留空即用系统默认)")
        }
        if ($PrinterName -and $picked -ne $PrinterName) {
            Say ("[打印机] 配置的「{0}」不在系统里,改用「{1}」" -f $PrinterName, $picked) 'Yellow'
        }
    }
    $doc.DocumentName = 'YINJIA-MES 成型配料记录'
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController

    try {
        $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.Kind -eq 'A4' } | Select-Object -First 1
        if (-not $ps) { $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.PaperName -match 'A4' } | Select-Object -First 1 }
        if ($ps) { $doc.DefaultPageSettings.PaperSize = $ps }
        $doc.DefaultPageSettings.Landscape = $true
        $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
    } catch {
        Say ("[WARN] A4 横版设置失败,按默认纸输出: {0}" -f $_.Exception.Message) 'Yellow'
    }

    $script:mixSheet = $Sheet
    $script:mixRows = @($Rows)
    $script:mixPage = 0
    $script:mixPerPage = 12
    $script:mixTotalPages = [Math]::Max(1, [int][Math]::Ceiling((@($script:mixRows).Count) / $script:mixPerPage))

    $doc.add_PrintPage({
        param($sender, $e)
        try {
            $g = $e.Graphics
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
            $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
            $black = [System.Drawing.Brushes]::Black
            $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.2)

            $fmtC = New-Object System.Drawing.StringFormat
            $fmtC.Alignment = [System.Drawing.StringAlignment]::Center
            $fmtC.LineAlignment = [System.Drawing.StringAlignment]::Center

            # 字号阶梯:列窄(转速/确认人)也要放得下,放不下就折两行
            $headFonts = @(8.5, 7.5, 6.5, 6) | ForEach-Object { New-Object System.Drawing.Font('Microsoft YaHei', $_, [System.Drawing.FontStyle]::Bold) }
            $cellFonts = @(9, 8, 7, 6) | ForEach-Object { New-Object System.Drawing.Font('Microsoft YaHei', $_) }
            $fontTitle = New-Object System.Drawing.Font('Microsoft YaHei', 22, [System.Drawing.FontStyle]::Bold)
            $fontSmall = New-Object System.Drawing.Font('Microsoft YaHei', 9)

            $sheet = $script:mixSheet
            $getVal = {
                param($k)
                if ($null -eq $sheet) { return '' }
                $names = @($sheet.PSObject.Properties.Name)
                if ($names -contains $k) { return [string]$sheet.$k }
                return ''
            }

            # ① 标题 + 右上角文件编码(纸样:左上「成型配料记录」,右上「文件编码 YJ-QR-147」)
            $title = '成型配料记录'
            if ($null -ne $sheet) {
                $t2 = & $getVal '标题'
                if ($t2) { $title = $t2 }
            }
            $g.DrawString($title, $fontTitle, $black, 40, 28)
            $codeText = '文件编码 ' + (& $getVal '文件编码')
            if (-not (& $getVal '文件编码')) { $codeText = '文件编码 YJ-QR-147' }
            $codeRect = New-Object System.Drawing.RectangleF((1169 - 460), 40, 420, 24)
            $fmtR = New-Object System.Drawing.StringFormat
            $fmtR.Alignment = [System.Drawing.StringAlignment]::Far
            $g.DrawString($codeText, $fontSmall, $black, $codeRect, $fmtR)

            # ② 表格几何:17 列,总宽 1088(页 1169 - 左右各 40)
            $x0 = 40
            $y0 = 100
            $colW = @(40, 55, 72, 55, 84, 110, 55, 58, 58, 70, 88, 88, 40, 78, 48, 45, 45)
            $heads = @('序号', '车间', '产品编号', '配方版本号', '物料编号', '物料名', '添加比例', '应投重量',
                       '实投重量', '物料批次', '开始时间', '结束时间', '转速', '配料批次号', '物料水分',
                       '配料人', '确认人')
            $totalW = 0
            foreach ($cw in $colW) { $totalW += $cw }
            $headH = 46
            $tableH = 827 - $y0 - 70          # 底部留 70:纸样下沿还有一点空白
            $pageIdx = [int]$script:mixPage
            $script:mixPage = $pageIdx + 1
            $allRows = @($script:mixRows)
            $startAt = $pageIdx * [int]$script:mixPerPage
            $pageRows = @()
            if ($startAt -lt $allRows.Count) {
                $takeN = [Math]::Min([int]$script:mixPerPage, $allRows.Count - $startAt)
                $pageRows = @($allRows[$startAt..($startAt + $takeN - 1)])
            }
            # 2026-12-07(用户报障「为什么打印出来有空行」):以前不足 8 行也照画满 8 行,
            # 5 个物料出来就是「5 行数据 + 3 行空格」,现场看着像漏投了 3 个物料。
            # 现在有几个物料画几行(空单才补 1 行,否则合并格没处落)。浏览器兜底那份同改。
            $rowCount = [Math]::Max(1, $pageRows.Count)
            $rowH = [Math]::Floor(($tableH - $headH) / $rowCount)
            $bodyH = $rowH * $rowCount

            # ③ 表格框架:外框 + 17 列的贯通竖线(左右两坨合并格就靠"竖线不断、横线不画"实现)
            $g.DrawRectangle($pen, $x0, $y0, $totalW, $headH + $bodyH)
            $colX = @()
            $cx = $x0
            for ($i = 0; $i -lt $colW.Count; $i++) {
                $colX += $cx
                $cx += $colW[$i]
            }
            for ($i = 1; $i -lt $colW.Count; $i++) {
                $g.DrawLine($pen, $colX[$i], $y0, $colX[$i], $y0 + $headH + $bodyH)
            }
            # 中间六列(物料编号..物料批次 = 索引 4..9)那一段才画横线:表头下沿 + 每行分隔
            $midLeft = $colX[4]
            $midRight = $colX[10]
            $g.DrawLine($pen, $midLeft, $y0 + $headH, $midRight, $y0 + $headH)
            for ($ri = 1; $ri -lt $rowCount; $ri++) {
                $yy = $y0 + $headH + $rowH * $ri
                $g.DrawLine($pen, $midLeft, $yy, $midRight, $yy)
            }

            # ④ 列头(逐字自适应:先缩字号,再折两行)
            for ($i = 0; $i -lt $heads.Count; $i++) {
                $avail = [double]($colW[$i] - 8)
                $drawn = $false
                foreach ($f in $headFonts) {
                    if ($g.MeasureString($heads[$i], $f).Width -le $avail) {
                        $rect = New-Object System.Drawing.RectangleF(($colX[$i] + 2), ($y0 + 6), ($colW[$i] - 4), ($headH - 8))
                        $g.DrawString($heads[$i], $f, $black, $rect, $fmtC)
                        $drawn = $true
                        break
                    }
                }
                if (-not $drawn) {
                    $small = $headFonts[$headFonts.Count - 1]
                    $lines = Get-CellLines $g $heads[$i] $small $avail 2
                    $ly = $y0 + 8
                    foreach ($ln in $lines) {
                        $rect = New-Object System.Drawing.RectangleF(($colX[$i] + 2), $ly, ($colW[$i] - 4), 14)
                        $g.DrawString($ln, $small, $black, $rect, $fmtC)
                        $ly += 14
                    }
                }
            }

            # ⑤ 合并格的值(左四列 + 右七列):在整段高度里上下居中
            $merged = @(
                @{ i = 0; v = (& $getVal '序号'); def = '1' },
                @{ i = 1; v = (& $getVal '车间'); def = '' },
                @{ i = 2; v = (& $getVal '产品编号'); def = '' },
                @{ i = 3; v = (& $getVal '配方版本号'); def = '' },
                @{ i = 10; v = (& $getVal '开始时间'); def = '' },
                @{ i = 11; v = (& $getVal '结束时间'); def = '' },
                @{ i = 12; v = (& $getVal '转速'); def = '' },
                @{ i = 13; v = (& $getVal '配料批次号'); def = '' },
                @{ i = 14; v = (& $getVal '物料水分'); def = '' },
                @{ i = 15; v = (& $getVal '配料人'); def = '' },
                @{ i = 16; v = (& $getVal '确认人'); def = '' }
            )
            foreach ($m in $merged) {
                $text = [string]$m.v
                if (-not $text) { $text = [string]$m.def }
                if (-not $text) { continue }
                $w = $colW[$m.i] - 6
                $f = $cellFonts[0]
                foreach ($cand in $cellFonts) { if ($g.MeasureString($text, $cand).Width -le $w) { $f = $cand; break } }
                # 时间/单号这类长值:先按空格拆成两行(2026-11-18 / 09:01),别让贪心折行把数字劈断
                $lines = @()
                if ($text -match '^\d{4}-\d{2}-\d{2} ') {
                    $lines = @($text.Substring(0, 10), $text.Substring(11))
                } else {
                    $lines = Get-CellLines $g $text $f $w 4
                }
                $lh = [Math]::Min(18, [Math]::Floor(($headH + $bodyH - 10) / [Math]::Max(1, $lines.Count)))
                $blockH = $lh * $lines.Count
                $ty = $y0 + ($headH + $bodyH - $blockH) / 2
                foreach ($ln in $lines) {
                    $rect = New-Object System.Drawing.RectangleF(($colX[$m.i] + 3), $ty, $w, $lh)
                    $g.DrawString($ln, $f, $black, $rect, $fmtC)
                    $ty += $lh
                }
            }

            # ⑥ 物料行(中间六列)
            $rowKeys = @('物料编号', '物料名', '添加比例', '应投重量', '实投重量', '物料批次')
            for ($ri = 0; $ri -lt $rowCount; $ri++) {
                if ($ri -ge $pageRows.Count) { continue }   # 空行留白(纸表照画格子)
                $row = $pageRows[$ri]
                for ($k = 0; $k -lt $rowKeys.Count; $k++) {
                    $col = 4 + $k
                    $raw = ''
                    $names = @($row.PSObject.Properties.Name)
                    if ($names -contains $rowKeys[$k]) { $raw = [string]$row.($rowKeys[$k]) }
                    if (-not $raw) { continue }
                    $w = $colW[$col] - 6
                    $f = $cellFonts[0]
                    foreach ($cand in $cellFonts) { if ($g.MeasureString($raw, $cand).Width -le $w) { $f = $cand; break } }
                    $lines = Get-CellLines $g $raw $f $w 3
                    $lh = [Math]::Min(16, [Math]::Floor(($rowH - 8) / [Math]::Max(1, $lines.Count)))
                    if ($lh -lt 10) { $lh = 10 }
                    $blockH = $lh * $lines.Count
                    $ty = $y0 + $headH + $rowH * $ri + (($rowH - $blockH) / 2)
                    foreach ($ln in $lines) {
                        $rect = New-Object System.Drawing.RectangleF(($colX[$col] + 3), $ty, $w, $lh)
                        $g.DrawString($ln, $f, $black, $rect, $fmtC)
                        $ty += $lh
                    }
                }
            }

            # ⑦ 多页续打
            if (($pageIdx + 1) -lt [int]$script:mixTotalPages) { $e.HasMorePages = $true }

            $pen.Dispose(); $fmtC.Dispose(); $fmtR.Dispose()
            $headFonts | ForEach-Object { $_.Dispose() }
            $cellFonts | ForEach-Object { $_.Dispose() }
            $fontTitle.Dispose(); $fontSmall.Dispose()
        } catch {
            Say "[绘制失败] $($_.Exception.Message)" 'Red'
            Say "  堆栈: $($_.ScriptStackTrace)" 'DarkYellow'
            throw
        }
    })
    $doc.Print()
}

function Select-SemiPaper {
    # 纸型名称由驱动和系统语言决定。按宽、高分别匹配，优先最接近的纸型。
    param($Sizes, [double]$Width, [double]$Height)
    $best = $null
    $score = [double]::MaxValue
    foreach ($size in $Sizes) {
        $dw = [Math]::Abs($size.Width - $Width)
        $dh = [Math]::Abs($size.Height - $Height)
        if ($dw -le 2 -and $dh -le 2 -and ($dw + $dh) -lt $score) {
            $best = $size
            $score = $dw + $dh
        }
    }
    return $best
}

function Assert-SemiPaper {
    param($Settings, [double]$Width, [double]$Height)
    $paper = $Settings.PaperSize
    # 1/100 英寸，容许驱动对毫米取整。拒绝 4×6、A4 和横置等明显不匹配的纸型。
    if ($Settings.Landscape -or [Math]::Abs($paper.Width - $Width) -gt 2 -or
        [Math]::Abs($paper.Height - $Height) -gt 2) {
        throw ('标签纸型不符。需要 {0:F0}×{1:F0} mm，驱动返回 {2:F1}×{3:F1} mm。请在打印首选项设置标签纸。' -f
            ($Width * 0.254), ($Height * 0.254), ($paper.Width * 0.254), ($paper.Height * 0.254))
    }
}

function Send-SemiLabelsToPrinter {
    <#
      半成品标识卡(2026-12-07 用户口径:「现在打印不需要带报表了,但是要带半成品标识卡」)。

      一张任务 = **多张标签**(一件一页),版式与手机端 business/semiLabel.js 一致:
        混料编号 / 工单号#行号 / 物料编码 / 物料规格 / 重量 / 批次 / 生产日期 + 右下角二维码
      每张标签自带 `二维码图`(前端用 qrcode 库渲好的 dataURL),没有就只打文字。

      混料与灌料支持 75×100 或 100×75 mm，按纸宽和走纸长度设置。
    #>
    param(
        [array]$Labels = @(),
        [double]$LabelW = 75,
        [double]$LabelH = 100,
        [string]$PdfPath = '',
        [string]$PrinterName = ''
    )
    Add-Type -AssemblyName System.Drawing -ErrorAction Stop
    if (-not $Labels -or $Labels.Count -eq 0) { throw '这张任务没有标签内容(标签为空)' }

    $doc = New-Object System.Drawing.Printing.PrintDocument
    if ($PdfPath) {
        $pdfPrinter = Get-PdfPrinterName
        if (-not $pdfPrinter) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("这台电脑没有可用的 PDF 虚拟打印机。当前已装:" + ($allPd -join ' / '))
        }
        $doc.PrinterSettings.PrinterName = $pdfPrinter
        $doc.PrinterSettings.PrintToFile = $true
        $doc.PrinterSettings.PrintFileName = $PdfPath
    } else {
        $picked = Resolve-PrinterName $PrinterName
        if (-not $picked) { $picked = Get-RealPrinterName -Prefer '' }
        if ($picked) { $doc.PrinterSettings.PrinterName = $picked }
        if (-not $doc.PrinterSettings.IsValid) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("打印机不可用:[$PrinterName]。这台电脑上可用的打印机:" + ($allPd -join ' / '))
        }
        if ($PrinterName -and $picked -ne $PrinterName) {
            Say ("[打印机] 配置的「{0}」不在系统里,改用「{1}」" -f $PrinterName, $picked) 'Yellow'
        }
    }
    $script:finishCards = [bool]$Labels[0].'成品卡图'
    if ($script:finishCards) {
        $LabelW = [int]$Labels[0].'纸宽'
        $LabelH = [int]$Labels[0].'纸高'
        if (@('70x50','75x100','100x75') -notcontains ("$LabelW" + 'x' + "$LabelH")) { throw '未知成品标签纸型' }
        $doc.DocumentName = 'YINJIA-MES 产品标示卡'
    } else {
        # 旧任务不带纸型，沿用原默认值。
        if ($Labels[0].'纸宽' -or $Labels[0].'纸高') {
            $LabelW = [int]$Labels[0].'纸宽'
            $LabelH = [int]$Labels[0].'纸高'
            if (@('75x100','100x75') -notcontains ("$LabelW" + 'x' + "$LabelH")) { throw '未知半成品标签纸型' }
        }
        $doc.DocumentName = 'YINJIA-MES 半成品标识卡'
    }
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController

    # 混料称重标和灌料框标共用纸型设置。驱动未登记纸型时请求相同尺寸的自定义纸。
    $script:semiPageW = [double]($LabelW * 100.0 / 25.4)
    $script:semiPageH = [double]($LabelH * 100.0 / 25.4)
    $script:semiOX = 0.0
    $script:semiOY = 0.0
    try {
        $ps = Select-SemiPaper $doc.PrinterSettings.PaperSizes $script:semiPageW $script:semiPageH
        if (-not $ps) {
            $wantName = ("{0}x{1}mm" -f [int]$LabelW, [int]$LabelH)
            $ps = New-Object System.Drawing.Printing.PaperSize($wantName, [int]$script:semiPageW, [int]$script:semiPageH)
            Say ("[标识卡] 驱动未登记 {0}，请求自定义纸型。若实物偏移，请在打印首选项中建立对应纸型。" -f $wantName) 'Yellow'
        }
        $doc.DefaultPageSettings.PaperSize = $ps
        $doc.DefaultPageSettings.Landscape = $false
        $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
        Assert-SemiPaper $doc.DefaultPageSettings $script:semiPageW $script:semiPageH
        Say ("[标识卡] {0} 纸型 {1}，宽×走纸 {2:F1}×{3:F1} mm" -f $doc.PrinterSettings.PrinterName, $ps.PaperName, ($ps.Width * 0.254), ($ps.Height * 0.254)) 'DarkGray'
        # 可打印区原点(1/100 英寸)。取不到(老驱动返回负数/0)就按 0 —— 与改动前一致。
        $hmx = 0.0; $hmy = 0.0
        try { $hmx = [double]$doc.DefaultPageSettings.HardMarginX } catch { }
        try { $hmy = [double]$doc.DefaultPageSettings.HardMarginY } catch { }
        if ($hmx -gt 0 -and $hmx -lt ($script:semiPageW / 2)) { $script:semiOX = $hmx }
        if ($hmy -gt 0 -and $hmy -lt ($script:semiPageH / 2)) { $script:semiOY = $hmy }
    } catch {
        $doc.Dispose()
        throw ("标签纸型设置失败，已停止打印。{0}" -f $_.Exception.Message)
    }

    $script:semiLabels = @($Labels)
    $script:semiPage = 0

    $doc.add_PrintPage({
        param($sender, $e)
        try {
            $g = $e.Graphics
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
            $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
            $black = [System.Drawing.Brushes]::Black
            $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.2)
            Assert-SemiPaper $e.PageSettings $script:semiPageW $script:semiPageH
            $pw = [double]$e.PageSettings.PaperSize.Width
            $ph = [double]$e.PageSettings.PaperSize.Height
            $ox = [double]$script:semiOX
            $oy = [double]$script:semiOY
            $W = $pw - 2 * $ox
            $H = $ph - 2 * $oy
            if ($W -le 0) { $W = $pw; $ox = 0 }
            if ($H -le 0) { $H = $ph; $oy = 0 }
            $idx = [int]$script:semiPage
            $all = @($script:semiLabels)
            # ⚠ 越界必须**显式关掉**续页:只写 `return` 的话 `HasMorePages` 保持上一轮设的 $true,
            #   引擎会无限续页(现场表现就是打不完 / 末尾一堆空白页)。
            if ($idx -ge $all.Count) { $e.HasMorePages = $false; return }
            $l = $all[$idx]
            $script:semiPage = $idx + 1
            if ($script:finishCards) {
                # 成品图由服务端按纸宽和走纸方向绘制，代理不重新排版，也不生成新箱码。
                try {
                    $e.HasMorePages = $false
                    $uri = [string]$l.'成品卡图'
                    if (-not $uri.StartsWith('data:image/png;base64,')) { throw '成品卡图片无效' }
                    $raw = [Convert]::FromBase64String($uri.Substring(22))
                    $ms = New-Object IO.MemoryStream(,$raw)
                    try {
                        $pic = [Drawing.Image]::FromStream($ms)
                        try {
                            $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
                            $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
                            $wide = [double]$l.'纸宽' * 100.0 / 25.4
                            $high = [double]$l.'纸高' * 100.0 / 25.4
                            if (($pw + 5) -lt $wide -or ($ph + 5) -lt $high) { throw '打印机纸张小于成品标签' }
                            $g.DrawImage($pic, [single](-$ox), [single](-$oy), [single]$wide, [single]$high)
                        } finally { $pic.Dispose() }
                    } finally { $ms.Dispose() }
                    $e.HasMorePages = (($idx + 1) -lt $all.Count)
                } finally { $pen.Dispose() }
                return
            }

            # 打印图形的原点已在可打印区左上，不能再向右/下偏移一次物理边距。
            $g.DrawRectangle($pen, [single]1, [single]1, [single]($W - 2), [single]($H - 2))
            $u = 100.0 / 25.4
            $top = 4 * $u
            $wideLabel = $pw -gt $ph
            $bot = if ($wideLabel) { 4 * $u } else { 30 * $u }
            $padX = 3 * $u
            $rows = @(
                @{ k = '混料编号'; v = [string]$l.'混料编号' },
                @{ k = '工 单 号'; v = $(if ([int]$l.'工单行号' -gt 0) { "$($l.'工单号')#$($l.'工单行号')" } else { [string]$l.'工单号' }) },
                @{ k = '物料编码'; v = [string]$l.'物料编码' },
                @{ k = '物料规格'; v = [string]$l.'物料规格' },
                @{ k = '重　　量'; v = $(if ([double]$l.'重量' -gt 0) { ("{0} {1}" -f $l.'重量', [string]$l.'计量单位').Trim() } else { '' }) },
                @{ k = '批　　次'; v = [string]$l.'批次' },
                @{ k = '生产日期'; v = [string]$l.'生产日期' }
            )
            $kW = 18 * $u
            $vx = $padX + $kW
            $vw = $W - $vx - $padX
            if ($wideLabel) { $vw -= 27 * $u }
            # 先量字再分配余白。规格超长时单独换行，避免覆盖生产日期或二维码。
            $kFont = New-Object System.Drawing.Font('Microsoft YaHei', 9)
            $vFont = $null
            try {
                foreach ($pt in @(9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6)) {
                    if ($vFont) { $vFont.Dispose() }
                    $vFont = New-Object System.Drawing.Font('Microsoft YaHei', $pt, [System.Drawing.FontStyle]::Bold)
                    $used = 0
                    foreach ($r in $rows) {
                        $size = $g.MeasureString([string]$r.v, $vFont, [int][Math]::Floor($vw))
                        $r.height = [Math]::Ceiling([Math]::Max($size.Height, $g.MeasureString('工', $kFont).Height)) + 3
                        $used += $r.height
                    }
                    if ($used -le ($H - $top - $bot)) { break }
                }
                $gap = ($H - $top - $bot - $used) / ($rows.Count - 1)
                if ($gap -lt 0) { throw '标签内容超过纸面可用区域，请检查物料规格和打印机纸型' }
                $y = $top
                foreach ($r in $rows) {
                    $g.DrawString($r.k + ':', $kFont, $black, [single]$padX, [single]$y)
                    $rect = New-Object System.Drawing.RectangleF($vx, $y, $vw, $r.height)
                    $g.DrawString([string]$r.v, $vFont, $black, $rect)
                    $y += $r.height
                    $g.DrawLine($pen, [single]$vx, [single]$y, [single]($vx + $vw), [single]$y)
                    $y += $gap
                }
            } finally {
                $kFont.Dispose()
                if ($vFont) { $vFont.Dispose() }
                $pen.Dispose()
            }

            # 二维码:右下角(dataURL → 位图)
            if ($l.'二维码图') {
                try {
                    $b64 = [string]$l.'二维码图'
                    if ($b64 -match '^data:image/[a-z]+;base64,') { $b64 = $b64.Substring($b64.IndexOf(',') + 1) }
                    $bytes = [Convert]::FromBase64String($b64)
                    $ms = New-Object System.IO.MemoryStream(,$bytes)
                    $img = [System.Drawing.Image]::FromStream($ms)
                    $qr = 23 * $u
                    $g.DrawImage($img, [single]($W - $qr - 4 * $u), [single]($H - $qr - 4 * $u), [single]$qr, [single]$qr)
                    $img.Dispose(); $ms.Dispose()
                } catch {
                    Say "[WARN] 标签二维码解码失败,本轮只打文字: $($_.Exception.Message)" 'Yellow'
                }
            }

            $e.HasMorePages = (($idx + 1) -lt $all.Count)
        } catch {
            Say "[绘制失败] $($_.Exception.Message)" 'Red'
            Say "  堆栈: $($_.ScriptStackTrace)" 'DarkYellow'
            throw
        }
    })
    try { $doc.Print() } finally { $doc.Dispose() }
}

function Send-TableSheetToPrinter {
    <#
      工单物料表 —— A4「通用表格」纸面(2026-12-11),组装物料表 / 混料物料表共用。

      为什么要单独一个函数(而不复用 Send-MixSheetToPrinter):
        · 《成型配料记录》是**固定 17 列**的纸样:列宽写死在代码里、A4 横打;
        · 「工单物料表」的列由服务端 `纸面.列` 下发(组装 8 列 / 混料 8 列,以后还可能增减),
          只给**相对权重** ⇒ 列宽必须现算,版面规则与那张固定纸根本不同;
        · 行高也不再固定:一格里的名称/规格/备注可能折成两三行,统一按「最大行数 × 14px」量出来,
          所以「每页固定 N 行」那种粗算法在这里一定漏行/重行 —— 换页只能靠「已经画到哪一行」的游标。

      版式(纸面契约见 docs/development/工单物料表扫码与打印-20261211.md 第一节 5):
        标题(居中,17pt 粗体,缺省「物料表」)
        抬头:两列网格(左列 x=40 / 右列纵向 x=420、横向 x=591),按 抬头[] 顺序从左到右、从上到下;
              标签 8.5pt + 值 9pt 画在同一行,值超宽用 Get-CellLines 折行;网格高度按实际占用累加
        身份行:`续页.左`(左端)/ `续页.右`(右对齐),8.5pt,每页都画,下沿 = 表格上边框
        表头行:列[].标题,按 列[].宽 的相对权重把可用宽(左右各留 40)分完,
                末列吃余数 ⇒ 正好铺满;表头行高 26px
        数据行:明细[i][列[].键] 取不到就画空;值一律字符串原样画;
                行高 = 该行各格折行数的最大值 × 14px;同一行内所有格垂直居中

      每页固定结构(2026-12-11 契约微调):
        标题 + 抬头网格(只有第 1 页)
        → 身份行(`续页.左` 左端 / `续页.右` 右对齐,**每一页都画**;这一行的下沿就是表格上边框,
          不再单独画一条重复线,也不画竖线)
        → 表头行 → 数据行。续页没有标题与抬头,页顶直接是身份行 + 表头行。
        浏览器那份把身份行放在 thead 里、打印时每页自动重复 ⇒ 代理每页也画,两端纸面才一致。
        推进只用一个游标 `$script:tblRowIdx`:画完一行才 +1,装不下就 break 并置 `$e.HasMorePages`
        ⇒ 不会漏行,也不会重行(行高是变的,不能按「每页 N 行」反推从第几行开始)。
        页脚不画页码:纸样没要求,而且总页数事先不知道(宁可少画)。

      与 Send-MixSheetToPrinter 的分工:
        那边只认混料《成型配料记录》那一张固定纸面;
        这边是**通用表格**,换列只改服务端下发的 `纸面`(标题/抬头/列/续页),代理不用再改。
        两者都由 Send-JobSheet 按 `纸面.版式` 分发(`A4_TABLE` ⇒ 本函数)。

      ⚠ 任何异常都往上抛(不在这里吞):Invoke-PrintJob 的「打印失败兜底落 PDF」靠它。
    #>
    param(
        $Sheet = $null,
        [array]$Rows = @(),
        [string]$PdfPath = '',
        [string]$PrinterName = ''
    )
    Add-Type -AssemblyName System.Drawing -ErrorAction Stop

    $doc = New-Object System.Drawing.Printing.PrintDocument
    if ($PdfPath) {
        $pdfPrinter = Get-PdfPrinterName
        if (-not $pdfPrinter) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("这台电脑没有可用的 PDF 虚拟打印机(Win7 没有系统自带的 Microsoft Print to PDF)。" +
                   "请装 WPS/福昕阅读器后重试,或在「打印机」里启用一个 PDF 打印机。当前已装:" + ($allPd -join ' / '))
        }
        $doc.PrinterSettings.PrinterName = $pdfPrinter
        if (-not $doc.PrinterSettings.IsValid) {
            throw "找不到虚拟打印机「$pdfPrinter」:请在 Windows「打印机和传真」里启用它"
        }
        $doc.PrinterSettings.PrintToFile = $true
        $doc.PrinterSettings.PrintFileName = $PdfPath
    } else {
        # 与混料单同一套核对:配置名可能已被删/带「(副本 N)」,对不上就用系统里的真机
        $picked = Resolve-PrinterName $PrinterName
        if (-not $picked) { $picked = Get-RealPrinterName -Prefer '' }
        if ($picked) { $doc.PrinterSettings.PrinterName = $picked }
        if (-not $doc.PrinterSettings.IsValid) {
            $allPd = @(Get-InstalledPrinterNames)
            throw ("打印机不可用:[$PrinterName]。这台电脑上可用的打印机:" + ($allPd -join ' / ') +
                   " (在「自动打印」页把打印机留空即用系统默认)")
        }
        if ($PrinterName -and $picked -ne $PrinterName) {
            Say ("[打印机] 配置的「{0}」不在系统里,改用「{1}」" -f $PrinterName, $picked) 'Yellow'
        }
    }
    $doc.DocumentName = 'YINJIA-MES 物料表'
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController

    # 组装物料表按稳定的列键识别,不依赖标题或有无二维码。混料及其他表保持纵向。
    $script:tblLandscape = $false
    foreach ($column in $Sheet.'列') {
        if ($column.'键' -eq '子件编码') { $script:tblLandscape = $true; break }
    }
    try {
        $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.Kind -eq 'A4' } | Select-Object -First 1
        if (-not $ps) { $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.PaperName -match 'A4' } | Select-Object -First 1 }
        if ($ps) { $doc.DefaultPageSettings.PaperSize = $ps }
        $doc.DefaultPageSettings.Landscape = $script:tblLandscape
        $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
    } catch {
        Say ("[WARN] A4 纸张设置失败,按默认纸输出: {0}" -f $_.Exception.Message) 'Yellow'
    }

    # 跨页状态一律走 $script:(PrintPage 回调是另一个作用域,局部变量活不到下一页)
    $script:tblSheet = $Sheet
    $script:tblRows = @($Rows)
    $script:tblRowIdx = 0
    $script:tblPage = 0

    $doc.add_PrintPage({
        param($sender, $e)
        try {
            $g = $e.Graphics
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
            $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
            $black = [System.Drawing.Brushes]::Black
            $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.2)

            $fmtL = New-Object System.Drawing.StringFormat
            $fmtL.Alignment = [System.Drawing.StringAlignment]::Near
            $fmtL.LineAlignment = [System.Drawing.StringAlignment]::Center
            $fmtC = New-Object System.Drawing.StringFormat
            $fmtC.Alignment = [System.Drawing.StringAlignment]::Center
            $fmtC.LineAlignment = [System.Drawing.StringAlignment]::Center
            $fmtR = New-Object System.Drawing.StringFormat
            $fmtR.Alignment = [System.Drawing.StringAlignment]::Far
            $fmtR.LineAlignment = [System.Drawing.StringAlignment]::Center

            $fontTitle = New-Object System.Drawing.Font('Microsoft YaHei', 17, [System.Drawing.FontStyle]::Bold)
            $fontHead  = New-Object System.Drawing.Font('Microsoft YaHei', 8.5, [System.Drawing.FontStyle]::Bold)
            $fontCell  = New-Object System.Drawing.Font('Microsoft YaHei', 9)
            $fontLabel = New-Object System.Drawing.Font('Microsoft YaHei', 8.5)
            $fontSmall = New-Object System.Drawing.Font('Microsoft YaHei', 8.5)

            $sheet = $script:tblSheet
            # 取一个字段的字符串值:没有就空串(哈希 / PSCustomObject 都吃)
            $cellVal = {
                param($r, $k)
                if ($null -eq $r -or -not $k) { return '' }
                if ($r -is [System.Collections.IDictionary]) {
                    if ($r.Contains($k)) { return [string]$r[$k] }
                    return ''
                }
                $names = @($r.PSObject.Properties.Name)
                if ($names -contains $k) { return [string]$r.$k }
                return ''
            }

            # PageBounds 已计入横向旋转,按每页实际宽度分栏(1/100 英寸)。
            $x0 = 40
            $availW = 747
            if ($script:tblLandscape -and $e.PageBounds.Width -gt (2 * $x0)) {
                $availW = [int]$e.PageBounds.Width - 2 * $x0
            }
            $x1 = $x0 + $availW
            $pageH = 1169
            try { if ($e.PageBounds.Height -gt 0) { $pageH = [int]$e.PageBounds.Height } } catch { }
            $bottomY = $pageH - 52        # 页底留 52:纸样下沿要有点空白
            $lineH = 14                   # 单元格一行的高度
            $headH = 26                   # 表头行高
            $padX = 3                     # td 文本左右各留 3px

            $pageIdx = [int]$script:tblPage
            $script:tblPage = $pageIdx + 1
            $y = 28

            # ① 第 1 页:居中标题 + 抬头两列网格
            if ($pageIdx -eq 0) {
                $title = & $cellVal $sheet '标题'
                if (-not $title) { $title = '物料表' }
                $titleRect = New-Object System.Drawing.RectangleF($x0, $y, $availW, 34)
                $g.DrawString($title, $fontTitle, $black, $titleRect, $fmtC)
                $y = $y + 34 + 10

                $hdrItems = @()
                if ($null -ne $sheet) {
                    $sn = @($sheet.PSObject.Properties.Name)
                    if ($sn -contains '抬头') { $hdrItems = @($sheet.'抬头') }
                }
                # 纵向保留原有 360 + 20 + 367 布局,横向新增宽度两格平分。
                $leftW = 360 + [int][Math]::Floor(($availW - 747) / 2)
                $gridX = @($x0, ($x0 + $leftW + 20))
                $gridW = @($leftW, ($availW - $leftW - 20))
                $gi = 0
                while ($gi -lt $hdrItems.Count) {
                    # 先量这一网格行(左右两格)该多高,再画 —— 网格整体高度按实际占用累加
                    $rowH = 18
                    for ($k = 0; $k -lt 2; $k++) {
                        if (($gi + $k) -ge $hdrItems.Count) { continue }
                        $it = $hdrItems[$gi + $k]
                        $lblText = (& $cellVal $it '标签') + '：'
                        $vv = & $cellVal $it '值'
                        $lw = [double]$g.MeasureString($lblText, $fontLabel).Width
                        $vw = [double]($gridW[$k] - $lw)
                        if ($vw -lt 40) { $vw = 40 }
                        $ls = @(Get-CellLines $g $vv $fontCell $vw 4)
                        if ($ls.Count -lt 1) { $ls = @('') }
                        $hh = ($ls.Count * $lineH)
                        if ($hh -lt 18) { $hh = 18 }
                        if ($hh -gt $rowH) { $rowH = $hh }
                    }
                    for ($k = 0; $k -lt 2; $k++) {
                        if (($gi + $k) -ge $hdrItems.Count) { continue }
                        $it = $hdrItems[$gi + $k]
                        $lblText = (& $cellVal $it '标签') + '：'
                        $vv = & $cellVal $it '值'
                        $lw = [double]$g.MeasureString($lblText, $fontLabel).Width
                        $vw = [double]($gridW[$k] - $lw)
                        if ($vw -lt 40) { $vw = 40 }
                        $ls = @(Get-CellLines $g $vv $fontCell $vw 4)
                        if ($ls.Count -lt 1) { $ls = @('') }
                        $bh = $ls.Count * $lineH
                        if ($bh -lt 18) { $bh = 18 }
                        $ty = $y + (($rowH - $bh) / 2)
                        $lblRect = New-Object System.Drawing.RectangleF($gridX[$k], $ty, $lw, $lineH)
                        $g.DrawString($lblText, $fontLabel, $black, $lblRect, $fmtL)
                        $vy = $ty
                        foreach ($ln in $ls) {
                            $vRect = New-Object System.Drawing.RectangleF(($gridX[$k] + $lw), $vy, ($vw + 2), $lineH)
                            $g.DrawString([string]$ln, $fontCell, $black, $vRect, $fmtL)
                            $vy = $vy + $lineH
                        }
                    }
                    $y = $y + $rowH
                    $gi = $gi + 2
                }
                if ($hdrItems.Count -gt 0) { $y = $y + 10 }
            } else {
                # 第 2 页起:没有标题与抬头,页顶直接是身份行(身份行与表头行下面统一画)
                $y = 24
            }

            # ② 身份行 —— **每一页都画**(2026-12-11 契约微调):左端 续页.左、右端 续页.右(右对齐),8.5pt。
            #    这一行的下沿就是**表格上边框**(不再单独画一条重复线),也不画竖线。
            #    浏览器那份把身份行放在 thead 里、打印时每页自动重复 ⇒ 代理每页都画,两端纸面才一致。
            $cont = $null
            if ($null -ne $sheet) {
                $sn2 = @($sheet.PSObject.Properties.Name)
                if ($sn2 -contains '续页') { $cont = $sheet.'续页' }
            }
            $contL = & $cellVal $cont '左'
            $contR = & $cellVal $cont '右'
            $contY = $y
            if ($contL) {
                $lr = New-Object System.Drawing.RectangleF($x0, $contY, ($availW / 2), 18)
                $g.DrawString($contL, $fontSmall, $black, $lr, $fmtL)
            }
            if ($contR) {
                $rr = New-Object System.Drawing.RectangleF(($x0 + ($availW / 2)), $contY, ($availW / 2), 18)
                $g.DrawString($contR, $fontSmall, $black, $rr, $fmtR)
            }
            $y = $contY + 18

            # ③ 列宽:按 列[].宽 的相对权重把可用宽分完(取整,末列吃余数 ⇒ 正好铺满)
            $cols = @()
            if ($null -ne $sheet) {
                $sn3 = @($sheet.PSObject.Properties.Name)
                if ($sn3 -contains '列') { $cols = @($sheet.'列') }
            }
            $colCount = $cols.Count
            $weights = @()
            $wsum = 0
            $qrCol = -1
            for ($ci = 0; $ci -lt $colCount; $ci++) {
                if ((& $cellVal $cols[$ci] '键') -eq '二维码') { $qrCol = $ci }
                $wv = [int](& $cellVal $cols[$ci] '宽')
                if ($wv -le 0) { $wv = 1 }
                $weights += $wv
                $wsum = $wsum + $wv
            }
            $colW = @()
            $colX = @()
            $cx = $x0
            for ($ci = 0; $ci -lt $colCount; $ci++) {
                $cw = 0
                if ($ci -eq ($colCount - 1)) {
                    $cw = [int](($x0 + $availW) - $cx)
                } else {
                    $cw = [int][Math]::Floor(([double]$availW * $weights[$ci]) / $wsum)
                }
                $colW += $cw
                $colX += $cx
                $cx = $cx + $cw
            }

            # 物料表商品码与浏览器纸面同为约 17 mm，先计入行高再分页。旧任务无二维码列。
            $qrSize = 0
            if ($qrCol -ge 0) { $qrSize = [Math]::Min(67, [int]($colW[$qrCol] - 4)) }
            # ④ 先量本页要画的行(行高按内容),装不下就留给下一页
            $allRows = @($script:tblRows)
            $rowIdx = [int]$script:tblRowIdx
            $headTop = $y
            $bodyTop = $headTop + $headH
            $limit = $bottomY - $bodyTop
            if ($limit -lt $lineH) { $limit = $lineH }

            $plan = New-Object System.Collections.ArrayList
            $usedH = 0
            $scan = $rowIdx
            if ($colCount -gt 0) {
                while ($scan -lt $allRows.Count) {
                    $r = $allRows[$scan]
                    $cellLines = New-Object System.Collections.ArrayList
                    $maxN = 1
                    for ($ci = 0; $ci -lt $colCount; $ci++) {
                        $key = & $cellVal $cols[$ci] '键'
                        $val = & $cellVal $r $key
                        $av = [double]($colW[$ci] - ($padX * 2))
                        if ($av -lt 10) { $av = 10 }
                        $ls = @(Get-CellLines $g $val $fontCell $av 20)
                        if ($ls.Count -lt 1) { $ls = @('') }
                        [void]$cellLines.Add($ls)
                        if ($ls.Count -gt $maxN) { $maxN = $ls.Count }
                    }
                    $rh = $maxN * $lineH
                    if ($rh -lt $lineH) { $rh = $lineH }
                    if ($qrCol -ge 0 -and $rh -lt ($qrSize + 4)) { $rh = $qrSize + 4 }
                    # 本页至少画一行(否则单行比整页还高时会一直换页 = 死循环),之后装不下就换页
                    if ($usedH -gt 0 -and (($usedH + $rh) -gt $limit)) { break }
                    [void]$plan.Add(@{ h = $rh; lines = $cellLines })
                    $usedH = $usedH + $rh
                    $scan = $scan + 1
                }
            }
            $bodyH = $usedH
            if ($colCount -le 0) { $scan = $allRows.Count }   # 没有列 = 没有表格,别在这儿空转

            if ($colCount -gt 0) {
                # ⑤ 画线:外框 + 表头下沿 + 每行下沿 + 每列竖线(1.2px 纯黑,与 Send-MixSheetToPrinter 一致)
                $tableH = $headH + $bodyH
                $tableBottom = $bodyTop + $bodyH
                $g.DrawRectangle($pen, $x0, $headTop, $availW, $tableH)
                for ($ci = 1; $ci -lt $colCount; $ci++) {
                    $g.DrawLine($pen, $colX[$ci], $headTop, $colX[$ci], $tableBottom)
                }
                $g.DrawLine($pen, $x0, $bodyTop, $x1, $bodyTop)
                $yy = $bodyTop
                foreach ($p in $plan) {
                    $yy = $yy + [int]$p.h
                    $g.DrawLine($pen, $x0, $yy, $x1, $yy)
                }

                # ⑥ 表头行:8.5pt 粗体、居中;标题比列宽就折两行
                for ($ci = 0; $ci -lt $colCount; $ci++) {
                    $ht = & $cellVal $cols[$ci] '标题'
                    if (-not $ht) { continue }
                    $av = [double]($colW[$ci] - ($padX * 2))
                    if ($av -lt 10) { $av = 10 }
                    $ls = @(Get-CellLines $g $ht $fontHead $av 2)
                    if ($ls.Count -lt 1) { $ls = @('') }
                    $bh = $ls.Count * 12
                    $ty = $headTop + (($headH - $bh) / 2)
                    foreach ($ln in $ls) {
                        $rect = New-Object System.Drawing.RectangleF(($colX[$ci] + $padX), $ty, $av, 12)
                        $g.DrawString([string]$ln, $fontHead, $black, $rect, $fmtC)
                        $ty = $ty + 12
                    }
                }

                # ⑦ 数据行:每格按列宽折行、同一行内垂直居中;对齐按 列[].对齐(center/right/left)
                $ry = $bodyTop
                for ($pi = 0; $pi -lt $plan.Count; $pi++) {
                    $p = $plan[$pi]
                    $rh = [int]$p.h
                    $cellLines = $p.lines
                    for ($ci = 0; $ci -lt $colCount; $ci++) {
                        if ($ci -eq $qrCol) {
                            $dataUrl = & $cellVal $allRows[($rowIdx + $pi)] '二维码图'
                            if ($dataUrl) {
                                $bytes = [Convert]::FromBase64String(($dataUrl -replace '^data:image/png;base64,', ''))
                                $ms = New-Object System.IO.MemoryStream(,$bytes)
                                $img = $null
                                $mode = $g.InterpolationMode
                                try {
                                    $img = [System.Drawing.Image]::FromStream($ms)
                                    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
                                    $qx = $colX[$ci] + ($colW[$ci] - $qrSize) / 2
                                    $qy = $ry + ($rh - $qrSize) / 2
                                    $g.DrawImage($img, [single]$qx, [single]$qy, [single]$qrSize, [single]$qrSize)
                                } finally {
                                    $g.InterpolationMode = $mode
                                    if ($img) { $img.Dispose() }
                                    $ms.Dispose()
                                }
                            }
                            continue
                        }
                        $ls = @($cellLines[$ci])
                        if ($ls.Count -lt 1) { continue }
                        $av = [double]($colW[$ci] - ($padX * 2))
                        if ($av -lt 10) { $av = 10 }
                        $al = ([string](& $cellVal $cols[$ci] '对齐')).Trim().ToLower()
                        $fmt = $fmtL
                        if ($al -eq 'center') { $fmt = $fmtC }
                        if ($al -eq 'right') { $fmt = $fmtR }
                        $bh = $ls.Count * $lineH
                        $ty = $ry + (($rh - $bh) / 2)
                        foreach ($ln in $ls) {
                            $rect = New-Object System.Drawing.RectangleF(($colX[$ci] + $padX), $ty, $av, $lineH)
                            $g.DrawString([string]$ln, $fontCell, $black, $rect, $fmt)
                            $ty = $ty + $lineH
                        }
                    }
                    $ry = $ry + $rh
                }
            }

            # ⑧ 游标推进:画过的行才 +1(不漏行、不重行);还有没画完的就续一页
            $script:tblRowIdx = $scan
            if ($scan -lt $allRows.Count) { $e.HasMorePages = $true }

            $pen.Dispose(); $fmtL.Dispose(); $fmtC.Dispose(); $fmtR.Dispose()
            $fontTitle.Dispose(); $fontHead.Dispose(); $fontCell.Dispose(); $fontLabel.Dispose(); $fontSmall.Dispose()
        } catch {
            Say "[绘制失败] $($_.Exception.Message)" 'Red'
            Say "  堆栈: $($_.ScriptStackTrace)" 'DarkYellow'
            throw
        }
    })
    $doc.Print()
}

function Send-JobSheet {
    <#
      一张打印任务的出纸分发器(2026-11-18):
        · 任务带 `纸面`(整张单的抬头数据)⇒ 走**专用纸表**(目前只有混料单《成型配料记录》A4 横);
        · 否则 ⇒ 还是原来的「生产领料单」版式(210×148 中一刀横,列头/部门标签/签名可覆盖)。
      三个调用点(Pdf / Printer / Auto)都从这里出去,免得再一次"改了 pdf 忘了真打印机"。
    #>
    param(
        [string]$Title, [string]$WoNo, [int]$WoLine, [string]$ProductName, [string]$Spec,
        [string]$QrText, [string]$QrImage, [string]$OutNo, [string]$Dept, [string]$PrintDate,
        [array]$Rows, [string]$Paper, $Sheet = $null,
        [string]$PdfPath = '', [string]$PrinterName = ''
    )
    # 工单物料表(2026-12-11):纸面.版式 = A4_TABLE ⇒ A4「通用表格」
    # (组装物料表 / 混料物料表共用一份)。老的混料单《成型配料记录》没有 `版式` 字段,
    # 仍然走下面那条 Send-MixSheetToPrinter,一个字节不动。
    if ($null -ne $Sheet -and ([string]$Sheet.'版式') -eq 'A4_TABLE') {
        Send-TableSheetToPrinter -Sheet $Sheet -Rows $Rows -PdfPath $PdfPath -PrinterName $PrinterName
        return
    }
    if ($null -ne $Sheet) {
        Send-MixSheetToPrinter -Sheet $Sheet -Rows $Rows -PdfPath $PdfPath -PrinterName $PrinterName
        return
    }
    Send-LabelToPrinter -Title $Title -WoNo $WoNo -WoLine $WoLine -ProductName $ProductName `
                        -Spec $Spec -QrText $QrText -QrImage $QrImage -PdfPath $PdfPath -PrinterName $PrinterName `
                        -OutNo $OutNo -Dept $Dept -PrintDate $PrintDate -Rows $Rows -Paper $Paper
}

function Invoke-PrintJob {
    param($Job)

    $title    = [string]($Job.'标题');       if (-not $title)  { $title = '生产领料单' }
    $woNo     = [string]($Job.'工单号')
    $woLine   = [int]($Job.'工单行号')
    $product  = [string]($Job.'产品名称')
    $spec     = [string]($Job.'规格型号')
    $qrText   = [string]($Job.'二维码内容')
    $qrImage  = [string]($Job.'二维码图')
    # 纸面抬头与明细(2026-11-02):没有就留空,表格照画(纸表永远有格子)
    $outNo    = [string]($Job.'领料单号')
    $dept     = [string]($Job.'领料部门')
    $printDt  = [string]($Job.'打印日期')
    if (-not $printDt) { $printDt = (Get-Date -Format 'yyyy-MM-dd') }
    $rows     = @()
    if ($Job.'明细') { $rows = @($Job.'明细') }
    # 纸张(2026-11-05):由「自动打印」页按**每台电脑**配置,服务端派单时随任务下发(A5/A4)。
    # 缺省 A5(中一刀),与以前完全一致。
    $paper    = [string]($Job.'纸张')
    $printerN = [string]($Job.'printer')
    # 专用纸表(2026-11-18 第二轮):混料单 →《成型配料记录》横板 A4。服务端把整张单的抬头数据放在
    # `纸面` 里;有它就换版式,没有就还是领料单那套 —— 别的单据一个字节不受影响。
    $sheet = $null
    if ($Job.'纸面') { $sheet = $Job.'纸面' }
    # 半成品标识卡(2026-12-07):任务里带 `标签` 数组 ⇒ 一件一页打标识卡(不再走混料报表/领料单版式)。
    $labels = @()
    if ($Job.'标签') { $labels = @($Job.'标签') }
    if ($labels.Count -gt 0) {
        if (([string]$Job.'类型' -eq 'FINISH_LABEL') -ne [bool]$labels[0].'成品卡图') {
            throw '成品标签类型和图片不匹配'
        }
        if (-not $printerN) { $printerN = $Printer }
        $doSemi = {
            param([string]$pdfOut)
            Send-SemiLabelsToPrinter -Labels $labels -PdfPath $pdfOut -PrinterName $printerN
        }
        if ($Mode -eq 'Pdf') {
            if (-not (Test-Path $PdfDir)) { New-Item -ItemType Directory -Path $PdfDir -Force | Out-Null }
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
            $safe = ($outNo -replace '[^\w\-\.]', '_'); if (-not $safe) { $safe = 'semi' }
            $p = Join-Path $PdfDir ("$safe" + "_semi_$stamp.pdf")
            & $doSemi $p
            return @{ ok = $true; mode = 'pdf'; pdfPath = $p; pdfDir = $PdfDir; labels = $labels.Count }
        }
        & $doSemi ''
        return @{ ok = $true; mode = 'printer'; printer = $printerN; labels = $labels.Count }
    }
    # 🔴 无码单据(2026-11-18):「其他领料 / 其他退料 / 生产退料」这几张扫码单**纸上不打二维码**
    #   (用户口径「二维码也不用打了」),服务端入队时就把 二维码内容/二维码图 清空了
    #   (见 PrintStationController.NO_QR_TYPES);它们又都不挂工单号 ⇒ 以前这里直接
    #   throw '缺少打印内容' —— 现场表现就是「提交后自动打印 → 打印失败」,而且代理回执里
    #   没带原因,面板上只看到「失败」两个字(2026-11-18 用户报障就是这一条)。
    #   现在:没有码也照常出纸 —— 版式、明细、抬头一个都不变,只是左上角不画码框。
    if (-not $qrText -and -not $sheet -and $woNo) {
        $n = 1000 + [Math]::Max(1, $woLine)
        $qrText = "0@$woNo@$n"
    }
    if (-not $printerN) { $printerN = $Printer }
    if (-not $printerN) { $printerN = Get-SystemPrinterName }

    # 落 PDF 的公共动作(Printer 模式失败后也复用它做兜底)
    # 文件名优先用「工单号_行号」;没有工单号的扫码单(其他领料/其他退料/混料)改用单号,
    # 否则一堆都叫 label_L0_*.pdf,现场根本分不清是哪张。
    $doPdf = {
        if (-not (Test-Path $PdfDir)) { New-Item -ItemType Directory -Path $PdfDir -Force | Out-Null }
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
        $safeWo = ($woNo -replace '[^\w\-\.]', '_')
        if (-not $safeWo) { $safeWo = ($outNo -replace '[^\w\-\.]', '_') }
        if (-not $safeWo) { $safeWo = 'label' }
        $name = "$safeWo" + "_L$woLine" + "_$stamp.pdf"
        $path = Join-Path $PdfDir $name
        Send-JobSheet -Title $title -WoNo $woNo -WoLine $woLine -ProductName $product `
                      -Spec $spec -QrText $qrText -QrImage $qrImage -PdfPath $path `
                      -OutNo $outNo -Dept $dept -PrintDate $printDt -Rows $rows -Paper $paper -Sheet $sheet
        return $path
    }

    # ── Pdf 模式:不出纸,只落 PDF 文件 ──────────────────────────────
    # 文件名用「工单号_行号_时间戳」:ASCII 安全(工单号本身是 GD-/LL- 这种),
    # 不用中文/空格,免得到 Windows 路径或后续脚本里出转义问题。
    if ($Mode -eq 'Pdf') {
        $pdfPath = & $doPdf
        return @{ ok = $true; mode = 'pdf'; pdfPath = $pdfPath; pdfDir = $PdfDir }
    }

    # ── Printer 模式:真出纸 ────────────────────────────────────────
    if ($Mode -eq 'Printer') {
        Send-JobSheet -Title $title -WoNo $woNo -WoLine $woLine -ProductName $product `
                      -Spec $spec -QrText $qrText -QrImage $qrImage -PrinterName $printerN `
                      -OutNo $outNo -Dept $dept -PrintDate $printDt -Rows $rows -Paper $paper -Sheet $sheet
        return @{ ok = $true; mode = 'printer'; printer = $printerN }
    }

    # ── Auto(默认):有**真打印机**就出纸,否则/失败就落 PDF 兜底 ──────────
    # 用户口径(2026-11-01):「打印机和 pdf 可以实现切换(没链接打印机的话,pdf 是兜底)」。
    # 判"能不能打"两条:① 排除虚拟打印机(PDF/XPS/OneNote/Fax,它们不落纸);
    # ② 真打一次,失败(离线/缺纸/驱动报错)也降级 —— 现场不会"点了没反应"。
    try {
        # 先按系统清单核对配置名(忽略 (副本 N)),对不上就换可用真机
        $real = Resolve-PrinterName $printerN
        if (-not $real) { $real = Get-RealPrinterName -Prefer '' }
        if ($real -and $printerN -and $real -ne $printerN) { Say ("[打印机] 配置的「{0}」不在系统里,改用「{1}」" -f $printerN, $real) 'Yellow' }
        if (-not $real) {
            Say '[兜底] 本机没有可用打印机,改落 PDF' 'Yellow'
            $pdfPath = & $doPdf
            return @{ ok = $true; mode = 'pdf'; pdfPath = $pdfPath; pdfDir = $PdfDir; fallback = 'no-printer' }
        }
        Send-JobSheet -Title $title -WoNo $woNo -WoLine $woLine -ProductName $product `
                      -Spec $spec -QrText $qrText -QrImage $qrImage -PrinterName $real `
                      -OutNo $outNo -Dept $dept -PrintDate $printDt -Rows $rows -Paper $paper -Sheet $sheet
        return @{ ok = $true; mode = 'printer'; printer = $real }
    } catch {
        $why = $_.Exception.Message
        Say "[兜底] 打印失败,改落 PDF:$why" 'Yellow'
        $pdfPath = & $doPdf
        return @{ ok = $true; mode = 'pdf'; pdfPath = $pdfPath; pdfDir = $PdfDir; fallback = $why }
    }
}

function Write-JsonResponse {
    param($Response, $Object, [int]$Status = 200)
    $Response.StatusCode = $Status
    $Response.ContentType = 'application/json; charset=utf-8'
    $body = $Object | ConvertTo-Json -Compress
    $buf = [System.Text.Encoding]::UTF8.GetBytes($body)
    $Response.OutputStream.Write($buf, 0, $buf.Length)
}

# ── HTTP 服务 ─────────────────────────────────────────────────────

$listener = New-Object System.Net.HttpListener
$prefix = "http://127.0.0.1:$Port/"
$listener.Prefixes.Add($prefix)

try {
    $listener.Start()
} catch {
    Say "[FAIL] 端口 $Port 起不来(被占用或权限不足):$($_.Exception.Message)" 'Red'
    Say '       可能已有一个代理在跑;如需换端口,同时改 src/business/printStation.js 的 AGENT_URL。'
    exit 1
}
# ══════════════════════════════════════════════════════════════════════
# 🔴 2026-11-03 「代理主动去服务器拉任务」—— 绕开浏览器的 localhost 限制
# ══════════════════════════════════════════════════════════════════════
# 为什么必须这么做:系统上服务器后,页面地址是**公网 HTTP**(如 http://36.140.66.163:8090),
#   而代理在 127.0.0.1。Chrome 对这种组合的报错是:
#     "The request client is not a secure context and the resource is in
#      more-private address space `loopback`"
#   —— 连 CORS 预检都不发,直接拒。补 PNA 头也没用,因为卡在"非安全上下文"这一关。
#   ⇒ 与其跟浏览器较劲,不如让代理**自己**登录服务器、轮询 /pending、打印、回 /ack。
#     浏览器页面那套(点开关、看队列)仍然保留,只是不再承担"取任务"的职责。
#
# 用法:powershell -File print-agent.ps1 -Server http://36.140.66.163:8090 -User admin -Pass 密码 -Station 一车间打印点
#   给了 -Server 才会启动轮询;不给则维持原来"等页面推任务"的模式。
if ($Server) {
    $srvBase = $Server.TrimEnd('/')
    $compatForJob = Join-Path $script:HereDir 'compat-ps2.ps1'
    # 🔴 2026-11-16:轮询作业原来把所有输出 Write-Output 到作业流(没人读)⇒ agent.log 里
    #   看不到任何轮询痕迹,现场无法判断"是代理掉了,还是只是没任务"。改成写同一个 agent.log;
    #   另写一个 poll-heartbeat.txt(每轮刷新),给 watchdog.ps1 判断"轮询作业是不是死了"。
    $script:HbFile = Join-Path $script:HereDir 'poll-heartbeat.txt'
    $pollArgs = @($compatForJob, $srvBase, $User, $Pass, $Factory, $Station, $Port, $Mode, $PdfDir, $Printer, $script:SayLog, $script:HbFile, [bool]$script:UseSystemProxy)
    $script:pollJob = Start-Job -ScriptBlock {
        param($Cmp, $Srv, $Usr, $Pwd, $Fac, $Sta, $AgentPort, $ModeX, $PdfDirX, $PrinterX, $LogX, $HbX, $UseSysProxy)
        if ($PSVersionTable.PSVersion.Major -lt 3) { . $Cmp }
        # 🔴 2026-12-07:轮询跑在 Start-Job 的**独立进程**里,主进程设的 DefaultWebProxy 带不过来 ⇒
#   子进程仍按 IE 系统代理走,实测重启后 18:03:25 又报 (502) 错误的网关。这里再设一次(同口径)。
if (-not $UseSysProxy) {
    try {
        [System.Net.WebRequest]::DefaultWebProxy = New-Object System.Net.WebProxy
        Add-Content -LiteralPath $LogX -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' [网络] 轮询作业已绕过系统代理:直连 MES 服务器') -Encoding UTF8 -ErrorAction SilentlyContinue
    } catch { }
}
# 作业里的日志:直接追加到代理的 agent.log(带时间戳),不再丢进没人读的作业流
        function JobLog {
            param([string]$T)
            try { Add-Content -LiteralPath $LogX -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $T) -Encoding UTF8 -ErrorAction SilentlyContinue } catch { }
        }
        # 轮询心跳文件:每轮刷新一次(mtime 就是"轮询还活着"的证据)
        function Touch-Hb {
            try { [System.IO.File]::WriteAllText($HbX, (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) } catch { }
        }
        # ⚠ 全部走 Invoke-WebRequest + 手动 UTF-8 解码,不用 Invoke-RestMethod ——
        #   实测 PS 5.1 的 Invoke-RestMethod 会把 JSON 响应按 Latin1 解,中文键名全变乱码
        #   ("二维码内容" → "äºç»´ç å å®¹"),后面 $task.'二维码内容' 就永远取不到值,
        #   症状是代理报「缺少打印内容(二维码内容与工单号都为空)」。
        $base = "$Srv/api"
        function Read-Utf8Json($resp) {
            $buf = $resp.RawContentStream.ToArray()
            return ([System.Text.Encoding]::UTF8.GetString($buf) | ConvertFrom-Json)
        }
        # 🔴 2026-12-02 现场「面板永远离线、本地一切正常」的根因(Win7 + PowerShell 2.0 专属):
        #   compat-ps2.ps1 的 Invoke-WebRequestCompat 故意把 4xx/5xx 也当**正常响应**返回
        #   (为了读 /print 的错误文本),所以令牌过期后服务器回的 403 既不抛异常、响应体里也没有
        #   data 字段 ⇒ $pend.data.task 取到 $null,代理以为"这轮没任务",**不打日志、不重登**。
        #   结果:每 4 秒空转一次 403,poll-heartbeat.txt 照刷 ⇒ 面板离线但 /health 全绿、
        #   守护任务也认为正常。服务器侧更致命:401/403 在 Security 就被拦下,heartbeat() 根本
        #   没执行 ⇒ 站点从未登记。24 小时令牌一到期就必然踩到(2026-12-02 08:25 实例)。
        #   ⇒ 这里自己判状态码,把 4xx 变回异常,交给下面现成的"重新登录"分支。
        function Assert-HttpOk($r) {
            $code = 0
            if ($r -and $r.PSObject.Properties['StatusCode']) { $code = [int]$r.StatusCode }
            if ($code -ge 400) {
                $txt = ''
                try { $txt = [string]$r.Content } catch { }
                if ($txt.Length -gt 200) { $txt = $txt.Substring(0, 200) }
                throw "HTTP $code 未授权/服务端拒绝: $txt"
            }
        }
        function Api-Get($url, $headers) {
            $r = Invoke-WebRequest -Uri $url -Headers $headers -UseBasicParsing -TimeoutSec 30
            Assert-HttpOk $r
            return Read-Utf8Json $r
        }
        function Api-Post($url, $headers, $obj, $timeout) {
            $bytes = [System.Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json -Depth 8 -Compress))
            $r = Invoke-WebRequest -Uri $url -Method Post -Headers $headers -Body $bytes `
                 -ContentType 'application/json; charset=utf-8' -UseBasicParsing -TimeoutSec $timeout
            Assert-HttpOk $r
            return Read-Utf8Json $r
        }
        function Login-Once {
            $o = @{ userName = $Usr; password = $Pwd; factory = $Fac }
            $r = Api-Post "$base/auth/login" @{} $o 30
            return $r.data.token
        }
        $token = ''
        $loginErr = 0
        while (-not $token) {
            try { $token = Login-Once; JobLog "[轮询] 已登录 $Srv(站点:$Sta)"; if ($loginErr -gt 0) { JobLog "[轮询] 登录已恢复正常(之前失败 $loginErr 次)" } }
            catch {
                $loginErr++
                # 每 6 次(约 1 分钟)记一行,免得断网时把 agent.log 刷爆
                if ($loginErr -eq 1 -or ($loginErr % 6) -eq 0) { JobLog "[轮询] 登录失败(第 $loginErr 次,10 秒后重试): $($_.Exception.Message)" }
                Start-Sleep -Seconds 10
            }
        }
        # 站点名要进 URL 查询串。Win7 的 CLR 2.0(.NET 2.0/3.5)上 [uri]::EscapeDataString
        # 不一定存在(2026-11-18 兼容收口)⇒ 先试 .NET 原生(PS3+ 上行为一字不变),
        # 没有就按 RFC3986 自己转义;对「仓库」「打印机-01」这类站点名,两者输出一致。
        function Url-Encode {
            param([string]$Text)
            if (-not $Text) { return '' }
            try { return [uri]::EscapeDataString($Text) } catch { }
            $sb = New-Object System.Text.StringBuilder
            foreach ($by in [System.Text.Encoding]::UTF8.GetBytes($Text)) {
                $plain = (($by -ge 65 -and $by -le 90) -or ($by -ge 97 -and $by -le 122) -or
                          ($by -ge 48 -and $by -le 57) -or $by -eq 45 -or $by -eq 46 -or $by -eq 95 -or $by -eq 126)
                if ($plain) { [void]$sb.Append([char]$by) } else { [void]$sb.Append(('%' + $by.ToString('X2'))) }
            }
            return $sb.ToString()
        }
        $st = Url-Encode $Sta
        $pollErr = 0
        $pollErrMsg = ''
        # 令牌 24 小时到期(jwt.expire-hours=24)⇒ 每 6 小时主动重登一次,不依赖"发现错误"
        $loginAt = Get-Date
        $lastRelogin = [datetime]::MinValue
        $reloginThrottleSec = 30
        JobLog "[轮询] 开始轮询(每 4 秒一次;站点:$Sta)"
        while ($true) {
            $did = $false
            try {
                Touch-Hb
                # 定期重登(6 小时):令牌 24 小时到期,到期后服务器回 403,心跳根本不会登记
                if (((Get-Date) - $loginAt).TotalHours -ge 6) {
                    try {
                        $token = Login-Once
                        $loginAt = Get-Date
                        JobLog '[轮询] 定期重新登录(每 6 小时,避免 24 小时令牌过期后静默离线)'
                    } catch { }
                }
                $hd = @{ Authorization = "Bearer $token" }
                $pend = Api-Get "$base/px/print/pending?station=$st&finishCard=1" $hd
                # 令牌失效时服务器在 Security 层就 403 了(不带 data)⇒ 必须显式判一次,
                # 否则 Win7/PS2 上会被当成"没有任务"一直空转(见 Assert-HttpOk 上方注释)
                if ($null -eq $pend -or $null -eq $pend.PSObject.Properties['data']) {
                    throw '响应里没有 data 字段,疑似未授权(令牌过期/被拒)'
                }
                if ($pollErr -gt 0) { JobLog "[轮询] 取任务恢复正常(之前连续失败 $pollErr 次)"; $pollErr = 0; $pollErrMsg = '' }
                if ($pend.data.task) {
                    $task = $pend.data.task
                    $did = $true
                    $pr = $null
                    # 🔴 2026-11-18 用户报障「打印失败」:以前失败时**不把原因回给服务器** ⇒
                    #   面板上只有「失败」两个字、yj_print_task.fail_reason 是空的,现场只能猜。
                    #   现在把真正的错误文本(含本机代理 /print 返回的 JSON error)一起回执。
                    $failMsg = ''
                    try { $pr = Api-Post "http://127.0.0.1:$AgentPort/print" @{} $task 180 }
                    catch {
                        $failMsg = $_.Exception.Message
                        # Invoke-WebRequest 把 500 的响应体放在 ErrorDetails 里(代理的 /print 返回 {ok:false,error:'…'})
                        try {
                            $bodyTxt = ''
                            if ($_.ErrorDetails) { $bodyTxt = [string]$_.ErrorDetails.Message }
                            if ($bodyTxt) {
                                try {
                                    $oj = ConvertFrom-Json $bodyTxt
                                    if ($oj.error) { $failMsg = [string]$oj.error }
                                } catch { $failMsg = $bodyTxt }
                            }
                        } catch { }
                        JobLog "[轮询] 本机打印失败(id=$($task.id)): $failMsg"
                    }
                    if ($pr -and -not $pr.ok -and -not $failMsg) { $failMsg = [string]$pr.error }
                    if (-not $failMsg -and -not $pr) { $failMsg = '本机打印代理没有返回结果(可能已退出)' }
                    $ack = @{
                        taskId = $task.id
                        ok = [bool]($pr -and $pr.ok)
                        error = $failMsg
                        printer = $(if ($pr) { [string]$pr.printer } else { '' })
                        类型 = [string]$task.类型
                        标题 = [string]$task.标题
                        领料单号 = [string]$task.领料单号
                        工单号 = [string]$task.工单号
                        工单行号 = [int]$task.工单行号
                        发起人 = [string]$task.发起人
                    }
                    try {
                        Api-Post "$base/px/print/ack" $hd $ack 30 | Out-Null
                        JobLog "[轮询] 任务 $($task.id) 完成 → $(if ($pr -and $pr.ok) { $pr.mode } else { '失败:' + $failMsg })"
                    } catch { JobLog "[轮询] 回执失败: $($_.Exception.Message)" }
                }
            } catch {
                $msg = "$($_.Exception.Message)"
                if ($msg -match '401|403|未授权|Forbidden') {
                    # 30 秒内只试一次重登:登录也不通时别把 agent.log 每 4 秒刷一行
                    if (((Get-Date) - $lastRelogin).TotalSeconds -ge $reloginThrottleSec) {
                        $lastRelogin = Get-Date
                        JobLog '[轮询] token 过期/权限不足,重新登录'
                        try { $token = Login-Once; $loginAt = Get-Date; JobLog '[轮询] token 已刷新' }
                        catch { JobLog "[轮询] 重新登录失败: $($_.Exception.Message)" }
                    }
                } else {
                    $pollErr++
                    # 同样的错只记第一次和每 30 次(约 2 分钟)一条:断网时日志仍可读
                    if ($msg -ne $pollErrMsg -or ($pollErr % 30) -eq 0) {
                        JobLog "[轮询] 取任务失败(连续第 $pollErr 次): $msg"
                        $pollErrMsg = $msg
                    }
                }
            }
            # 🔴 2026-11-06 用户口径「多单生成没有连续打印」:一批 9 张单以前要 9×4 秒才轮到底。
            #   改法:刚打完一张就**立刻取下一张**(不再固定睡 4 秒);队列空了才等 4 秒。
            if ($did) { Start-Sleep -Milliseconds 300 } else { Start-Sleep -Seconds 4 }
        }
    } -ArgumentList $pollArgs
    Say "[轮询] 已启动:每 4 秒去 $srvBase 拉一次任务(站点:$Station)" 'Cyan'
    Say '[轮询] 这个模式下**不需要**浏览器页面开着;页面只用来开关/看队列。' 'DarkGray'
} else {
    # 🔴 2026-11-16:这是最隐蔽的一种"掉" —— 进程活着、/health 正常、面板上却永远是离线。
    #   原因:2026-11-10 起自启只传 -File,参数全在 print-agent.config.json;
    #   配置丢了/被搬走/被改名 ⇒ 没有 -Server ⇒ 谁也不会来取任务,而且**没有任何报错**。
    Say '[WARN] 没有服务器地址:本代理不会自己去拉任务,只能由页面推任务(面板上会一直显示离线)' 'Yellow'
    Say '       修法:在这个文件夹里重新双击「安装.bat」(会写回 print-agent.config.json 与开机自启)' 'Yellow'
}


$defaultPrinter = Get-SystemPrinterName
# 配置的打印机名可能已失效(现场 "…(副本 1)" 被删,打印报「已删除指定的打印机。」)
$resolvedStartup = Resolve-PrinterName $Printer
if ($Printer -and -not $resolvedStartup) {
    Say ("[打印机] 配置的「{0}」在这台电脑上不存在,打印时会自动改用可用打印机" -f $Printer) 'Yellow'
    foreach ($n in (Get-InstalledPrinterNames)) { Say ("          可选: " + $n) 'DarkGray' }
}
$effective = if ($resolvedStartup) { $resolvedStartup } elseif ($Printer) { $Printer + '(未找到!)' } elseif ($defaultPrinter) { "$defaultPrinter(系统默认)" } else { '(未检测到默认打印机!)' }
Say ''
Say '════════════════════════════════════════════════════════' 'Cyan'
Say " YINJIA-MES 本地打印代理 v$AgentVersion" 'Cyan'
Say " 监听: $prefix" 'Green'
Say " 打印机: $effective"
Say ' 按 Ctrl+C 退出' 'DarkGray'
Say '════════════════════════════════════════════════════════' 'Cyan'
Say ''

$loopErr = 0
try {
    while ($true) {
        # 🔴 2026-11-16:GetContext 抛一次异常(网络栈重置/RDP 重连/会话切换/http.sys 抽风),
        #   旧版会顺着 finally 收尾 → 整个代理进程退出 → 面板离线、再也不出纸,**没有任何人重启它**。
        #   现在:单次异常只记一行 + 重建监听器continue;连续 20 次才放弃,交给 watchdog.ps1 拉起。
        try {
            if (-not $listener.IsListening) { throw 'listener 已停止' }
            $ctx = $listener.GetContext()      # 阻塞等请求
        } catch {
            $loopErr++
            Say "[监听] 接收请求出错(连续第 $loopErr 次):$($_.Exception.Message)" 'Yellow'
            if ($loopErr -ge 20) { throw }
            try {
                if (-not $listener.IsListening) {
                    try { $listener.Close() } catch { }
                    $listener = New-Object System.Net.HttpListener
                    $listener.Prefixes.Add($prefix)
                    $listener.Start()
                    Say '[监听] 已重建监听器' 'Cyan'
                }
            } catch {
                Say "[监听] 重建监听器失败:$($_.Exception.Message)" 'Red'
            }
            Start-Sleep -Seconds 1
            continue
        }
        $loopErr = 0
        $req = $ctx.Request
        $res = $ctx.Response
        # 网页与本机代理不同源 ⇒ 必须放 CORS,否则 fetch 被浏览器拦掉
        $origin = $req.Headers['Origin']
        if ($origin) { $res.Headers.Add('Access-Control-Allow-Origin', $origin) }
        else { $res.Headers.Add('Access-Control-Allow-Origin', '*') }
        $res.Headers.Add('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
        # 🔴 2026-11-03 关键:页面开在**服务器地址**上(http://36.140.66.163:8090)时,
        #   浏览器把它当"公网页面",而代理在 127.0.0.1 —— 这属于 Chrome 的
        #   Private Network Access:公网→本机的请求**必须**由本机服务显式许可,
        #   否则 fetch 直接被拦,页面永远显示「代理未连接」(实测就是这个原因)。
        #   许可方式 = 响应里带 Access-Control-Allow-Private-Network: true。
        $res.Headers.Add('Access-Control-Allow-Headers', 'Content-Type, Access-Control-Request-Private-Network')
        $res.Headers.Add('Access-Control-Allow-Private-Network', 'true')
        $res.Headers.Add('Access-Control-Max-Age', '600')

        try {
            $path = $req.Url.AbsolutePath

            if ($req.HttpMethod -eq 'OPTIONS') {
                $res.StatusCode = 204
            }
            elseif ($req.HttpMethod -eq 'GET' -and $path -eq '/health') {
                # mode 让网页知道这台代理现在是"真出纸"还是"落 PDF"
                # 2026-11-16 加 server/station/poll:watchdog 与本机排障靠这几个字段判断
                #   "进程活着但轮询已经停了"(最隐蔽的掉线),别删。
                $pollOn = $false
                try { $pollOn = [bool]($script:pollJob -and $script:pollJob.State -eq 'Running') } catch { }
                Write-JsonResponse $res @{ ok = $true; version = $AgentVersion; mode = $Mode; printer = $effective;
                    pdfDir = $PdfDir; server = $Server; station = $Station; poll = $pollOn }
            }
            elseif ($path -eq '/config') {
                # 运行时配置(2026-11-01):让网页能改**出纸方式**和 **PDF 存放目录**,
                # 不用去动命令行参数、也不用重启代理。改完立即生效,但**不写注册表** ——
                # 开机自启仍按当初 -Install 时的那套参数,避免网页误改把自启搞乱。
                if ($req.HttpMethod -eq 'GET') {
                    Write-JsonResponse $res @{ ok = $true; mode = $Mode; pdfDir = $PdfDir; printer = $effective }
                } else {
                    $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
                    $raw = $reader.ReadToEnd()
                    $reader.Close()
                    $cfg = $raw | ConvertFrom-Json
                    if ($cfg.PSObject.Properties.Name -contains 'mode') {
                        $m = [string]$cfg.mode
                        if (@('Auto', 'Printer', 'Pdf') -contains $m) { $script:Mode = $m }
                    }
                    if ($cfg.PSObject.Properties.Name -contains 'pdfDir') {
                        $d = [string]$cfg.pdfDir
                        if ($d) {
                            if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
                            $script:PdfDir = $d
                        } else {
                            # 传空 = 还原脚本默认目录(不能让"清空"变成"什么都不做",那样清不掉)
                            $script:PdfDir = Join-Path (Split-Path -Parent $ScriptPath) 'print-out'
                        }
                    }
                    Write-JsonResponse $res @{ ok = $true; mode = $Mode; pdfDir = $PdfDir; printer = $effective }
                    Say "[配置] mode=$Mode pdfDir=$PdfDir" 'Cyan'
                }
            }
            elseif ($req.HttpMethod -eq 'POST' -and $path -eq '/print') {
                $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
                $raw = $reader.ReadToEnd()
                $reader.Close()
                $job = $raw | ConvertFrom-Json
                $r = Invoke-PrintJob -Job $job
                Write-JsonResponse $res @{ ok = $true; mode = $r.mode; printer = $r.printer; pdfPath = $r.pdfPath }
                # 日志里认单:扫码单没有工单号(其他领料/其他退料/混料),退回用单号 ——
                # 否则日志永远是一串「[打印]  #0 -> …」,出了事查不出是哪张单(2026-11-18 实测就是这样)
                $jobNo = [string]$job.'工单号'
                if (-not $jobNo) { $jobNo = [string]$job.'领料单号' }
                $jobLn = [string]$job.'工单行号'
                if ($jobLn -and $jobLn -ne '0') { $jobNo = $jobNo + ' #' + $jobLn }
                if ($r.mode -eq 'pdf') {
                    Say "[PDF ] $jobNo -> $($r.pdfPath)" 'Cyan'
                } else {
                    Say "[打印] $jobNo -> $($r.printer)" 'Green'
                }
            }
            elseif ($req.HttpMethod -eq 'POST' -and $path -eq '/test') {
                $r = Invoke-PrintJob -Job (New-Object PSObject -Property @{
                    标题 = '打印代理测试'
                    工单号 = 'TEST-0001'
                    工单行号 = 1
                    产品名称 = '测试标签'
                    规格型号 = '75x100mm'
                    二维码内容 = '0@TEST-0001@1001'
                })
                Write-JsonResponse $res @{ ok = $true; mode = $r.mode; printer = $r.printer; pdfPath = $r.pdfPath }
                if ($r.mode -eq 'pdf') { Say "[测试] 已生成测试 PDF: $($r.pdfPath)" 'Yellow' }
                else { Say '[测试] 已发送一张测试标签' 'Yellow' }
            }
            else {
                Write-JsonResponse $res @{ ok = $false; error = 'not found' } 404
            }
        } catch {
            # 单次打印失败不影响代理继续跑:把错误回给网页,让人在界面上看得见
            Say "[错误] $($_.Exception.Message)" 'Red'
            try { Write-JsonResponse $res @{ ok = $false; error = $_.Exception.Message } 500 } catch { }
        } finally {
            try { $res.Close() } catch { }
        }
    }
} finally {
    try { $listener.Stop(); $listener.Close() } catch { }
    Say ''
    Say '代理已停止。' 'DarkGray'
}
