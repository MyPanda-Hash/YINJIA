"""#161、#162 立项取号。复用现有部署工具，只允许指定提交，分开构建、换包、复验。"""
import argparse
from pathlib import Path
import re
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_winrm-20261214"))
from _check import DBS, check, deploy_src, query, server
from _stage import BASE, jar_info, require
import _go as go

SHA = "052060d34ff1a2ee410adb8ff7171560d6f3170a"
COMPAT = "a5fa8e13749493978537c5fda187dac921443a62"
RELEASE = 161
# 使用 git show 的原始字节（Windows 工作副本与 git archive 可能转换换行）。
SOURCE = "5C0022753A1F0EE4A07E61485D82A78B0ED380950E149DAD4A740D0614E60E6D"
OLD = go.OLD = "A514FA84F3EC482E0C188B9B47E43FB1BFCD4BF27E456A1CE189D1118D9EA2FB"
ENTRY = "assets/index-DJA-o6-o.js"
OUT = ROOT / "_scratch/approval-lock-1216"


def inspect(s, expected, log):
    rows = []
    check(s, rows.append)
    data = "\n".join(rows)
    for row in rows:
        if re.match(r"^(jar|chunk|built|ledger|1\||2026-)", row):
            log(row.splitlines()[0])
    require(expected in data and ENTRY in data and "Running" in data, "app-changed")
    require(data.count("1|983|178|") == 2, "db-changed")
    require(s.cfg["repo"]["owner"] == "MyPanda-Hash" and s.cfg["repo"]["name"] == "YINJIA", "repo")
    for db, checksum in zip(DBS, ["1382313720", "1379561208"]):
        row = query(s, db, """SELECT COUNT(*),CHECKSUM_AGG(BINARY_CHECKSUM(*)),
            (SELECT COUNT(*) FROM dbo.yj_panel WHERE panel_code='RD_APPROVAL')
            FROM dbo.yj_field WHERE panel_code IN ('QC_RECV','QC_INSP','QC_RETURN','PURCHASE_IN')""")
        log(db+" FOUR "+row)
        require(row == "342|"+checksum+"|1", "panel-check")
        if RELEASE == 162:
            # 两库都用实际编号查询读客户尾号，避免空表单验证在客户校验处提前返回。
            row = query(s, db, """SET LOCK_TIMEOUT 5000;
                DECLARE @prefix nvarchar(60)=N'KH00019'+CONVERT(char(8),GETDATE(),112);
                SELECT compatibility_level, (SELECT ISNULL(MAX(TRY_CAST(RIGHT(RTRIM(文档编号),2) AS int)),0)
                FROM dbo.rd_approval WHERE LEFT(文档编号,LEN(@prefix))=@prefix
                AND LEN(文档编号)=LEN(@prefix)+2 AND RIGHT(RTRIM(文档编号),2) LIKE '[0-9][0-9]')
                FROM sys.databases WHERE name=DB_NAME()""")
            log(db+" COMPAT|MAX "+row)
            require(re.fullmatch(r"\d{2,3}\|\d{1,2}", row), "customer-sequence")
    log("RESULT: CHECK-OK")


def source(s, work):
    src = work+"\\_src\\YINJIA-"+SHA
    file = src+r"\backend\src\main\java\com\yinjia\mes\service\ButtonService.java"
    require(s.ps(f"(Get-FileHash -LiteralPath '{file}').Hash", check=True)[1] == SOURCE, "source")
    return src


def fetch(s, log):
    inspect(s, OLD, log)
    work = BASE+time.strftime(r"\p%m%d%H%M%S")
    log("WORK "+work)
    require(not s.exists(work), "work-exists")
    log("FETCH "+SHA)
    src = deploy_src.fetch_source(s, s.cfg, work, SHA)
    require(src == work+"\\_src\\YINJIA-"+SHA, "ref")


