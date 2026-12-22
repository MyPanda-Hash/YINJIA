"""只读核对服务器电子秤心跳和实际采样。复用项目 WinRM 只读检查，结果仅保存在本机。"""
from datetime import datetime
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _check import DBS, query, server

DEVICES = """SELECT SYSDATETIME(), DB_NAME();
SELECT TOP 20 d.id,d.code,d.name,d.enabled,d.asp_cancel,d.heartbeat_seconds,
 d.last_seen_at,DATEDIFF(second,d.last_seen_at,SYSDATETIME()),d.asp_time2,
 g.code,g.enabled,g.asp_cancel,g.last_seen_at,
 CASE WHEN NULLIF(g.api_key,'') IS NULL THEN 'missing' ELSE 'configured' END,
 p.code,p.asp_cancel,x.collect_at,x.value_num
FROM bs_dc_device d LEFT JOIN bs_dc_gateway g ON g.id=d.gateway_id
 LEFT JOIN bs_dc_point p ON p.device_id=d.id AND p.code='W01'
 OUTER APPLY (SELECT TOP 1 collect_at,value_num FROM bs_dc_sample
 WHERE device_id=d.id AND point_id=p.id ORDER BY collect_at DESC,id DESC) x
WHERE d.code LIKE 'DZ%' OR d.name LIKE N'%秤%' OR d.last_seen_at IS NOT NULL
ORDER BY d.last_seen_at DESC,d.id"""

HISTORY = """SELECT TOP 12 d.code,s.collect_at,s.asp_time1,s.value_num,s.quality
 FROM bs_dc_sample s JOIN bs_dc_device d ON s.device_id=d.id
 WHERE d.code LIKE 'DZ%' OR d.name LIKE N'%秤%' ORDER BY s.id DESC;
 SELECT TOP 8 d.code,l.status,l.changed_at,l.reason FROM bs_dc_status_log l
 JOIN bs_dc_device d ON l.device_id=d.id WHERE d.code LIKE 'DZ%' OR d.name LIKE N'%秤%'
 ORDER BY l.changed_at DESC;
 SELECT TOP 6 collect_at,value_num FROM bs_dc_sample
 WHERE device_id=(SELECT TOP 1 id FROM bs_dc_device WHERE code='DZ-001')
 AND value_num>0 AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC"""

# 只汇总路由、账套、时间、结果码；额外核对被拒绝的账号，不输出日志原文或客户端地址。
ACCESS = r"""$ErrorActionPreference='Stop'
$counts=@{}; $first=@{}; $last=@{}; $prev=$null; $max=0; $gaps=0
$file='C:\yinjia\logs\access.log'
$stream=[IO.File]::Open($file,'Open','Read','ReadWrite')
$reader=[IO.StreamReader]::new($stream)
try {while($null -ne ($row=$reader.ReadLine())){
 if(!$row.Contains('/api/dc/')){continue}
 if($row -notmatch 'factory=(\w+).* /api/dc/([\w/-]+) \d+ms status=(\d+) code=([\d-]+)'){continue}
 $route=$Matches[2]; $t=$row.Substring(11,12)
 $key="$($Matches[1]) $route $($Matches[3]) $($Matches[4])"
 if(!$counts.ContainsKey($key)){$first[$key]=$t}
 $counts[$key]++; $last[$key]=$t
 if($route -notin 'ingest/text','ingest','heartbeat'){continue}
 $now=[timespan]::Parse($t)
 if($null -ne $prev){
  $gap=($now-$prev).TotalSeconds
  if($gap -gt 10){$gaps++; if($gaps -le 20 -or $gap -ge 180){"gap $prev $now $gap"}}
  if($gap -gt $max){$max=$gap}
 }
 $prev=$now
}} finally {$reader.Dispose()}
"gaps-over-10s=$gaps maxSeconds=$max"
foreach($k in $counts.Keys){"$k $($counts[$k]) $($first[$k]) $($last[$k])"}
foreach($row in (Get-Content -Encoding UTF8 -LiteralPath 'C:\yinjia\logs\backend.log')){
 if($row -match '(Started [\w]+Application|Starting [\w]+Application|graceful shutdown|Tomcat started|DcController|DcService)'){
  $row.Substring(0,23)+' '+$Matches[1]
 }
}
"""

