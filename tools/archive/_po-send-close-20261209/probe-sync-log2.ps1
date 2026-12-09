$ErrorActionPreference = 'Continue'
$log = 'C:\yinjia\jdy-sync-server\logs\sync-2026-12-09.log'
$th = [string]::new([char[]]@(0x9000, 0x8D27))          # 退货
$fail = [string]::new([char[]]@(0x5931, 0x8D25))        # 失败
$lines = Get-Content $log -Encoding UTF8
Write-Output ("总行数 = " + $lines.Count)
Write-Output ("含『退货』的行数 = " + (($lines | Where-Object { $_ -match $th }).Count))
Write-Output '=== 含『退货』的最后 10 行(原样)==='
$lines | Where-Object { $_ -match $th } | Select-Object -Last 10 | ForEach-Object { $_ }
Write-Output '=== 今天 10:00 之后的行(最多 25 行)==='
$lines | Where-Object { $_ -match '^\[2026-12-09 (1[0-9]|0[5-9]):' } | Select-Object -Last 25 | ForEach-Object { $_.Substring(0, [Math]::Min(160, $_.Length)) }
