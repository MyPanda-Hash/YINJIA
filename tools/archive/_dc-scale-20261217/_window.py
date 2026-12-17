"""同一时间窗只读对照电子秤上报、设备心跳、采样和扫码端请求；不调用监控接口。"""
from datetime import datetime
from hashlib import sha256
import sys
from time import sleep

from _diagnose import DBS, ROOT, query, server

CLASSES = r"""$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
$proc=Get-Process -Id (Get-NetTCPConnection -LocalPort 8090 -State Listen | Select-Object -First 1).OwningProcess
$jar=Get-Item -LiteralPath 'C:\yinjia\app.jar'
if($proc.ProcessName -ne 'java' -or $jar.LastWriteTime -gt $proc.StartTime){exit 3}
$file=[IO.File]::Open($jar.FullName,'Open','Read','ReadWrite')
$zip=[IO.Compression.ZipArchive]::new($file,[IO.Compression.ZipArchiveMode]::Read)
$digest=[Security.Cryptography.SHA256]::Create()
try {
 foreach($name in 'controller/DcController','service/DcService','service/DcPlatformService'){
  $in=$zip.GetEntry("BOOT-INF/classes/com/yinjia/mes/$name.class").Open()
  try {
   $hash=[BitConverter]::ToString($digest.ComputeHash($in)).Replace('-','')
   "$name $hash"
  } finally {$in.Dispose()}
 }
} finally {$digest.Dispose();$zip.Dispose();$file.Dispose()}
"""


def compare(s, out):
    classes = ROOT / "backend/target/classes/com/yinjia/mes"
    for line in s.ps(CLASSES, check=True)[1].splitlines():
        name, remote = line.split()
        if name not in ("controller/DcController", "service/DcService", "service/DcPlatformService"):
            raise ValueError("class")
        local = sha256((classes / (name + ".class")).read_bytes()).hexdigest().upper()
        print("live", name, remote, "matches-local", remote == local, file=out)
    print(query(s, DBS[0], SNAPSHOT), file=out)


SNAPSHOT = """SET LOCK_TIMEOUT 2000;
SELECT 'DZ-001',CONVERT(varchar(23),SYSDATETIME(),121),
 CONVERT(varchar(23),d.last_seen_at,121),d.asp_user2,
 x.id,CONVERT(varchar(23),x.collect_at,121),x.value_num,
 (SELECT MAX(s.id) FROM bs_dc_sample s WHERE s.device_id=d.id),
 p.enabled,p.unit,p.low_limit,p.high_limit
FROM bs_dc_device d JOIN bs_dc_point p ON p.device_id=d.id
OUTER APPLY (SELECT TOP 1 s.id,s.collect_at,s.value_num FROM bs_dc_sample s
 WHERE s.point_id=p.id AND ISNULL(s.asp_cancel,'N')<>'Y' ORDER BY s.id DESC) x
WHERE d.code='DZ-001' AND d.asp_cancel='N' AND p.code='W01' AND p.asp_cancel='N'"""

REQUESTS = r"""$ErrorActionPreference='Stop'
$rows=foreach($row in (Get-Content -Encoding UTF8 -LiteralPath 'C:\yinjia\logs\access.log' -Tail 4000)){
 if($row.Length -lt 24 -or $row.Substring(0,23) -lt $start -or $row.Substring(0,23) -gt $end){continue}
 if($row -match 'factory=(YJ(?:_TEST)?) .* /api/dc/(ingest/text|ingest|heartbeat|monitor) (\d+)ms status=(\d+) code=([\d-]+)'){
  [pscustomobject]@{key="$($Matches[1]) $($Matches[2]) $($Matches[4]) $($Matches[5])";ms=[int]$Matches[3];at=$row.Substring(11,12)}
 }
}
$rows | Group-Object key | ForEach-Object {
 $stats=$_.Group | Measure-Object ms -Maximum -Average
 "live $($_.Name) n=$($_.Count) first=$($_.Group[0].at) last=$($_.Group[-1].at) avgMs=$([int]$stats.Average) maxMs=$($stats.Maximum)"
}
"""


def sample(s, out):
    times = []
    for i in range(9):
        if i:
            sleep(2)
        line = query(s, DBS[0], SNAPSHOT)
        print(line, file=out, flush=True)
        stamp = line.split("|")[1]
        times.append(datetime.strptime(stamp, "%Y-%m-%d %H:%M:%S.%f").isoformat(" ", timespec="milliseconds"))
    bounds = f"$start='{times[0]}';$end='{times[-1]}'\n"
    print(s.ps(bounds + REQUESTS, check=True)[1], file=out)
    print(query(s, DBS[0], """SET LOCK_TIMEOUT 2000;
      SELECT TOP 10 d.code,s.id,s.collect_at,s.value_num FROM bs_dc_sample s
      JOIN bs_dc_device d ON d.id=s.device_id JOIN bs_dc_point p ON p.id=s.point_id
      WHERE d.code='DZ-001' AND p.code='W01' AND ISNULL(s.asp_cancel,'N')<>'Y'
      ORDER BY s.id DESC"""), file=out)


if __name__ == "__main__":
    folder = ROOT / "_scratch/dc-scale-20261217"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / datetime.now().strftime("%Y%m%d-%H%M%S-window.log")).open("x", encoding="utf-8") as fp:
        try:
            if sys.argv[1:] == ["--classes"]:
                compare(server(), fp)
            else:
                sample(server(), fp)
            print("OK", file=fp)
        except Exception as err:
            print(type(err).__name__, file=fp)
            raise SystemExit(1)