def build(s, log):
    inspect(s, OLD, log)
    text = (OUT/"stage.log").read_text("utf8")
    require("FETCH "+SHA in text and "RESULT: CHECK-OK" in text, "fetch")
    work = re.search(r"WORK (C:\\yj-deploy\\p\d{10})$", text, re.M).group(1)
    log("WORK "+work)
    src = source(s, work)
    log("SOURCE "+SOURCE)
    require(not s.exists(work+r"\app-new.jar"), "exists")
    mvn = deploy_src.ensure_maven(s, BASE)
    info = jar_info(s, deploy_src.build_jar(s, src, mvn, work))
    log("ARTIFACT "+" ".join(info))
    require(info[0] == ENTRY and info[1] != OLD, "artifact")
    log("RESULT: STAGE-OK")


def staged():
    text = (OUT/"build.log").read_text("utf8")
    require(text.rstrip().endswith("RESULT: STAGE-OK") and "SOURCE "+SOURCE in text, "stage")
    work = re.search(r"WORK (C:\\yj-deploy\\p\d{10})$", text, re.M).group(1)
    info = re.search(r"ARTIFACT (assets/index-[\w-]+\.js) ([0-9A-F]{64}) (\d+)$", text, re.M).groups()
    require(info[1] != OLD and info[0] == ENTRY, "version")
    return work, list(info)


def verify(s, log):
    _, info = staged()
    inspect(s, info[1], log)
    require(jar_info(s, go.APP) == info, "deployed-artifact")
    go.smoke(s, log, approval=True)
    log("RESULT: ALL-OK")


def swap(s, log):
    work, info = staged()
    jar = work+r"\app-new.jar"
    ledger = (ROOT/"deploy/部署台账.md").read_text("utf-8-sig")
    require(any(r.startswith(f"| {RELEASE} |") and SHA[:10] in r and info[1][:8] in r and "待执行" in r
                for r in ledger.splitlines()), "ledger")
    inspect(s, OLD, log)
    source(s, work)
    require(jar_info(s, jar) == info, "jar")
    stamp = time.strftime("%Y%m%d-%H%M%S")
    log("BACKUP "+stamp)
    go.backup(s, stamp, log)
    inspect(s, OLD, log)
    require(jar_info(s, jar) == info, "recheck")
    log("SWAP")
    cfg = dict(s.cfg, server=dict(s.cfg["server"], host="127.0.0.1"))
    rollback = deploy_src.swap_and_restart(s, cfg, jar, True)
    require(re.fullmatch(r"C:\\yinjia\\backup\\app-\d{8}-\d{6}\.jar", rollback), "backup-name")
    log("LOGIN-OK ROLLBACK "+rollback)
    require(s.ps(f"(Get-FileHash -LiteralPath '{rollback}').Hash", check=True)[1] == OLD, "backup")
    verify(s, log)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ref", required=True, choices=[SHA, COMPAT])
    actions = {"stage": fetch, "build": build, "go": swap, "verify": verify}
    parser.add_argument("action", choices=actions)
    args = parser.parse_args()
    if args.ref == COMPAT:
        RELEASE = 162
        SHA = COMPAT
        SOURCE = "719209242E735BFB046DACED61BD4724808589E7C6BCADC70EA0510633328C2F"
        OLD = go.OLD = "F8CE0608B98F5761C355E3994864D1850B509406BE2AE41C0758D93A1E993AC8"
        OUT = ROOT / "_scratch/approval-number-1216"
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT/(args.action+".log")).open("x", encoding="utf8") as fp:
        def record(row):
            print(time.strftime("%H:%M:%S"), row, file=fp, flush=True)
        try:
            actions[args.action](server(), record)
        except Exception as exc:
            codes = re.findall(r"(?:SRC|MAVEN|FRONTEND|BUILD|NO-JAR)[A-Z-]+", str(exc))
            reason = str(exc) if re.fullmatch("[a-z0-9-]+", str(exc)) else type(exc).__name__+" "+",".join(codes)
            record("RESULT: FAIL-"+reason)
            raise SystemExit(1)
