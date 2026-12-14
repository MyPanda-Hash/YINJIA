"""两单修复通过后，从现役版本的独立分支部署。只换包，不运行额外迁移。"""
import argparse
import re
import time
from _check import APP, DBS, OUT, check, query, run
from _repair import OLD, NAME, require
import deploy_src

SHA = "a1e44ff40994bb5a4a6bbad91160b2b1414c79aa"
SQL = "127cce80c816bc7e8a4cc0f6b56307f168537329fdad836e32ea134dc06330cc"
BASE = r"C:\yj-deploy"


def inspect(s, path):
    lines = s.ps(rf"""$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z=[IO.Compression.ZipFile]::OpenRead('{path}')
    try {{
        $r=[IO.StreamReader]::new($z.GetEntry('BOOT-INF/classes/static/index.html').Open())
        $entry=[regex]::Match($r.ReadToEnd(),'assets/index-[\w-]+\.js').Value
        $r.Close()
        if (!$entry -or !$z.GetEntry("BOOT-INF/classes/static/$entry")) {{throw 'entry'}}
        if (!$z.GetEntry('BOOT-INF/classes/com/yinjia/mes/service/DraftNumberService.class')) {{throw 'service'}}
        Write-Output $entry
    }} finally {{$z.Dispose()}}
    (Get-FileHash -LiteralPath '{path}').Hash
    (Get-Item -LiteralPath '{path}').Length""", check=True)[1].splitlines()
    require(len(lines) == 3 and re.fullmatch(r"assets/index-[\w-]+\.js", lines[0])
            and lines[0] != "assets/index-DWl7Xi0s.js" and re.fullmatch("[A-F0-9]{64}", lines[1])
            and lines[1] != OLD and int(lines[2]) > 90000000, "artifact")
    return lines


def preflight(s, history, log):
    lines = []
    check(s, lines.append)
    data = "\n".join(lines)
    log(data)
    require(OLD in data and 'assets/index-DWl7Xi0s.js' in data and 'Running' in data, "version")
    require(data.count("971|174|") == 2 and data.count("FOUR|") == 2, "ledger")
    require(all(line in history for line in data.splitlines() if line.startswith("FOUR|")), "metadata")
    for db in DBS:
        require(query(s, db, f"SELECT content_hash FROM yj_schema_log WHERE script_name='{NAME}'") == SQL, "hash")
    log("RESULT: CHECK-OK")


def release(s, log):
    cfg = s.cfg
    server = cfg["server"]
    require(cfg["repo"]["owner"] == "MyPanda-Hash" and cfg["repo"]["name"] == "YINJIA", "repo")
    require(server["install_dir"] == r"C:\yinjia" and server["task_name"] == "YINJIA-MES"
            and server["app_port"] == 8090, "destination")
    history = (OUT / "server-repair.log").read_text("utf-8")
    require("RESULT: ALL-OK" in history and history.count("VERIFIED ") == 3 and SQL in history, "backups")
    preflight(s, history, log)
    mvn = deploy_src.ensure_maven(s, BASE)
    work = BASE + time.strftime(r"\sample-%Y%m%d-%H%M%S")
    require(not s.exists(work), "work-exists")
    log(f"FETCH {SHA} {work}")
    src = deploy_src.fetch_source(s, cfg, work, SHA)
    require(src == work + "\\_src\\YINJIA-" + SHA, "source")
    log("BUILD " + time.strftime("%H:%M:%S"))
    jar = deploy_src.build_jar(s, src, mvn, work)
    built = inspect(s, jar)
    log("ARTIFACT " + " ".join(built))
    preflight(s, history, log)
    # 回环接口做登录探活，避免服务器公网地址回流失败。
    cfg = dict(cfg, server=dict(server, host="127.0.0.1"))
    log("SWAP " + time.strftime("%H:%M:%S"))
    rollback = deploy_src.swap_and_restart(s, cfg, jar, True)
    log("LOGIN-OK " + time.strftime("%H:%M:%S") + " " + rollback)
    require(s.ps(f"(Get-FileHash -LiteralPath '{rollback}').Hash", check=True)[1] == OLD, "rollback")
    require(inspect(s, APP) == built, "active")
    lines = []
    check(s, lines.append)
    data = "\n".join(lines)
    log(data)
    require(built[0] in data and built[1] in data and data.count("971|174|") == 2 and "Running" in data, "verify")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", required=True, choices=[SHA])
    ap.parse_args()
    run("server-release.log", release)
