"""仅发布号池单号扩容，复用现有 WinRM 检查、备份及单条迁移流程。"""
import hashlib
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _check import DBS, query, server
from _stage import require
import _go as go
import run_migrations

NAME = "migrate-allno-dh-20261223.sql"
SQL = ROOT / "tools" / NAME
DIGEST = "04c6fbd9c4fa74bdd77890529b27bab2be2a99d5f516786ca8878c210d569bf8"
OLD = "166B8308B4BA11142AAC0A9C450091053DEB8F7F66C8A79400CBB57811193E1A"
ENTRY = "assets/index-DKQ4vbbq.js"


def inspect(s, log, after):
    version = s.ps(r"""$ErrorActionPreference='Stop'
    (Get-FileHash C:\yinjia\app.jar).Hash
    [regex]::Match((Invoke-WebRequest http://127.0.0.1:8090/ -UseBasicParsing).Content,'assets/index-[\w-]+\.js').Value
    """, check=True)[1]
    log(version)
    require(version.splitlines() == [OLD, ENTRY], "app")
    for db in DBS:
        facts = query(s, db, f"""SET LOCK_TIMEOUT 5000;
        SELECT (SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM yj_panel),
          TYPE_NAME(user_type_id),max_length,is_nullable,
          (SELECT COUNT(*) FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.s_allno')
             AND name='ix_s_allno_lb_ny' AND is_disabled=0),
          (SELECT COUNT(*) FROM yj_schema_log WHERE script_name='{NAME}'),
          (SELECT COUNT(*) FROM yj_schema_log WHERE script_name='{NAME}' AND content_hash='{DIGEST}')
        FROM sys.columns WHERE object_id=OBJECT_ID('dbo.s_allno') AND name='dh';
        SELECT COUNT(*),CHECKSUM_AGG(BINARY_CHECKSUM(*)) FROM yj_field
          WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN');""")
        log(db + " " + facts)
        expected = "999|179|nvarchar|100|1|1|1|1" if after else "998|179|nvarchar|40|1|1|0|0"
        require(facts.splitlines() == [expected, ("342|1382313720","342|1379561208")[DBS.index(db)]], db)
        if after:
            result = query(s, db, """SET ANSI_WARNINGS ON;
              SELECT TOP 0 dh INTO #probe FROM dbo.s_allno;
              INSERT INTO #probe VALUES (N'liziwei-2026-12-23-01');
              SELECT LEN(dh),TRY_CAST(RIGHT(dh,2) AS int)+1 FROM #probe""")
            require(result == "21|2", "temporary pool")
            log(db + " temporary pool " + result)


def release(s, log, stamp):
    require(any(NAME in row and "待执行" in row for row in
                (ROOT / "deploy/部署台账.md").read_text("utf8").splitlines()), "ledger")
    go.OLD, go.SCRIPTS = OLD, (NAME,)
    go.backup(s, stamp, log)
    src = rf"C:\yinjia\backup\mig\allno-{stamp}"
    run_migrations.REMOTE_DIR = src + r"\tools"
    s.ps(rf"New-Item -ItemType Directory -Path '{src}\tools' -ErrorAction Stop | Out-Null", check=True)
    require(run_migrations.upload(s, NAME, SQL), "upload")
    go.digest = lambda name: DIGEST
    go.migrate(s, src, log)
    inspect(s, log, True)


if __name__ == "__main__":
    phase = sys.argv[1]
    require(phase in ("check", "go", "verify"), "phase")
    require(hashlib.sha256(SQL.read_bytes()).hexdigest() == DIGEST, "digest")
    require(NAME in (ROOT / "tools/db-migrations.txt").read_text("utf8").splitlines(), "manifest")
    stamp = time.strftime("%Y%m%d-%H%M%S")
    out = ROOT / "_scratch/allno-20261223"
    out.mkdir(parents=True, exist_ok=True)
    with (out / f"{phase}-{stamp}.log").open("x", encoding="utf8") as fp:
        def log(msg):
            print(time.strftime("%H:%M:%S"), msg, file=fp, flush=True)
        try:
            log(phase)
            conn = server()
            inspect(conn, log, phase == "verify")
            log("CHECK-OK")
            if phase == "go":
                release(conn, log, stamp)
            log("RESULT: ALL-OK")
        except Exception as exc:
            log("RESULT: FAIL-" + type(exc).__name__)
            raise
