$ErrorActionPreference = 'Stop'
$inst = 'C:\yinjia\_mes\app'
if (-not (Test-Path $inst)) { $inst = 'C:\yinjia\mes' }
Write-Output ("inst = " + $inst)
Write-Output '--- 现有备份 ---'
Get-ChildItem 'C:\yinjia\backup\app-20261209-*.jar' | Sort-Object LastWriteTime -Descending | Select-Object -First 5 Name, Length, LastWriteTime | Format-Table -AutoSize | Out-String -Width 120
