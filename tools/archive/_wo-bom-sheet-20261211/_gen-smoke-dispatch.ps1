# 生成「分发器回归」临时脚本:把两份代理里的 Send-JobSheet 原样抽出,
# 用桩函数记录它到底走了哪个出纸函数,验证:
#   ① 纸面.版式 = 'A4_TABLE'  ⇒ Send-TableSheetToPrinter(新纸面)
#   ② 纸面 没有 `版式`(老混料单)⇒ Send-MixSheetToPrinter(一个字节不动)
#   ③ 没有纸面 ⇒ Send-LabelToPrinter(领料单老版式)
$ErrorActionPreference = 'Stop'
$root = 'D:\workspace\yinjia'
$arch = Join-Path $root 'tools\archive\_wo-bom-sheet-20261211'

$stubs = @'
$ErrorActionPreference = 'Stop'
$script:calls = @()
function Send-MixSheetToPrinter {
    param($Sheet = $null, [array]$Rows = @(), [string]$PdfPath = '', [string]$PrinterName = '')
    $script:calls += 'MIX'
}
function Send-TableSheetToPrinter {
    param($Sheet = $null, [array]$Rows = @(), [string]$PdfPath = '', [string]$PrinterName = '')
    $script:calls += 'TABLE'
}
function Send-LabelToPrinter {
    param([string]$Title, [string]$WoNo, [int]$WoLine, [string]$ProductName, [string]$Spec,
          [string]$QrText, [string]$QrImage, [string]$PrinterName, [string]$PdfPath = '',
          [string]$QrImage2 = '', [string]$OutNo = '', [string]$Dept = '', [string]$PrintDate = '',
          [array]$Rows = @(), [string]$Paper = 'A5', [array]$Heads = @(), [string]$DeptLabel = '', [array]$Signs = @())
    $script:calls += 'LABEL'
}
'@

$cases = @'
$base = @{
    Title = 'T'; WoNo = 'GD-1'; WoLine = 1; ProductName = 'P'; Spec = 'S'
    QrText = ''; QrImage = ''; OutNo = ''; Dept = ''; PrintDate = '2026-12-11'
    Rows = @(); Paper = 'A5'
}
# ① 新纸面:A4_TABLE
$s1 = [pscustomobject]@{ '版式' = 'A4_TABLE'; '标题' = '组装物料表' }
Send-JobSheet @base -Sheet $s1
# ② 老混料单:没有 版式 字段
$s2 = [pscustomobject]@{ '标题' = '成型配料记录'; '序号' = '1' }
Send-JobSheet @base -Sheet $s2
# ③ 无纸面:领料单老版式
Send-JobSheet @base
'dispatch=' + ($script:calls -join ',')
'@

function Get-Block {
    param([string[]]$Lines, [string]$StartRe, [string]$EndRe)
    $s = -1; $en = -1
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        if ($s -lt 0 -and $Lines[$i] -match $StartRe) { $s = $i; continue }
        if ($s -ge 0 -and $Lines[$i] -match $EndRe) { $en = $i; break }
    }
    if ($s -lt 0) { throw "找不到起始:$StartRe" }
    if ($en -lt 0) { throw "找不到结束:$EndRe" }
    $out = @()
    for ($i = $s; $i -lt $en; $i++) { $out += $Lines[$i] }
    return ($out -join "`n")
}

foreach ($j in @(
    @{ Tag = 'deploy'; File = (Join-Path $root 'deploy\print-agent\print-agent.ps1') },
    @{ Tag = 'tools';  File = (Join-Path $root 'tools\printing\print-agent.ps1') }
)) {
    $lines = Get-Content -LiteralPath $j.File -Encoding UTF8
    $fn = Get-Block -Lines $lines -StartRe '^function Send-JobSheet \{' -EndRe '^function Invoke-PrintJob \{'
    $text = ($stubs.TrimEnd() + "`n`n" + $fn.TrimEnd() + "`n`n" + $cases.TrimEnd() + "`n")
    $text = (($text -replace "`r`n", "`n") -replace "`n", "`r`n")
    $out = Join-Path $arch ('_smoke-dispatch-' + $j.Tag + '.ps1')
    [System.IO.File]::WriteAllText($out, $text, (New-Object System.Text.UTF8Encoding($true)))
    "generated $out"
}
