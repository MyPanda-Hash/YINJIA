$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$files = @(
  'C:\yinjia\logs\backend.2026-12-07.0.log.gz',
  'C:\yinjia\logs\backend.2026-12-08.0.log.gz',
  'C:\yinjia\logs\backend.log'
)
foreach ($f in $files) {
  if (-not (Test-Path $f)) { continue }
  Write-Output ("==== " + $f)
  if ($f.EndsWith('.gz')) {
    $fs = [IO.File]::OpenRead($f)
    $gz = New-Object IO.Compression.GZipStream($fs, [IO.Compression.CompressionMode]::Decompress)
    $sr = New-Object IO.StreamReader($gz, [Text.Encoding]::UTF8)
    $text = $sr.ReadToEnd(); $sr.Close(); $fs.Close()
    ($text -split "`n") | Where-Object { $_ -match 'pur_ret|CGTH|暂收退料|退货单|PI-2026-12-0079' } | Select-Object -First 20 | ForEach-Object { $_.Substring(0,[Math]::Min(200,$_.Length)) }
  } else {
    Get-Content $f | Where-Object { $_ -match 'pur_ret|CGTH|暂收退料|退货单|PI-2026-12-0079' } | Select-Object -First 20 | ForEach-Object { $_.Substring(0,[Math]::Min(200,$_.Length)) }
  }
}
