"""#174 复用项目 WinRM 分步发布。仅一条迁移，不查询任何业务订单。"""
import argparse
import contextlib
import io
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_release-169-20261218"))
import _release as prior
from _release import (DBS, FOUR, FOUR_SUMS, base, go, stage, deploy_src, query,
                      server, require, jar_info, run)

SHA = "a66ef826c4e5c35b0207e3d6250aa9b1f68ebefa"
BASE = "06e8591f08e92ac478e8d34a477c526f28acc6fe"
OLD = "A264DE12C8AD15A12406E418E722E15E6A027BA31599662E06BB37074BEA9313"
ENTRY = "assets/index-Bp5HiMaL.js"
SQL = "migrate-pick-request-log-20261221.sql"
DIGEST = "5a46a74b6ca41437048366f010fb5b3df7e01dc92c76d4c984db77e61dc70c9b"
OUT = ROOT / "_scratch/pu-deploy-174"
for module in (prior, base, stage, go):
    module.OLD, module.SHA, module.SCRIPTS, module.OUT = OLD, SHA, (SQL,), OUT
prior.ENTRY = ENTRY
base.SQL = prior.SQL = {SQL: DIGEST}
stage.ROOT = go.ROOT = OUT / "source"


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args], encoding="utf8").strip()


def app(s, log, expected_sha, entry):
    require((s.cfg["repo"]["owner"], s.cfg["repo"]["name"]) == ("MyPanda-Hash", "YINJIA"), "repo")
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        deploy_src.verify(s, s.cfg)
    for key, expected in (("jar", expected_sha), ("chunk", entry), ("built", None)):
        m = re.search(r"^\s*" + key + r"\s+(.+)$", buf.getvalue(), re.M)
        require(m and (not expected or m[1].strip() == expected), "app-" + key)
        log(key + " " + m[1].strip())
    status = s.ps(r"""$ErrorActionPreference='Stop'
        Get-Date -Format s
        (Get-ScheduledTask -TaskName 'YINJIA-MES').State
        [int]((Get-PSDrive C).Free/1GB)
        Test-Path 'C:\yinjia\backup'
        Test-Path 'C:\yj-deploy'""", check=True)[1].splitlines()
    log("SERVER " + " ".join(status))
    process = s.ps(r"""$ErrorActionPreference='Stop'
        $task=Get-ScheduledTask -TaskName 'YINJIA-MES'
        $info=$task | Get-ScheduledTaskInfo
        $ids=@(Get-NetTCPConnection -LocalPort 8090 -State Listen | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($ids.Count -ne 1) {exit 2}
        $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
        $parent=Get-Process -Id $proc.ParentProcessId -ErrorAction SilentlyContinue
        $absolute=$proc.CommandLine -match '(?i)C:[\\/]yinjia[\\/]app\.jar'
        $relative=$proc.CommandLine -match '(?i)-jar\s+"?(\.[\\/])?app\.jar(["\s]|$)'
        $scoped=$proc.ExecutablePath -like 'C:\yinjia\*'
        $services=@(Get-CimInstance Win32_Service -Filter "ProcessId=$($ids[0])").Count
        "$($task.Settings.Enabled) $($info.LastTaskResult) $($info.LastRunTime.ToString('s')) $($task.Settings.ExecutionTimeLimit)"
        "$($proc.Name) $($proc.ProcessId) $($proc.CreationDate.ToString('s')) $absolute $relative $scoped $services $($parent.ProcessName)"
        """, check=True)[1].splitlines()
    log("TASK " + process[0] + " LISTENER " + process[1])
    require(status[3:] == ["True", "True"] and process[0].startswith("True "), "task")
    listener = process[1].split()
    require(listener[0].lower() == "java.exe" and "True" in listener[3:5] and listener[6] == "0", "listener")
    require(status[1] == "Running" or (status[1] == "Ready" and expected_sha == OLD), "service")
    if expected_sha == OLD:
        require(int(status[2]) >= 4, "disk")


