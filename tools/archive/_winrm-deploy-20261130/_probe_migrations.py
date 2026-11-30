#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
_probe_migrations.py — 只读:把服务器 yj_schema_log 的(脚本名, 哈希)捞回来,
并与本地 tools/db-migrations.txt 链逐条比对,算出**服务器上还没跑**的脚本清单。

不执行任何 SQL 变更(只 SELECT)。
输出两段:
  ① 服务器台账摘要:总行数 / 最近 15 条
  ② 待办迁移:本地链里有、服务器台账里没有(或哈希不一致)的脚本(按链内顺序)
"""
import hashlib
import os
import sys
from pathlib import Path

from winrm import Session

HOST = os.environ.get("YJ_PROBE_HOST", "36.140.66.163")
PORT = int(os.environ.get("YJ_PROBE_PORT", "5985"))
USER = os.environ.get("YJ_PROBE_USER", "administrator")
PASS = os.environ.get("YJ_PROBE_PASS", "")
REPO = Path(r"D:\YINJIA-main")

if not PASS:
    print("[FATAL] 缺 YJ_PROBE_PASS")
    sys.exit(2)

endpoint = f"http://{HOST}:{PORT}/wsman"
sess = Session(endpoint, auth=(USER, PASS), transport="basic", operation_timeout_sec=60, read_timeout_sec=120)

SQL = r"""
$ErrorActionPreference='Stop'
$sc = Get-Command sqlcmd -ErrorAction SilentlyContinue
if (-not $sc) { 'NO-SQLCMD'; exit 0 }
$q = "SET NOCOUNT ON; SELECT 'ROW|' + ISNULL([script_name],'') + '|' + ISNULL([content_hash],'') FROM dbo.yj_schema_log"
& sqlcmd -S localhost -d HSDZ_MES -E -h -1 -W -s "|" -Q $q -f 65001 2>&1
'---COUNT---'
& sqlcmd -S localhost -d HSDZ_MES -E -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM dbo.yj_schema_log" -f 65001 2>&1
"""

print("[..] 连接并查询 yj_schema_log(只读)...")
r = sess.run_ps(SQL)
out = (r.std_out or b"").decode("utf-8", "replace")
err = (r.std_err or b"").decode("utf-8", "replace")
if "NO-SQLCMD" in out:
    print("[FATAL] 服务器上没有 sqlcmd")
    sys.exit(3)
if r.status_code != 0:
    print(f"[FATAL] 查询失败 rc={r.status_code}\n{err[:800]}\n{out[:800]}")
    sys.exit(4)

server_rows: dict[str, str] = {}
count = None
in_count = False
for line in out.splitlines():
    line = line.strip()
    if line == "---COUNT---":
        in_count = True
        continue
    if in_count:
        if line.isdigit():
            count = int(line)
        continue
    if not line.startswith("ROW|"):
        continue
    parts = line.split("|")
    if len(parts) >= 3:
        name, h = parts[1].strip(), parts[2].strip()
        if name:
            server_rows[name] = h

print(f"\n① 服务器 yj_schema_log: {count if count is not None else len(server_rows)} 行(脚本名去重 {len(server_rows)} 个)")

chain = REPO / "tools" / "db-migrations.txt"
pending, same, missing_file = [], 0, []
for raw in chain.read_text(encoding="utf-8", errors="replace").splitlines():
    s = raw.strip()
    if not s or s.startswith("#"):
        continue
    if not s.lower().endswith(".sql"):
        continue
    p = REPO / "tools" / s
    if not p.exists():
        missing_file.append(s)
        continue
    h = hashlib.sha256(p.read_bytes()).hexdigest()
    if s not in server_rows:
        pending.append((s, "服务器台账里没有", h[:12]))
    elif server_rows[s] != h:
        pending.append((s, "哈希不一致(内容改过/未重跑)", h[:12]))
    else:
        same += 1

print(f"② 本地链:{same} 条已一致, **{len(pending)} 条待跑**, {len(missing_file)} 条本地缺文件")
if missing_file:
    print("   本地缺文件:", ", ".join(missing_file[:10]))
for name, why, h12 in pending:
    print(f"   - {name}  ← {why} (本地 {h12})")
