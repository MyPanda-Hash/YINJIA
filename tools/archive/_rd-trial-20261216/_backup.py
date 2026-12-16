"""现场立项清理的正式库备份只读校验。沿用现场发布的 WinRM 连接、主机校验和备份目录。"""
import argparse
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _stage import DBS, query, require, server

OUT = ROOT / "_scratch/rd-trial-1216"
DB = DBS[0]
BAK = r"C:\SQLBackup\YINJIA-MES\before-rd-trial-20261216\HSDZ_MES_manual_20261216-231103.bak"
BOARD = "1245,1246,1247,1248,1249,1252,1253,1254"
APPS = ",".join(f"'LXA-2026-11-{n:04d}'" for n in (9, 11, 13, 17, 19, 31, 32))
PLANS = ",".join(f"'LXB-2026-11-{n:04d}'" for n in (1, 2, 5, 9, 10, 12)) + ",'LXB-2026-12-0001'"


def validate(s, log, after=False):
    require(DB == "HSDZ_MES", "database")
    numbers = query(s, DB, f"""SET LOCK_TIMEOUT 5000;
        SELECT DB_NAME(),
        (SELECT COUNT(*) FROM dbo.rd_progress_detail WHERE id IN ({BOARD}) AND ISNULL(asp_cancel,'N')<>'Y'),
        (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code='RD_APPROVAL' AND doc_no IN ({APPS}) AND canceled='Y'),
        (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE panel_code='RD_PLAN' AND doc_no IN ({PLANS}) AND canceled='Y'),
        (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE ((panel_code='RD_ALKALINE' AND doc_no='PH-2026-11-0002')
           OR (panel_code='RD_DROP_PREC' AND doc_no='DP-2026-11-0001')) AND canceled='Y')""")
    log("SCOPE " + numbers)
    require(numbers == ("HSDZ_MES|0|7|7|2" if after else "HSDZ_MES|8|0|0|0"), "scope")


def verify(s, log):
    size = s.ps(rf"""$ErrorActionPreference='Stop'
        & sqlcmd -S localhost -E -b -Q "RESTORE VERIFYONLY FROM DISK=N'{BAK}' WITH CHECKSUM" *> $null
        if($LASTEXITCODE) {{exit 3}}
        (Get-Item -LiteralPath '{BAK}').Length""", check=True)[1]
    require(size.isdigit() and int(size) > 0, "size")
    verified = query(s, DB, rf"""SELECT COUNT(*) FROM msdb.dbo.backupset b
        JOIN msdb.dbo.backupmediafamily f ON f.media_set_id=b.media_set_id
        WHERE b.database_name=DB_NAME() AND f.physical_device_name=N'{BAK}'
        AND b.type='D' AND b.has_backup_checksums=1
        AND b.is_damaged=0 AND b.backup_finish_date IS NOT NULL""")
    require(verified == "1", "msdb")
    digest = s.ps(rf"(Get-FileHash -LiteralPath '{BAK}' -Algorithm SHA256).Hash", check=True)[1]
    require(re.fullmatch("[A-F0-9]{64}", digest), "hash")
    log(f"VERIFIED {DB} {BAK} {size} {digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["check", "verify", "after"])
    mode = parser.parse_args().mode
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / (mode+".log")).open("x", encoding="utf-8") as fp:
        def record(msg):
            print(msg, file=fp, flush=True)
        try:
            session = server()
            record("CONNECTED")
            if mode == "verify":
                verify(session, record)
            else:
                validate(session, record, mode == "after")
            record("PASS")
        except Exception as error:
            record("FAIL-" + type(error).__name__)
            raise SystemExit(1)
