"""产品信息表草稿隔离。纯应用发布，无 SQL 迁移入口。逐阶段调用，日志不覆盖。"""
import argparse
import contextlib
import hashlib
import io
from pathlib import Path
import re
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_release-177-20261223"))
from _release_mobile import DBS, FOUR, base, go, stage, prior, last, git, query, require, server
import _release_mobile as static_check

BASE = "9d6ee27b585f20c827800433500c065406ea4189"
OLD = "7C7BCCBF2A8A4D24EC7310821229CF2FD95A581D0707EDA6EE40F2385E910E76"
ENTRY = "assets/index-CoCdY0s0.js"
STATIC = "backend/src/main/resources/static/"


def metadata(s, db, log, migrated=False):
    facts = query(s, db, """SELECT (SELECT COUNT(*) FROM yj_schema_log),
        (SELECT COUNT(*) FROM yj_panel),(SELECT COUNT(*) FROM yj_field),
        (SELECT COUNT(*) FROM yj_panel WHERE panel_code='RD_PROD_INFO')""")
    four = query(s, db, FOUR)
    log(db+" LAST "+query(s, db, "SELECT TOP 6 id,panel_code FROM yj_field ORDER BY id DESC"))
    log(db+" LOG|PANELS|FIELDS|RD "+facts+" FOUR "+four)
    idx = DBS.index(db)
    require(facts == ("998|179|6086|1", "998|179|6019|1")[idx], "db-baseline")
    require(four == last.FOUR_SUMS[idx], "four")


def check(s, log):
    # 不登录、不写操作留痕。读取 HTTP 首屏与现役包，分别校验。
    log("REF "+SHA)
    wrapper = s.ps(r"""$ErrorActionPreference='Stop'
        $t=Get-ScheduledTask -TaskName 'YINJIA-MES'
        $a=$t.Actions[0]
        $dir=([string]$a.WorkingDirectory).TrimEnd('\')
        $lines=Get-Content -LiteralPath 'C:\yinjia\start-service.bat'
        "WRAPPER "+(($a.Execute+' '+$a.Arguments) -match 'C:\\yinjia\\start-service\.bat')
        "ROOT "+($dir -eq 'C:\yinjia')
        $lines | Where-Object { $_ -match '^\s*@?(cd|chdir|pushd)\s+[/dD ]*"?([Cc]:\\yinjia\\?|%~dp0)"?\s*
$' }
        "RELATIVE "+[bool]($lines -match '-jar\s+"?(\.[\\/])?app\.jar(["\s]|$)')
        """, check=True)[1]
    log(wrapper)
    cwd = s.ps(r"""$line = Select-String -Path 'C:\yinjia\logs\backend.log' -SimpleMatch 'started by' |
            Select-Object -Last 1
        "CWD="+[bool]($line.Line -match 'started by .+ in C:\\yinjia\)')
        "LOGDIR="+[bool]((Get-Content 'C:\yinjia\logs\access.log' -Tail 1) -match (Get-Date -Format yyyy-MM-dd))
    """,check=True)[1]
    log(cwd)
    result = s.ps(r"""$ErrorActionPreference='Stop'
        Get-Date -Format s
        (Get-FileHash 'C:\yinjia\app.jar').Hash
        (Get-ScheduledTask -TaskName 'YINJIA-MES').State
        [int]((Get-PSDrive C).Free/1GB)
        $page=Invoke-WebRequest 'http://127.0.0.1:8090/' -UseBasicParsing -TimeoutSec 12
        [regex]::Match($page.Content,'assets/index-[\w-]+\.js').Value""", check=True)[1].splitlines()
    log("SERVER "+" ".join(result))
    require(result[1:3] == [OLD, "Running"] and result[4:] == [ENTRY], "app-baseline")
    require(int(result[3]) >= 4, "disk")
    for db in DBS:
        metadata(s, db, log)
    log("RESULT: CHECK-OK")


def source(s, work, log):
    require(re.fullmatch(r"C:\\yj-deploy\\p\d{10}", work), "work")
    root = work + r"\_src\YINJIA-" + SHA
    paths = git("diff","--name-only","--diff-filter=ACMRT",BASE,SHA,"--",
                "frontend/src","backend/src/main/java").splitlines()
    paths += ["frontend/package-lock.json","backend/pom.xml","tools/db-migrations.txt"]
    require(all(re.fullmatch("[a-zA-Z0-9_./-]+", p) for p in paths), "paths")
    for i in range(0,len(paths),14):
        group = paths[i:i+14]
        names = ",".join("'" + name + "'" for name in group)
        values = s.ps(rf"""$ErrorActionPreference='Stop'
          foreach($p in @({names})){{(Get-FileHash -LiteralPath (Join-Path '{root}' $p)).Hash}}""",
          check=True)[1].lower().splitlines()
        require(values == [prior.digest(p) for p in group], "source-bytes")
    log("SOURCE SHA256 "+str(len(paths))+" SQL 0")
    return root


