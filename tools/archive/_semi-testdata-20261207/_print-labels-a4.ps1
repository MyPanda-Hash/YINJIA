# _print-labels-a4.ps1 — 把半成品标签按 A4 版面直接画到打印机(2026-12-07 现场测试用)
#
# 为什么不走浏览器打印:本机没有可直接带参数打印的 PDF 阅读器,`Start-Process -Verb PrintTo`
# 找不到关联程序;而这次要打的是 **Kyocera A4 激光机**(不是车间标签机),用 GDI 直接画
# 最可控:A4 纵向、2 列 × 2 行、每格 100×120mm、二维码是现成的 PNG(dataURL 解出来的)。
#
# 用法: powershell -ExecutionPolicy Bypass -File _print-labels-a4.ps1 -Printer "Kyocera ECOSYS M8124cidn"
param(
  [string]$Printer = 'Kyocera ECOSYS M8124cidn',
  [string]$Json = '',
  [switch]$PreviewOnly
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $Json) { $Json = Join-Path $here 'labels.json' }
$labels = Get-Content -Raw -Encoding UTF8 $Json | ConvertFrom-Json
# 没有物料编码的老单打出来没有二维码,扫不动 —— 不打
$labels = @($labels | Where-Object { $_.产品编码 })

# A4 纵向,单位 = 1/100 英寸
$PW = 827; $PH = 1169
# 标签 100mm × 120mm = 394 × 472 (1/100 inch)
$LW = 394; $LH = 472
$MARGIN = 40; $GAP = 16

function New-LabelBitmap($l) {
  $bmp = New-Object System.Drawing.Bitmap($LW, $LH)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::White)
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, 1.4)
  $g.DrawRectangle($pen, 1, 1, $LW - 3, $LH - 3)

  $fK = New-Object System.Drawing.Font('Microsoft YaHei', 9)
  $fV = New-Object System.Drawing.Font('Microsoft YaHei', 9.5, [System.Drawing.FontStyle]::Bold)
  $br = [System.Drawing.Brushes]::Black

  $wo = [string]$l.工单号
  $ln = [int]$l.工单行号
  $woText = if ($wo) { if ($ln -gt 0) { "$wo#$ln" } else { $wo } } else { '' }
  $wUnit = ([string]$l.计量单位).Trim()
  $rows = @(
    @('混料编号', [string]$l.混料单号),
    @('工 单 号', $woText),
    @('物料编码', [string]$l.产品编码),
    @('物料规格', [string]$l.规格型号),
    @('重    量', $(if ([double]$l.重量 -gt 0) { (([double]$l.重量).ToString('0.####') + ' ' + $wUnit).Trim() } else { '' })),
    @('批    次', [string]$l.批次号),
    @('生产日期', [string]$l.生产日期)
  )
  $y = 30
  foreach ($r in $rows) {
    $g.DrawString($r[0] + ':', $fK, $br, 28, $y)
    $vx = 150
    $g.DrawString($r[1], $fV, $br, $vx, $y - 1)
    $g.DrawLine($pen, $vx, ($y + 18), ($LW - 30), ($y + 18))
    $y += 34
  }

  # 二维码:dataURL → 字节 → 图
  if ($l.二维码base64) {
    $bytes = [Convert]::FromBase64String($l.二维码base64)
    $ms = New-Object System.IO.MemoryStream(,$bytes)
    $img = [System.Drawing.Image]::FromStream($ms)
    $qs = 92
    $g.DrawImage($img, ($LW - $qs - 26), ($LH - $qs - 26), $qs, $qs)
  }
  $g.Dispose()
  return $bmp
}

$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = $Printer
if (-not $doc.PrinterSettings.IsValid) { throw "打印机不可用:$Printer" }
$doc.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize('A4', $PW, $PH)
$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)

$script:bitmaps = @()
foreach ($l in $labels) { $script:bitmaps += ,(New-LabelBitmap $l) }

if ($PreviewOnly) {
  $i = 0
  foreach ($b in $script:bitmaps) {
    $b.Save((Join-Path $here ("preview-{0}.png" -f $i)), [System.Drawing.Imaging.ImageFormat]::Png)
    $i++
  }
  Write-Output ("saved {0} previews" -f $i)
  exit 0
}

$script:page = 0
$doc.add_PrintPage({
  param($sender, $e)
  $perPage = 4
  $idx = $script:page * $perPage
  if ($idx -ge $script:bitmaps.Count) { $e.HasMorePages = $false; return }
  $g = $e.Graphics
  for ($i = 0; $i -lt $perPage; $i++) {
    $k = $idx + $i
    if ($k -ge $script:bitmaps.Count) { break }
    $col = $i % 2
    $row = [Math]::Floor($i / 2)
    $x = $MARGIN + $col * ($LW + $GAP)
    $y = $MARGIN + $row * ($LH + $GAP)
    $g.DrawImage($script:bitmaps[$k], $x, $y, $LW, $LH)
  }
  $script:page++
  $e.HasMorePages = (($script:page * $perPage) -lt $script:bitmaps.Count)
})

Write-Output ("打印 {0} 张标签 → {1} (每页 4 张, A4)" -f $script:bitmaps.Count, $Printer)
$doc.Print()
Write-Output '已送打印队列'
