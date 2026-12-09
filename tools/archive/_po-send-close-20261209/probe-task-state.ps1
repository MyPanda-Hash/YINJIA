$ErrorActionPreference = 'Continue'
Write-Output '=== schtasks ==='
$s = schtasks /query /tn 'JdySalOrderSync' /fo LIST 2>&1
$s | ForEach-Object { $_.Substring(0, [Math]::Min(160, $_.Length)) }
Write-Output '=== node 进程 ==='
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  Write-Output ('pid=' + $_.ProcessId + ' start=' + $_.CreationDate + ' cmd=' + $_.CommandLine.Substring(0, [Math]::Min(110, $_.CommandLine.Length)))
}
Write-Output '=== state.json ==='
Get-Content 'C:\yinjia\jdy-sync-server\state.json' -Raw
Write-Output '=== sync 日志最后 6 行(UTF8)==='
Get-Content 'C:\yinjia\jdy-sync-server\logs\sync-2026-12-09.log' -Encoding UTF8 -Tail 6
