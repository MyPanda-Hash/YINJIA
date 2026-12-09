$ErrorActionPreference = 'Stop'
$jar = 'C:\yinjia\app.jar'
Write-Output ("jar mtime = " + (Get-Item $jar).LastWriteTime + "  size=" + (Get-Item $jar).Length)

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($jar)
try {
  $entry = $zip.Entries | Where-Object { $_.FullName -like '*KingdeePushService.class' }
  if (-not $entry) { Write-Output 'NO KingdeePushService.class in jar'; return }
  Write-Output ("entry = " + $entry.FullName + "  size=" + $entry.Length)
  $ms = New-Object IO.MemoryStream
  $st = $entry.Open()
  $st.CopyTo($ms)
  $st.Close()
  $text = [Text.Encoding]::UTF8.GetString($ms.ToArray())
  foreach ($needle in @('is_free', 'src_entry_id', '赠品', '不带 src_bill_no/src_seq', 'batch_no')) {
    Write-Output ("  contains '" + $needle + "' = " + $text.Contains($needle))
  }
  # 把含「赠品」的上下文各印一行,便于确认是哪一代文案
  $idx = 0
  while (($idx = $text.IndexOf('赠品', $idx)) -ge 0) {
    $start = [Math]::Max(0, $idx - 80)
    $len = [Math]::Min(160, $text.Length - $start)
    $snip = $text.Substring($start, $len) -replace "[\x00-\x1F]", ' '
    Write-Output ("   [赠品] ..." + $snip + "...")
    $idx += 2
  }
} finally { $zip.Dispose() }
