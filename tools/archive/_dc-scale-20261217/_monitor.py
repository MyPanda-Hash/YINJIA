"""默认只看服务耗时、SQL 等待和采样。--once 单次回环读秤，--monitor 连续复核，仅在负载正常时使用。"""
from datetime import datetime
import json
import sys

from _diagnose import ROOT, DBS, query, server

TIMING = r"""$ErrorActionPreference='Stop'
Get-Date -Format s
Get-Process java,sqlservr | Select-Object Name,CPU,WorkingSet64,Threads | ForEach-Object {
 "live $($_.Name) cpuSeconds=$([int]$_.CPU) mb=$([int]($_.WorkingSet64/1MB)) threads=$($_.Threads.Count)"
}
$samples=foreach($row in (Get-Content -Encoding UTF8 -LiteralPath 'C:\yinjia\logs\access.log' -Tail 5000)){
 if($row -match 'factory=(YJ(?:_TEST)?) .* /api/dc/(ingest/text|monitor) (\d+)ms status=(\d+) code=([\d-]+)'){
  [pscustomobject]@{group=$row.Substring(11,5)+' '+$Matches[1]+' '+$Matches[2];ms=[int]$Matches[3]}
 }
}
$samples | Group-Object group | Select-Object -Last 21 | ForEach-Object {
 $stats=$_.Group | Measure-Object ms -Maximum -Average
 $timeouts=@($_.Group | Where-Object ms -ge 15000).Count
 "live $($_.Name) n=$($_.Count) avg=$([int]$stats.Average) max=$($stats.Maximum) ms >=15s:$timeouts"
}
"""

LOAD = """SET LOCK_TIMEOUT 2000;
SELECT TOP 15 'live SQL',DB_NAME(r.database_id),r.status,ISNULL(r.wait_type,'-'),r.blocking_session_id,
 CASE WHEN txt.text LIKE '%bs_dc_alarm%' AND txt.text LIKE '%OFFSET%' THEN 'alarm-page'
 WHEN txt.text LIKE '%bs_dc_alarm%' THEN 'alarm'
 WHEN txt.text LIKE '%bs_dc_sample%' THEN 'sample'
 WHEN txt.text LIKE '%bs_dc_device%' THEN 'device' ELSE 'other' END,
 COUNT(*),MAX(r.total_elapsed_time),MAX(r.cpu_time),MAX(r.logical_reads)
 FROM sys.dm_exec_requests r OUTER APPLY sys.dm_exec_sql_text(r.sql_handle) txt
 WHERE r.session_id<>@@SPID AND r.session_id>50 AND r.database_id IN (DB_ID('HSDZ_MES'),DB_ID('HSDZ_MES_TEST'))
 GROUP BY r.database_id,r.status,r.wait_type,r.blocking_session_id,
 CASE WHEN txt.text LIKE '%bs_dc_alarm%' AND txt.text LIKE '%OFFSET%' THEN 'alarm-page'
 WHEN txt.text LIKE '%bs_dc_alarm%' THEN 'alarm'
 WHEN txt.text LIKE '%bs_dc_sample%' THEN 'sample'
 WHEN txt.text LIKE '%bs_dc_device%' THEN 'device' ELSE 'other' END ORDER BY 7 DESC;
 SELECT 'live scheduler',COUNT(*),SUM(runnable_tasks_count),SUM(pending_disk_io_count)
 FROM sys.dm_os_schedulers WHERE status='VISIBLE ONLINE';
 SELECT 'live indexes',OBJECT_NAME(i.object_id),i.name,p.rows FROM sys.indexes i
 JOIN sys.partitions p ON i.object_id=p.object_id AND i.index_id=p.index_id
 WHERE i.object_id IN (OBJECT_ID('dbo.bs_dc_alarm'),OBJECT_ID('dbo.bs_dc_sample'))"""


READS = r"""$ErrorActionPreference='Stop'
$rows=Select-String -LiteralPath 'C:\yinjia\logs\access.log' -Encoding UTF8 -SimpleMatch -Pattern 'user=admin '
$counts=@{}
$failed=@{}
foreach($row in $rows){
 if($row.Line -match 'factory=(YJ(?:_TEST)?) user=admin .* /api/(dc/monitor|px/mix/(?:task|lines|scanMaterial)) \d+ms status=(\d+) code=([\d-]+)'){
  $key=$row.Line.Substring(11,5)+" $($Matches[1]) $($Matches[2]) $($Matches[3]) $($Matches[4])"
  $counts[$key]++
  if($Matches[2] -eq 'dc/monitor' -and $Matches[4] -eq '500' -and $row.Line -match 'rid=([a-f0-9-]+) '){
   $failed[$Matches[1]]=$row.Line.Substring(11,12)
  }
 }
}
foreach($key in ($counts.Keys | Sort-Object)){"admin $key $($counts[$key])"}
foreach($line in (Get-Content -LiteralPath 'C:\yinjia\logs\backend.log' -Encoding UTF8)){
 if($line -match 'rid=([a-f0-9-]+) ' -and $failed.ContainsKey($Matches[1])){
  $kind=[regex]::Matches($line,'[\w]+Exception|sqlCode=\d+|Dc\w+Service\.\w+|DcService\.\w+') | ForEach-Object Value
  "admin $($line.Substring(11,12)) $kind"
 }
}
"""

