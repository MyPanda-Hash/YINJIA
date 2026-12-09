$ErrorActionPreference = 'Continue'
$dir = 'C:\yinjia\jdy-sync-server'
Write-Output '=== files ==='
foreach ($f in @('sync.mjs', 'pur-ret-sync.mjs', 'sync-core.mjs', 'sync-stock.mjs')) {
  $p = Join-Path $dir $f
  if (Test-Path $p) {
    $i = Get-Item $p
    Write-Output ("  " + $f + "  " + $i.Length + " B  " + $i.LastWriteTime)
  } else {
    Write-Output ("  " + $f + "  MISSING")
  }
}
Write-Output '=== sync.mjs wired? ==='
if (Test-Path (Join-Path $dir 'sync.mjs')) {
  $sync = Get-Content (Join-Path $dir 'sync.mjs') -Raw
  foreach ($k in @('pur-ret-sync', 'runPurRetSync', 'no-pur-ret')) {
    Write-Output ("  " + $k + " = " + $sync.Contains($k))
  }
}
Write-Output '=== pur-ret-sync.mjs filter ==='
if (Test-Path (Join-Path $dir 'pur-ret-sync.mjs')) {
  $pr = Get-Content (Join-Path $dir 'pur-ret-sync.mjs') -Raw
  Write-Output ("  has bill_status key = " + $pr.Contains('bill_status'))
  Write-Output ("  has bill_status C   = " + $pr.Contains("bill_status: 'C'"))
}
