"""#162 只允许经审查的提交和清单末尾七个增量，沿用 WinRM 发布工具。"""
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

SHA = "0038507e113ddc454741770f04ee2e6feefa3244"
OLD = "F8CE0608B98F5761C355E3994864D1850B509406BE2AE41C0758D93A1E993AC8"
ENTRY = "assets/index-DJA-o6-o.js"
NEW = "assets/index-D8x_zdiM.js"
OUT = ROOT / "_scratch/release-1217"
CODES = ("rd-sheet-order", "rd-record-basics", "qc-field-review", "pu-delivery-header",
         "spike-water-group-owner", "qc-shared-specs", "mix-substitute")
SCRIPTS = tuple("migrate-"+c+"-20261216.sql" for c in CODES)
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
    require("1|983|178|5910|" in data and "1|983|178|5865|" in data, "db-changed")
    require((s.cfg["repo"]["owner"], s.cfg["repo"]["name"]) == ("MyPanda-Hash", "YINJIA"), "repo")
    for db, expected in zip(DBS, FOUR_SUMS):
        state = query(s, db, f"""SELECT
          (SELECT COUNT(*) FROM yj_schema_log WHERE script_name IN ({NAMES})),
          (SELECT COUNT(*) FROM sys.tables WHERE name IN ('rd_spec_doc_head','rd_spec_doc_detail',
          'rd_spike_water_detail','wo_mixing_list','wo_pick_line','bl_material_out','bd_pu_print',
          'qc_insp_req','yj_share_file_cat','qc_scy')),
          (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.qc_insp_req') AND
            name COLLATE Latin1_General_BIN2 LIKE N'备用1[45][0-9]' AND name<>N'备用140'),
          (SELECT COUNT(*) FROM yj_field WHERE panel_code='QC_INSP_REQ' AND label=N'物料类别'
            AND dict_sql LIKE N'%PP管%'),
          (SELECT COUNT(*) FROM yj_panel WHERE panel_code='MIX_SUBSTITUTE'),
          (SELECT COUNT(*) FROM sys.tables WHERE name='bs_mix_substitute'),
          (SELECT COUNT(*) FROM sys.views WHERE name IN ('v_qc_insp_rec_detail','v_qc_self_insp_rec_detail')),
          COL_LENGTH('dbo.yj_form_approval','self_audit'),
          (SELECT compatibility_level FROM sys.databases WHERE name=DB_NAME())""")
        log(db+" PRE "+state)
        require(state=="0|10|19|1|0|0|2|1|100", "preconditions")
        config = query(s,db,"""DECLARE @old nvarchar(1000)=N'SELECT v FROM (VALUES (N''折叠棉''),(N''垫片''),(N''无纺布''),(N''网套''),(N''PP管''),(N''端盖''),(N''PP棉'')) AS t(v)';
          SELECT (SELECT COUNT(*) FROM yj_field WHERE panel_code=N'QC_INSP_REQ' AND label=N'物料类别'
              AND col_name=N'物料类别' AND (REPLACE(REPLACE(dict_sql,' ',''),CHAR(13)+CHAR(10),'')=REPLACE(@old,' ','')
                  OR dict_sql=REPLACE(@old,N')) AS t(v)',N'),(N''T筒'')) AS t(v)'))),
             (SELECT COUNT(*) FROM yj_field WHERE panel_code='RD_PROD_INFO' AND label=N'主要性能描述'
              AND col_name=N'特殊性能描述' AND place='header'),
             (SELECT COUNT(*) FROM yj_panel WHERE panel_code='RD_SPIKE_WATER' AND line_table='rd_spike_water_detail'),
             (SELECT COUNT(*) FROM yj_role WHERE role_code='mix_process' AND role_name<>N'配方工艺')""")
        log(db+" CONFIG "+config)
        require(config=="1|1|1|0","metadata")
        four = query(s, db, FOUR)
        log(db+" FOUR "+four)
        require(four == expected, "four-before")
    log("RESULT: CHECK-OK")


def source(s, work, log):
    src = work+r"\_src\YINJIA-"+SHA
    sql_hashes(s, src)
    paths = ["frontend/package-lock.json", "frontend/src/core/panel-engine.js",
             "frontend/src/views/modules/qc/QcMaterialSummary.vue",
             "frontend/src/views/mobile/MobileMixDoc.vue", "frontend/src/views/mobile/MobilePickDoc.vue",
             "frontend/src/core/views/PanelxList.vue", "frontend/src/core/views/DocSheet.vue",
             "android/releases/1.0.51.json"]
    paths += ["backend/src/main/java/com/yinjia/mes/service/"+name+".java" for name in
              ("ButtonService", "MaterialSubstituteService", "QcMaterialSummary", "DeliveryHeader",
               "WoPickIssueService", "SpecDetailOrder", "SelfmadeRowService")]
    names = ",".join("'"+p+"'" for p in paths)
    actual = s.ps(rf"""$ErrorActionPreference='Stop'
        foreach($p in @({names})){{(Get-FileHash -LiteralPath (Join-Path '{src}' $p)).Hash}}""",
        check=True)[1].lower().splitlines()
    require(actual == [digest(p) for p in paths], "source")
    log("SOURCE SHA256 15/15 SQL 7/7")
    return src