HISTORY = """SET LOCK_TIMEOUT 3000;
SELECT TOP 12 'DZ-001',s.collect_at,s.value_num FROM bs_dc_sample s
 JOIN bs_dc_device d ON d.id=s.device_id JOIN bs_dc_point p ON p.id=s.point_id
 WHERE d.code='DZ-001' AND p.code='W01' AND ISNULL(s.asp_cancel,'N')<>'Y' ORDER BY s.id DESC;
SELECT 'DZ-001 alarm',DATEPART(hour,occur_at),COUNT(*),MIN(occur_at),MAX(occur_at),
 SUM(CASE WHEN a.value_text LIKE '-%' THEN 1 ELSE 0 END) AS negatives
 FROM bs_dc_alarm a JOIN bs_dc_device d ON d.id=a.device_id JOIN bs_dc_point p ON p.id=a.point_id
 WHERE d.code='DZ-001' AND p.code='W01' AND occur_at>=CONVERT(date,GETDATE())
 GROUP BY DATEPART(hour,occur_at) ORDER BY 2;
SELECT TOP 8 'DZ-001 repeated',a.value_text,COUNT(*),MIN(occur_at),MAX(occur_at)
 FROM bs_dc_alarm a JOIN bs_dc_device d ON d.id=a.device_id JOIN bs_dc_point p ON p.id=a.point_id
 WHERE d.code='DZ-001' AND p.code='W01' AND occur_at>=DATEADD(hour,16,CAST(CAST(GETDATE() AS date) AS datetime))
 GROUP BY a.value_text ORDER BY 3 DESC"""

# 与项目发布验收相同的回环登录方式。禁止打印命令、登录响应及异常正文。
def monitor(s, once=False):
    app = s.cfg["server"]
    assert app["app_user"] == "admin"
    login = json.dumps(dict(userName="admin", password=app["app_pass"], factory="YJ"))
    count = 1 if once else 5
    code, result, _ = s.ps(f"$count={count}\n" + r"""$ErrorActionPreference='Stop'
$api='http://127.0.0.1:8090/api'
$r=Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json' -Body '""" +
                           login.replace("'", "''") + r"""' -TimeoutSec 10
if (!$r.data.token -or $r.data.user.factory -ne 'YJ'){exit 2}
$h=@{Authorization=('Bearer '+$r.data.token)}
$url="$api/dc/monitor"
foreach($i in 1..$count){
 $watch=[Diagnostics.Stopwatch]::StartNew()
 $resp=Invoke-RestMethod $url -Headers $h -TimeoutSec 8
 $watch.Stop()
 if($resp.code -ne 200){exit 3}
 $d=$resp.data
 $dev=$d.devices | Where-Object code -eq 'DZ-001'
 if(@($dev).Count -ne 1){exit 4}
 $p=$d.points | Where-Object code -eq 'W01'
 [ordered]@{time=$d.serverTime;ms=$watch.ElapsedMilliseconds;target=$d.deviceId;scale=$dev.id;online=$dev.online;seen=$dev.lastSeenAt;
  point=$p.code;value=$p.valueNum;text=$p.valueText;unit=$p.unit;at=$p.at;status=$p.status} | ConvertTo-Json -Compress
 $url="$api/dc/monitor?deviceId=$([int]$dev.id)"
 if($i -lt $count){Start-Sleep -Seconds 1}
}""")
    if code:
        raise RuntimeError("monitor")
    return [json.loads(row) for row in result.splitlines()]


if __name__ == "__main__":
    folder = ROOT / "_scratch/dc-scale-20261217"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / datetime.now().strftime("%Y%m%d-%H%M%S-monitor.log")).open("x", encoding="utf-8") as fp:
        try:
            session = server()
            once = sys.argv[1:] == ["--once"]
            if not once and sys.argv[1:] != ["--monitor"]:
                print(query(session, DBS[0], LOAD), file=fp, flush=True)
                print(session.ps(TIMING, check=True)[1], file=fp)
                print(query(session, DBS[0], """SET LOCK_TIMEOUT 2500;
                SELECT TOP 1 d.code,SYSDATETIME(),d.last_seen_at,s.collect_at,s.value_num
                FROM bs_dc_device d JOIN bs_dc_sample s ON d.id=s.device_id
                JOIN bs_dc_point p ON p.id=s.point_id WHERE d.code='DZ-001' AND p.code='W01'
                AND ISNULL(s.asp_cancel,'N')<>'Y' ORDER BY s.id DESC"""), file=fp)
                print("OK", file=fp)
                raise SystemExit(0)
            if not once:
                print(session.ps(READS, check=True)[1], file=fp, flush=True)
                print(query(session, DBS[0], HISTORY), file=fp, flush=True)
            for item in monitor(session, once):
                print("live", json.dumps(item), file=fp)
            print("OK", file=fp)
        except Exception as err:
            print(type(err).__name__, file=fp)
            raise SystemExit(1)
