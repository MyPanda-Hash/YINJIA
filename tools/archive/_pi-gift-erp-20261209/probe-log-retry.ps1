$log = 'C:\yinjia\logs\backend.log'
Get-Content $log -Tail 400 | Select-String -Pattern 'PI-2026-12-0134|ignore_warn|CGRK|核对|赠品|转ERP' | Select-Object -Last 40 | ForEach-Object { $_.Line }
