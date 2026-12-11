# 生成两份「真出纸」临时验证脚本:把各自代理里的 Get-CellLines / 打印机辅助 / Send-TableSheetToPrinter
# **原样抽出**拼成独立脚本(不手抄,保证测的就是文件里的代码),再用 Windows PowerShell 5.1 跑。
$ErrorActionPreference = 'Stop'
$root = 'D:\workspace\yinjia'
$arch = Join-Path $root 'tools\archive\_wo-bom-sheet-20261211'

$driver = @'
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
'@

$head = @'
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
function Say { param([string]$Text = '', [string]$Color = '') Write-Host $Text }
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

$jobs = @(
    @{ Tag = 'deploy'; File = (Join-Path $root 'deploy\print-agent\print-agent.ps1');
       HelpersStart = '^function Get-InstalledPrinterNames \{'; HelpersEnd = '^function Send-LabelToPrinter \{' },
    @{ Tag = 'tools';  File = (Join-Path $root 'tools\printing\print-agent.ps1');
       HelpersStart = '^function Get-CellLines \{';            HelpersEnd = '^function Send-LabelToPrinter \{' }
)

foreach ($j in $jobs) {
    $lines = Get-Content -LiteralPath $j.File -Encoding UTF8
    $helpers = Get-Block -Lines $lines -StartRe $j.HelpersStart -EndRe $j.HelpersEnd
    $fn = Get-Block -Lines $lines -StartRe '^function Send-TableSheetToPrinter \{' -EndRe '^function Send-JobSheet \{'
    $fn = $fn.TrimEnd("`n")
    $text = ($head.TrimEnd() + "`n`n" + $helpers + "`n`n" + $fn + "`n`n" + "`$ARCH = '$arch'`n" + $driver.TrimEnd() + "`n")
    $text = ($text -replace "`r`n", "`n") -replace "`n", "`r`n"
    $out = Join-Path $arch ('_smoke-table-sheet-' + $j.Tag + '.ps1')
    [System.IO.File]::WriteAllText($out, $text, (New-Object System.Text.UTF8Encoding($true)))
    "generated $out  ($(([regex]::Matches($text,"`r`n")).Count) lines)"
}
