"""#154 用已推送 SHA 单独构建，应用与 SQL 保持原状。输出仅含部署指纹和检查结果。"""
import argparse
import hashlib
import re
import time

from _check import OUT, ROOT, DBS, check, deploy_src, query, server

SHA = "ac941baeaf867e39077b81ca0a32ad5d1ae0c1d8"
OLD = "C98567B999AD7EFB5EB0BD89666EF5FD2863FFF0A6B8F5DCDBE5E6275AFB8BDF"
SKIP = (
    "migrate-approval-project-name-20261212.sql",
    "migrate-rdprogress-panelname-20261213.sql",
    "migrate-sample-qcinsp-recover-20261214.sql",
)
SCRIPTS = (
    "migrate-wo-pick-stale-qty-20261211.sql",
    "migrate-wo-bom-sheet-20261211.sql",
    "migrate-mix-job-weigh-20261214.sql",
    "migrate-wo-frame-label-20261214.sql",
    "migrate-wo-finish-label-20261214.sql",
    "migrate-finish-bin-20261214.sql",
    "migrate-qc-tc-in-material-20261214.sql",
)
BASE = r"C:\yj-deploy"
BACK = r"C:\yinjia\backup"


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def digest(name):
    return hashlib.sha256((ROOT / "tools" / name).read_bytes()).hexdigest()


def before(s, log):
    lines = []
    check(s, lines.append)
    for line in lines:
        log(line)
    data = "\n".join(lines)
    require(OLD in data and "assets/index-CF1Al8Pn.js" in data and "Running" in data, "version")
    require(data.count("1|971|174|") == 2, "db-snapshot")
    for name in SKIP:
        require(data.count(name + "|" + digest(name)) == 2, "history")
    require(all(name not in data for name in SCRIPTS), "already-applied")
    require(s.cfg["repo"]["owner"] == "MyPanda-Hash" and s.cfg["repo"]["name"] == "YINJIA", "repo")
    manifest = (ROOT / "tools/db-migrations.txt").read_text("utf-8-sig").splitlines()
    require(tuple(x for x in manifest if x in SCRIPTS) == SCRIPTS, "manifest")
    for db, expected in zip(DBS, ["342|1382313720", "342|1379561208"]):
        # 四单只留校验值，防止误改既有配置
        val = query(s, db, """SELECT COUNT(*),CHECKSUM_AGG(BINARY_CHECKSUM(*)) FROM yj_field
            WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN')""")
        log("FOUR " + db + " " + val)
        require(val == expected, "fourdoc")
    log("RESULT: CHECK-OK")


def jar_info(s, jar):
    info = s.ps(rf"""$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z=[IO.Compression.ZipFile]::OpenRead('{jar}')
    try {{
      $r=[IO.StreamReader]::new($z.GetEntry('BOOT-INF/classes/static/index.html').Open())
      $entry=[regex]::Match($r.ReadToEnd(),'assets/index-[\w-]+\.js').Value
      $r.Close()
      if (!$entry -or !$z.GetEntry("BOOT-INF/classes/static/$entry")) {{throw 'index'}}
      if (!$z.GetEntry("BOOT-INF/classes/com/yinjia/mes/service/DraftNumberService.class")) {{throw 'hotfix'}}
      foreach($c in 'FinishBinController','ProductionTraceController','FinishLabelController','FrameLabelController') {{
        if (!$z.GetEntry("BOOT-INF/classes/com/yinjia/mes/controller/$c.class")) {{throw 'class'}}
      }}
      Write-Output $entry
    }} finally {{$z.Dispose()}}
    (Get-FileHash '{jar}' -Algorithm SHA256).Hash
    (Get-Item '{jar}').Length""", check=True)[1].splitlines()
    require(len(info) == 3 and re.fullmatch(r'assets/index-[\w-]+\.js', info[0]) and
            info[0] not in ("assets/index-DWl7Xi0s.js", "assets/index-CF1Al8Pn.js") and re.fullmatch("[A-F0-9]{64}", info[1])
            and info[1] != OLD and int(info[2]) > 50000000, "jar-info")
    return info


def sql_hashes(s, src):
    paths = ",".join("'" + name + "'" for name in SCRIPTS)
    result = s.ps(rf"""$ErrorActionPreference='Stop'
    foreach ($n in @({paths})) {{ (Get-FileHash -LiteralPath (Join-Path '{src}\tools' $n) -Algorithm SHA256).Hash }}""",
                  check=True)[1].lower().splitlines()
    require(result == [digest(n) for n in SCRIPTS], "sql-bytes")


def run(log):
    s = server()
    before(s, log)
    work = BASE + time.strftime(r"\p%m%d%H%M%S")
    log("WORK " + work)
    require(not s.exists(work), "stage-exists")
    mvn = deploy_src.ensure_maven(s, BASE)
    log("FETCH " + SHA + " " + time.strftime("%H:%M:%S"))
    src = deploy_src.fetch_source(s, s.cfg, work, SHA)
    require(src == work + "\\_src\\YINJIA-" + SHA, "ref")
    sql_hashes(s, src)
    log("SHA256-OK 7/7")
    log("BUILD " + time.strftime("%H:%M:%S"))
    jar = deploy_src.build_jar(s, src, mvn, work)
    log("ARTIFACT " + " ".join(jar_info(s, jar)))
    log("RESULT: STAGE-OK")


def stage():
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "stage.log").open("w", encoding="utf-8") as f:
        def write(msg):
            print(msg, file=f, flush=True)
        try:
            run(write)
        except Exception as exc:
            codes = re.findall(r'(?:SRC|MAVEN|FRONTEND|BUILD|NO-JAR)[A-Z-]+', str(exc))
            write("RESULT: FAIL-" + type(exc).__name__ + " " + ",".join(codes))
            if isinstance(exc, RuntimeError) and re.fullmatch(r'[a-z0-9-]+', str(exc)):
                write(str(exc))
            raise SystemExit(1)


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--ref", required=True, choices=[SHA])
    a.parse_args()
    stage()
