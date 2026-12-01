import sys, os
sys.stdout.reconfigure(encoding="utf-8")
from winrm import Session
ep = "http://36.140.66.163:5985/wsman"
s = Session(ep, auth=("administrator", os.environ["YJ_PROBE_PASS"]), transport="basic", operation_timeout_sec=120, read_timeout_sec=180)
ps = r"""
$ErrorActionPreference='Stop'
$src = Get-ChildItem 'C:\yj-deploy\_src' -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1
"SRC: $($src.FullName)"
$root = $src.FullName
$jar = Join-Path $root 'tools\lib\mssql-jdbc.jar'
if (-not (Test-Path $jar)) { "NO-JDBC: $jar"; exit 0 }
Push-Location (Join-Path $root 'tools')
$out = & java '-Dstdout.encoding=UTF-8' -cp 'lib\mssql-jdbc.jar' verify/FourDocAudit.java HSDZ_MES 2>&1
Pop-Location
$out | Select-Object -Last 12
"""
r = s.run_ps(ps)
print((r.std_out or b"").decode("utf-8","replace"))
e = (r.std_err or b"").decode("utf-8","replace")
if e and "CLIXML" not in e:
    print("[stderr]", e[:500])
