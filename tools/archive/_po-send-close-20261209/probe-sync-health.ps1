$ErrorActionPreference = 'Continue'
$dir = 'C:\yinjia\jdy-sync-server'
Write-Output '=== 目录/文件 ==='
Get-ChildItem $dir -Filter 'state.json' | Select-Object Name, LastWriteTime, Length | Format-Table -AutoSize | Out-String -Width 120
Get-ChildItem "$dir\logs" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 5 Name, Length, LastWriteTime | Format-Table -AutoSize | Out-String -Width 140

$log = Get-ChildItem "$dir\logs" -Filter 'sync-2026-12-09.log' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($log) {
  Write-Output ("=== 今天同步日志尾部(" + $log.FullName + ") ===")
  Get-Content $log.FullName -Tail 40 | ForEach-Object { $_.Substring(0, [Math]::Min(190, $_.Length)) }
} else {
  Write-Output '今天没有 sync 日志'
}
Write-Output '=== 计划任务状态 ==='
schtasks /query /tn 'JdySalOrderSync' /fo LIST 2>$null | Select-Object -First 12
