"""#177 只给现有 WinRM 分步部署器配置本次提交、两条增量、备份和只读验收。"""
import argparse
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_release-174-20261221"))
import _release_pick as last
from _release_pick import DBS, FOUR, base, go, stage, prior, git, query, require, server

SHA = "d8bc784201509d39c3307bbc07f9500fc808e0a5"
BASE = "998e0b1f4309aa673212efe7086f71986f60d826"
OLD = "93D6BF6F3552DC7D290EDB1E8B5C06C7B045FB26057D52942C3B578491FF3E33"
ENTRY = "assets/index-EGAhs7Ql.js"
NEW = "assets/index-CoCdY0s0.js"
OUT = ROOT / "_scratch/release-177-20261223"
SQL = {
    "migrate-mobile-pages-20261222.sql": "dcabd72b8487af49e014081c3103ea074bace2db92aa086f843441aaf96d7531",
    "migrate-other-pick-20261222.sql": "dedeaa90bf5d4fa980a3195322e37a2a494c55bb745bb32428e93b67e723dd1a",
}
NAMES = ",".join("'" + name + "'" for name in SQL)
TABLES = "'bd_other_pick','bl_other_pick','wo_other_pick_issue'"


def metadata(s, db, log, migrated):
    facts = query(s, db, f"""SELECT IS_SRVROLEMEMBER('sysadmin'),
      (SELECT COUNT(*) FROM yj_schema_log),(SELECT COUNT(*) FROM yj_panel),
      (SELECT COUNT(*) FROM yj_field),COL_LENGTH('dbo.yj_form_approval','self_audit'),
      (SELECT COUNT(*) FROM yj_schema_log WHERE script_name IN ({NAMES})),
      (SELECT COUNT(*) FROM sys.tables WHERE name IN ({TABLES})),
      (SELECT COUNT(*) FROM yj_schema_log WHERE script_name IN
       ('migrate-rd-filter-eff-conclusion-20261222.sql','migrate-supplier-print-no-over-ratio-20261222.sql')),
      (SELECT COUNT(*) FROM yj_field WHERE panel_code='RD_FILTER_EFF' AND label=N'数据结论')""")
    four = query(s, db, FOUR)
    log(db + " ADMIN|LOG|PANELS|FIELDS|SELF|SQL|TABLES|PRIOR|FIELD " + facts + " FOUR " + four)
    n = int(migrated)
    fields = (6082, 6019)[DBS.index(db)]
    require(facts == f"1|{996+2*n}|179|{fields}|1|{2*n}|{3*n}|2|1", "db-baseline")
    require(four == last.FOUR_SUMS[DBS.index(db)], "four")
    if not migrated:
        return
    hashes = query(s, db, f"SELECT script_name,content_hash FROM yj_schema_log WHERE script_name IN ({NAMES})")
    require(set(hashes.splitlines()) == {k+"|"+v for k,v in SQL.items()}, "sql-log")
    cols = query(s, db, f"""SELECT t.name,COUNT(*),
      (SELECT COUNT(*) FROM sys.extended_properties x WHERE x.major_id=t.object_id
       AND x.class=1 AND x.name=N'MS_Description' AND LEN(CONVERT(nvarchar(200),x.value))>0),
      (SELECT COUNT(*) FROM sys.indexes i WHERE i.object_id=t.object_id AND i.is_unique=1 AND i.name IN
       ('uq_bd_other_pick_request','uq_bl_other_pick_material','uq_wo_other_pick_issue_request'))
      FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id
      WHERE t.name IN ({TABLES}) GROUP BY t.name,t.object_id""")
    log(db+" HASHES 2/2 COLUMNS|NOTES|UNIQUE "+" ".join(cols.splitlines()))
    require(set(cols.splitlines()) == {"bd_other_pick|12|13|1","bl_other_pick|13|14|1",
                                      "wo_other_pick_issue|10|11|1"}, "objects")
    roles = query(s, db, """WITH mapping(src,dest) AS (SELECT * FROM (VALUES
      ('OTHER_OUT','MOBILE_OTHER_PICK'),('MATERIAL_RET','MOBILE_OTHER_RET'),
      ('MIX_SCAN','MOBILE_MIX_CONFIRM'),('MIX_SCAN','MOBILE_MIX_QUERY'),
      ('SEMI_PRINT','MOBILE_FRAME_LABEL'),('WO_BOM_SHEET','MOBILE_WO_BOM_SHEET'),
      ('RD_SPIKE_WATER','MOBILE_LAB_SPIKE_WATER'),('RD_EQUIP_USE','MOBILE_LAB_EQUIP_USE'),
      ('RD_INSTR_USE','MOBILE_LAB_INSTR_USE'),('QC_FIRST_INSP','MOBILE_FIRST_INSP'),
      ('QC_LINE_PATROL','MOBILE_LINE_PATROL')) m(src,dest)),
      old AS (SELECT role_id,dest FROM yj_role_panel JOIN mapping ON panel_code=src
              WHERE ','+REPLACE(perms,' ','')+',' LIKE '%,view,%'),
      curr AS (SELECT role_id,dest FROM yj_role_panel JOIN mapping ON panel_code=dest
              WHERE ','+REPLACE(perms,' ','')+',' LIKE '%,view,%')
      SELECT COUNT(*),COUNT(o.role_id),COUNT(c.role_id) FROM old o FULL JOIN curr c
      ON c.dest=o.dest AND c.role_id=o.role_id""")
    log(db+" ROLES UNION|OLD|NEW "+roles)
    require(len(set(roles.split("|")))==1, "role-scope")


