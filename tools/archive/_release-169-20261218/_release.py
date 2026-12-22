"""#169 复用项目 WinRM，限已推送的提交及三个增量。按 fetch、build、migrate、swap、verify 分步执行。"""
import argparse
import contextlib
import hashlib
import io
from pathlib import Path
import re
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/archive/_release-160-20261216"))
import _stage160 as base
from _stage160 import (FOUR, DBS, go, stage, server, check, query, deploy_src,
                       require, jar_info, sql_hashes, materialize, run)

SHA = "33e4ced2070c1ec6413f62059a3b1a9b0ebe92b8"
OLD = "AB5E0FD7F5BE5AF2FAABCD64A310E75A1F99E81FB383F0777BEF060117533AF9"
ENTRY = "assets/index-vPkklW74.js"
OUT = ROOT / "_scratch/release-1218"
SCRIPTS = ("migrate-qc-standards-menu-20261217.sql", "migrate-qc-summary-rename-20261218.sql",
           "migrate-semi-reweigh-20261218.sql")
NAMES = ",".join("'"+n+"'" for n in SCRIPTS)
FOUR_SUMS = ("342|1382313720", "342|1379561208")


def digest(path):
    return hashlib.sha256(subprocess.check_output(["git", "-C", str(ROOT), "show", SHA+":"+path])).hexdigest()


SQL = {n: digest("tools/"+n) for n in SCRIPTS}
base.SQL = SQL
for mod in (base, stage, go):
    mod.OLD, mod.SHA, mod.SCRIPTS, mod.OUT = OLD, SHA, SCRIPTS, OUT
go.ROOT = stage.ROOT = OUT / "source"


def before(s, log):
    facts = []
    check(s, facts.append)
    for row in facts:
        if row.startswith(("jar ", "built ", "chunk ", "ledger ", "2026-", "1|")):
            log(row.splitlines()[0])
    data = "\n".join(facts)
    require(OLD in data and ENTRY in data and "Running" in data, "app-changed")
    require("1|990|179|6069|" in data and "1|990|179|6018|" in data, "db-changed")
    require((s.cfg["repo"]["owner"], s.cfg["repo"]["name"]) == ("MyPanda-Hash", "YINJIA"), "repo")
    for db, expected in zip(DBS, FOUR_SUMS):
        state = query(s, db, f"""SELECT
          (SELECT COUNT(*) FROM yj_schema_log WHERE script_name IN ({NAMES})),
          (SELECT COUNT(*) FROM sys.tables WHERE name='wo_semi_weigh'),
          COL_LENGTH('dbo.wo_semi_print','id'),COL_LENGTH('dbo.wo_mixing_list',N'重量单位'),
          (SELECT COUNT(*) FROM yj_field WHERE panel_code='RD_PROD_INFO' AND label IN
            (N'整体外径',N'整体内径',N'整体长度',N'炭棒外径',N'炭棒内径',N'炭棒长度',N'物料编号',N'物料名称',N'尺寸规格',N'数量')),
          (SELECT COUNT(*) FROM yj_panel WHERE panel_code IN
           ('QC_INSP_REQ','QC_INSP_REQ_SERIES','QC_INSP_REC_DETAIL','QC_SELF_INSP_REC_DETAIL')),
          COL_LENGTH('dbo.yj_form_approval','self_audit')""")
        log(db+" PRE "+state)
        require(state=="0|0|8|60|10|4|1", "preconditions")
        four = query(s, db, FOUR)
        log(db+" FOUR "+four)
        require(four == expected, "four-before")
    log("RESULT: CHECK-OK")


def source(s, work, log):
    src = work+r"\_src\YINJIA-"+SHA
    sql_hashes(s, src)
    paths = ["frontend/package-lock.json", "frontend/src/core/panel-engine.js",
             "frontend/src/business/mobileWeight.js", "frontend/src/core/views/ProductBomApproval.vue",
             "frontend/src/views/mobile/MobileMixDoc.vue", "frontend/src/views/mobile/MobilePickDoc.vue",
             "frontend/src/views/mobile/MobileSemiPrintDoc.vue", "frontend/src/core/views/PanelxList.vue",
             "android/releases/1.0.52.json"]
    paths += ["backend/src/main/java/com/yinjia/mes/service/"+name+".java" for name in
              ("ButtonService", "ProductBomApprovalService", "MixScanService", "MixBomService",
               "SemiPrintService", "SemiReweigh", "MixData")]
    names = ",".join("'"+p+"'" for p in paths)
    actual = s.ps(rf"""$ErrorActionPreference='Stop'
        foreach($p in @({names})){{(Get-FileHash -LiteralPath (Join-Path '{src}' $p)).Hash}}""",
        check=True)[1].lower().splitlines()
    require(actual == [digest(p) for p in paths], "source")
    log(f"SOURCE SHA256 {len(paths)}/{len(paths)} SQL 3/3")
    return src


