$ErrorActionPreference = 'Continue'
$dir = 'C:\yinjia\jdy-sync-server'
Write-Output '=== 关键文件 mtime ==='
foreach ($f in @('sync.mjs', 'pur-ret-sync.mjs', 'sync-core.mjs', 'sync-stock.mjs')) {
  $p = Join-Path $dir $f
  if (Test-Path $p) { $i = Get-Item $p; Write-Output ("  " + $f + "  " + $i.Length + " B  " + $i.LastWriteTime) }
  else { Write-Output ("  " + $f + "  （不存在）") }
}
Write-Output '=== sync.mjs 里有没有接退货同步(查 ASCII 关键字)==='
$sync = Get-Content (Join-Path $dir 'sync.mjs') -Encoding UTF8 -Raw
foreach ($k in @('pur-ret-sync', 'runPurRetSync', 'no-pur-ret')) {
  Write-Output ("  " + $k + " = " + $sync.Contains($k))
}
Write-Output '=== pur-ret-sync.mjs 里同步状态过滤 ==='
if (Test-Path (Join-Path $dir 'pur-ret-sync.mjs')) {
  $pr = Get-Content (Join-Path $dir 'pur-ret-sync.mjs') -Encoding UTF8 -Raw
  Write-Output ("  含 bill_status: 'C' = " + $pr.Contains("bill_status: 'C'"))
  Write-Output ("  含 bill_status = " + $pr.Contains('bill_status'))
}
