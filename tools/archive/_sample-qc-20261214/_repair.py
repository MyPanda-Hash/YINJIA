"""仅运行两单恢复脚本。先验证双库与现役包、全备和回滚包，再按正式→测试执行一次。"""
import contextlib
import hashlib
import io
import sys
import time
from _check import APP, DBS, ROOT, check, query, run
import run_migrations

OLD = "CF4D0F75BA04175F74B48726D8D802EBB5C29E7D42DE4A01FCCFE9FABDBD48F9"
NAME = "migrate-sample-qcinsp-recover-20261214.sql"
BACK = r"C:\yinjia\backup"


def require(ok, label):
    if not ok:
        raise RuntimeError(label)


def backup(s, log, stamp):
    for db, tag in zip(DBS, ("pre-deploy", "pre-deploy-test")):
        f = rf"{BACK}\{tag}-{stamp}.bak"
        result = s.ps(rf"""$ErrorActionPreference='Stop'
        if(Test-Path -LiteralPath '{f}') {{exit 1}}
        & sqlcmd -S localhost -E -b -Q "BACKUP DATABASE [{db}] TO DISK=N'{f}' WITH COPY_ONLY, FORMAT, INIT, CHECKSUM" *> $null
        if($LASTEXITCODE) {{exit 2}}
        & sqlcmd -S localhost -E -b -Q "RESTORE VERIFYONLY FROM DISK=N'{f}' WITH CHECKSUM" *> $null
        if($LASTEXITCODE) {{exit 3}}
        (Get-Item -LiteralPath '{f}').Length""", check=True)[1]
        require(result.isdigit() and int(result) > 0, "backup")
        log(f"VERIFIED {db} {f} {result}")
    old = rf"{BACK}\app-pre-{stamp}.jar"
    result = s.ps(rf"""$ErrorActionPreference='Stop'
        if(Test-Path -LiteralPath '{old}') {{exit 1}}
        Copy-Item -LiteralPath '{APP}' -Destination '{old}'
        (Get-FileHash '{old}' -Algorithm SHA256).Hash""", check=True)[1]
    require(result == OLD, "old-jar")
    log(f"VERIFIED {old} {result}")


def repair(s, log):
    lines = []
    check(s, lines.append)
    before = "\n".join(lines)
    log(before)
    require(OLD in before and "assets/index-DWl7Xi0s.js" in before and "Running" in before, "version")
    require(before.count("970|174|") == 2, "ledger")
    require("22|smm-2026-12-14-03|" in before and "23|smm-2026-12-14-03|" in before
            and "24|A-26121401|" in before and "25|A-26121401|" in before, "sample")
    require("QC_INSP|IJ-2026-12-0028|NULL|Y|cyx|2026-12-09 10:15:10.093" in before, "status")
    script = ROOT / "tools" / NAME
    digest = hashlib.sha256(script.read_bytes()).hexdigest()
    require(NAME in (ROOT / "tools/db-migrations.txt").read_text("utf-8-sig").splitlines(), "manifest")
    for db in DBS:
        require(query(s, db, f"SELECT COUNT(*) FROM yj_schema_log WHERE script_name='{NAME}'") == "0", "registered")
    stamp = time.strftime("%Y%m%d-%H%M%S")
    log("CHECK-OK " + digest)
    backup(s, log, stamp)
    run_migrations.REMOTE_DIR = rf"{BACK}\mig\sample-{stamp}"
    run_migrations.connect = lambda: s
    upload = run_migrations.upload

    def verified(conn, name, path):
        require(path == script and name == NAME and upload(conn, name, path), "upload")
        actual = conn.ps(rf"(Get-FileHash -LiteralPath '{run_migrations.REMOTE_DIR}\{NAME}' -Algorithm SHA256).Hash",
                         check=True)[1]
        return actual.lower() == digest

    run_migrations.upload = verified
    sys.argv = ["run_migrations.py", str(script)]
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rc = run_migrations.main()
    log(buf.getvalue())
    require(rc == 0 and "FAIL" not in buf.getvalue(), "migration")
    for db in DBS:
        value = query(s, db, f"""SELECT content_hash, (SELECT COUNT(*) FROM yj_schema_log)
          FROM yj_schema_log WHERE script_name='{NAME}';
          SELECT COUNT(*) FROM rd_sample_ext_detail WHERE 单据编号='A-26121401' AND id IN (22,23)
            AND LEN(产品整体规格)=9 AND LEN(样品数量)>0 AND asp_cancel='N';
          SELECT COUNT(*) FROM yj_form_approval a JOIN yj_doc_status d ON a.panel_code=d.panel_code
            AND a.form_no=d.doc_no AND a.operator=d.pending_by AND a.create_time=CONVERT(datetime2(3),d.pending_at)
            WHERE a.panel_code='QC_INSP' AND a.form_no='IJ-2026-12-0028' AND a.action='SUBMIT'
            AND a.result='PENDING' AND a.node_no=1 AND d.pending='Y' AND d.shr IS NULL""")
        log(db + " " + value)
        require(value.splitlines() == [digest + "|971"] + (["2", "1"] if db == DBS[0] else ["0", "0"]), "verification")
    check(s, log)


if __name__ == "__main__":
    run("server-repair.log", repair)
