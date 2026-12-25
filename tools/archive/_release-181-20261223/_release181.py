"""#181 只给现有 WinRM 分步部署器配置本次提交、两条增量、备份和只读验收。"""
import argparse
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_release-174-20261221"))
import _release_pick as last
from _release_pick import DBS, FOUR, base, go, stage, prior, git, query, require, server

SHA = '9c48cdcf603d7ad728a64162b7012d4342d00c89'
BASE = '4c7e4b52e3'
OLD = '166B8308B4BA11142AAC0A9C450091053DEB8F7F66C8A79400CBB57811193E1A'
ENTRY = 'assets/index-DKQ4vbbq.js'
NEW = 'assets/index-LWhj5muq.js'
OUT = ROOT / '_scratch/release-181-20261223'
prior.SHA = SHA
SQL = {n: prior.digest('tools/'+n) for n in (
    'migrate-other-pick-page-20261223.sql','migrate-doc-edit-lease-20261223.sql')}
SKIP = 'migrate-allno-dh-20261223.sql'
NAMES = ','.join("'"+n+"'" for n in SQL)


def metadata(s, db, log, migrated):
    facts = query(s, db, f'''SELECT IS_SRVROLEMEMBER('sysadmin'),
      (SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM yj_panel),
      (SELECT COUNT(*) FROM yj_field),COL_LENGTH('dbo.yj_form_approval','self_audit'),
      (SELECT COUNT(*) FROM yj_schema_log WHERE script_name IN ({NAMES})),
      (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.yj_doc_edit_lease')),
      (SELECT COUNT(*) FROM yj_schema_log WHERE script_name='{SKIP}' AND content_hash='{prior.digest("tools/"+SKIP)}'),
      COL_LENGTH('dbo.s_allno','dh')''')
    four = query(s, db, FOUR)
    log(db+' '+facts+' FOUR '+four)
    require(four == prior.FOUR_SUMS[DBS.index(db)], 'four')
    fields = (6086,6019)[DBS.index(db)]
    n = 2 if migrated else 0
    require(facts==f'1|{999+n}|179|{fields}|1|{n}|{11 if migrated else 0}|1|100','db-state')
    if migrated:
        rows=query(s,db,f'SELECT script_name,content_hash FROM yj_schema_log WHERE script_name IN ({NAMES})')
        require(set(rows.splitlines())=={n+'|'+h for n,h in SQL.items()},'hash')
        info=query(s,db,'''SELECT
          (SELECT COUNT(*) FROM yj_translation WHERE scope='panel' AND ref_key=N'其他领料申请' AND locale IN ('en','ja')),
          (SELECT COUNT(*) FROM yj_role_panel r WHERE r.panel_code='MOBILE_PICK_CREATE'
            AND ','+REPLACE(r.perms,' ','')+',' LIKE '%,view,%' AND NOT EXISTS
            (SELECT 1 FROM yj_role_panel t WHERE t.role_id=r.role_id AND t.panel_code='MOBILE_OTHER_PICK_CREATE')),
          (SELECT COUNT(*) FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.yj_doc_edit_lease') AND is_primary_key=1)''')
        log('translation|missing permissions|lease PK '+info)
        require(info=='2|0|1','effects')


def source(s, work, log):
    require(re.fullmatch(r"C:\\yj-deploy\\p\d{10}", work), "work")
    root = work + r"\_src\YINJIA-" + SHA
    stage.sql_hashes(s, root)
    paths = git("diff","--diff-filter=ACMRT","--name-only",BASE,SHA,"--","frontend/src","backend/src/main/java").splitlines()
    paths += ["frontend/package-lock.json","backend/pom.xml","tools/db-migrations.txt"]
    require(len(paths)==89 and all(re.fullmatch("[a-zA-Z0-9_./-]+", p) for p in paths), "paths")
    for i in range(0,len(paths),14):
        group = paths[i:i+14]
        names = ",".join("'" + name + "'" for name in group)
        values = s.ps(rf"""$ErrorActionPreference='Stop'
          foreach($p in @({names})){{(Get-FileHash -LiteralPath (Join-Path '{root}' $p)).Hash}}""",
          check=True)[1].lower().splitlines()
        require(values == [prior.digest(p) for p in group], "source-bytes")
    log("SOURCE SHA256 89/89 SQL 2/2")
    return root


def pending(sha):
    rows = (ROOT/"deploy/部署台账.md").read_text("utf-8-sig").splitlines()
    require(any(row.startswith("| 181 |") and SHA[:10] in row and sha[:8] in row
                and "待执行" in row for row in rows), "ledger")
    require(NEW in (OUT/"build.log").read_text("utf8"), "chunk")
    assets = (OUT/"assets.log").read_text("utf8")
    require(sha in assets and assets.rstrip().endswith("RESULT: ASSETS-OK"), "assets")


def assets(log):
    s = server()
    _, jar, sha = prior.artifact(s)
    root = OUT/"isolated/frontend/dist"
    local = {p.relative_to(root).as_posix():hashlib.sha256(p.read_bytes()).hexdigest()
             for p in root.rglob("*") if p.is_file()}
    rows = s.ps(rf"""$ErrorActionPreference='Stop'
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip=[IO.Compression.ZipFile]::OpenRead('{jar}')
        $prefix='BOOT-INF/classes/static/'
        $hash=[Security.Cryptography.SHA256]::Create()
        try {{
          foreach($e in $zip.Entries) {{
            if ($e.Name -and $e.FullName.StartsWith($prefix)) {{
              $f=$e.Open()
              try {{ $h=[BitConverter]::ToString($hash.ComputeHash($f)).Replace('-','') }}
              finally {{ $f.Dispose() }}
              "$h|$($e.FullName.Substring($prefix.Length))"
            }}
          }}
        }} finally {{ $hash.Dispose(); $zip.Dispose() }}""",check=True)[1].splitlines()
    remote = {p:h.lower() for h,p in (row.split("|",1) for row in rows)}
    log("JAR "+sha+" LOCAL "+str(len(local))+" REMOTE "+str(len(rows)))
    require(len(local)==len(rows)==275 and local==remote,"static-bytes")
    log(NEW+" "+local[NEW])
    log("RESULT: ASSETS-OK")


def verify(log):
    s = server()
    go.smoke(s, log)
    last.verify(log)


if __name__ == "__main__":
    actions = {"check": lambda log: last.before(server(),log), "fetch": prior.fetch, "build": prior.build, "assets": assets, "migrate": prior.migrate,
               "swap": prior.swap, "verify": verify}
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=actions)
    parser.add_argument("--ref", required=True, choices=[SHA])
    args = parser.parse_args()
    require(git("rev-parse","origin/main")==SHA and git("rev-parse","HEAD")==SHA,"ref")
    require(git("diff","--name-only",BASE,SHA,"--",":(glob)tools/*.sql").splitlines()
            == sorted("tools/"+n for n in [*SQL,SKIP]),"sql-diff")
    require(go.run_migrations.DBS_DEFAULT==list(DBS),"database-order")
    for mod in (last, prior, base, stage, go):
        mod.OLD, mod.SHA, mod.SCRIPTS, mod.OUT = OLD, SHA, tuple(SQL), OUT
    prior.ENTRY = last.ENTRY = ENTRY
    prior.SQL = base.SQL = SQL
    go.ROOT = stage.ROOT = OUT/"source"
    last.metadata = metadata
    prior.source, prior.pending = source, pending
    prior.state = lambda s,db,log: metadata(s,db,log,True)
    prior.run(args.phase, actions[args.phase])
