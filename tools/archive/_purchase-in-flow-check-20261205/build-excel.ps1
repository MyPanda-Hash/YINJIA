$ErrorActionPreference = 'Stop'

$dir      = 'D:\YINJIA-main\tools\archive\_purchase-in-flow-check-20261205'
$jsonPath = Join-Path $dir 'data-20261205.json'
$xlsxPath = Join-Path $dir '采购入库流程核查-原料车间物料-20261205.xlsx'

$data = [System.IO.File]::ReadAllText($jsonPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json

function Set-Val($cell, $v) {
    if ($null -eq $v) { $cell.Value2 = ''; return }
    if ($v -is [string]) { $cell.Value2 = $v; return }
    if ($v -is [bool]) { $cell.Value2 = [string]$v; return }
    try { $cell.Value2 = [double]$v } catch { $cell.Value2 = [string]$v }
}

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false

$wb = $excel.Workbooks.Add()
while ($wb.Worksheets.Count -gt 1) { $wb.Worksheets.Item($wb.Worksheets.Count).Delete() }

function Set-Title($ws, $row, $text, $span) {
    $cell = $ws.Cells.Item($row, 1)
    Set-Val $cell $text
    $cell.Font.Bold = $true
    $cell.Font.Size = 12
    $cell.Interior.Color = 0xE2EFDA
    $ws.Range($ws.Cells.Item($row, 1), $ws.Cells.Item($row, $span)).Merge()
}

function Set-BlockTitle($ws, $row, $text, $span) {
    $cell = $ws.Cells.Item($row, 1)
    Set-Val $cell $text
    $cell.Font.Bold = $true
    $cell.Font.Size = 11
    $cell.Interior.Color = 0xDDEBF7
    $ws.Range($ws.Cells.Item($row, 1), $ws.Cells.Item($row, $span)).Merge()
}

function Set-Header($ws, $row, $cols) {
    for ($i = 0; $i -lt $cols.Count; $i++) { Set-Val $ws.Cells.Item($row, $i + 1) ([string]$cols[$i]) }
    $rng = $ws.Range($ws.Cells.Item($row, 1), $ws.Cells.Item($row, $cols.Count))
    $rng.Font.Bold = $true
    $rng.Interior.Color = 0xD9D9D9
}

# ---------------- 汇总页 ----------------
$ws = $wb.Worksheets.Item(1)
$ws.Name = '汇总与说明'
Set-Title $ws 1 '原料车间物料 · MES 采购入库流程核查（正式库 HSDZ_MES）' 9

$stamp = [datetime]::Parse($data.meta.出具时间, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal).ToLocalTime().ToString('yyyy-MM-dd HH:mm')
$metaRows = @(
    @('出具时间', $stamp),
    @('服务器',   $data.meta.服务器),
    @('登录工厂', $data.meta.登录工厂),
    @('数据来源', $data.meta.数据来源),
    @('数据口径', $data.meta.数据口径),
    @('核查范围', '截图（金蝶生产领料单 SCLL-20261204-00015）红框第 1 / 3 / 5 行物料编码')
)
$r = 2
foreach ($mr in $metaRows) {
    Set-Val $ws.Cells.Item($r, 1) ([string]$mr[0])
    $ws.Cells.Item($r, 1).Font.Bold = $true
    $ws.Cells.Item($r, 2).NumberFormat = '@'
    Set-Val $ws.Cells.Item($r, 2) ([string]$mr[1])
    $ws.Range($ws.Cells.Item($r, 2), $ws.Cells.Item($r, 9)).Merge()
    $r++
}

$r++
Set-BlockTitle $ws $r '一、三个编码在 MES 的单据数量（截至查询时点）' 9
$r++
$sumCols = @('截图行', '金蝶编码', 'MES 编码', '物料名称', '采购订单行', '送料暂收单', '来料检验单', '采购入库明细', '领料明细')
Set-Header $ws $r $sumCols
$r++
foreach ($m in $data.materials) {
    Set-Val $ws.Cells.Item($r, 1) ([string]$m.行号)
    Set-Val $ws.Cells.Item($r, 2) ([string]$m.金蝶编码)
    Set-Val $ws.Cells.Item($r, 3) ([string]$m.MES编码)
    Set-Val $ws.Cells.Item($r, 4) ([string]$m.物料名称)
    Set-Val $ws.Cells.Item($r, 5) ([double]$m.blocks.'采购订单行'.total)
    Set-Val $ws.Cells.Item($r, 6) ([double]$m.blocks.'送料暂收单'.total)
    Set-Val $ws.Cells.Item($r, 7) ([double]$m.blocks.'来料检验单'.total)
    Set-Val $ws.Cells.Item($r, 8) ([double]$m.blocks.'采购入库明细'.total)
    Set-Val $ws.Cells.Item($r, 9) ([double]$m.blocks.'领料明细'.total)
    $r++
}

$r++
Set-BlockTitle $ws $r '二、结论' 9
$r++
$conclusions = @(
    '1. 截图那张 SCLL-20261204-00015 是金蝶的单；MES 正式库与测试库均无此单，12 月也没有任何「生产领料单」的保存/审核/作废留痕。',
    '2. 三个编码在 MES 的来料检验单均为 0 张；酒精与 PBTCA、硅胶粉 12 月都没有 MES 侧采购入库单。',
    '3. 品质部看不到的直接原因：MES 采购入库单分两条来路——「来源=来料检验单」（品质可见，12 月仅 6 张）与「来源=送料暂收单」（直接入库，12 月 43 张）；这批物料走的是后者或压根没在 MES 建单。',
    '4. 金蝶里直接做的采购入库不会反向生成 MES 单据；MES 侧能看到的 CGRK- 号都是历史导入的期初。',
    '5. 系统删除单据是作废软删（只写 yj_doc_status.canceled=Y，头行与明细不删），若真被删，单据与作废人/时间都能查到——本次属"没生成"，不是"被删"。'
)
foreach ($c in $conclusions) {
    Set-Val $ws.Cells.Item($r, 1) ([string]$c)
    $ws.Range($ws.Cells.Item($r, 1), $ws.Cells.Item($r, 9)).Merge()
    $ws.Rows.Item($r).RowHeight = 30
    $r++
}

$ws.Columns.Item(1).ColumnWidth = 12
$ws.Columns.Item(2).ColumnWidth = 20
$ws.Columns.Item(3).ColumnWidth = 16
$ws.Columns.Item(4).ColumnWidth = 34
for ($i = 5; $i -le 9; $i++) { $ws.Columns.Item($i).ColumnWidth = 14 }

# ---------------- 按订单号明细页 ----------------
$ordersPath = Join-Path $dir 'data-orders-20261205.json'
if (Test-Path $ordersPath) {
    $orders = [System.IO.File]::ReadAllText($ordersPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json

    $ws = $wb.Worksheets.Add()
    try { $ws.Move([System.Reflection.Missing]::Value, $wb.Worksheets.Item($wb.Worksheets.Count)) } catch { }
    $ws.Name = '按订单号明细'

    Set-Title $ws 1 '原料车间物料 · 按采购订单号串联的单据记录（每行一张单据）' 12
    $ws.Cells.Item(2, 1).Value2 = $orders.meta.口径
    $ws.Range($ws.Cells.Item(2, 1), $ws.Cells.Item(2, 12)).Merge()

    $row = 4
    $orderCols = @('截图行', '物料编码', '物料名称', '单据类型', '单据编号', '单据日期', '对应采购订单号', '上游单号', '数量', '供应商', '单据状态', '审核人')
    foreach ($m in $orders.materials) {
        Set-BlockTitle $ws $row ($m.no + ' ' + $m.name + '（金蝶编码 ' + $m.jd + ' / MES 编码 ' + $m.mes + '）　共 ' + @($m.rows).Count + ' 行') 12
        $row++
        Set-Header $ws $row $orderCols
        $row++
        foreach ($r in $m.rows) {
            Set-Val $ws.Cells.Item($row, 1) ([string]$r.行号)
            Set-Val $ws.Cells.Item($row, 2) ([string]$r.物料编码)
            Set-Val $ws.Cells.Item($row, 3) ([string]$r.物料名称)
            Set-Val $ws.Cells.Item($row, 4) ([string]$r.单据类型)
            Set-Val $ws.Cells.Item($row, 5) ([string]$r.单据编号)
            Set-Val $ws.Cells.Item($row, 6) ([string]$r.单据日期)
            Set-Val $ws.Cells.Item($row, 7) ([string]$r.采购订单号)
            Set-Val $ws.Cells.Item($row, 8) ([string]$r.上游单号)
            Set-Val $ws.Cells.Item($row, 9) ([string]$r.数量)
            Set-Val $ws.Cells.Item($row, 10) ([string]$r.供应商)
            Set-Val $ws.Cells.Item($row, 11) ([string]$r.单据状态)
            Set-Val $ws.Cells.Item($row, 12) ([string]$r.审核人)
            if ([string]$r.单据类型 -eq '来料检验单' -or [string]$r.单据类型 -eq '采购入库单') {
                $ws.Cells.Item($row, 7).Font.Color = 0x0000C0
            }
            $row++
        }
        $row++
    }

    $ws.Columns.Item(1).ColumnWidth = 8
    $ws.Columns.Item(2).ColumnWidth = 15
    $ws.Columns.Item(3).ColumnWidth = 30
    $ws.Columns.Item(4).ColumnWidth = 12
    $ws.Columns.Item(5).ColumnWidth = 22
    $ws.Columns.Item(6).ColumnWidth = 15
    $ws.Columns.Item(7).ColumnWidth = 18
    $ws.Columns.Item(8).ColumnWidth = 26
    $ws.Columns.Item(9).ColumnWidth = 16
    $ws.Columns.Item(10).ColumnWidth = 28
    $ws.Columns.Item(11).ColumnWidth = 12
    $ws.Columns.Item(12).ColumnWidth = 10
    $ws.Rows.Item(4).RowHeight = 22
}

# ---------------- 每个物料一页 ----------------
$blockOrder = @('采购订单行', '送料暂收单', '来料检验单', '采购入库明细', '库存(kucun)', '领料明细', '库存台账')

foreach ($m in $data.materials) {
    $ws = $wb.Worksheets.Add()
    try { $ws.Move([System.Reflection.Missing]::Value, $wb.Worksheets.Item($wb.Worksheets.Count)) } catch { }
    $ws.Name = ($m.行号 + ' ' + $m.MES编码)

    Set-Title $ws 1 ($m.行号 + ' ' + $m.物料名称 + '（金蝶编码 ' + $m.金蝶编码 + ' / MES 编码 ' + $m.MES编码 + ' / 单位 ' + $m.单位 + '）') 10

    $row = 3
    foreach ($label in $blockOrder) {
        $blk = $m.blocks.$label
        Set-BlockTitle $ws $row ($label + '　共 ' + $blk.total + ' 行') 10
        $row++
        if ([int]$blk.total -eq 0) {
            Set-Val $ws.Cells.Item($row, 1) '（无记录）'
            $ws.Cells.Item($row, 1).Font.Color = 0x0000FF
            $row += 2
            continue
        }
        $cols = @($blk.rows[0].cols)
        Set-Header $ws $row $cols
        $row++
        foreach ($dataRow in $blk.rows) {
            for ($i = 0; $i -lt $cols.Count; $i++) {
                Set-Val $ws.Cells.Item($row, $i + 1) $dataRow.values[$i]
            }
            $row++
        }
        $row++
    }

    $ws.Columns.Item(1).ColumnWidth = 20
    $ws.Columns.Item(2).ColumnWidth = 18
    $ws.Columns.Item(3).ColumnWidth = 26
    $ws.Columns.Item(4).ColumnWidth = 30
    for ($i = 5; $i -le 10; $i++) { $ws.Columns.Item($i).ColumnWidth = 16 }
}

$wb.Worksheets.Item(1).Activate()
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
} else {
    Write-Output 'FAIL: 未生成'
}