def runtime(log):
    # 核对监听进程和父进程的启动方式，不输出命令行。
    s = server()
    result = s.ps(r"""$ErrorActionPreference='Stop'
        $t=Get-ScheduledTask -TaskName 'YINJIA-MES'
        $a=$t.Actions[0]
        $action=($a.Execute+' '+$a.Arguments)
        $root='C:\yinjia'
        $wrapper='(?i)start-service\.bat'
        $ids=@(Get-NetTCPConnection -LocalPort 8090 -State Listen | Select-Object -ExpandProperty OwningProcess -Unique)
        if($ids.Count -ne 1){exit 1}
        $j=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
        $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($j.ParentProcessId)"
        $cmds=@(Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object {$_.CommandLine -match $wrapper})
        "TASK state=$($t.State) actions=$($t.Actions.Count) wrapper=$($action -match $wrapper) root=$(([string]$a.WorkingDirectory).TrimEnd('\') -eq $root) direct=$($action -match 'app\.jar')"
        "JAVA pid=$($j.ProcessId) port=8090 parent=$($p.ProcessId) name=$($p.Name) born=$($p.CreationDate.ToString('s'))"
        "PARENT wrapper=$($p.CommandLine -match $wrapper) local=$($p.CommandLine -match 'C:\\yinjia\\') direct=$($p.CommandLine -match 'app\.jar') noninteractive=$($p.CommandLine -match '\s/c\s') wrappers=$($cmds.Count)"
        "START script=$(Test-Path -LiteralPath 'C:\yinjia\start-service.bat') taskroot=$($action -match 'C:\\yinjia\\')"
        """, check=True)[1]
    for row in result.splitlines():
        log(row)


def metadata(s, db, log, migrated):
    meta = query(s, db, f"""SELECT IS_SRVROLEMEMBER('sysadmin'),
        (SELECT COUNT(*) FROM yj_schema_log), (SELECT COUNT(*) FROM yj_panel),
        (SELECT COUNT(*) FROM yj_field),
        (SELECT COUNT(*) FROM yj_schema_log WHERE script_name=N'{SQL}'),
        (SELECT COUNT(*) FROM sys.tables WHERE object_id=OBJECT_ID('dbo.wo_pick_request_log')),
        COL_LENGTH('dbo.yj_form_approval','self_audit')""")
    four = query(s, db, FOUR)
    log(db + " ADMIN|LOG|PANELS|FIELDS|SCRIPT|TABLE|SELF " + meta + " FOUR " + four)
    require(four == FOUR_SUMS[DBS.index(db)], "four")
    n = 1 if migrated else 0
    fields = 6073 if db == DBS[0] else 6018
    require(meta == f"1|{993+n}|179|{fields}|{n}|{n}|1", "db-state")
    if migrated:
        details = query(s, db, f"""DECLARE @t int=OBJECT_ID('dbo.wo_pick_request_log');
            SELECT (SELECT content_hash FROM yj_schema_log WHERE script_name=N'{SQL}'),
             (SELECT COUNT(*) FROM sys.columns WHERE object_id=@t),
             COLUMNPROPERTY(@t,'id','IsIdentity'),
             COL_LENGTH('dbo.wo_pick_request_log','id'),
             COL_LENGTH('dbo.wo_pick_request_log',N'工单行id'),
             COL_LENGTH('dbo.wo_pick_request_log',N'停止请领'),
             (SELECT COUNT(*) FROM sys.indexes WHERE object_id=@t AND is_primary_key=1),
             (SELECT COUNT(*) FROM sys.default_constraints WHERE parent_object_id=@t
              AND name='df_wo_pick_request_log_cancel'),
             (SELECT COUNT(*) FROM sys.extended_properties WHERE class=1 AND major_id=@t
              AND name=N'MS_Description'),
             (SELECT COUNT(*) FROM sys.index_columns c JOIN sys.indexes i
              ON c.object_id=i.object_id AND c.index_id=i.index_id
              WHERE c.object_id=@t AND i.name='ix_wo_pick_request_log_row' AND
              ((c.key_ordinal=1 AND COL_NAME(@t,c.column_id)=N'工单行id') OR
               (c.key_ordinal=2 AND COL_NAME(@t,c.column_id)='id' AND c.is_descending_key=1)
                OR c.is_included_column=1))""")
        log(db + " SCHEMA " + details)
        require(details == DIGEST + "|10|1|8|4|1|1|1|11|6", "new-table")


def before(s, log):
    app(s, log, OLD, ENTRY)
    for db in DBS:
        metadata(s, db, log, False)
    log("RESULT: CHECK-OK")


