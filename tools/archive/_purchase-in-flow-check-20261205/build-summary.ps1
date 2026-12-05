$ErrorActionPreference = 'Stop'

$dir      = 'D:\YINJIA-main\tools\archive\_purchase-in-flow-check-20261205'
$jsonPath = Join-Path $dir 'data-20261205.json'
$xlsxPath = Join-Path $dir '原料车间物料-MES采购入库流程-20261205.xlsx'

$data = [System.IO.File]::ReadAllText($jsonPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json

function ColVal($row, $name) {
    $i = [array]::IndexOf($row.cols, $name)
    if ($i -lt 0) { return '' }
    $v = $row.values[$i]
    if ($null -eq $v) { return '' }
    return [string]$v
}
function D($s) {
    if ([string]::IsNullOrWhiteSpace($s)) { return $null }
    try { return [datetime]::Parse($s) } catch { return $null }
}
function Qty($num, $unit) {
    $n = ([string]$num).Trim()
    $u = ([string]$unit).Trim()
    if ($n -match '^\d+(\.\d+)?$') { $n = [double]$n; $n = $n.ToString('0.##') }
    return ($n + ' ' + $u).Trim()
}
function QtyFromDetail($text) {
    $m = [regex]::Match([string]$text, '(\d+(?:\.\d+)?)\s*(桶|kg|KG|个|件|米|卷|张)')
    if ($m.Success) { return ($m.Groups[1].Value + ' ' + $m.Groups[2].Value) }
    return ''
}
function Fmt($no, $dateStr, $qty) {
    $d = D $dateStr
    $ds = if ($d) { $d.ToString('MM-dd') } else { '' }
    if ([string]::IsNullOrWhiteSpace($qty)) { return ($no + '（' + $ds + '）') }
    return ($no + '（' + $ds + '，' + $qty + '）')
}
function FmtPlain($no, $dateStr, $qty) {
    $d = D $dateStr
    $ds = if ($d) { $d.ToString('MM-dd') } else { '' }
    if ([string]::IsNullOrWhiteSpace($qty)) { return ($no + '，' + $ds) }
    return ($no + '，' + $ds + '，' + $qty)
}

$rowsOut = @()

foreach ($m in $data.materials) {
    $po   = @($m.blocks.'采购订单行'.rows)
    $recv = @($m.blocks.'送料暂收单'.rows)
    $insp = @($m.blocks.'来料检验单'.rows)
    $pin  = @($m.blocks.'采购入库明细'.rows)

    # 采购订单（12 月优先，没有就写最新一张）
    $poSorted = $po | Sort-Object { $d = D (ColVal $_ '单据日期'); if ($d) { $d } else { [datetime]::MinValue } } -Descending
    $poDec = @($poSorted | Where-Object { $d = D (ColVal $_ '单据日期'); $d -and $d -ge [datetime]'2026-12-01' })
    if ($poDec.Count -gt 0) {
        $poText = (($poDec | Select-Object -First 2 | ForEach-Object { Fmt (ColVal $_ '单据编号') (ColVal $_ '单据日期') (Qty (ColVal $_ '数量') (ColVal $_ '单位')) }) -join ([string][char]10))
    } elseif ($poSorted.Count -gt 0) {
        $top = $poSorted | Select-Object -First 1
        $poText = '无（最新 ' + (FmtPlain (ColVal $top '单据编号') (ColVal $top '单据日期') (Qty (ColVal $top '数量') (ColVal $top '单位'))) + '）'
    } else {
        $poText = '无'
    }

    # 送料暂收单
    $recvSorted = $recv | Sort-Object { $d = D (ColVal $_ '单据日期'); if ($d) { $d } else { [datetime]::MinValue } } -Descending
    if ($recvSorted.Count -gt 0) {
        $recvText = ((@($recvSorted) | Select-Object -First 2 | ForEach-Object {
            $q = QtyFromDetail (ColVal $_ '明细')
            Fmt (ColVal $_ '单号') (ColVal $_ '单据日期') $q
        }) -join ([string][char]10))
    } else { $recvText = '0 张' }

    # 来料检验单
    $inspSorted = $insp | Sort-Object { $d = D (ColVal $_ '单据日期'); if ($d) { $d } else { [datetime]::MinValue } } -Descending
    if ($inspSorted.Count -gt 0) {
        $inspText = ((@($inspSorted) | Select-Object -First 2 | ForEach-Object { Fmt (ColVal $_ '单据编号') (ColVal $_ '单据日期') '' }) -join ([string][char]10))
    } else { $inspText = '0 张' }

    # 采购入库单（只看 MES 生成的，排除历史 CGRK 期初）
    $pinMes = @($pin | Where-Object { (ColVal $_ '单据编号') -notlike 'CGRK-*' })
    $pinSorted = $pinMes | Sort-Object { $d = D (ColVal $_ '单据日期'); if ($d) { $d } else { [datetime]::MinValue } } -Descending
    if ($pinSorted.Count -gt 0) {
        $pinText = ((@($pinSorted) | Select-Object -First 2 | ForEach-Object { Fmt (ColVal $_ '单据编号') (ColVal $_ '单据日期') (Qty (ColVal $_ '实收数量') (ColVal $_ '计量单位')) }) -join ([string][char]10))
    } else { $pinText = '0 张' }

    $rowsOut += [pscustomobject]@{
        Mat  = [string]($m.MES编码 + ' ' + $m.物料名称)
        Po   = [string]$poText
        Recv = [string]$recvText
        Insp = [string]$inspText
        Pin  = [string]$pinText
    }
}

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false
$wb = $excel.Workbooks.Add()
while ($wb.Worksheets.Count -gt 1) { $wb.Worksheets.Item($wb.Worksheets.Count).Delete() }
$ws = $wb.Worksheets.Item(1)
$ws.Name = '采购入库流程'

$headers = @('物料编码 / 名称', '12 月采购订单', '送料暂收单', '来料检验单', '采购入库单')

$ws.Cells.Item(1, 1).Value2 = '原料车间物料 · MES 采购入库流程'
$ws.Range($ws.Cells.Item(1, 1), $ws.Cells.Item(1, 5)).Merge()
$ws.Cells.Item(1, 1).Font.Bold = $true
$ws.Cells.Item(1, 1).Font.Size = 14
$ws.Cells.Item(1, 1).HorizontalAlignment = -4108

for ($i = 0; $i -lt $headers.Count; $i++) {
    $c = $ws.Cells.Item(3, $i + 1)
    $c.Value2 = $headers[$i]
    $c.Font.Bold = $true
    $c.Interior.Color = 0xD9D9D9
    $c.HorizontalAlignment = -4108
}
$r = 4
foreach ($row in $rowsOut) {
    $vals = @([string]$row.Mat, [string]$row.Po, [string]$row.Recv, [string]$row.Insp, [string]$row.Pin)
    for ($i = 0; $i -lt 5; $i++) {
        $c = $ws.Cells.Item($r, $i + 1)
        $c.Value2 = $vals[$i]
        $c.WrapText = $true
        $c.IndentLevel = 1
        $c.Font.Size = 10.5
        $c.VerticalAlignment = -4108
        if ($i -eq 0) { $c.HorizontalAlignment = -4131 } else { $c.HorizontalAlignment = -4108 }
    }
    $r++
}

$lastRow = $r - 1
$rng = $ws.Range($ws.Cells.Item(3, 1), $ws.Cells.Item($lastRow, 5))
$rng.Borders.LineStyle = 1
$rng.Borders.Weight = 2
$ws.Range($ws.Cells.Item(3, 1), $ws.Cells.Item(3, 5)).Borders.Item(9).LineStyle = 1
$ws.Range($ws.Cells.Item(3, 1), $ws.Cells.Item($lastRow, 5)).Borders.Item(12).LineStyle = 1

$ws.Rows.Item(3).RowHeight = 30
$ws.Columns.Item(1).ColumnWidth = 36
$ws.Columns.Item(2).ColumnWidth = 40
$ws.Columns.Item(3).ColumnWidth = 42
$ws.Columns.Item(4).ColumnWidth = 14
$ws.Columns.Item(5).ColumnWidth = 42

# 行高交给 Excel 自动适应（固定高度会把多行文本压扁 = 现场报的"挤在一起"），再兜一个最小高度
for ($i = 4; $i -le $lastRow; $i++) {
    $ws.Rows.Item($i).AutoFit() | Out-Null
    if ($ws.Rows.Item($i).RowHeight -lt 32) { $ws.Rows.Item($i).RowHeight = 32 }
}

$ws.PageSetup.Orientation = 2
$ws.PageSetup.Zoom = $false
$ws.PageSetup.FitToPagesWide = 1
$ws.PageSetup.FitToPagesTall = 1

if (Test-Path $xlsxPath) { Remove-Item $xlsxPath -Force }
$wb.SaveAs($xlsxPath, 51)
$wb.Close($false)
$excel.Quit()
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null
[GC]::Collect()
[GC]::WaitForPendingFinalizers()

if (Test-Path $xlsxPath) {
    $f = Get-Item $xlsxPath
    Write-Output ('OK ' + $f.FullName + '  ' + [math]::Round($f.Length / 1KB, 1) + ' KB')
    foreach ($row in $rowsOut) { Write-Output (($row.Mat, $row.Po, $row.Recv, $row.Insp, $row.Pin) -join ' || ') }
} else { Write-Output 'FAIL' }