READS = r"""$ErrorActionPreference='Stop'
$file='C:\yinjia\logs\access.log'
$events=Select-String -LiteralPath $file -Encoding UTF8 -Pattern '/api/dc/monitor','/api/px/mix/','/api/px/semi' -SimpleMatch
$denied=@{}
foreach($e in $events){
 if($e.Line -match 'factory=YJ user=([\w.@:/-]+) .* /api/dc/monitor .* code=403 '){
  $denied[$Matches[1]]=$true
 }
}
foreach($e in $events){
 if($e.Line -match 'factory=YJ user=([\w.@:/-]+) .* /api/([\w/-]+) \d+ms status=(\d+) code=([\d-]+)'){
  if($denied.ContainsKey($Matches[1])){
   $e.Line.Substring(11,12)+" $($Matches[1]) $($Matches[2]) $($Matches[3]) $($Matches[4])"
  }
 }
}
"""


def denied_reads(s, log):
    events = s.ps(READS, check=True)[1]
    log(events)
    users = set(re.findall(r"^[\d:.]+ ([\w.@:/-]+) dc/monitor \d+ 403", events, re.M))
    for user in sorted(users):
        # 用 UTF-16 字节匹配中文账号，日志内容不直接拼接进 SQL。
        key = user.encode("utf-16le").hex()
        log(user)
        log(query(s, DBS[0], f"""SET LOCK_TIMEOUT 3000;
        SELECT u.role_id,CONVERT(varchar(500),CONVERT(varbinary(250),r.role_name),2),
          u.is_admin,p.panel_code,p.perms FROM yj_user u JOIN yj_role r ON r.id=u.role_id
          LEFT JOIN yj_role_panel p ON p.role_id=u.role_id AND p.panel_code IN
          ('DC_MONITOR','DC_CONFIG','DC_STATS','MIX_SCAN','SEMI_PRINT')
          WHERE u.username=CONVERT(nvarchar(100),0x{key})"""))


HEALTH = r"""$ErrorActionPreference='Stop'
Get-Date -Format s
(Get-ScheduledTask -TaskName 'YINJIA-MES').State
(Invoke-WebRequest http://127.0.0.1:8090/ -UseBasicParsing -TimeoutSec 6).StatusCode
Get-Process java | Select-Object Id,StartTime | Format-Table
Get-ChildItem C:\yinjia\*.log,C:\yinjia\logs\* -File -ErrorAction SilentlyContinue |
 Sort-Object LastWriteTime -Descending | Select-Object -First 10 Name,Length,LastWriteTime | Format-Table
"""


def main():
    folder = ROOT / "_scratch/dc-scale-20261217"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / datetime.now().strftime("%Y%m%d-%H%M%S.log")).open("x", encoding="utf-8") as out:
        def log(value):
            print(value, file=out, flush=True)
        try:
            s = server()
            log(s.ps(HEALTH, check=True)[1])
            for db in DBS:
                log(query(s, db, "SET LOCK_TIMEOUT 3000; " + DEVICES))
            log(query(s, DBS[0], "SET LOCK_TIMEOUT 3000; " + HISTORY))
            rc, summary, _ = s.ps("try {\n" + ACCESS + "\n} catch { $_.Exception.GetType().Name; $_.InvocationInfo.ScriptLineNumber; exit 1 }")
            log(summary)
            if rc:
                return 1
            denied_reads(s, log)
            log("OK")
        except Exception as exc:
            log(type(exc).__name__)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
