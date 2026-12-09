$ErrorActionPreference = 'Stop'
$jar = 'C:\yinjia\app.jar'
Write-Output ("jar mtime = " + (Get-Item $jar).LastWriteTime + "  size=" + (Get-Item $jar).Length)

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($jar)
try {
  $entry = $zip.Entries | Where-Object { $_.FullName -like '*KingdeePushService.class' }
  if (-not $entry) { Write-Output 'NO KingdeePushService.class'; return }
  $ms = New-Object IO.MemoryStream
  $st = $entry.Open(); $st.CopyTo($ms); $st.Close()
  $text = [Text.Encoding]::UTF8.GetString($ms.ToArray())
  foreach ($needle in @('ignore_warn', 'verifyPushedEntries', '_detail')) {
    Write-Output ("  contains '" + $needle + "' = " + $text.Contains($needle))
  }
} finally { $zip.Dispose() }

Write-Output '=== backend.log 末尾(启动段) ==='
Get-Content C:\yinjia\logs\backend.log -Tail 8 | ForEach-Object { $_.Substring(0, [Math]::Min(160, $_.Length)) }
