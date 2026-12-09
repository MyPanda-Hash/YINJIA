"""鍦ㄦ湇鍔″櫒涓婅ˉ璺?DbSync(鎶婁袱鏉?2026-12-15 杩佺Щ鐨勫搱甯岃杩?yj_schema_log)銆?
鐢ㄦ硶(寮€鍙戞満):python tools/archive/_sdn-deploy-20261215/db-sync-on-server.py
鍓嶆彁:閮ㄧ讲鑴氭湰宸插湪鏈嶅姟鍣ㄧ暀涓嬫簮鐮佹爲 C:\\yj-deploy\\_src\\YINJIA-<ref>\\tools銆?"""

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(r"D:\YINJIA-main\deploy\winrm").resolve()))
from winrm_client import connect  # noqa: E402

SRC_GLOB = r"C:\yj-deploy\_src"

s = connect()
rc, out, err = s.ps(f"Get-ChildItem -Directory '{SRC_GLOB}' | Select-Object -ExpandProperty FullName")
roots = [ln.strip() for ln in (out or "").splitlines() if ln.strip().startswith("C:")]
if not roots:
    raise SystemExit(f"[澶辫触] 鏈嶅姟鍣ㄤ笂娌℃湁婧愮爜鏍? {out} {err}")
root = sorted(roots)[-1]
tools = root + r"\tools"
print(f"[i] 婧愮爜鏍? {root}")

ps = rf"""
$tools = '{tools}'
Set-Location $tools
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-25.0.4.101-hotspot'
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
Write-Output ('JAVA ' + $java)
foreach ($db in @('HSDZ_MES', 'HSDZ_MES_TEST')) {{
  $env:YINJIA_SQL_DB = $db
  Write-Output ('===== ' + $db + ' =====')
  & $java -Dstdout.encoding=UTF-8 -Dfile.encoding=UTF-8 -cp lib\mssql-jdbc.jar DbSync.java 2>&1 |
    Select-Object -Last 12
}}
Write-Output '--- schema_log 琛屾暟 ---'
& sqlcmd -S localhost -E -h -1 -W -Q "SET NOCOUNT ON; USE HSDZ_MES; SELECT COUNT(*) FROM yj_schema_log" 2>&1
& sqlcmd -S localhost -E -h -1 -W -Q "SET NOCOUNT ON; USE HSDZ_MES_TEST; SELECT COUNT(*) FROM yj_schema_log" 2>&1
"""

rc, out, err = s.ps(ps)
print(out)
if err:
    print("[stderr]", err[:2000])
print("[rc]", rc)
