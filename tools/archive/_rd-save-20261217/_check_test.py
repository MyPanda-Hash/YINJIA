"""第 162 版验收。只连接现场测试账套，摘要对比，不输出已有业务记录。"""
import re
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/"tools/archive/_winrm-20261214"))
from _check import server,query

OUT=ROOT/"_scratch/ego-rd-save-20261217-0050"
DB="HSDZ_MES_TEST"
MARK="EGO-162-20261217-0050"
TEST="IF DB_NAME()<>N'HSDZ_MES_TEST' THROW 51000,'wrong database',1; SET LOCK_TIMEOUT 5000;"
TABLES=[("rd_approval","单据编号"),("rd_approval_detail","单据编号"),("yj_doc_status","doc_no"),("yj_form_approval","form_no")]


def snapshot(s, exclude=None):
    parts=[]
    for table,key in TABLES:
        filters=["1=1"]
        if table.startswith("yj_"):
            filters.append("panel_code='RD_APPROVAL'")
        if exclude:
            filters.append(f"{key}<>N'{exclude}'")
        parts.append(f"SELECT COUNT(*),ISNULL(CHECKSUM_AGG(BINARY_CHECKSUM(*)),0) FROM dbo.{table} WHERE "+" AND ".join(filters))
    return query(s,DB,TEST+" ".join(p+";" for p in parts))


def baseline(s,out):
    initial=snapshot(s)
    print(initial,file=out,flush=True)
    status=query(s,DB,TEST+f"""SELECT DB_NAME(),CONVERT(varchar(19),GETDATE(),126),
        (SELECT COUNT(*) FROM rd_approval WHERE 项目名称=N'{MARK}'),
        (SELECT COUNT(*) FROM rd_approval WHERE ISNULL(文档编号,'')<>''),
        (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code='RD_APPROVAL' AND saved='N'),
        (SELECT COUNT(*) FROM yj_schema_log)""")
    print(status,file=out,flush=True)
    assert status.split('|')[2]=='0' and status.endswith('|990')
    print("BASELINE-OK",file=out)


def new_rows(s):
    stamp=(OUT/"before.log").read_text("utf8").splitlines()[4].split("|")[1]
    assert re.fullmatch(r"2026-12-17T\d\d:\d\d:\d\d",stamp)
    return query(s,DB,TEST+f"""SELECT a.单据编号,ISNULL(a.文档编号,N''),ISNULL(a.客户编号,N''),
        CASE WHEN a.项目名称=N'{MARK}' THEN 1 ELSE 0 END,b.saved,b.pending,ISNULL(b.pending_by,''),
        CONVERT(varchar(19),a.asp_time1,126),
        (SELECT COUNT(*) FROM yj_form_approval f WHERE f.panel_code='RD_APPROVAL'
          AND f.form_no=a.单据编号 AND f.action='SUBMIT' AND f.result='PENDING' AND f.operator='admin')
        FROM rd_approval a JOIN yj_doc_status b ON b.panel_code='RD_APPROVAL' AND b.doc_no=a.单据编号
        WHERE a.asp_user1='admin' AND a.asp_time1>=CONVERT(datetime,'{stamp}',126)""")


def observe(s,out):
    print(snapshot(s),file=out,flush=True)
    print(new_rows(s),file=out,flush=True)

def options(s,out):
    print(query(s,DB,TEST+"""SELECT TOP 15 a.单据编号,CASE WHEN LEN(a.文档编号)>0 THEN 1 ELSE 0 END, b.saved,b.pending
        FROM rd_approval a JOIN yj_doc_status b ON b.panel_code='RD_APPROVAL' AND b.doc_no=a.单据编号
        WHERE ISNULL(b.canceled,'N')<>'Y' AND b.saved='Y' ORDER BY a.单据编号 DESC"""),file=out)

NO="LXA-2026-12-0001"
NUMBER="KH000192026121701"
PARAM=f" DECLARE @n nvarchar(50)=N'{NO}',@p nvarchar(50)=N'{NUMBER}',@r varchar(20)='RD_APPROVAL';"
LINKS="""(SELECT COUNT(*) FROM yj_attachment WHERE panel_code=@r AND doc_no=@n)
+(SELECT COUNT(*) FROM yj_doc_annotation WHERE panel_code=@r AND doc_no=@n)
+(SELECT COUNT(*) FROM yj_doc_modify_log WHERE panel_code=@r AND doc_no=@n)
+(SELECT COUNT(*) FROM yj_message WHERE 面板编码=@r AND 单据编号=@n)
+(SELECT COUNT(*) FROM rd_plan WHERE 文档编号 IN (@n,@p))
+(SELECT COUNT(*) FROM form_flow_link WHERE (source_panel_code=@r AND source_form_no=@n) OR (target_panel_code=@r AND target_form_no=@n))"""
HEAD=f"""单据编号=@n AND 项目名称=N'{MARK}' AND 立项背景=N'现场测试库立项保存与重开验证 162-0050'
 AND 文档编号=@p AND 客户编号='KH00019' AND asp_user1='admin' AND CONVERT(varchar(19),asp_time1,126)='2026-12-17T00:52:28'"""
