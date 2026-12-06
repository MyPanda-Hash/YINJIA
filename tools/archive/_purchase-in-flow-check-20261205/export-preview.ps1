$ErrorActionPreference = 'Stop'

$dir = 'D:\YINJIA-main\tools\archive\_purchase-in-flow-check-20261205'
$xlsx = Join-Path $dir '原料车间物料-MES采购入库流程-20261205.xlsx'
$pdf = Join-Path $dir 'preview-20261205.pdf'
$png = Join-Path $dir 'preview-20261205.png'

if (Test-Path $pdf) { Remove-Item $pdf -Force }

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false

$wb = $excel.Workbooks.Open($xlsx)
$ws = $wb.Worksheets.Item(1)
$ws.PageSetup.Orientation = 2
$ws.PageSetup.Zoom = $false
$ws.PageSetup.FitToPagesWide = 1
$ws.PageSetup.FitToPagesTall = 1
$ws.ExportAsFixedFormat(0, $pdf)

$wb.Close($false)
$excel.Quit()
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null
[GC]::Collect()
[GC]::WaitForPendingFinalizers()

Write-Output ('PDF ' + (Test-Path $pdf) + ' ' + [math]::Round((Get-Item $pdf).Length / 1KB, 1) + ' KB')