def fetch(log):
    s=server()
    require(subprocess.check_output(["git","-C",str(ROOT),"rev-parse","origin/main"],text=True).strip()==SHA,"origin")
    before(s,log)
    work=stage.BASE+time.strftime(r"\p%m%d%H%M%S")
    require(not s.exists(work),"stage-exists")
    log("WORK "+work)
    log("FETCH "+SHA)
    root=deploy_src.fetch_source(s,s.cfg,work,SHA)
    require(root==source(s,work,log),"ref")
    log("RESULT: FETCH-OK")


def location():
    text=(OUT/"fetch.log").read_text("utf8")
    require("FETCH "+SHA in text and "RESULT: CHECK-OK" in text,"ref")
    return re.search(r"WORK (C:\\yj-deploy\\p\d{10})$",text,re.M).group(1)


def build(log):
    s=server()
    work=location()
    src=source(s,work,log)
    require(not s.exists(work+r"\app-new.jar"), "exists")
    mvn=deploy_src.ensure_maven(s,stage.BASE)
    info=jar_info(s,deploy_src.build_jar(s,src,mvn,work))
    log("ARTIFACT "+" ".join(info))
    require(info[0]!=ENTRY,"entry")
    log("RESULT: STAGE-OK")

def artifact(s):
    work=location()
    text=(OUT/"build.log").read_text("utf8")
    require(text.rstrip().endswith("RESULT: STAGE-OK"),"stage")
    info=re.search(r"ARTIFACT (assets/index-[\w-]+\.js) ([0-9A-F]{64}) (\d+)$",text,re.M)
    require(info and info[1]!=ENTRY,"manifest")
    jar=work+r"\app-new.jar"
    require(jar_info(s,jar)==list(info.groups()),"artifact")
    return work,jar,info[2]


def state(s,db,log):
    rows=query(s,db,f"SELECT script_name,content_hash FROM yj_schema_log WHERE script_name IN ({NAMES})")
    require(set(rows.splitlines())=={n+"|"+h for n,h in SQL.items()},"registration")
    head=query(s,db,"""SELECT (SELECT COUNT(*) FROM yj_schema_log),
       (SELECT COUNT(*) FROM yj_panel),(SELECT COUNT(*) FROM yj_field),
       (SELECT COUNT(*) FROM yj_form_approval),COL_LENGTH('dbo.yj_form_approval','self_audit')""")
    log(db+" HASHES 3/3 LOG|PANELS|FIELDS|TRAIL|SELF "+head)
    counts=list(map(int,head.split("|")))
    require(counts[:3]==[993,179,6069 if db==DBS[0] else 6018]
            and counts[3]>0 and counts[4]==1,"db-counts")
    four=query(s,db,FOUR)
    log(db+" FOUR "+four)
    require(four==FOUR_SUMS[DBS.index(db)],"four-after")
    details=query(s,db,"""SELECT
        (SELECT COUNT(*) FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.wo_semi_weigh')
           AND name=N'MS_Description' AND class=1),
        (SELECT COUNT(*) FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.wo_semi_weigh')
           AND name='uq_wo_semi_weigh_request' AND is_unique=1),
        (SELECT COUNT(*) FROM yj_panel WHERE
         (panel_code='QC_INSP_REQ' AND panel_name=N'来料检验规范（组装）') OR
         (panel_code='QC_INSP_REQ_SERIES' AND panel_name=N'来料检验规范（材料）') OR
         (panel_code='QC_INSP_REC_DETAIL' AND panel_name=N'检验数据汇总表（外部来料）') OR
         (panel_code='QC_SELF_INSP_REC_DETAIL' AND panel_name=N'检验数据汇总表（自制）'))""")
    log(db+" COMMENTS|UNIQUE|PANELS "+details)
    require(details=="11|1|4","db-objects")


def pending(sha):
    ledger=(ROOT/"deploy/部署台账.md").read_text("utf-8-sig")
    require(any(r.startswith("| 169 |") and "待执行" in r and SHA[:10] in r and sha[:8] in r
                for r in ledger.splitlines()),"pending")


def migrate(log):
    s=server()
    work,_,sha=artifact(s)
    pending(sha)
    before(s,log)
    src=source(s,work,log)
    stamp=time.strftime("%Y%m%d-%H%M%S")
    log("BACKUP "+stamp)
    go.backup(s,stamp,log)
    before(s,log)
    sql_hashes(s,src)
    log("MIGRATIONS")
    go.migrate(s,src,log)
    for db in DBS:
        state(s,db,log)
    log("RESULT: MIGRATIONS-OK")


