$ErrorActionPreference = 'Stop'
$inst = 'C:\yinjia\mes'
$task = 'YinjiaMesApp'
# 先用现役 jar 再存一份(留证据),再用 12:43 的备份回滚
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$cur = "$inst\backup\app-broken-$ts.jar"
Copy-Item "$inst\app.jar" $cur -Force
Write-Output ('SAVED-BROKEN ' + $cur)
schtasks /end /tn $task 2>$null | Out-Null
Start-Sleep -Seconds 2
Get-Process java -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$inst*" } | Stop-Process -Force
Start-Sleep -Seconds 2
Copy-Item "$inst\backup\app-20261209-124314.jar" "$inst\app.jar" -Force
Write-Output ('JAR-SHA ' + (Get-FileHash "$inst\app.jar" -Algorithm SHA256).Hash)
schtasks /run /tn $task | Out-Null
Start-Sleep -Seconds 25
try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/api/auth/login' -Method Post -ContentType 'application/json' -Body '{"userName":"admin","password":"123456"}' -UseBasicParsing -TimeoutSec 10; Write-Output ('LOGIN ' + $r.StatusCode) } catch { Write-Output ('LOGIN-FAIL ' + $_.Exception.Message) }