def fetch(log):
    s=server()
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
    require(info[0]==NEW,"entry")
    log("RESULT: STAGE-OK")

def artifact(s):
    work=location()
    text=(OUT/"build.log").read_text("utf8")
    require(text.rstrip().endswith("RESULT: STAGE-OK"),"stage")
    info=re.search(r"ARTIFACT (assets/index-[\w-]+\.js) ([0-9A-F]{64}) (\d+)$",text,re.M)
    require(info and info[1]==NEW,"manifest")
    jar=work+r"\app-new.jar"
    require(jar_info(s,jar)==list(info.groups()),"artifact")
    return work,jar,info[2]


def state(s,db,log):
    rows=query(s,db,f"SELECT script_name,content_hash FROM yj_schema_log WHERE script_name IN ({NAMES})")
    require(set(rows.splitlines())=={n+"|"+h for n,h in SQL.items()},"registration")
    head=query(s,db,"""SELECT (SELECT COUNT(*) FROM yj_schema_log),
       (SELECT COUNT(*) FROM yj_panel),(SELECT COUNT(*) FROM yj_field),
       (SELECT COUNT(*) FROM yj_form_approval),COL_LENGTH('dbo.yj_form_approval','self_audit')""")
    log(db+" HASHES 7/7 LOG|PANELS|FIELDS|TRAIL|SELF "+head)
    counts=list(map(int,head.split("|")))
    require(counts[:2]==[990,179] and counts[2]>=(5910 if db==DBS[0] else 5865)+8
            and counts[3]>0 and counts[4]==1,"db-counts")
    four=query(s,db,FOUR)
    log(db+" FOUR "+four)
    require(four==FOUR_SUMS[DBS.index(db)],"four-after")
    details=query(s,db,"""SELECT
        (SELECT COUNT(*) FROM yj_share_file_cat WHERE parent_id IS NULL
          AND cat_name IN (N'来料检验规范（组装）',N'来料检验规范（材料）')),
        (SELECT COUNT(*) FROM yj_field WHERE panel_code='RD_SPIKE_WATER'
          AND label=N'项目归属' AND place='detail' AND hidden=1),
        (SELECT COUNT(*) FROM yj_field WHERE panel_code='RD_PROD_INFO' AND label=N'主要性能描述'
          AND col_name=N'特殊性能描述' AND data_type=N'多行文本'),
        (SELECT COUNT(*) FROM yj_field WHERE panel_code='QC_INSP_REQ' AND label=N'物料类别'
          AND dict_sql LIKE N'%T筒%' AND dict_sql LIKE N'%PP管%'),
        COL_LENGTH('dbo.rd_spec_doc_detail',N'表区行序'),
        COL_LENGTH('dbo.bd_pu_print',N'送货地址'),COL_LENGTH('dbo.bd_pu_print',N'送货日期'),
        (SELECT COUNT(*) FROM yj_field WHERE panel_code='QC_SCY' AND label IN (N'工单号',N'工单行号')),
        (SELECT COUNT(*) FROM yj_field WHERE panel_code='MIX_SUBSTITUTE'),
        (SELECT COUNT(*) FROM sys.columns WHERE object_id IN (OBJECT_ID('dbo.wo_mixing_list'),
          OBJECT_ID('dbo.bl_material_out')) AND name IN (N'原物料编号',N'原物料名称',N'替代规则ID')),
        (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.wo_pick_line')
          AND name IN (N'实领物料编号',N'实领物料名称',N'替代规则ID')),
        (SELECT COUNT(*) FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.bs_mix_substitute')
          AND name='MS_Description' AND class=1),
        (SELECT COUNT(*) FROM yj_role_panel p JOIN yj_role r ON p.role_id=r.id
          WHERE p.panel_code='MIX_SUBSTITUTE' AND r.role_code='mix_process')""")
    log(db+" OBJECTS "+details)
    require(details=="2|1|1|1|4|400|3|2|8|6|3|10|1","db-objects")
    i18n=query(s,db,"""SELECT COUNT(*) FROM
       (SELECT 'panel' scope,panel_name label FROM yj_panel WHERE panel_code='MIX_SUBSTITUTE'
       UNION ALL SELECT 'field',label FROM yj_field WHERE panel_code='MIX_SUBSTITUTE') v
       CROSS JOIN (VALUES ('en'),('ja')) l(lang)
       WHERE EXISTS (SELECT 1 FROM yj_translation t WHERE t.scope=v.scope AND t.ref_key=v.label
           AND t.locale=l.lang AND DATALENGTH(t.text)>0)""")
    log(db+" TRANSLATIONS "+i18n)
    require(i18n=="18","translations")


def pending(sha):
    ledger=(ROOT/"deploy/部署台账.md").read_text("utf-8-sig")
    require(any(r.startswith("| 162 |") and "待执行" in r and SHA[:10] in r and sha[:8] in r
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


def verify(log):
    s=server()
    _,_,sha=artifact(s)
    rows=[]
    check(s,rows.append)
    for row in rows:
        if row.startswith(("jar ","chunk ","ledger ","built ","2026-")):
            log(row.splitlines()[0])
    data="\n".join(rows)
    require(sha in data and NEW in data and "Running" in data,"live")
    for db in DBS:
        state(s,db,log)
    go.smoke(s,log,workshop=True)
    go.smoke(s,log,materials=True)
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
