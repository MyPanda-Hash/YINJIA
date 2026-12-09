$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead('C:\yinjia\app.jar')
try {
  $zip.Entries | Where-Object { $_.FullName -like 'BOOT-INF/classes/static/*' -and $_.Name -like 'index-*.js' } |
    ForEach-Object { Write-Output ("ENTRY " + $_.FullName + "  size=" + $_.Length) }
} finally { $zip.Dispose() }
Write-Output '--- app.jar 与备份 ---'
Get-ChildItem C:\yinjia\backup\app-20261209-105518.jar | Select-Object Name,Length,LastWriteTime | Format-Table -AutoSize | Out-String -Width 120
Write-Output ('app.jar sha=' + (Get-FileHash C:\yinjia\app.jar -Algorithm SHA256).Hash)
