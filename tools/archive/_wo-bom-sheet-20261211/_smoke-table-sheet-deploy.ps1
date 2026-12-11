$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
function Say { param([string]$Text = '', [string]$Color = '') Write-Host $Text }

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

function Send-TableSheetToPrinter {
    <#
      工单物料表 —— A4 纵向「通用表格」纸面(2026-12-11),组装物料表 / 混料物料表共用。

      为什么要单独一个函数(而不复用 Send-MixSheetToPrinter):
        · 《成型配料记录》是**固定 17 列**的纸样:列宽写死在代码里、A4 横打;
        · 「工单物料表」的列由服务端 `纸面.列` 下发(组装 8 列 / 混料 8 列,以后还可能增减),
          只给**相对权重** ⇒ 列宽必须现算,版面规则与那张固定纸根本不同;
        · 行高也不再固定:一格里的名称/规格/备注可能折成两三行,统一按「最大行数 × 14px」量出来,
          所以「每页固定 N 行」那种粗算法在这里一定漏行/重行 —— 换页只能靠「已经画到哪一行」的游标。

      版式(纸面契约见 docs/development/工单物料表扫码与打印-20261211.md 第一节 5):
        标题(居中,17pt 粗体,缺省「物料表」)
        抬头:两列网格(左列 x=40 / 右列 x=420),按 抬头[] 顺序从左到右、从上到下;
              标签 8.5pt + 值 9pt 画在同一行,值超宽用 Get-CellLines 折行;网格高度按实际占用累加
        身份行:`续页.左`(左端)/ `续页.右`(右对齐),8.5pt,每页都画,下沿 = 表格上边框
        表头行:列[].标题,按 列[].宽 的相对权重把可用宽 747px(827 - 左右各 40)分完,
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

    # A4 纵向:PaperKind 取法与同文件 Send-MixSheetToPrinter 一致,只把 Landscape 改成 false。
    # 左右边距 0 —— 版面几何自己算(可用宽 747 = 827 - 2*40)。
    try {
        $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.Kind -eq 'A4' } | Select-Object -First 1
        if (-not $ps) { $ps = $doc.PrinterSettings.PaperSizes | Where-Object { $_.PaperName -match 'A4' } | Select-Object -First 1 }
        if ($ps) { $doc.DefaultPageSettings.PaperSize = $ps }
        $doc.DefaultPageSettings.Landscape = $false
        $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
    } catch {
        Say ("[WARN] A4 纵版设置失败,按默认纸输出: {0}" -f $_.Exception.Message) 'Yellow'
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

            # ── 几何:A4 纵向 ≈ 827 × 1169(1/100 英寸);左右各 40 ⇒ 可用宽 747 ──
            $x0 = 40
            $availW = 747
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
                $gridX = @(40, 420)
                $gridW = @(360, 367)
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

            # ③ 列宽:按 列[].宽 的相对权重把 747 分完(取整,末列吃余数 ⇒ 正好铺满)
            $cols = @()
            if ($null -ne $sheet) {
                $sn3 = @($sheet.PSObject.Properties.Name)
                if ($sn3 -contains '列') { $cols = @($sheet.'列') }
            }
            $colCount = $cols.Count
            $weights = @()
            $wsum = 0
            for ($ci = 0; $ci -lt $colCount; $ci++) {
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

$ARCH = 'D:\workspace\yinjia\tools\archive\_wo-bom-sheet-20261211'
# ── 样例载荷(组装物料表 8 列 + 抬头 7 项 + 续页) ──────────────────────────
$columns = @(
  [pscustomobject]@{ '标题'='行序';     '键'='行序';     '宽'=5;  '对齐'='center' },
  [pscustomobject]@{ '标题'='子件编码'; '键'='子件编码'; '宽'=16; '对齐'='left' },
  [pscustomobject]@{ '标题'='子件名称'; '键'='子件名称'; '宽'=20; '对齐'='left' },
  [pscustomobject]@{ '标题'='子件规格'; '键'='子件规格'; '宽'=18; '对齐'='left' },
  [pscustomobject]@{ '标题'='计量单位'; '键'='计量单位'; '宽'=6;  '对齐'='center' },
  [pscustomobject]@{ '标题'='标准用量'; '键'='标准用量'; '宽'=8;  '对齐'='right' },
  [pscustomobject]@{ '标题'='损耗量';   '键'='损耗量';   '宽'=7;  '对齐'='right' },
  [pscustomobject]@{ '标题'='备注';     '键'='备注';     '宽'=12; '对齐'='left' }
)
$sheet = [pscustomobject]@{
  '版式' = 'A4_TABLE'
  '标题' = '组装物料表'
  '抬头' = @(
    [pscustomobject]@{ '标签'='工单号';   '值'='GD-2026-10-0229' },
    [pscustomobject]@{ '标签'='工单行号'; '值'='1' },
    [pscustomobject]@{ '标签'='产品编码'; '值'='C-95-43' },
    [pscustomobject]@{ '标签'='产品名称'; '值'='烧结钕铁硼磁钢组件' },
    [pscustomobject]@{ '标签'='产品规格'; '值'='80*35*184' },
    [pscustomobject]@{ '标签'='排产数量'; '值'='24' },
    [pscustomobject]@{ '标签'='清单来源'; '值'='标准BOM A-32-01_V0009 (V0009)' }
  )
  '续页' = [pscustomobject]@{ '左'='GD-2026-10-0229 #1'; '右'='C-95-43 烧结钕铁硼磁钢组件' }
  '列'   = $columns
}

function New-Rows {
  param([int]$n, [switch]$Long)
  $rows = @()
  for ($i = 1; $i -le $n; $i++) {
    $spec = '12.7*12.7*5.08'
    $memo = ''
    if ($Long) {
      $spec = '12.7*12.7*5.08mm 轴向充磁 镀镍层厚度>=15um 需过盐雾 48h'
      $memo = '与主料按 1:1 配比投入,烧结前需烘干 60度/2h,注意与批次 PL2611180001 分开码放,优先使用本批'
    }
    $rows += [pscustomobject]@{
      '行序'     = [string]$i
      '子件编码' = ('C-95-43-' + $i.ToString('000'))
      '子件名称' = '烧结钕铁硼磁钢 N35 镀镍'
      '子件规格' = $spec
      '计量单位' = 'PCS'
      '标准用量' = '2.0000'
      '损耗量'   = '0.0500'
      '备注'     = $memo
    }
  }
  return $rows
}

function Invoke-Case {
  param([string]$Name, [array]$Rows, [string]$Pdf)
  if (Test-Path -LiteralPath $Pdf) { Remove-Item -LiteralPath $Pdf -Force }
  $script:tblPage = 0
  $script:tblRowIdx = 0
  Send-TableSheetToPrinter -Sheet $sheet -Rows $Rows -PdfPath $Pdf
  $pages = [int]$script:tblPage
  $drawn = [int]$script:tblRowIdx
  $size = 0
  if (Test-Path -LiteralPath $Pdf) { $size = (Get-Item -LiteralPath $Pdf).Length }
  $pdfPages = 0
  if (Test-Path -LiteralPath $Pdf) {
    $raw = [System.Text.Encoding]::GetEncoding(28591).GetString([System.IO.File]::ReadAllBytes($Pdf))
    $pdfPages = ([regex]::Matches($raw, '/Type\s*/Page[^s]')).Count
  }
  '== {0}: rows={1} pages={2} drawnRowIdx={3} pdfBytes={4} pdfPageMarkers={5}' -f $Name, $Rows.Count, $pages, $drawn, $size, $pdfPages
}

Invoke-Case -Name 'asm-12(短文)'   -Rows (New-Rows -n 12)            -Pdf (Join-Path $ARCH '_test-asm.pdf')
Invoke-Case -Name 'asm-14(长文)'   -Rows (New-Rows -n 14 -Long)      -Pdf (Join-Path $ARCH '_test-asm-14rows.pdf')
Invoke-Case -Name 'asm-70(短文)'   -Rows (New-Rows -n 70)            -Pdf (Join-Path $ARCH '_test-asm-70rows.pdf')
