try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/' -UseBasicParsing -TimeoutSec 8
  Write-Output ('HTTP ' + $r.StatusCode + '  len=' + $r.Content.Length)
} catch { Write-Output ('HTTP FAIL: ' + $_.Exception.Message) }
try {
  $b = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/api/build' -UseBasicParsing -TimeoutSec 8
  Write-Output ('build: ' + $b.Content)
} catch { Write-Output ('build api: ' + $_.Exception.Message) }
Get-CimInstance Win32_Process -Filter "Name='java.exe'" | ForEach-Object { Write-Output ('java pid=' + $_.ProcessId + ' exe=' + $_.ExecutablePath + ' cmd=' + $_.CommandLine.Substring(0, [Math]::Min(120, $_.CommandLine.Length))) }
