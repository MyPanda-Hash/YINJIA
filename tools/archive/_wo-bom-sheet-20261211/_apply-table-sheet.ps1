# 把 Send-TableSheetToPrinter 插入两份打印代理,并在 Send-JobSheet 里加 A4_TABLE 分派。
# 仅本次任务用的一次性脚本(工具目录 tools/archive/_,随任务提交)。
# 写回一律 UTF-8 with BOM(仓库踩过"没 BOM 导致中文乱码")。
$ErrorActionPreference = 'Stop'

$root  = 'D:\workspace\yinjia'
$arch  = Join-Path $root 'tools\archive\_wo-bom-sheet-20261211'
$tpl   = Get-Content -LiteralPath (Join-Path $arch '_tableblock-template.txt') -Raw -Encoding UTF8

$pdfDeploy = @'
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
'@

$pdfTools = @'
    if ($PdfPath) {
        $pdfPrinter = 'Microsoft Print to PDF'
        $doc.PrinterSettings.PrinterName = $pdfPrinter
        if (-not $doc.PrinterSettings.IsValid) {
            throw "找不到虚拟打印机「$pdfPrinter」:请在 Windows「打印机和传真」里启用它(系统自带,可能被关掉了)"
        }
        $doc.PrinterSettings.PrintToFile = $true
        $doc.PrinterSettings.PrintFileName = $PdfPath
    } else {
        if ($PrinterName) { $doc.PrinterSettings.PrinterName = $PrinterName }
        if (-not $doc.PrinterSettings.IsValid) {
            throw "打印机不可用:[$PrinterName](检查打印机名称,或在网页里留空使用系统默认打印机)"
        }
    }
'@

$warnDeploy = '        Say ("[WARN] A4 纵版设置失败,按默认纸输出: {0}" -f $_.Exception.Message) ''Yellow'''
$warnTools  = '        Write-Host ("[WARN] A4 纵版设置失败,按默认纸输出: {0}" -f $_.Exception.Message) -ForegroundColor Yellow'

$failDeploy = @'
            Say "[绘制失败] $($_.Exception.Message)" 'Red'
            Say "  堆栈: $($_.ScriptStackTrace)" 'DarkYellow'
'@

$failTools = @'
            Write-Host "[绘制失败] $($_.Exception.Message)" -ForegroundColor Red
            Write-Host "  堆栈: $($_.ScriptStackTrace)" -ForegroundColor DarkYellow
'@

$oldDispatch = @'
    if ($null -ne $Sheet) {
        Send-MixSheetToPrinter -Sheet $Sheet -Rows $Rows -PdfPath $PdfPath -PrinterName $PrinterName
        return
    }
'@

$newDispatch = @'
    # 工单物料表(2026-12-11):纸面.版式 = A4_TABLE ⇒ A4 纵向「通用表格」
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
'@

$nl = "`r`n"
function Norm([string]$s) { return ($s -replace "`r`n", "`n") -replace "`n", $nl }
function Cut([string]$s) { return $s.Trim("`r", "`n") }

$targets = @(
    @{ File = (Join-Path $root 'deploy\print-agent\print-agent.ps1'); Tag = 'deploy'; Pdf = $pdfDeploy; Warn = $warnDeploy; Fail = $failDeploy },
    @{ File = (Join-Path $root 'tools\printing\print-agent.ps1');      Tag = 'tools';  Pdf = $pdfTools;  Warn = $warnTools;  Fail = $failTools }
)

foreach ($t in $targets) {
    $p = $t.File
    $text = [System.IO.File]::ReadAllText($p)
    if ($text.Contains('function Send-TableSheetToPrinter {')) { throw "已经改过了:$p" }

    $block = $tpl
    $block = $block.Replace('__PRINTER_SETUP__', (Cut $t.Pdf))
    $block = $block.Replace('__WARN_PAPER__', (Cut $t.Warn))
    $block = $block.Replace('__DRAW_FAIL__', (Cut $t.Fail))
    if ($block -match '__[A-Z_]+__') { throw "模板占位符没替换干净:$($Matches[0])" }
    # 模板用 LF,目标文件是 CRLF ⇒ 统一成目标换行
    $block = Norm $block

    # 放在 Send-JobSheet 之前(Send-SemiLabelsToPrinter 之后)
    $marker = "function Send-JobSheet {"
    $c = ([regex]::Matches($text, [regex]::Escape($marker))).Count
    if ($c -ne 1) { throw "Send-JobSheet 标记出现 $c 次:$p" }
    $idx = $text.IndexOf($marker)
    $text = $text.Substring(0, $idx) + $block.TrimEnd("`r", "`n") + $nl + $nl + $text.Substring($idx)

    # 纸面分派:A4_TABLE 放最前面,其余原样
    $oldN = Norm (Cut $oldDispatch)
    $c2 = ([regex]::Matches($text, [regex]::Escape($oldN))).Count
    if ($c2 -ne 1) { throw "Send-JobSheet 的纸面分支出现 $c2 次(应 1 次):$p" }
    $text = $text.Replace($oldN, (Norm (Cut $newDispatch)))

    # 备份(便于人工 diff;git 也能回退)
    $bak = Join-Path $arch ('_before-' + $t.Tag + '.ps1')
    [System.IO.File]::WriteAllText($bak, [System.IO.File]::ReadAllText($p), (New-Object System.Text.UTF8Encoding($true)))

    [System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($true)))
    "OK  $p"
}