STATUS="""panel_code=@r AND doc_no=@n AND saved='Y' AND pending='Y' AND pending_by='admin' AND ISNULL(canceled,'N')<>'Y'"""
TRAIL="""panel_code=@r AND form_no=@n AND action='SUBMIT' AND result='PENDING' AND operator='admin'"""
CHECK=f"""(SELECT COUNT(*) FROM rd_approval WHERE {HEAD}),
 (SELECT COUNT(*) FROM rd_approval WHERE 文档编号=@p OR 单据编号=@n),
 (SELECT COUNT(*) FROM yj_doc_status WHERE {STATUS}),
 (SELECT COUNT(*) FROM yj_form_approval WHERE {TRAIL}),
 (SELECT COUNT(*) FROM rd_approval_detail WHERE 单据编号=@n),{LINKS}"""


def preflight(s,out):
    ref=(OUT/"before.log").read_text("utf8").splitlines()
    assert ref[-1]=="BASELINE-OK" and ref[4].startswith(DB+"|")
    assert snapshot(s,NO).splitlines()==ref[:4], "originals changed"
    print("Original rows matched",file=out,flush=True)
    keys=query(s,DB,TEST+PARAM+" SELECT "+CHECK)
    print(keys,file=out,flush=True)
    assert keys=="1|1|1|1|0|0"
    panels=query(s,DB,TEST+""" SELECT COALESCE(NULLIF(head_table,''),line_table)
 FROM yj_panel WHERE panel_code IN ('RD_FILTER_EFF','RD_ALKALINE','RD_MINERAL','RD_ANTIBACT',
 'RD_SCALE','RD_RO_PROTECT','RD_SOAK','RD_DROP_PREC')""").splitlines()
    assert len(panels)==8 and all(re.fullmatch("rd_[a-z_]+",t) for t in panels)
    print("Panel tables "+",".join(panels),file=out,flush=True)
    check=" + ".join(f"(SELECT COUNT(*) FROM dbo.[{table}] WHERE 文档编号=@p)" for table in panels)
    more=query(s,DB,TEST+PARAM+" SELECT "+check+",(SELECT COUNT(*) FROM rd_progress_detail WHERE 项目编号=@p)")
    print("Record and progress links "+more,file=out,flush=True)
    assert more=="0|0"
    print("SAFE-TO-CLEAN",file=out,flush=True)

def cleanup(s,out):
    preflight(s,out)
    assert (OUT/"saved.log").read_bytes()==(OUT/"again.log").read_bytes()
    tables=re.search(r"Panel tables (.+)",(OUT/"preflight.log").read_text("utf8")).group(1).split(",")
    assert len(tables)==8 and all(re.fullmatch("rd_[a-z_]+",t) for t in tables)
    refs="+".join(f"(SELECT COUNT(*) FROM [{t}] WHERE 文档编号=@p)" for t in tables)
    sql=TEST+PARAM+f"""
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRAN;
IF (SELECT COUNT(*) FROM rd_approval WITH(UPDLOCK) WHERE 单据编号=@n OR 文档编号=@p)<>1
 OR EXISTS(SELECT 1 FROM rd_approval_detail WHERE 单据编号=@n)
 OR EXISTS(SELECT 1 FROM rd_progress_detail WHERE 项目编号=@p)
 OR (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=@r AND form_no=@n)<>1
 OR (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=@r AND doc_no=@n)<>1
 OR {LINKS}+{refs}<>0 THROW 51000,'linked',1;
DELETE FROM dbo.yj_form_approval WHERE DB_NAME()='HSDZ_MES_TEST' AND {TRAIL};
IF @@ROWCOUNT<>1 THROW 51000,'trail',1;
DELETE FROM dbo.yj_doc_status WHERE DB_NAME()='HSDZ_MES_TEST' AND {STATUS};
IF @@ROWCOUNT<>1 THROW 51000,'status',1;
DELETE FROM dbo.rd_approval WHERE DB_NAME()='HSDZ_MES_TEST' AND {HEAD};
IF @@ROWCOUNT<>1 THROW 51000,'head',1;
COMMIT;
SELECT DB_NAME(),1,0,1,1;"""
    result=query(s,DB,sql)
    print("COMMIT head|detail|status|trail "+result,file=out,flush=True)
    assert result==DB+"|1|0|1|1"


def after(s,out):
    final=snapshot(s)
    print(final,file=out,flush=True)
    assert final.splitlines()==(OUT/"before.log").read_text("utf8").splitlines()[:4]
    absent=query(s,DB,TEST+PARAM+"""SELECT
       (SELECT COUNT(*) FROM rd_approval WHERE 单据编号=@n OR 文档编号=@p),
       (SELECT COUNT(*) FROM rd_approval_detail WHERE 单据编号=@n),
       (SELECT COUNT(*) FROM yj_doc_status WHERE panel_code=@r AND doc_no=@n),
       (SELECT COUNT(*) FROM yj_form_approval WHERE panel_code=@r AND form_no=@n)""")
    print("Residual "+absent,file=out)
    assert absent=="0|0|0|0"
    print("PASS baseline restored",file=out)

if __name__=="__main__":
    task=sys.argv[1]
    actions={"before":baseline,"clean":cleanup,"after":after,"preflight":preflight,"options":options,"draft":observe,"saved":observe,"again":observe}
    with (OUT/(task+".log")).open("x",encoding="utf8") as log:
        try:
            actions[task](server(),log)
        except Exception as e:
            print("FAILED",type(e).__name__,file=log)
            raise SystemExit(1)