def features(s,log):
    # 只读取状态。用不存在的单号验证专项审批的防过期逻辑，不创建单据。
    srv=s.cfg["server"]
    user,pw=(srv[key].replace("'","''") for key in ("app_user","app_pass"))
    result=s.ps(rf"""$ErrorActionPreference='Stop'
    $api='http://127.0.0.1:8090/api'
    foreach ($f in 'YJ','YJ_TEST') {{
      $b=@{{userName='{user}';password='{pw}';factory=$f}}|ConvertTo-Json -Compress
      $r=Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json' -Body $b -TimeoutSec 15
      if (!$r.data.token -or $r.data.user.factory -ne $f) {{exit 2}}
      $h=@{{Authorization=('Bearer '+$r.data.token)}}
      $c=Invoke-RestMethod "$api/px/getPanelConfig?panelCode=RD_PROD_INFO" -Headers $h -TimeoutSec 15
      if ($c.code -ne 200 -or !$c.data.metadata) {{exit 3}}
      $m=Invoke-RestMethod "$api/sys/role/0/panels" -Headers $h -TimeoutSec 30
      $targets=@($m.data.allPanels | Where-Object {{($_.actions | ConvertTo-Json -Compress) -match '"bomapprove"'}})
      if ($targets.Count -ne 1 -or $targets[0].panelCode -ne 'RD_PROD_INFO') {{exit 7}}
      Write-Output "$f RD_PROD_INFO-ONLY BOMAPPROVE-OK"
      $b=@{{docNo='CHECK-169-NONE';head=@{{}};items=@()}}|ConvertTo-Json -Compress
      $r=Invoke-RestMethod "$api/px/productBomApproval/status" -Headers $h -Method Post -ContentType 'application/json' -Body $b -TimeoutSec 15
      if ($r.code -ne 200 -or $r.data.state -ne 'STALE') {{exit 4}}
      foreach ($p in 'mix/unconfirmed','semi/print/docs') {{
        $r=Invoke-RestMethod "$api/px/$p" -Headers $h -TimeoutSec 30
        if ($null -eq $r.list -and $null -eq $r.data.list) {{exit 5}}
      }}
      Write-Output "$f BOM-STALE MIX-OK SEMI-OK"
      if ($f -eq 'YJ') {{
        $r=Invoke-WebRequest -UseBasicParsing "$api/px/semi/print/doc?docNo=PL2612170001" -Headers $h -TimeoutSec 20
        $q=[Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) | ConvertFrom-Json
        if ($q.code -ne 200 -or $q.data.'计量单位' -ne 'kg' -or $null -eq $q.data.'复称合计') {{exit 6}}
        Write-Output "$f REWEIGH-KG-OK"
      }}
    }}""")
    require(result[0]==0 and result[1].count("SEMI-OK")==2,"features-"+str(result[0]))
    log(result[1])


def verify(log):
    s=server()
    _,jar,sha=artifact(s)
    rows=[]
    check(s,rows.append)
    for row in rows:
        if row.startswith(("jar ","chunk ","ledger ","built ","2026-")):
            log(row.splitlines()[0])
    data="\n".join(rows)
    require(sha in data and jar_info(s,jar)[0] in data and "Running" in data,"live")
    for db in DBS:
        state(s,db,log)
    go.smoke(s,log,workshop=True)
    features(s,log)
    log("RESULT: ALL-OK")


def swap(log):
    s=server()
    work,jar,sha=artifact(s)
    pending(sha)
    text=(OUT/"migrate.log").read_text("utf8")
    require(text.rstrip().endswith("RESULT: MIGRATIONS-OK") and text.count("VERIFIED ")==2 and
            "OLD-JAR " in text and OLD in text,"backup")
    source(s,work,log)
    for db in DBS:
        state(s,db,log)
    require(s.ps(rf"(Get-FileHash -LiteralPath '{go.APP}').Hash",check=True)[1]==OLD,"concurrent")
    log("SWAP")
    cfg=dict(s.cfg,server=dict(s.cfg["server"],host="127.0.0.1"))
    with contextlib.redirect_stdout(io.StringIO()):
        rollback=deploy_src.swap_and_restart(s,cfg,jar,True)
    require(re.fullmatch(r"C:\\yinjia\\backup\\app-\d{8}-\d{6}\.jar",rollback),"rollback-path")
    log("LOGIN-OK ROLLBACK "+rollback)
    require(s.ps(rf"(Get-FileHash -LiteralPath '{rollback}').Hash",check=True)[1]==OLD,"rollback")
    log("RESULT: SWAP-OK")

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--ref",required=True,choices=[SHA])
    actions={"fetch":fetch, "build":build, "migrate":migrate, "swap":swap, "verify":verify}
    parser.add_argument("phase",choices=actions)
    args=parser.parse_args()
    run(args.phase,actions[args.phase])
