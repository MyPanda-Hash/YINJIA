$ErrorActionPreference = 'Continue'
$j = Get-Item C:\yinjia\app.jar
Write-Output ('jar mtime = ' + $j.LastWriteTime + '  size=' + $j.Length)
Write-Output ('jar sha   = ' + (Get-FileHash C:\yinjia\app.jar -Algorithm SHA256).Hash)

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead('C:\yinjia\app.jar')
try {
  $entry = $zip.Entries | Where-Object { $_.FullName -like '*KingdeePushService.class' }
  $ms = New-Object IO.MemoryStream
  $st = $entry.Open(); $st.CopyTo($ms); $st.Close()
  $text = [Text.Encoding]::UTF8.GetString($ms.ToArray())
  Write-Output ("  jar 内 KingdeePushService: ignore_warn=" + $text.Contains('ignore_warn') + " verifyPushedEntries=" + $text.Contains('verifyPushedEntries'))
} finally { $zip.Dispose() }

$p = Get-Process java -ErrorAction SilentlyContinue | Where-Object { $_.Path -like 'C:\yinjia*' }
Write-Output ('java 进程数 = ' + @($p).Count + '  pid=' + (@($p) | ForEach-Object { $_.Id }) -join ',')
Write-Output ('监听 8090 = ' + [bool](Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue))
Write-Output ('备份回滚点 = ' + ((Get-ChildItem C:\yinjia\backup\app-20261209-105518.jar -ErrorAction SilentlyContinue).FullName))