def source(s, work, log):
    src = work + r"\_src\YINJIA-" + SHA
    require(re.fullmatch(r"C:\\yj-deploy\\p\d{10}", work), "stage-path")
    stage.sql_hashes(s, src)
    names = git("diff", "--name-only", BASE, SHA, "--", "frontend/src", "backend/src/main/java").splitlines()
    require(len(names) == 64 and all(re.fullmatch("[A-Za-z0-9_./-]+", n) for n in names), "paths")
    names += ["frontend/package-lock.json", "backend/pom.xml", "tools/db-migrations.txt"]
    for part in range(0, len(names), 12):
        paths = names[part:part+12]
        targets = ",".join("'" + path + "'" for path in paths)
        actual = s.ps(rf"""$ErrorActionPreference='Stop'
            foreach($p in @({targets})){{(Get-FileHash -LiteralPath (Join-Path '{src}' $p)).Hash}}""",
            check=True)[1].lower().splitlines()
        require(actual == [prior.digest(p) for p in paths], "git-bytes")
    log(f"SOURCE SHA256 {len(names)}/{len(names)} SQL 1/1")
    return src


def pending(sha):
    rows = (ROOT / "deploy/部署台账.md").read_text("utf-8-sig").splitlines()
    require(any(row.startswith("| 174 |") and "待执行" in row and SHA[:10] in row and sha[:8] in row
                for row in rows), "pending")


def check_launch(log):
    s = server()
    result = s.ps(r"""$ErrorActionPreference='Stop'
        $t=Get-ScheduledTask -TaskName 'YINJIA-MES'
        $a=$t.Actions[0]
        $p=Get-CimInstance Win32_Process -Filter "ProcessId=20788"
        $j=Get-CimInstance Win32_Process -Filter "ProcessId=7656"
        ($t.State -eq 'Ready' -and $t.Settings.Enabled -and $t.Actions.Count -eq 1)
        (($a.Execute+' '+$a.Arguments) -match 'C:\\yinjia\\start-service\.bat')
        ($p.CommandLine -match '\s/c\s.*C:\\yinjia\\start-service\.bat')
        ($j.ParentProcessId -eq $p.ProcessId -and $j.Name -eq 'java.exe' -and $p.Name -eq 'cmd.exe')
        ($j.CreationDate.ToString('s') -eq '2026-12-21T17:34:45' -and $p.CreationDate.ToString('s') -eq '2026-12-21T17:34:45')
        ($j.CommandLine -match '-jar\s+"?(\.[\\/])?app\.jar(["\s]|$)')
        (Test-Path -LiteralPath 'C:\yinjia\start-service.bat')
        @(Get-NetTCPConnection -LocalPort 8090 -State Listen | Select-Object -ExpandProperty OwningProcess -Unique)
        """, check=True)[1].splitlines()
    log("TASK ACTION WRAPPER PID START JAVA FILE PORT " + " ".join(result))
    require(result == ["True"] * 7 + ["7656"], "runtime")
    work, jar, sha = prior.artifact(s)
    log("READY " + work + " " + sha + " " + jar_info(s, jar)[0])