def candidate(s, log):
    work, jar, sha = prior.artifact(s)
    entry = last.jar_info(s, jar)[0]
    log("CANDIDATE "+entry+" "+sha)
    # Windows 工作树的 CRLF 会改变 Vue scoped id。按同一提交的原始字节独立构建，
    # 用 #177 的全量 SHA256 比对所有入口和懒加载文件。
    clean = OUT/"clean/frontend"
    for line in git("-c","core.quotepath=false","ls-tree","-r",SHA,"--","frontend/src","frontend/public",
                    "frontend/vite.config.js","frontend/index.html","frontend/package-lock.json",
                    "frontend/package.json").splitlines():
        meta, path = line.split("\t", 1)
        raw = (OUT/"clean"/path).read_bytes()
        require(hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()
                == meta.split()[-1],"clean-source")
    require(entry in (clean/"dist/index.html").read_text("utf8"), "entry-drift")
    static_check.OUT, static_check.NEW = OUT, entry
    static_check.assets(log)
    expected = hashlib.sha256((clean/"dist"/entry).read_bytes()).hexdigest()
    actual = s.ps(rf"""Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip=[IO.Compression.ZipFile]::OpenRead('{jar}')
        $hash=[Security.Cryptography.SHA256]::Create()
        try {{
            $f=$zip.GetEntry('BOOT-INF/classes/static/{entry}').Open()
            try {{ [BitConverter]::ToString($hash.ComputeHash($f)).Replace('-','') }}
            finally {{ $f.Dispose() }}
        }} finally {{ $hash.Dispose(); $zip.Dispose() }}""", check=True)[1]
    require(actual.lower()==expected, "entry-hash")
    log("JS SHA256 "+expected)
    source(s, work, log)
    return jar, sha


def backup(log):
    s = server()
    check(s, log)
    candidate(s, log)
    go.backup(s, time.strftime("%Y%m%d-%H%M%S"), log)
    log("RESULT: BACKUP-OK")


def swap(log):
    s = server()
    jar, sha = candidate(s, log)
    text = (OUT/"backup-verified.log").read_text("utf8")
    require(text.rstrip().endswith("RESULT: BACKUP-OK") and text.count("VERIFIED ") == 2
            and "OLD-JAR " in text and OLD in text and sha in text, "backup")
    require(any(row.startswith("| ") and SHA[:10] in row and sha[:8] in row and "待执行" in row
                for row in (ROOT/"deploy/部署台账.md").read_text("utf-8-sig").splitlines()), "ledger")
    check(s, log)
    log("SWAP "+sha)
    cfg = dict(s.cfg, server=dict(s.cfg["server"], host="127.0.0.1"))
    with contextlib.redirect_stdout(io.StringIO()):
        rollback = last.deploy_src.swap_and_restart(s, cfg, jar, True)
    require(re.fullmatch(r"C:\\yinjia\\backup\\app-\d{8}-\d{6}\.jar", rollback), "rollback-path")
    log("LOGIN-OK ROLLBACK "+rollback)
    require(s.ps(rf"(Get-FileHash -LiteralPath '{rollback}').Hash",check=True)[1]==OLD, "rollback")
    require(last.jar_info(s, go.APP)[1] == sha, "installed")
    log("RESULT: SWAP-OK")


def verify(log):
    last.verify(log)
    go.smoke(server(), log)
    log("RESULT: ALL-OK")


if __name__ == "__main__":
    actions = {"baseline": lambda log: check(server(), log), "check": lambda log: check(server(), log), "fetch": prior.fetch, "build": prior.build,
               "backup-verified": backup, "swap": swap, "verify-live": verify}
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=actions)
    parser.add_argument("--ref", required=True)
    args = parser.parse_args()
    SHA = args.ref
    require(re.fullmatch("[a-f0-9]{40}", SHA) and git("rev-parse","origin/main")==SHA, "origin")
    require(git("merge-base", BASE, SHA)==BASE, "ancestor")
    require(not git("diff","--name-only",BASE,SHA,"--","tools/db-migrations.txt",":(glob)tools/*.sql"), "sql")
    OUT = ROOT/"_scratch"/("release-rd-"+SHA[:10])
    for mod in (last, prior, base, stage, go):
        mod.OLD, mod.SHA, mod.SCRIPTS, mod.OUT = OLD, SHA, (), OUT
    prior.ENTRY = last.ENTRY = ENTRY
    prior.SQL = base.SQL = {}
    go.ROOT = stage.ROOT = OUT/"source"
    last.metadata = metadata
    prior.before, prior.source = check, source
    prior.run(args.phase, actions[args.phase])