def source(s, work, log):
    require(re.fullmatch(r"C:\\yj-deploy\\p\d{10}", work), "work")
    root = work + r"\_src\YINJIA-" + SHA
    stage.sql_hashes(s, root)
    paths = git("diff","--name-only",BASE,SHA,"--","frontend/src","backend/src/main/java").splitlines()
    paths += ["frontend/package-lock.json","backend/pom.xml","tools/db-migrations.txt"]
    require(len(paths)==84 and all(re.fullmatch("[a-zA-Z0-9_./-]+", p) for p in paths), "paths")
    for i in range(0,len(paths),14):
        group = paths[i:i+14]
        names = ",".join("'" + name + "'" for name in group)
        values = s.ps(rf"""$ErrorActionPreference='Stop'
          foreach($p in @({names})){{(Get-FileHash -LiteralPath (Join-Path '{root}' $p)).Hash}}""",
          check=True)[1].lower().splitlines()
        require(values == [prior.digest(p) for p in group], "source-bytes")
    log("SOURCE SHA256 84/84 SQL 2/2")
    return root


def pending(sha):
    rows = (ROOT/"deploy/部署台账.md").read_text("utf-8-sig").splitlines()
    require(any(row.startswith("| 177 |") and SHA[:10] in row and sha[:8] in row
                and "待执行" in row for row in rows), "ledger")
    require(NEW in (OUT/"build.log").read_text("utf8"), "chunk")
    assets = (OUT/"assets.log").read_text("utf8")
    require(sha in assets and assets.rstrip().endswith("RESULT: ASSETS-OK"), "assets")


def assets(log):
    s = server()
    _, jar, sha = prior.artifact(s)
    root = OUT/"clean/frontend/dist"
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
    require(len(local)==len(rows)==273 and local==remote,"static-bytes")
    log(NEW+" "+local[NEW])
    log("RESULT: ASSETS-OK")


def verify(log):
    s = server()
    go.smoke(s, log)
    last.verify(log)


if __name__ == "__main__":
    actions = {"fetch": prior.fetch, "build": prior.build, "assets": assets, "migrate": prior.migrate,
               "swap": prior.swap, "verify": verify}
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=actions)
    parser.add_argument("--ref", required=True, choices=[SHA])
    args = parser.parse_args()
    require(git("rev-parse","origin/main")==SHA and git("rev-parse","HEAD")==SHA,"ref")
    require(git("diff","--name-only",BASE,SHA,"--",":(glob)tools/*.sql").splitlines()
            == ["tools/"+n for n in SQL],"sql-diff")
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