def swap(log):
    """现场任务为 Ready，旧进程由单独的 start-service.bat 守护，只允许切换预检确认的这对进程。"""
    s = server()
    work, jar, sha = prior.artifact(s)
    pending(sha)
    text = (OUT / "migrate.log").read_text("utf8")
    require(text.rstrip().endswith("RESULT: MIGRATIONS-OK") and text.count("VERIFIED ") == 2
            and "OLD-JAR " in text and OLD in text, "backups")
    source(s, work, log)
    for db in DBS:
        metadata(s, db, log, True)
    app(s, log, OLD, ENTRY)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    saved = rf"C:\yinjia\backup\app-{stamp}.jar"
    temp = rf"C:\yinjia\app-staged-{stamp}.jar"
    log("STAGING " + sha + " ROLLBACK " + saved)
    s.ps(rf"""$ErrorActionPreference='Stop'
        if ((Test-Path '{temp}') -or (Test-Path '{saved}')) {{exit 1}}
        Copy-Item -LiteralPath '{jar}' -Destination '{temp}'
        if((Get-FileHash -LiteralPath '{temp}').Hash -ne '{sha}') {{exit 2}}
        """, check=True)
    log("SWAP")
    out = s.ps(rf"""$ErrorActionPreference='Stop'
        $task='YINJIA-MES'
        $t=Get-ScheduledTask -TaskName $task
        $a=$t.Actions[0]
        $app='C:\yinjia\app.jar'
        if($t.State -ne 'Ready' -or !$t.Settings.Enabled -or $t.Actions.Count -ne 1 -or
           ($a.Execute+' '+$a.Arguments) -notmatch 'C:\\yinjia\\start-service\.bat') {{exit 2}}
        if((Get-FileHash $app).Hash -ne '{OLD}' -or (Get-FileHash '{temp}').Hash -ne '{sha}') {{exit 3}}
        $ids=@(Get-NetTCPConnection -LocalPort 8090 -State Listen | Select-Object -ExpandProperty OwningProcess -Unique)
        if($ids.Count -ne 1 -or $ids[0] -ne 7656) {{exit 4}}
        $j=Get-CimInstance Win32_Process -Filter "ProcessId=7656"
        $p=Get-CimInstance Win32_Process -Filter "ProcessId=20788"
        if($j.ParentProcessId -ne $p.ProcessId -or $j.Name -ne 'java.exe' -or $p.Name -ne 'cmd.exe' -or
           $j.CreationDate.ToString('s') -ne '2026-12-21T17:34:45' -or
           $p.CreationDate.ToString('s') -ne '2026-12-21T17:34:45' -or
           $j.CommandLine -notmatch '-jar\s+"?(\.[\\/])?app\.jar(["\s]|$)' -or
           $p.CommandLine -notmatch '\s/c\s.*C:\\yinjia\\start-service\.bat') {{exit 5}}
        Stop-Process -Id $p.ProcessId -Force
        try {{
            Stop-Process -Id $j.ProcessId -Force -ErrorAction SilentlyContinue
            for($n=0;$n -lt 20 -and (Get-Process -Id 7656 -ErrorAction SilentlyContinue);$n++) {{Start-Sleep -Milliseconds 250}}
            if(Get-Process -Id 7656 -ErrorAction SilentlyContinue) {{exit 6}}
            [IO.File]::Replace('{temp}',$app,'{saved}')
        }} finally {{
            if(!(Get-Process -Id 7656 -ErrorAction SilentlyContinue)) {{Start-ScheduledTask -TaskName $task}}
        }}
        (Get-FileHash $app).Hash
        (Get-FileHash '{saved}').Hash""", check=True)[1]
    require(out.splitlines() == [sha, OLD], "swap-hashes")
    log("INSTALLED " + sha + " OLD-JAR " + saved + " " + OLD)
    entry = jar_info(s, jar)[0]
    for _ in range(30):
        time.sleep(4)
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            deploy_src.verify(s, s.cfg)
        if entry in buf.getvalue() and sha in buf.getvalue():
            log("LOGIN-OK " + entry)
            log("RESULT: SWAP-OK")
            return
    raise RuntimeError("login-timeout")


def verify(log):
    s = server()
    _, jar, sha = prior.artifact(s)
    entry = jar_info(s, jar)[0]
    app(s, log, sha, entry)
    for db in DBS:
        metadata(s, db, log, True)
    require(jar_info(s, go.APP) == jar_info(s, jar), "installed-package")
    result = s.ps(rf"""$ErrorActionPreference='Stop'
        $url='http://127.0.0.1:8090/'
        $page=Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 15
        if ($page.StatusCode -ne 200 -or !$page.Content.Contains('{entry}')) {{exit 2}}
        $js=Invoke-WebRequest ($url+'{entry}') -UseBasicParsing -TimeoutSec 20
        if ($js.StatusCode -ne 200) {{exit 3}}
        $hash=[Security.Cryptography.SHA256]::Create()
        [BitConverter]::ToString($hash.ComputeHash($js.RawContentStream.ToArray())).Replace('-','')
        """, check=True)[1]
    expected = s.ps(rf"(Get-FileHash -LiteralPath '{prior.location()}\_src\YINJIA-{SHA}\frontend\dist\{entry}').Hash",
                    check=True)[1]
    require(re.fullmatch("[0-9A-F]{64}", expected) and result == expected, "http-entry")
    log("LOGIN BUILD HTML JS HTTP 200 SHA256 " + result)
    log("RESULT: ALL-OK")


prior.before, prior.source, prior.pending = before, source, pending
prior.state = lambda s, db, log: metadata(s, db, log, True)
if __name__ == "__main__":
    actions = {"preflight": lambda log: before(server(), log), "runtime": runtime, "fetch": prior.fetch, "build": prior.build,
               "launch": check_launch, "migrate": prior.migrate, "swap": swap, "verify": verify}
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=actions)
    parser.add_argument("--ref", required=True, choices=[SHA])
    args = parser.parse_args()
    require(git("rev-parse", "origin/main") == SHA, "ref")
    require(git("diff", "--name-only", BASE, SHA, "--", ":(glob)tools/*.sql") == "tools/" + SQL, "sql-diff")
    require(prior.digest("tools/" + SQL) == DIGEST, "migration-hash")
    run(args.phase, actions[args.phase])
