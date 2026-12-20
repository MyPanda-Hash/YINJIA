# Read-only restart readiness. No task arguments, identities or connection strings in the report.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$tasks = Get-ScheduledTask -TaskName 'YINJIA-MES*','Jdy*'
function Get-RecentSync([string]$prefix, [string]$pattern) {
    $job = $tasks | Where-Object TaskName -eq 'JdySalOrderSync' | Select-Object -First 1
    if (!$job -or !$job.Actions[0].WorkingDirectory) { return }
    $dir = Join-Path $job.Actions[0].WorkingDirectory 'logs'
    $log = Get-ChildItem -LiteralPath $dir -Filter "$prefix-????-??-??.log" -File -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending | Select-Object -First 1
    if (!$log) { return }
    Get-Content -LiteralPath $log.FullName -Encoding UTF8 -Tail 600 -ErrorAction SilentlyContinue |
        ForEach-Object {
            if ($_ -match $pattern) { [ordered]@{ time=$Matches[1]; failures=$Matches[2] } }
        } | Select-Object -Last 2
}
$services = Get-CimInstance Win32_Service -Filter "Name LIKE 'MSSQL%' OR Name='YinjiaMesH5' OR Name='W3SVC' OR Name='RemoteAccess' OR Name='WAS'"
[ordered]@{
    checked = Get-Date -Format o
    services = @($services | Select-Object Name,State,StartMode)
    mesListener = @(Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { (Get-Process -Id $_.OwningProcess).ProcessName } | Sort-Object -Unique)
    iisWorkers = @(Get-Process -Name 'w3wp','iisexpress','aspnet_wp' -ErrorAction SilentlyContinue).Count
    # sync-stock.mjs uses server local time, safety.mjs uses UTC. Keep only timestamps and counts.
    stockCommittedLocal = @(Get-RecentSync 'stock-sync' '^\[([0-9: -]{19})\] 已提交:批次')
    syncFinishedUTC = @(Get-RecentSync 'sync' '^\[([0-9: -]{19})\] 全部完成:新增 \d+,更新 \d+,失败 (\d+)')
    tasks = @(foreach ($task in $tasks) {
        $info = $task | Get-ScheduledTaskInfo
        [ordered]@{
            name = $task.TaskName
            state = $task.State.ToString()
            logon = [string]$task.Principal.LogonType
            enabled = $task.Settings.Enabled
            catchUp = $task.Settings.StartWhenAvailable
            retries = $task.Settings.RestartCount
            triggers = @($task.Triggers | ForEach-Object {
                [ordered]@{
                    kind = $_.CimClass.CimClassName
                    enabled = $_.Enabled
                    delay = $_.Delay
                    interval = $_.Repetition.Interval
                }
            })
            last = $info.LastRunTime.ToString('s')
            result = $info.LastTaskResult
            next = $(if ($info.NextRunTime) { $info.NextRunTime.ToString('s') })
        }
    })
    # Record backup history only. This does not verify the backup files.
    lastFullBackup = @(try {
        $sql = "SET NOCOUNT ON; SELECT database_name,CONVERT(varchar(19),MAX(backup_finish_date),126) FROM msdb.dbo.backupset WHERE database_name IN ('HSDZ_MES','HSDZ_MES_TEST') AND type='D' GROUP BY database_name"
        $dates = & sqlcmd -S localhost -E -d msdb -Q $sql -l 4 -t 5 -b -W -h -1 2>$null
        if ($LASTEXITCODE) { 'unavailable' } else { $dates | Where-Object { $_ -match '^HSDZ_MES(_TEST)? \d{4}-' } }
    } catch { 'unavailable' })
} | ConvertTo-Json -Depth 6
