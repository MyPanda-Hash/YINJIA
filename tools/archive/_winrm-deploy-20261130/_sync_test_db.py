#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
_sync_test_db.py — 在**服务器本机**把 HSDZ_MES(正式库)整库还原成 HSDZ_MES_TEST(测试库,含数据)

为什么要在服务器上做:生产服务器只开 3389/8090/5985,开发机连不到 1433;
而测试库要和正式库「同结构 + 同数据」,最省事就是拿正式库的备份原地还原一份。

做法 = 仓库 tools/scripts/make-test-db.ps1 同一套逻辑(备份 → FILELISTONLY 取逻辑名 → MOVE + REPLACE
还原 → 授权 yinjia db_owner → 汇总),只是**在服务器上跑**:
  ① 把脚本按 base64 分块上传(WinRM 单条命令有长度上限,CHUNK=1500);
  ② 用 PowerShell 执行(Windows 集成认证 = sysadmin);
  ③ 还原完回报两张库的表数/关键表行数,供交叉核对。

⚠ 会覆盖服务器上的 HSDZ_MES_TEST 全部数据(用户明确要求"测试库也要和正式库同步更新,数据也同步")。
还原期间 8090 里连测试库的连接会被 ROLLBACK IMMEDIATE 踢掉(Hikari 自愈,正式库连接不受影响)。
"""
import base64
import os
import sys
import time

from winrm import Session

HOST = os.environ.get("YJ_PROBE_HOST", "36.140.66.163")
PORT = int(os.environ.get("YJ_PROBE_PORT", "5985"))
USER = os.environ.get("YJ_PROBE_USER", "administrator")
PASS = os.environ.get("YJ_PROBE_PASS", "")
LOCAL_SCRIPT = r"D:\YINJIA-main\tools\scripts\make-test-db.ps1"
REMOTE_DIR = r"C:\yj-deploy"
REMOTE_SCRIPT = REMOTE_DIR + r"\make-test-db.ps1"
CHUNK = 1500

if not PASS:
    print("[FATAL] 缺 YJ_PROBE_PASS")
    sys.exit(2)

endpoint = f"http://{HOST}:{PORT}/wsman"
sess = Session(endpoint, auth=(USER, PASS), transport="basic", operation_timeout_sec=3600, read_timeout_sec=3700)


def ps(script: str, timeout_note: str = "") -> tuple[int, str, str]:
    t0 = time.time()
    r = sess.run_ps(script)
    out = (r.std_out or b"").decode("utf-8", "replace")
    err = (r.std_err or b"").decode("utf-8", "replace")
    if err.startswith("#< CLIXML"):
        err = "\n".join(ln for ln in err.split("\n") if not ln.startswith("<Objs"))
    print(f"      · {timeout_note or 'ps'} rc={r.status_code} 用时 {time.time() - t0:.1f}s")
    return r.status_code, out, err


# ── ① 上传脚本(base64 分块,避免命令行长度上限) ──
raw = open(LOCAL_SCRIPT, "rb").read()
b64 = base64.b64encode(raw).decode("ascii")
print(f"[1] 上传 make-test-db.ps1 到 {REMOTE_SCRIPT}({len(raw)} 字节,{len(b64)} base64 字符)")

b64_path = REMOTE_DIR + r"\_mtd.b64"
ps(f"New-Item -ItemType Directory -Path '{REMOTE_DIR}' -Force | Out-Null; "
   f"if (Test-Path '{b64_path}') {{ Remove-Item '{b64_path}' -Force }}; 'ok'", "清旧文件")

for i in range(0, len(b64), CHUNK):
    part = b64[i:i + CHUNK]
    rc, out, err = ps(f"Add-Content -LiteralPath '{b64_path}' -Value '{part}' -NoNewline -Encoding ascii; 'A'",
                      f"块 {i // CHUNK + 1}/{(len(b64) + CHUNK - 1) // CHUNK}")
    if rc != 0:
        print("[FATAL] 上传失败:", err[:400])
        sys.exit(3)

rc, out, err = ps(
    f"$b = Get-Content -LiteralPath '{b64_path}' -Raw; "
    f"[IO.File]::WriteAllBytes('{REMOTE_SCRIPT}', [Convert]::FromBase64String($b)); "
    f"'WROTE ' + (Get-Item '{REMOTE_SCRIPT}').Length"
)
print("    ", out.strip())
if rc != 0 or "WROTE" not in out:
    print("[FATAL] 落盘失败:", err[:400])
    sys.exit(4)

# ── ② 在服务器上执行还原 ──
print("[2] 在服务器上执行:备份 HSDZ_MES → 还原为 HSDZ_MES_TEST(含数据,覆盖旧测试库)")
print("      (整库备份/还原,可能几分钟,请等)")
rc, out, err = ps(
    "& powershell -NoProfile -ExecutionPolicy Bypass -File '" + REMOTE_SCRIPT + "' "
    "-Source HSDZ_MES -Target HSDZ_MES_TEST -BackupDir 'C:\\yinjia\\backup' 2>&1 | Out-String",
    "make-test-db.ps1"
)
print(out.strip()[-3000:])
if err:
    print("[stderr]", err[:800])
if rc != 0:
    print(f"[FATAL] 还原脚本返回 rc={rc}")
    sys.exit(5)

# ── ③ 交叉核对:两库的表数 + 关键业务表行数 + 迁移台账 ──
print("[3] 交叉核对(两库表数 / 关键表行数 / yj_schema_log)")
check = r"""
$ErrorActionPreference='Stop'
$q = @"
SET NOCOUNT ON;
SELECT 'DB|' + name + '|tables=' + CAST((SELECT COUNT(*) FROM sys.tables) AS varchar(20)) AS info
FROM sys.databases WHERE name IN ('HSDZ_MES','HSDZ_MES_TEST');
SELECT 'LOG|HSDZ_MES|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES.dbo.yj_schema_log;
SELECT 'LOG|HSDZ_MES_TEST|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES_TEST.dbo.yj_schema_log;
SELECT 'ROWS|HSDZ_MES|sl_recv|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES.dbo.sl_recv;
SELECT 'ROWS|HSDZ_MES_TEST|sl_recv|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES_TEST.dbo.sl_recv;
SELECT 'ROWS|HSDZ_MES|qc_insp|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES.dbo.qc_insp;
SELECT 'ROWS|HSDZ_MES_TEST|qc_insp|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES_TEST.dbo.qc_insp;
SELECT 'ROWS|HSDZ_MES|bd_sale_out|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES.dbo.bd_sale_out;
SELECT 'ROWS|HSDZ_MES_TEST|bd_sale_out|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES_TEST.dbo.bd_sale_out;
SELECT 'ROWS|HSDZ_MES|yj_field|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES.dbo.yj_field;
SELECT 'ROWS|HSDZ_MES_TEST|yj_field|' + CAST(COUNT(*) AS varchar(20)) FROM HSDZ_MES_TEST.dbo.yj_field;
"@
& sqlcmd -S localhost -E -b -I -W -h -1 -Q $q -f 65001 2>&1
"""
rc2, out2, err2 = ps(check, "核对")
print(out2.strip())
if err2 and "CLIXML" not in err2:
    print("[stderr]", err2[:500])
